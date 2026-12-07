import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type {
  WorkerRuntime,
  RuntimeLaunchInput,
  PreparedLaunch,
  RuntimeInitializeInfo,
} from "../../domain/runtime/types.js";
import type {
  CredentialKind,
  WorkerCapabilities,
  WorkerLaunchMetadata,
  WorkerLaunchOptions,
} from "../../domain/worker/types.js";
import { jsonClone } from "../../shared/json.js";

const require = createRequire(import.meta.url);

export const defaultDevinEnvPassthrough = [
  "WINDSURF_API_KEY",
  "DEVIN_MODEL",
  "DEVIN_PERMISSION_MODE",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "CURL_CA_BUNDLE",
] as const;

const baseEnvKeys = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "TERM",
  "COLORTERM",
  "LANG",
  "SSH_AUTH_SOCK",
  "GIT_SSH_COMMAND",
  "SYSTEMROOT",
  "COMSPEC",
  "PATHEXT",
  "WINDIR",
] as const;

const launchOptionsSchema = z.strictObject({
  runtime: z.literal("devin").optional(),
  command: z.string().min(1).optional(),
  args: z.array(z.string()).optional(),
  model: z.string().min(1).optional(),
  mode: z.string().min(1).optional(),
  envPassthrough: z.array(z.string().min(1)).optional(),
  env: z.record(z.string(), z.union([z.string(), z.undefined()])).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  isolateConfig: z.boolean().optional(),
  additionalDirectories: z.array(z.string().min(1)).optional(),
  executableSource: z.union([z.literal("packaged"), z.literal("external")]).optional(),
  expectedVersion: z.string().min(1).optional(),
  credentialSource: z
    .union([z.literal("existing-login"), z.literal("managed-key"), z.literal("acp")])
    .optional(),
  modeIntent: z.union([z.literal("supervisor-controlled"), z.literal("explicit")]).optional(),
  clientServices: z.union([z.literal("minimal"), z.literal("scoped")]).optional(),
  nestedDelegation: z.union([z.literal("disabled"), z.literal("unverified")]).optional(),
});

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function copyEnvironment(
  explicitEnv: Record<string, string | undefined>,
  extraPassthrough: readonly string[] = [],
): { env: Record<string, string | undefined>; passthrough: string[] } {
  const env: Record<string, string | undefined> = {};
  for (const key of baseEnvKeys) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const [key, value] of Object.entries(process.env)) {
    if ((key.startsWith("LC_") || key.startsWith("XDG_")) && value !== undefined) env[key] = value;
  }
  const passthrough = unique([...defaultDevinEnvPassthrough, ...extraPassthrough]);
  for (const key of passthrough) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const [key, value] of Object.entries(explicitEnv)) env[key] = value;
  return { env, passthrough };
}

function assertNonSecretSettings(settings: Record<string, unknown> | undefined): void {
  if (!settings) return;
  const forbidden = /api[-_]?key|secret|token|password|credential|authorization/i;
  const visit = (value: unknown, parts: string[]): string | undefined => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    for (const [key, child] of Object.entries(value)) {
      const keyPath = [...parts, key].join(".");
      if (forbidden.test(key)) return keyPath;
      const nested = visit(child, [...parts, key]);
      if (nested) return nested;
    }
    return undefined;
  };
  const key = visit(settings, []);
  if (key)
    throw new Error(
      `setting ${key} looks secret-bearing; provide credentials through the worker environment instead`,
    );
}

function mergeSettings(
  base: Record<string, unknown>,
  override: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out = jsonClone(base);
  for (const [key, value] of Object.entries(override ?? {})) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      out[key] &&
      typeof out[key] === "object" &&
      !Array.isArray(out[key])
    ) {
      out[key] = mergeSettings(
        out[key] as Record<string, unknown>,
        value as Record<string, unknown>,
      );
    } else {
      out[key] = jsonClone(value);
    }
  }
  return out;
}

function resolvePackagedDevin(): {
  command: string;
  launcherArgs: string[];
  packageVersion?: string;
} {
  const packageJsonPath = require.resolve("devin/package.json");
  const packageDir = path.dirname(packageJsonPath);
  const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
    version?: string;
    bin?: string | Record<string, string>;
  };
  const binRelative =
    typeof packageJson.bin === "string"
      ? packageJson.bin
      : (packageJson.bin?.devin ?? "bin/devin.js");
  const launcher = path.join(packageDir, binRelative);
  if (!existsSync(launcher)) throw new Error(`devin package launcher not found at ${launcher}`);
  return {
    command: process.execPath,
    launcherArgs: [launcher],
    packageVersion: packageJson.version,
  };
}

