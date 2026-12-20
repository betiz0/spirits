/**
 * Layer 3 configuration: values the operator can change per environment.
 *
 * The memory limits are read once at extension load. Invalid values fall back to the
 * Layer 2 defaults instead of failing startup (design Decision 11).
 *
 * The strong model target and the default role also come from the operator, but from pi's settings
 * file rather than the environment, so they are resolved on every read and never cached
 * (design Decision 1).
 */
import {
	DEFAULT_INTENT_HTML_ADDRESS,
	DEFAULT_INTENT_HTML_PORT,
	DEFAULT_MEMORY_FILE_LINE_LIMIT,
	DEFAULT_MEMORY_INJECTION_CHAR_LIMIT,
	DEFAULT_MEMORY_PREVIEW_LINES,
	DEFAULT_TODO_MAX_LINES,
	DEFAULT_TODO_TOGGLE_KEY,
	ACTION_GUARD_MODES,
	ACTION_GUARD_MODE_ENFORCE,
	ENV_ACTION_GUARD,
	ENV_BUNDLED_SKILLS,
	ENV_INTENT_HTML_ADDRESS,
	ENV_INTENT_HTML_PORT,
	ENV_MEMORY_CHAR_LIMIT,
	ENV_MEMORY_LINE_LIMIT,
	ENV_MEMORY_PREVIEW_LINES,
	ENV_OPENSPEC_DISABLED,
	ENV_TODO_MAX_LINES,
	ENV_TODO_TOGGLE_KEY,
	MODEL_ROLES,
	MODEL_ROLE_NORMAL,
	MODEL_ROLE_STRONG,
	MODEL_SPEC_SEPARATOR,
	MS_PER_MINUTE,
	type ActionGuardMode,
	SETTINGS_KEY_DEFAULT_MODEL,
	SETTINGS_KEY_DEFAULT_PROVIDER,
	SETTINGS_KEY_MODELS,
	SETTINGS_KEY_NORMAL_MODEL,
	SETTINGS_KEY_OUTPUT,
	SETTINGS_KEY_OUTPUT_LANGUAGE,
	SETTINGS_KEY_RLM,
	SETTINGS_KEY_RLM_TIMEOUT_MINUTES,
	SETTINGS_KEY_ROLE,
	SETTINGS_KEY_STEPS,
	SETTINGS_KEY_STRONG_MODEL,
	SETTINGS_KEY_THINKING,
	SETTINGS_KEY_TODO,
	SETTINGS_KEY_TODO_START_COLLAPSED,
	SETTINGS_KEY_TODO_TOGGLE_KEY,
	type SettingsScope,
	STEP_DEFINITIONS,
	THINKING_LEVELS,
	type ThinkingLevelName,
} from "./constants.ts";
import { MAX_TIMEOUT } from "./repl/cell.ts";

/** Resolved memory limits. Unit: lines, JS string length, lines. */
export interface MemoryLimits {
	/** Excerpt lines per file. */
	previewLines: number;
	/** Character cap for the whole `spirits_memory` section. */
	injectionCharLimit: number;
	/** Line count above which a file is listed as a cleanup candidate. */
	fileLineLimit: number;
}

/** Resolved settings for the session TODO panel. */
export interface TodoConfig {
	/** TODO item lines shown before the counts line. Unit: lines. */
	maxLines: number;
	/** Key that collapses and expands the panel, in pi's `ctrl+shift+l` spelling. */
	toggleKey: string;
	/** True only when the settings file sets `todo.startCollapsed` to the boolean `true`. */
	startCollapsed: boolean;
}

/** Resolved settings for the bundled skills. */
export interface BundledSkillsConfig {
	/** False only when `SPIRITS_BUNDLED_SKILLS=0`; unset or any other value keeps them enabled. */
	enabled: boolean;
}

/**
 * Resolved settings for the OpenSpec layer (detection, prompt supply, init confirmation).
 *
 * The entry reads this once and gates the whole layer with it, so a handler added to that layer later
 * cannot be registered past the switch (design Decision 10 of the bootstrap change).
 */
export interface OpenspecConfig {
	/** False only when `SPIRITS_OPENSPEC=0`; unset or any other value keeps the layer enabled. */
	enabled: boolean;
}

/** Resolved configuration for the continual harness. */
export interface SpiritsConfig {
	memory: MemoryLimits;
	todo: TodoConfig;
	bundledSkills: BundledSkillsConfig;
	openspec: OpenspecConfig;
}

