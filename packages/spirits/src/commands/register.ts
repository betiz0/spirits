/**
 * Wiring of the managed command surface.
 *
 * The host takes no part in the role, the step, or the conversation boundary, so this surface is what
 * puts them on a session. It registers:
 *
 * - `/spirits-role`, which locks the role, sets a role or step target and thinking level, reports how
 *   the routing is running, and opens the settings list on a terminal;
 * - `/spirits-clear`, the conversation boundary;
 * - the `context` handler that keeps cleared conversation out of the LLM context;
 * - the `session_before_compact` handler that stops a compaction from summarizing it back in;
 * - the footer badge, refreshed on every session start.
 *
 * Everything with a side effect goes through `pi`, the injected settings writer, or the routing phase,
 * so a test can drive the whole surface without pi.
 */

import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext, ModelSelectEvent } from "@earendil-works/pi-coding-agent";
import type { AutocompleteItem } from "../types/host.ts";
import { readIgnoredSettings, readRoutingSettings } from "../config.ts";
import { deleteGlobalSettingsPathIfPresent, globalSettingsPathExists } from "./settings-store.ts";
import type { RoleSettingsReader } from "./role-settings.ts";
import type { RoutingSettings } from "../config.ts";
import { intentHtmlNoticeWithUrls, type ServeIntentHtml } from "../shared/intent-html-serving.ts";
import { changeListReader, chooseChange, parseApplyArguments, type ChangeChoice, type ChangeEntry } from "./apply-resolve.ts";
import type { ApplyOrchestrator } from "./apply-run.ts";
import {
	APPLY_BUSY_REASON,
	APPLY_COMPLETED_NOTICE,
	APPLY_LIST_UNAVAILABLE_NOTICE,
	APPLY_NO_CHANGE_NOTICE,
	APPLY_NOT_WIRED_NOTICE,
	APPLY_PICK_TITLE,
	APPLY_RUN_IN_FLIGHT_NOTICE,
	COMMAND_SPIRITS_APPLY,
	COMMAND_SPIRITS_CLEAR,
	COMMAND_SPIRITS_INTENT_APPLY,
	COMMAND_SPIRITS_ROLE,
	INTENT_APPLY_UNAVAILABLE_REASON,
	MODEL_ROLES,
	MODEL_ROLE_STRONG,
	ROLE_ENTRY_TYPE,
	EXTENSION_MODE_PRINT,
	EXTENSION_MODE_TUI,
	INPUT_SOURCE_INTERACTIVE,
	STEP_CONFIRM_CANCEL,
	STEP_CONFIRM_CONTINUE,
	STEP_DEFINITIONS,
	STEP_ENTRY_TYPE,
	THINKING_LEVELS,
	applyChangeNotFoundNotice,
	isRoutingModel,
} from "../constants.ts";
import type { ChangeRootAnswer } from "../shared/change-root-answer.ts";
import { stepConfirmWait } from "../shared/step-confirm-wait.ts";
import { applyIntentRevision } from "./intent-apply.ts";
import type { RoutingPhase } from "../routing/phase.ts";
import { stepEntryDisposition } from "../routing/phase.ts";
import { resolveRequestRole } from "../routing/router.ts";
import { latestSuccessfulModel, modelKey } from "../routing/resolve.ts";
import { alreadyCleared, boundaryCompactionResult, clearedMessageCount, recordClearBoundary } from "./clear.ts";
import type { InputEvent } from "@earendil-works/pi-coding-agent";
import {
	createRoleBadge,
	formatModelKey,
	formatRoleStatus,
	GLOBAL_WORD,
	type RoutingEnablementFacts,
	routingModelAvailable,
	routingModelGuide,
	roleBadgeLines,
	roleBadgeState,
	roleResolutionLines,
	roleSettingWarning,
	resolveModelTarget,
	stepSettingLines,
	inheritedRole,
	parseRoleCommand,
	type LastRequestReport,
	type RoleBadge,
	type RoleCommand,
	type RoleStatusReport,
} from "./role.ts";
import { RolePanel, missingStartersFor, modelChoices, openRolePanel } from "./role-panel.ts";
import {
	applyRoleLock,
	applyRoleSetting,
	strongIsUsable,
	type RoleWriteDeps,
	type SettingChange,
} from "./role-write.ts";
import { patchGlobalSettings, patchGlobalSettingsPath, writePathValue } from "./settings-store.ts";
import type { SettingsPatch, SettingsPath, SettingsWriteScope } from "./settings-store.ts";

