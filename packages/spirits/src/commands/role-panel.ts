/**
 * The `/spirits-role` settings list.
 *
 * One row per setting, a description that says what that setting resolves to, and a `SelectList` for
 * anything with more than two choices. pi-tui's `SettingsList` supplies the cursor, the wrapping, and
 * the submenu plumbing, and `ctx.ui.custom()` hosts the whole thing, so the screen behaves the way pi's
 * own settings screen does (design Decision 11).
 *
 * The list holds no state of its own: every row is read from the settings and the phase, and every edit
 * goes through the same writes the command performs — which is what makes a list edit and a command line
 * one behavior rather than two that happen to agree. What the list adds over the command is one thing: a
 * model picked out of the catalog, because a command completion never sees the catalog and this does.
 *
 * One screen inside a submenu keeps a thing to itself: a model row's candidate list can be switched from the
 * session's scope to every model that can answer, for as long as that submenu is open ({@link modelStages}).
 * That is a display state held by the submenu, not by a row or a setting, and no write goes through it.
 *
 * Two things the screen owes the fact that pi keeps the settings it read at startup:
 *
 * - A row shows the model that would answer, not the value that was saved. The resolution comes from the
 *   same lookup the route uses, so a target the catalog cannot use reads as unusable here exactly as it
 *   does in a request (spec `managed-commands` / 一覧の説明は実際の解決結果を示す).
 * - A row refreshes its value and its description together after a write, reading the settings with this
 *   list's own writes folded in. `pi.getSettings()` will not see them until the reload that closes the
 *   screen, and a description left on the old target would name a model that no longer answers.
 *
 * {@link RolePanel} is the part under test — it reads a snapshot, builds rows, and applies edits with no
 * terminal involved. {@link openRolePanel} is the thin pi-tui adapter on top of it.
 */

import type { ExtensionCommandContext, SlashCommandInfo, Theme } from "@earendil-works/pi-coding-agent";
import type { ExtensionModelRegistry, PiModel, ThinkingLevel } from "../types/host.ts";
import {
	type Component,
	getKeybindings,
	SelectList,
	SettingsList,
	type SelectListTheme,
	type SelectItem,
	type SettingItem as TuiSettingItem,
	type SettingsListTheme,
} from "@earendil-works/pi-tui";
import type { IgnoredSetting, RoleSettingsProvenance, RoutingSettings } from "../config.ts";
import type { ApprovalRead } from "./role-approvals.ts";

import {
	COMMAND_SOURCE_EXTENSION,
	MODEL_ROLES,
	MODEL_ROLE_NORMAL,
	MODEL_ROLE_STRONG,
	PI_VIRTUAL_MODEL_API,
	ROUTING_MODEL_REFERENCE,
	SETTINGS_KEY_MODELS,
	SETTINGS_KEY_ROLE,
	SETTINGS_KEY_STEPS,
	SETTINGS_KEY_THINKING,
	SETTINGS_KEY_NORMAL_MODEL,
	SETTINGS_KEY_STRONG_MODEL,
	STEP_DEFINITIONS,
	THINKING_LEVELS,
} from "../constants.ts";
import type { StepDefinition } from "../constants.ts";
import type { ActiveStep } from "../routing/phase.ts";
import { resolveRequestPlan } from "../routing/plan.ts";
import { resolveRequestRole } from "../routing/router.ts";
import { modelKey } from "../routing/resolve.ts";
import {
	formatModelKey,
	roleResolutionLines,
	strongSettingWarning,
	type LastRequestReport,
	type RoleResolutionLine,
	type SettingItem,
	targetAnswers,
} from "./role.ts";
import {
	applyRoleLock,
	applyRoleSetting,
	strongIsUsable,
	unsetRoleSettingIfPresent,
	type RoleWrite,
	type RoleWriteDeps,
} from "./role-write.ts";
import type { SettingsPath, SettingsWriteScope } from "./settings-store.ts";

/**
 * What the caller wants the screen's close to do besides returning (design Decision 4 of
 * `add-project-role-settings`).
 */
export interface RolePanelClose {
	/**
	 * Runs once when the list closes, after the screen is gone: the one callback that records the close's
	 * approval, reports a refused record, and redraws the badge from the state the approval left. Absent,
	 * the list opens without an approval opportunity.
	 */
	onClose?: () => void;
}

/** The word that returns a setting to unset, the same word the command takes. */
const UNSET = "unset";

/**
 * The candidate that switches a model row's list to every model that can answer.
 *
 * It is a candidate rather than a key because a candidate takes the gestures every other candidate takes —
 * this list's confirm input and a click — and it needs no word on the screen saying which key it is. Its
 * spelling carries no `/`, so it cannot name a model: a reference is always `provider/id` (design Decision
 * 4). It stays out of every row's {@link RolePanelRow.accepted}, so no write can be asked for it.
 */
const ALL_MODELS = "all models";

/** The scope of a session that limits nothing, which is how pi reports one with no `--models` / `enabledModels`. */
const NO_MODEL_SCOPE: ReadonlySet<string> = new Set();

/** What normal's model row shows when nothing is saved, because pi's own default is what answers. */
const PI_DEFAULT_LABEL = "pi default";

/** Joins the two halves of a step row's value, `<role> / <thinking>`, and splits them back apart. */
const STEP_VALUE_SEPARATOR = " / ";

/** Rows the main list shows at once; the rest scrolls, as on pi's own settings screen. */
const MAIN_VISIBLE_ROWS = 12;

/** Choices a submenu shows at once. */
const SUBMENU_VISIBLE_ROWS = 8;

/** Leads the reason a write refused, which the list shows inside itself rather than as a notice. */
const FAILURE_PREFIX = "not saved: ";

/**
 * Leads the reason a redraw refused a row whose write landed.
 *
 * The two failures are opposite facts about the session, so they do not share a prefix: one row that says
 * `not saved` about a change the session took takes the change back on screen (d-verify5 W-1).
 */
const REDRAW_FAILURE_PREFIX = "not redrawn: ";

/**
 * Leads every row while a physical model holds the session, and says what the rest of the row describes.
 *
 * Each row describes a resolution the routing would reach, and on that selection it reaches nothing, so a
 * row still in the present tense would promise a model the session will not use. One sentence serves the
 * whole screen because the fact it states belongs to the session rather than to any row (spec
 * `managed-commands` / 一覧の説明は実際の解決結果を示す).
 */
const ROUTING_OFF_LEAD = "routing is off while";

/** Names the model the session sits on in the spelling a reference is typed in. */
function routingOffLead(model: string | undefined): string {
	return `${ROUTING_OFF_LEAD} ${model ?? "a physical model"} is selected; if routing were in force, `;
}

/**
 * What a row says for the level pi itself holds when nothing of ours is set and the snapshot carried no
 * session selection to name.
 *
 * The role's level row and a step's row both land here, and they used to spell it two ways — one of them
 * calling the level `off` (d-verify4 G-1).
 */
const SESSION_LEVEL_WORDS = "the session's level";

/** The row id of the session lock, the one row that names no setting. */
const LOCK_ROW = "lock";

/**
 * The row id of the save target, the row that chooses where the list's edits write (design Decision 6
 * of `add-project-role-settings`). It is last, its default is the project, and confirming a candidate
 * writes no setting, locks no role, and ends no step.
 */
const SAVE_ROW = "save-target";

