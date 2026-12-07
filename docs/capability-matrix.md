# Capability matrix

Evidence legend: **validated** means covered by tests or limited live probe; **simulated** means deterministic simulator coverage only; **unverified** means not yet proven against live Devin.

| Capability                              | State                   | Evidence/caveat                                                                     |
| --------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------- |
| ACP initialize v1                       | validated live          | Devin `3000.16.16`, agent `affogato` / title `Devin Agent`                          |
| Packaged executable resolution          | validated live          | exact optional dependency `devin@3000.16.16`; WorkerManager spawned it successfully |
| External absolute executable            | unit                    | resolution and validation; live use depends on operator path                        |
| Existing-login credential use           | validated live          | local authenticated CLI probe; no secret values journaled                           |
| Managed `WINDSURF_API_KEY`              | unit                    | env validation/metadata only; live managed-key path not exercised                   |
| Shell permission approve                | validated live          | WorkerManager inspected and approved a trivial `printf`; marker existed             |
| Shell permission reject                 | validated live          | `reject_once`; marker file absent                                                   |
| Permission inspection correlation       | validated live          | exact command, workdir, permission rule, offered options, and dispatch state seen   |
| Persistent grants blocked by default    | unit                    | authority policy tests                                                              |
| Human decision attribution              | implementation          | decisionSource `human`; human decisions do not bypass authority policy              |
| Modes/models discovery                  | validated live          | session config options/modes observed                                               |
| Exact config application                | validated control plane | live `set_mode` to `plan`; live model config `adaptive` effective                   |
| Steering                                | simulated               | ACP prompt accepted; interrupt timing in live Devin unverified                      |
| Cancellation                            | simulated               | `session/cancel` path; real shell subprocess cleanup unverified                     |
| Session close                           | implementation          | best-effort close during teardown                                                   |
| Resume/load/list                        | advertised              | Devin initialize advertises capabilities; cross-process semantics unverified in MVP |
| Nested subagent prevention              | configured/unverified   | `subagents_enabled:false` written; attribution metadata incomplete                  |
| Usage reporting                         | validated shape         | live usage update includes context/input/output/cached token fields                 |
| Concurrent worktrees                    | inherited unit coverage | git worktree tests; live multi-worker matrix not run                                |
| File-edit approval under `accept-edits` | caveat                  | accept-edits may auto-approve workspace edits; no `normal` mode observed            |
| Cloud/plugin isolation                  | caveat                  | account-upload plugin activation observed despite `cloud:false` in probe            |
