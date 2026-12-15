import { describe, expect, it } from "vite-plus/test";
import {
  baseCommandName,
  declaredCommandBaseNames,
  detectPeerSupervisor,
  registeredToolName,
  resolveToolPrefix,
  shouldClaimAlias,
} from "./coexistence.js";

describe("baseCommandName", () => {
  it("strips pi's duplicate suffix", () => {
    expect(baseCommandName("workers")).toBe("workers");
    expect(baseCommandName("devin-workers:2")).toBe("devin-workers");
  });
});

describe("detectPeerSupervisor", () => {
  it("is false when only this extension's commands are declared", () => {
    const commands = [{ name: "devin-workers" }, { name: "devin-worker" }];
    expect(detectPeerSupervisor(commands, [])).toBe(false);
  });

  it("is true for any other *-workers command, regardless of harness name", () => {
    for (const name of ["other-workers", "some-future-workers"]) {
      expect(detectPeerSupervisor([{ name: "devin-workers" }, { name }], [])).toBe(true);
    }
  });

  it("ignores the generic bare `workers` alias", () => {
    const commands = [{ name: "devin-workers" }, { name: "workers" }];
    expect(detectPeerSupervisor(commands, [])).toBe(false);
  });

  it("detects a statically-registered foreign worker_spawn tool", () => {
    expect(detectPeerSupervisor([{ name: "devin-workers" }], [{ name: "worker_spawn" }])).toBe(
      true,
    );
  });

  it("is robust to a suffixed duplicate of our own command", () => {
    const commands = [{ name: "devin-workers:1" }, { name: "devin-worker" }];
    expect(detectPeerSupervisor(commands, [])).toBe(false);
  });
});

describe("tool naming", () => {
  it("is unprefixed alone and devin_-prefixed in coinstallation", () => {
    expect(resolveToolPrefix(false)).toBe("");
    expect(resolveToolPrefix(true)).toBe("devin_");
    expect(registeredToolName("", "worker_spawn")).toBe("worker_spawn");
    expect(registeredToolName("devin_", "worker_spawn")).toBe("devin_worker_spawn");
    expect(registeredToolName("devin_", "langfuse_export_status")).toBe(
      "devin_langfuse_export_status",
    );
  });
});

describe("alias claims", () => {
  it("claims an alias only when no plugin declares it, even when suffixed", () => {
    expect(shouldClaimAlias(new Set(["devin-workers", "devin-worker"]), "workers")).toBe(true);
    expect(shouldClaimAlias(declaredCommandBaseNames([{ name: "workers:1" }]), "workers")).toBe(
      false,
    );
    expect(shouldClaimAlias(declaredCommandBaseNames([{ name: "workers:2" }]), "workers")).toBe(
      false,
    );
  });
});
