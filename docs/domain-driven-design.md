# Domain-Driven Design

The project uses DDD pragmatically to keep worker-control invariants independent of Pi, ACP transport details, process management, persistence, and telemetry.

## Ubiquitous language

| Term            | Meaning                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------- |
| Supervisor      | The primary Pi agent that delegates, observes, decides within authority, and verifies.         |
| Worker          | An independent unit of work identified by `workerId`, normally bound to one Devin ACP session. |
| Runtime         | The live `devin acp` process/client currently controlling a session.                           |
| Pending request | A permission or elicitation request bound to a worker, request id, revision, and runtime id.   |
| Authority       | Operator-configured limits on what Pi may approve or which modes it may select.                |
| Decision intent | Journal event recording the exact decision before dispatch to the live runtime.                |
| Dispatch        | Handoff of that decision to the pending ACP resolver/transport.                                |
| Steering        | An additional `session/prompt`; it is not a guaranteed immediate interrupt.                    |
| Cancellation    | `session/cancel` plus best-effort process-group cleanup.                                       |
| Journal         | Append-only JSONL operational history in `.pi-supervisor`.                                     |
| Verification    | Independent evidence recorded by the supervisor; worker self-report is not verification.       |

## Bounded contexts

### Worker orchestration domain and application

```text
packages/core/src/domain/worker
packages/core/src/application
```

Owns worker lifecycle, launch metadata shape, capabilities, pending requests, authority decisions, events, spawn/steer/cancel/respond/reconcile/verification use cases, and activity pagination.

`authority.ts` is the security-critical policy object. The default profile permits operation-scoped allow/reject only. Broader grant scopes and unsafe modes are represented explicitly instead of hidden in prompt text.

The domain does not import the ACP SDK, Pi APIs, Node process APIs, or persistence implementations.

### Runtime port and Devin infrastructure

```text
packages/core/src/domain/runtime
packages/core/src/infrastructure/runtimes
packages/core/src/infrastructure/acp
```

`domain/runtime` is the protocol-neutral port: launch preparation, normalized options, non-secret metadata, and capability inference. `DevinRuntime` implements packaged/external executable resolution, environment filtering, credential-source classification, isolated XDG configuration, project permission-config summary, and session metadata.

`infrastructure/acp` owns process spawning, process-group cleanup, bounded stderr, SDK connection construction, ACP methods, and the deterministic simulator. Only this layer constructs SDK transports.

### Persistence infrastructure

```text
packages/core/src/infrastructure/persistence
```

`WorkerStore` owns JSONL events, snapshots, replay, redaction/capping, restrictive file permissions, and the reducer that materializes `WorkerRecord`. Decision intent and dispatch are separate events so a crash does not silently rewrite history.

### Workspace infrastructure

```text
packages/core/src/infrastructure/workspace
```

Owns deterministic git worktree creation and collision behavior. Worktrees are never auto-deleted.

### Langfuse telemetry

```text
packages/core/src/infrastructure/langfuse
```

Optional telemetry export with redaction, bounded queues, checkpoints, and no control-plane authority.

### Pi interface / composition

```text
packages/pi-extension/src
packages/pi-extension/src/supervisor
packages/pi-extension/src/ui
```

This is the interface adapter and composition root. It registers tools/commands/widgets, translates Pi context into use cases, marks viewer decisions as human, renders compact state, and loads operator authority configuration. It does not write journal files directly or reimplement worker invariants.

## Dependency rule

Dependencies point inward:

```text
Pi extension → application/core ports → domain
infrastructure → domain/application abstractions
domain → no infrastructure, Pi, process, or ACP SDK imports
```

The generated `vendor/core.mjs` is an packaging artifact, not a source of truth.
