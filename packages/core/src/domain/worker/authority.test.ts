import { describe, expect, it } from "vite-plus/test";
import {
  defaultSupervisorAuthority,
  evaluatePermissionAuthority,
  inferPermissionGrantScope,
  modeChangeAllowed,
} from "./authority.js";

describe("supervisor authority", () => {
  it("allows operation-scoped allow/reject decisions by default", () => {
    const authority = defaultSupervisorAuthority();
    expect(
      evaluatePermissionAuthority(authority, {
        optionId: "allow_once",
        name: "Allow",
        kind: "allow_once",
      }).allowed,
    ).toBe(true);
    expect(
      evaluatePermissionAuthority(authority, {
        optionId: "reject_once",
        name: "Reject",
        kind: "reject_once",
      }).allowed,
    ).toBe(true);
  });

  it("keeps session, project, global, and bypass grants outside default authority", () => {
    const authority = defaultSupervisorAuthority();
    for (const [optionId, scope] of [
      ["allow_session", "session"],
      ["allow_always", "project"],
      ["allow_always_global", "global"],
      ["switch_bypass", "bypass"],
    ] as const) {
      const option = { optionId, name: optionId, kind: "allow_always" };
      expect(inferPermissionGrantScope(option)).toBe(scope);
      expect(evaluatePermissionAuthority(authority, option).allowed).toBe(false);
    }
  });

  it("permits safe mode changes but not smart or bypass by default", () => {
    const authority = defaultSupervisorAuthority();
    expect(modeChangeAllowed(authority, "accept-edits")).toBe(true);
    expect(modeChangeAllowed(authority, "ask")).toBe(true);
    expect(modeChangeAllowed(authority, "plan")).toBe(true);
    expect(modeChangeAllowed(authority, "smart")).toBe(false);
    expect(modeChangeAllowed(authority, "bypass")).toBe(false);
  });
});