/** What the command surface needs from the host. */
export interface ManagedCommandsDeps {
	/**
	 * The step methods the command surface reads and ends. `beginSession` and `handleInput` belong to the
	 * routing layer that owns the phase, so this surface never reaches for them.
	 */
	phase: Pick<
		RoutingPhase,
		| "current"
		| "lock"
		| "setRole"
		| "restoreLock"
		| "restoreStep"
		| "step"
		| "endStep"
		| "undoInput"
		| "undoToken"
		| "rejectStep"
		| "stepStartedByInput"
	>;
	/** Footer badge, shared with the route's role reporting. A test can leave it out. */
	badge?: RoleBadge;
	/** The last request the routing answered, for `status`. */
	lastRequest?: () => LastRequestReport | undefined;
	/** Effective settings, read per command so a report and a warning cannot read a stale file. */
	readSettings?: () => RoutingSettings;
	/**
	 * The layered role settings view: the two files, the approval record, and the overlay composed
	 * into one read (design Decision 2 of `add-project-role-settings`). When present, `status` and
	 * the list read the view — settings, provenance, scoped diagnostics, approval state — and the
	 * approvals it offers (closing the list, choosing the routing model) record through it. Absent,
	 * the surface reads the single settings object it has always read.
	 */
	roleSettings?: RoleSettingsReader;
	/**
	 * Settings writers. Production writes pi's global file through `settings-store.ts`; a test replaces
	 * them to watch the writes without touching a file. Both surfaces — the command and the settings list
	 * — go through these two, which is what makes a list edit and a command line one behavior.
	 */
	patchSettings?: (patch: SettingsPatch) => void;
	patchSettingsPath?: (path: SettingsPath, value: unknown) => void;
	/**
	 * Whether pi's global settings file holds one key, which is what an unset in the list asks before it deletes.
	 *
	 * A test seam beside the writers, for the same reason: the list's unset asks the file rather than the
	 * effective settings, and a test drives that answer without pointing the extension at a real agent
	 * directory (design Decision 8 of `align-role-model-candidates-with-scope`).
	 */
	settingsPathExists?: (path: SettingsPath) => boolean;
	/**
	 * The list's `unset` delete, which asks the file the same question under the lock it takes to delete.
	 *
	 * The same seam for the same reason: a test answers it without pointing the extension at a real agent
	 * directory, and the answer is what keeps a key another process removed from buying a rewrite of the
	 * same bytes (design Decision 8 of `align-role-model-candidates-with-scope`).
	 */
	deleteSettingsPathIfPresent?: (path: SettingsPath) => boolean;
	/**
	 * The project-scope writers: the same four questions answered against
	 * `<cwd>/.spirits/settings.json` instead of the global file. The default write target of a settings
	 * change is the project (design Decision 1 of `add-project-role-settings`), so the entry injects
	 * these; a wiring that injects none sends the project scope to the user writers above, which is the
	 * shape a test without a project scope drives.
	 */
	patchProjectSettings?: (patch: SettingsPatch) => void;
	patchProjectSettingsPath?: (path: SettingsPath, value: unknown) => void;
	projectSettingsPathExists?: (path: SettingsPath) => boolean;
	deleteProjectSettingsPathIfPresent?: (path: SettingsPath) => boolean;
	/**
	 * The two readers `/spirits-intent-apply` needs and cannot reach itself: `verify` and `harness` are both
	 * sibling layers, so the entry point hands the change resolution and the intent page builder over here
	 * (design Decision 11). Absent, the command is still registered and says it has nothing to write with.
	 *
	 * The intent's own shape — its sections, its fences, the marker's digest — is not on this list. It came
	 * here as a third injection while the definition sat in `harness`, and it lives in
	 * `shared/intent-document.ts` now, which both layers may read (d-verify2 S-1, S-2, W-3).
	 */
	resolveChangeRoot?: (changeName: string) => Promise<ChangeRootAnswer>;
	/**
	 * The `/spirits-apply` orchestrator, or nothing when that layer did not start.
	 *
	 * Two places on this surface need it and neither owns it: the command reads a line into a change name
	 * and hands it over, and `/spirits-clear` tells it that the conversation its chunks were cut against
	 * is gone. The entry builds it because it is the only place allowed to join the layers behind it.
	 */
	apply?: ApplyOrchestrator;
	renderIntentHtml?: (html: { changeName: string; content: string; sha256: string }) => string;
	/** The listener shared with the propose page writer; called only after apply rebuilt the page. */
	serveIntentHtml?: ServeIntentHtml;
	/**
	 * The clocks of the step-start confirmation, in milliseconds.
	 *
	 * The defaults are the wait the product promises; a test hands a pair of its own so the boundary between
	 * "the wait ran out" and "the user closed it" is measured in tens of milliseconds rather than ten seconds.
	 */
	stepConfirmClock?: { timeoutMs: number; slackMs: number };
	/**
	 * Reports that the clear boundary's two handlers — the `context` removal and the
	 * `session_before_compact` takeover — are registered.
	 *
	 * The fit gate may only offer its clear answer on a session whose conversation is actually removed
	 * and whose compaction is actually taken over: recording a boundary nothing obeys is worse than no
	 * answer at all. The entry wires this to the gate's contract getter, which answers
	 * "unavailable" until this reports (design Decision D5 of choose-clear-or-compact-on-role-switch).
	 */
	boundaryHandlersWired?: () => void;
	/**
	 * Reports each compaction this surface's hook decided on: true when the clear boundary took the
	 * compaction over, false when pi's ordinary summary proceeded.
	 *
	 * The fact is overwritten per compaction, so a reader always sees the newest one and nothing
	 * survives from an older compaction; the fit gate reads it to decide whether a second compaction
	 * can still shrink the conversation (design Decision D6 of choose-clear-or-compact-on-role-switch).
	 */
	boundaryCompactionTakenOver?: (takenOver: boolean) => void;
}

/** The usage line shown for a line the grammar cannot read, and for an item that needs one. */
// The line names how a step ends as well as how a setting is written: a continuing step keeps its role
// and its model after the run, so a user who wonders why the answers stayed strong has to be told the
// way out at the moment the command refuses their line. The `global` clause says where a change lands
// by default and how to choose the user file instead (spec `managed-commands` /
// `/spirits-role` は対象 項目 値の文法で設定する).
const USAGE =
	"use /spirits-role <normal|strong> to lock, /spirits-role <role> model <provider/id>, /spirits-role <role|step> thinking <level>, /spirits-role <step> role <role>, unset to clear, or status. settings write to the project's .spirits/settings.json unless the line starts with global, which writes to the user's settings. a step ends on a role lock, on /spirits-clear, or when another step starts.";

