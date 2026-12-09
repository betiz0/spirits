/**
 * spirits extension entry point.
 *
 * M1 registers the persistent TypeScript REPL tool `tsrepl`. M3 adds the `rlm` host function,
 * which lets cells start child agent sessions through the same host function registry.
 * M4 adds the continual harness: `goal` / `note` host functions, the code-mode and memory
 * prompt sections, and the skill / prompt codemode tools. The branding module replaces pi's
 * startup header in TUI mode. The session TODO list adds the `manage_todos` tool and the panel that
 * shows the list between the editor and the footer, which the user collapses to a counts line and
 * expands again with a configurable key. Dual model routing registers the `spirits/auto` virtual model
 * that splits requests between two roles.
 *
 * pi initializes an extension by calling this factory, and a throw anywhere inside it discards
 * *every* registration the extension made (`core/extensions/loader.ts`: `load.discard()`). Only the
 * core — `tsrepl`, `rlm`, the continual harness, the bundled skills, and the session TODO list — may
 * fail the load. Each optional layer (the routing model, the managed commands, the startup header,
 * the footer badge) is started through {@link optional} or {@link attempt}, which keeps the failure,
 * names the layer once on the next session start, and hands back a working substitute.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { installBrandingHeader } from "./branding/header.ts";
import {
	deleteProjectSettingsPathIfPresent,
	patchProjectSettings,
	patchProjectSettingsPath,
	projectSettingsPathExists,
	readSettingsFile,
	globalSettingsPath,
} from "./commands/settings-store.ts";
import { createRoleSettingsReader } from "./commands/role-settings.ts";
import { readRoutingSettings, resolveTodoConfig } from "./config.ts";
import { MODEL_ROLE_NORMAL } from "./constants.ts";
import { createRoleBadge } from "./commands/role.ts";
import { registerChangeNameCompletion } from "./commands/change-completion.ts";
import { registerManagedCommands } from "./commands/register.ts";
import { registerBashGuard } from "./guard/register.ts";
import { parseChangeRoot } from "./verify/change-root.ts";
import { registerVerifyReportSaving } from "./verify/register.ts";
import { registerBundledSkills } from "./harness/bundled-skills/index.ts";
import { registerIntentPrompt } from "./harness/intent/prompt.ts";
import { registerIntentTranscript } from "./harness/intent/transcript.ts";
import { registerContinualHarness } from "./harness/install.ts";
import { getAgentDir } from "./harness/paths.ts";
import { DEFAULT_MAX_DEPTH } from "./rlm/depth.ts";
import { createRlmHostFn } from "./rlm/hostfn.ts";
import { spawnChildSession } from "./rlm/spawn.ts";
import { createChildModelResolver } from "./routing/child.ts";
import { type RoutingPhase, parseCommandInput } from "./routing/phase.ts";
import { registerDualModelRouting } from "./routing/register.ts";
import type { RoutedRequest } from "./routing/register.ts";
import { registerManageTodos } from "./todo/tool.ts";
import { createTodoPanelState, registerTodoPanel } from "./todo/widget.ts";
import { createShHostFn } from "./repl/hostfns.ts";
import { registerTsrepl } from "./tools.ts";

/** The notice a failed optional layer produces, once per runtime. */
const DEGRADED_NOTICE = "spirits: {feature} is unavailable in this runtime. tsrepl, rlm, memory, skills, and the session TODO list still work.";

/**
 * The role phase a session runs on when the routing layer did not register.
 *
 * It keeps the part the rest of the bundle reads — the current role, falling back to the saved
 * default — and drops the skill phase, which only the routing event handlers drive. `rlm` reads it
 * per child, and a parent on a physical model never reads it at all: the child gets the parent's
 * model either way.
 */
export function fallbackRoutingPhase(
	readDefaultRole: () => string | undefined,
): Pick<
	RoutingPhase,
	"current" | "lock" | "setRole" | "restoreLock" | "restoreStep" | "step" | "runId" | "endStep" | "snapshot" | "restore" | "undoInput" | "undoToken" | "rejectStep" | "stepStartedByInput"
