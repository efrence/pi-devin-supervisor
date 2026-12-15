import { createHash } from "node:crypto";
import path from "node:path";
import { defineTool, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  activeWorkerStatuses,
  inferPermissionGrantScope,
  type SpawnWorkerInput,
} from "../../vendor/core.mjs";
import { langfuseConfigFromEnv, workerEnvFileDefaults } from "./environment.js";
import { compactWorker, formatWorker, text } from "./presenter.js";
import { registeredToolName, type ToolPrefix } from "../coexistence.js";
import type { SupervisorRuntime } from "./runtime.js";

/** Registers Pi tools as thin adapters over core worker use cases. Validation
 * here is interface validation; worker invariants remain in the core. */
export function registerWorkerTools(
  pi: ExtensionAPI,
  runtime: SupervisorRuntime,
  prefix: ToolPrefix,
): void {
  const name = (base: string) => registeredToolName(prefix, base);
  pi.registerTool(
    defineTool({
      name: name("worker_spawn"),
      label: "Spawn Devin Worker",
      description:
        "Start or enqueue an independent Devin worker through devin acp. Returns promptly with a stable worker ID; detailed activity never enters supervisor context automatically.",
      promptSnippet: "Delegate implementation work to an independent Devin worker",
      promptGuidelines: [
        `Use ${prefix}worker_spawn for independent implementation tasks that benefit from Devin.`,
        "Write self-contained prompts with acceptance criteria, relevant paths, and constraints.",
        "Prefer workspacePolicy git-worktree when the worker edits a repository.",
        "After a successful spawn, end the turn or do independent work. Never use shell sleep, retry loops, or repeated status checks merely to wait; worker notifications wake the supervisor.",
        "Omit model unless the user asked for one. With CLIProxyAPI, use the public CLIProxy model/alias; model is opaque pass-through, not a supervisor-owned catalog.",
      ],
      parameters: Type.Object({
        prompt: Type.String({ description: "Complete self-contained task prompt for the worker." }),
        title: Type.Optional(Type.String()),
        taskId: Type.Optional(Type.String()),
        parentTaskId: Type.Optional(Type.String()),
        cwd: Type.Optional(Type.String()),
        repoRoot: Type.Optional(Type.String()),
        workspacePolicy: Type.Optional(
          Type.Union([Type.Literal("existing"), Type.Literal("git-worktree")]),
        ),
        baseRef: Type.Optional(Type.String()),
        runtime: Type.Optional(Type.Literal("devin")),
        command: Type.Optional(
          Type.String({
            description:
              "Approved absolute path to an external devin executable. Normally omitted so the packaged devin dependency is used.",
          }),
        ),
        args: Type.Optional(Type.Array(Type.String())),
        model: Type.Optional(
          Type.String({
            description: `Exact session-advertised Devin model identifier. Do not invent aliases; omit unless the user asked for a model or ${prefix}worker_runtime_info has shown the available values.`,
          }),
        ),
        mode: Type.Optional(
          Type.String({
            description:
              "Devin session mode. Safe supervised values are accept-edits, ask, and plan. smart or bypass are outside default supervisor authority and require explicit operator configuration.",
          }),
        ),
        settings: Type.Optional(
          Type.Record(Type.String(), Type.Unknown(), {
            description:
              "Non-secret Devin settings materialized in an isolated per-worker config file.",
          }),
        ),
        runtimeOptions: Type.Optional(
          Type.Object({
            isolateConfig: Type.Optional(Type.Boolean()),
            additionalDirectories: Type.Optional(Type.Array(Type.String())),
            executableSource: Type.Optional(
              Type.Union([Type.Literal("packaged"), Type.Literal("external")]),
            ),
            expectedVersion: Type.Optional(Type.String()),
            credentialSource: Type.Optional(
              Type.Union([
                Type.Literal("existing-login"),
                Type.Literal("managed-key"),
                Type.Literal("acp"),
              ]),
            ),
            modeIntent: Type.Optional(
              Type.Union([Type.Literal("supervisor-controlled"), Type.Literal("explicit")]),
            ),
            clientServices: Type.Optional(
              Type.Union([Type.Literal("minimal"), Type.Literal("scoped")]),
            ),
            nestedDelegation: Type.Optional(
              Type.Union([Type.Literal("disabled"), Type.Literal("unverified")]),
            ),
          }),
        ),
      }),
      annotations: { openWorldHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const runtimeOptions = params.runtimeOptions ?? {};
        const input: SpawnWorkerInput = {
          prompt: params.prompt,
          title: params.title,
          taskId: params.taskId,
          parentTaskId: params.parentTaskId,
          cwd: params.cwd ? path.resolve(ctx.cwd, params.cwd) : ctx.cwd,
          repoRoot: params.repoRoot ? path.resolve(ctx.cwd, params.repoRoot) : undefined,
          workspacePolicy: params.workspacePolicy,
          baseRef: params.baseRef,
          piSessionId: ctx.sessionManager.getSessionId?.(),
          launch: {
            runtime: params.runtime ?? "devin",
            command: params.command,
            args: params.args,
            model: params.model,
            mode: params.mode,
            settings: params.settings as Record<string, unknown> | undefined,
            isolateConfig: runtimeOptions.isolateConfig,
            additionalDirectories: runtimeOptions.additionalDirectories,
            executableSource: runtimeOptions.executableSource,
            expectedVersion: runtimeOptions.expectedVersion,
            credentialSource: runtimeOptions.credentialSource,
            modeIntent: runtimeOptions.modeIntent,
            clientServices: runtimeOptions.clientServices,
            nestedDelegation: runtimeOptions.nestedDelegation,
            env: workerEnvFileDefaults(ctx),
          },
        };
        const worker = await manager.spawnWorker(input);
        return text(
          `Worker queued or started.\n${formatWorker(worker)}\n\nUse ${prefix}worker_status, ${prefix}worker_result, or bounded ${prefix}worker_activity with this workerId.`,
          compactWorker(worker),
        );
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_set_mode"),
      label: "Set Devin Worker Mode",
      description:
        "Change a live Devin worker permission mode over the ACP control plane without queueing behind the current turn. Safe supervised values are accept-edits, ask, and plan; smart/bypass require explicit operator authority.",
      promptSnippet: "Change a Devin worker permission mode without interrupting it",
      parameters: Type.Object({ worker_id: Type.String(), mode: Type.String() }),
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        await manager.setSessionMode(params.worker_id, params.mode);
        return text(`Mode change applied to ${params.worker_id}: ${params.mode}.`, {
          workerId: params.worker_id,
          mode: params.mode,
        });
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_list"),
      label: "List Devin Workers",
      description:
        "List compact worker states and open pending requests without returning transcripts.",
      promptSnippet: "List compact Devin worker states",
      parameters: Type.Object({ activeOnly: Type.Optional(Type.Boolean()) }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const workers = manager.listWorkers({ activeOnly: params.activeOnly }).map(compactWorker);
        return text(JSON.stringify(workers, null, 2), { workers });
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_status"),
      label: "Devin Worker Status",
      description:
        "Inspect one worker state, capabilities, usage, and pending requests without returning its full transcript.",
      promptSnippet: "Inspect one Devin worker state",
      parameters: Type.Object({ worker_id: Type.String() }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const worker = manager.getWorker(params.worker_id);
        if (!worker) return text(`Unknown worker: ${params.worker_id}`);
        return text(formatWorker(worker), compactWorker(worker));
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_request"),
      label: "Inspect Devin Worker Request",
      description: `Inspect one pending worker permission/input request, including exact command/input metadata correlated from ACP tool-call updates, offered options, grant scope, revision, and decision state. Always inspect before ${prefix}worker_respond.`,
      promptSnippet: "Inspect exact details of a pending Devin worker request",
      parameters: Type.Object({ worker_id: Type.String(), request_id: Type.String() }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const worker = manager.getWorker(params.worker_id);
        const request = worker?.pendingRequests.find(
          (item) => item.requestId === params.request_id,
        );
        if (!worker || !request)
          return text(
            `Unknown or stale request ${params.request_id} for worker ${params.worker_id}.`,
          );
        const payload = {
          ...request,
          options: request.options?.map((option) => ({
            ...option,
            grantScope: inferPermissionGrantScope(option),
          })),
          worker: {
            workerId: worker.workerId,
            status: worker.status,
            workspace: worker.workspace.path,
            acpSessionId: worker.acpSessionId,
            launch: worker.launch,
          },
        };
        return text(JSON.stringify(payload, null, 2), payload);
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_runtime_info"),
      label: "Inspect Devin Worker Runtime",
      description:
        "Inspect launch identity, executable resolution, isolated config facts, project permission-rule counts, advertised/current modes and models, applied config evidence, usage, capabilities, and verification state.",
      promptSnippet: "Inspect runtime and effective config for a Devin worker",
      parameters: Type.Object({ worker_id: Type.String() }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        try {
          const info = manager.workerRuntimeInfo(params.worker_id);
          return text(JSON.stringify(info, null, 2), info);
        } catch (error) {
          return text(error instanceof Error ? error.message : String(error));
        }
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_record_verification"),
      label: "Record Devin Worker Verification",
      description:
        "Record independent verification evidence for a worker outcome. The supervisor must verify material claims itself; worker self-report is not verification.",
      promptSnippet: "Record independent verification evidence for a Devin worker",
      parameters: Type.Object({
        worker_id: Type.String(),
        state: Type.Union([
          Type.Literal("pending"),
          Type.Literal("passed"),
          Type.Literal("failed"),
          Type.Literal("inconclusive"),
        ]),
        evidence: Type.Optional(Type.String()),
      }),
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const worker = await manager.recordWorkerVerification(
          params.worker_id,
          params.state,
          params.evidence,
        );
        return text(
          `Verification for ${params.worker_id}: ${params.state}.`,
          compactWorker(worker),
        );
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_result"),
      label: "Devin Worker Result",
      description:
        "Return a worker final outcome and artifact/workspace references. Running workers return state only.",
      promptSnippet: "Retrieve the final outcome of a Devin worker",
      parameters: Type.Object({ worker_id: Type.String() }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const worker = manager.getWorker(params.worker_id);
        if (!worker) return text(`Unknown worker: ${params.worker_id}`);
        if (activeWorkerStatuses.has(worker.status))
          return text(
            `Worker is still ${worker.status}.\n${formatWorker(worker)}`,
            compactWorker(worker),
          );
        return text(JSON.stringify(compactWorker(worker), null, 2), compactWorker(worker));
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_activity"),
      label: "Devin Worker Activity",
      description:
        "Retrieve bounded recent local journal events for one worker. This explicitly enters supervisor context; use small limits.",
      promptSnippet: "Read bounded recent activity for a Devin worker",
      parameters: Type.Object({
        worker_id: Type.String(),
        since_sequence: Type.Optional(Type.Number()),
        limit: Type.Optional(Type.Number()),
        collapse_nested: Type.Optional(
          Type.Boolean({
            description: "Collapse nested subagent transcript updates. Default true.",
          }),
        ),
      }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const limit = Math.max(1, Math.min(params.limit ?? 20, 100));
        const activity = manager.workerActivity(params.worker_id, {
          sinceSequence: params.since_sequence,
          limit,
          collapseNested: params.collapse_nested ?? true,
        });
        const events = activity.events.slice(-limit);
        return text(
          JSON.stringify(
            {
              workerId: params.worker_id,
              latestSequence: activity.latestSequence,
              collapsedNestedCount: activity.collapsedNestedCount,
              events,
            },
            null,
            2,
          ),
          { workerId: params.worker_id, latestSequence: activity.latestSequence, events },
        );
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_steer"),
      label: "Steer Devin Worker",
      description:
        "Send an additional instruction to a running worker using ACP v1 session/prompt steering semantics. It does not guarantee interruption timing.",
      promptSnippet: "Send a steering instruction to a running Devin worker",
      parameters: Type.Object({ worker_id: Type.String(), text: Type.String() }),
      annotations: { openWorldHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        await manager.steerWorker(params.worker_id, params.text);
        return text(`Steering prompt sent to worker ${params.worker_id}.`);
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_cancel"),
      label: "Cancel Devin Worker",
      description:
        "Cancel the worker current ACP turn. Cancellation does not delete the journal or workspace; background shells are killed best-effort with the adapter process group.",
      promptSnippet: "Cancel a Devin worker turn",
      parameters: Type.Object({ worker_id: Type.String() }),
      annotations: { destructiveHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        await manager.cancelWorker(params.worker_id);
        return text(`Cancellation sent for worker ${params.worker_id}.`);
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_respond"),
      label: "Respond to Devin Worker Request",
      description:
        "Resolve a specific currently open worker permission or input request. Stale, cancelled, answered, or invalidated requests are rejected.",
      promptSnippet: "Resolve a pending Devin worker permission or input request",
      parameters: Type.Object({
        worker_id: Type.String(),
        request_id: Type.String(),
        permission_option_id: Type.Optional(Type.String()),
        cancel_permission: Type.Optional(Type.Boolean()),
        elicitation_action: Type.Optional(
          Type.Union([Type.Literal("accept"), Type.Literal("decline"), Type.Literal("cancel")]),
        ),
        elicitation_content: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      }),
      annotations: { destructiveHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const manager = await runtime.ensureManager(ctx);
        const worker = manager.getWorker(params.worker_id);
        const request = worker?.pendingRequests.find(
          (item) => item.requestId === params.request_id,
        );
        if (!worker || !request)
          return text(
            `Unknown or stale request ${params.request_id} for worker ${params.worker_id}.`,
          );
        if (request.kind === "permission") {
          if (params.cancel_permission)
            await manager.cancelPermission(params.worker_id, params.request_id);
          else if (params.permission_option_id)
            await manager.respondPermission(
              params.worker_id,
              params.request_id,
              params.permission_option_id,
            );
          else
            return text(
              "permission_option_id or cancel_permission is required for a permission request.",
            );
        } else {
          const action =
            params.elicitation_action ?? (params.elicitation_content ? "accept" : "cancel");
          await manager.respondElicitation(
            params.worker_id,
            params.request_id,
            action === "accept" ? { action, content: params.elicitation_content } : { action },
          );
        }
        return text(`Request ${params.request_id} resolved for worker ${params.worker_id}.`);
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("worker_trace"),
      label: "Query Devin Worker Trace",
      description:
        "Query Langfuse observations for a worker trace. Returns a bounded summary, never raw payloads. Requires Langfuse export to be enabled.",
      promptSnippet: "Query the Langfuse trace summary for one worker",
      parameters: Type.Object({ workerId: Type.String() }),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        await runtime.ensureManager(ctx);
        const exporter = runtime.exporter;
        const cfg = langfuseConfigFromEnv();
        if (!exporter?.enabled)
          return text(
            "Langfuse export is disabled. Set PI_DEVIN_LANGFUSE_ENABLED=true plus LANGFUSE_PUBLIC_KEY/LANGFUSE_SECRET_KEY.",
          );
        try {
          const auth = Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString("base64");
          const traceHex = createHash("sha256")
            .update(`worker:${params.workerId}`)
            .digest("hex")
            .slice(0, 32);
          const end = new Date(Date.now() + 60_000).toISOString();
          const start = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10_000);
          let response: Response;
          try {
            response = await fetch(
              `${cfg.host}/api/public/v2/observations?fields=core,basic&fromStartTime=${encodeURIComponent(start)}&toStartTime=${encodeURIComponent(end)}&traceId=${traceHex}`,
              {
                headers: { authorization: `Basic ${auth}` },
                signal: controller.signal,
              },
            );
          } finally {
            clearTimeout(timeout);
          }
          if (!response.ok) return text(`Langfuse query failed: HTTP ${response.status}`);
          const payload = (await response.json()) as {
            data?: Array<{
              type?: string;
              name?: string;
              level?: string;
              parentObservationId?: string;
            }>;
          };
          const observations = payload.data ?? [];
          const stats = exporter.stats();
          if (!observations.length)
            return text(
              `No Langfuse observations for ${params.workerId} yet.\nexport queue: ${stats.queued} pending, ${stats.failed} failed.`,
            );
          const errors = observations.filter((o) => o.level === "ERROR").length;
          return text(
            [
              `trace id: ${traceHex}`,
              `observations: ${observations.length} (${errors} errors)`,
              ...observations
                .slice(0, 15)
                .map(
                  (o) =>
                    `  - ${o.type ?? "?"} ${o.name ?? "?"}${o.level === "ERROR" ? " [ERROR]" : ""}`,
                ),
              `export health: ${stats.queued} queued, ${stats.dropped} dropped, ${stats.failed} failed`,
            ].join("\n"),
            { traceId: traceHex, observations: observations.length, errors } as never,
          );
        } catch (error) {
          return text(
            `Langfuse query error: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    }),
  );

  pi.registerTool(
    defineTool({
      name: name("langfuse_export_status"),
      label: "Langfuse Export Status",
      description: "Report Langfuse exporter health: queue depth, drops, failures, checkpoints.",
      promptSnippet: "Report Langfuse exporter health",
      parameters: Type.Object({}),
      annotations: { readOnlyHint: true },
      async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
        await runtime.ensureManager(ctx);
        const stats = runtime.exporter?.stats();
        return stats
          ? text(JSON.stringify(stats, null, 2), stats as never)
          : text("Langfuse exporter not initialized.");
      },
    }),
  );
}