/** Register the managed commands and the context handlers. */
export function registerManagedCommands(pi: ExtensionAPI, deps: ManagedCommandsDeps): void {
	const badge = deps.badge ?? createRoleBadge();
	const readSettings = deps.readSettings ?? (() => readRoutingSettings(pi.getSettings()));

	// The two scopes' writers, as injected or as production. The project writers fall back to the user's
	// when the wiring injects none, which is the shape a test without a project scope drives; the entry
	// injects both, and the entry-level case pins that a default write lands in the project file.
	const userWriters = {
		patch: deps.patchSettings ?? patchGlobalSettings,
		patchPath: deps.patchSettingsPath ?? patchGlobalSettingsPath,
		exists: deps.settingsPathExists ?? globalSettingsPathExists,
		delete: deps.deleteSettingsPathIfPresent ?? deleteGlobalSettingsPathIfPresent,
	};
	const projectWriters = {
		patch: deps.patchProjectSettings ?? userWriters.patch,
		patchPath: deps.patchProjectSettingsPath ?? userWriters.patchPath,
		exists: deps.projectSettingsPathExists ?? userWriters.exists,
		delete: deps.deleteProjectSettingsPathIfPresent ?? userWriters.delete,
	};
	const writersFor = (scope: SettingsWriteScope): typeof userWriters => (scope === "project" ? projectWriters : userWriters);

	/** The writes the command and the list share, so neither can have a settings file of its own. */
	const writes: RoleWriteDeps = {
		lockRole: (role) => {
			// The phase is the lock pi obeys for the rest of the session; the entry is what a resume reads
			// back. Both here, so a lock is never half-applied. Locking ends the running step, which the
			// phase reports through its own hook.
			deps.phase.setRole(role);
			pi.appendEntry(ROLE_ENTRY_TYPE, { role });
		},
		patchSettings: (patch, scope) => writersFor(scope).patch(patch),
		patchSettingsPath: (path, value, scope) => writersFor(scope).patchPath(path, value),
		settingsPathExists: (path, scope) => writersFor(scope).exists(path),
		deleteSettingsPathIfPresent: (path, scope) => writersFor(scope).delete(path),
	};

	/**
	 * Run one parsed command line.
	 *
	 * The order is fixed by the spec: the session change, then the settings file, then the notice, then
	 * `ctx.reload()` as the last statement. A file that refuses keeps the session change and skips the
	 * reload, because the defaults a reload would read are the unchanged ones.
	 */
	async function run(command: RoleCommand, ctx: ExtensionCommandContext): Promise<void> {
		switch (command.kind) {
			case "usage": {
				ctx.ui.notify(`${command.reason}\n${USAGE}`, "warning");
				return;
			}
			case "status": {
				ctx.ui.notify(formatRoleStatus(statusReport(ctx)), "info");
				return;
			}
			case "panel": {
				// `hasUI` is true in RPC mode too, where `custom()` returns nothing at all, so the mode is
				// what decides whether the list can open (design Decision 11).
				if (ctx.mode !== EXTENSION_MODE_TUI) {
					// print is the one mode that must stay silent: its stdout is the model's answer, and an
					// argumentless `/spirits-role` has no answer to add to it (design Decision 9).
					if (ctx.mode === EXTENSION_MODE_PRINT) return;
					ctx.ui.notify(formatRoleStatus(statusReport(ctx)), "info");
					return;
				}
				// Closing the list approves the project settings' current content (design Decision 4 of
				// `add-project-role-settings`); without the layered reader there is nothing to approve. The
				// one callback is the model selection's too, so both approval opportunities report a refused
				// record in one voice, and the badge is redrawn from the state the approval left — the
				// close that changed nothing still pays no reload (d-verify1 C-4).
				await openRolePanel(ctx, panel(ctx), deps.roleSettings ? { onClose: () => { approveProjectSettings(ctx); drawBadge(ctx); } } : undefined);
				return;
			}
			case "lock": {
				const write = applyRoleLock(writes, command.scope, command.role);
				// The badge follows the lock at once: the reload below redraws it on the new runtime, and a
				// reload that never happens must not leave the old runtime showing the previous role.
				drawBadge(ctx, command.role);
				ctx.ui.notify(write.message, write.saved ? "info" : "error");
				if (!write.saved) return;
				warnAfterChange({ askingForStrong: command.role === MODEL_ROLE_STRONG, wrote: write.wrote }, ctx);
				await ctx.reload();
				return;
			}
			case "set": {
				const setting = command.setting;
				let value = command.value;
				if (setting.item === "model" && value !== undefined) {
					const target = resolveModelTarget(ctx.modelRegistry.getAvailable(), value);
					if ("error" in target) {
						ctx.ui.notify(`${target.error}\n${USAGE}`, "warning");
						return;
					}
					value = formatModelKey(target.model);
				}
				const write = applyRoleSetting(writes, command.scope, setting, value);
				ctx.ui.notify(write.message, write.saved ? "info" : "error");
				if (!write.saved) return;
				// Every setting change gets the same look: the strong half of the notice only applies to a
				// change that asked for strong, the routing-is-off half to any change at all.
				warnAfterChange({ askingForStrong: isStrongChange(setting, value), wrote: write.wrote }, ctx);
				await ctx.reload();
				return;
			}
		}
	}

	/**
	 * Say the one thing a change needs, without taking the change back.
	 *
	 * Two notices exist and each has its own trigger: any command change while the session sits on a
	 * physical model says the routing is not in force, and only a change that asked for strong says when
	 * strong has nothing to run on. Setting strong's own target is never that second notice (spec
	 * `managed-commands` / 設定時の警告は書き込んだ値で判定し).
	 *
	 * The judgment reads the settings with this command's own write folded in: `pi.getSettings()` serves
	 * the values from before the write until the reload, so `/spirits-role strong model <ref>` would
	 * otherwise be told that the target it just wrote does not exist (design Decision 4).
	 */
	function warnAfterChange(
		change: { askingForStrong: boolean; wrote: readonly SettingChange[] },
		ctx: ExtensionCommandContext,
	): void {
		// One change lands on one key today, and an unset that cleared nothing lands on none, so the fold is
		// over a list. An empty list reads the settings as they stand.
		// The layered reader reads the files the write just landed in, so the judgment sees the change
		// without the fold. Without it, the fold stands in for the reload that has not happened yet:
		// `pi.getSettings()` serves the values from before the write until then.
		const settings = deps.roleSettings
			? deps.roleSettings.read().settings
			: change.wrote.length > 0
				? readRoutingSettings(
						change.wrote.reduce<unknown>(
							(current, part) => writePathValue(current, part.path, part.value),
							pi.getSettings(),
						),
					)
					: readSettings();
		const physicalModelSelected = isPhysicalSelection(ctx);
		const facts = routingFacts(ctx);
		const warning = roleSettingWarning({
			setStrong: change.askingForStrong,
			strongUnresolved: change.askingForStrong && !strongIsUsable(settings, ctx.modelRegistry),
			physicalModelSelected,
			// Scope matters only for the instruction attached to a physical selection.
			scoped: physicalModelSelected && facts.scoped,
			interactive: facts.interactive,
			routingModelAvailable: facts.available,
		});
		if (warning) ctx.ui.notify(warning, "warning");
	}

	/** The three facts every notice that offers a way out reads off the host. */
	function routingFacts(ctx: ExtensionCommandContext): RoutingEnablementFacts {
		return {
			available: routingModelAvailable(ctx.modelRegistry.getAll()),
			scoped: routingModelOutOfScope(ctx),
			interactive: ctx.mode === EXTENSION_MODE_TUI,
		};
	}

	/**
	 * Draw the badge from the state the session is in right now. This is the badge's only writing point.
	 *
	 * The value is the same resolution the route, the list, and `status` read, taken at the moment of
	 * drawing — the settings, the lock, the running step, and the session's model. Nothing writes a role the
	 * route reported, so a session that sends no request still reads the truth and the line cannot promise a
	 * role the next request will not use (spec `managed-commands` /
	 * badge は状態の射影を決められた時点で描き直す).
	 *
	 * `lockedRole` overrides the phase's role for the one caller that cannot wait for a re-read: the list
	 * draws the badge right after applying a lock, and the read that would confirm the lock is the read that
	 * may just have failed (d-verify5 W-1).
	 */
	function drawBadge(ctx: ExtensionContext, lockedRole?: string): void {
		const role = lockedRole ?? deps.phase.current();
		// Read first and outside the try: the session's model is a property rather than a call, so the one
		// fact the fallback below needs is the one fact it can still have.
		const physical = isPhysicalSelection(ctx);
		try {
			const step = deps.phase.step();
			const previous = latestSuccessfulModel(ctx.sessionManager.getBranch(), ctx.modelRegistry).model;
			badge.update(
				roleBadgeLines(
					roleBadgeState({
						routingEnabled: !physical,
						settings: readSettings(),
						phaseRole: role,
						...(step ? { step } : {}),
						lookup: ctx.modelRegistry,
						...(ctx.thinkingLevel ? { sessionThinkingLevel: ctx.thinkingLevel } : {}),
						...(previous ? { previous } : {}),
					}),
				),
				ctx,
			);
		} catch {
			// A projection reads the host, and the host can refuse one in the middle of a change — the settings
			// file that went unreadable right after the write landed. The line still has to agree with what the
			// session holds, and the lock it holds is the one fact that needs no read: draw the role alone and
			// let the model come back with the next draw (d-verify5 W-1).
			badge.update(roleBadgeLines(physical ? { kind: "off" } : { kind: "role", role }), ctx);
		}
	}

	/** Whether a settings change asks for strong: a step set to strong, and nothing else. */
	function isStrongChange(setting: { target: "role" | "step"; name: string; item: string }, value: string | undefined): boolean {
		return setting.target === "step" && setting.item === "role" && value === MODEL_ROLE_STRONG;
	}

	/**
	 * Record the approval when the event is the user choosing the routing model on a terminal.
	 *
	 * Pi fires `model_select` for `/model` and the cycle shortcut with `source` `set` or `cycle`, and
	 * for a selection the session took back with `restore`; only the first two are a choice, and only
	 * on a terminal is there someone making one. Re-selecting the model that is already selected
	 * fires nothing at all, so this is not a re-approval path: closing the list is (design Decision 4
	 * of `add-project-role-settings`). A record that will not write is told as unapproved.
	 *
	 * This and the list's close are the two approval opportunities, and both run through here, so the
	 * refusal is told in one voice from one place (d-verify1 W-2).
	 */
	function approveOnRoutingSelection(event: ModelSelectEvent, ctx: ExtensionContext): void {
		if (ctx.mode !== EXTENSION_MODE_TUI) return;
		if (!isRoutingModel(event.model)) return;
		if (event.source !== "set" && event.source !== "cycle") return;
		approveProjectSettings(ctx);
	}

	/** Record the project settings' current content as approved, and say so when the record refuses. */
	function approveProjectSettings(ctx: { ui: ExtensionContext["ui"] }): void {
		const outcome = deps.roleSettings?.approve();
		if (outcome === undefined) return;
		if (!outcome.ok) ctx.ui.notify(`project settings were not approved: ${outcome.reason ?? "the record would not write"}`, "warning");
	}

	/** Everything `status` shows, gathered from the phase, the settings, and the host. */
	function statusReport(ctx: ExtensionCommandContext): RoleStatusReport {
		// The layered view carries the settings, the diagnostics, and the project's approval state in one
		// read; without it the surface reads the single settings object it has always read.
		const view = deps.roleSettings?.read();
		const settings = view ? view.settings : readSettings();
		const step = deps.phase.step();
		// Ignored values are the settings file's own words, so they are read from the raw settings object
		// rather than from the routing view that already dropped them. They also tell a written-but-
		// unreadable target apart from one that was never set.
		const ignored = view
			? view.ignored
			: readIgnoredSettings({ user: { state: "content", content: pi.getSettings() } });
		const previous = latestSuccessfulModel(ctx.sessionManager.getBranch(), ctx.modelRegistry).model;
		// The same targets the route would resolve, the last successful response included: a report that
		// read the settings instead would call an unusable target the answer.
		const targets = roleResolutionLines(settings, ctx.modelRegistry, {
			...(previous ? { previous } : {}),
			ignored,
			...(view ? { provenance: view.provenance } : {}),
		});
		return {
			routingEnabled: isRoutingModel(ctx.model),
			sessionModel: ctx.model ? modelKey(ctx.model) : undefined,
			routingModelInScope: !routingModelOutOfScope(ctx),
			routingModelAvailable: routingModelAvailable(ctx.modelRegistry.getAll()),
			interactive: ctx.mode === EXTENSION_MODE_TUI,
			lock: deps.phase.lock(),
			...(step
				? { step: { name: step.name, continuing: step.continuing, role: resolveRequestRole(step, settings, deps.phase.current()) } }
				: {}),
			...(deps.lastRequest ? { last: deps.lastRequest() } : {}),
			normal: targets.normal,
			strong: targets.strong,
			stepSettings: stepSettingLines(settings),
			// Every line names the file that holds the value, because the fix lives in that file: the same
			// key can be wrong in the project file and right in the user's (design Decision 8).
			ignored: ignored.map((entry) => `${entry.scope} ${entry.path}: ${entry.reason}`),
			// The write target is the scope a settings change lands in without `global`, and the project
			// file's path with its approval state: where a fix goes and whether resolution reads it.
			...(view ? { writeTarget: { scope: "project" as const, path: view.project.path }, project: view.project } : {}),
		};
	}

	/**
	 * The settings list, reading the same sources the command reads.
	 *
	 * The read runs again on every screen draw, and the list's own writes come back as `written`. They are
	 * folded into the raw settings object with `writePathValue`, the same primitive the write itself uses,
	 * because `pi.getSettings()` will not carry them until the reload that closes the screen — and a row
	 * that kept describing the startup settings would describe a session the user has already left (spec
	 * `managed-commands` / 一覧での編集はコマンドと同じ書き込みを行う).
	 */
	function panel(ctx: ExtensionCommandContext): RolePanel {
		return new RolePanel(
			(written) => {
				// The layered read is fresh from the two files, so the list's own writes are already in
				// it and no fold stands in for the reload. Without the reader the fold is the only way a
				// row can show what the write just landed.
				const view = deps.roleSettings?.read();
				const raw = written.reduce<unknown>((settings, change) => writePathValue(settings, change.path, change.value), pi.getSettings());
				const settings = view ? view.settings : readRoutingSettings(raw);
				const previous = latestSuccessfulModel(ctx.sessionManager.getBranch(), ctx.modelRegistry).model;
				const last = deps.lastRequest?.();
				const step = deps.phase.step();
				const ignored = view ? view.ignored : readIgnoredSettings({ user: { state: "content", content: raw } });
				return {
					lock: deps.phase.lock(),
					...(step ? { step } : {}),
					settings,
					...(view ? { provenance: view.provenance, project: view.project } : {}),
					lookup: ctx.modelRegistry,
					...(ctx.thinkingLevel ? { sessionThinkingLevel: ctx.thinkingLevel } : {}),
					...(last ? { last } : {}),
					...(previous ? { previous } : {}),
					routingOff: isPhysicalSelection(ctx),
					...(ctx.model ? { currentModel: modelKey(ctx.model) } : {}),
					ignored,
					// The command completion cannot see the catalog and so cannot offer models; this screen
					// can, and it is where a user who typed a reference wrong comes to fix it. The candidates open
					// on the models the session's scope leaves, which is the set the host's own model selector
					// opens on, and the row keeps a way to every model that can answer. The write is not cut by the
					// scope: the routing and the command line never limit a target by it.
					modelChoices: modelChoices(ctx.modelRegistry.getAvailable(), modelScopeOf(ctx)),
					missingStarters: missingStartersFor(pi.getCommands()),
				};
			},
			writes,
			// A lock is a lock wherever it came from, so the list draws the badge the command draws it —
			// including when the settings file refused to save it. The role the list hands over is the lock it
			// applied, which is the one fact the draw can use even when its own re-read is what failed
			// (d-verify5 W-1).
			{ lockDrawn: (role) => drawBadge(ctx, role), sessionLock: () => deps.phase.lock() },
		);
	}

	pi.registerCommand(COMMAND_SPIRITS_ROLE, {
		description: "Lock the role, set a role or step target and thinking level, or show how routing runs",
		getArgumentCompletions: (argumentPrefix) => roleCompletions(argumentPrefix),
		handler: async (args, ctx) => {
			await run(parseRoleCommand(args), ctx);
		},
	});

	pi.registerCommand(COMMAND_SPIRITS_CLEAR, {
		description: "Drop the conversation before this point from the model context",
		handler: async (_args, ctx) => {
			if (alreadyCleared(ctx.sessionManager.getBranch())) {
				ctx.ui.notify("already cleared: nothing new to drop from the context", "info");
				return;
			}
			// The boundary write itself is shared with the fit gate's clear answer; everything this
			// command does around it stays here.
			recordClearBoundary((customType, data) => pi.appendEntry(customType, data));
			// Clearing ends the running step: the conversation it belonged to is out of the context. The
			// badge follows the phase back down.
			deps.phase.endStep();
			// A chunked apply is cut on the same boundary, and this one cuts its conversation away from
			// underneath it: the chunks behind this line are no longer in front of the model, so the loop
			// that would send the next one is over (spec 手動の /spirits-clear でも待機が解ける).
			deps.apply?.release();
			drawBadge(ctx);
			ctx.ui.notify("conversation cleared from the model context", "info");
		},
	});

	// `/spirits-intent-apply` is the way back from the intent edit page. It is registered with the rest of
	// the surface rather than as a layer of its own: the command list would otherwise live in two places
	// (design Decision 11). The two readers it cannot reach itself come from the entry, and a wiring that
	// hands it none gets one notice rather than a half-written file.
	pi.registerCommand(COMMAND_SPIRITS_INTENT_APPLY, {
		description: "Write the intent you edited in intent.html back to intent.md",
		handler: async (args, ctx) => {
			if (deps.resolveChangeRoot === undefined || deps.renderIntentHtml === undefined) {
				ctx.ui.notify(INTENT_APPLY_UNAVAILABLE_REASON, "error");
				return;
			}
			const result = await applyIntentRevision({
				args,
				cwd: ctx.cwd,
				resolveChangeRoot: deps.resolveChangeRoot,
				renderHtml: deps.renderIntentHtml,
			});
			switch (result.kind) {
				case "applied": {
					const urls =
						ctx.mode === EXTENSION_MODE_TUI
							? (await deps.serveIntentHtml?.({
									mode: ctx.mode,
									changeName: result.changeName,
									page: "intent",
									notify: (message, type) => ctx.ui.notify(message, type),
								})) ?? []
							: [];
					ctx.ui.notify(intentHtmlNoticeWithUrls(result.notice, urls), "info");
					// The next step is put in front of the person and never sent for them: the plan artifacts
					// come after the intent, and running that update is their call.
					ctx.ui.setEditorText(result.nextStep);
					return;
				}
				case "intent-saved-page-stale": {
					ctx.ui.notify(result.notice, "warning");
					return;
				}
				case "rejected": {
					ctx.ui.notify(result.reason, "warning");
					return;
				}
			}
		},
	});

	// `/spirits-apply` is the chunked apply: it reads one command line into a change and its instructions,
	// then hands them to the orchestrator that works the `## 番号.` groups one at a time. It belongs to this
	// surface for the same reason as the two above — one place registers the commands a session can type —
	// and a wiring that hands it no orchestrator says so rather than starting a run with nothing behind it.
	pi.registerCommand(COMMAND_SPIRITS_APPLY, {
		description: "Work through a change one task group at a time, with a conversation boundary between chunks",
		handler: async (args, ctx) => {
			await runApply(args, ctx);
		},
	});

	/**
	 * Start one chunked apply from the line typed after the command word.
	 *
	 * The gate comes first and it is deliberate: a run pi is still streaming, and an orchestration already
	 * holding this session, are both refused **before** the change list is read. A chunk sends its line into
	 * the conversation and writes a boundary before anything else happens, so starting one beside a running
	 * run would cut that run's conversation in half and queue a chunk behind it (spec 再投入は対象解決の前に
	 * 断られる). Only then is the target resolved, out of the same list the `%` completion reads, and only an
	 * exact match on it names a change.
	 */
	async function runApply(args: string, ctx: ExtensionCommandContext): Promise<void> {
		const apply = deps.apply;
		if (apply === undefined) {
			ctx.ui.notify(APPLY_NOT_WIRED_NOTICE, "warning");
			return;
		}
		if (apply.occupied()) {
			ctx.ui.notify(APPLY_BUSY_REASON, "warning");
			return;
		}
		// pi handles a registered command while a run is streaming, so this is the only point where a second
		// loop can still be stopped before it writes a boundary into somebody else's conversation.
		if (!ctx.isIdle()) {
			ctx.ui.notify(APPLY_RUN_IN_FLIGHT_NOTICE, "warning");
			return;
		}
		const parsed = parseApplyArguments(args);
		const choice = await chooseChange(parsed.changeName, changeListReader(pi, ctx.cwd), (names) => pickChange(names, ctx));
		const changeName = chosenName(choice);
		if (changeName === undefined) {
			ctx.ui.notify(refusalNotice(choice), "warning");
			return;
		}
		const started = await apply.start(
			{ changeName, ...(parsed.extraInstructions === "" ? {} : { extraInstructions: parsed.extraInstructions }), cwd: ctx.cwd },
			ctx,
		);
		if (started.kind === "done") ctx.ui.notify(APPLY_COMPLETED_NOTICE, "info");
		else if (started.kind === "refused") ctx.ui.notify(started.reason, "warning");
	}

	pi.on("context", (event, ctx) => {
		// Fires on every prompt with the conversation pi rebuilt from the session file, so a command at
		// the end of a finished turn, a resume, and an automatic compaction all land here.
		const drop = clearedMessageCount(ctx.sessionManager);
		// Out of range means the projection and the message list no longer agree — another extension's
		// context handler removed messages ahead of this one. Slicing then would cut conversation that
		// outlived the boundary, and an empty list would send a prompt with no conversation at all, so
		// leave the request alone (design Decision 4: the filter only ever shrinks what pi had).
		if (drop <= 0 || drop >= event.messages.length) return;
		return { messages: event.messages.slice(drop) };
	});

	pi.on("session_before_compact", (event, ctx) => {
		const result = boundaryCompactionResult(event, ctx.sessionManager);
		// The takeover fact travels per compaction: an ordinary summary overwrites a previous takeover
		// to false, so the gate's next decision reads only the compaction it just waited for.
		deps.boundaryCompactionTakenOver?.(result !== undefined);
		return result;
	});
	// Both boundary handlers are on the host now: from here the entry may hand the fit gate its
	// contract (design Decision D5 of choose-clear-or-compact-on-role-switch).
	deps.boundaryHandlersWired?.();

	// A tree move is not a session start: the branch changes under the runtime that is still running. The
	// routing layer has already put the step of the branch it landed on back (it runs first, because it
	// registers first); redraw the badge for that phase, because nothing else fires on a move (design
	// Decision 12).
	pi.on("session_tree", (_event, ctx) => {
		drawBadge(ctx);
	});

	// The host owns the session's model and thinking level and spirits writes neither, so a change made
	// through `/model` or `/thinking` reaches this surface only as an event. Without these two the badge
	// would go on describing the resolution of a model the session has left (spec `managed-commands` /
	// モデル切り替えで badge が従う, thinking レベルの切り替えで badge が従う).
	pi.on("model_select", (event, ctx) => {
		// The approval comes first and the draw after it (d-verify1 C-4): choosing the routing model on
		// a terminal is one of the two approval opportunities, so the badge is drawn from the state the
		// approval left — the resolution the next request takes — and never from the state before it.
		// A restore, a branch move, a startup model restore, and every non-terminal mode are not that
		// choice and record nothing, and the draw below is the one the selection always earned.
		approveOnRoutingSelection(event, ctx);
		drawBadge(ctx);
	});

	pi.on("thinking_level_select", (_event, ctx) => {
		// pi fires this only when the resolved level really changed, a model switch's rounding included. A
		// change that leaves the level alone fires nothing, and the badge is already right.
		drawBadge(ctx);
	});

	// A run ending is a state change like the two above, and the routing layer's own handler closes a step
	// that does not continue on this same event. Without a redraw here the line would go on naming the step's
	// role after the phase had come back to the lock, which is the same disagreement between the line and the
	// next request this surface exists to close (spec `managed-commands` /
	// badge は状態の射影を決められた時点で描き直す: ステップの終了時).
	pi.on("agent_settled", (_event, ctx) => {
		drawBadge(ctx);
	});

	pi.on("session_start", (event, ctx) => {
		// This handler runs after the routing layer's own start handler, which put the default role on the
		// phase. A session with a record of its own — one this surface wrote, or one an older spirits wrote
		// — takes that lock back, because `models.role` is a default and not a session's state. The running
		// step comes back from the branch's records on every kind of start, so a session reopened in the
		// middle of a step continues on it instead of on the lock, which is the same misunderstanding about
		// what the session was doing that this whole surface exists to close (design Decision 10).
		// A start writes nothing about a step it puts back: the records already say what runs on this branch,
		// and writing "no step" on a branch the user merely reopened would make the next reload believe the
		// step had ended. The one start that does write is the rejection of a step it refuses to put back.
		const branch = ctx.sessionManager.getBranch();
		const inherited = inheritedRole(branch);
		if (inherited) deps.phase.restoreLock(inherited);
		const disposition = stepEntryDisposition(branch, event.reason);
		if (disposition?.kind === "restore") {
			// The record's run identifier comes back with the step: the restored step is the same run, not a
			// second one, which is what a reader that watched it before the reload has to see.
			deps.phase.restoreStep(disposition.step, disposition.runId);
		} else if (disposition?.kind === "reject") {
			// The one start that does write. A record left open by a step that ends with its run says the run
			// was interrupted, and an interrupted run returns to the lock — but the open record would stay the
			// newest thing the branch says, and the next reload replaces the runtime rather than the
			// conversation, so it would put that step back. Recording the rejection is what keeps the answer
			// (design Decision 10).
			deps.phase.rejectStep();
		}
		// The badge is drawn from the state that came back, so a session reopened in the middle of a strong
		// step reads as that step rather than as the lock it started on.
		drawBadge(ctx);
	});

	pi.on("input", async (event, ctx) => {
		// Registered after the routing layer's own `input` handler — `src/index.ts` registers routing first —
		// which is what lets this one read the step the input just opened. An idle input on a step's starter
		// changes the state the badge projects, and the line has to follow it before the run rather than wait
		// for a request to report one.
		// The token is read before anything is waited for: it names this input, and it is the only thing the
		// rollback below may act on. Another extension's input that starts a step of its own, or a move between
		// branches while the confirmation is open, is a change this ask has no claim on (design Decision 7).
		const token = deps.phase.undoToken();
		if (await stepStartDeclined(event, ctx)) {
			// The input is taken back, and with it the step it opened — while nothing else has moved the phase:
			// the phase goes back where the input found it, so the next request runs on the role the session was
			// on before the line was typed (spec `managed-commands` / 中止すれば入力前に戻る).
			deps.phase.undoInput(token);
			drawBadge(ctx);
			return { action: "handled" as const };
		}
		drawBadge(ctx);
	});

	/**
	 * Whether the user stopped an input that was about to start a step the routing cannot honour.
	 *
	 * A step set to a role is a wish about which model answers, and a session on a physical model answers
	 * without asking spirits. That is the one place this surface refuses to be silent about a setting it is
	 * about to ignore, and the one place it is allowed to make the user wait (spec `managed-commands` /
	 * ステップ開始時に振り分けが無効なら確認してから進める).
	 */
	async function stepStartDeclined(event: InputEvent, ctx: ExtensionContext): Promise<boolean> {
		// Only a person at a terminal is asked, and only once per step start: an input that joined a run
		// already going asks nothing, and an input an extension sent has no one behind it to answer.
		if (ctx.mode !== EXTENSION_MODE_TUI || event.source !== INPUT_SOURCE_INTERACTIVE) return false;
		if (isPhysicalSelection(ctx) === false || !deps.phase.stepStartedByInput()) return false;
		const step = deps.phase.step();
		if (!step || !stepIsWorthConfirming(step.name)) return false;

		// The two clocks: the host's own countdown on the dialog, and one of ours a little earlier, which is
		// the only way to tell a dialog that ran out from one the user closed. A confirmation this surface
		// cannot read is a confirmation it must not wait for, so a host that refuses the dialog lets the input
		// through (spec `managed-commands` / 確認を出せなければ待たずに進む).
		const wait = stepConfirmWait(deps.stepConfirmClock);
		let answer: string | undefined;
		try {
			answer = await ctx.ui.select(
				`${step.name} would run on ${expectedRole(step)}, and routing is off, so it answers on ${ctx.model ? modelKey(ctx.model) : "a model this session selected"}. ${routingModelGuide({ scoped: routingModelOutOfScope(ctx), interactive: true })}. Run it anyway?`,
				[STEP_CONFIRM_CONTINUE, STEP_CONFIRM_CANCEL],
				{ timeout: wait.timeout, signal: wait.signal },
			);
		} catch {
			return false;
		} finally {
			wait.stop();
		}
		// No choice is two facts: the host's dialog closes with nothing chosen when it runs out and when the
		// user presses Esc, and only one of those is an answer.
		if (answer === undefined) return !wait.timedOut();
		return answer === STEP_CONFIRM_CANCEL;
	}

	/**
	 * The role the step was set to, which is the one the user is being told is not used.
	 *
	 * A step with only a thinking level set still expects a role, and it is the one the phase carries; a step
	 * with a role set expects that one (spec `managed-commands` / 既定ロールのあるステップでも確認する).
	 */
	function expectedRole(step: NonNullable<ReturnType<RoutingPhase["step"]>>): string {
		return resolveRequestRole(step, readSettings(), deps.phase.current());
	}

	/**
	 * Whether a step carries a role someone chose, which is what makes the wait worth asking for.
	 *
	 * A step that follows the lock asks nothing of the routing, so stopping it would be stopping the user
	 * over a setting they never set (spec `managed-commands` / 期待されるロールの無いステップでは確認しない).
	 */
	function stepIsWorthConfirming(name: string): boolean {
		const entry = readSettings().steps?.[name];
		if (entry?.role !== undefined || entry?.thinking !== undefined) return true;
		return STEP_DEFINITIONS.find((step) => step.name === name)?.defaultRole !== undefined;
	}
}

