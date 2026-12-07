# Configuration

## Credentials

Default credential source is the existing Devin CLI login. Alternatively set `WINDSURF_API_KEY` in:

- `~/.pi-supervisor/env`, or
- `<project>/.pi-supervisor/env`

Use mode `0600`. Shell environment variables win over file values. Values are passed only to child processes and are never written to the journal or launch metadata.

`credentialSource: "managed-key"` requires `WINDSURF_API_KEY`. `credentialSource: "acp"` is rejected in the MVP because Devin currently advertises interactive browser authentication; use existing-login or managed-key.

## Supervisor authority

Defaults:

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

Optional files:

- `~/.pi-supervisor/authority.json`
- `<project>/.pi-supervisor/authority.json`

Environment overrides:

- `PI_DEVIN_APPROVAL_PROFILE`
- `PI_DEVIN_ALLOWED_GRANT_SCOPES` comma-separated (`operation,session,project,global,bypass`)
- `PI_DEVIN_ALLOW_PERSISTENT_GRANTS=true`
- `PI_DEVIN_ALLOWED_MODE_CHANGES` comma-separated

Safe mode changes `accept-edits`, `ask`, and `plan` do not require explicit entries. `smart` and `bypass` do.

## Operational environment

- `PI_DEVIN_MAX_CONCURRENT_WORKERS` default `2`
- `PI_DEVIN_PROGRESS_THROTTLE_MS` default `90000`
- `PI_DEVIN_HEARTBEAT_MS` default `240000`
- `PI_DEVIN_LANGFUSE_ENABLED`, `PI_DEVIN_LANGFUSE_EXPORT_PAYLOADS`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST`/`LANGFUSE_BASE_URL` for optional telemetry

## Worker launch options

Important `worker_spawn.runtimeOptions` fields:

- `executableSource`: `packaged` (default) or `external`
- `expectedVersion`: exact expected Devin version; mismatch with ACP-reported version fails launch
- `credentialSource`: `existing-login`, `managed-key`, or `acp`
- `isolateConfig`: default true
- `nestedDelegation`: default `disabled`; `unverified` only when deliberately experimenting
- `additionalDirectories`: extra directories exposed through `session/new`
- `clientServices`: `minimal` default (`fs=false`, `terminal=false` client callbacks); `scoped` is rejected in the MVP pending separate validation

External executables must be absolute paths approved by the operator.