/** The save target's two candidates, the project first: the order the row lists them in. */
const SAVE_TARGETS: readonly string[] = ["project", "user"] as const;

/** The row id prefix of a step's row, which names the step and then the item. */
const STEP_ROW = "step:";

/** The choices a submenu stage offers, `unset` last where the setting has one. */
const ROLE_CHOICES: readonly string[] = [...MODEL_ROLES, UNSET];
const THINKING_CHOICES: readonly string[] = [...THINKING_LEVELS, UNSET];

/** One row of the list, before it becomes a pi-tui row. */
export interface RolePanelRow {
	/** Row id: `lock`, `<role>.<item>`, or `step:<name>`. */
	id: string;
	label: string;
	/** What the row resolves to. Shown while the row is selected. */
	description: string;
	/** Value shown at the right of the row. Never blank: an unset row says so. */
	currentValue: string;
	/**
	 * Every value the row's submenu offers. Empty means the row has nothing to offer.
	 *
	 * For a model row these are the candidates the user sees, which follow the session's model scope; what a
	 * write accepts is carried apart from them in {@link accepted}.
	 */
	values: string[];
	/**
	 * The values a write to this row accepts, for a row that writes a model target.
	 *
	 * Kept apart from {@link values} because the candidates may be narrowed to the session's scope while the
	 * write goes on taking every model that can answer: the switch to the full list is a display state, and a
	 * candidate the user reaches through it is a candidate the setting can hold (spec `managed-commands` /
	 * 一覧のロールのモデルの行が受け付ける値).
	 */
	accepted?: readonly string[];
	/** True for a row that chooses among the catalog's models, which is the row with the two sets and the switch. */
	models?: boolean;
	/**
	 * The sentence naming the routing off and the model it sits on, empty when the routing is in force.
	 *
	 * Carried apart from the description because two of the failures this screen can hit happen outside the
	 * list, in code that rewrites a row it already drew, and their reason has to land after the lead rather
	 * than in front of it.
	 */
	lead: string;
	/**
	 * Set for a step row, which is one setting shown as a pair: the row's `role` and `thinking` halves.
	 *
	 * The row id names the step, not either half, because the spec makes the pair one setting item — one
	 * row, then a role list, then a level list (spec `managed-commands` / 一覧のステップの行は 2 段で選ぶ).
	 */
	step?: string;
}

/** Split a row's `<role> / <thinking>` value back into its halves, `unset` for a half that is unset. */
export function stepRowValue(value: string): { role: string; thinking: string } {
	const [role, thinking] = value.split(STEP_VALUE_SEPARATOR).map((part) => part.trim());
	return { role: role || UNSET, thinking: thinking || UNSET };
}

/** One write this list made, kept so the rows read as the file will read once the reload lands. */
export interface PendingWrite {
	path: SettingsPath;
	value: unknown;
}

/**
 * The inputs the rows are read from, re-read on every screen draw.
 *
 * The list's own writes come back as the argument: the settings the host reports stay as they were until
 * the reload, and a row that kept describing those would describe a session nobody is in.
 */
export type PanelRead = (pending: readonly PendingWrite[]) => RolePanelSnapshot;

/** Everything the rows are read from, gathered once per screen. */
export interface RolePanelSnapshot {
	/** Role the session is locked to — the lock, not the role the running step happens to take. */
	lock: string;
	/** Effective settings, with this list's writes folded in. */
	settings: RoutingSettings;
	/**
	 * The catalog, which is what turns a saved model reference into "answers", "unusable", or "unreadable".
	 *
	 * Required because a row that cannot check says something false: the difference between a model that
	 * answers and one that does not is the whole content of the description (spec `managed-commands` /
	 * 一覧の説明は実際の解決結果を示す).
	 */
	lookup: ExtensionModelRegistry;
	/** Step in effect, for the rows that report it. */
	step?: ActiveStep;
	/** Thinking level the session selected, which is what a role or step level overrides. */
	sessionThinkingLevel?: ThinkingLevel;
	/** The last request the routing answered. */
	last?: LastRequestReport;
	/** Physical model of the last successful response, the last normal candidate. */
	previous?: PiModel;
	/** True when the session sits on a physical model, so no routing is in force. */
	routingOff?: boolean;
	/** The model the session sits on, in `provider/id` spelling, which the lead names. */
	currentModel?: string;
	/** Values the settings file holds that routing will not read. */
	ignored?: readonly IgnoredSetting[];
	/**
	 * Which file each effective `models.*` item came from, from the layered reader. Absent when the
	 * reader is not wired, which is the shape a screen without a project layer shows.
	 */
	provenance?: RoleSettingsProvenance;
	/** The project settings file and the approval its content holds, from the layered reader. */
	project?: { path: string; present: boolean; approval: ApprovalRead };
	/**
	 * What a role's model row shows and what it accepts, in `provider/id` spelling.
	 *
	 * Built from the models available at the moment the rows are read, cut by the session's model scope
	 * ({@link modelChoices}). The scope arrives here already resolved to names: the rows never read the host.
	 */
	modelChoices: ModelChoices;
	/** Steps none of whose starter commands this session has. */
	missingStarters: ReadonlySet<string>;
}

/**
 * The candidate sets a model row needs, from the models that can answer and the session's model scope.
 *
 * The displayed set and the accepted set are two answers on purpose. The scope is a fact about the session's
 * selector, not about this setting: the routing reaches a role's target and the command line writes it
 * whatever the scope says, so narrowing what the row shows may not narrow what a write takes (spec
 * `managed-commands` / ロールのモデルの候補はセッションのモデルスコープに従う,
 * 一覧のロールのモデルの行が受け付ける値).
 */
interface ModelChoices {
	/** Every physical model that can answer, in `provider/id` spelling. */
	all: string[];
	/** What the row opens on: {@link all} inside the session's scope, or all of it when the session has none. */
	display: string[];
	/** True when {@link display} leaves something out, which is when the row offers the switch to {@link all}. */
	narrowed: boolean;
	/** What a write accepts: every model that can answer plus `unset`, whatever the row displays. */
	accepted: string[];
}

/**
 * The models a role can be pointed at: pi's available models, minus every virtual entry, cut by the scope.
 *
 * The available side is the base and the scope only cuts. `ctx.scopedModels` is a resolved set that can name
 * a model whose credentials have gone or whose catalog entry has, and a candidate has to be a model the write
 * can use — so a name the scope holds that cannot answer is left out. An empty scope is pi's spelling of "the
 * session limits nothing", and then the candidates are everything that can answer.
 *
 * `narrowed` compares lengths rather than contents: {@link ModelChoices.display} is built by filtering
 * {@link ModelChoices.all}, so the two hold the same entries exactly when they hold the same number of them.
 */
export function modelChoices(models: readonly PiModel[], scope: ReadonlySet<string> = NO_MODEL_SCOPE): ModelChoices {
	// Excluded by api, the same test the routing lookup uses: a virtual entry routes requests instead of
	// answering them, and another extension's virtual model is not named `spirits/auto`.
	const all = models.filter((model) => model.api !== PI_VIRTUAL_MODEL_API).map(formatModelKey);
	const display = scope.size === 0 ? all : all.filter((key) => scope.has(key));
	return { all, display, narrowed: display.length !== all.length, accepted: [...all, UNSET] };
}