/**
 * The name picked out of a list of several, or nothing when there was no dialog to ask.
 *
 * A cancellation is the same answer as a host that offers no selector: both leave the command with no
 * target, which is why {@link chooseChange} treats a missing chooser as "nothing chosen" rather than
 * picking the first name it was handed.
 */
async function pickChange(entries: readonly ChangeEntry[], ctx: ExtensionCommandContext): Promise<ChangeEntry | undefined> {
	// The member itself is the question: a host that shows no dialogs has no `select` to call, and print
	// mode has one that answers nothing. Either way the answer is "nothing chosen", which is what makes
	// an ambiguous line stop rather than start the wrong change.
	if (typeof ctx.ui.select !== "function") return undefined;
	// The dialog shows each entry's screen-safe label and the answer is read back as the entry standing at
	// that place, so the name a run is started with is the CLI's own string and never what was rendered
	// beside it (d-verify4 C-7).
	const labels = entries.map((entry) => entry.label);
	try {
		const picked = await ctx.ui.select(APPLY_PICK_TITLE, labels);
		if (picked === undefined) return undefined;
		const at = labels.indexOf(picked);
		return at < 0 ? undefined : entries[at];
	} catch {
		return undefined;
	}
}

/** The name one resolution settled on, or nothing when it settled on a reason instead. */
function chosenName(choice: ChangeChoice): string | undefined {
	return choice.kind === "typed" || choice.kind === "sole" || choice.kind === "selected" ? choice.changeName : undefined;
}

