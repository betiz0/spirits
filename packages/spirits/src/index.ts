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
import { homedir } from "node:os";
import process from "node:process";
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
import { clearedMessageCount, recordClearBoundary } from "./commands/clear.ts";
import {
	loadConfig,
	readRoutingSettings,
	resolveOutputLanguage,
	resolveRlmChildDurationMs,
	resolveTodoConfig,
} from "./config.ts";
import { MODEL_ROLE_NORMAL, isInteractiveMode } from "./constants.ts";
import { readRegularTextFile } from "./shared/regular-file.ts";
import { createRoleBadge } from "./commands/role.ts";
import { registerApplyPrompt } from "./commands/apply-prompt.ts";
import { createApplyOrchestrator } from "./commands/apply-run.ts";
import { registerChangeNameCompletion } from "./commands/change-completion.ts";
import { registerManagedCommands } from "./commands/register.ts";
import { registerBashGuard } from "./guard/register.ts";
import {
	createOpenspecChangeRootResolver,
	createOpenspecProjectRootReader,
	parseChangeRoot,
	type OpenspecRunner,
} from "./verify/change-root.ts";
import { OPENSPEC_CLI_NAME } from "./constants.ts";
import { registerVerifyReportSaving } from "./verify/register.ts";
import { registerBundledSkills } from "./harness/bundled-skills/index.ts";
import { sharedOpenspecDetector } from "./harness/openspec/detect.ts";
import { registerOpenspecInitPrompt } from "./harness/openspec/init-prompt.ts";
import { registerOpenspecPromptSupply } from "./harness/openspec/supply.ts";
import { registerIntentPrompt } from "./harness/intent/prompt.ts";
import { registerFailurePatternPrompt } from "./harness/openspec/failure-patterns.ts";
import { registerIntentHtml, renderIntentHtml } from "./harness/intent/html.ts";
import { DORMANT_INTENT_HTML_SERVER, registerIntentHtmlServing } from "./harness/intent/serve.ts";
import { registerIntentTranscript } from "./harness/intent/transcript.ts";
import { registerReviewHtml } from "./harness/review/html.ts";
import { createIntentTargetTracker, type IntentTargetTracker } from "./harness/intent/target.ts";
import { registerContinualHarness } from "./harness/install.ts";
import { bundledSkillsDir, getAgentDir } from "./harness/paths.ts";
import { DEFAULT_MAX_DEPTH } from "./rlm/depth.ts";
import { createRlmHostFn } from "./rlm/hostfn.ts";
import { spawnChildSession } from "./rlm/spawn.ts";
import { createChildModelResolver } from "./routing/child.ts";
import { registerRoutingModelSection } from "./routing/model-section.ts";
import { type RoutingPhase, parseCommandInput } from "./routing/phase.ts";
import { registerDualModelRouting } from "./routing/register.ts";
import type { FitBoundary, RoutedRequest } from "./routing/register.ts";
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
	// Whether the routing really registered, which is what decides the model section below: the substitute
	// phase stands for a runtime with no route, and a section naming an answer no route makes is a prompt
	// that lies (design D3).
	let routingRegistered = false;
	// The clear-boundary facts the fit gate reads through its contract. The command surface reports its
	// boundary handlers registered and rewrites the takeover fact on every compaction it decides on;
	// the gate's contract stays unavailable until that report, and the contract object itself is built
	// per read so a degraded command section is never frozen into a stale getter (design Decision D5
	// of choose-clear-or-compact-on-role-switch).
	let boundaryHandlersWired = false;
	let boundaryTookOver = false;
	const routing = optional(
		"model routing",
		() => {
			const registered = registerDualModelRouting(
				pi,
				{
					// Only the record of what a request ran on, which is what `status` reports. The badge is not
					// supplied from here: it is drawn from the state, by the command surface.
					onRequest: (request) => {
						lastRequest = request;
					},
				},
				{ readSettings: roleSettings.readRouting },
				{
					fitBoundary: (): FitBoundary | undefined =>
						boundaryHandlersWired
							? {
										// The command's own boundary write, and nothing around it: the gate's clear
										// keeps the role and step it was confirming.
										record: () => recordClearBoundary((customType, data) => pi.appendEntry(customType, data)),
										dropCount: (sessionManager) => clearedMessageCount(sessionManager),
										releasePendingApply: () => apply?.release(),
										boundaryTakenOver: () => boundaryTookOver,
									}
							: undefined,
				},
			);
			routingRegistered = true;
			return registered;
		},
		() => ({ phase: fallbackRoutingPhase(() => roleSettings.readRouting().defaultRole) }),
	);
	// The intent section follows the step the routing just updated, so it registers after the routing.
	// Its failure costs that section only: every read and parse error inside the run is already swallowed
	// there, and this layer only reports a subscription the host would not take.
	optional("intent before propose", () => registerIntentPrompt(pi, { phase: routing.phase }), () => {});
	// The section that names the physical model a routed run answers on, in place of the virtual selection
	// pi would write. It is its own `attempt` rather than part of the routing's registration: a host that
	// refuses this subscription loses the section and keeps the router, the route, and every other section,
	// where folding it into the routing would report `model routing` as degraded and hand the substitute
	// phase to the layers behind it with a live router still registered (design D3).
	if (routingRegistered) {
		attempt("the routed model section", () =>
			registerRoutingModelSection(pi, { phase: routing.phase, readSettings: roleSettings.readRouting }),
		);
	}
	// The transcript shows what the propose run just wrote, so it reads the same step and registers
	// beside it. The two parsers come from sibling layers — routing splits the command line, verify
	// reads the CLI's answer — and this is the one place allowed to join them (design Decision 5).
	// Its failure costs the display only: nothing is appended, and no run is made to fail over it.
	// The tracker is made here and not inside either layer: the display and the edit page have to name the
	// same `intent.md`, and two observations of one run is how they stop agreeing (design Decision 2).
	// It is built inside the transcript's own `optional` because a tracker this layer cannot build is a
	// display this layer does not have, and the page that reads it goes with it.
	let intentTracker: IntentTargetTracker | undefined;
	optional(
		"intent transcript",
		() => {
			const tracker = createIntentTargetTracker({
				phase: routing.phase,
				parseCommandInput,
				parseChangeRoot,
				exec: (command, args, options) => pi.exec(command, args, options),
			});
			registerIntentTranscript(pi, { tracker });
			// Published only once the display has every subscription it asks for. A host that refuses one of
			// them leaves the `input` / `tool_call` readers fed and the display itself missing, and a page
			// written from that half-watched run is a write and a notice the specification does not allow
			// (spec `opsx-intent` / 意図編集 HTML の best-effort, d-verify1 C-1).
			intentTracker = tracker;
		},
		() => {},
	);

	// Where a named change lives, read the way the verification steps read it, from the directory the
	// session started in. The entry builds it because neither the intent layer nor the command surface may
	// import `verify` — they are siblings of it — and this is the one place allowed to join them
	// (design Decision 7). The runner binds the session's working directory rather than the process's, so a
	// session opened inside a repository resolves the change the person is looking at.
	// The session's one openspec process runner, shared by the change roots and the project root below: both
	// read the same CLI in the same directory, so a store declaration cannot make them disagree about where
	// the project is (design Decision 3 of `add-failure-patterns`).
	const runOpenspec: OpenspecRunner = async (args, timeoutMs) => {
		try {
			const answer = await pi.exec(OPENSPEC_CLI_NAME, [...args], { cwd: sessionCwd, timeout: timeoutMs });
			if (answer.killed) return { kind: "timeout" } as const;
			if (answer.code !== 0) return { kind: "exit", code: answer.code, stderr: answer.stderr } as const;
			return { kind: "output", stdout: answer.stdout } as const;
		} catch {
			return { kind: "unavailable" } as const;
		}
	};
	const resolveChangeRoot = createOpenspecChangeRootResolver({ run: runOpenspec });
	// Where this session's OpenSpec project is, answered once per load by the same listing the setup offer
	// reads. It is the only route to the failure-pattern store, which every supplied step and every `/spirits-apply`
	// chunk reads on request (design Decision 5).
	const readProjectRoot = createOpenspecProjectRootReader({ run: runOpenspec });

	// One read-only listener is shared by the propose page, `/spirits-intent-apply`, and the review page; its
	// own optional registration owns the `session_shutdown` subscription, not the page layers' settle
	// subscriptions. The review side reads it (`servedUrls`) and never starts it: a review has no business
	// opening a port that only an intent write was allowed to open (design Decision 2).
	const htmlServer = optional(
		"intent html serving",
		() => registerIntentHtmlServing(pi, { resolveChangeRoot }),
		() => DORMANT_INTENT_HTML_SERVER,
	);

	// The intent edit page, written when a propose run ends clean. It registers beside the display because
	// it reads the tracker the display feeds and writes nothing of its own — a run the display could not
	// watch is a run this layer has no target for either (design Decision 2). The tracker arrives as it
	// stands here: undefined while the display has not finished registering, which leaves this layer
	// subscribed to the settle boundaries and unable to name a file on them. Its failure costs the page
	// alone: `intent.md` and the display are untouched, and no run is made to fail over a page.
	optional(
		"intent html",
		() => registerIntentHtml(pi, { tracker: intentTracker, resolveChangeRoot, serveIntentHtml: htmlServer.ensureStarted }),
		() => {},
	);

	// The review page, written when a review run ends clean. It registers beside the intent page because it
	// borrows that page's listener, and its failure costs the page alone: the review's own answer is already on
	// the screen and no run is made to fail over a page (spec `opsx-review-html` / run を失敗にしない).
	optional(
		"review html",
		() =>
			registerReviewHtml(pi, {
				phase: routing.phase,
				parseCommandInput,
				resolveChangeRoot,
				servedReviewUrls: (changeName) => htmlServer.servedUrls(changeName, "review"),
			}),
		() => {},
	);

	// The chunked apply's shared state, built once here because two registrations read the one object: the
	// command that starts it and the prompt section that follows it. A section gated on anything else — the
	// step name, a second copy of the state — is how a plain `/opsx-apply` gets a chunk's brief and a chunk
	// runs without one (design Decision 1).
	//
	// It needs three things no layer it lives in may reach on its own: the openspec CLI (`verify` runs it),
	// the change directory (the resolver above), and where the bundled skills were written (`harness`). The
	// entry is the only place allowed to join them.
	const apply = optional(
		"chunked apply",
		() =>
			createApplyOrchestrator(pi, {
				runOpenspec: async (args, timeoutMs) => {
					try {
						const answer = await pi.exec(OPENSPEC_CLI_NAME, [...args], { cwd: sessionCwd, timeout: timeoutMs });
						return answer.code === 0 && !answer.killed ? answer.stdout : undefined;
					} catch {
						return undefined;
					}
				},
				resolveChangeRoot,
				// No symlink and no directory: a change whose `tasks.md` is a link reads as absent rather
				// than followed somewhere else, which is how the chunk's scope stays inside its own change.
				readFile: readRegularTextFile,
				listCommands: () => pi.getCommands(),
				// The step machine's own answer about the input pi is reading. The routing registers ahead of
				// this layer, so by the time the apply loop is asked it has already read that line.
				stepStarted: () => routing.phase.stepStartedByInput(),
				bundledSkillsRoot: bundledSkillsDir(getAgentDir()),
				// The loop's own progress lines for a session nobody is watching: the same stream the verify
				// layer writes its skipped-work facts to, so a `print` / `json` run hears that an apply
				// stopped without its stdout changing shape (spec 起動確認と知らせの届け先).
				writeStderr: (line) => {
					process.stderr.write(line);
				},
			}),
		() => undefined,
	);
	// The section the chunks run on, gated on the loop above. It registers after that loop and before the
	// command surface: on every request the orchestrator's own `before_agent_start` runs first (it is where
	// a launch gets confirmed and where the brief for that run is set), and the section is what reads it.
	attempt("the chunked apply section", () => registerApplyPrompt(pi, { state: () => apply?.briefing(), projectRoot: readProjectRoot }));

	// `/spirits-role` and `/spirits-clear` are the command surface of the bundle: they reach the role, the
	// step, and the conversation through documented host API, so they are registered on every load and
	// not only when something else is missing.
	attempt("/spirits-role and /spirits-clear", () =>
		registerManagedCommands(pi, {
			apply,
			phase: routing.phase,
			badge,
			lastRequest: () => lastRequest,
			readSettings: roleSettings.readRouting,
			roleSettings,
			// The project writers take the session's working directory at the moment of the write, so a
			// session that started elsewhere writes into the directory it runs in (design Decision 1).
			patchProjectSettings: (patch) => patchProjectSettings({ cwd: sessionCwd, fields: patch }),
			// The fit gate's boundary availability: the contract appears only once these two handlers
			// are on the host, and every compaction decision rewrites the takeover fact the gate reads
			// (design Decisions D5 and D6 of choose-clear-or-compact-on-role-switch).
			boundaryHandlersWired: () => {
				boundaryHandlersWired = true;
			},
			boundaryCompactionTakenOver: (takenOver) => {
				boundaryTookOver = takenOver;
			},
			patchProjectSettingsPath: (path, value) => patchProjectSettingsPath({ cwd: sessionCwd, path, value }),
			projectSettingsPathExists: (path) => projectSettingsPathExists({ cwd: sessionCwd, path }),
			deleteProjectSettingsPathIfPresent: (path) => deleteProjectSettingsPathIfPresent({ cwd: sessionCwd, path }),
			// `/spirits-intent-apply` reaches the change directory and the page through the same readers the
			// page layer uses, so the command and the page cannot disagree about where a change is. What a
			// section of an `intent.md` is needs no wiring any more: both layers read `shared/intent-document.ts`
			// (design Decision 11, d-verify2 S-1).
			resolveChangeRoot,
			renderIntentHtml,
			serveIntentHtml: htmlServer.ensureStarted,
		}),
	);

	// One read of the global settings file for this load, shared by the `rlm` duration limit below, the
	// output language of the harness's prompt section, and the TODO config further down: none of them
	// re-reads, so an edit lands on the next `/reload`.
	const globalSettings = readGlobalSettings();
	// One child-model resolution for the process, shared by the two features that start a child session:
	// an `rlm` delegation and the automatic `notes.md` compaction. Sharing it is what makes the spec's
	// `spirits/auto` scenario true — the compaction child lands on the model an `rlm` child would get.
	const childModelResolver = createChildModelResolver({
		phase: routing.phase,
		readSettings: roleSettings.readRouting,
	});
	const rlm = createRlmHostFn({
		pi,
		depth: 0,
		maxDepth: DEFAULT_MAX_DEPTH,
		spawn: spawnChildSession,
		maxChildDurationMs: resolveRlmChildDurationMs(globalSettings),
		resolveChildModel: childModelResolver,
	});
	// The output language reaches the harness as a resolved value, not as a reader: the harness keeps no
	// route to a settings file, so the section a request gets is the one this load decided (design D4).
	const harnessHostFns = registerContinualHarness(pi, {
		agentDir: getAgentDir(),
		outputLanguage: resolveOutputLanguage(globalSettings),
		// The compaction reads no settings of its own, so the same resolution instance is enough here.
		resolveChildModel: childModelResolver,
	});
	registerBundledSkills(pi, { agentDir: getAgentDir() });
	// The OpenSpec layer's one gate: the resolved config decides for detection, the prompt supply, and the
	// setup offer together, so a handler added to this layer later cannot be registered past the switch
	// (design Decision 10). The two halves share the process's detection result: a reload runs this factory
	// again, and a verdict held per registration would probe the CLI once more (spec の検出条件).
	if (loadConfig(process.env).openspec.enabled) {
		const openspecDetected = sharedOpenspecDetector();
		optional(
			"the OpenSpec prompt supply",
			() => registerOpenspecPromptSupply(pi, { agentDir: getAgentDir(), detected: openspecDetected }),
			() => {},
		);
		optional(
			"the OpenSpec setup offer",
			() =>
				registerOpenspecInitPrompt(pi, {
					agentDir: getAgentDir(),
					detected: openspecDetected,
					cwd: () => sessionCwd,
					home: homedir(),
				}),
			() => {},
		);
		// The failure-pattern sections the workflow steps run with. They belong to this layer's switch for the
		// same reason the supply and the offer do: the store is a file under `openspec/`, so a session without
		// OpenSpec has nothing to be supplied from. It registers after the apply section, so the chunk that both
		// could speak to is already briefed when this handler decides to stay quiet about those patterns.
		attempt("the failure pattern sections", () =>
			registerFailurePatternPrompt(pi, { phase: routing.phase, projectRoot: readProjectRoot, apply }),
		);
	}
	// `sh` goes to the root tsrepl only. A built-in host function reaches the `rlm` child too, and a
	// child has no bash to run.
	registerTsrepl(pi, { hostFns: [createShHostFn(), rlm, ...harnessHostFns] });
	// One resolved TODO config and one open/closed state feed both registrations: the tool and the panel
	// handlers then cannot disagree on the line limit or on what the user last chose. The settings file was
	// read once above for this load — here and nowhere else — so the toggle key is fixed for the load,
	// which is what pi's shortcut registration needs, and an edit lands on the next `/reload`.
	const todo = resolveTodoConfig(process.env, globalSettings);
	const todoPanel = createTodoPanelState(todo.startCollapsed);
	registerManageTodos(pi, todo, todoPanel);
	registerTodoPanel(pi, todo, todoPanel);
	// Verification report saving reads the step the routing just updated, so it registers after the
	// routing — the same ordering the fit gate writes down for its `input` handlers (the verify layer
	// header names the dependency). Its failure costs the save tool and the nudge, nothing else.
	// The failure-pattern record reads its store through the session's one project-root reader, so the
	// recording and the supplied steps look at one file (design Decision 3 of `add-failure-patterns`).
	optional("verification report saving", () => registerVerifyReportSaving(pi, { phase: routing.phase, projectRoot: readProjectRoot }), () => {});
	// The `%` completion of change names is its own optional layer rather than part of the command
	// surface, so a host that will not take an autocomplete provider costs the list and not `/spirits-role`
	// (spec `change-name-completion` / 補完の登録).
	optional("change name completion", () => registerChangeNameCompletion(pi), () => {});
	// The bash guard is a sibling layer and the last registration. It runs on the way to every bash
	// call, so a guard that cannot start is a degraded layer rather than a failed load, and a guard
	// that cannot answer leaves the call alone (the handler swallows what it cannot decide).
	optional("the bash action guard", () => registerBashGuard(pi), () => {});
}