/**
 * The steps this session cannot start, from the commands `pi.getCommands()` reports.
 *
 * A step with no starter is still worth listing — the user may install that skill tomorrow — so the row
 * says what is missing instead of disappearing (spec `managed-commands` / 開始コマンドが無いステップ).
 *
 * Only what pi expands counts, which is the same filter the phase uses to open a step (design
 * Decision 9): an extension command of the same name is handled before pi fires `input`, so counting it
 * here would show a starter while no input can ever start that step.
 */
export function missingStartersFor(commands: readonly SlashCommandInfo[]): Set<string> {
	const available = new Set(
		commands.filter((command) => command.source !== COMMAND_SOURCE_EXTENSION).map((command) => command.name),
	);
	const missing = new Set<string>();
	for (const step of STEP_DEFINITIONS) {
		if (!step.starters.some((starter) => available.has(starter.startsWith("/") ? starter.slice(1) : starter))) {
			missing.add(step.name);
		}
	}
	return missing;
}

/**
 * The setting a row id names, or undefined when the id names no setting.
 *
 * `lock` is the one row that changes the session rather than a setting, and the `step:` form is what
 * keeps a step and a role with the same name from naming the same row.
 */
export function rowSetting(rowId: string): SettingItem | undefined {
	if (rowId.startsWith(STEP_ROW)) {
		const [name, item] = rowId.slice(STEP_ROW.length).split(".");
		if (!STEP_DEFINITIONS.some((step) => step.name === name)) return undefined;
		return item === "role" || item === "thinking" ? { target: "step", name, item } : undefined;
	}
	const [name, word] = rowId.split(".");
	if (name !== MODEL_ROLE_NORMAL && name !== MODEL_ROLE_STRONG) return undefined;
	return word === "model" || word === "thinking" ? { target: "role", name, item: word } : undefined;
}

/** The value word a row hands back, with `unset` turned into "delete the key". */
export function rowValue(value: string): string | undefined {
	return value === UNSET ? undefined : value;
}

/** What the caller wants the screen to do besides write. */
export interface RolePanelHooks {
	/**
	 * Draw the badge for a lock the list applied.
	 *
	 * A command draws the badge whether or not the settings file took the lock, and a list edit is the same
	 * change, so it draws it the same way (spec `managed-commands` /
	 * 一覧のロックの行は保存に失敗してもセッションのロックを示す).
	 */
	lockDrawn?: (role: string) => void;
	/**
	 * The lock the session holds, read without the settings.
	 *
	 * The badge follows a lock the list applied, and it has to do that even when the rows cannot be read
	 * back: the same settings read builds the rows, and a read that raises must not take the badge down
	 * with it (d-verify5 W-1).
	 */
	sessionLock?: () => string;
}

/**
 * The value a row carries after a write that landed while its redraw failed.
 *
 * The rows are rebuilt by reading the host, and the read is what raised. The half this edit wrote is
 * known, and the other half of a step row is still what the row held, so the row can carry the change
 * without the read (d-verify5 W-1).
 */
function landedValue(previous: string, rowId: string, value: string): string {
	if (!rowId.startsWith(STEP_ROW)) {
		// A role's model row spells an unset normal as pi's default, which is what it will show once the rows
		// are read again, so the row says that now too.
		return value === UNSET && rowId === `${MODEL_ROLE_NORMAL}.model` ? PI_DEFAULT_LABEL : value;
	}
	const [role, thinking] = previous.split(STEP_VALUE_SEPARATOR);
	return rowId.endsWith(".role")
		? `${value}${STEP_VALUE_SEPARATOR}${thinking ?? UNSET}`
		: `${role ?? UNSET}${STEP_VALUE_SEPARATOR}${value}`;
}

/**
 * The depths of a settings path that name a panel row: `models.<model>`, `models.thinking.<role>`,
 * `models.steps.<step>.<key>`.
 */
const MODEL_ROW_PATH_DEPTH = 2;
const THINKING_ROW_PATH_DEPTH = 3;
const STEP_ROW_PATH_DEPTH = 4;

/**
 * The row a landed settings write shows on, with the word it shows there (d-verify1 C-5).
 *
 * A write to the default role key names no row: the lock row shows the session lock, which the phase
 * holds and the session record carries, not the file's key. A step write names the step row's half, so
 * the row shows the pair with that half replaced.
 */
function savedRowTarget(change: PendingWrite): { rowId: string; value: string } | undefined {
	const [root, second, third, fourth] = change.path;
	if (root !== SETTINGS_KEY_MODELS) return undefined;
	const word = change.value === undefined ? UNSET : String(change.value);
	if (change.path.length === MODEL_ROW_PATH_DEPTH && (second === SETTINGS_KEY_STRONG_MODEL || second === SETTINGS_KEY_NORMAL_MODEL)) {
		return { rowId: `${second}.model`, value: word };
	}
	if (change.path.length === THINKING_ROW_PATH_DEPTH && second === SETTINGS_KEY_THINKING && (third === MODEL_ROLE_NORMAL || third === MODEL_ROLE_STRONG)) {
		return { rowId: `${third}.thinking`, value: word };
	}
	if (
		change.path.length === STEP_ROW_PATH_DEPTH &&
		second === SETTINGS_KEY_STEPS &&
		third !== undefined &&
		(fourth === SETTINGS_KEY_ROLE || fourth === SETTINGS_KEY_THINKING)
	) {
		return { rowId: `${STEP_ROW}${third}.${fourth}`, value: word };
	}
	return undefined;
}

/**
 * The list's content and edits, without a terminal.
 *
 * The snapshot is re-read on every call, so an edit shows up on the next redraw and the screen cannot
 * display a value the settings file does not hold.
 */
export class RolePanel {
	/** Writes that reached the settings file, in the order the user made them. */
	private readonly changes: PendingWrite[] = [];
	/**
	 * The reason the last edit refused, carried by the row that refused it.
	 *
	 * A list edit goes wrong inside the list, so its reason belongs there rather than in notices stacking
	 * up behind a screen the user is still looking at (spec `managed-commands` / 一覧での編集はコマンドと同じ書き込みを行う).
	 */
	private refused: { rowId: string; reason: string } | undefined;
	/** Re-read on every call, so the screen cannot show a value the file does not hold. */
	private readonly read: PanelRead;
	/** The same writes the command performs. */
	private readonly writes: RoleWriteDeps;
	/** What the screen does besides writing: draw the badge, the way the command does. */
	private readonly hooks: RolePanelHooks;
	/**
	 * The scope the list's edits write to: the project by default, the user's settings once the save
	 * row chose them (design Decision 6 of `add-project-role-settings`). Switching it changes no
	 * setting, no lock, and no step — it is where the next edit lands, nothing more.
	 */
	private scope: SettingsWriteScope = "project";

	constructor(read: PanelRead, writes: RoleWriteDeps, hooks: RolePanelHooks = {}) {
		this.read = read;
		this.writes = writes;
		this.hooks = hooks;
	}

	/** Whether anything this list changed is waiting to be read back by a reload. */
	hasWrites(): boolean {
		// Every edit this list makes is an ordinary edit, written the moment it is made. What waits for the
		// close is the one reload that reflects the batch (spec `managed-commands` /
		// /spirits-role は対話端末で設定と稼働の一覧を開く).
		return this.changes.length > 0;
	}

/**
 * Every row, in screen order: the lock, the two roles' model and thinking, then each step's items.
 *
 * No action row and no blank row: every row is a setting, and every setting row opens a candidate list.
 */
	rows(): RolePanelRow[] {
		const refused = this.refused;
		if (!refused) return this.buildRows();
		// The refusal rides on the row that caused it and disappears on the next redraw, so a corrected
		// write clears it without any code remembering to. It goes after the lead and before the row's own
		// text, which is the order one description has to hold.
		return this.buildRows().map((row) =>
			row.id === refused.rowId
				? { ...row, description: afterLead(row.description, row.lead, `${FAILURE_PREFIX}${refused.reason}.`) }
				: row,
		);
	}

