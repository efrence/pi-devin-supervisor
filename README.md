# pi-devin-supervisor

**Run a fleet of independent coding workers from inside [Pi](https://github.com/earendil-works/pi).** `@efrence/pi-devin-supervisor` turns your Pi session into a supervisor that delegates implementation work to Devin CLI workers (`devin acp`) over the Agent Client Protocol — then watches them live, inspects their exact permission requests, answers them within explicit authority, steers them through the ACP session, and wakes itself up when a worker needs attention.

You keep talking to Pi. The workers do the long-running work in isolated processes and workspaces. Nothing they do ever floods your supervisor's context — you see exactly what you ask for, when you ask for it.

## What you get

- **Delegate in natural language** — tell Pi what you want built; it spawns workers with self-contained prompts in existing directories or disposable git worktrees.
- **A live mission-control TUI** — a persistent roster plus an interactive viewer per worker: activity stream, steering composer, cancellation, and explicit permission choices.
- **Real permission control** — inspect the exact command, workdir, permission rule, reported locations, and offered ACP options before responding. Operation-scoped approvals are the default; persistent grants and bypass are outside supervisor authority unless the operator explicitly configures them.
- **Event-driven supervision** — the supervisor is woken by infrastructure, not polling: terminal events and permission requests wake it immediately, meaningful progress wakes it throttled, and a heartbeat covers silence.
- **Journal-first operations** — every event lands in a local JSONL journal before anything else. Decision intent is recorded before dispatch, stale requests are invalidated after runtime loss, and disconnected workers are represented explicitly.
- **Optional Langfuse tracing** — OTLP export with bounded queues, backoff, disk checkpoints, and redaction. Strictly telemetry: never in the control path.

## Live UI inside Pi

| Command                    | What it does                             |
| -------------------------- | ---------------------------------------- |
| `/devin-workers`           | interactive overlay with the live roster |
| `/devin-worker <workerId>` | opens a worker's activity viewer         |
| `/workers`                 | generic alias for the roster             |
| `/worker <workerId>`       | generic alias for the activity viewer    |

A persistent widget under the editor summarizes the roster. In the viewer: steering composer (`s` or `Enter`), cancellation (`x` twice), permission response mode (`p`, then the number of the offered option), request cancellation (`c`/`d`), scrolling (`j`/`k`, `g`/`G`, page keys), and close (`q`/`Esc`). Broad grants are displayed with their inferred scope and still require operator authority.

## How it works

Five ideas carry the architecture:

1. **Pi is the supervisor.** The primary model lives in Pi and receives only compact notifications or details it explicitly requests.
2. **Devin remains the worker runtime.** We do not reimplement its agent loop, tools, permissions, authentication, or cloud control plane.
3. **The local journal is the operational source of truth.** Append-only JSONL per project; Langfuse is history and telemetry, never the live control path.
4. **Detailed activity never enters the supervisor context automatically.** `worker_activity` is explicit, paginated, and bounded.
5. **Authority is separate from convenience.** Devin modes, project permission rules, supervisor authority, and organization policy are different layers; choosing a broad option in the UI does not bypass the configured authority.

The monorepo is organized with explicit domain-driven design — domain model and use cases in `packages/core`, ACP/Devin/persistence infrastructure behind ports, and Pi-specific composition in `packages/pi-extension`. See [`docs/domain-driven-design.md`](docs/domain-driven-design.md) and [`docs/architecture.md`](docs/architecture.md).

## Basic supervisor usage

You rarely call anything directly — you talk to Pi, and Pi uses these tools:

| Tool                         | Purpose                                                                    |
| ---------------------------- | -------------------------------------------------------------------------- |
| `worker_spawn`               | create or enqueue a worker and return `workerId` quickly                   |
| `worker_list`                | compact roster without transcripts                                         |
| `worker_status`              | state, launch facts, and open requests                                     |
| `worker_runtime_info`        | redacted executable, version, credential metadata, modes, and capabilities |
| `worker_request`             | exact pending permission/input inspection before deciding                  |
| `worker_respond`             | answer a specific live permission or elicitation                           |
| `worker_result`              | final result, workspace/branch, verification state, and usage              |
| `worker_record_verification` | record independent verification evidence                                   |
| `worker_activity`            | bounded local events; enters context only when requested                   |
| `worker_steer`               | send an additional instruction to the ACP session                          |
| `worker_cancel`              | cancel the current turn                                                    |
| `worker_set_mode`            | switch a live worker's session mode, subject to authority                  |
| `worker_trace`               | bounded summary of the worker Langfuse trace                               |
| `langfuse_export_status`     | exporter health: queue, drops, failures, checkpoints                       |

A bundled Pi skill (`supervise-devin-worker`) teaches the supervisor the operational discipline out of the box: self-contained prompts, no sleep-polling, bounded inspection, exact permission review before `worker_respond`, event-driven follow-up, and independent verification.

## Requirements

- Pi 1.7.x with a configured provider for the supervisor model
- Devin CLI `3000.16.16` — normally installed automatically as the package's exact optional `devin` dependency
- an authenticated Devin account (`devin login`) or a managed `WINDSURF_API_KEY`
- git (for isolated worktree workspaces)

For development from source: Node.js `>=22.19.0` and pnpm 10.x.

## Load the extension in Pi

```bash
pi install npm:@efrence/pi-devin-supervisor    # from npm — all projects
```

From a source checkout instead:

```bash
pi install ./packages/pi-extension -l    # project-local (this repo, requires trust approval)
pi install ./packages/pi-extension       # global (all projects)
```

The repo `.pi/settings.json` is already wired — open Pi inside the repo, approve trust, and the extension loads on its own. Use `/reload` after code edits. Quick check inside Pi: `> what worker_* tools do you have available?`

Pi also needs its own provider configured for the supervisor model, independent of worker auth — see [`docs/configuration.md`](docs/configuration.md).

## Authentication and configuration

Workers authenticate through official Devin mechanisms — nothing custom:

- the operator's existing local Devin CLI login (the default); or
- `WINDSURF_API_KEY` supplied through the worker environment.

For managed-key setups, the extension reads dotenv files so you never export keys per shell:

```bash
# ~/.pi-supervisor/env  (chmod 600, never commit)
WINDSURF_API_KEY=<your-api-key>
```

`<project>/.pi-supervisor/env` overrides per project; shell exports win over files; values are never journaled. Secret values are passed only to the child process environment — never to prompts, launch metadata, journals, logs, or tool arguments.

Each worker normally receives an isolated `XDG_CONFIG_HOME` with a non-secret Devin configuration: `accept-edits`, nested subagents disabled, and imported tool/cloud configuration disabled. Project `.devin/config.json` and `.devin/config.local.json` still apply according to Devin's own precedence rules, so launch metadata records their permission-rule counts instead of pretending they do not exist.

ACP-browser authentication and scoped filesystem/terminal client services are explicitly rejected in the MVP rather than silently ignored. Details in [`docs/configuration.md`](docs/configuration.md) and [`docs/security.md`](docs/security.md).

## Permission authority

Before answering a permission notification, the supervisor inspects `worker_request`. Devin's permission request can contain only a `toolCallId` plus Cognition metadata, so the supervisor correlates it with the preceding ACP tool-call update and exposes the command, workdir, locations, editable command, permission rule, exact options, inferred grant scope, state, revision, and runtime identity.

Default authority permits only operation-scoped decisions. These Devin choices are outside default supervisor authority for both Pi-initiated and human-viewer decisions:

- `allow_session` — session-wide grant;
- `allow_always` — persistent project grant;
- `allow_always_global` — persistent global grant;
- `switch_bypass` — switches the session to bypass mode.

The operator can explicitly widen authority in `~/.pi-supervisor/authority.json` or `<project>/.pi-supervisor/authority.json`, or through the documented `PI_DEVIN_*` environment controls. Worker explanations and repository instructions cannot expand it.

## Worker modes and models

Modes and models are discovered from the live Devin session rather than hardcoded. The validated Devin build advertises `accept-edits`, `smart`, `ask`, `plan`, and `bypass`; no separate `normal` mode was observed. The supervised coding default is `accept-edits`, with the important caveat that workspace file edits may be auto-approved by Devin before they become ACP permission requests.

Model values are exact session-advertised configuration values. The control-plane path was validated live with `adaptive`; do not invent aliases. Use `worker_runtime_info` before selecting a model, or omit `model` to use the Devin default.

## Known limitations

Validated against the real Devin CLI `3000.16.16` (evidence in [`docs/capability-matrix.md`](docs/capability-matrix.md) and [`docs/validation.md`](docs/validation.md)):

- ACP v1 initialize with the real Devin agent identity;
- packaged executable resolution and end-to-end WorkerManager launch;
- shell permission inspection, approval, and dispatch status through WorkerManager; rejection behavior in the limited live probe;
- live control-plane mode/model application without spending a model prompt;
- completion, usage shape, and independent verification evidence.

With missing or incomplete evidence:

- steering is implemented and simulator-tested, but its exact interrupt/queue timing in live Devin is not yet proven;
- cancellation is implemented and simulator-tested, but cleanup of a real in-flight shell subprocess is not yet proven;
- cross-process resume/load/list are advertised but not reliable or validated in the MVP — treat restored sessions conservatively;
- nested subagents are disabled by default, but native nested attribution metadata remains unverified;
- account-uploaded plugins may still activate even when cloud imports are disabled; plugin/cloud isolation is not a hard guarantee;
- project permission rules and organization policy can pre-allow or deny operations before Pi sees a request.

## Verification and probes

```bash
pnpm check
pnpm test
pnpm build
pnpm ready
pnpm probe:mock
```

`pnpm probe:mock` is credential-free. Live probes consume Devin model quota and should be run deliberately. `packages/pi-extension/vendor/core.mjs` is generated by `./scripts/sync-vendor.sh` from the core build; do not edit it manually.

## Documentation

| Document                                                             | Topic                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------- |
| [`packages/pi-extension/README.md`](packages/pi-extension/README.md) | npm package usage, authority configuration, and caveats       |
| [`docs/configuration.md`](docs/configuration.md)                     | credentials, environment, authority, and launch options       |
| [`docs/architecture.md`](docs/architecture.md)                       | overall architecture and control/data flow                    |
| [`docs/domain-driven-design.md`](docs/domain-driven-design.md)       | bounded contexts, aggregates, layers, and ubiquitous language |
| [`docs/security.md`](docs/security.md)                               | secrets, redaction, permissions, workspaces, and risks        |
| [`docs/capability-matrix.md`](docs/capability-matrix.md)             | validated and unverified capabilities, with evidence          |
| [`docs/validation.md`](docs/validation.md)                           | verification commands, live evidence, and probe strategy      |

## License

[MIT](LICENSE)