/** The line that says why no change was started, naming what was looked for. */
function refusalNotice(choice: ChangeChoice): string {
	if (choice.kind === "not-found") return applyChangeNotFoundNotice(choice.candidate);
	if (choice.kind === "unavailable") return APPLY_LIST_UNAVAILABLE_NOTICE;
	return APPLY_NO_CHANGE_NOTICE;
}

/**
 * Whether the session runs on a model spirits does not route.
 *
 * The comparison itself is {@link isRoutingModel}, shared with the child-model resolution, so the badge,
 * the list, `status`, and the warnings cannot disagree about whether a session is routed.
 */
export function isPhysicalSelection(ctx: Pick<ExtensionContext, "model">): boolean {
	// A session that selected nothing is not a physical selection: it is the absence of one, and the
	// routing-off notice is about a model the user chose (spec `managed-commands` /
	// 物理モデルを選択している間の設定変更は振り分けが働いていないことを伝える: モデル未選択では警告しない).
	return ctx.model !== undefined && !isRoutingModel(ctx.model);
}

/**
 * The session's model scope in the spelling a candidate is built in.
 *
 * pi resolves `--models` / `enabledModels` into `ctx.scopedModels` at session start and swaps that set when
 * `/scoped-models` or the model selector changes it, so the list reads it on every draw and owns no copy of
 * it. An empty list is pi's own "the session limits nothing", and it leaves the candidates unlimited. The
 * names are cut against the models that can answer, never the other way round, because a scope entry can
 * outlive the model's credentials (spec `managed-commands` /
 * ロールのモデルの候補はセッションのモデルスコープに従う).
 */