	/** The rows as the session reads, before a refused edit is written on one of them. */
	private buildRows(): RolePanelRow[] {
		const current = this.read(this.changes);
		const rows: RolePanelRow[] = [];
		const settings = current.settings;
		const step = current.step;
		// The role the running step actually takes, which is its own setting, then the step list's default,
		// then the lock. `current.lock` alone would say a strong-default step runs on the lock.
		const stepRole = step ? resolveRequestRole(step, settings, step.defaultRole ?? current.lock) : current.lock;
		// One lead for the whole screen: a session either routes or it does not, and every row's resolution is
		// read under the assumption the lead states. The same fact decides which verb a row uses for a model
		// that answers in place of another role, so the resolution is read with it: a row of an off session may
		// not state in the present a model the session will not use.
		const off = current.routingOff === true;
		const targets = roleResolutionLines(settings, current.lookup, {
			...(current.previous ? { previous: current.previous } : {}),
			...(current.ignored ? { ignored: current.ignored } : {}),
			...(current.provenance ? { provenance: current.provenance } : {}),
			runWord: answerVerbs(off, false).run,
		});
		const lead = off ? routingOffLead(current.currentModel) : "";
		// The lead already says the routing is not working, so the notice a command would send keeps only its
		// own content here: one row that named the same fact twice would read as two different failures. The
		// lock row is the one surface that also names the model behind the role it falls back to, read off the
		// resolution above rather than resolved a second time.
		const warning = strongSettingWarning(
			current.lock === MODEL_ROLE_STRONG || stepRole === MODEL_ROLE_STRONG,
			!strongIsUsable(settings, current.lookup),
			{
				...(targetAnswers(targets.normal) ? { instead: targets.normal.target } : {}),
				run: answerVerbs(off, true).run,
			},
		);
		rows.push({
				id: LOCK_ROW,
				label: "role lock",
				description:
					// The lead opens every row, then the warning: the warning is the reason the row's answer is
					// not the answer the user set (spec `managed-commands` /
					// 設定時の警告は書き込んだ値で判定し、一覧では行の説明で伝える).
					lead +
					(warning ? `${warning} ` : "") +
					`${current.routingOff ? "Requests would run" : "Requests run"} on the locked role unless a step says otherwise. ` +
					(step
						? `The ${step.name} step is running and runs ${stepRole}; it ${step.continuing ? "continues after its run" : "ends with its run"}.`
						: "No step is running.") +
					// The way out of a step belongs on the row a user reads when the session is running on a
					// model they did not pick (design Risks).
					" A continuing step ends on a role lock or on /spirits-clear." +
					" " +
					(current.last
						? `Last request: ${current.last.role} on ${current.last.model}${current.last.thinkingLevel ? ` at ${current.last.thinkingLevel}` : ""}.`
						: "No request since the last reload."),
				currentValue: current.lock,
				values: [...MODEL_ROLES],
				lead,
			});
		for (const role of [MODEL_ROLE_NORMAL, MODEL_ROLE_STRONG] as const) {
			rows.push(modelRow(role, current, targets, lead));
			rows.push(levelRow(role, current, lead));
		}
		for (const definition of STEP_DEFINITIONS) rows.push(stepRow(definition, current, targets, lead));
		// The save target closes the list: where the edits above write, chosen per opening and reset to
		// the project when the list opens again (spec `managed-commands` / 一覧は保存先を切り替えられる).
		rows.push(saveRow(this.scope));
		return this.withSavedValues(rows);
	}

	/**
	 * The rows' values as the files hold them: every edit that landed shows on its own row until the
	 * reload that closes the list (spec `managed-commands` / 一覧の行と status は実効状態を示し、保存履歴を持たない).
	 *
	 * The value is the row's alone: the description and the resolution keep reading the settings the
	 * routing reads, which for an unapproved project file do not carry the edit yet. A row that showed
	 * the pre-edit effective value instead would hide what the user just saved until the list closes
	 * (d-verify1 C-5).
	 */
	private withSavedValues(rows: RolePanelRow[]): RolePanelRow[] {
		if (this.changes.length === 0) return rows;
		return rows.map((row) => {
			let value = row.currentValue;
			let landed = false;
			for (const change of this.changes) {
				const target = savedRowTarget(change);
				if (target === undefined) continue;
				// A step write names the row's half, and the row is the pair: the match is on the row
				// the half belongs to, which is the row the submenu's id strips back to.
				if (rowOfSetting(target.rowId) !== row.id) continue;
				value = landedValue(value, target.rowId, target.value);
				landed = true;
			}
			return landed ? { ...row, currentValue: value } : row;
		});
	}

	/**
	 * Apply one submenu choice to a row, then redraw the rows with whatever the write left behind.
	 *
	 * The caller gets the write back, because a step's second stage depends on the first: a role the file
	 * refused has to leave the level list closed (spec `managed-commands` / 一覧のステップの行は 2 段で選ぶ).
	 */
	edit(rowId: string, value: string): RoleWrite {
		const write = this.apply(rowId, value);
		// A step writes through the half of it the submenu chose, and the refusal has to land on the one row
		// that shows both halves.
		this.refused = write.saved ? undefined : { rowId: rowOfSetting(rowId), reason: write.failure ?? write.message };
		// The host's settings will not carry this until the reload that closes the screen, so the list
		// carries it itself: that is what lets a row's description show the new resolution.
		if (write.saved) this.changes.push(...write.wrote);
		return write;
	}

	/**
	 * Lock the session, then draw the badge the command draws.
	 *
	 * Applying a lock is two steps — the phase, then the session record — and the second one can throw
	 * where the first already landed. The badge is drawn in a `finally`, and from the phase rather than
	 * from `role`, so a failed record leaves the session and the badge agreeing (d-verify4 C-2), and a
	 * read that raises still does not leave the lock undrawn (d-verify5 W-1).
	 */
	private applyLock(role: string): RoleWrite {
		try {
			return applyRoleLock(this.writes, this.scope, role);
		} finally {
			this.hooks.lockDrawn?.(this.hooks.sessionLock?.() ?? this.read(this.changes).lock);
		}
	}