> {
	let lock: string | undefined;
	return {
		current: () => lock ?? readDefaultRole() ?? MODEL_ROLE_NORMAL,
		lock: () => lock ?? readDefaultRole() ?? MODEL_ROLE_NORMAL,
		setRole: (role: string) => {
			lock = role;
		},
		restoreLock: (role: string) => {
			lock = role;
		},
		// No routing layer means no step machine: a restore and an end are both no-ops, and `step()`
		// stays empty so the route and the child resolver see a session that runs on the lock alone.
		restoreStep: () => {},
		endStep: () => {},
		step: () => undefined,
		// No step machine, so no run to identify either.
		runId: () => undefined,
		// No step an input could have opened, so there is nothing to undo and nothing to confirm, and no
		// session start with a step it could refuse to put back.
		undoInput: () => {},
		undoToken: () => undefined,
		rejectStep: () => {},
		stepStartedByInput: () => false,
		snapshot: () => ({ lock: lock ?? readDefaultRole() ?? MODEL_ROLE_NORMAL }),
		restore: (snapshot) => {
			lock = snapshot.lock;
		},
	};
}

/**
 * The global settings file, read once per extension load.
 *
 * The read is the one pi itself does (`SettingsManager` reads the same path), and a file that is not
 * there, not JSON, or not an object is read as no settings at all. A broken settings file costs the
 * settings that live in it and nothing else: pi discards *every* registration when this factory
 * throws, and TODO, routing, and the commands would all go down with it.
 */
function readGlobalSettings(): Record<string, unknown> {
	try {
		return readSettingsFile(globalSettingsPath());
	} catch {
		return {};
	}
}