function modelScopeOf(ctx: Pick<ExtensionContext, "scopedModels">): Set<string> {
	return new Set(ctx.scopedModels.map((entry) => formatModelKey(entry.model)));
}

/**
 * Whether the session limits its models to a scope that leaves the routing model out.
 *
 * A scope is the host's own list, and a model outside it cannot be selected by name, so this is what tells
 * a warning between "pick it in the selector" and "the selector does not hold it" (spec
 * `managed-commands` / スコープ外の手順を名指す).
 */
export function routingModelOutOfScope(ctx: Pick<ExtensionContext, "scopedModels">): boolean {
	const scope = ctx.scopedModels;
	return scope.length > 0 && !scope.some((entry) => isRoutingModel(entry.model));
}

/** A completion candidate, always with the `label` pi renders and re-reads (`undefined` crashes it). */
function item(value: string, description?: string): AutocompleteItem {
	return { value, label: value, ...(description ? { description } : {}) };
}

/**
 * Argument completions for `/spirits-role`.
 *
 * pi hands a completion function nothing but the prefix — no context, so no model catalog — which is
 * why a model reference is the one value this never offers (design Decision 8).
 *
 * The leading {@link GLOBAL_WORD} is consumed here the same way the grammar consumes it: the words
 * after it offer the object vocabulary minus `status` and minus a second `global`, because neither is
 * a setting the user scope applies to (spec `managed-commands` / 入力の補完は語彙を限定する).
 */