	/** The write one row choice stands for, before its outcome is remembered for the next redraw. */
	private apply(rowId: string, value: string): RoleWrite {
		if (rowId === LOCK_ROW) {
			return this.applyLock(value);
		}
		if (rowId === SAVE_ROW) {
			// Choosing the save target is not a settings write: no file is touched, no lock moves, no
			// step ends. The row's own value is the scope, and the next edit lands there (design Decision 6).
			if (!SAVE_TARGETS.includes(value)) {
				return { message: `nothing to set: ${value} is not a save target`, saved: false, failure: "no choice offered", wrote: [] };
			}
			this.scope = value === "user" ? "user" : "project";
			return { message: `settings edits now write to the ${this.scope} settings`, saved: true, wrote: [] };
		}
		const setting = rowSetting(rowId);
		if (!setting) {
			// A row id this panel did not build means the caller and the row list disagree, which is a bug
			// rather than a user error. Saying so beats writing to a path nobody named.
			return { message: `${rowId} is not a setting row`, saved: false, failure: "unknown row", wrote: [] };
		}
		// A model row accepts every model that can answer plus `unset`, whichever set of them it is displaying:
		// the candidates may be narrowed to the session's scope, and a value outside the accepted set — the
		// switch's own value included, an empty catalog included — writes nothing (spec `managed-commands` /
		// 一覧のロールのモデルの行が受け付ける値, 利用できるモデルが無ければ書き込まない).
		if (setting.item === "model") {
			const current = this.read(this.changes);
			if (!current.modelChoices.accepted.includes(value)) {
				return {
					message: `nothing to set: ${value} is not a model this row accepts`,
					saved: false,
					failure: "no choice offered",
					wrote: [],
				};
			}
			// Unsetting goes to the file and not to the settings this screen reads, for two reasons the
			// effective settings cannot answer (d-verify2 C-1): `pi.getSettings()` merges the trusted project
			// file this surface never writes to, so a value held only there would buy a global delete that
			// changes nothing; and `readRoutingSettings` drops a value pi will not interpret, so the row's own
			// `models.normal: 42` would read as unset and leave the key — and its diagnosis — in place while the
			// command line deleted both. Whatever sits under the key, a key the file holds is a delete, and a key
			// it does not hold asks the file for nothing at all: the delete would rewrite the same bytes and move
			// the modification time, and joining `changes` would buy a reload that replaces the runtime carrying
			// the last request (design Decision 8).
			//
			// The command line keeps its own words and its own unconditional write, which is why this is settled
			// here rather than in `applyRoleSetting`.
			if (value === UNSET) return unsetRoleSettingIfPresent(this.writes, this.scope, setting);
		}
		return applyRoleSetting(this.writes, this.scope, setting, rowValue(value));
	}
}

/**
 * Write a failure into a description the screen has already drawn, behind its lead rather than in front.
 *
 * The lead states the fact every row opens with, and a reason put in front of it reads as a statement about
 * the whole screen rather than about this one row's write.
 */
function afterLead(description: string, lead: string, failure: string): string {
	return description.startsWith(lead) && lead !== ""
		? `${lead}${failure} ${description.slice(lead.length)}`
		: `${failure} ${description}`;
}

/**
 * The row a setting write belongs to.
 *
 * A step is one row shown as a pair, so the two halves a submenu writes refuse the same row.
 */
function rowOfSetting(rowId: string): string {
	if (!rowId.startsWith(STEP_ROW)) return rowId;
	const rest = rowId.slice(STEP_ROW.length);
	const dot = rest.lastIndexOf(".");
	return dot === -1 ? rowId : `${STEP_ROW}${rest.slice(0, dot)}`;
}

/**
 * The answer verbs of a sentence with the given subject, conditional while the routing is off.
 *
 * On a physical model nothing answers, and a row that kept the present tense would name a model the
 * session will not use; the lead in front of the row states the assumption these verbs stand in.
 */
function answerVerbs(off: boolean, plural: boolean): { answer: string; ask: string; run: string } {
	if (off) return { answer: "would answer with", ask: "would ask for", run: "would run" };
	return plural
		? { answer: "answer with", ask: "ask for", run: "run" }
		: { answer: "answers with", ask: "asks for", run: "runs" };
}

/**
 * The row for one role's model: the saved reference as the value, the model that would answer as the
 * description.
 *
 * Those differ exactly when the saved reference cannot be used, and the description is where the user
 * finds that out (spec `managed-commands` / 一覧の説明は実際の解決結果を示す).
 *
 * Both roles' resolutions go in, because a role with nothing set does not answer, and the row has to say
 * what does: an unset strong runs on normal's model, and naming only "normal" leaves the user to work out
 * which model that is (d-verify4 W-2).
 */
function modelRow(
	role: string,
	current: RolePanelSnapshot,
	targets: { normal: RoleResolutionLine; strong: RoleResolutionLine },
	lead: string,
): RolePanelRow {
	const off = current.routingOff === true;
	// The subject of these sentences is one request, spelled out so the off case reads as a case rather
	// than as a typo.
	const verbs = answerVerbs(off, false);
	const target = targets[role === MODEL_ROLE_STRONG ? MODEL_ROLE_STRONG : MODEL_ROLE_NORMAL];
	const spec = role === MODEL_ROLE_STRONG ? current.settings.strong : current.settings.normal;
	// The four states a target can be in say four different things, and the resolution — not the settings
	// file — is what tells them apart. A value the reader dropped is not unset, a target the catalog cannot
	// use is not an answer, and a normal request with nothing saved can still be answering on pi's default
	// or on the last successful response.
	const description =
		target.target === "unreadable"
			? `${role} holds a value routing cannot read: ${target.source}`
			: target.target === "unset"
				? `${role} has no model of its own, so a ${role} request ${verbs.run} normal${
						targetAnswers(targets.normal) ? ` on ${targets.normal.target} (${targets.normal.source})` : ""
					}. Set one here, or with /spirits-role ${role} model <provider/id>.`
				: target.target === "unusable"
					? `${role} cannot use what is set: ${target.source}`
					: target.target === "unresolved"
						? `Nothing answers ${role} requests: ${target.source}`
						: `${role} ${verbs.answer} ${target.target} (${target.source}).`;
	// The same warning a command sends for strong, on the row that sets strong's target: a user who sets a
	// step to strong from the list needs it there too, where no notice is allowed (design Decision 4). The
	// routing-off half is left to the lead, which is already in front of the row, and the verb follows it: a
	// row of an off session may not state in the present the requests that fall back to normal (spec
	// `managed-commands` / 一覧の説明は実際の解決結果を示す: 振り分けが無効なときは仮定法で述べる). The substitute
	// model is not named on it — the row's own description already names what answers.
	const strongWarning =
		role === MODEL_ROLE_STRONG
			? strongSettingWarning(true, !strongIsUsable(current.settings, current.lookup), {
					run: answerVerbs(off, true).run,
				})
			: undefined;
	return {
		id: `${role}.model`,
		label: `${role} model`,
		description: `${lead}${strongWarning ? `${strongWarning} ` : ""}${description}${approvalSentence(current)}`,
		currentValue: spec ? modelKey(spec) : role === MODEL_ROLE_NORMAL ? PI_DEFAULT_LABEL : UNSET,
		// The candidates are the models the session's scope leaves, and `unset` is always one of them — so a
		// row opened on a scope that leaves no model still holds the way back to unset, and no model row ever
		// opens empty. The switch joins only the narrowed case, and sits before `unset`, which stays last.
		values: [...current.modelChoices.display, ...(current.modelChoices.narrowed ? [ALL_MODELS] : []), UNSET],
		// The write takes every model that can answer, including the ones the scope hides until the list is
		// switched: a candidate the user reaches is a candidate the setting can hold.
		accepted: current.modelChoices.accepted,
		models: true,
		lead,
	};
}

