import type { PermissionOptionSummary } from "./requests.js";

export type ApprovalProfile = "supervised-development" | "review-all-supported-mutations";
export type GrantScope = "operation" | "session" | "project" | "global" | "bypass";
export type DecisionSource = "supervisor" | "human" | "system";

/** Operator-configured authority for decisions Pi may make without relaying
 * every request to a human. This is deliberately conservative: broad/persistent
 * grants are outside authority unless explicitly enabled. */
export interface SupervisorAuthority {
  profile: ApprovalProfile;
  preferredGrantScope: "operation" | "session" | "project" | "global";
  allowedGrantScopes: GrantScope[];
  allowPersistentGrants: boolean;
  allowedModeChanges: string[];
  outsideAuthority: "operator" | "decline";
}

export const defaultSupervisorAuthority = (): SupervisorAuthority => ({
  profile: "supervised-development",
  preferredGrantScope: "operation",
  allowedGrantScopes: ["operation"],
  allowPersistentGrants: false,
  allowedModeChanges: [],
  outsideAuthority: "decline",
});

export function normalizeSupervisorAuthority(
  input: Partial<SupervisorAuthority> | undefined,
): SupervisorAuthority {
  const base = defaultSupervisorAuthority();
  if (!input) return base;
  return {
    profile: input.profile ?? base.profile,
    preferredGrantScope: input.preferredGrantScope ?? base.preferredGrantScope,
    allowedGrantScopes: input.allowedGrantScopes?.length
      ? [...new Set(input.allowedGrantScopes)]
      : base.allowedGrantScopes,
    allowPersistentGrants: input.allowPersistentGrants ?? base.allowPersistentGrants,
    allowedModeChanges: input.allowedModeChanges ? [...new Set(input.allowedModeChanges)] : [],
    outsideAuthority: input.outsideAuthority ?? base.outsideAuthority,
  };
}

export function authorityRevisionOf(authority: SupervisorAuthority): string {
  return [
    authority.profile,
    `grants:${authority.allowedGrantScopes.join("+")}`,
    `persistent:${authority.allowPersistentGrants ? "yes" : "no"}`,
    `modes:${authority.allowedModeChanges.join("+") || "safe-defaults"}`,
    authority.outsideAuthority,
  ].join("|");
}

/** Infer the real scope from the offered option id/label rather than trusting
 * its friendly label. Devin currently uses distinct ids for session, project,
 * global, and bypass choices. Unknown allow_always choices are treated as
 * persistent project/global authority and therefore denied by the default. */
export function inferPermissionGrantScope(option: PermissionOptionSummary): GrantScope | "reject" {
  const id = option.optionId.toLowerCase();
  const text = `${option.optionId} ${option.name}`.toLowerCase();
  if (option.kind === "reject_once") return "reject";
  if (option.kind === "reject_always") return text.includes("global") ? "global" : "project";
  if (option.kind === "allow_once") return "operation";
  if (id.includes("switch_bypass") || text.includes("bypass")) return "bypass";
  if (id.includes("session") || text.includes("this session")) return "session";
  if (id.includes("global") || text.includes("all projects")) return "global";
  return "project";
}

export interface AuthorityDecision {
  allowed: boolean;
  reason?: string;
  scope: GrantScope | "reject";
  persistent: boolean;
}

export function evaluatePermissionAuthority(
  authority: SupervisorAuthority,
  option: PermissionOptionSummary,
): AuthorityDecision {
  const scope = inferPermissionGrantScope(option);
  if (scope === "reject") {
    const persistent = option.kind === "reject_always";
    if (!persistent) return { allowed: true, scope, persistent: false };
    if (authority.allowPersistentGrants) return { allowed: true, scope, persistent: true };
    return {
      allowed: false,
      scope,
      persistent: true,
      reason: "persistent rejection rules are outside supervisor authority",
    };
  }
  if (scope === "bypass") {
    const allowed =
      authority.allowedGrantScopes.includes("bypass") &&
      authority.allowedModeChanges.includes("bypass");
    return {
      allowed,
      scope,
      persistent: true,
      reason: allowed
        ? undefined
        : "switching to bypass mode requires explicit operator authority for both the grant and bypass mode",
    };
  }
  const persistent = scope === "project" || scope === "global";
  if (!authority.allowedGrantScopes.includes(scope)) {
    return {
      allowed: false,
      scope,
      persistent,
      reason: `${scope} grants are outside supervisor authority; allowed scopes: ${authority.allowedGrantScopes.join(", ")}`,
    };
  }
  if (persistent && !authority.allowPersistentGrants) {
    return {
      allowed: false,
      scope,
      persistent,
      reason: "persistent project/global grants are disabled by supervisor authority",
    };
  }
  return { allowed: true, scope, persistent };
}

/** Mode changes that cannot reduce the supervised approval surface relative to
 * the normal coding profile. Smart, bypass, autonomous, or unknown modes must be
 * explicitly authorized by the operator. */
export function modeChangeAllowed(authority: SupervisorAuthority, mode: string): boolean {
  if (["ask", "plan", "accept-edits"].includes(mode)) return true;
  return authority.allowedModeChanges.includes(mode);
}
