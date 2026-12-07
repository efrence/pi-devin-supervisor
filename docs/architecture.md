# Architecture

## Control flow

1. `worker_spawn` validates interface input and calls `WorkerManager.spawnWorker`.
2. The manager registers the worker and queues it. A worker starts only within the configured concurrency limit.
3. `DevinRuntime.prepareLaunch` resolves the packaged `devin` dependency (or an approved absolute external executable), builds a filtered environment, creates isolated non-secret config, records project permission-rule counts, and returns launch metadata.
4. `AcpProcess` spawns `devin acp` over stdio in a separate process group. `AcpWorkerClient` performs ACP v1 `initialize` and `session/new`.
5. The manager validates Devin identity/version evidence when available, applies exact advertised model/mode values, and sends the initial prompt.
6. Session updates are journaled in bounded form. Tool-call state is cached in memory so a later permission request can be correlated by `toolCallId`.
7. `session/request_permission` opens a pending request. Pi or a human must explicitly resolve it. Decision intent is journaled before dispatch; dispatch outcome is journaled separately; stale runtime ids are rejected.
8. Terminal prompt responses complete/cancel/fail the worker. The manager invalidates unresolved requests, closes the ACP session best-effort, disposes the process group, and pumps the queue.

## Approval architecture

Devin live evidence shows that the permission request payload can contain only `toolCallId` and metadata such as:

- `cognition.ai/editableCommand`
- `cognition.ai/permissionRule`

The richer prior `tool_call` update contains `rawInput.command` and `rawInput.workdir`. Therefore `worker_request` is built from both sources. It must not rely only on the permission request payload.

Default authority is operation-scoped. Session/project/global persistent grants and bypass switching require explicit operator configuration. Human viewer decisions are labeled `human`; Pi tool decisions are labeled `supervisor`.

## Configuration isolation

The runtime writes an isolated `XDG_CONFIG_HOME/devin/config.json` by default. It disables imported tool configuration and nested subagents and sets `permission_mode: accept-edits`. Credentials are not copied into that config. Existing Devin login remains in Devin's normal user data location; `WINDSURF_API_KEY` can be supplied through the child environment.

Project `.devin/config.json` and `.devin/config.local.json` still participate in Devin permission evaluation. The supervisor records counts of project allow/deny/ask rules as launch evidence.

## Persistence and recovery

The journal is append-only JSONL. Snapshots accelerate reads but are not authoritative. On restart, active workers without a live runtime are marked disconnected and open/deciding requests invalidated because live execution state is unknown.

## Interface architecture

Pi tools return compact operational state. `worker_activity` is the only transcript-like tool and is explicitly bounded. Notifications trigger Pi turns without embedding detailed activity. The `/workers` roster and `/worker` viewer are human interfaces over the same manager, not separate state stores.