/** The row for one role's thinking level. */
function levelRow(role: string, current: RolePanelSnapshot, lead: string): RolePanelRow {
	// Both sentences here speak of requests in general, which is the plural form.
	const verbs = answerVerbs(current.routingOff === true, true);
	// The level on the row is the one a request on this role carries. When strong has nothing to run on,
	// a strong request runs normal, so the row has to name normal's level rather than strong's setting
	// (spec `managed-commands` / 一覧の説明の thinking レベルは要求に載るレベルを示す).
	const plan = resolveRequestPlan({
		settings: current.settings,
		phaseRole: role,
		lookup: current.lookup,
		...(current.sessionThinkingLevel ? { sessionThinkingLevel: current.sessionThinkingLevel } : {}),
		...(current.previous ? { previous: { model: current.previous } } : {}),
	});
	// Nothing of ours is set for this role and the snapshot carried no session selection, so the row points
	// at pi's own selection rather than naming one — and rather than calling it `off`, which is one of the
	// seven levels it might not be (d-verify4 G-1).
	const level = plan.thinkingLevel ?? SESSION_LEVEL_WORDS;
	// The file the level came from is the file of the key the level actually rides on: a strong request
	// with no target to run on runs normal, so its level is normal's setting and its provenance, and
	// naming strong's key would name a setting no request carries (d-verify1 C-6). The session's own
	// selection needs no file named, and a row that named one for it would name a file that holds nothing.
	const levelKey = plan.answerRole === MODEL_ROLE_STRONG ? MODEL_ROLE_STRONG : MODEL_ROLE_NORMAL;
	const levelSource =
		current.settings.thinking?.[levelKey] !== undefined && current.provenance?.thinking?.[levelKey]
			? ` (${current.provenance.thinking[levelKey]} ${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_THINKING}.${levelKey})`
			: "";
	const description =
		role === MODEL_ROLE_STRONG && plan.strongUnavailable
			? `strong requests ${verbs.run} normal and carry ${level}${levelSource}. Set a usable strong model with /spirits-role ${role} model <provider/id>. pi rounds a level the model cannot take.`
			: `${role} requests ${verbs.ask} ${level}${levelSource}. pi rounds a level the model cannot take.`;
	return {
		id: `${role}.thinking`,
		label: `${role} thinking`,
		description: `${lead}${description}${approvalSentence(current)}`,
		currentValue: (role === MODEL_ROLE_STRONG ? current.settings.thinking?.strong : current.settings.thinking?.normal) ?? UNSET,
		values: [...THINKING_CHOICES],
		lead,
	};
}

/**
 * Apply one submenu choice to a row, then redraw the rows with whatever the write left behind.
 *
 * The write comes back because a step's second stage depends on the first: a role the file refused has to
 * send the user back to the row that says why, not on to the level list.
 */
type Writer = (rowId: string, value: string) => RoleWrite;

/**
 * The row a step's pair of settings gets.
 *
 * One row, one submenu, and a description that reads as the route does: the role the step takes, the
 * model that answers on it, the level its requests ask for, and whether the step outlives its run. The
 * settings pair alone would describe neither the step that follows the lock nor the one set to a strong
 * that has nothing to run on (spec `managed-commands` / 一覧の説明は実際の解決結果を示す, design Decision 11).
 */
function stepRow(
	definition: StepDefinition,
	current: RolePanelSnapshot,
	targets: { normal: RoleResolutionLine; strong: RoleResolutionLine },
	lead: string,
): RolePanelRow {
	// A step row says "it", which is singular.
	const verbs = answerVerbs(current.routingOff === true, false);
	const entry = current.settings.steps?.[definition.name];
	// The step read the way the route reads it, so a step that is not running is described by the same
	// resolution a request in it would take.
	const view: ActiveStep = {
		name: definition.name,
		...(definition.defaultRole ? { defaultRole: definition.defaultRole } : {}),
		continuing: definition.continuing,
		starters: definition.starters,
	};
	// The row reads the same resolution the route would, so the model and the level it names are the ones a
	// request in this step would send. A strong that falls back to normal shows normal's model and level.
	const plan = resolveRequestPlan({
		step: view,
		settings: current.settings,
		phaseRole: definition.defaultRole ?? current.lock,
		lookup: current.lookup,
		...(current.sessionThinkingLevel ? { sessionThinkingLevel: current.sessionThinkingLevel } : {}),
		...(current.previous ? { previous: { model: current.previous } } : {}),
	});
	const level = plan.thinkingLevel ?? SESSION_LEVEL_WORDS;
	// The file each set half came from, named when the overlay says which one it was: the step's own
	// sentences gain the leaf's provenance, and a half that follows the lock or the session names no file.
	const stepProvenance = current.provenance?.steps?.[definition.name];
	const roleSource =
		entry?.role !== undefined && stepProvenance?.role
			? ` (${stepProvenance.role} ${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_STEPS}.${definition.name}.${SETTINGS_KEY_ROLE})`
			: "";
	const thinkingSource =
		entry?.thinking !== undefined && stepProvenance?.thinking
			? ` (${stepProvenance.thinking} ${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_STEPS}.${definition.name}.${SETTINGS_KEY_THINKING})`
			: "";
	// A step set to strong does not answer on strong when strong has nothing to run on, and the row is
	// where that shows: the warning a command sends has no place to go while the user is reading a list.
	const answers = plan.role === MODEL_ROLE_STRONG && targetAnswers(targets.strong) ? targets.strong : targets.normal;
	const sentences: string[] = [
		entry?.role
			? `Runs ${plan.role}, which you set${roleSource}.`
			: definition.defaultRole
				? `Runs ${definition.defaultRole}, its step-list default. Unset follows the lock (${current.lock}).`
				: entry
					? `No role is set, so ${definition.name} follows the lock (${current.lock}).`
					: `Nothing is set, so ${definition.name} follows the lock (${current.lock}).`,
		plan.model ? `It ${verbs.answer} ${modelKey(plan.model)}.` : `Nothing answers it: ${answers.source}.`,
		`It ${verbs.ask} ${level}${thinkingSource}.`,
		definition.continuing
			? "It continues after its run, until a role lock, /spirits-clear, or another step."
			: "It ends with its run.",
	];
	// The warning opens the row rather than trailing the answer, which is what it qualifies, and the
	// routing-off half is the lead's job. Its verb is the plural one the rows of an off session use, so the
	// step row states the fallback as the assumption it is, and names no substitute model here either.
	const strongWarning =
		plan.role === MODEL_ROLE_STRONG && plan.strongUnavailable
			? strongSettingWarning(true, true, { run: answerVerbs(current.routingOff === true, true).run })
			: undefined;
	if (current.missingStarters.has(definition.name)) sentences.push("This session has none of its starter commands.");
	return {
		id: `${STEP_ROW}${definition.name}`,
		step: definition.name,
		label: definition.name,
		description: `${lead}${strongWarning ? `${strongWarning} ` : ""}${sentences.join(" ")}${approvalSentence(current)}`,
		lead,
		// The pair as one value, the halves spelled the way the command spells them.
		currentValue: `${entry?.role ?? UNSET}${STEP_VALUE_SEPARATOR}${entry?.thinking ?? UNSET}`,
		// The submenu offers the role first and the level second, so the row's own list is the first stage.
		values: [...ROLE_CHOICES],
	};
}

/**
 * The row that chooses where the list's edits write.
 *
 * Last in the list, the project the default, and the two candidates the only choices: confirming one
 * writes no setting, moves no lock, and ends no step (design Decision 6 of `add-project-role-settings`).
 * The scope lives on the panel, so reopening the list starts on the project again.
 */