export function roleCompletions(argumentPrefix: string): AutocompleteItem[] | null {
	const prefix = argumentPrefix.toLowerCase();
	const trailing = prefix.endsWith(" ");
	const all = prefix.split(/\s+/).filter((token) => token !== "");
	const hasGlobal = all[0] === GLOBAL_WORD;
	// The object words: everything after a confirmed `global`, or the whole line without one.
	const tokens = hasGlobal ? all.slice(1) : all;
	// The word the user is typing: the last token when there is no space after it, otherwise nothing,
	// which means "offer every word of this level". With `global` alone and no space yet, the word being
	// typed is `global` itself.
	const typing = trailing ? "" : (tokens.at(-1) ?? (hasGlobal ? GLOBAL_WORD : ""));
	const level = trailing ? tokens.length : Math.max(tokens.length - 1, 0);
	const head = tokens[0] ?? "";
	const word = tokens[1] ?? "";

	const show = (candidates: AutocompleteItem[]): AutocompleteItem[] => candidates.filter((candidate) => candidate.value.startsWith(typing));
	const objects = (): AutocompleteItem[] => [
		...MODEL_ROLES.map((role) => item(role, "lock the session role")),
		...STEP_DEFINITIONS.map((step) => item(step.name, "step settings")),
	];

	// Typing the word `global` itself: the first-word vocabulary, narrowed to what is typed.
	if (hasGlobal && tokens.length === 0 && !trailing) {
		return show([
			item(GLOBAL_WORD, "write the setting to the user's settings"),
			item("status", "how the routing is running"),
			...objects(),
		]);
	}

	if (level === 0 && !hasGlobal) {
		return show([
			item(GLOBAL_WORD, "write the setting to the user's settings"),
			item("status", "how the routing is running"),
			...objects(),
		]);
	}
	// After a confirmed `global`: the objects only — no `status`, and no second `global`.
	if (level === 0 && hasGlobal) return show(objects());

	const isRole = MODEL_ROLES.includes(head);
	if (!isRole && !STEP_DEFINITIONS.some((step) => step.name === head)) return null;

	if (level === 1) {
		return show(
			isRole
				? [item("model", "the model this role answers with"), item("thinking", "the thinking level this role asks for")]
				: [item("role", "the role this step runs on"), item("thinking", "the thinking level this step asks for")],
		);
	}

	// The grammar is three words deep — object, item, value — so a prefix that already holds the value has
	// nothing left to complete, even with the space typed after it. A model reference is never completed:
	// pi gives a completion no context, so the catalog is not reachable from here at all.
	if (level > 2 || word === "model") return null;
	if (word === "role") return show([...MODEL_ROLES.map((role) => item(role)), item("unset", "follow the step default or the lock")]);
	if (word === "thinking") {
		return show([...THINKING_LEVELS.map((level) => item(level)), item("unset", "follow the role or the session selection")]);
	}
	return null;
}