/** Positive decimal integers only: rejects empty, signs, decimals, and leading zeros. */
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/;

/** The only value of a feature switch that disables the feature. */
const DISABLED_FLAG_VALUE = "0";

/** Environment shape accepted by `loadConfig`. */
export type EnvLike = Readonly<Record<string, string | undefined>>;

function readLimit(env: EnvLike, name: string, fallback: number): number {
	const raw = env[name];
	if (raw === undefined || !POSITIVE_INTEGER_PATTERN.test(raw)) {
		return fallback;
	}
	const value = Number(raw);
	if (!Number.isSafeInteger(value)) {
		return fallback;
	}
	return value;
}

/** Read a feature switch where only `0` disables the feature (unset and other values enable it). */
function readEnabled(env: EnvLike, name: string): boolean {
	return env[name] !== DISABLED_FLAG_VALUE;
}

/** The largest value a TCP port may hold. */
const MAX_PORT = 65535;

/**
 * Resolve the bash guard mode. Unlike the numeric limits, an unusable value is not a silent fallback
 * to "the loosest reading": only an exact match on one of {@link ACTION_GUARD_MODES} selects that
 * mode, so a typo, a blank, a cased variant, and a padded value all keep blocking.
 */
export function readActionGuardMode(env: EnvLike): ActionGuardMode {
	const raw = env[ENV_ACTION_GUARD];
	return ACTION_GUARD_MODES.find((mode) => mode === raw) ?? ACTION_GUARD_MODE_ENFORCE;
}

/** Where the intent edit page is served, as the environment asks for it. */
export interface IntentHtmlListen {
	/** The address `listen` binds. `0.0.0.0` is every interface of the process's namespace. */
	address: string;
	/** The TCP port `listen` binds, between 1 and 65535. */
	port: number;
}

/**
 * Resolve the listen pair for the intent edit page (design Decision 2).
 *
 * A port that is unset, empty, not an integer, 0, below 1, or above 65535 falls back to
 * {@link DEFAULT_INTENT_HTML_PORT} and says nothing: the read never notifies, the same way every other
 * value in this file falls back. An address that is not empty is passed through as written, so a
 * specific interface is reachable and anything the OS refuses becomes a listen failure rather than a
 * silent change of interface.
 */
export function readIntentHtmlListen(env: EnvLike): IntentHtmlListen {
	const rawPort = env[ENV_INTENT_HTML_PORT];
	const parsedPort = rawPort !== undefined && /^[0-9]+$/u.test(rawPort) ? Number(rawPort) : Number.NaN;
	const port = Number.isSafeInteger(parsedPort) && parsedPort >= 1 && parsedPort <= MAX_PORT
		? parsedPort
		: DEFAULT_INTENT_HTML_PORT;
	const rawAddress = env[ENV_INTENT_HTML_ADDRESS];
	return {
		address: rawAddress === undefined || rawAddress === "" ? DEFAULT_INTENT_HTML_ADDRESS : rawAddress,
		port,
	};
}

/** Model target read from the settings file: `provider/id`, or a bare model id. */
export interface ModelSpec {
	/** Provider part of the setting. Absent when the setting names only a model id. */
	provider?: string;
	/** Model id part of the setting. */
	modelId: string;
}

/** Read one key of a settings object whose shape the caller does not control. */
function settingsValue(settings: unknown, key: string): unknown {
	if (typeof settings !== "object" || settings === null) return undefined;
	return (settings as Record<string, unknown>)[key];
}

/** Read a top-level settings key that must be a non-blank string. */
function readStringSetting(settings: unknown, key: string): string | undefined {
	const raw = settingsValue(settings, key);
	if (typeof raw !== "string") return undefined;
	return raw.trim() ? raw.trim() : undefined;
}

/** Read a nested settings value along a key path, or undefined when any level is not an object. */
function settingsPathValue(settings: unknown, path: readonly string[]): unknown {
	let node: unknown = settings;
	for (const key of path) {
		if (!isSettingsObject(node)) return undefined;
		node = node[key];
	}
	return node;
}

/**
 * Resolve the spirits `models.strong` setting (design Decision 1). pi keeps unknown settings keys,
 * so the value is whatever the file holds: a missing key, a non-string, a blank value, or a spec
 * with an empty provider or model id is unset.
 */