function saveRow(scope: SettingsWriteScope): RolePanelRow {
	return {
		id: SAVE_ROW,
		label: "save to",
		description:
			scope === "user"
				? "Settings edits write to the user's global settings."
				: "Settings edits write to the project's .spirits/settings.json in this session's working directory.",
		currentValue: scope,
		values: [...SAVE_TARGETS],
		lead: "",
	};
}

/**
 * The approval state of the project settings as the closing sentence of a settings row, or nothing
 * when there is no project file to speak of: a row that named an approval for a project with no
 * settings file would name a file that holds nothing.
 */
function approvalSentence(current: RolePanelSnapshot): string {
	const project = current.project;
	if (!project || !project.present) return "";
	switch (project.approval.state) {
		case "approved":
			return " The project settings are approved.";
		case "expired":
			return " The project settings changed since they were approved, so routing does not read them.";
		default:
			return " The project settings are not approved, so routing does not read them.";
	}
}

/**
 * Open the list, and reload once when it closes.
 *
 * One reload for a batch of edits rather than one per keystroke, and no reload at all for a browse that
 * changed nothing: a reload restarts the extension runtime, and a user who only looked should not pay
 * for it.
 *
 * Closing the list is one of the two approval opportunities, but the approval is the caller's: the
 * {@link RolePanelClose.onClose} callback records it, reports a refused record, and redraws what it
 * changed (design Decision 4 of `add-project-role-settings`, d-verify1 C-4). A way of opening the list
 * without the callback does not approve.
 */
export async function openRolePanel(
	ctx: ExtensionCommandContext,
	panel: RolePanel,
	close?: RolePanelClose,
): Promise<boolean> {
	await ctx.ui.custom<void>((_tui, theme, _keybindings, done) => {
		const items: TuiSettingItem[] = [];

		/**
		 * Show a refusal on the row that caused it, inside the list.
		 *
		 * The host's TUI calls `handleInput` on the focused component without a try (measured in
		 * `@earendil-works/pi-tui@1.5.0`, in `1.6.0`, in `1.8.0`, in `1.10.0`, and again in the pinned `1.12.0`, where `dist/tui.js` calls it
		 * directly and no `try` wraps that call), so an exception that escapes
		 * an edit is not caught around the component, so the terminal is left mid-frame. A failed edit belongs
		 * on the row the user is looking at, not in the terminal's crash output (design Decision 11).
		 */
		const showFailure = (rowId: string, error: unknown): void => {
			const reason = error instanceof Error ? error.message : String(error);
			const item = items.find((candidate) => candidate.id === rowOfSetting(rowId));
			if (item) item.description = afterLead(item.description ?? "", leads.get(item.id) ?? "", `${FAILURE_PREFIX}${reason}.`);
		};

		/**
		 * Re-read every row into the rows the screen already holds.
		 *
		 * `SettingsList` keeps the objects it was handed and redraws those, so a saved edit has to move
		 * the value and the description together: the description is the resolution, and a stale one
		 * would name a model the session no longer uses.
		 */
		const refresh = (): void => {
			panel.rows().forEach((row, index) => {
				const item = items[index];
				if (!item) return;
				item.currentValue = row.currentValue;
				item.description = row.description;
				leads.set(row.id, row.lead);
			});
		};

		/**
		 * Say on the row that its change landed while the redraw could not read the session.
		 *
		 * The value the edit moved is carried by hand, because the read that would have moved it is the thing
		 * that failed, and a row left on the pre-edit value with `not saved` on it takes back a change the
		 * session made (d-verify5 W-1).
		 */
		const redrawFailed = (rowId: string, value: string, error: unknown, moved: boolean): void => {
			const reason = error instanceof Error ? error.message : String(error);
			const item = items.find((candidate) => candidate.id === rowOfSetting(rowId));
			if (!item) return;
			// Only a change that took something has to be carried by hand. An `unset` that found no key wrote
			// nothing, and moving its row to `unset` would take back a value the settings still hold — the row
			// would read as unset while a request kept answering on the project file's model.
			if (moved) item.currentValue = landedValue(item.currentValue, rowId, value);
			item.description = afterLead(item.description ?? "", leads.get(item.id) ?? "", `${REDRAW_FAILURE_PREFIX}${reason}.`);
		};

		const write: Writer = (rowId, value) => {
			let write: RoleWrite;
			try {
				write = panel.edit(rowId, value);
			} catch (error) {
				// The write itself raised, or something after it raised while the rows still rebuilt.
				//
				// The rows are rebuilt first, because part of the change may well have landed — a lock is in the
				// phase before its record is appended — and a row left on the pre-edit value would contradict
				// the session (d-verify4 C-2). The reason then rides on the fresh description.
				try {
					refresh();
				} catch {
					// The redraw itself failed, so the rows keep what they held. The reason still goes on them.
				}
				showFailure(rowId, error);
				return {
					message: `set ${rowId} ${value}; the row was not saved`,
					saved: false,
					failure: error instanceof Error ? error.message : String(error),
					wrote: [],
				};
			}
			// The change is in the session. Re-reading the rows touches the host, and a read that raises here
			// says so on the row instead of undoing a save that happened (d-verify5 W-1). Whether anything moved
			// comes from the write's own `wrote`: a lock is in the session with no file write behind it, and an
			// `unset` of a key the file never held is a change to nothing.
			try {
				refresh();
			} catch (error) {
				redrawFailed(rowId, value, error, write.wrote.length > 0);
			}
			return write;
		};

		/** The lead of every row, kept so a failure written onto a drawn row keeps it in front. */
		const leads = new Map<string, string>();

		for (const row of panel.rows()) {
			leads.set(row.id, row.lead);
			items.push({
				id: row.id,
				label: row.label,
				// The whole pair of a step row, so a redraw after one stage's write moves the value and the
				// description together; `SettingsList` reads these fields, not the row it was handed.
				description: row.description,
				currentValue: row.currentValue,
				// Every row is a setting and every setting row offers its candidates through a submenu, so the
				// host's own `SettingsList` needs nothing beside it: no row is read for `values`, and no row is
				// handed to `onChange`.
				submenu: (current: string, close: (selected?: string, options?: { navigateTo?: string }) => void) =>
					rowSubmenu(row, current, theme, write, close),
			});
		}
		// The `done` pi-tui hands a submenu closes that submenu and returns to the list. The `done` here ends
		// the screen, so nothing a submenu does may call it — an Esc that dismisses the whole settings screen
		// instead of one choice list is the bug that proves it.
		return new SettingsList(items, MAIN_VISIBLE_ROWS, settingsListTheme(theme), () => {}, () => done());
	});
	// The one close callback: the caller's approval recording, its refusal notice, and the badge redraw
	// the approval earned (d-verify1 C-4, W-2). It runs before the reload decision, because the approval
	// is of the content at this moment and the redraw must not wait for a runtime that may not restart.
	close?.onClose?.();
	// The panel knows what reached the file, so a screen the user only looked through costs no restart.
	// Reading it here rather than threading a flag through the callbacks is what keeps the submenu code
	// about editing and nothing else.
	if (!panel.hasWrites()) return false;
	try {
		await ctx.reload();
	} catch (error) {
		// The edits landed in the file, and a host that refused the reload while it was answering did not
		// undo them. The two facts are reported apart so the user does not read the refusal as a lost write
		// (spec `managed-commands` / `/spirits-role` は選んだ値を既定として保存する).
		const reason = error instanceof Error ? error.message : String(error);
		ctx.ui.notify(`saved, but the reload did not finish: ${reason}`, "warning");
		return true;
	}
	return true;
}

