# Validation

Run from the repository root:

```sh
pnpm check        # format/lint/typecheck across workspace
pnpm test         # core, extension, probe tests
pnpm build        # package builds plus vendor sync
pnpm ready        # check + test + build + vendor sync
pnpm probe:mock   # deterministic credential-free probe
```

## Test coverage

Current automated coverage includes:

- worker lifecycle, completion, cancellation, steering, mode/model control;
- permission request opening, atomic decision intent/dispatch, stale-request rejection paths;
- journal persistence/replay and disconnect invalidation;
- Devin runtime packaged/external resolution, isolated config permissions, non-secret metadata, project config summaries;
- authority rules for operation/session/project/global/bypass grants and modes;
- worktree creation, roster filtering, notification dedupe, content rendering;
- mock capability probe.

## Live probes

Live probes consume model quota. Use them deliberately:

```sh
pnpm probe:initialize
pnpm probe
```

A limited manual Phase 0 probe was run against Devin CLI `3000.16.16` in disposable fixtures. It used isolated XDG config and trivial shell markers. Results:

- initialize: ACP protocol `1`, agent name `affogato`, title `Devin Agent`, version `3000.16.16`;
- modes advertised: `accept-edits`, `smart`, `ask`, `plan`, `bypass`;
- shell permission request observed with `allow_once`, `allow_session`, `allow_always`, `allow_always_global`, `switch_bypass`, `reject_once`;
- `allow_once` produced the expected marker file;
- `reject_once` produced no marker file;
- permission payload itself contained only `toolCallId` plus Cognition metadata, confirming the need to correlate prior tool-call updates;
- plugin activation still occurred, so cloud/plugin isolation remains a caveat.

A final live manager smoke also validated the implemented end-to-end path: packaged executable resolution, ACP initialize/version match (`3000.16.16`), session creation in `accept-edits`, exact permission inspection (`printf live-supervised > live-marker.txt`, workdir, and `Exec(printf live-supervised)`), supervisor `allow_once`, dispatch status `sent`, worker completion, independent marker verification, and verification state `passed`. A separate no-prompt control-plane smoke validated `session/set_mode` to `plan` and exact model config `adaptive` effective.

Do not treat live approval behavior as proof that all mutation types prompt. In particular, file-edit behavior under `accept-edits` needs explicit future validation.