export function readStrongModelSetting(settings: unknown): ModelSpec | undefined {
	return readModelSpecSetting(settings, SETTINGS_KEY_STRONG_MODEL);
}

/**
 * Read one `models.<key>` model reference. A missing key, a non-string, a blank value, or a spec with
 * an empty provider or model id is unset. `models.strong` and `models.normal` differ only in what the
 * caller does with the result, so they share the reading rule (spec `dual-model-routing` /
 * normal ロールの対象設定).
 */
export function readModelSpecSetting(settings: unknown, key: string): ModelSpec | undefined {
	const raw = settingsValue(settingsValue(settings, SETTINGS_KEY_MODELS), key);
	if (typeof raw !== "string") return undefined;
	const value = raw.trim();
	if (!value) return undefined;
	const separator = value.indexOf(MODEL_SPEC_SEPARATOR);
	if (separator === -1) return { modelId: value };
	const provider = value.slice(0, separator).trim();
	const modelId = value.slice(separator + MODEL_SPEC_SEPARATOR.length).trim();
	if (!provider || !modelId) return undefined;
	return { provider, modelId };
}

/**
 * Resolve the spirits `models.role` setting (add-model-role-setting design Decision 4). Same rule as
 * `models.strong`: a missing key, a non-string, or a blank value is unset. Anything that is not a
 * role name, in any casing, is unset too, and the caller falls back to normal without a notice.
 */
export function readDefaultRoleSetting(settings: unknown): string | undefined {
	return readRoleName(settingsValue(settingsValue(settings, SETTINGS_KEY_MODELS), SETTINGS_KEY_ROLE));
}

/** One step's settings, as read from `models.steps.<name>`. Both parts are optional. */
export interface StepSettings {
	/** Role the step takes, already inside the role vocabulary. */
	role?: string;
	/** Thinking level the step asks for, already inside the level vocabulary. */
	thinking?: ThinkingLevelName;
}

/** Settings the router reads for one request. */
export interface RoutingSettings {
	/** Default role for a new session, from `models.role`. Absent when unset or invalid. */
	defaultRole?: string;
	/** Configured strong target. Absent when the key is unset, blank, or not a string. */
	strong?: ModelSpec;
	/** Configured normal target. Absent means pi's own default model fills it. */
	normal?: ModelSpec;
	/** Per-role thinking levels. Absent per role when unset or not a level word. */
	thinking?: { normal?: ThinkingLevelName; strong?: ThinkingLevelName };
	/** Per-step settings, holding only listed step names and only readable values. */
	steps?: Record<string, StepSettings>;
	/** Provider of pi's default model, the normal target. */
	defaultProvider?: string;
	/** Model id of pi's default model, the normal target. */
	defaultModelId?: string;
}

/**
 * The two keys pi owns, read from pi's settings object: `defaultProvider` and `defaultModel`, the
 * normal target's fallback. The entry reads them from `pi.getSettings()` at every resolution and the
 * two-file overlay never touches them, so the reading lives here beside the overlay they stand
 * beside (design Decision 2 of `add-project-role-settings`).
 */
export function readPiOwnedSettings(settings: unknown): Pick<RoutingSettings, "defaultProvider" | "defaultModelId"> {
	const defaultProvider = readStringSetting(settings, SETTINGS_KEY_DEFAULT_PROVIDER);
	const defaultModelId = readStringSetting(settings, SETTINGS_KEY_DEFAULT_MODEL);
	return {
		...(defaultProvider ? { defaultProvider } : {}),
		...(defaultModelId ? { defaultModelId } : {}),
	};
}

/**
 * Read the settings the router needs. pi owns `defaultProvider` and `defaultModel`; `models.strong`
 * is a spirits key that pi only carries along (design Decision 1). The two pi-owned keys go through
 * {@link readPiOwnedSettings}, the one reading the overlay's composition uses beside this one, so a
 * single read and the layered reader cannot drift on how pi's own keys are interpreted
 * (d-verify2 W-2).
 */
export function readRoutingSettings(settings: unknown): RoutingSettings {
	const strong = readStrongModelSetting(settings);
	const normal = readModelSpecSetting(settings, SETTINGS_KEY_NORMAL_MODEL);
	const defaultRole = readDefaultRoleSetting(settings);
	const thinking = readRoleThinkingSettings(settings);
	const steps = readStepSettings(settings);
	return {
		...(defaultRole ? { defaultRole } : {}),
		...(strong ? { strong } : {}),
		...(normal ? { normal } : {}),
		...(thinking ? { thinking } : {}),
		...(steps ? { steps } : {}),
		...readPiOwnedSettings(settings),
	};
}

