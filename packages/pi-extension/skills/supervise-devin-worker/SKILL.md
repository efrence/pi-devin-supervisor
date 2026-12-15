---
name: supervise-devin-worker
description: Coordinate independent Devin CLI workers through Pi worker_spawn/worker_request/worker_respond tools. Use when delegating implementation work to Devin while Pi remains the supervising agent.
---

# Supervising Devin workers

Pi is the supervisor. Devin workers are independent ACP agents; their transcripts, tool output, files, and shell output do not automatically enter Pi context. Use the worker journal and bounded inspection tools deliberately.

When `devin_worker_spawn` is available, this supervisor is coinstalled with other(s): use the `devin_` prefix for every tool named below (for example `devin_worker_respond`, `devin_langfuse_export_status`). Unprefixed `worker_*` tools belong to a different supervisor. Use `/devin-worker <workerId>` to open a Devin worker directly.

## Delegation discipline

1. Use `worker_spawn` for independent implementation or verification work that benefits from Devin.
2. Write a self-contained prompt with relevant paths, constraints, acceptance criteria, and verification expectations.
3. Prefer `workspacePolicy: "git-worktree"` for repository edits. Use `existing` only when the user asked for work in place.
4. Omit `model` unless the user asked for one. Model identifiers are session-discovered exact values; do not invent aliases or hard-code a catalog.
5. After spawning, end the turn or do independent work. Never use shell sleeps, retry loops, or repeated status checks merely to wait. Worker notifications wake Pi.
6. Keep concurrent workers bounded. Independent tasks may use parallel worktrees; tightly coupled edits should not race in one workspace.

## Approval discipline

- When a permission notification arrives, call `worker_request` before `worker_respond`.
- Inspect the exact operation: correlated `rawInput.command`, `rawInput.workdir`, file locations, `cognition.ai/editableCommand`, `cognition.ai/permissionRule`, offered option ids, inferred grant scope, request state, revision, and runtime id.
- Prefer `allow_once` for a safe operation and `reject_once`/cancellation for an unsafe or unclear operation.
- Do not choose `allow_session`, `allow_always`, `allow_always_global`, or `switch_bypass` unless the operator explicitly authorized that scope in supervisor authority configuration. These choices create broad or persistent authority and are outside the default supervisor authority.
- Never use bypass mode to make an approval test pass or because permissions are inconvenient.
- Human choices made in `/worker` are marked as human decisions, but they do not bypass supervisor authority; broad grants require explicit operator configuration either way.
- If a request is stale, cancelled, answered, invalidated, or belongs to a restarted runtime, do not retry blindly. Inspect current state with `worker_status` or `worker_request`.

## Runtime and modes

- Use `worker_runtime_info` when you need effective runtime evidence: packaged/external executable resolution, expected/reported version, isolated config path, project permission-rule counts, advertised/current modes and models, applied config evidence, usage, and capabilities.
- Safe supervised mode values are `accept-edits`, `ask`, and `plan`. `smart` and `bypass` require explicit operator authority.
- Devin currently does not advertise a separate `normal` mode over ACP. `accept-edits` can auto-approve workspace edits, so do not claim every mutation was human-reviewed; report what the runtime evidence actually shows.
- Nested delegation is disabled in generated worker config by default. Treat nested-subagent attribution as unverified unless runtime evidence shows otherwise.

## Inspection and context control

- Use `worker_status` for compact state and open requests.
- Use `worker_activity` only with a small explicit limit when detailed local journal events are needed.
- Nested transcript updates are collapsed by default where detectable; expand them only for a specific reason.
- Do not paste large transcripts or journal dumps into the conversation. Summarize only decision-relevant facts.

## Completion and verification

- Worker self-report is not verification. For material claims, independently inspect files, diffs, tests, or command results.
- Record the outcome with `worker_record_verification` (`passed`, `failed`, or `inconclusive`) and concise evidence.
- Use `worker_result` for final status, usage, artifacts, workspace/branch references, and verification state.
- If evidence is insufficient, say so and use `inconclusive` rather than overstating confidence.
