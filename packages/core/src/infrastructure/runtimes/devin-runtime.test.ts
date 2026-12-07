import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { WorkerRecord } from "../../domain/worker/types.js";
import { unverifiedCapabilities } from "../../domain/worker/types.js";
import { DevinRuntime } from "./devin-runtime.js";

let directories: string[] = [];
afterEach(async () => {
  for (const directory of directories) await rm(directory, { recursive: true, force: true });
  directories = [];
});

function worker(): WorkerRecord {
  const now = new Date().toISOString();
  return {
    workerId: "wrk_devin_test",
    taskId: "task_test",
    prompt: "test",
    workspace: { type: "existing", path: "/tmp" },
    status: "queued",
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now,
    eventSequence: 0,
    pendingRequests: [],
    capabilities: unverifiedCapabilities(),
    launch: {
      runtime: "devin",
      command: "devin",
      args: [],
      commandResolution: "path",
      envPassthrough: [],
      envKeys: [],
      settingsKeys: [],
      credentialKinds: [],
      isolateConfig: true,
    },
    artifacts: [],
  };
}

describe("DevinRuntime", () => {
  it("prepares the packaged Devin ACP launcher with isolated non-secret config", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "devin-runtime-test-"));
    directories.push(directory);
    const runtime = new DevinRuntime();
    const prepared = await runtime.prepareLaunch({
      worker: worker(),
      storeDirectory: directory,
      workspacePath: "/tmp",
      options: {
        runtime: "devin",
        env: { WINDSURF_API_KEY: "test-devin-key" },
        settings: { permission_mode: "accept-edits" },
      },
      env: { WINDSURF_API_KEY: "test-devin-key" },
    });
    expect(prepared.command).toBe(process.execPath);
    expect(prepared.args.some((arg) => arg.endsWith(path.join("bin", "devin.js")))).toBe(true);
    expect(prepared.args).toContain("acp");
    expect(prepared.metadata.commandResolution).toBe("package");
    expect(prepared.metadata.executableSource).toBe("packaged");
    expect(prepared.metadata.expectedVersion).toBe("3000.16.16");
    expect(prepared.env.XDG_CONFIG_HOME).toBe(prepared.metadata.configDir);
    expect(prepared.env.WINDSURF_API_KEY).toBe("test-devin-key");
    expect(JSON.stringify(prepared.metadata)).not.toContain("test-devin-key");
    expect(prepared.metadata.credentialKinds).toContain("api_key");
    expect(prepared.metadata.credentialKinds).toContain("devin_login");
    const settings = JSON.parse(await readFile(prepared.metadata.settingsPath!, "utf8")) as Record<
      string,
      unknown
    >;
    expect(settings.permission_mode).toBe("accept-edits");
    expect(settings.subagents_enabled).toBe(false);
    expect((settings.read_config_from as Record<string, unknown>).claude).toBe(false);
    expect((settings.read_config_from as Record<string, unknown>).cloud).toBe(false);
    expect(((await stat(prepared.metadata.settingsPath!)).mode & 0o777).toString(8)).toBe("600");
  });

  it("summarizes project permission configuration without reading secret values", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "devin-runtime-project-test-"));
    directories.push(directory);
    const repo = path.join(directory, "repo");
    await mkdir(path.join(repo, ".devin"), { recursive: true });
    await writeFile(path.join(repo, ".git"), "gitdir: example\n");
    await writeFile(
      path.join(repo, ".devin", "config.json"),
      JSON.stringify({
        permissions: { allow: ["Bash(npm test)"], deny: ["Bash(curl *)"], ask: ["WebFetch"] },
      }),
    );
    const runtime = new DevinRuntime();
    const prepared = await runtime.prepareLaunch({
      worker: worker(),
      storeDirectory: directory,
      workspacePath: repo,
      options: { runtime: "devin" },
      env: {},
    });
    expect(prepared.metadata.projectConfig?.root).toBe(repo);
    expect(prepared.metadata.projectConfig?.permissionRuleCounts).toEqual({
      allow: 1,
      deny: 1,
      ask: 1,
    });
  });

  it("rejects non-absolute external executables and secret-looking settings", async () => {
    const runtime = new DevinRuntime();
    expect(() =>
      runtime.normalizeOptions({ settings: { apiKey: "no" }, runtime: "devin" }),
    ).toThrow(/secret-bearing/);
    expect(() =>
      runtime.normalizeOptions({
        runtime: "devin",
        executableSource: "external",
        command: "devin",
      }),
    ).not.toThrow();
    await expect(
      runtime.prepareLaunch({
        worker: worker(),
        storeDirectory: "/tmp",
        workspacePath: "/tmp",
        options: { runtime: "devin", executableSource: "external", command: "devin" },
        env: {},
      }),
    ).rejects.toThrow(/absolute path/);
  });
});