/**
 * Resolve one thinking level candidate. A missing key, a non-string, a blank value, or a word outside
 * the `off..max` vocabulary is unset; casing is ignored, because the command writes the same words it
 * reads. The caller decides what unset means and never notifies for it.
 */
export function readThinkingLevel(value: unknown): ThinkingLevelName | undefined {
	if (typeof value !== "string") return undefined;
	const normalized = value.trim().toLowerCase();
	return THINKING_LEVELS.find((level) => level === normalized);
}

/** Read `models.thinking.normal` and `models.thinking.strong`. Undefined when neither role carries one. */
export function readRoleThinkingSettings(settings: unknown): RoutingSettings["thinking"] | undefined {
	const thinking = settingsValue(settingsValue(settings, SETTINGS_KEY_MODELS), SETTINGS_KEY_THINKING);
	const normal = readThinkingLevel(settingsValue(thinking, MODEL_ROLE_NORMAL));
	const strong = readThinkingLevel(settingsValue(thinking, MODEL_ROLE_STRONG));
	if (!normal && !strong) return undefined;
	return { ...(normal ? { normal } : {}), ...(strong ? { strong } : {}) };
}

/** The two files the role overlay reads `models.*` from (design Decision 2 of `add-project-role-settings`). */
export interface RoleSettingsLayers {
	/** The user settings file's content. Absent or unreadable reads as `{}`. */
	user: unknown;
	/**
	 * The approved project settings file's content. Absent means unapproved or unreadable, which is the
	 * only state the overlay may leave the project in: an unapproved file takes no part in resolution.
	 */
	project?: unknown;
}

/** Where one `models.*` item of the overlay came from. The scope vocabulary is {@link SettingsScope}. */
export interface RoleSettingsProvenance {
	role?: SettingsScope;
	strong?: SettingsScope;
	normal?: SettingsScope;
	thinking?: { normal?: SettingsScope; strong?: SettingsScope };
	steps?: Record<string, { role?: SettingsScope; thinking?: SettingsScope }>;
}

/** The overlay result: the `models.*` view, and the file each of its items came from. */
export interface LayeredRoleSettings {
	/** The overlaid `models.*` items. Pi's own keys are not part of this view. */
	settings: Pick<RoutingSettings, "defaultRole" | "strong" | "normal" | "thinking" | "steps">;
	provenance: RoleSettingsProvenance;
}

/** One settings file as the diagnostics scan sees it. */
export type SettingsFileScan =
	/** The file is not there, so it holds nothing to report. */
	| { state: "absent" }
	/** The file read as a settings object. */
	| { state: "content"; content: unknown }
	/** The file is there but will not read: a diagnosis in its own right, not a silent absence. */
	| { state: "unreadable"; path: string; reason: string };

/** The files the ignored-settings scan covers, each with how its read went. */
export interface IgnoredSettingsScan {
	user: SettingsFileScan;
	/**
	 * The project file, scanned even while its content is unapproved: a value's wrongness is a fact
	 * apart from the approval, and hiding it behind the approval would hide the mistake too
	 * (design Decision 8 of `add-project-role-settings`).
	 */
	project?: SettingsFileScan;
}

/** One settings value spirits could read from the file but cannot use. */
export interface IgnoredSetting {
	/** Key path shown to the user, spelled like the file nests it. */
	path: string;
	/** Why the value is not used, in the words the status report shows. */
	reason: string;
	/** Which settings file the value was written in, so the report can say where to fix it. */
	scope: SettingsScope;
}

/**
 * The `models.*` overlay: each item takes the project's value when the project file is there and its
 * value reads, and the user's otherwise (design Decision 2 of `add-project-role-settings`).
 *
 * The overlay is item by item, not file by file: a project that sets `models.normal` and says nothing
 * about `models.thinking.strong` inherits the user's level, and a project value that does not read
 * leaves its own item unset so the user's value answers it. The provenance says which file each
 * effective item came from, which is what `status` and the list show. Pi's own keys
 * (`defaultProvider` / `defaultModel`) are not read here: the caller keeps them from
 * `pi.getSettings()`, and `.pi/settings.json` never enters this path at all.
 */