function resolveDevinCommand(options: WorkerLaunchOptions): {
  command: string;
  launcherArgs: string[];
  resolution: WorkerLaunchMetadata["commandResolution"];
  packageVersion?: string;
} {
  const source = options.executableSource ?? (options.command ? "external" : "packaged");
  if (source === "external") {
    if (!options.command)
      throw new Error("executableSource external requires command to be an approved absolute path");
    if (!path.isAbsolute(options.command))
      throw new Error("external Devin executable must be an approved absolute path");
    return { command: options.command, launcherArgs: [], resolution: "explicit" };
  }
  try {
    const resolved = resolvePackagedDevin();
    return { ...resolved, resolution: "package" };
  } catch (error) {
    throw new Error(
      `unable to resolve packaged devin dependency; install the pi-devin-supervisor extension with optional dependencies or use executableSource=external with an absolute path (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}

function readJsonFile(filePath: string): Record<string, unknown> | undefined {
  try {
    if (!existsSync(filePath)) return undefined;
    return JSON.parse(readFileSync(filePath, "utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function findProjectRoot(start: string): string | undefined {
  let current = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(current, ".git")) || existsSync(path.join(current, ".jj")))
      return current;
    if (existsSync(path.join(current, ".devin"))) return current;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

function permissionCounts(config: Record<string, unknown> | undefined) {
  const permissions = config?.permissions as
    | { allow?: unknown; deny?: unknown; ask?: unknown }
    | undefined;
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  return {
    allow: count(permissions?.allow),
    deny: count(permissions?.deny),
    ask: count(permissions?.ask),
  };
}

function inspectProjectConfig(workspacePath: string): WorkerLaunchMetadata["projectConfig"] {
  const root = findProjectRoot(workspacePath);
  if (!root) return undefined;
  const configPath = path.join(root, ".devin", "config.json");
  const localConfigPath = path.join(root, ".devin", "config.local.json");
  const config = readJsonFile(configPath);
  const local = readJsonFile(localConfigPath);
  const counts = {
    allow: 0,
    deny: 0,
    ask: 0,
  };
  for (const item of [config, local]) {
    const next = permissionCounts(item);
    counts.allow += next.allow;
    counts.deny += next.deny;
    counts.ask += next.ask;
  }
  const readConfigFrom = {
    ...(config?.read_config_from as Record<string, unknown> | undefined),
    ...(local?.read_config_from as Record<string, unknown> | undefined),
  };
  return {
    root,
    configPath: existsSync(configPath) ? configPath : undefined,
    localConfigPath: existsSync(localConfigPath) ? localConfigPath : undefined,
    permissionRuleCounts: counts,
    importsDisabled:
      Object.values(readConfigFrom).length > 0 &&
      Object.values(readConfigFrom).every((v) => v === false),
  };
}

function defaultDevinSettings(
  nestedDelegation: "disabled" | "unverified",
): Record<string, unknown> {
  return {
    version: 1,
    permission_mode: "accept-edits",
    subagents_enabled: nestedDelegation !== "disabled",
    read_config_from: {
      agents_standard: false,
      cursor: false,
      windsurf: false,
      claude: false,
      copilot: false,
      codex: false,
      kiro: false,
      opencode: false,
      zed: false,
      cloud: false,
    },
  };
}

function credentialKinds(
  env: Record<string, string | undefined>,
  source: WorkerLaunchOptions["credentialSource"],
): CredentialKind[] {
  const kinds = new Set<CredentialKind>();
  if (env.WINDSURF_API_KEY) kinds.add("api_key");
  const home = env.HOME ?? os.homedir();
  if (
    (source ?? "existing-login") === "existing-login" &&
    existsSync(path.join(home, ".local", "share", "devin", "credentials.toml"))
  ) {
    kinds.add("devin_login");
  }
  return [...kinds];
}

export class DevinRuntime implements WorkerRuntime {
  readonly id = "devin" as const;
  readonly displayName = "Devin";
  readonly envPassthrough = defaultDevinEnvPassthrough;
  readonly configOptionAliases = { model: ["model"], mode: ["mode"] };

  normalizeOptions(input: unknown): WorkerLaunchOptions {
    if (input === undefined || input === null) return { runtime: "devin" };
    const parsed = launchOptionsSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`invalid Devin worker launch options: ${parsed.error.issues[0]?.message}`);
    }
    const options = parsed.data as WorkerLaunchOptions;
    assertNonSecretSettings(options.settings);
    if (options.mode === "bypass" && options.modeIntent !== "explicit") {
      throw new Error(
        "Devin bypass mode requires modeIntent=explicit; it is never a supervised default",
      );
    }
    if (options.clientServices === "scoped") {
      throw new Error(
        "clientServices=scoped is not supported in the MVP; scoped filesystem/terminal callbacks require separate validation",
      );
    }
    if (options.credentialSource === "acp") {
      throw new Error(
        "credentialSource=acp is not supported in the MVP because Devin currently advertises interactive browser authentication; use existing-login or managed-key",
      );
    }
    return { ...jsonClone(options), runtime: "devin" };
  }

  async prepareLaunch(input: RuntimeLaunchInput): Promise<PreparedLaunch> {
    const options = this.normalizeOptions(input.options);
    const explicitEnv = { ...input.env, ...options.env };
    const { env, passthrough } = copyEnvironment(explicitEnv, options.envPassthrough);
    const resolved = resolveDevinCommand(options);
    const runtimeDir = path.join(input.storeDirectory, "devin", input.worker.workerId);
    const isolateConfig = options.isolateConfig ?? true;
    const nestedDelegation = options.nestedDelegation ?? "disabled";
    if ((options.credentialSource ?? "existing-login") === "managed-key" && !env.WINDSURF_API_KEY) {
      throw new Error(
        "credentialSource=managed-key requires WINDSURF_API_KEY in the worker environment or .pi-supervisor/env",
      );
    }
    const shouldWriteSettings = isolateConfig || options.settings !== undefined;
    const settings = mergeSettings(defaultDevinSettings(nestedDelegation), options.settings);
    let settingsPath: string | undefined;
    let configDir: string | undefined;

    if (shouldWriteSettings) {
      configDir = path.join(runtimeDir, "xdg");
      const devinConfigDir = path.join(configDir, "devin");
      await mkdir(devinConfigDir, { recursive: true, mode: 0o700 });
      await chmod(configDir, 0o700).catch(() => undefined);
      await chmod(devinConfigDir, 0o700).catch(() => undefined);
      settingsPath = path.join(devinConfigDir, "config.json");
      await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await chmod(settingsPath, 0o600).catch(() => undefined);
      env.XDG_CONFIG_HOME = configDir;
    }

    const args = [...resolved.launcherArgs, "acp", ...(options.args ?? [])];
    const metadata: WorkerLaunchMetadata = {
      runtime: "devin",
      command: resolved.command,
      args,
      commandResolution: resolved.resolution,
      model: options.model,
      mode: options.mode,
      envPassthrough: passthrough,
      envKeys: Object.keys(explicitEnv).sort(),
      settingsKeys: Object.keys(options.settings ?? {}).sort(),
      configDir,
      settingsPath,
      credentialKinds: credentialKinds(env, options.credentialSource),
      isolateConfig,
      additionalDirectories: options.additionalDirectories?.map((directory) =>
        path.resolve(input.workspacePath, directory),
      ),
      executableSource: options.executableSource ?? (options.command ? "external" : "packaged"),
      expectedVersion: options.expectedVersion ?? resolved.packageVersion,
      credentialSource: options.credentialSource ?? "existing-login",
      modeIntent: options.modeIntent ?? "supervisor-controlled",
      clientServices: options.clientServices ?? "minimal",
      nestedDelegation,
      projectConfig: inspectProjectConfig(input.workspacePath),
    };

    return {
      command: metadata.command,
      args,
      env,
      metadata,
      sessionMeta: {
        "pi-devin-supervisor": {
          workerId: input.worker.workerId,
          taskId: input.worker.taskId,
          supervisor: "pi",
          runtime: "devin",
        },
      },
    };
  }

  inferCapabilities(init: RuntimeInitializeInfo): Partial<WorkerCapabilities> {
    const session = init.agentCapabilities?.sessionCapabilities;
    const meta = init.agentCapabilities?._meta as Record<string, unknown> | undefined;
    return {
      resume: session?.resume ? "supported" : "unsupported",
      close: session?.close ? "supported" : "unsupported",
      load: init.agentCapabilities?.loadSession ? "supported" : "unsupported",
      list: session?.list ? "supported" : "unsupported",
      cancellation: "supported",
      steering: meta?.["cognition.ai/midTurnPrompts"] === true ? "supported" : "unverified",
      nestedSubagents: "unverified",
      usageReporting: "unverified",
    };
  }
}
