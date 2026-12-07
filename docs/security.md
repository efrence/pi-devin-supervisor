# Security

## Secrets

- Never place credentials in prompts, worker settings, tool arguments, git, or logs.
- Worker env files are local-only and should be mode `0600`.
- Launch metadata stores env key names, never values.
- Isolated Devin config rejects secret-looking settings keys.
- Langfuse export is disabled by default and redacts payloads when enabled.

## Permissions

The default authority only permits operation-scoped `allow_once` and `reject_once`. Session/project/global allow rules can affect future operations beyond the inspected action and are denied to Pi-initiated decisions unless explicitly configured. `switch_bypass` is especially sensitive because it changes the session mode, not just one permission rule.

Broad pre-existing project rules still matter. Devin evaluates org/session/project/user configuration according to its own precedence. The supervisor records project allow/deny/ask counts but cannot honestly claim every action will prompt when broad rules already exist.

## Runtime caveats

- Devin currently advertises `accept-edits`, `smart`, `ask`, `plan`, and `bypass`; no separate `normal` mode was observed over ACP.
- `accept-edits` may auto-approve workspace file edits. Shell execution did produce a real ACP permission request in the limited live probe.
- Live evidence showed account-uploaded plugins can still activate even when cloud imports are disabled in the isolated config. Treat plugin/cloud isolation as a caveat.
- Process-group termination is best-effort, especially for daemons that deliberately detach.

## Workspaces

Git worktrees are deterministic and never auto-deleted. Review and clean them deliberately. Workers in `existing` workspaces can mutate the target directory directly.