export function readLayeredRoleSettings(layers: RoleSettingsLayers): LayeredRoleSettings {
	// The project first when it is there, the user always: the order the overlay walks.
	const ordered: ReadonlyArray<readonly [SettingsScope, unknown]> =
		layers.project === undefined
			? [["user", layers.user]]
			: [
					["project", layers.project],
					["user", layers.user],
			];
	/** The first scope whose content yields a readable value, or undefined when neither does. */
	const first = <T>(read: (content: unknown) => T | undefined): { value: T; scope: SettingsScope } | undefined => {
		for (const [scope, content] of ordered) {
			const value = read(content);
			if (value !== undefined) return { value, scope };
		}
		return undefined;
	};

	const settings: LayeredRoleSettings["settings"] = {};
	const provenance: RoleSettingsProvenance = {};
	const role = first((content) => readDefaultRoleSetting(content));
	if (role) {
		settings.defaultRole = role.value;
		provenance.role = role.scope;
	}
	const strong = first((content) => readModelSpecSetting(content, SETTINGS_KEY_STRONG_MODEL));
	if (strong) {
		settings.strong = strong.value;
		provenance.strong = strong.scope;
	}
	const normal = first((content) => readModelSpecSetting(content, SETTINGS_KEY_NORMAL_MODEL));
	if (normal) {
		settings.normal = normal.value;
		provenance.normal = normal.scope;
	}

	const thinking: NonNullable<LayeredRoleSettings["settings"]["thinking"]> = {};
	const provenanceThinking: NonNullable<RoleSettingsProvenance["thinking"]> = {};
	for (const name of [MODEL_ROLE_NORMAL, MODEL_ROLE_STRONG] as const) {
		const level = first((content) => readThinkingLevel(settingsPathValue(content, [SETTINGS_KEY_MODELS, SETTINGS_KEY_THINKING, name])));
		if (!level) continue;
		thinking[name] = level.value;
		provenanceThinking[name] = level.scope;
	}
	if (Object.keys(thinking).length > 0) {
		settings.thinking = thinking;
		provenance.thinking = provenanceThinking;
	}

	const steps: Record<string, StepSettings> = {};
	const provenanceSteps: NonNullable<RoleSettingsProvenance["steps"]> = {};
	for (const definition of STEP_DEFINITIONS) {
		// The one step-entry reading, the same one `readStepSettings` runs over a single object: the
		// project's entry first, the user's answering each half the project does not read.
		const fromProject = layers.project === undefined ? undefined : readStepEntry(layers.project, definition.name);
		const fromUser = readStepEntry(layers.user, definition.name);
		const entry: StepSettings = {};
		const entryProvenance: { role?: SettingsScope; thinking?: SettingsScope } = {};
		const role = fromProject?.role ?? fromUser?.role;
		if (role !== undefined) {
			entry.role = role;
			entryProvenance.role = fromProject?.role === role ? "project" : "user";
		}
		const thinking = fromProject?.thinking ?? fromUser?.thinking;
		if (thinking !== undefined) {
			entry.thinking = thinking;
			entryProvenance.thinking = fromProject?.thinking === thinking ? "project" : "user";
		}
		if (Object.keys(entry).length === 0) continue;
		steps[definition.name] = entry;
		provenanceSteps[definition.name] = entryProvenance;
	}
	if (Object.keys(steps).length > 0) {
		settings.steps = steps;
		provenance.steps = provenanceSteps;
	}
	return { settings, provenance };
}

/**
 * List the `models` values a user set that routing will ignore, across both settings files.
 *
 * Reading stays silent (a bad value must not spam every request), so the only place a user can learn
 * that `models.steps.opsx-sync.role: true` does nothing is `status`. This walk reports exactly what the
 * readers above drop: a key outside the step list, a value outside either vocabulary, a blank, a type
 * that is not a string. It reports nothing the user did not write, and it never rewrites the file.
 *
 * The two files are scanned apart and every entry carries its scope, because the same key can be wrong
 * in one file and right in the other and the fix lives in the file that holds it (design Decision 8 of
 * `add-project-role-settings`). The project file is scanned even while its content is unapproved.
 */