/**
 * The submenu one row opens.
 *
 * `close` is the callback pi-tui hands the submenu: it ends the submenu and returns to the list. Every
 * submenu has to be able to call it — the main list hands all of its input to the open submenu, so a
 * submenu with no way back is a screen the user is stuck in.
 */
export function rowSubmenu(
	row: RolePanelRow,
	current: string,
	theme: Theme,
	write: Writer,
	close: (selected?: string, options?: { navigateTo?: string }) => void,
): Component {
	if (row.values.length === 0) return notice(`${row.label} has no choices to offer right now.`, settingsListTheme(theme), close);
	if (row.models) return modelStages(row, current, theme, write, close);
	if (row.step === undefined) {
		return choiceList(
			row.values,
			current,
			theme,
			(value) => {
				write(row.id, value);
				close();
			},
			close,
		);
	}
	return stepStages(row.step, stepRowValue(current), theme, write, close);
}

/**
 * The two candidate sets of a model row, inside one submenu.
 *
 * The row opens on the models the session's scope leaves and, when that set is narrower than everything that
 * can answer, one more candidate that switches the list to all of them. The switch writes nothing and lives
 * only while this submenu is open: Esc goes back to the list, and opening the row again reads the scope again
 * (spec `managed-commands` / ロールのモデルの候補はセッションのモデルスコープに従う). Nothing about the row's
 * value, description, or write changes on the way through, and the switch's own value never reaches `write`.
 */
function modelStages(
	row: RolePanelRow,
	current: string,
	theme: Theme,
	write: Writer,
	close: (selected?: string) => void,
): Component {
	// The stage the screen is showing, held here rather than on the row or the snapshot: a view the list kept
	// would be a second rule about what a row displays, and the rows are rebuilt from the settings after every
	// write (design Decision 5).
	let stage = candidates(row.values);

	/**
	 * One list of candidates, with the switch intercepted before the write.
	 *
	 * `accepted` is exactly every model that can answer plus `unset`, so the switched stage needs no third list
	 * and holds no way back: going back is what Esc and opening the row again are for.
	 */
	function candidates(values: readonly string[]): Component {
		const onPick = (value: string): void => {
			if (value === ALL_MODELS) {
				stage = candidates(row.accepted ?? []);
				return;
			}
			write(row.id, value);
			close();
		};
		return choiceList(values, current, theme, onPick, close);
	}

	return {
		render: (width) => stage.render(width),
		invalidate: () => stage.invalidate(),
		handleInput: (data) => stage.handleInput?.(data),
		// A step's stages do not take the mouse and these must: `SettingsList` hands the open submenu a mouse
		// event and `SelectList` answers wheel and click itself, so a wrapper that drops it would take the
		// click away from candidates the user can click today.
		handleMouse: (event) => stage.handleMouse?.(event),
	};
}

/**
 * The two stages of a step row, inside one submenu.
 *
 * The step is one row, so its second list opens in the same submenu rather than on a row of its own — the
 * screen the user came back to is the step's row, with the value and the description the first write
 * produced. Both stages close through the same callback, so Esc means the same thing on either: back to
 * the list, with whatever the earlier stage already wrote left in place (spec `managed-commands` /
 * 一覧のステップの行は 2 段で選ぶ).
 */
function stepStages(
	name: string,
	current: { role: string; thinking: string },
	theme: Theme,
	write: Writer,
	close: (selected?: string) => void,
): Component {
	// The stage the screen is showing. `SettingsList` hands every key to this component while the submenu
	// is open, so swapping the stage cannot leak a keystroke to the list behind it.
	let stage = roleStage();

	function roleStage(): Component {
		return choiceList(
			[...ROLE_CHOICES],
			current.role,
			theme,
			(value) => {
				const result = write(`${STEP_ROW}${name}.role`, value);
				// A role the settings file refused goes back to the list, where the row now says why. Opening
				// the level list on top of it would hide the reason behind another choice.
				if (!result.saved) {
					close();
					return;
				}
				stage = thinkingStage();
			},
			close,
		);
	}

	function thinkingStage(): Component {
		return choiceList(
			[...THINKING_CHOICES],
			current.thinking,
			theme,
			(value) => {
				write(`${STEP_ROW}${name}.thinking`, value);
				close();
			},
			close,
		);
	}

	return {
		render: (width) => stage.render(width),
		invalidate: () => stage.invalidate(),
		handleInput: (data) => stage.handleInput?.(data),
	};
}

/** A `SelectList` of `values`, preselecting `current`, calling `onPick` on Enter and `onCancel` on Esc. */
function choiceList(
	values: readonly string[],
	current: string,
	theme: Theme,
	onPick: (value: string) => void,
	onCancel: () => void,
): SelectList {
	const items: SelectItem[] = values.map((value) => ({
		value,
		label: value,
		description: value === UNSET ? "back to unset" : undefined,
	}));
	const list = new SelectList(items, SUBMENU_VISIBLE_ROWS, selectListTheme(theme));
	const index = values.indexOf(current);
	if (index >= 0) list.setSelectedIndex(index);
	list.onSelect = (selected) => onPick(selected.value);
	// An empty cancel is what turns a choice screen into a trap, because the main list forwards every key
	// here while it is open (spec `managed-commands` / 一覧の候補は Esc で閉じられる).
	list.onCancel = onCancel;
	return list;
}

/**
 * The one-line submenu for a row with nothing to offer. Esc closes it like any other choice list.
 *
 * No row of the list reaches this any more: a model row always offers `unset`, so no model row opens without
 * a candidate (design Decision 7). The row shape still allows an empty list, so the defense stays for a row
 * built that way, and the spec asks for nothing from it.
 */
function notice(text: string, theme: SettingsListTheme, close: () => void): Component {
	return {
		render: () => [theme.description(`  ${text}`), theme.description("  Esc goes back")],
		invalidate: () => {},
		handleInput: (data) => {
			// Matched through pi's keybindings rather than a literal byte, so the gesture stays the one the
			// user configured everywhere else.
			if (getKeybindings().matches(data, "tui.select.cancel")) close();
		},
	};
}

/**
 * The main list's colors, built from the theme the host handed the screen.
 *
 * pi builds the same five fields for its own settings screen, and `SettingsList` reads every one of them
 * while it renders, so a partially filled theme throws inside the extension instead of drawing half a
 * list. Taking the colors from the theme the factory received, rather than from pi's theme singleton, is
 * what lets the screen be built outside a terminal — which is how this file is tested.
 */
export function settingsListTheme(theme: Theme): SettingsListTheme {
	return {
		label: (text, selected) => (selected ? theme.fg("accent", text) : text),
		value: (text, selected) => (selected ? theme.fg("accent", text) : theme.fg("muted", text)),
		description: (text) => theme.fg("dim", text),
		cursor: theme.fg("accent", "\u2192 "),
		hint: (text) => theme.fg("dim", text),
	};
}

/** A submenu's colors, under the same rule: all five fields, always, all from the host theme. */
export function selectListTheme(theme: Theme): SelectListTheme {
	return {
		selectedPrefix: (text) => theme.fg("accent", text),
		selectedText: (text) => theme.fg("accent", text),
		description: (text) => theme.fg("muted", text),
		scrollInfo: (text) => theme.fg("muted", text),
		noMatch: (text) => theme.fg("muted", text),
	};
}
