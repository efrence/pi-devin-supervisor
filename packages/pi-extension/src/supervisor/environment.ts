import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { SupervisorAuthority } from "../../vendor/core.mjs";

export function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const out: Record<string, string> = {};
  for (const rawLine of readFileSync(filePath, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[match[1]] = value;
  }
  return out;
}

/** Credential files are read locally and only passed to child processes. Values
 * are never logged, sent to the supervisor model, or written to the journal. */
export function workerEnvFileDefaults(ctx: ExtensionContext): Record<string, string> {
  const globalFile = parseEnvFile(path.join(os.homedir(), ".pi-supervisor", "env"));
  const projectFile = parseEnvFile(path.join(ctx.cwd, ".pi-supervisor", "env"));
  const merged = { ...globalFile, ...projectFile };
  for (const key of Object.keys(merged)) {
    if (process.env[key] !== undefined) delete merged[key];
  }
  return merged;
}

export function truthy(value: string | undefined): boolean {
  return value === "1" || value === "true" || value === "yes";
}

function parseAuthorityJson(value: unknown): Partial<SupervisorAuthority> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const out: Partial<SupervisorAuthority> = {};
  if (
    input.profile === "supervised-development" ||
    input.profile === "review-all-supported-mutations"
  )
    out.profile = input.profile;
  if (
    input.preferredGrantScope === "operation" ||
    input.preferredGrantScope === "session" ||
    input.preferredGrantScope === "project" ||
    input.preferredGrantScope === "global"
  )
    out.preferredGrantScope = input.preferredGrantScope;
  if (Array.isArray(input.allowedGrantScopes)) {
    out.allowedGrantScopes = input.allowedGrantScopes.filter((scope): scope is never =>
      ["operation", "session", "project", "global", "bypass"].includes(String(scope)),
    ) as SupervisorAuthority["allowedGrantScopes"];
  }
  if (typeof input.allowPersistentGrants === "boolean")
    out.allowPersistentGrants = input.allowPersistentGrants;
  if (Array.isArray(input.allowedModeChanges))
    out.allowedModeChanges = input.allowedModeChanges.filter(
      (mode): mode is string => typeof mode === "string",
    );
  if (input.outsideAuthority === "operator" || input.outsideAuthority === "decline")
    out.outsideAuthority = input.outsideAuthority;
  return out;
}

function readAuthorityFile(filePath: string): Partial<SupervisorAuthority> {
  try {
    if (!existsSync(filePath)) return {};
    return parseAuthorityJson(JSON.parse(readFileSync(filePath, "utf8")));
  } catch {
    return {};
  }
}

function csv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Operator authority controls what Pi may decide without asking a human. The
 * default is operation-only approvals; persistent session/project/global grants
 * and smart/bypass modes require explicit opt-in. Project config intentionally
 * cannot broaden itself beyond these values unless the operator writes it. */
export function supervisorAuthorityConfig(ctx: ExtensionContext): Partial<SupervisorAuthority> {
  const globalFile = readAuthorityFile(path.join(os.homedir(), ".pi-supervisor", "authority.json"));
  const projectFile = readAuthorityFile(path.join(ctx.cwd, ".pi-supervisor", "authority.json"));
  const merged: Partial<SupervisorAuthority> = { ...globalFile, ...projectFile };
  if (process.env.PI_DEVIN_APPROVAL_PROFILE)
    merged.profile = parseAuthorityJson({ profile: process.env.PI_DEVIN_APPROVAL_PROFILE }).profile;
  if (process.env.PI_DEVIN_ALLOWED_GRANT_SCOPES)
    merged.allowedGrantScopes = csv(process.env.PI_DEVIN_ALLOWED_GRANT_SCOPES).filter((scope) =>
      ["operation", "session", "project", "global", "bypass"].includes(scope),
    ) as SupervisorAuthority["allowedGrantScopes"];
  if (process.env.PI_DEVIN_ALLOW_PERSISTENT_GRANTS !== undefined)
    merged.allowPersistentGrants = truthy(process.env.PI_DEVIN_ALLOW_PERSISTENT_GRANTS);
  if (process.env.PI_DEVIN_ALLOWED_MODE_CHANGES)
    merged.allowedModeChanges = csv(process.env.PI_DEVIN_ALLOWED_MODE_CHANGES);
  return merged;
}

export function langfuseConfigFromEnv() {
  return {
    enabled: truthy(process.env.PI_DEVIN_LANGFUSE_ENABLED),
    host:
      process.env.LANGFUSE_BASE_URL ?? process.env.LANGFUSE_HOST ?? "https://cloud.langfuse.com",
    publicKey: process.env.LANGFUSE_PUBLIC_KEY ?? "",
    secretKey: process.env.LANGFUSE_SECRET_KEY ?? "",
    exportPayloads: truthy(process.env.PI_DEVIN_LANGFUSE_EXPORT_PAYLOADS),
  };
}

export function configuredMaxConcurrentWorkers(): number {
  const parsed = Number.parseInt(process.env.PI_DEVIN_MAX_CONCURRENT_WORKERS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
}