export function readIgnoredSettings(scan: IgnoredSettingsScan): IgnoredSetting[] {
	const ignored: IgnoredSetting[] = [];
	// The project first: the order a fix is looked for in, matching the overlay's own order.
	if (scan.project !== undefined) ignored.push(...scanFile(scan.project, "project"));
	ignored.push(...scanFile(scan.user, "user"));
	return ignored;
}

/** One file's unreadable values, each tagged with its scope, or the file's own read failure. */
function scanFile(scan: SettingsFileScan, scope: SettingsScope): IgnoredSetting[] {
	if (scan.state === "absent") return [];
	if (scan.state === "unreadable") return [{ path: scan.path, reason: scan.reason, scope }];
	return scanIgnoredContent(scan.content, scope);
}

/** The single-object walk, unchanged in what it reports, tagged with the scope it ran under. */
function scanIgnoredContent(settings: unknown, scope: SettingsScope): IgnoredSetting[] {
	const models = settingsValue(settings, SETTINGS_KEY_MODELS);
	const ignored: IgnoredSetting[] = [];
	if (models === undefined) return ignored;
	if (!isSettingsObject(models)) return [{ path: SETTINGS_KEY_MODELS, reason: "the models key is not an object", scope }];

	// A value that is written but unreadable is a different fact from a key that is absent, so each key
	// the routing reads is checked against its own reader. `models.role` and `models.strong` are the two
	// the router has read longest, and they were the two a user could not ask about.
	if (models[SETTINGS_KEY_ROLE] !== undefined && !readDefaultRoleSetting(settings)) {
		ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_ROLE}`, reason: "not a role name", scope });
	}
	if (models[SETTINGS_KEY_STRONG_MODEL] !== undefined && !readModelSpecSetting(settings, SETTINGS_KEY_STRONG_MODEL)) {
		ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_STRONG_MODEL}`, reason: "not a provider/id or model id", scope });
	}
	if (models[SETTINGS_KEY_NORMAL_MODEL] !== undefined && !readModelSpecSetting(settings, SETTINGS_KEY_NORMAL_MODEL)) {
		ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_NORMAL_MODEL}`, reason: "not a provider/id or model id", scope });
	}
	const thinking = models[SETTINGS_KEY_THINKING];
	if (thinking !== undefined) {
		if (!isSettingsObject(thinking)) {
			ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_THINKING}`, reason: "not an object of role names", scope });
		} else {
			for (const [role, value] of Object.entries(thinking)) {
				if (!MODEL_ROLES.includes(role)) {
					ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_THINKING}.${role}`, reason: "not a role name", scope });
				} else if (!readThinkingLevel(value)) {
					ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_THINKING}.${role}`, reason: "not a thinking level", scope });
				}
			}
		}
	}
	const steps = models[SETTINGS_KEY_STEPS];
	if (steps === undefined) return ignored;
	if (!isSettingsObject(steps)) {
		ignored.push({ path: `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_STEPS}`, reason: "not an object of step names", scope });
		return ignored;
	}
	for (const [name, entry] of Object.entries(steps)) {
		const path = `${SETTINGS_KEY_MODELS}.${SETTINGS_KEY_STEPS}.${name}`;
		// Matched exactly, the way `readStepSettings` reads them: a key spelled differently is a step that
		// is not on the list, not a step whose settings were misread.
		const listed = STEP_DEFINITIONS.some((step) => step.name === name);
		if (!listed) {
			ignored.push({ path, reason: "not a step on the list", scope });
			continue;
		}
		if (!isSettingsObject(entry)) {
			ignored.push({ path, reason: "not an object of role and thinking", scope });
			continue;
		}
		for (const [item, value] of Object.entries(entry)) {
			const usable = item === SETTINGS_KEY_ROLE ? readRoleName(value) : item === SETTINGS_KEY_THINKING ? readThinkingLevel(value) : undefined;
			if (usable === undefined) ignored.push({ path: `${path}.${item}`, reason: `not a usable ${item}`, scope });
		}
	}
	return ignored;
}

/** Whether a settings value is the kind of object a settings key nests into. */
function isSettingsObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Resolve one role name candidate against the role vocabulary, ignoring casing. */
export function readRoleName(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const normalized = value.trim().toLowerCase();
	return MODEL_ROLES.includes(normalized) ? normalized : undefined;
}