export default function spiritsExtension(pi: ExtensionAPI): void {
	// Layers that failed and have not been reported yet, and the ones already reported. A layer that
	// cannot start is a fact about this runtime, so the user hears it once, not once per request.
	const pending: string[] = [];
	const reported = new Set<string>();
	const degrade = (feature: string): void => {
		pending.push(feature);
	};

	/** Start an optional layer. Its failure costs that layer and nothing else. */
	function optional<T>(feature: string, register: () => T, substitute: () => T): T {
		try {
			return register();
		} catch {
			degrade(feature);
			return substitute();
		}
	}

	/** Run an optional action, per session or per request. Its failure costs that action only. */
	function attempt(feature: string, action: () => void): void {
		try {
			action();
		} catch {
			degrade(feature);
		}
	}

	pi.on("session_start", (_event, ctx) => {
		attempt("the startup header", () => installBrandingHeader(ctx, () => pi.getSettings()));
	});
	// Last, so a start that loses the header reports it on that same start, together with whatever the
	// load itself could not register.
	pi.on("session_start", (_event, ctx) => {
		for (const feature of pending.splice(0)) {
			if (reported.has(feature)) continue;
			reported.add(feature);
			ctx.ui.notify(DEGRADED_NOTICE.replace("{feature}", feature), "warning");
		}
	});

	// The session's working directory is the base of the project role settings path, read off the session
	// at every start; the process's own directory stands in until the first start reports one
	// (design Decision 1 of `add-project-role-settings`). This registers before the routing so the start
	// that reads the default role already sees the directory the project file lives under.
	let sessionCwd = process.cwd();
	pi.on("session_start", (_event, ctx) => {
		const getCwd = (ctx.sessionManager as { getCwd?: () => string }).getCwd;
		const cwd = typeof getCwd === "function" ? getCwd.call(ctx.sessionManager) : undefined;
		if (typeof cwd === "string" && cwd !== "") sessionCwd = cwd;
	});

	// The layered role settings reader: the user file, the project file, and the approval record composed
	// into one read (design Decision 2 of `add-project-role-settings`). The routing, the command surface,
	// and the `rlm` child resolution all read through it, and none of them imports `commands` to get at
	// the files: the entry is the only place that joins the layers.
	const roleSettings = createRoleSettingsReader({
		getPiSettings: () => pi.getSettings(),
		cwd: () => sessionCwd,
	});

	// Routing registers before the REPL tool: `rlm` and `routing` are sibling layers, so the entry
	// point is the only place that can join them. The resolver reads the phase and the settings when a
	// child starts, which is what makes a settings edit take effect on the next child.
	// The badge is the extension status line the official footer draws on its own status row, not a badge
	// the host attaches to the model name. It is a projection of the session's state and the command
	// surface owns drawing it, so the routing reports nothing to it: a line fed by requests would go stale
	// in a session that makes none, and would say nothing at all about a session the routing is not in.
	const badge = createRoleBadge();
	// The last request the routing answered. The routing layer decides it and the command surface reports
	// it, and the two are sibling layers, so this file is the only place that can carry it across.
	let lastRequest: RoutedRequest | undefined;
	const routing = optional(
		"model routing",
		() =>
			registerDualModelRouting(
				pi,
				{
					// Only the record of what a request ran on, which is what `status` reports. The badge is not
					// supplied from here: it is drawn from the state, by the command surface.
					onRequest: (request) => {
					lastRequest = request;
				},
			},
			{ readSettings: roleSettings.readRouting },
		),
		() => ({ phase: fallbackRoutingPhase(() => roleSettings.readRouting().defaultRole) }),
	);
	// The intent section follows the step the routing just updated, so it registers after the routing.
	// Its failure costs that section only: every read and parse error inside the run is already swallowed
	// there, and this layer only reports a subscription the host would not take.
	optional("intent before propose", () => registerIntentPrompt(pi, { phase: routing.phase }), () => {});
	// The transcript shows what the propose run just wrote, so it reads the same step and registers
	// beside it. The two parsers come from sibling layers — routing splits the command line, verify
	// reads the CLI's answer — and this is the one place allowed to join them (design Decision 5).
	// Its failure costs the display only: nothing is appended, and no run is made to fail over it.
	optional(
		"intent transcript",
		() => registerIntentTranscript(pi, { phase: routing.phase, parseCommandInput, parseChangeRoot }),
		() => {},
	);

	// `/spirits-role` and `/spirits-clear` are the command surface of the bundle: they reach the role, the
	// step, and the conversation through documented host API, so they are registered on every load and
	// not only when something else is missing.
	attempt("/spirits-role and /spirits-clear", () =>
		registerManagedCommands(pi, {
			phase: routing.phase,
			badge,
			lastRequest: () => lastRequest,
			readSettings: roleSettings.readRouting,
			roleSettings,
			// The project writers take the session's working directory at the moment of the write, so a
			// session that started elsewhere writes into the directory it runs in (design Decision 1).
			patchProjectSettings: (patch) => patchProjectSettings({ cwd: sessionCwd, fields: patch }),
			patchProjectSettingsPath: (path, value) => patchProjectSettingsPath({ cwd: sessionCwd, path, value }),
			projectSettingsPathExists: (path) => projectSettingsPathExists({ cwd: sessionCwd, path }),
			deleteProjectSettingsPathIfPresent: (path) => deleteProjectSettingsPathIfPresent({ cwd: sessionCwd, path }),
		}),
	);

	const rlm = createRlmHostFn({
		pi,
		depth: 0,
		maxDepth: DEFAULT_MAX_DEPTH,
		spawn: spawnChildSession,
		resolveChildModel: createChildModelResolver({
			phase: routing.phase,
			readSettings: roleSettings.readRouting,
		}),
	});
	const harnessHostFns = registerContinualHarness(pi, { agentDir: getAgentDir() });
	registerBundledSkills(pi, { agentDir: getAgentDir() });
	// `sh` goes to the root tsrepl only. A built-in host function reaches the `rlm` child too, and a
	// child has no bash to run.
	registerTsrepl(pi, { hostFns: [createShHostFn(), rlm, ...harnessHostFns] });
	// One resolved TODO config and one open/closed state feed both registrations: the tool and the panel
	// handlers then cannot disagree on the line limit or on what the user last chose. The settings file is
	// read here and only here, so the toggle key is fixed for the load, which is what pi's shortcut
	// registration needs, and an edit lands on the next `/reload`.
	const todo = resolveTodoConfig(process.env, readGlobalSettings());
	const todoPanel = createTodoPanelState(todo.startCollapsed);
	registerManageTodos(pi, todo, todoPanel);
	registerTodoPanel(pi, todo, todoPanel);
	// Verification report saving reads the step the routing just updated, so it registers after the
	// routing — the same ordering the fit gate writes down for its `input` handlers (the verify layer
	// header names the dependency). Its failure costs the save tool and the nudge, nothing else.
	optional("verification report saving", () => registerVerifyReportSaving(pi, { phase: routing.phase }), () => {});
	// The `%` completion of change names is its own optional layer rather than part of the command
	// surface, so a host that will not take an autocomplete provider costs the list and not `/spirits-role`
	// (spec `change-name-completion` / 補完の登録).
	optional("change name completion", () => registerChangeNameCompletion(pi), () => {});
	// The bash guard is a sibling layer and the last registration. It runs on the way to every bash
	// call, so a guard that cannot start is a degraded layer rather than a failed load, and a guard
	// that cannot answer leaves the call alone (the handler swallows what it cannot decide).
	optional("the bash action guard", () => registerBashGuard(pi), () => {});
}
