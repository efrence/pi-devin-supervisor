# @efrence/pi-devin-supervisor

**Supervise independent Devin CLI workers from inside Pi.** This Pi extension turns a Pi session into an event-driven supervisor for `devin acp` workers: spawn, watch, steer, inspect exact permission requests, approve or reject them, cancel, and verify outcomes without flooding the supervisor context.

The package is Devin-only. It does not install or use a Claude adapter, Codex runtime, cloud REST API, or print-mode subprocess. Workers run through the stable ACP v1 stdio interface exposed by the Devin CLI.

## Install

Install the package as a Pi package. The package declares `devin@3000.16.16` as an exact optional dependency and normally launches that packaged CLI with Node. If the optional dependency cannot be installed on a platform, an explicitly approved absolute external executable can be supplied with `worker_spawn.command` plus `runtimeOptions.executableSource: "external"`.

The default credential mode is the existing local Devin CLI login. `WINDSURF_API_KEY` may alternatively be placed in `~/.pi-supervisor/env` or `<project>/.pi-supervisor/env` (mode `0600`). Secret values are passed only to the child process environment; they are never written to the worker journal, launch metadata, prompts, or logs.

## Human interface

| Command                                          | Purpose                     |
| ------------------------------------------------ | --------------------------- |
| `/workers`, `/devin-workers`                     | interactive worker roster   |
| `/worker <workerId>`, `/devin-worker <workerId>` | live worker activity viewer |

The bundled skill `supervise-devin-worker` teaches Pi the delegation discipline: self-contained prompts, no sleep-polling, bounded inspection, explicit approval inspection, event-driven follow-up, and independent verification.

## Supervisor tools

- `worker_spawn` — start or enqueue a Devin worker in an existing directory or disposable git worktree.
- `worker_status`, `worker_list`, `worker_result` — compact state and outcome inspection.
- `worker_runtime_info` — executable resolution, expected/reported version evidence, isolated configuration, project permission-rule counts, advertised/current modes and models, usage, capabilities, and verification state.
- `worker_request` — exact pending permission/input inspection. For Devin shell commands this correlates the permission `toolCallId` with the preceding tool-call update and surfaces `rawInput.command`, `rawInput.workdir`, locations, `cognition.ai/editableCommand`, and `cognition.ai/permissionRule` when present.
- `worker_respond` — atomically resolve a specific open request. Stale, already answered, cancelled, or invalidated requests are rejected.
- `worker_steer`, `worker_cancel`, `worker_set_mode` — live control-plane operations.
- `worker_record_verification` — record independent verification evidence (`passed`, `failed`, or `inconclusive`).
- `worker_activity` — explicitly retrieve bounded journal events; use small limits.

## Approval authority

The default authority profile is deliberately narrow: Pi may choose operation-scoped `allow_once` or `reject_once`, but it must not choose broader persistent authority. The following options are outside default supervisor authority:

- `allow_session` — session-wide grant;
- `allow_always` — persistent project grant;
- `allow_always_global` — persistent global grant;
- `switch_bypass` — switches the session to bypass mode.

Human approval through `/worker` is marked as a human decision, but the same supervisor authority limits broad grant scopes; configure authority explicitly if broader grants are intentional. Pi-initiated `worker_respond` calls are checked against explicit operator authority. Configure authority only if you intentionally want broader autonomy, either in `~/.pi-supervisor/authority.json` or `<project>/.pi-supervisor/authority.json`:

```json
{
  "profile": "supervised-development",
  "preferredGrantScope": "operation",
  "allowedGrantScopes": ["operation"],
  "allowPersistentGrants": false,
  "allowedModeChanges": [],
  "outsideAuthority": "decline"
}
```

Environment overrides are also available: `PI_DEVIN_ALLOWED_GRANT_SCOPES`, `PI_DEVIN_ALLOW_PERSISTENT_GRANTS`, `PI_DEVIN_ALLOWED_MODE_CHANGES`, and `PI_DEVIN_APPROVAL_PROFILE`.

Safe mode changes (`accept-edits`, `ask`, `plan`) are allowed because they do not select bypass/smart auto-approval. `smart` and `bypass` require explicit entries in `allowedModeChanges`. Devin's current ACP mode list does not expose a separate `normal` mode; the supervisor therefore uses `accept-edits` as the coding default and treats that caveat as part of runtime evidence rather than claiming full mutation review.

## Configuration isolation and caveats

Scoped filesystem/terminal client services and ACP-browser authentication are explicitly rejected in the MVP rather than silently ignored. Use the existing Devin login or a managed `WINDSURF_API_KEY`.

By default each worker receives an isolated `XDG_CONFIG_HOME` containing a non-secret Devin `config.json` with permission mode `accept-edits`, nested subagents disabled, and imported tool/cloud configuration disabled. Project `.devin/config.json` and `.devin/config.local.json` still apply according to Devin's own precedence rules, so the supervisor records the number of project allow/deny/ask rules in launch metadata instead of pretending they do not exist.

A limited live probe against Devin CLI `3000.16.16` confirmed ACP v1 initialization, shell permission request/approve behavior, reject behavior, and isolated `XDG_CONFIG_HOME` path reporting. A final end-to-end WorkerManager smoke also validated packaged executable resolution, exact shell-command inspection, supervisor `allow_once`, completion, and independent marker verification. It also showed that account-uploaded plugins may still be activated even when cloud imports are disabled. Treat plugin/cloud isolation as a documented caveat, not a hard guarantee. Organization policy always takes precedence and may make some supervision controls ineffective.

## Observability

Worker state is persisted in `<project>/.pi-supervisor/events.jsonl` and `snapshot.json` with restrictive permissions. ACP updates are bounded before persistence. Optional Langfuse export is unchanged and disabled by default; enable it explicitly with `PI_DEVIN_LANGFUSE_ENABLED=true` and the standard Langfuse keys.

## Development

This repository is a pnpm workspace. Useful verification commands:

```sh
pnpm check
pnpm test
pnpm build
pnpm ready
pnpm probe:mock
```

`packages/pi-extension/vendor/core.mjs` is generated by `./scripts/sync-vendor.sh` from the core build; do not edit it manually. Live probes consume Devin model quota and should be run only deliberately.
