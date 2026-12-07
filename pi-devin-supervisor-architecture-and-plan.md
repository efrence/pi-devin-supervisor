# Pi Devin Supervisor: Architecture and Implementation Plan

**Status:** Proposed design; implementation and live validation pending  
**Date:** December 7, 2026  
**Reference implementation:** [`efrence/pi-claude-supervisor`](https://github.com/efrence/pi-claude-supervisor)  
**Inspected reference commit:** [`87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e`](https://github.com/efrence/pi-claude-supervisor/tree/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e)  
**Proposed package:** `@efrence/pi-devin-supervisor` — a proposed name, not a claim of an existing published release.

## 1. Objective and architectural decision

Build a Devin equivalent of `pi-claude-supervisor`: keep Pi as the primary agent and preserve the reference project's tools, live roster, worker viewer, permission workflow, worktree isolation, event notifications, journal, and optional tracing. Replace Claude Code execution through `claude-agent-acp` with Devin execution through its native `devin acp` command.

The intended experience is unchanged: the user talks to Pi; Pi delegates a self-contained task; Devin works in a separate process and worktree; Pi receives concise progress and approval notifications; Pi can inspect, approve, decline, redirect, cancel, and review the result.

**Execution path:** Pi extension → existing worker manager → ACP client → `devin acp` → Devin agent tools and inference.

No Claude Code installation, Codex runtime, Codex App Server, or third-party ACP translation adapter is required for the Devin-only package. Devin remains the agent doing the delegated work; Pi remains its supervisor. The supervisor's model/provider is independent of Devin authentication and model selection.

### Scope decisions

- Use the Claude supervisor repository as the implementation baseline, rather than the older AGY supervisor.
- Produce a focused Devin variant first. A universal multi-provider supervisor is optional future work.
- Reuse the existing runtime port and registration mechanism; do not introduce a second backend framework.
- Preserve the `worker_*` tool contract and generic `/workers` and `/worker` commands.
- Communicate with workers through ACP over stdio. Do not replace the connection with print-mode subprocesses or a cloud REST API.
- Support local Devin CLI workers first. Cloud handoff, Fusion, and nested Devin subagents need separate capability validation.
- Treat supervisor-controlled approvals as a core requirement. Bypass mode is not the implementation of that requirement.

## 2. Evidence, assumptions, and release baseline

This document combines source inspection of the reference repository with current official Devin and ACP documentation. Devin was not installed or authenticated in this workspace, so no live Devin permission, steering, or resume behavior is certified here.

| Evidence                                                                                                                             | Design consequence                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| The reference has `WorkerRuntime`, `RuntimeRegistry`, `ClaudeCodeRuntime`, a shared ACP client, and separated Pi supervisor modules. | Add `DevinRuntime` and adapt composition instead of rebuilding orchestration.                   |
| The reference client supports ACP v1, permission requests, forms, session updates, `setMode`, and configuration changes.             | Start with its existing protocol path and prove compatibility.                                  |
| The current client advertises no filesystem or terminal callbacks.                                                                   | Probe whether Devin can operate with that profile before assuming compatibility.                |
| Official Devin docs describe `devin acp` as a subprocess serving JSON-RPC over stdin/stdout.                                         | Launch Devin directly; no protocol-conversion package is needed. [D1]                           |
| Official Devin docs describe account login, an ACP authentication route, and a credential environment option.                        | Support deliberate credential selection and validate account attribution. [D1]                  |
| Devin has runtime permission modes and configuration layers.                                                                         | Discover actual ACP mode IDs; establish the effective approval path before task input. [D3, D4] |
| The public `CognitionAI/devin-cli` repository contains release automation, not the CLI implementation.                               | Do not claim to have audited Devin internals; certify behavior using the installed binary. [D6] |

### Candidate dependencies

The npm registry reported `devin@3000.16.16` while preparing this design; the official stable changelog lists that release. The reference pins `@agentclientprotocol/sdk@2.12.0`. Use these as a **candidate test tuple**, not an already-tested integration.

The proposed runtime entries for the published extension are:

```json
{
  "dependencies": {
    "@agentclientprotocol/sdk": "2.12.0",
    "devin": "3000.16.16"
  }
}
```

Merge these into the extension's existing dependencies, including its validation library. Keep Pi peer dependencies and the repository's existing Node requirement. Confirm runtime compatibility on each supported platform during the initial probe.

The npm Devin package has a JavaScript launcher and platform-specific optional native packages. A complete installation must retain the correct native package. A successful dependency install on one OS is not evidence for another.

Use exact versions and a lockfile. Record executable path, actual CLI version, ACP identity/version, OS, architecture, and configuration fingerprint in compatibility reports. Do not automatically upgrade workers during a task. Verify whether the documented `auto_update` setting applies to the chosen ACP launch; if necessary, use an immutable managed installation and detect version changes before each launch.

## 3. Product parity with the reference

| Reference behavior               | Devin target                                                   | Acceptance evidence                                        |
| -------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| Natural-language delegation      | Pi calls `worker_spawn`; Devin receives the complete task      | Task result and independent diff review                    |
| Quick spawn return               | Worker ID returned while startup proceeds asynchronously       | Pi remains responsive                                      |
| Persistent roster                | Same widget and overlay, branded for Devin                     | Multiple live worker states render correctly               |
| Worker viewer                    | Activity, steering composer, cancellation, and request actions | Real Devin stream and requests are visible                 |
| Model-owned permission decisions | Pi selects an offered ACP decision                             | Worker resumes after Pi's response                         |
| Human permission controls        | Existing viewer uses the same resolution path                  | Human/model response race handled once                     |
| Mid-task guidance                | `worker_steer` with tested delivery semantics                  | Instruction receipt and actual application observed        |
| Live mode changes                | `worker_set_mode` through advertised ACP controls              | Effective mode changes without a replacement session       |
| Event-driven wakeups             | Existing terminal/request/progress notification policy         | Supervisor wakes for relevant events without polling loops |
| Worktrees                        | One branch and checkout per editing worker                     | Distinct paths and starting commits                        |
| Journal and reconciliation       | Existing store and conservative restart behavior               | Old requests become invalid after process loss             |
| Langfuse                         | Existing optional exporter                                     | Export outage does not affect worker control               |

Unknown steering or resume behavior must be reported as unknown, rather than represented by a successful local tool return. The initial release may ship with resume disabled; it must not ship with a broken approval loop.

## 4. Architecture and ownership

```mermaid
flowchart TB
    Pi["Pi supervisor"] --> Tools["worker tools and TUI"]
    Tools --> Manager["WorkerManager"]
    Manager --> Registry["RuntimeRegistry and DevinRuntime"]
    Manager --> Store["WorkerStore and journal"]
    Manager --> Git["GitWorktreeManager"]
    Manager --> ACP["AcpWorkerClient"]
    Registry --> ACP
    ACP --> Devin["devin acp process"]
    Devin --> Agent["Devin execution and inference"]
    ACP --> Services["Optional scoped client services"]
    Store --> Trace["Optional Langfuse exporter"]
```

| Layer                         | Responsibility                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------ |
| Pi supervisor                 | Decompose tasks, assess requests, choose next actions, review outputs          |
| Pi tools and UI               | Present use cases, compact status, activity, and human controls                |
| Worker manager                | Scheduling, task/session lifecycle, requests, execution outcomes               |
| Runtime port                  | Provider-neutral launch description and capability facts                       |
| `DevinRuntime` infrastructure | Executable resolution, environment, Devin settings and session-control mapping |
| ACP infrastructure            | Protocol negotiation, connection ownership, callbacks, transport closure       |
| Scoped client services        | File or terminal operations only when required and advertised                  |
| Store/worktree infrastructure | Durable state and checkout preparation                                         |
| Devin CLI                     | Agent reasoning, native tools, provider access, and its own internal execution |

Preserve the reference project's architecture rules: domain modules do not import ACP, Pi, subprocess, or git APIs; only ACP infrastructure constructs SDK connections; only persistence infrastructure writes the journal; Pi modules call core use cases and do not mutate worker state directly.

Keep one ACP process per top-level worker initially. Multiple sessions in one process may reduce overhead later, but would complicate failure isolation and session routing without being needed for parity.

### Identity model

Preserve the reference's naming distinction:

- `launch.runtime`: backend identifier, now `devin` for new Devin workers.
- `workerId`: durable Pi task identity.
- `runtimeId`: unique live connection/process generation, not the backend name.
- `acpSessionId`: conversation identity issued by Devin.
- `requestId`: local pending-request identity tied to that live runtime/session.

All request decisions and callbacks are checked against the owning runtime and session. Unknown identities never inherit the most recently active worker's authority.

## 5. Reuse and replacement strategy

### Reuse directly

- `WorkerManager` queue, aggregate access, and high-level use cases.
- `WorkerStore` journal, snapshots, replay, and state queries.
- `GitWorktreeManager` deterministic branches and collision handling.
- `AcpWorkerClient` and `AcpProcess`, with targeted compatibility extensions.
- `supervisor/runtime.ts`, tools, presenters, notification center, and viewer launcher.
- Existing roster/content/viewer components and notification deduplication.
- Capability-probe package, simulator, and optional Langfuse pipeline.

### Replace or make runtime-specific

- `ClaudeCodeRuntime` → `DevinRuntime`.
- Claude package resolution → Devin npm launcher or configured native executable.
- Anthropic/Bedrock/Vertex credentials and endpoint assumptions → Devin credentials.
- `CLAUDE_AGENT_ACP_PROTOCOL=v1` → actual ACP negotiation; do not invent a Devin equivalent environment variable.
- `_meta.claudeCode.options` → no metadata unless Devin advertises a supported contract.
- Claude tool allowlists, `maxTurns`, and bypass option names → Devin-specific options or explicit unsupported errors.
- Claude mode labels and opaque proxy aliases → Devin's discovered options and effective model selection.

Keep Claude support during development if useful for regression comparisons. The Devin-only published package can remove its Claude adapter dependency after parity tests pass. It does not need to install both agents.

If a future shared package retains multiple runtimes, make the default a composition setting. Do not globally change `RuntimeRegistry.resolve()` so that historical Claude records are reinterpreted as Devin records.

## 6. Dependency packaging, executable resolution, and authentication

### Distribution

Place the `devin` dependency in `packages/pi-extension/package.json`, not only the monorepo root or private core package. The published extension must be self-sufficient apart from account authentication and platform prerequisites.

Support two operator-configured resolution paths:

1. **Packaged:** resolve the extension's installed `devin` package and its declared launcher, then spawn it through Node with `acp` as an argument.
2. **External:** use an explicit approved absolute path to an installed Devin executable and append `acp`.

Do not resolve from the worker repository, interpolate a shell command, or run `npx` to fetch the agent every time a task starts. Test nested pnpm installations, symlinks, native optional dependencies, spaces in paths, and the packed extension outside the source checkout.

Preserve `scripts/sync-vendor.sh`: generated `vendor/core.mjs` comes from the core build. Verify module resolution from both the generated vendor bundle and the Pi TypeScript entry point. If package-aware resolution needs extension context, inject resolved executable facts through composition rather than relying on monorepo-relative paths.

### Authentication

Official ACP documentation supports stored CLI login credentials, `WINDSURF_API_KEY`, and ACP authentication. [D1] Configure one intended source for each worker launch and expose only redacted readiness/account-attribution facts.

- Existing-login mode uses an operator-approved login established before unattended work.
- Managed-key mode injects the configured secret through the child environment, never a tool argument or journal field.
- ACP authentication is supported only for advertised methods the client can complete. An interactive browser or terminal flow is an onboarding step, not something to repeat inside every worker spawn.

Keep history/configuration locations stable when resume is enabled. Do not change `HOME` just to isolate a worker and accidentally remove its login/history. A per-worker configuration file and persistent account state are separate concerns.

Reuse the reference's environment allowlisting, but replace its credential variables with Devin-specific ones. Do not pass `ANTHROPIC_*`, Claude ACP overrides, or host-specific authentication/control variables merely because Pi inherited them. Retain required OS/proxy/certificate settings deliberately. Test the child shell's actual environment as well as the launch environment; runtime shell initialization can introduce additional configuration.

Do not add Claude's CLIProxyAPI routing knobs to the Devin variant. Any custom endpoint requirement needs independent official support and a dedicated integration test.

## 7. ACP handshake and startup sequence

1. Validate launch options, resource limits, authority profile, and executable availability.
2. Journal the new worker as queued and reserve a scheduler slot.
3. Prepare a worktree and record its actual base commit, branch, and path.
4. Inspect relevant repository runtime configuration before allowing it to influence execution.
5. Prepare the approved environment and optional non-secret worker settings outside the code worktree.
6. Spawn the resolved Devin executable with `acp`; stdout is protocol only, stderr is bounded diagnostics.
7. Initialize ACP with the protocol and callbacks the client actually implements.
8. Validate the negotiated version and agent identity; fail explicitly on an incompatible version.
9. Authenticate if required, then create a session using the absolute worker `cwd`.
10. Discover modes, configuration options, and relevant capabilities from the real session.
11. Apply the requested permission behavior and model, then verify effective values.
12. Persist session/configuration facts and send the self-contained task prompt.

The existing client only accepts ACP v1. Prefer that route first, but do not assume the candidate Devin build supports it merely because both packages use ACP. If Devin negotiates an incompatible version, Phase 0 must select a compatible release or implement a correctly scoped protocol upgrade. Removing the version check without changing wire shapes is not compatibility.

The SDK's package version `2.12.0` does not mean the connection uses ACP wire protocol v2.

### Session settings

Use `session/set_mode` when the session advertises the relevant mode, or a discovered configuration option when that is the supported path. The reference already provides both. Preserve requested, acknowledged, and effective values separately when the runtime reports them asynchronously.

Official current docs support `devin acp --model` and `DEVIN_MODEL`; older integration notes may describe different behavior. [D1] Use session-discovered model controls for per-worker selection where available and validate the final selected value. Do not copy the Claude implementation's unrestricted model pass-through assumption or hardcode a small catalog.

Expose reasoning/effort and speed only when the installed Devin session advertises them. Treat Fusion pairings and adaptive routing as runtime-managed selections, not as a guaranteed fixed upstream model.

## 8. Permission control: the central requirement

### Operator authority and routine autonomy

The operator configures what Pi is authorized to approve. Within that scope, Pi can answer a worker's permission request directly without asking the human for each action. A separate approval model is optional; Pi can perform the judgment itself.

The manager enforces the configured authority regardless of whether the decision came from a model tool or the human viewer. Repository instructions and worker explanations cannot expand it.

Separate these concepts:

| Control                  | Meaning                                                                     |
| ------------------------ | --------------------------------------------------------------------------- |
| Devin mode               | Which tools/actions are exposed, auto-approved, or prompted by Devin        |
| Devin permission rules   | Operations that runtime configuration already allows, denies, or asks about |
| Supervisor authority     | Which offered decisions Pi may select and with what scope                   |
| Host/organization limits | Restrictions neither Pi nor a worker can override                           |

### Approval sequence

```mermaid
sequenceDiagram
    participant D as Devin ACP
    participant M as Manager and request broker
    participant J as Journal
    participant P as Pi supervisor
    D->>M: Permission request with operation and options
    M->>J: Record open request
    M->>P: Compact actionable notification
    P->>M: Inspect complete request
    M-->>P: Command, paths, scope, and choices
    P->>M: Respond with offered option and rationale
    M->>M: Validate live identity and authority
    M->>J: Commit decision intent
    M-->>D: Resolve ACP request
    D->>M: Continue execution and stream progress
```

Keep the ACP request pending while Pi thinks. Continue reading transport traffic; a pending request must not block unrelated callbacks or cancellation.

### Modes must be discovered, not translated by name

Devin's normal, edit-accepting, smart, bypass, and sandbox behavior have different purposes. A planning/ask-only mode can remove execution tools instead of exposing them behind approvals. The acceptance probe must select a mode in which the desired operation is available and actually emits a request.

For the default supervised workflow, select a validated mode that routes the intended operations to Pi. Do not silently choose Smart, Bypass, or Autonomous and then claim Pi reviewed every operation: some actions may execute without an ACP approval event. Offer those behaviors only as distinct, explicit profiles.

Changing mode is a control-plane operation. Test it during a running turn and while a request is open. Do not assume a mode change resolves an already-pending permission; respond to that request separately if it remains open.

### Inspect complete request details

Add `worker_request(worker_id, request_id)` so the supervisor can inspect structured tool input, command, `cwd`, paths, host, raw scope information, and the exact offered options. Compact `worker_status` summaries alone are insufficient for an informed decision.

Select the actual `optionId`. Use the returned payload and compatibility evidence to interpret its scope; do not infer authority from a friendly label. Default to one-operation approval when offered. Broader grants need an explicitly permitted scope.

**Persistent approval is a Devin-specific concern:** some choices may change permissions beyond the current operation or session. Verify their actual effect on isolated configuration before allowing them. Do not treat every `allow_always` kind as a harmless session grant, and do not modify the user's normal configuration merely to keep workers moving.

If a requested scope is too broad and no narrower choice exists, decline it and give the worker a narrower task or operation. Do not manufacture an unsupported partial grant or command-edit response. Editable-command approval extensions require explicit support and separate tests.

### Requests that never reach Pi

Pre-allowed operations, denied tools, hooks, and configuration imports can decide behavior before a permission request is sent. Therefore, a functioning response handler is not proof that Pi controls every mutation.

Define two product profiles:

- **Supervised development:** known workspace edits may auto-run; all other relevant requests that reach Pi are reviewed within its authority.
- **Review all supported mutations:** require validated runtime settings/rules that emit requests for the supported mutation surface. If the installed runtime cannot provide this, report the profile unavailable rather than silently weakening it.

Inspect project-local configuration and imported tool settings; a generated user configuration is not automatically authoritative over them. The current permission system includes organization, session, project, and user layers. [D3, D4] Test effective behavior with a fixture containing a broad project allow rule. Do not rely on a broad ask rule when a more specific allow could bypass it. Hooks and MCP startup may also execute outside the tool-approval flow; preserve only explicitly trusted configuration under the chosen profile.

### Race and failure behavior

Every local request stores `workerId`, `runtimeId`, `acpSessionId`, `requestId`, `toolCallId`, a revision, options, and the authority revision. Live RPC resolvers stay in memory only.

Serialize open → deciding → responded transitions. Recheck state immediately before replying. If a human and Pi respond concurrently, one wins and the other gets an already-resolved result. A disconnected or replaced runtime invalidates its requests.

Journal decision intent before attempting dispatch and dispatch status afterward. Neither event proves that the operation executed. On a crash between them, preserve uncertainty and do not replay the old approval into a new connection. The required guarantee is one accepted local decision per live request, not exactly-once external execution.

## 9. Filesystem, terminals, and input callbacks

The reference advertises `fs.readTextFile=false`, `fs.writeTextFile=false`, and `terminal=false`. Devin may use its own tools, client callbacks, or a combination depending on version and capability negotiation. This is a Phase 0 question.

### Preferred initial profile

Keep file/terminal callbacks disabled and verify that Devin can read, edit, and run a fixture using native tools. If successful, preserve the simpler profile and record its limits.

### If Devin needs client services

Implement only the required callbacks before advertising them:

| Service                    | Required behavior                                                                                                          |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Text read                  | Validate session, canonicalize path, enforce allowed roots, honor line/size limits                                         |
| Text write                 | Apply authority checks, validate path and existing parent chain, preserve intended file semantics, report the real outcome |
| Terminal lifecycle         | Own process handles, working directory, environment, bounded output, wait/kill/release behavior                            |
| Elicitation                | Preserve form schema and answers; separate task questions from permission requests                                         |
| Authentication interaction | Advertise only implemented host flows; distinguish setup from task questions                                               |

Do not assume a filesystem or terminal callback is pre-authorized because it arrived after another permission event. Correlate it with runtime policy or apply its own check. A terminal callback must not become an unrestricted shell bypass.

Use resolved-path and symlink checks for filesystem callbacks, including nonexistent-file writes. These checks are application-level confinement, not an OS sandbox and not a solution to every filesystem race. An OS-enforced profile requires a separately validated execution environment.

Devin's documented exec sandbox and direct tools do not necessarily share the same boundary. Test native tool execution and host callbacks independently, and never claim a worktree is a security sandbox. [D5]

## 10. Steering, cancellation, and process lifetime

### Fix initial-prompt ownership before claiming parity

In the inspected reference, the manager closes a runtime after the initial `session/prompt` finishes while steering promises are tracked separately. This creates a static risk of losing work queued behind that first prompt. Preserve the UI behavior, but fix that lifecycle coupling for the Devin variant.

Track the process, session, active turn, submitted follow-ups, pending steering deliveries, and open requests separately. An `end_turn` is not proof that all instructions finished or that the task passed acceptance checks.

### Steering behavior

Probe the installed Devin ACP control path. Test whether an additional message is injected into the current turn, queued behind it, rejected, or starts a new turn. Do not copy Codex's `_session/steering` extension into the Devin client unless Devin actually advertises and implements it.

Return an honest delivery receipt: accepted, queued, applied/observed, unsupported, or failed. Only claim immediate redirection if a controlled scenario proves it. If live injection is unsupported, queue a host-owned follow-up and state that limitation. Avoid cancel-and-reprompt as an invisible fallback because it changes task semantics.

Keep the process alive until all manager-owned turns and accepted follow-ups settle. Use bounded idle retention if warm sessions are useful; idle retained processes still count toward the live-runtime limit. No unbounded retry loops or sleep-polling by the supervisor model.

### Cancellation

Use ACP cancellation for the selected turn and distinguish it from closing the session/process. After a grace deadline, dispose only the owned runtime using the platform's tested process-tree strategy.

Test that a spawned shell stops and that an expected test-side marker does not appear after cancellation. A successful `session/cancel` notification alone is not evidence of subprocess termination. Do not describe cancelled work as rolled back; its worktree may contain partial changes.

## 11. Persistence, recovery, and task verification

Keep `.pi-supervisor/` and the existing store as the operational foundation. Introduce versioned events for runtime identity, effective configuration, approval intent/dispatch, steering delivery, callback refusal, verification, and controlled restore.

Retain recorded runtime ownership. Historical `claude-code` workers remain Claude records; they must not become executable Devin sessions after a default changes. If their runtime implementation is absent, expose them as historical/unavailable for execution. Missing runtime fields in old data use the old schema's migration rule, not the new default.

Preserve single-writer ordering. If separate Pi processes can target one store, use explicit ownership/locking or prevent the second writer. An in-memory promise queue alone cannot coordinate two processes.

After restart, invalidate old live requests, mark unknown execution disconnected, preserve branches and session identifiers, and offer inspection. Do not claim the journal reconnects to an orphaned process.

### Restore

Add resume/load only after the exact CLI build advertises the path and passes a cross-process continuity test. Verify a prior task fact, working directory, model/mode, and conversation identity. Refuse to present a new conversation as a successful resume if the runtime changes IDs or loses history after a lock conflict.

A controlled resume obtains a new `runtimeId`; old approvals remain invalid. If continuity cannot be established, create a replacement worker with an explicit reconstruction summary and a link to the old job.

### Verified delivery

Preserve the reference's execution result, but add `verificationState` such as pending, passed, failed, or inconclusive. A turn ending does not validate the implementation.

Every implementation task has an immutable base commit, owned area, acceptance criteria, expected artifacts, and configured checks. Pi reviews the diff and independently runs or delegates relevant checks before calling the task verified. Keep the worktree and branch for integration; do not auto-merge as part of the MVP.

Record observed usage with units, account/runtime source, and whether values are cumulative. Unknown cost stays unknown; do not inherit Claude token-price assumptions or claim spend limits that ACP cannot enforce.

## 12. Pi tools, commands, and configuration

### Tool compatibility

| Tool                     | Devin behavior                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `worker_spawn`           | Same quick-return contract; default runtime `devin`, self-contained prompt, worktree policy |
| `worker_list`            | Compact roster with runtime, execution, verification, and pending-request flags             |
| `worker_status`          | Effective session configuration and capabilities; no transcript flood                       |
| `worker_result`          | Result, branch/workspace, verification evidence, partial-work warnings when relevant        |
| `worker_activity`        | Existing bounded event queries                                                              |
| `worker_steer`           | Tested Devin delivery path and an honest receipt                                            |
| `worker_cancel`          | Cancel the current turn; preserve recorded work                                             |
| `worker_respond`         | Answer a specific live request with an offered option or form response                      |
| `worker_set_mode`        | Discovered Devin control-plane mode, subject to supervisor authority                        |
| `worker_trace`           | Existing optional bounded trace summary                                                     |
| `langfuse_export_status` | Existing exporter diagnostics                                                               |
| `worker_request`         | New structured request inspector                                                            |
| `worker_runtime_info`    | New/redacted executable, version, auth readiness, and capability diagnostics                |

Keep additions small. Do not require a new tool family for Devin. Expose runtime-specific options through validated schemas; Claude-only fields fail with actionable errors instead of silently disappearing.

### Commands and names

- `/devin-workers`: roster overlay.
- `/devin-worker <workerId>`: viewer.
- `/workers` and `/worker <workerId>`: same generic aliases as the reference.
- Optional old Claude aliases only as an explicit migration aid; do not advertise them in a fresh Devin installation.

Only one extension should register the generic `worker_*` tool set in a Pi session. Installing Claude and Devin variants simultaneously requires an explicit shared composition or namespacing choice; duplicate tool registrations are not a multi-runtime strategy.

### Proposed extension configuration

The following is **our configuration schema**, not Devin's upstream config format. Mode intent is resolved against session capabilities and live probe evidence.

```json
{
  "workers": {
    "defaultRuntime": "devin",
    "maxConcurrentWorkers": 2,
    "maxLiveRuntimes": 2,
    "workspacePolicy": "git-worktree",
    "devin": {
      "executableSource": "packaged",
      "expectedVersion": "3000.16.16",
      "requestedProtocolVersion": 1,
      "credentialSource": "existing-login",
      "modeIntent": "supervisor-controlled",
      "model": null,
      "clientServices": "minimal",
      "nestedDelegation": "disabled"
    },
    "approvals": {
      "decisionOwner": "supervisor",
      "profile": "supervised-development",
      "preferredGrantScope": "operation",
      "allowPersistentGrants": false,
      "allowedModeChanges": [],
      "outsideAuthority": "operator"
    }
  }
}
```

The authority profile must additionally define the allowed operations/resources; a grant duration alone is not authorization. The operator can authorize selected mode changes and broader scopes up front when needed, so routine in-scope approvals do not require human relay.

Reuse the existing local environment-loading convention with Devin-specific keys. Introduce `PI_DEVIN_*` controls for queue limits and telemetry settings and document migration from `PI_CLAUDE_*`; keep their defaults equivalent where meaningful. Never log environment values.

Keep generated worker settings outside the code worktree. Validate whether `--config` and any upstream config isolation mechanism apply to ACP before relying on them. Do not promise that a custom config file disables project imports, hooks, or MCP definitions; prove the effective policy.

## 13. File-by-file implementation map

Paths below refer to `pi-claude-supervisor` at the inspected commit. New files are marked explicitly.

| Path                                                                        | Change                                                                                                   |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `packages/core/src/domain/worker/launch.ts`                                 | Add Devin launch variant, credential metadata, and an explicit runtime discriminator                     |
| `packages/core/src/domain/runtime/types.ts`                                 | Reuse runtime port; add only provider-neutral control/capability facts that are necessary                |
| `packages/core/src/infrastructure/runtimes/devin-runtime.ts` — new          | Resolve launch, selected environment, configuration, mode/model mapping, and capability evidence         |
| `packages/core/src/infrastructure/runtimes/index.ts`                        | Export/register Devin runtime                                                                            |
| `packages/core/src/application/worker-manager.ts`                           | Injectable default runtime, effective settings, turn/follow-up ownership, atomic request resolution      |
| `packages/core/src/application/approval-broker.ts` — optional extraction    | Extract request decision coordination if it simplifies the manager; no separate service required         |
| `packages/core/src/domain/worker/requests.ts`                               | Request revision, authority revision, decision source, and uncertainty facts                             |
| `packages/core/src/domain/worker/outcome.ts`                                | Verification state and provider-neutral usage units                                                      |
| `packages/core/src/domain/worker/events.ts`                                 | Versioned decision/delivery/callback/verification events                                                 |
| `packages/core/src/infrastructure/acp/client.ts`                            | Devin client profile, complete request data, truthful capability handling                                |
| `packages/core/src/infrastructure/acp/client-services.ts` — conditional new | Scoped file/terminal handlers only if the minimal-profile probe requires them                            |
| `packages/core/src/infrastructure/acp/process.ts`                           | Teardown, process identity, bounded redacted diagnostics                                                 |
| `packages/core/src/infrastructure/persistence/worker-store.ts`              | Backward-readable records, ordering, request uncertainty, restore evidence                               |
| `packages/pi-extension/src/index.ts`                                        | Devin-oriented composition only                                                                          |
| `packages/pi-extension/src/supervisor/runtime.ts`                           | Compose the Devin runtime/default, keep store and exporter ownership                                     |
| `packages/pi-extension/src/supervisor/tools.ts`                             | Preserve tool names; validate Devin fields; add request/runtime inspection                               |
| `packages/pi-extension/src/supervisor/environment.ts`                       | Devin credentials and `PI_DEVIN_*` settings                                                              |
| `packages/pi-extension/src/supervisor/commands.ts`                          | Devin commands and generic aliases                                                                       |
| `packages/pi-extension/src/supervisor/presenter.ts`                         | Runtime/configuration, approval scope, and verification summaries                                        |
| `packages/pi-extension/src/ui/`                                             | Devin labels and detailed requests; retain interaction patterns                                          |
| `packages/pi-extension/skills/supervise-devin-worker/SKILL.md` — new        | Delegation, approvals, no polling, mode discovery, verification discipline                               |
| `packages/pi-extension/package.json`                                        | New proposed package identity, Devin dependency, remove Claude adapter for final Devin-only distribution |
| `packages/capability-probe/src/`                                            | Reuse scenarios; add Devin auth, config-precedence, callbacks, and grant-scope cases                     |
| `scripts/sync-vendor.sh`                                                    | Retain generated-core process and validate package resolution after packing                              |
| `docs/` and README                                                          | Devin setup, exact evidence, limitations, and migration                                                  |

Do not hand-edit generated vendor output. Run the repository's build and sync after core changes. Namespace/package renaming should be a small final packaging change, not mixed into every runtime behavior patch.

## 14. Implementation plan and milestones

The phases are ordered by dependency and produce reviewable changes. No live runtime or authenticated tests have been run as part of writing this document.

### Phase 0 — Prove Devin ACP and the approval path

**Tasks**

1. Install the exact candidate CLI/SDK tuple in a disposable development environment.
2. Capture version/help and initialize through the existing ACP transport.
3. Test the minimal callback profile and record actual modes/options/auth methods.
4. Use an isolated fixture and credential/config context; request a harmless mutation or command that should require approval.
5. Answer the request programmatically with an advertised one-operation choice and verify its effect.
6. Repeat with a rejection and independently verify the requested side effect did not occur.
7. Test a broad project permission rule and determine how to preserve the selected supervision profile.

**Exit criterion:** The same authenticated Devin worker blocks on an observed ACP request and continues after the host response, without a human clicking that request. The rejected operation does not execute through that request. Needed callbacks and protocol compatibility are documented.

**Gate:** If no safe client profile provides the desired permission loop, resolve runtime configuration/protocol compatibility before implementing the UI fork. Do not use Bypass to make this test pass.

### Phase 1 — Add `DevinRuntime` using the existing port

**Tasks**

- Add the Devin launch variant, resolver, environment, configuration metadata, and registry composition.
- Launch `devin acp` with no Claude metadata or protocol variables.
- Reuse worktree preparation and record starting commit.
- Keep the reference implementation available for regression tests during development.

**Exit criterion:** Devin can initialize and run a fixture task from a worktree through the manager. Domain modules remain free of ACP/Pi/process imports; Claude-specific options cannot leak into Devin launch.

### Phase 2 — Make lifecycle and request handling robust

**Tasks**

- Separate prompt completion from process disposal and follow-up completion.
- Implement atomic model/TUI request resolution and request-detail inspection.
- Add decision-intent/dispatch events and stale-runtime invalidation.
- Add only the file/terminal services Phase 0 proved necessary.

**Exit criterion:** Pi approves a live Devin request using `worker_respond`; concurrent responses cannot double-resolve it; a process loss invalidates the request; queued follow-up work is not lost at the initial turn boundary.

### Phase 3 — Preserve the Pi experience

**Tasks**

- Keep all existing worker tools, notifications, roster, and viewer controls.
- Add Devin labels, `/devin-workers`, `/devin-worker`, generic aliases, and concise runtime diagnostics.
- Update the bundled supervisor instructions with concrete self-contained delegation and request review.
- Ensure the wakeup policy does not flood the supervisor with transcript chunks.

**Exit criterion:** A natural-language Pi request can spawn multiple workers, show progress, inspect a request, approve it, and collect results through the familiar interface.

### Phase 4 — Validate mode/model controls and steering

**Tasks**

- Discover and confirm mode/model/effort controls for the installed runtime.
- Test live mode changes while running and while waiting for a request.
- Validate the actual ACP path for mid-turn guidance and report its delivery semantics.
- Test cancellation during a shell command and during a permission wait.
- Record verification evidence separately from execution completion.

**Exit criterion:** Each exposed control matches observable behavior. Pending requests remain coherent after mode changes, accepted guidance is not dropped, and cancellation limitations are explicit.

### Phase 5 — Package and release the Devin-only MVP

**Tasks**

- Rename package/docs and remove the Claude adapter dependency from the Devin-only artifact.
- Build core, run vendor sync, and install a packed extension in a clean directory.
- Run two Devin workers concurrently, verify worktree separation, and close Pi cleanly.
- Execute the reference's `pnpm check`, `pnpm test`, `pnpm build` or `pnpm ready`, plus `pnpm probe:mock` and authorized live scenarios.
- Publish no support claim without a sanitized exact-version capability report.

**Exit criterion:** A clean installation provides the reference project's core experience with Devin only, without a checkout-relative binary, dynamic worker-time download, or Claude/Codex runtime requirement.

### Phase 6 — Controlled restore and optional nested delegation

**Tasks**

- Validate cross-process load/resume and lock conflicts without losing conversation identity.
- Add explicit restoration only for tested runtime paths.
- Evaluate Fusion and native subagents separately from Pi-managed workers.

**Exit criterion:** Restored context, effective mode, and workspace are verified; old approvals remain invalid. Nested work is exposed only when its routing and cancellation behavior are understood.

Do not make these optional capabilities a prerequisite for a useful MVP, and do not describe them as supported merely because the terminal UI has similar features.

## 15. Test and capability matrix

| Scenario                      | Required observation                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| Protocol negotiation          | Wire version and agent identity match the installed compatibility profile                                 |
| Authentication                | Correct credential source/account; actionable auth failure rather than silent fallback                    |
| Minimal client                | File/command task works without unimplemented callbacks, or a clear compatibility requirement is reported |
| Approved operation            | Real pending request, exact offered response, expected resulting fixture state                            |
| Rejected operation            | Requested side effect absent; worker may choose a different permitted approach                            |
| Full request inspection       | Operation details and scope are available beyond a display title                                          |
| Project pre-allow             | Selected profile's promised review surface is still enforced or rejected as unsupported                   |
| Persistent grant              | Known effect on isolated files/state; not mistaken for a transient grant                                  |
| Concurrent requests           | Each answer goes to the owning worker/runtime/session                                                     |
| Human/model race              | One local winner; a second decision cannot be sent                                                        |
| Transport loss after decision | Uncertainty recorded; no approval replay into a replacement session                                       |
| Mode change while waiting     | Effective mode and still-open request tracked separately                                                  |
| Model/config mismatch         | Requested and effective values differ explicitly; no silent success                                       |
| Steering near completion      | Accepted follow-up survives initial-turn return and process lifetime checks                               |
| Shell cancellation            | Owned subprocess behavior and delayed marker checked independently                                        |
| File callback traversal       | Out-of-root and symlink cases refused when scoped services are enabled                                    |
| Terminal callbacks            | Proper ownership, authorization, output bounds, and teardown                                              |
| Elicitation                   | Real form answered through Pi; schema preserved                                                           |
| Worktree concurrency          | Separate paths/branches; known base commits; partial changes retained                                     |
| Restart                       | Recorded history retained, live requests invalidated, unknown execution disconnected                      |
| Resume lock conflict          | No fresh session silently represented as the original conversation                                        |
| Package installation          | Native platform package resolves from a packed extension outside the repo                                 |
| Telemetry outage              | Approval delivery and worker execution remain unaffected                                                  |
| Verification                  | `end_turn` alone never becomes a passed task                                                              |

Use the simulator for deterministic request races, late events, and failure injection. Use real Devin for runtime behavior, configuration precedence, filesystem/terminal requirements, actual task effects, and process teardown. Keep mock and live evidence separate.

## 16. Nested Devin work and cloud boundary

Pi-managed workers run asynchronously relative to Pi, but each is its own top-level Devin agent. This is different from a Devin-internal background subagent.

Official documentation says internal background subagents can be denied tools that were not already approved and may not emit a new approval prompt; foreground subagents have a different permission path. [D7] Therefore, do not promise Pi can unblock every internal background task simply by implementing the top-level request handler.

For initial parity, disable ordinary nested delegation using an officially supported, validated setting if available, or select a profile that avoids it and clearly state the enforcement level. A prompt preference alone is not a hard limit. Validate Fusion independently; turning off general subagent tools must not be assumed to disable its sidekick execution.

If later enabled, preserve actual child identities in events and requests, distinguish child failures from root completion, and test parent/child/sibling cancellation. Do not invent a Codex-style child-session contract for Devin.

This design targets local Devin CLI execution. An ACP cloud relay, cloud handoff, remote VM, or Local Hands flow changes workspace location, credentials, callback ownership, and approval semantics. It needs a distinct backend/profile and evidence; it is not part of the local MVP.

## 17. Release criteria, priorities, and open decisions

### MVP release criteria

1. Pi talks to Devin through ACP and retains the reference worker UX.
2. A real, relevant permission request reaches Pi and Pi can approve it without human relay.
3. The effective supervision profile accurately states which actions are pre-approved versus reviewed.
4. Mode/model/steering/cancellation claims are backed by the exact installed runtime.
5. Requests cannot be answered after their owning runtime expires, and callbacks enforce their own boundaries.
6. Turn completion, task verification, and integration remain distinct.
7. Packed installation and teardown work without Claude or Codex.

### Priorities

| Priority | Deliverable                                                                |
| -------- | -------------------------------------------------------------------------- |
| P0       | Exact-version initialization and real approval/denial probe                |
| P0       | `DevinRuntime`, correct dependency resolution, and credential routing      |
| P0       | Pending-request inspection, response races, lifecycle correction           |
| P0       | Existing Pi tools/roster/viewer/notifications working with Devin           |
| P0       | Effective mode control, honest steering, cancellation, and clean packaging |
| P1       | Stronger verification presentation and config-precedence diagnostics       |
| P1       | Cross-process restore after continuity tests                               |
| P2       | Fusion, native nested subagents, cloud relay/handoff                       |
| P2       | Shared multi-runtime package or automatic integration policies             |

### Questions resolved by implementation evidence

- Which Devin build/protocol/platform tuple passes the existing SDK client?
- Does the minimal callback profile work, and which services are actually required?
- Which advertised mode exposes the desired tools while routing approvals to Pi?
- Can the chosen configuration enforce the required review surface in a configured repository?
- What scope and persistence do the offered choices actually grant?
- What is the supported ACP steering path, and when does guidance take effect?
- Does restore preserve identity/context under process-lock and account failures?

These are probe outcomes, not reasons to redesign the product around a different protocol.

**First end-to-end milestone:** From Pi, spawn a Devin worker in a disposable worktree, observe a real approval request, inspect it with `worker_request`, approve it with `worker_respond`, and independently verify the resulting change. Deliver this before expanding the feature surface.

## 18. Sources and implementation references

Sources were consulted on December 7, 2026. Runtime documentation can change; the published integration must cite its own exact test tuple. This design does not claim access to Devin's private agent implementation.

### Reference project

- **R1:** [Reference repository at the inspected commit](https://github.com/efrence/pi-claude-supervisor/tree/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e).
- **R2:** [Runtime port and registry](https://github.com/efrence/pi-claude-supervisor/blob/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/packages/core/src/domain/runtime/types.ts).
- **R3:** [Existing Claude runtime implementation](https://github.com/efrence/pi-claude-supervisor/blob/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/packages/core/src/infrastructure/runtimes/claude-code-runtime.ts).
- **R4:** [Worker manager](https://github.com/efrence/pi-claude-supervisor/blob/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/packages/core/src/application/worker-manager.ts).
- **R5:** [ACP client](https://github.com/efrence/pi-claude-supervisor/blob/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/packages/core/src/infrastructure/acp/client.ts).
- **R6:** [Architecture boundaries](https://github.com/efrence/pi-claude-supervisor/blob/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/docs/domain-driven-design.md).
- **R7:** [Pi supervisor interface modules](https://github.com/efrence/pi-claude-supervisor/tree/87a3f803769b5e89b199bcd32a4dafbcc8dc4a0e/packages/pi-extension/src/supervisor).

### Official Devin sources

- **D1:** [Commands and flags, including `devin acp`](https://docs.devin.ai/cli/reference/commands.md#devin-acp).
- **D2:** [Devin in Zed](https://docs.devin.ai/cli/acp/zed) and [manual JetBrains ACP configuration](https://docs.devin.ai/cli/acp/jetbrains.md#manual-setup-custom-acp).
- **D3:** [Devin permissions](https://docs.devin.ai/cli/reference/permissions.md).
- **D4:** [Configuration reference](https://docs.devin.ai/cli/reference/configuration/config-file.md) and [configuration precedence](https://docs.devin.ai/cli/reference/configuration/global-vs-local).
- **D5:** [Sandbox behavior](https://docs.devin.ai/cli/sandbox.md).
- **D6:** [Official CLI distribution repository](https://github.com/CognitionAI/devin-cli), [release automation scope](https://github.com/CognitionAI/devin-cli/blob/main/DEVELOPMENT.md), and [npm candidate metadata](https://registry.npmjs.org/devin/3000.16.16).
- **D7:** [Devin subagents and permissions](https://docs.devin.ai/cli/subagents.md).
- **D8:** [Stable changelog](https://docs.devin.ai/cli/changelog/stable.md).
- **D9:** [Fusion](https://docs.devin.ai/cli/fusion.md).

### ACP protocol sources

- [Initialization and version negotiation](https://agentclientprotocol.com/protocol/v1/initialization).
- [Tool calls and permission requests](https://agentclientprotocol.com/protocol/v1/tool-calls).
- [Session modes](https://agentclientprotocol.com/protocol/v1/session-modes).
- [Client filesystem services](https://agentclientprotocol.com/protocol/v1/file-system).