/**
 * Read `models.steps.<name>` for every step on the list.
 *
 * A name that is not on the list is dropped, so a stale or hand-written entry cannot route a request.
 * A value that is not a role word or a level word is dropped on its own, leaving the step's other part
 * readable. The settings file is never written back, and nothing is notified (spec `dual-model-routing`
 * / ステップ設定の読み取り).
 */
export function readStepSettings(settings: unknown): Record<string, StepSettings> | undefined {
	const result: Record<string, StepSettings> = {};
	for (const definition of STEP_DEFINITIONS) {
		const entry = readStepEntry(settings, definition.name);
		if (!entry) continue;
		result[definition.name] = entry;
	}
	return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * One step's entry of a settings object: the role and the level, each only when it reads. The one
 * reading both the single-object reader and the overlay's walk run, so a step entry means one thing
 * wherever it is read (design Decision 2 of `add-project-role-settings`).
 */
function readStepEntry(settings: unknown, name: string): StepSettings | undefined {
	const steps = settingsValue(settingsValue(settings, SETTINGS_KEY_MODELS), SETTINGS_KEY_STEPS);
	const entry = settingsValue(steps, name);
	if (!isSettingsObject(entry)) return undefined;
	const role = readRoleName(settingsValue(entry, SETTINGS_KEY_ROLE));
	const thinking = readThinkingLevel(settingsValue(entry, SETTINGS_KEY_THINKING));
	if (!role && !thinking) return undefined;
	return { ...(role ? { role } : {}), ...(thinking ? { thinking } : {}) };
}

/**
 * Key syntax accepted for the panel toggle key: modifiers in any order, then one base key. The base
 * key is a run of alphanumerics or a single ASCII symbol except `+`, because pi splits a key id on
 * `+` and cannot read `ctrl++`. The symbol ranges are 0x21-0x2F (minus `+`), 0x3A-0x40, 0x5B-0x60,
 * and 0x7B-0x7E. Whether the base key names a real key is not checked: pi-tui keeps its key list in
 * types only, and a spirits-side list would duplicate it (design Decision 3).
 */
const TOGGLE_KEY_PATTERN = /^(?:(?:ctrl|shift|alt|super)\+)*(?:[a-z0-9]+|[!-*,-/:-@[-`{-~])$/;

/**
 * Normalize a toggle key candidate to lowercase without surrounding space, or unset it.
 *
 * The pattern above is pi's key grammar: modifiers in pi's order, then one base key pi splits out on
 * `+`. Whether the base key names a key pi-tui knows is not checked here and pi does not check it
 * either, so a candidate the pattern accepts is a usable key in the only sense the host uses.
 *
 * The resolved value stays a `string`. pi's `KeyId` is the union of the key names pi-tui knows, which
 * is narrower than what a settings file may hold, so the setting is not typed as one; `hostKeyId()`
 * widens it where the key reaches `registerShortcut`.
 */
function readToggleKey(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const normalized = value.trim().toLowerCase();
	return TOGGLE_KEY_PATTERN.test(normalized) ? normalized : undefined;
}

/**
 * Resolve the TODO panel settings (design Decision 3/4). The toggle key is the first candidate that
 * parses: `todo.toggleKey` in the settings file, then `SPIRITS_TODO_TOGGLE_KEY`, then the default, so
 * a blank or unparseable candidate never claims the key. A candidate that parses but names no real
 * key is kept as given, because the alternative would silently reclaim the default key the user gave
 * up. `startCollapsed` is true only for the boolean `true`; an unreadable settings object reaches this
 * function as whatever the caller holds and reads as expanded.
 */
export function resolveTodoConfig(env: EnvLike, settings: unknown): TodoConfig {
	const todo = settingsValue(settings, SETTINGS_KEY_TODO);
	return {
		maxLines: readLimit(env, ENV_TODO_MAX_LINES, DEFAULT_TODO_MAX_LINES),
		toggleKey:
			readToggleKey(settingsValue(todo, SETTINGS_KEY_TODO_TOGGLE_KEY)) ??
			readToggleKey(env[ENV_TODO_TOGGLE_KEY]) ??
			DEFAULT_TODO_TOGGLE_KEY,
		startCollapsed: settingsValue(todo, SETTINGS_KEY_TODO_START_COLLAPSED) === true,
	};
}

/**
 * Resolve the `rlm` child run duration limit, in ms, from the global settings file only
 * (`rlm.timeoutMinutes`, whole minutes) — the same read and timing as `todo.startCollapsed`, so
 * neither the project settings file nor an environment variable is a candidate.
 *
 * Returns undefined for an absent or invalid candidate — not a number, not an integer, zero or
 * below, or a value whose ms form exceeds `MAX_TIMEOUT` (the one JS timer bound, defined in
 * `repl/cell.ts`, which `spirits:shared` may import) — and the caller then takes the
 * `RLM_MAX_CHILD_DURATION_MS` default without notification.
 */
export function resolveRlmChildDurationMs(settings: unknown): number | undefined {
	const minutes = settingsValue(settingsValue(settings, SETTINGS_KEY_RLM), SETTINGS_KEY_RLM_TIMEOUT_MINUTES);
	if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes <= 0) return undefined;
	return minutes * MS_PER_MINUTE <= MAX_TIMEOUT ? minutes * MS_PER_MINUTE : undefined;
}

/**
 * Locale tag shape used to decide whether `output.language` names a locale: a base language of 2-3
 * letters, then any number of `-` or `_` separated subtags of up to 8 alphanumerics. It gates the
 * `Intl` name lookup in {@link resolveOutputLanguageName} only; the accepted value itself is any
 * non-empty string (design D1・D2).
 */
const LOCALE_TAG_PATTERN = /^[A-Za-z]{2,3}([_-][A-Za-z0-9]{1,8})*$/;

/**
 * Resolve the output language from the global settings file only (`output.language`) — the same read
 * and timing as `resolveRlmChildDurationMs`, so neither the project settings file nor an environment
 * variable is a candidate.
 *
 * Returns the value trimmed, and undefined for a missing key, a value that is not a string, and an
 * empty or whitespace-only string. Any other string is accepted, including a name outside
 * {@link LOCALE_TAG_PATTERN} such as `Written Cantonese（書面粵語）`. Unset costs a prompt section,
 * nothing else, and the read says nothing (spec `output-language` / 出力言語の設定は全体の設定ファイルだけから読む).
 */
export function resolveOutputLanguage(settings: unknown): string | undefined {
	const raw = settingsValue(settingsValue(settings, SETTINGS_KEY_OUTPUT), SETTINGS_KEY_OUTPUT_LANGUAGE);
	if (typeof raw !== "string") return undefined;
	const value = raw.trim();
	return value === "" ? undefined : value;
}

/**
 * Resolve the language name handed to the model from an output language value (design D2). A value
 * shaped like a locale is normalized through `Intl.Locale` and named by `Intl.DisplayNames` as
 * `<English name> / <name in that language>`, collapsing to one when the two agree (`ja_JP` →
 * `Japanese (Japan) / 日本語 (日本)`, `en_GB` → `British English`). A value outside
 * {@link LOCALE_TAG_PATTERN}, a tag `Intl.Locale` rejects, and a tag with no English name (`ryu_JP`)
 * are returned as written, so no table and no exception is needed.
 */
export function resolveOutputLanguageName(language: string): string {
	if (!LOCALE_TAG_PATTERN.test(language)) return language;
	try {
		const tag = new Intl.Locale(language.replace(/_/gu, "-")).toString();
		const english = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(tag);
		if (english === undefined) return language;
		const native = new Intl.DisplayNames([tag], { type: "language", fallback: "none" }).of(tag);
		return native === undefined || native === english ? english : `${english} / ${native}`;
	} catch {
		return language;
	}
}

/** Resolve the harness configuration, falling back to defaults for absent or invalid values. */
export function loadConfig(env: EnvLike): SpiritsConfig {
	return {
		memory: {
			previewLines: readLimit(env, ENV_MEMORY_PREVIEW_LINES, DEFAULT_MEMORY_PREVIEW_LINES),
			injectionCharLimit: readLimit(env, ENV_MEMORY_CHAR_LIMIT, DEFAULT_MEMORY_INJECTION_CHAR_LIMIT),
			fileLineLimit: readLimit(env, ENV_MEMORY_LINE_LIMIT, DEFAULT_MEMORY_FILE_LINE_LIMIT),
		},
		// No settings file: `loadConfig` only reads the environment, so the file-only candidates are unset.
		todo: resolveTodoConfig(env, {}),
		bundledSkills: {
			enabled: readEnabled(env, ENV_BUNDLED_SKILLS),
		},
		openspec: {
			enabled: readEnabled(env, ENV_OPENSPEC_DISABLED),
		},
	};
}
