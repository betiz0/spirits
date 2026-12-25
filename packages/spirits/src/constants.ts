/**
 * Project-wide fixed values shared by multiple modules.
 *
 * Layer 2 constants (constants-discipline): values referenced outside the file that owns them.
 *
 * The only imports are host value types from `./types/host.ts`, carried by constants that name a host
 * fact (`AgentActivityOutcome`, `InputSource`, `SlashCommandSource`) so the host union rejecting a
 * retired member is a `tsc` error on the declaration, not on its use sites (design D3 of
 * `align-fixed-value-constants`). Nothing else is imported, and no `repl` module reads this file —
 * `spirits:repl` cannot import `spirits:shared` (design D2).
 */

import type { AgentActivityOutcome, InputSource, SlashCommandSource } from "./types/host.ts";

/** App name the compiled and source entries run as. Drives APP_NAME in pi's config. */
export const SPIRITS_APP_NAME = "spirits";

/** Environment variable pi reads to locate its agent directory (derived from SPIRITS_APP_NAME). */
export const ENV_AGENT_DIR = "SPIRITS_CODING_AGENT_DIR";

/** Environment variable that disables pi's update check. */
export const ENV_SKIP_VERSION_CHECK = "PI_SKIP_VERSION_CHECK";

/** Environment variable that overrides install telemetry and pi-attributed provider headers. */
export const ENV_TELEMETRY = "PI_TELEMETRY";

/** spirits config root under `$HOME`. Kept separate from the install dir `~/.spirits/bin`. */
export const SPIRITS_CONFIG_DIR_NAME = ".spirits";

/** Agent directory segment under the config root (`~/.spirits/agent`). */
export const SPIRITS_AGENT_DIR_NAME = "agent";

/** Install directory segment under the config root (`~/.spirits/bin`), where the launcher and its tools live. */
export const SPIRITS_BIN_DIR_NAME = "bin";

/** File name of pi's settings inside the agent directory. pi owns the file; the managed commands merge into it. */
export const SETTINGS_FILE_NAME = "settings.json";

/**
 * File name of the project role settings approvals record inside the agent directory, beside pi's own
 * `trust.json`: one entry per working directory, holding the sha256 of the project settings content the
 * user approved (design Decision 3 of `add-project-role-settings`). The approvals never travel with a
 * repository, which is what keeps an approval a decision of this machine's user.
 */
export const ROLE_APPROVALS_FILE_NAME = "role-approvals.json";

// ---------------------------------------------------------------------------
// Self update (`spirits update` and scripts/install.sh)
// ---------------------------------------------------------------------------

/** A GitHub repository, addressed as the pair the release resolver and the asset URLs need. */
export interface GitHubRepository {
	readonly owner: string;
	readonly repo: string;
}

/** GitHub repository that hosts the release artifacts. Shared contract with scripts/install.sh. */
export const GITHUB_OWNER = "betiz0";
export const GITHUB_REPO = "spirits";

/** The repository spirits' own releases come from, as the pair the release resolver takes. */
export const SPIRITS_RELEASE_REPOSITORY: GitHubRepository = { owner: GITHUB_OWNER, repo: GITHUB_REPO };

/** Release tag prefix; the version is appended (`spirits-v0.3.0`). */
export const RELEASE_TAG_PREFIX = "spirits-v";

/** Release artifact name produced by scripts/build-binaries.ts. */
export const RELEASE_ARTIFACT_NAME = "spirits-linux-x64";

/** Migration-only compiled helper produced beside the shell launcher by scripts/build-binaries.ts. */
export const RELEASE_BOOTSTRAP_ARTIFACT_NAME = "spirits-bootstrap-linux-x64";

/** Directory next to the installed executable that pi reads built-in themes from. Shared with scripts/install.sh. */
export const THEME_ASSETS_DIR_NAME = "theme";

/** Built-in theme asset file names distributed with the executable. Shared with scripts/install.sh. */
export const THEME_ASSET_NAMES: readonly string[] = ["dark.json", "light.json"];

/** Base URL of the GitHub API. The environment override exists for fixtures. */
export const DEFAULT_GITHUB_API_BASE_URL = "https://api.github.com";
export const ENV_UPDATE_API_BASE_URL = "SPIRITS_API_BASE_URL";

/** Base URL for release downloads. The environment override exists for fixtures. */
export const DEFAULT_GITHUB_RELEASE_BASE_URL = "https://github.com";
export const ENV_UPDATE_RELEASE_BASE_URL = "SPIRITS_RELEASE_BASE_URL";

/** Default idle timeout for update HTTP requests. Unit: seconds. Set via ENV_UPDATE_IDLE_TIMEOUT_SECONDS. */
export const DEFAULT_UPDATE_IDLE_TIMEOUT_SECONDS = 10;

export const ENV_UPDATE_IDLE_TIMEOUT_SECONDS = "SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS";

/** Temporary directory name prefix inside the install directory. Shared contract with scripts/install.sh. */
export const UPDATE_TEMP_DIR_PREFIX = ".spirits-tmp-";

/** Platform and architecture the distributed binary is built for. */
export const SUPPORTED_PLATFORM = "linux";
export const SUPPORTED_ARCH = "x64";

/** Environment variable that disables network access (same rule as pi). */
export const ENV_OFFLINE = "PI_OFFLINE";

/** Installer command shown in failure messages when a manual repair is needed. */
export const INSTALL_COMMAND = `curl -fsSL https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/scripts/install.sh | sh`;

// ---------------------------------------------------------------------------
// Continual harness (M4 memory / skills / code-mode prompt)
// ---------------------------------------------------------------------------

/** Default excerpt lines per memory file. Unit: lines. Set via ENV_MEMORY_PREVIEW_LINES. */
export const DEFAULT_MEMORY_PREVIEW_LINES = 20;

/** Default character cap for the whole `spirits_memory` section. Unit: JS string length. Set via ENV_MEMORY_CHAR_LIMIT. */
export const DEFAULT_MEMORY_INJECTION_CHAR_LIMIT = 4000;

/** Default line count above which a memory file is listed as a cleanup candidate. Unit: lines. Set via ENV_MEMORY_LINE_LIMIT. */
export const DEFAULT_MEMORY_FILE_LINE_LIMIT = 200;

/** Environment variable overriding DEFAULT_MEMORY_PREVIEW_LINES. */
export const ENV_MEMORY_PREVIEW_LINES = "SPIRITS_MEMORY_PREVIEW_LINES";

/** Environment variable overriding DEFAULT_MEMORY_INJECTION_CHAR_LIMIT. */
export const ENV_MEMORY_CHAR_LIMIT = "SPIRITS_MEMORY_CHAR_LIMIT";

/** Environment variable overriding DEFAULT_MEMORY_FILE_LINE_LIMIT. */
export const ENV_MEMORY_LINE_LIMIT = "SPIRITS_MEMORY_LINE_LIMIT";

// ---------------------------------------------------------------------------
// Session TODO panel
// ---------------------------------------------------------------------------

/** Default TODO lines shown in the interactive panel. Unit: lines. Set via ENV_TODO_MAX_LINES. */
export const DEFAULT_TODO_MAX_LINES = 5;

/** Environment variable overriding DEFAULT_TODO_MAX_LINES. */
export const ENV_TODO_MAX_LINES = "SPIRITS_TODO_MAX_LINES";

/**
 * Default key that collapses and expands the panel. Last candidate after the settings key and
 * ENV_TODO_TOGGLE_KEY.
 *
 * `ctrl+alt+<letter>` reaches a terminal as `ESC` plus a control character, which pi-tui matches
 * without any terminal protocol. `ctrl+shift+<letter>` needs kitty key reporting or xterm's
 * modifyOtherKeys, and tmux leaves both off by default; there the old default arrived as `0x0c`, the
 * same byte as `ctrl+l`, which pi binds to opening the model selector. A shortcut can bind a key pi
 * owns in its own config and lose silently, so this default stays inside the no-protocol forms.
 *
 * Of those forms, pi binds `ctrl+alt+]` (`tui.editor.jumpBackward`), and `h`, `i`, `j`, `m`, `[`
 * collide with another no-protocol key because their control byte is the base key itself: `ESC+0x08`
 * reads as alt+Backspace, `ESC+0x0d` as alt+Enter, `ESC+0x09` as alt+Tab, `ESC+0x0a` as a line feed,
 * and `ESC+ESC` as two escapes. `p` is inside the remaining letters, and its plain form `ctrl+p`
 * (pi's model cycle) is a different byte sequence, so the two never shadow each other.
 */
export const DEFAULT_TODO_TOGGLE_KEY = "ctrl+alt+p";

/** Environment variable holding the panel toggle key, beaten by SETTINGS_KEY_TODO_TOGGLE_KEY. */
export const ENV_TODO_TOGGLE_KEY = "SPIRITS_TODO_TOGGLE_KEY";

/** Settings key holding the panel UI settings. pi keeps the key because it keeps unknown keys. */
export const SETTINGS_KEY_TODO = "todo";

/** Settings key under SETTINGS_KEY_TODO holding the toggle key, the first candidate of the toggle key. */
export const SETTINGS_KEY_TODO_TOGGLE_KEY = "toggleKey";

/** Settings key under SETTINGS_KEY_TODO holding the initial collapsed state. Only boolean `true` collapses. */
export const SETTINGS_KEY_TODO_START_COLLAPSED = "startCollapsed";

/** Settings key holding the `rlm` runtime settings. pi keeps the key because it keeps unknown keys. */
export const SETTINGS_KEY_RLM = "rlm";

/**
 * Settings key under SETTINGS_KEY_RLM holding the child run duration limit, in whole minutes.
 * A positive integer; every other value leaves the `RLM_MAX_CHILD_DURATION_MS` default (config.ts).
 */
export const SETTINGS_KEY_RLM_TIMEOUT_MINUTES = "timeoutMinutes";

/** Settings key holding the language settings. pi keeps the key because it keeps unknown keys. */
export const SETTINGS_KEY_OUTPUT = "output";

/**
 * Settings key under SETTINGS_KEY_OUTPUT holding the language the model writes its final answer in.
 * Any non-empty string is accepted; a locale-shaped value such as `ja_JP` is also named through
 * `Intl` (config.ts `resolveOutputLanguage` / `resolveOutputLanguageName`).
 */
export const SETTINGS_KEY_OUTPUT_LANGUAGE = "language";

/** File `note()` appends to. Also the only file whose excerpt is taken from the tail. */
export const MEMORY_NOTES_FILE_NAME = "notes.md";

/** Prefix of the merge-count marker written after a compacted note line's name, e.g. `(×3) body`. */
export const MEMORY_NOTES_MERGE_MARKER_PREFIX = "(×";

/** Suffix of the merge-count marker. */
export const MEMORY_NOTES_MERGE_MARKER_SUFFIX = ")";

/** Subdirectory of `memory/` holding one pre-compaction original of `notes.md` per compaction. */
export const MEMORY_ARCHIVE_DIR_NAME = "archive";

/** Prefix of an archive file name: `notes-<UTC basic form with milliseconds>.md` (design D4). */
export const MEMORY_ARCHIVE_FILE_PREFIX = "notes-";

/** Extension of an archive file name. */
export const MEMORY_ARCHIVE_FILE_EXTENSION = ".md";

/**
 * Shape of the time embedded in an archive file name: the note-line timestamp (`Date#toISOString()`)
 * with its `-` and `:` separators removed, e.g. `20261218T114043.123Z` (design D4).
 */
export const MEMORY_ARCHIVE_TIME_PATTERN = /^\d{8}T\d{6}\.\d{3}Z$/;

/** The separators removed from `Date#toISOString()` to get the {@link MEMORY_ARCHIVE_TIME_PATTERN} form. */
export const MEMORY_ARCHIVE_TIME_SEPARATOR_PATTERN = /[-:]/g;

/** Maximum skill name length. Unit: characters. Agent Skills spec (same limit as pi). */
export const SKILL_NAME_MAX_LENGTH = 64;

/** Skill name pattern. Agent Skills spec. Shared by skills.ts and tools.ts. */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Maximum skill description length. Unit: JS string length. Agent Skills spec (same limit as pi). */
export const SKILL_DESCRIPTION_MAX_LENGTH = 1024;

/** codemode tool names. External contract, mentioned in guidance.ts and prompt.ts. */
export const TOOL_NAME_SKILL_SAVE = "spirits_skill_save";
export const TOOL_NAME_SKILL_LIST = "spirits_skill_list";
export const TOOL_NAME_SKILL_DELETE = "spirits_skill_delete";
export const TOOL_NAME_PROMPT_SET = "spirits_prompt_set";

// ---------------------------------------------------------------------------
// tsrepl cell log (usage measurement)
// ---------------------------------------------------------------------------

/**
 * Custom session entry type carrying one record per executed cell. pi keeps custom entries out of
 * the LLM context, so this is measurement data only. Data shape: `CellMetrics` in `repl/metrics.ts`.
 */
export const TSREPL_CELL_ENTRY_TYPE = "tsrepl_cell";

// ---------------------------------------------------------------------------
// Action surface guard (bash classification)
// ---------------------------------------------------------------------------

/**
 * Custom session entry type carrying one record per guarded bash decision. pi keeps custom entries
 * out of the LLM context, so this is measurement data only. Data shape: `GuardRecord` in
 * `guard/metrics.ts`.
 */
export const ACTION_GUARD_ENTRY_TYPE = "spirits_guard";

/** Environment variable selecting the guard mode. Read once at extension load. */
export const ENV_ACTION_GUARD = "SPIRITS_ACTION_GUARD";

/** Guard mode that classifies and blocks. Used when the variable is unset or does not match exactly. */
export const ACTION_GUARD_MODE_ENFORCE = "enforce";

/** Guard mode that classifies and records, leaving execution alone. */
export const ACTION_GUARD_MODE_WARN = "warn";

/** Guard mode that classifies nothing and records nothing. */
export const ACTION_GUARD_MODE_OFF = "off";

/** A guard mode, in the spelling `SPIRITS_ACTION_GUARD` accepts. */
export type ActionGuardMode =
	| typeof ACTION_GUARD_MODE_ENFORCE
	| typeof ACTION_GUARD_MODE_WARN
	| typeof ACTION_GUARD_MODE_OFF;

/** The modes `SPIRITS_ACTION_GUARD` accepts. Anything else resolves to {@link ACTION_GUARD_MODE_ENFORCE}. */
export const ACTION_GUARD_MODES: readonly ActionGuardMode[] = [
	ACTION_GUARD_MODE_ENFORCE,
	ACTION_GUARD_MODE_WARN,
	ACTION_GUARD_MODE_OFF,
];

/** Identifier of one guard classification. Reported in the block reason and in the measurement. */
export type GuardCategoryId = "S1" | "S2" | "S3" | "P1" | "P2" | "P3";

/** Categories that stop a model-issued bash call only; a nested call is left alone. */
export const SHELL_PROGRAMMING_CATEGORIES: readonly GuardCategoryId[] = ["S1", "S2", "S3"];

/**
 * Categories that stop a model-issued bash call and a nested one alike.
 *
 * P3 sits here because the ban on Python is about the language running, not about how the call was
 * issued: a cell that shells out to Python is the same action as the model typing it into bash.
 */
export const SCRATCH_CODE_CATEGORIES: readonly GuardCategoryId[] = ["P1", "P2", "P3"];

/** What one category stops, and the one-line tsrepl form it should become. */
export interface GuardCategoryGuidance {
	/** One line naming what the classification stops. */
	readonly description: string;
	/** One line of tsrepl the model should write instead. */
	readonly example: string;
}

/** Per-category text, shared by the block reason (`guard/messages.ts`). */
export const GUARD_CATEGORY_GUIDANCE: Readonly<Record<GuardCategoryId, GuardCategoryGuidance>> = {
	S1: {
		description: "シェルの制御構文・関数定義(for / while / until / if / case / select)",
		example: 'for (const f of (await sh("ls src")).output.split("\\n")) { print(f) }',
	},
	S2: {
		description:
			"awk / jq / xargs、表示コマンドだけの形ではない sed、許可フィルタ以外を含む長いパイプ。部分の読み取りは read、書き換えは edit、出力の加工は tsrepl のセル",
		example:
			'const files = (await sh("rg -n TODO src")).output.split("\\n").map((line) => line.split(":")[0])',
	},
	S3: {
		description: "ヒアドキュメントでファイル内容を生成する書き込み。作成は write、書き換えは edit",
		example: '作成は write("notes.md", body)、既存ファイルの書き換えは edit("notes.md", before, after)',
	},
	P1: {
		description: "他言語(python、node、bun など)のインラインコード",
		example:
			'const tag = JSON.parse((await sh("gh release list --json tagName --limit 1")).output)[0].tagName',
	},
	P2: {
		description: "一時ディレクトリ配下の TypeScript 以外のスクリプト実行",
		example: '使い捨てスクリプトはセル本体に書く: return (await sh("bun /tmp/probe.ts")).exit_code',
	},
	P3: {
		description:
			"Python の実行(python 系コマンド・pip / uv 系のツール・*.py の直接実行)。対象プロジェクトのスクリプトやテストも含め、どの形も例外はありません",
		example: '処理は tsrepl のセルに書く: const data = JSON.parse(await (await use("node:fs/promises")).readFile("out.json", "utf8"))',
	},
};

/**
 * Commands a bash pipe may chain after its first stage without the pipe counting as S2. One copy:
 * `guard/rules.ts` classifies with it, `tools.ts` lists it in the tsrepl guidelines.
 */
export const BASH_PIPE_ALLOW_FILTERS: readonly string[] = [
	"head",
	"tail",
	"wc",
	"grep",
	"rg",
	"sort",
	"uniq",
	"cut",
	"tr",
	"cat",
	"nl",
	"column",
];

// ---------------------------------------------------------------------------
// Bundled skills
// ---------------------------------------------------------------------------

/** Environment variable that disables the bundled skills. Set to `0` to disable; unset or any other value keeps them enabled. */
export const ENV_BUNDLED_SKILLS = "SPIRITS_BUNDLED_SKILLS";

// ---------------------------------------------------------------------------
// Dual model routing (`spirits/auto`)
// ---------------------------------------------------------------------------

/** Settings key holding the strong model spec. pi keeps the key because it keeps unknown keys. */
export const SETTINGS_KEY_MODELS = "models";

/** Settings key under SETTINGS_KEY_MODELS holding the strong model spec string. */
export const SETTINGS_KEY_STRONG_MODEL = "strong";

/** Settings key under SETTINGS_KEY_MODELS holding the default role pi's `/model` save key writes. */
export const SETTINGS_KEY_ROLE = "role";

/**
 * Settings key under SETTINGS_KEY_MODELS holding the normal role's model, a single `provider/id` or
 * model id. Unset means pi's own default model, which is why the key stays optional.
 */
export const SETTINGS_KEY_NORMAL_MODEL = "normal";

/**
 * Settings key under SETTINGS_KEY_MODELS holding the per-role thinking levels, keyed by role name.
 * The same key name reads the per-step thinking level under {@link SETTINGS_KEY_STEPS}.
 */
export const SETTINGS_KEY_THINKING = "thinking";

/**
 * Settings key under SETTINGS_KEY_MODELS holding the per-step settings, keyed by step name. Each
 * entry holds `role` and `thinking`, both optional.
 */
export const SETTINGS_KEY_STEPS = "steps";

/** Settings key of pi's default model provider, the normal target when it is set. */
export const SETTINGS_KEY_DEFAULT_PROVIDER = "defaultProvider";

/** Settings key of pi's default model id, the normal target when it is set. */
export const SETTINGS_KEY_DEFAULT_MODEL = "defaultModel";

/**
 * Which of the two settings files a role settings item was read from or written to: the session's
 * project file (`.spirits/settings.json` under the working directory), or the user's global settings
 * file. One vocabulary for the read provenance and the write target, so the overlay, the writers, and
 * the reports cannot drift apart on what the two scopes are (design Decision 2 and Decision 6 of
 * `add-project-role-settings`).
 */
export type SettingsScope = "project" | "user";

/** Separates the provider from the model id in a model key. Shared with pi's model references. */
export const MODEL_SPEC_SEPARATOR = "/";

/** Provider of the routing virtual model. No provider uses the id, so the model is always selectable. */
export const ROUTING_PROVIDER_ID = "spirits";

/** Model id of the routing virtual model, selected as `/model spirits/auto`. */
export const ROUTING_MODEL_ID = "auto";

/** Name shown for the routing virtual model in the model selector. */
export const ROUTING_MODEL_NAME = "Auto";

/**
 * The routing model as a user types it into `/model`, built from the two constants above so no message
 * can spell it differently from what spirits registers. Earlier the warning line carried its own copy of
 * the spelling, which is how it came to name something the session could not select.
 */
export const ROUTING_MODEL_REFERENCE = `${ROUTING_PROVIDER_ID}${MODEL_SPEC_SEPARATOR}${ROUTING_MODEL_ID}`;

/**
 * The host mode with a terminal in front of a person.
 *
 * Named rather than spelled at each read because the operations spirits can name — a selector, a key, a
 * slash command — only exist there, and the host's own mode union uses this word for it.
 */
export const EXTENSION_MODE_TUI = "tui";

/** The mode whose whole output contract is the model's answer on stdout, so the extension adds nothing. */
export const EXTENSION_MODE_PRINT = "print";

/**
 * The mode where a client drives the session over a pipe.
 *
 * A person is behind the input there too, and the host delivers an extension's notice and editor
 * requests to the client, so the fit gate treats it like the terminal: refuse with a reason, restore
 * the text as far as the host lets it (design Decision D7 of the fit-gate change).
 */
export const EXTENSION_MODE_RPC = "rpc";

/**
 * Whether a person can answer this session: the terminal and the RPC client, not the stdout modes.
 *
 * One predicate for every surface that has to choose between a host-delivered notice and stderr, so
 * the verify layer's three routes (auto-selected target, un-pinned close, unsaved / failed report)
 * cannot disagree about which mode hears what. The parameter is a plain string because this file
 * imports nothing, including the host's mode union.
 */
export function isInteractiveMode(mode: string): boolean {
	return mode === EXTENSION_MODE_TUI || mode === EXTENSION_MODE_RPC;
}

/**
 * The host's own commands, spelled the way the host's help spells them.
 *
 * Only the interactive terminal is told these, because they are operations on a screen that only exists
 * there, and each one was read out of the pinned host rather than guessed: both are in its command table.
 * Keys are not carried here — the host draws its own key hints, so a key of ours would go stale the day a
 * binding moves, and the operations below are named by what they do.
 */
export const HOST_COMMANDS = {
	/** Opens the model selector. */
	model: "/model",
	/** Sets which models a session may select, saved into the settings file. */
	scopedModels: "/scoped-models",
} as const;

/**
 * True when a selected model is the virtual model spirits routes, which is the one condition the
 * routing is in force under.
 *
 * The single test every surface uses — the badge, the list, `status`, the setting warning, and the
 * step-start confirmation — so none of them can call a session routed while another calls it off. The
 * The provider, id, and virtual-model api must all match: a physical model can use the same name, but it
 * does not route. The parameter is the shape the readers hold rather than a host type, so this file keeps
 * importing nothing.
 */
export function isRoutingModel(model: { provider?: string; id?: string; api?: string } | undefined): boolean {
	return model?.provider === ROUTING_PROVIDER_ID && model.id === ROUTING_MODEL_ID && model.api === PI_VIRTUAL_MODEL_API;
}

/** Role of every request that is not made during a strong phase. */
export const MODEL_ROLE_NORMAL = "normal";

/** Role of the requests a strong-phase skill makes. */
export const MODEL_ROLE_STRONG = "strong";

/** Role vocabulary spirits registers with pi's `/model`, in the spelling the save key stores. */
export const MODEL_ROLES: readonly string[] = [MODEL_ROLE_NORMAL, MODEL_ROLE_STRONG];

/**
 * The thinking level words spirits accepts, in pi's spelling. Declared as a union so a settings value
 * that survived the vocabulary check carries it, and `routing` can hand the same list to pi.
 */
export type ThinkingLevelName = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/**
 * The thinking levels spirits accepts as a setting value, lowest to highest. `routing/register.ts`
 * offers the same list to pi for `spirits/auto`; pi clamps a level the routed model cannot take.
 */
export const THINKING_LEVELS: readonly ThinkingLevelName[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/**
 * pi's custom entry type that stores the router state and the routed role on a session branch. pi
 * keeps the constant inside its package, so spirits reads and writes the entry through this name.
 * On the managed route this entry belongs to the official core: spirits reads it (to inherit a role
 * a fork wrote) and never writes it.
 */
export const ROUTING_STATE_ENTRY_TYPE = "pi.virtual-model-state";

// ---------------------------------------------------------------------------
// Managed-route command surface (`/spirits-role`, `/spirits-clear`)
// ---------------------------------------------------------------------------

/**
 * Command that locks the session role, sets a role's or step's target and thinking level, and reports
 * how the routing is running. The model itself is pi's to select: `/spirits-role` names what a role
 * routes to, never what the session is set to.
 */
export const COMMAND_SPIRITS_ROLE = "spirits-role";

/**
 * spirits-owned session entry carrying the role the session is locked to on the managed route. The
 * fork route records the role in pi's routing-state entry instead; this entry exists so the managed
 * route never writes an entry the official core owns. Data: `{ role }`.
 */
export const ROLE_ENTRY_TYPE = "spirits_role";

/**
 * spirits-owned session entry carrying the workflow step in effect on the managed route. The step's role
 * and thinking level are resolved from the settings on every request, so an edit takes effect on the next
 * request (design Decision 12). A step that has ended appends a record with `step: null`, which is what
 * stops a reload from restoring it.
 *
 * `runId` identifies the accepted step instance the record is about. The routing layer mints one at a
 * true start and adopts the recorded one wherever a step is put back — a reload, a tree move, a snapshot,
 * and the undo of a stopped input — so the same run keeps one identifier across all of them and the next
 * step of the same name gets a different one. A display that has to show once per run matches on it, and
 * a record an older spirits wrote carries none (design Decision 2).
 *
 * Data: `{ step, runId }`.
 */
export const STEP_ENTRY_TYPE = "spirits_step";

/** Command that removes the conversation before it from the LLM context. */
export const COMMAND_SPIRITS_CLEAR = "spirits-clear";

/**
 * Command that writes a browser-edited `intent.md` back to disk without an LLM in the way.
 *
 * The host splits a command line on its first space and keeps the rest for the handler
 * (`agent-session.js:1791-1795`), so the handler's `args` start with the change name on the first line
 * and keep every newline after it — which is the only reason this command exists: a prompt template
 * replaces the newlines of its arguments with spaces and cannot carry a multi-line intent.
 */
export const COMMAND_SPIRITS_INTENT_APPLY = "spirits-intent-apply";

/**
 * spirits-owned session entry marking a conversation boundary written by `/spirits-clear`. Entries
 * before the newest one on the branch are dropped from the LLM context. Data: `{ at }`.
 */
export const CLEAR_ENTRY_TYPE = "spirits_clear";

/**
 * spirits-owned session entry the fit gate writes between two compactions of one input.
 *
 * pi refuses a compaction whose newest branch record is a compaction, which is what makes a
 * boundary-taken-over conversation impossible to shrink a second time. This entry carries no context
 * — the model never sees a custom entry it has no renderer for — so it moves the branch tail off the
 * compaction record without changing what the next request sends (design Decision D6 of
 * choose-clear-or-compact-on-role-switch). Data: `{ at }`.
 */
export const FIT_SECOND_PASS_ENTRY_TYPE = "spirits_fit_second_pass";

/**
 * Extension status key holding the role badge, the first half of the managed route's footer line.
 *
 * The footer sorts extension statuses by key, so this key is the shorter prefix of
 * {@link ROLE_MODEL_STATUS_KEY}: the role always comes first and the model that answers after it, which
 * is the order the two read as one sentence.
 */
export const ROLE_STATUS_KEY = "spirits";

/**
 * Extension status key holding the physical model that answers, drawn after {@link ROLE_STATUS_KEY}.
 *
 * It is a key of its own so a footer that refuses one write still gets the other, and so the role stays
 * readable when there is no model to name.
 */
export const ROLE_MODEL_STATUS_KEY = "spirits-model";

/**
 * Word the badge shows while the session runs on a physical model, so the routing is not in force.
 *
 * The alternative — drawing nothing — reads as "spirits is not running" rather than as a fact about the
 * session's model, and the host's own stats line already names the physical model and its level, so the
 * badge adds no model here.
 */
export const ROLE_BADGE_OFF = "off";

/**
 * Word the badge shows when the routing is in force and no role resolves to a model at all, which is the
 * one state where the routing cannot answer whatever it is asked.
 */
export const ROLE_BADGE_NONE = "!";

/**
 * Maximum length of the answering model on the footer's status line. Unit: characters.
 *
 * The footer joins every extension's status onto one line and truncates its tail, so a long reference
 * would eat the space of the other extensions and of the model display itself. The provider is dropped
 * first, and an id past this length becomes its first {@link ROLE_MODEL_ELLIPSIS_AFTER} characters plus
 * the ellipsis, which keeps the whole display at 24.
 */
export const ROLE_MODEL_DISPLAY_MAX_LENGTH = 24;

/** Characters kept from an over-long model id before the ellipsis. Unit: characters. */
export const ROLE_MODEL_ELLIPSIS_AFTER = ROLE_MODEL_DISPLAY_MAX_LENGTH - 1;

/** Prefix of the skill commands the `input` event reports before pi expands them. */
export const SKILL_COMMAND_PREFIX = "/skill:";

/**
 * One workflow step: the work interval a starter slash command opens, with the role and the run it
 * keeps. `defaultRole` is absent when the step follows the session lock, which is the case for every
 * step but the two report skills. `continuing` keeps the step in effect after its run settles, so an
 * answer to the step's question runs on the same role (design Decision 2).
 *
 * The list is the single source, mirrored by `test/constants-steps.test.ts` against the table in the
 * `dual-model-routing` spec.
 */
export interface StepDefinition {
	/** Step name, the key of `models.steps.<name>` and the word `/spirits-role <step> …` takes. */
	name: string;
	/** Slash commands that start the step, in the spelling the user types. */
	starters: readonly string[];
	/** Role the step takes when `models.steps.<name>.role` is unset. Absent means "follow the lock". */
	defaultRole?: string;
	/** True when the step outlives its run and takes the following idle inputs too. */
	continuing: boolean;
}

/** Name of the propose step, shared with the intent prompt that follows its runs. */
export const STEP_NAME_OPSX_PROPOSE = "opsx-propose";

/**
 * Name of the apply step, shared with `/spirits-apply`.
 *
 * The chunked command opens no step of its own: every chunk starts with a starter appended to this
 * step's row below, so `/spirits-role opsx-apply …` decides the role and the thinking level of a chunk
 * run exactly as it does for the plain `/opsx-apply` (design Decision 2).
 */
export const STEP_NAME_OPSX_APPLY = "opsx-apply";

/**
 * The two verifying steps, named once for the layers that key behaviour off them: `verify/register.ts`
 * opens the saving window from either, and the auto-save and the prompt section read the deep one.
 */
export const STEP_NAME_OPSX_VERIFY = "opsx-verify";
export const STEP_NAME_VERIFY_DEEP = "sprt-opsx-verify-deep";

/**
 * The review step, named once for the two places that key off it: its own entry below and the run-end
 * write of `review.html` (`harness/review/html.ts`), which writes only for a run this step opened.
 */
export const REVIEW_STEP_NAME = "sprt-opsx-review-change";

/** The workflow steps spirits routes, in the order the settings list shows them. */
export const STEP_DEFINITIONS: readonly StepDefinition[] = [
	{ name: STEP_NAME_OPSX_PROPOSE, starters: [`/${STEP_NAME_OPSX_PROPOSE}`, "/skill:openspec-propose"], continuing: true },
	{ name: "opsx-new", starters: ["/opsx-new", "/skill:openspec-new-change"], continuing: true },
	{ name: "opsx-continue", starters: ["/opsx-continue", "/skill:openspec-continue-change"], continuing: true },
	{ name: "opsx-ff", starters: ["/opsx-ff", "/skill:openspec-ff-change"], continuing: true },
	{
		name: STEP_NAME_OPSX_APPLY,
		// `/skill:sprt-opsx-apply` goes last and never first: `openspecPromptSources()` reads the **first**
		// skill starter as the body of the supplied prompt template, so a leading entry would swap the
		// text `/opsx-apply` shows (design Decision 2, `test/constants-steps.test.ts`).
		starters: ["/opsx-apply", "/skill:openspec-apply-change", "/skill:sprt-opsx-apply"],
		continuing: true,
	},
	{
		name: STEP_NAME_OPSX_VERIFY,
		starters: [`/${STEP_NAME_OPSX_VERIFY}`, "/skill:openspec-verify-change"],
		continuing: true,
	},
	{ name: "opsx-archive", starters: ["/opsx-archive", "/skill:openspec-archive-change"], continuing: true },
	{ name: "opsx-bulk-archive", starters: ["/opsx-bulk-archive", "/skill:openspec-bulk-archive-change"], continuing: true },
	{ name: "opsx-sync", starters: ["/opsx-sync", "/skill:openspec-sync-specs"], continuing: true },
	{ name: "opsx-update", starters: ["/opsx-update", "/skill:openspec-update-change"], continuing: true },
	{ name: "opsx-explore", starters: ["/opsx-explore", "/skill:openspec-explore"], continuing: true },
	{ name: "opsx-onboard", starters: ["/opsx-onboard", "/skill:openspec-onboard"], continuing: true },
	{
		name: REVIEW_STEP_NAME,
		starters: [`/skill:${REVIEW_STEP_NAME}`],
		defaultRole: MODEL_ROLE_STRONG,
		continuing: false,
	},
	{
		name: STEP_NAME_VERIFY_DEEP,
		starters: [`/skill:${STEP_NAME_VERIFY_DEEP}`],
		defaultRole: MODEL_ROLE_STRONG,
		continuing: false,
	},
	{ name: "sprt-architecture-guards", starters: ["/skill:sprt-architecture-guards"], continuing: true },
];

/**
 * How long the confirmation before a step's start waits for the user, and how much earlier the timer
 * that decides a timeout fires. Unit: milliseconds.
 *
 * pi's own countdown closes the dialog no earlier than its `timeout`, so spirits runs a timer of its own
 * {@link STEP_CONFIRM_TIMEOUT_SLACK_MS} ahead and reads a dialog that closes after that as the wait
 * running out, and one that closed before it as the user pressing Esc — the host returns `undefined` for
 * both. The slack is far wider than a keystroke can land, so the boundary is the timer, not the race.
 */
export const STEP_CONFIRM_TIMEOUT_MS = 10_000;
export const STEP_CONFIRM_TIMEOUT_SLACK_MS = 100;

/** The two answers the step-start confirmation offers, in the words the dialog shows. */
export const STEP_CONFIRM_CONTINUE = "continue";
export const STEP_CONFIRM_CANCEL = "cancel";

/**
 * The `input` event's source word for a line typed at the terminal.
 *
 * The other two sources are a session driven over RPC and a line another extension sent, and neither has a
 * person who can be asked, so this is the one source the confirmation is asked under — the host's own union,
 * spelled once here.
 */
export const INPUT_SOURCE_INTERACTIVE = "interactive";

/**
 * The `input` event's source word for a line another extension sent.
 *
 * Nobody typed it and the sending extension cannot answer a refusal, so the fit gate never judges
 * one. The host's own union (`InputSource`), spelled once here.
 */
export const INPUT_SOURCE_EXTENSION: InputSource = "extension";

/**
 * The `SlashCommandInfo` source word for a command an extension registered.
 *
 * A different fact from {@link INPUT_SOURCE_EXTENSION} even though both spell `extension`: this one
 * says who supplied a command, that one who typed a line, and the host checks each against its own
 * union (`SlashCommandSource` and `InputSource`), so neither may absorb the other (design D3).
 */
export const COMMAND_SOURCE_EXTENSION: SlashCommandSource = "extension";

/**
 * Prefix that sends an input line to the shell instead of a model.
 *
 * The terminal intercepts it before the `input` event; an RPC client can still deliver such a line,
 * and classifying it would need the host's own escaping rules, so the gate stays out of it (fail
 * open, design Decision D7 of the fit-gate change).
 */
export const SHELL_INPUT_PREFIX = "!";

/**
 * pi's compaction settings, keyed the way the settings file nests them.
 *
 * The fit gate reads the same numbers pi's own threshold check resolves — reserve, keep, and the
 * per-model overrides — because a second default of its own would drift from pi on the next host
 * bump (design Decision D2 of the fit-gate change). The fallback values come from the host's
 * exported `DEFAULT_COMPACTION_SETTINGS`, not from these keys.
 */
export const SETTINGS_KEY_COMPACTION = "compaction";

/** Settings key under {@link SETTINGS_KEY_COMPACTION} holding the per-model override table. */
export const SETTINGS_KEY_COMPACTION_MODEL_OVERRIDES = "modelOverrides";

/** Settings key holding the tokens pi keeps free below the window, ordinary or per-model. */
export const SETTINGS_KEY_COMPACTION_RESERVE_TOKENS = "reserveTokens";

/** Settings key holding the tokens pi keeps recent in a compaction, ordinary or per-model. */
export const SETTINGS_KEY_COMPACTION_KEEP_RECENT_TOKENS = "keepRecentTokens";

/**
 * pi's api id for virtual catalog entries. pi keeps `isVirtualModel` inside the package, so spirits
 * reads this value off `PiModel.api` to keep virtual models out of routing targets. Pinned by
 * `test/pi-runtime/virtual-model-api.test.ts`.
 */
export const PI_VIRTUAL_MODEL_API = "pi-virtual";

/** Notification suppressed after the first one in a run: a configured strong model cannot be used. */
export const NOTIFY_KEY_STRONG_UNUSABLE = "routing-strong-unusable";

/** Notification suppressed after the first one in a run: the configured normal model cannot be used. */
export const NOTIFY_KEY_NORMAL_UNUSABLE = "routing-normal-unusable";

/** Notification suppressed after the first one in a run: normal fell back to the previous model. */
export const NOTIFY_KEY_PREVIOUS_FALLBACK = "routing-previous-fallback";

/**
 * The fit gate's refusal wording (design Decision D6 of the fit-gate change).
 *
 * One notice per blocked decision, naming the target, its window, the reserve-inclusive threshold,
 * the measured conversation, and pi's keep. The cause line is one of {@link FIT_BLOCK_CAUSES}.
 */
export const FIT_BLOCK_CAUSES = {
	/** The ahead compaction finished and the conversation is still past the threshold. */
	stillOver: "still past the threshold after compaction",
	/** The ahead compaction reported a failure; the gate appends the host's own message. */
	compactionFailed: "the ahead compaction did not complete",
	/** The ahead compaction was cancelled (Esc, the same path as `/compact`). */
	cancelled: "the ahead compaction was cancelled",
	/** pi's automatic compaction is switched off, so the gate compacted nothing (Decision D8). */
	compactionDisabled: "automatic compaction is disabled, so nothing was compacted",
	/** The user chose not to send at the confirmation; Esc counts as that choice (Decision D8). */
	userDeclined: "you chose not to send",
} as const;

/**
 * How many compactions one over-threshold input may cost.
 *
 * Two, and the second only where the first was the conversation boundary's takeover: an ordinary
 * summary that still does not fit has nothing left that another summary would do differently, and a
 * third call would only ask pi for the refusal it already gave (design Decision D6).
 */
export const FIT_MAX_COMPACTIONS = 2;

/** Which {@link FIT_BLOCK_CAUSES} line a blocked decision reports. */
export type FitBlockCause = (typeof FIT_BLOCK_CAUSES)[keyof typeof FIT_BLOCK_CAUSES];

/** Everything the fit gate's refusal names, already read as numbers and a model key. */
export interface FitBlockNoticeFields {
	/** The model that would have answered, in `provider/id` spelling. */
	model: string;
	/** That model's context window, in tokens. */
	contextWindow: number;
	/** The reserve-inclusive threshold it is measured against, in tokens. */
	threshold: number;
	/** The measured conversation including the received text, in estimated tokens. */
	estimate: number;
	/** pi's `compaction.keepRecentTokens` resolved for the target, in tokens. */
	keepRecentTokens: number;
	/** Why this decision refused. */
	cause: FitBlockCause;
	/** The host's own failure line, appended only when a compaction failed. */
	detail?: string;
	/** True on a path where the editor restore is not guaranteed, which the notice must say. */
	restoreUncertain: boolean;
}

/**
 * Build the one notice a blocked request gets.
 *
 * The wording lives here so the numbers can never be shown in one place and hidden in another: a
 * user has to be able to compare the estimate against the threshold without opening a settings file
 * (spec `dual-model-routing` / 送らないことを選んだ理由を出す).
 */
export function fitBlockNotice(fields: FitBlockNoticeFields): string {
	const parts = [
		`not sent: estimated ${fields.estimate} tokens exceeds the fit threshold ${fields.threshold}`,
		`(context window ${fields.contextWindow} minus reserve ${fields.contextWindow - fields.threshold}) of ${fields.model}`,
		`${fields.cause}.`,
	];
	if (fields.detail) parts.push(` ${fields.detail}.`);
	parts.push(` pi keeps the most recent ${fields.keepRecentTokens} tokens of a compaction.`);
	if (fields.restoreUncertain) parts.push(" the typed text may not come back to the input field.");
	return parts.join(" ");
}

/**
 * The three answers the fit gate's confirmation offers, in the words the dialog shows.
 *
 * The dialog's order is the gate's decision (a step-starting input leads with clear, any other input
 * with compact, design Decision D4 of the choose-clear-or-compact change); these hold only the words.
 * When pi's automatic compaction is disabled the compact answer is not offered at all, and when the
 * conversation-boundary contract is not wired the clear answer is not offered either (design
 * Decision D5).
 */
export const FIT_CONFIRM_CLEAR = "clear";
export const FIT_CONFIRM_COMPACT = "compact";
export const FIT_CONFIRM_DONT_SEND = "don't send";

/** Everything the fit gate's confirmation shows, already read as numbers and a model key. */
export interface FitConfirmFields {
	/** The model that would have answered, in `provider/id` spelling. */
	model: string;
	/** The reserve-inclusive threshold it is measured against, in tokens. */
	threshold: number;
	/** The measured conversation including the received text, in estimated tokens. */
	estimate: number;
	/** True when pi's automatic compaction is switched off, which removes the compact answer. */
	compactionDisabled: boolean;
	/** True when the conversation boundary is not wired, which removes the clear answer. */
	clearUnavailable: boolean;
}

/**
 * Build the confirmation a terminal input past the fit threshold gets before anything is sent.
 *
 * The dialog names the model that would answer, the threshold, and the measured conversation, so the
 * choice is made on the same numbers a refusal would name (spec `dual-model-routing` /
 * 収容量超過のときに端末で clear・圧縮・送らないの選択を出す). The sentence offers exactly the answers
 * the gate can honor: with automatic compaction off it says so, because that is why no compact answer
 * is offered, and with no conversation boundary wired the clear answer is off the dialog whatever
 * the compaction switch says, so the sentence never urges it (design Decision D5). The model key is
 * external text, so it passes through {@link escapeTerminalControlChars} like every other path that
 * shows it.
 */
export function fitConfirmQuestion(fields: FitConfirmFields): string {
	const measured =
		`spirits/auto: the conversation is measured at ${fields.estimate} tokens, past the fit threshold ` +
		`${fields.threshold} of ${escapeTerminalControlChars(fields.model)}. `;
	if (fields.compactionDisabled) {
		const why = `${measured}Automatic compaction is disabled, so nothing can be compacted`;
		return fields.clearUnavailable
			? `${why}. The only answer is not to send.`
			: `${why}. Clear the conversation, or do not send?`;
	}
	return fields.clearUnavailable
		? `${measured}Compact it, or do not send?`
		: `${measured}Clear the conversation, compact it, or do not send?`;
}

/**
 * The notice for an input that arrived while the fit gate holds the conversation — waiting on the
 * confirmation or running the ahead compaction, the same words either way, and no second in-flight
 * flag to tell them apart (design Decision D7 of the choose-clear-or-compact change).
 *
 * One per rejected input; the text goes back to the editor by append, so a queue typed during the
 * wait survives whole (design Decision D10 of the fit-gate change).
 */
export const FIT_GATE_INFLIGHT_NOTICE =
	"spirits/auto is checking the conversation before the next request; this input was not sent.";

/** Days a non-current bundled version directory is kept before cleanup. Unit: days. */
export const BUNDLED_SKILLS_STALE_AFTER_DAYS = 7;

// ---------------------------------------------------------------------------
// Managed Pi experimental route (`spirits managed-pi`)
// ---------------------------------------------------------------------------

/** Managed root under `~/.spirits`; deliberately separate from bin/ and agent/. */
export const MANAGED_PI_ROOT_NAME = "managed-pi";

/** Isolated agent directory under the managed root (`<managed root>/agent`). */
export const MANAGED_PI_AGENT_DIR_NAME = "agent";

/** Release set directory under the managed root. */
export const MANAGED_PI_RELEASES_DIR_NAME = "releases";

/** Symlink under the managed root that points at the current verified set. */
export const MANAGED_PI_CURRENT_LINK_NAME = "current";

/** Only platform the managed route ships for. */
export const MANAGED_PI_PLATFORM = "linux-x64";

/**
 * The Pi host this build is pinned to, and the Bun runtime that ships in the same set.
 * Updating a host version means editing this object and nothing else, and the steps in
 * `docs/spirits-host-upgrade.md` (type mirror check, npm tree build, manifest rebuild,
 * official-mode compatibility run) all key off it.
 *
 * The host artifact and the Bun tarball are built by the release — the Pi member is the npm
 * dependency tree of {@link version}, and the Bun member is the pinned runtime tarball — so their
 * URLs and SHA256s are properties of the release build and live in the release manifest, not here.
 * `firstSupportedManifest()` takes them as parameters, and the manifest is their trust root, the
 * same way the extension bundle's SHA256 already is (design D1 of `run-pi-from-npm-on-bundled-bun`).
 * The Bun version and npm package stay here because they are source facts the release build reads.
 */
export const PINNED_PI = {
	/** Host version the managed set installs. */
	version: "1.10.0",
	/** Bun runtime version the managed set installs (the npm-distributed build named below). */
	bunVersion: "1.5.0",
	/** npm package carrying the Bun build for {@link MANAGED_PI_PLATFORM}. */
	bunNpmPackage: "@oven/bun-linux-x64",
} as const;

/**
 * Set id of the managed set this build installs. The Pi member is the npm tree, so the id differs
 * from the compiled-binary set id a launcher built before this change installed; a compiled launcher
 * treats any other id as not installed and re-resolves the manifest from its own release (design D5).
 */
export function managedSetId(): string {
	return `pi-npm-${PINNED_PI.version}`;
}

/** Pinned Pi version, kept as a name for the manifest and the build scripts. */
export const MANAGED_PI_FIRST_PI_VERSION = PINNED_PI.version;

/** Release asset name of the Pi npm tree tarball (`pi/package.json`, `pi/pi`, `pi/node_modules/`). */
export const MANAGED_PI_PI_ASSET_NAME = "pi-node-modules.tar.gz";

/** Release asset name of the bundled Bun tarball, served beside the Pi tarball. */
export const MANAGED_PI_BUN_ASSET_NAME = "bun.tgz";

/** Suffix of the `.sha256` sidecar the release attaches beside each tarball. */
export const MANAGED_PI_SHA256_SUFFIX = ".sha256";

/** Extension bundle release asset name. */
export const MANAGED_PI_EXTENSION_ASSET_NAME = "spirits-managed-pi-extension.js";

/**
 * Pi tree directory name inside a release set. Holds the npm tree (`node_modules/`) and the two files
 * a launcher built before the npm tree touched (`package.json`, `pi`) (design D2).
 */
export const MANAGED_PI_SET_PI_DIR_NAME = "pi";

/** Extension bundle file name inside a release set. */
export const MANAGED_PI_SET_EXTENSION_NAME = "spirits-extension.js";

/** Manifest file name inside a release set. */
export const MANAGED_PI_SET_MANIFEST_NAME = "manifest.json";

/** Verification state file name inside a release set. */
export const MANAGED_PI_SET_INSTALLED_STATE_NAME = "installed.json";

/** Bundled Bun executable file name inside a release set. */
export const MANAGED_PI_SET_BUN_NAME = "bun";

/** Path of the executable inside the pinned Bun npm tarball, relative to its extraction root. */
export const MANAGED_PI_BUN_TARBALL_EXECUTABLE = ["package", "bin", "bun"] as const;

/**
 * Empty config file placed in the set and passed to the bundled Bun with `--config`, so the user's
 * project `bunfig.toml` never reaches the Pi process (design D2 of `run-pi-from-npm-on-bundled-bun`).
 */
export const MANAGED_PI_SET_BUNFIG_NAME = "bunfig.toml";

/** The empty content of {@link MANAGED_PI_SET_BUNFIG_NAME}; shared by install and release generation. */
export const MANAGED_PI_SET_BUNFIG_CONTENT = "";

/** Manifest release asset name. */
export const MANAGED_PI_MANIFEST_ASSET_NAME = "spirits-managed-pi-manifest.json";

/** Prefix of the temporary directory inside the managed root. Reuses the self-update contract. */
export const MANAGED_PI_TEMP_DIR_PREFIX = ".spirits-tmp-";

/** Environment variable the official Pi reads for the agent directory after the overlay rename. */
export const ENV_MANAGED_AGENT_DIR = "SPIRITS_CODING_AGENT_DIR";

/** Old agent-dir name that must not select the managed route's data. */
export const ENV_OLD_AGENT_DIR = "PI_CODING_AGENT_DIR";

/**
 * Host launch flag that names the agent directory (`pi --agent-dir <dir>`, added in Pi 1.7.0).
 *
 * The host applies it by setting {@link ENV_MANAGED_AGENT_DIR}, so it beats the environment. The
 * default route reads it with the host's own rule to pick the directory to back up
 * (`managed-pi/agent-dir-arg.ts`) and passes it through unchanged; the isolated route refuses it
 * (`managed-pi/agent-dir.ts`).
 */
export const AGENT_DIR_ARG = "--agent-dir";

/** Session directory name under the isolated agent dir. */
export const MANAGED_PI_SESSION_DIR_NAME = "sessions";

/** Environment variable pi reads for the session directory (derived from the app name). */
export const ENV_MANAGED_SESSION_DIR = "SPIRITS_CODING_AGENT_SESSION_DIR";

/** Old session-dir name that must not redirect managed sessions outside the isolated agent dir. */
export const ENV_OLD_SESSION_DIR = "PI_CODING_AGENT_SESSION_DIR";

/**
 * App-name and config-dir variables a fork-route install may have left in the environment. The
 * official Pi reads neither (its identity comes from `piConfig` in the package.json beside the
 * executable), so they are dropped from the child environment rather than pinned: leaving a
 * fork-era value there would describe a knob the managed route does not have.
 */
export const ENV_OLD_APP_NAME = "PI_APP_NAME";
export const ENV_OLD_CONFIG_DIR = "PI_CONFIG_DIR";

/** Pi's package-dir override; the wrapper pins it to the managed package. */
export const ENV_PACKAGE_DIR = "PI_PACKAGE_DIR";

/** Base URLs for the managed manifest; fixtures override them through the existing release URL vars. */
export const ENV_MANAGED_PI_MANIFEST_URL = "SPIRITS_MANAGED_PI_MANIFEST_URL";

// ---------------------------------------------------------------------------
// Default route (`spirits` starting managed) and the first-launch agent backup
// ---------------------------------------------------------------------------

/**
 * Environment variable that used to select the launch route. Only `fork` is read, and only to refuse:
 * a release that still carries it in the environment is a release that expects an embedded Pi, and
 * silently starting the host instead would hide that.
 */
export const ENV_ROUTE = "SPIRITS_ROUTE";

/** Value of {@link ENV_ROUTE} that refuses the launch (see `forkRouteRefusal`). */
export const ROUTE_FORK_VALUE = "fork";

/** Backups root under `$HOME` (`~/.spirits/backups`), beside `bin`, `agent`, and `managed-pi`. */
export const SPIRITS_BACKUPS_DIR_NAME = "backups";

/** Prefix of one agent backup directory inside the backups root (`agent-<UTC time>`). */
export const AGENT_BACKUP_DIR_PREFIX = "agent-";

/** Suffix of the directory a backup is copied into before it is renamed to its final name. */
export const AGENT_BACKUP_TEMP_SUFFIX = ".partial";

/** Record in the managed root that the first-launch agent backup was taken. */
export const AGENT_BACKUP_STATE_FILE_NAME = "agent-backup.json";

/** Repair command shown whenever managed assets are missing, corrupt, or failed to download. */
export const MANAGED_PI_REPAIR_COMMAND = "spirits managed-pi repair";

/** Install command shown when the managed set is absent. */
export const MANAGED_PI_INSTALL_COMMAND = "spirits managed-pi install";

/** Command that updates the pinned host and the spirits extension bundle. */
export const MANAGED_PI_UPDATE_COMMAND = "spirits managed-pi update";

/**
 * Why a host `update` cannot be spelled through the launcher, shown to the operator.
 *
 * Measured on the pinned host: `spirits -- update --extensions` reaches the host as
 * `-e <bundle> update --extensions`, where `update` is a prompt message and `--extensions` an
 * unknown option. The host dispatches `update` only when it is its first argument.
 */
export const HOST_UPDATE_PASSTHROUGH_WARNING =
	'The host reads "update" only as its own first argument, so "spirits -- update ..." is a prompt to the model, not a host command.';

/** Tag of the last commit that still contained the Pi fork, and the source of a rollback build. */
export const FORK_FINAL_TAG_NAME = "spirits-fork-final";

/** Document that carries the full host-version upgrade and rollback steps. */
export const HOST_UPGRADE_DOC_PATH = "docs/spirits-host-upgrade.md";

/**
 * The two lines that get a user back to a previous spirits binary, shown with every managed failure.
 *
 * A repair command alone is no help when the network is unreachable, so the way back is always
 * stated: move the install directory aside and restore a saved binary, or rebuild one from the
 * fork final tag. The long form lives in {@link HOST_UPGRADE_DOC_PATH}.
 */
export const MANAGED_PI_ROLLBACK_HINT = `Rollback: move "$HOME/${SPIRITS_CONFIG_DIR_NAME}/bin" aside and restore a saved \`spirits\` binary, or rebuild it from the ${FORK_FINAL_TAG_NAME} tag. Steps: ${HOST_UPGRADE_DOC_PATH}`;

/**
 * Summary a cleared conversation writes when the extension takes a compaction over. It names what
 * happened and carries none of the cleared conversation, which is the point of the interception.
 */
export const CLEAR_COMPACTION_SUMMARY =
	"Conversation cleared by /spirits-clear. Everything before that boundary is out of context and is not summarized here.";

// ---------------------------------------------------------------------------
// Verification report saving (`spirits_verify_report_save`)
// ---------------------------------------------------------------------------

/**
 * Tool that receives the body of a finished verification report and saves it under the verified
 * change's directory. The model passes only the body; the change, the directory, and the file name
 * are spirits' to decide (`verify/report-name.ts`, `verify/change-root.ts`).
 */
export const TOOL_NAME_VERIFY_REPORT_SAVE = "spirits_verify_report_save";

/**
 * Report series prefix per verifying step. A step absent from this table reports nothing: the
 * archive-time evidence of the other steps is out of scope for this change.
 *
 * `d-verify` is the historical deep-verify spelling already present in archived changes, so the new
 * saves line up with it instead of inventing `deep-verify`.
 */
export const VERIFY_REPORT_PREFIXES: Readonly<Record<string, string>> = {
	[STEP_NAME_OPSX_VERIFY]: "verify",
	[STEP_NAME_VERIFY_DEEP]: "d-verify",
};

/**
 * The report series the auto-save writes: the deep verification's, and only that one.
 *
 * The default verification keeps its nudge rule untouched (spec `verification-report-saving` /
 * 既定の検証では自動保存しない), so the auto-save is keyed on this series rather than on "any open
 * verification".
 */
export const VERIFY_REPORT_AUTO_SAVE_PREFIX = VERIFY_REPORT_PREFIXES[STEP_NAME_VERIFY_DEEP];

/**
 * Highest sequence number the report series reaches. Unit: files.
 *
 * A change is verified a handful of times over its life; the archived changes under
 * `openspec/changes/archive/` top out at five. 999 keeps the name three digits wide forever and is
 * a refusal, not a wrap, if anything ever reaches it.
 */
export const VERIFY_REPORT_NUMBER_MAX = 999;

/**
 *
 * How many times a save re-numbers when the final name is taken between numbering and linking.
 * Unit: attempts.
 *
 * The window is between the directory read and the exclusive `link`. A retry never retakes a number
 * this call already lost (`report-name.ts`'s floor), so `W` sessions saving one change at the same
 * instant settle in at most `W` attempts and this bound is how many of them are withstood before the
 * save is refused with a reason. Eight simultaneous writers is measured (`d-verify3`);
 * thirty-two stands for far more sessions verifying one change in the same instant than exist, and
 * the refusal is loud while the write over another session's report never happens. The name names the
 * operation: the final name is taken by `link`, never by `rename` (design Decision 5 of the
 * report-saving change, design Decision 17 of this one).
 */
export const VERIFY_REPORT_LINK_RETRY_MAX = 32;

/**
 * The program name every spirits layer runs to ask the openspec CLI about changes.
 *
 * Named once here because more than one layer runs it — the change-name completion lists changes with it,
 * the intent transcript asks where one lives, and the verify layer's own runner is what both of those
 * reach — and a layer that kept its own spelling would be the one reported as "not installed" after the
 * program is renamed (d-verify1 W-2, and d-verify2 G-1 for the runner, which is where a rename actually
 * takes effect).
 */
export const OPENSPEC_CLI_NAME = "openspec";

/**
 * How long an `openspec` CLI call may run before spirits gives up on it. Unit: milliseconds.
 *
 * The CLI resolves a plan directory against the local filesystem; a run past this long is a hung
 * process, not a slow disk, and the input handler and the tool call must not wait on it.
 */
export const OPENSPEC_CLI_TIMEOUT_MS = 15_000;

/**
 * Prefix of the same-directory temporary file a report is written into before it is linked to its
 * final name. Must not match any report series (pinned by `test/constants-verify-report.test.ts`),
 * or a half-written file would be counted by the numbering.
 */
export const VERIFY_REPORT_TEMP_PREFIX = ".spirits-verify-report-";

/** customType of the `custom_message` the save nudge carries on the `agent_before_settle` boundary. */
export const VERIFY_NUDGE_CUSTOM_TYPE = "spirits_verify_report_nudge";

/**
 * The one nudge a verify run gets when it settles without saving.
 *
 * It says the report must be saved, and it also says the model may answer "the verification did not
 * finish" instead of inventing a report — the step can end while it is still waiting for the user
 * (design Decision 8 of the report-saving change).
 */
export const VERIFY_REPORT_NUDGE_MESSAGE =
	"spirits: the verification report for this step has not been saved. Call spirits_verify_report_save with the final report body now. If the verification did not actually finish, say that instead of writing a report; do not invent one.";

/** The notice after the nudge also ended without a save (interactive modes). */
export const VERIFY_REPORT_UNSAVED_NOTICE =
	"spirits: the verification report was not saved; treat this verification as incomplete (nothing was written as evidence).";

/**
 * The same fact for `print` / `json`, where the host delivers no extension notice and the run is
 * nobody's to answer. Written to stderr so stdout's text and the JSON event stream keep their shape.
 */
export const VERIFY_REPORT_UNSAVED_STDERR_NOTICE =
	"spirits: verification report not saved; the verification is incomplete.";

/**
 * The notice that spirits saved a deep verification's report by itself (interactive modes).
 *
 * The auto-save is the report's only route to disk when the model never called the save tool, so the
 * notice names the destination (spec `verification-report-saving` / 自動保存は保存先を 1 回伝える) and
 * nothing else: the body is the run's own answer, already on screen, and no note is added to it. The
 * path is composed from the resolver's output, so it rides the display escaped like every other name
 * here (d-verify2 C-6).
 */
export function verifyReportAutoSavedNotice(path: string): string {
	return `spirits: the verification report was saved automatically to ${escapeTerminalControlChars(path)}.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSavedStderrNotice(path: string): string {
	return `spirits: verification report saved automatically to ${escapeTerminalControlChars(path)}.`;
}

/**
 * The notice that the auto-save could not write the report (interactive modes).
 *
 * It says the report is not on disk and that the save tool is still callable, because the model's own
 * save is the route that fills this in (spec `verification-report-saving` /
 * 自動保存できなかったレポートはモデルの保存で埋める). It never claims a save happened.
 */
export function verifyReportAutoSaveFailedNotice(reason: string): string {
	return `spirits: the verification report was not saved automatically (${escapeTerminalControlChars(
		reason,
	)}); the report is not on disk, and spirits_verify_report_save is still callable.`;
}

/** The same failure for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSaveFailedStderrNotice(reason: string): string {
	return `spirits: verification report not saved automatically (${escapeTerminalControlChars(
		reason,
	)}); it is not on disk, and spirits_verify_report_save is still callable.`;
}

/**
 * The directory under the spirits agent directory that takes a report the change directory refused.
 *
 * A deep verification's report is evidence, and the change directory is its home, but a change that
 * cannot be written (a read-only tree, a disk that is full) must not cost the report (always-save-deep-
 * verify-report design Decision 15). This directory is outside every change, so a report filed there is
 * never read as a change's own artifact, and its path is in the notice that announces it.
 */
export const VERIFY_REPORT_FALLBACK_DIR_NAME = "verify-reports";

/**
 * The notice that a report was filed outside the change, with why the change could not hold it
 * (interactive modes).
 */
export function verifyReportAutoSaveFallbackNotice(path: string, reason: string): string {
	return `spirits: the change could not hold the verification report (${escapeTerminalControlChars(
		reason,
	)}); it was saved to ${escapeTerminalControlChars(path)} outside the change.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSaveFallbackStderrNotice(path: string, reason: string): string {
	return `spirits: change could not hold verification report (${escapeTerminalControlChars(
		reason,
	)}); saved to ${escapeTerminalControlChars(path)} outside the change.`;
}

/**
 * The notice that the report on disk came from a run the user stopped (interactive modes).
 *
 * The file holds the run's answer as it was; only the notice carries that it is partial, so a report is
 * never edited into something the model never said (spec `verification-report-saving` /
 * 中断した run のレポートも残す).
 */
export function verifyReportAutoSaveInterruptedNotice(path: string): string {
	return `spirits: the verification run was interrupted; its report was saved to ${escapeTerminalControlChars(
		path,
	)}.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSaveInterruptedStderrNotice(path: string): string {
	return `spirits: verification run interrupted; report saved to ${escapeTerminalControlChars(path)}.`;
}

/**
 * The notice that the report on disk came from a run that **did not complete** for a reason other than
 * a stop: the host reports its outcome as an error, which is what a deep verification whose provider
 * retries were exhausted looks like (d-verify3 W-2, `evidence/tmux/ctrlc2.json` s1).
 *
 * Like the interrupted notice, the word belongs to the announcement alone and the file holds the body
 * the run left behind. It says "the version it reached" because the verification is expected to be
 * finished by the run that continues it (design Decision 17).
 */
export function verifyReportAutoSaveIncompleteNotice(path: string): string {
	return `spirits: the verification run did not complete; the version it reached was saved to ${escapeTerminalControlChars(
		path,
	)}.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSaveIncompleteStderrNotice(path: string): string {
	return `spirits: verification run did not complete; the version it reached was saved to ${escapeTerminalControlChars(
		path,
	)}.`;
}

/**
 * The session record a deep verification leaves behind when its run ended without finishing (design
 * Decision 17). Its data is `{ awaitingContinuation, changeName, series, storeId }`.
 *
 * The mark lives in the session and not only in the runtime because a `/reload` replaces the runtime
 * while the conversation stays: a continuation the record cannot speak for was lost in silence
 * (d-verify3 W-1). The newest record answers, the way `spirits_step` does — a mark that was answered
 * or closed appends `awaitingContinuation: false` so it stays answered.
 */
export const VERIFY_CONTINUATION_ENTRY_TYPE = "spirits_verify_continuation";

/**
 * The two host run outcomes that mean "the run did not finish", spelled out here because the product
 * rule is written against them (`AgentActivityOutcome` is the host's own union).
 *
 * The host sets the outcome from the final assistant message's `stopReason`, so a run whose provider
 * retries were exhausted says `error` while `agent_settled` still says `aborted: false` — the reason the
 * mark hangs on the outcome and not on the abort flag (d-verify3 W-2, design Decision 17).
 */
export const RUN_OUTCOME_ABORTED: AgentActivityOutcome = "aborted";
export const RUN_OUTCOME_ERROR: AgentActivityOutcome = "error";

/** Why a recorded waiting mark could not be taken over: it names no change to save into. */
export const VERIFY_CONTINUATION_LOST_NO_TARGET = "it names no change to save into";

/** Why a recorded waiting mark could not be taken over: it is not the deep verification's series. */
export const VERIFY_CONTINUATION_LOST_NO_SERIES = "it is not the deep verification's series";

/**
 * The notice that this runtime took over a verification waiting for its continuation (interactive
 * modes). The input that continues says nothing about the verification, so the user hears what the
 * takeover does file: not the next answer whatever it is, but a completed report, when one is written
 * (fix-deep-verify-report-window, design Decision 5).
 */
export function verifyReportContinuationRestoredNotice(changeName: string): string {
	return `spirits: the deep verification of "${escapeTerminalControlChars(
		changeName,
	)}" is still waiting for its continuation; from here only a completed report will be saved.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportContinuationRestoredStderrNotice(changeName: string): string {
	return `spirits: deep verification of "${escapeTerminalControlChars(
		changeName,
	)}" still waiting for its continuation; from here only a completed report will be saved.`;
}

/**
 * The notice that a waiting mark the session recorded could not be taken over (interactive modes).
 *
 * Losing it quietly is the failure this record exists to close: the verification would end with no
 * report and no word (design Decision 17, d-verify3 W-1).
 */
export function verifyReportContinuationLostNotice(reason: string): string {
	return `spirits: the mark waiting for the stopped verification's continuation was lost (${escapeTerminalControlChars(
		reason,
	)}); nothing more will be saved for it automatically.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportContinuationLostStderrNotice(reason: string): string {
	return `spirits: the mark waiting for the stopped verification's continuation was lost (${escapeTerminalControlChars(
		reason,
	)}); nothing more will be saved for it automatically.`;
}

/** The fallback directory's segment when a change name sanitises to nothing at all. */
export const VERIFY_REPORT_FALLBACK_UNNAMED = "unnamed";

/**
 * The longest fallback directory segment: a file system caps a name near 255 bytes, and the report's
 * own name goes inside that directory, so the segment is held well below the cap (d-verify3 W-3).
 */
export const VERIFY_REPORT_FALLBACK_NAME_MAX = 120;

/** Why a save call with no content is refused. */
export const VERIFY_REPORT_EMPTY_BODY_REASON =
	"the report body is empty; a verification report is saved with its content, not as a placeholder.";

/**
 * Why a save call is refused while no verification context is open, even while the tool is active.
 *
 * The context, not the step, is the guard (always-save-deep-verify-report design Decision 1): the
 * running step can be closed while the verification still owns a save window, and another route
 * (`--tools`, a restored session) can put this tool in the active set with no verification at all.
 */
export const VERIFY_REPORT_NOT_VERIFYING_REASON =
	"no verification is open in this session; spirits_verify_report_save saves only the report of a /opsx-verify or /skill:sprt-opsx-verify-deep that is still open.";

/** Why a save call is refused while the verified change is not yet pinned from user input. */
export const VERIFY_REPORT_UNPINNED_REASON =
	"the verified change is not pinned yet. If this verification is still open and waiting for its target, ask which change and save again after the answer; if its step has already ended, do not retry - tell the user to reopen the verification with the change named (/opsx-verify <change> or /skill:sprt-opsx-verify-deep <change>).";

/**
 * The notice for a verification whose window closed with no target pinned and nothing saved.
 *
 * Two routes get here: the deep verification does not continue, so a run that settled while still
 * asking which change closes its step, and a session on a physical model ends a verification step
 * whose run never resolved as soon as the next input arrives (design Decision 14 of the report-saving
 * change). Neither can be
 * fixed by an answer any more, so the notice says the report is not on disk and how to reopen the
 * verification with the change named.
 */
export const VERIFY_REPORT_UNPINNED_NOTICE =
	"spirits: the verification ended with no change pinned; no report was saved. Reopen it with the change named: /opsx-verify <change> or /skill:sprt-opsx-verify-deep <change>.";

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export const VERIFY_REPORT_UNPINNED_STDERR_NOTICE =
	"spirits: the verification ended with no change pinned; no report was saved (reopen it with the change named).";

/**
 * Why an omitted verification target could not be chosen: the change list held no change.
 *
 * The auto-select stops here — no pin, and no candidate is substituted for the missing one. The
 * reason rides the pin's outcome for the record; the verification stays clarifying its target.
 */
export const VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON = "the openspec CLI listed no active change to verify.";

/**
 * Terminal control characters made visible at a display boundary (d-verify2 C-6).
 *
 * Change names, candidate names, failure reasons, and CLI diagnostics are external output:
 * `openspec list --json` has been observed to carry directory names with newlines and escapes as
 * is, and raw control characters reaching a terminal can be interpreted as terminal operations
 * instead of text. The boundary escapes C0 (U+0000–U+001F), DEL (U+007F), and C1 (U+0080–U+009F)
 * into the visible `\xHH` form. `keepNewlines` keeps U+000A as line structure for a multi-line
 * body (the save failure's stderr delivery) while neutralizing every other control character.
 * The escape is idempotent: the `\xHH` text it writes contains no control character, so a second
 * pass changes nothing.
 */
export function escapeTerminalControlChars(text: string, options: { keepNewlines?: boolean } = {}): string {
	let escaped = "";
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0;
		const isControl = code <= 0x1f || code === 0x7f || (code >= 0x80 && code <= 0x9f);
		const keepNewline = options.keepNewlines === true && code === 0x0a;
		escaped += isControl && !keepNewline ? `\\x${code.toString(16).padStart(2, "0")}` : char;
	}
	return escaped;
}

/**
 * The one-time display of a verification target spirits auto-selected (interactive modes).
 *
 * The opening line omitted the name and the change set held exactly one change, so the choice was
 * made without asking; the verification and the save both run against it, and the display is what
 * lets the user see the choice instead of confirm it (spec 自動選択した場合は対象名を表示する).
 * The name is external output and rides the display escaped (d-verify2 C-6).
 */
export function verifyReportAutoSelectedNotice(name: string): string {
	return `spirits: verifying "${escapeTerminalControlChars(name)}" (auto-selected: it is the only active change); the report will be saved under it.`;
}

/** The same fact for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportAutoSelectedStderrNotice(name: string): string {
	return `spirits: verifying "${escapeTerminalControlChars(name)}" (auto-selected: it is the only active change).`;
}

/**
 * The one-time display when the change set holds several changes and the name was omitted.
 *
 * Nothing is chosen for the user here (spec 複数候補ではどれを対象にするか問い合わせる): the
 * candidates are shown, the verification starts on none of them, and the answer that names one is
 * what pins the target. Shown before the run's body starts, because a target that is not fixed must
 * not be followed by a verification of some other change.
 */
export function verifyReportCandidatesNotice(names: readonly string[]): string {
	return `spirits: which change should this verification target? The active changes are ${names
		.map((name) => `"${escapeTerminalControlChars(name)}"`)
		.join(", ")}. Name one to verify it - nothing is verified or saved until then.`;
}

/** The same choice for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportCandidatesStderrNotice(names: readonly string[]): string {
	return `spirits: no verification target; the active changes are ${names
		.map((name) => `"${escapeTerminalControlChars(name)}"`)
		.join(", ")}; name one to verify it.`;
}

/**
 * The one-time display when the target could not be resolved at all: an unreadable list, an empty
 * one, or a name the CLI does not list. No candidate is substituted (spec 解決できない対象は停止する).
 */
export function verifyReportUnresolvedNotice(reason: string): string {
	return `spirits: the verification target could not be resolved (${escapeTerminalControlChars(reason)}). Nothing is verified or saved until the target is fixed; reopen the verification with the change named.`;
}

/** The same stop for `print` / `json`, where stdout's shape must not change (stderr carries it). */
export function verifyReportUnresolvedStderrNotice(reason: string): string {
	return `spirits: the verification target could not be resolved (${escapeTerminalControlChars(reason)}); nothing was verified or saved.`;
}

/**
 * Why an explicit name did not resolve: the change list does not hold it (d-verify2 C-1). The
 * candidate is external output — a name `openspec list --json` carries, or a line the user typed —
 * and it rides the display escaped like every other name here (d-verify2 C-6).
 */
export function verifyReportNameNotListedReason(candidate: string): string {
	return `the change list does not hold the name "${escapeTerminalControlChars(candidate)}".`;
}

/**
 * Why a second save of a body that already failed is refused (design Decision 4 of the auto-select
 * change). The refusal carries the reason only: the failed body is already on screen from the first
 * attempt, so it is not printed again here.
 */
export const VERIFY_REPORT_FAILED_BODY_RETRY_REASON =
	"this report body already failed to save in this verification; nothing was written and it was not retried. Reopen the verification (/opsx-verify <change> or /skill:sprt-opsx-verify-deep <change>) to save it again, or save a different body.";

/**
 * The header of a failed save's display: the reason and the body the model prepared follow, and
 * the text never claims the report is saved (spec 保存失敗時は本文と理由を表示して終える).
 */
export const VERIFY_REPORT_SAVE_FAILED_HEADER = "the verification report was not saved.";

/** System prompt section carrying the verification target the opening line decided (design Decision 6). */
export const VERIFY_TARGET_PROMPT_SECTION = "spirits_verify_target";

/**
 * What the verify layer knows about this run's target when the prompt is built.
 *
 * `unsettled` is a target that is neither fixed nor explained: an explicit name the list does not
 * hold, an answer that matched nothing, or a step a reload restored. The stop rule still applies.
 */
export type VerifyTargetState =
	| { kind: "pinned"; name: string }
	| { kind: "candidates"; names: readonly string[] }
	| { kind: "unresolved"; reason: string }
	| { kind: "unsettled" };

/** The rule the un-fixed states carry: the section is an instruction, not a hard stop. */
const VERIFY_TARGET_STOP_RULE = "- 対象が確定するまで検証の本体を進めない。";

/**
 * The rule the fixed target carries (d-verify2 C-1): the generated verify prompt and the bundled
 * SKILL.md both let the model read the change list again, and that re-read can name a change
 * other than the pin. The section says the pin is the target and the re-read must not re-choose it.
 */
const VERIFY_TARGET_NO_RESELECT_RULE = "- 検証対象は固定済み。生成手順や取り直した一覧で対象を選び直さない。";

/** The section body for one target state: the fixed target, or the candidates / reason and the stop. */
export function verifyTargetSection(state: VerifyTargetState): string {
	const heading = "## 検証対象（この run）";
	if (state.kind === "pinned") {
		return [
			heading,
			`- 検証対象: ${state.name}`,
			"- この検証のレポートはその変更を対象とする。",
			VERIFY_TARGET_NO_RESELECT_RULE,
		].join("\n");
	}
	if (state.kind === "candidates") {
		return [heading, `- 候補: ${state.names.join("、")}`, VERIFY_TARGET_STOP_RULE].join("\n");
	}
	if (state.kind === "unresolved") {
		return [heading, `- 対象を解決できない: ${state.reason}`, VERIFY_TARGET_STOP_RULE].join("\n");
	}
	return [heading, VERIFY_TARGET_STOP_RULE].join("\n");
}

/** Why the openspec CLI could not be started at all. The tool name is named once here. */
export const OPENSPEC_CLI_UNAVAILABLE_REASON =
	"the openspec CLI could not be executed (is it installed and on PATH?).";

/** Why the openspec CLI did not answer in time. Unit: the same as {@link OPENSPEC_CLI_TIMEOUT_MS}. */
export const OPENSPEC_CLI_TIMEOUT_REASON = "the openspec CLI did not answer before the timeout.";

// ---------------------------------------------------------------------------
// Intent transcript (`opsx-propose` の意図の表示)
// ---------------------------------------------------------------------------

/**
 * Custom session entry type carrying one displayed `intent.md`. pi keeps custom entries out of the
 * LLM context, so this is display data only and never becomes a context message. Only a terminal
 * session ever carries one: the RPC, print, and json modes append nothing. Data shape:
 * `{ path, content, runId }`, where `content` is the whole file as it stood when the entry was written, so
 * a session reopened later draws the same text whatever the file has become since, and `runId` is the
 * {@link STEP_ENTRY_TYPE} record of the propose that displayed it — a match key for "already shown", never
 * drawn (design Decision 2).
 */
export const INTENT_TRANSCRIPT_ENTRY_TYPE = "spirits_intent_transcript";

// ---------------------------------------------------------------------------
// Verify report transcript (検証レポートの run 終端表示)
// ---------------------------------------------------------------------------

/**
 * Custom session entry type carrying one displayed verification report. pi keeps custom entries out of
 * the LLM context, so this is display data only and never becomes a context message. Only a terminal
 * session ever carries one: the RPC, print, and json modes append nothing.
 *
 * Data shape: `{ path, content }`. `path` is the file the model's own save wrote, `content` is that file
 * read back at the run's end, so what the screen shows is what the disk held at that moment. Nothing keys
 * the entry to a run: the record that decides whether to append is the window's save slot, which the
 * boundary that ends the run spends, so a run appends at most one and no run appends another's. An
 * auto-save, an interrupted run, and a failed save write no entry of this type, because their body is
 * already on the screen (spec `verification-report-saving` /
 * レポートを先に保存し保存済み本文をモード分担で表示する).
 */
export const VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE = "spirits_verify_report_transcript";

/**
 * The block's first line, written before the saved report's path.
 *
 * The intent display names only its file; a report needs the word too, because the block lands after a
 * run whose answer was the verification's prose and the two read alike without a label.
 */
export const VERIFY_REPORT_TRANSCRIPT_HEADING = "検証レポート";

// ---------------------------------------------------------------------------
// Intent edit HTML (`intent.html` and `/spirits-intent-apply`)
// ---------------------------------------------------------------------------

/**
 * The file the intent lives in, named once for the path match, the fallback's join, and the write.
 *
 * The intent layer matches a candidate against it and `/spirits-intent-apply` joins it onto a resolved
 * change directory, and those two readers are sibling layers — so the name is a constant, not a string each
 * of them spells (d-verify2 W-3).
 */
export const INTENT_FILE_NAME = "intent.md";

/**
 * The generated twin of `intent.md`, written next to it in the change's directory.
 *
 * It is a snapshot of the intent at generation time and not the intent itself: `intent.md` stays the
 * source of truth, and everything the browser hands back has to pass the checks in
 * `commands/intent-apply.ts` before it lands there.
 */
export const INTENT_HTML_FILE_NAME = "intent.html";

/**
 * The five headings of `intent.md`, in the order the intent skill writes them.
 *
 * They are the shape the HTML reads and the shape `/spirits-intent-apply` accepts, so the list lives
 * here rather than in either reader: the first four are the HTML's editable fields and the last one,
 * {@link INTENT_REQUEST_HEADING}, is display-only (spec `opsx-intent` / 意図編集 HTML の編集欄).
 */
export const INTENT_SECTION_HEADINGS: readonly string[] = [
	"## Anchor",
	"## In and Out of Scope",
	"## Completion Criteria",
	"## Open Questions",
	"## Original Request",
];

/** The heading of the section nobody edits: the request as it was asked ({@link INTENT_SECTION_HEADINGS}). */
export const INTENT_REQUEST_HEADING = "## Original Request";

/**
 * The label of the one field that adds to the request instead of editing it.
 *
 * `intent.md` is never edited by the browser, so a wider scope arrives as a fenced block appended
 * under the request's own text (design Decision 8), and this line names it.
 */
export const INTENT_EXTRA_REQUEST_LABEL = "追加の依頼";

/** The intent body's line ceiling: the same ceiling the intent skill, the review, and the deep verify name. */
export const INTENT_LINE_LIMIT = 60;

/** The shortest fence this change will write or read, in backticks. */
export const INTENT_FENCE_MIN = 3;

/**
 * The prefix of the revision marker line in a paste text.
 *
 * The marker is the SHA-256 of the `intent.md` as it stood when its HTML was generated, so the prefix
 * is part of the wire form `/spirits-intent-apply` parses (spec 貼り付け用の文の形).
 */
export const INTENT_APPLY_SHA_PREFIX = "sha256: ";

/** Sent once after `intent.html` is written: it carries the path of the file, in place of `{path}`. */
export const INTENT_HTML_NOTICE = "spirits: intent edit page written to {path}";

/**
 * The line appended to a notice that can point at a served page: one URL per line, in place of `{urls}`.
 *
 * It is a second line rather than a rewrite of {@link INTENT_HTML_NOTICE} and {@link INTENT_APPLY_NOTICE}, so
 * a notice the runtime is not serving keeps the words it always had.
 */
export const INTENT_HTML_URL_NOTICE = "spirits: open it from a browser at:\n{urls}";

/**
 * Default address the intent edit page is served on when `SPIRITS_INTENT_HTML_ADDRESS` is unset or unusable.
 *
 * `0.0.0.0` is every interface of the process's network namespace, which is what lets a browser on another
machine reach the page; a container sees its own interfaces, not the host's.
 */
export const DEFAULT_INTENT_HTML_ADDRESS = "0.0.0.0";

/**
 * Default port the intent edit page is served on. Set via {@link ENV_INTENT_HTML_PORT}.
 *
 * Above the privileged port range (no privileged bind), and not one of the ports a development server usually takes
 * (3000, 5173, 8080, 8000, 9229), so the README can name it.
 */
export const DEFAULT_INTENT_HTML_PORT = 4738;

/** Environment variable overriding {@link DEFAULT_INTENT_HTML_ADDRESS}. */
export const ENV_INTENT_HTML_ADDRESS = "SPIRITS_INTENT_HTML_ADDRESS";

/** Environment variable overriding {@link DEFAULT_INTENT_HTML_PORT}. */
export const ENV_INTENT_HTML_PORT = "SPIRITS_INTENT_HTML_PORT";

/**
 * Sent once per server when the page cannot be served because the address and port would not listen.
 *
 * `{address}` and `{port}` are the configured pair. The write itself has already happened, so the notice
 * sends the person to the file rather than undoing anything (spec `opsx-intent` / ポートが使われているときの配信).
 */
export const INTENT_HTML_LISTEN_FAILED_NOTICE =
	"spirits: the intent edit page is not served: {address}:{port} is already in use or cannot be listened on. The page is written to the change directory; open the file directly, or free the port and /reload.";

/** Sent when the revision marker of a pasted text does not match the `intent.md` on disk. */
export const INTENT_HTML_STALE_NOTICE =
	"spirits: this intent edit page is stale: intent.md changed since it was generated. Open the page for the current intent.md again.";

/** Sent when a pasted text is not `/spirits-intent-apply`'s own form. `{reason}` says which part. */
export const INTENT_APPLY_SHAPE_REASON =
	"spirits: this is not an intent edit payload. It has to be the text the intent edit page builds: the change name, a \"sha256: <64 hex digits>\" line, then the whole intent inside a fence.";

/** Sent when the payload names no change. */
export const INTENT_APPLY_NO_CHANGE_REASON = "spirits: the intent edit payload names no change on its first line.";

/** Sent when the revision marker line is missing, malformed, or not alone on its line. */
export const INTENT_APPLY_SHA_REASON =
	"spirits: the intent edit payload has no valid revision marker. Its second line has to be \"sha256: <64 hex digits>\" and nothing else.";

/** Sent when the payload opens no fence, closes none, or closes one shorter than its content needs. */
export const INTENT_APPLY_FENCE_REASON =
	"spirits: the intent edit payload has no whole intent inside a fence, or the fence is shorter than its content.";

/** Sent when the change resolves but holds no `intent.md` this payload could be revising. */
export const INTENT_APPLY_READ_REASON =
	"spirits: this change has no intent.md to revise, so nothing was written.";

/** Sent when the command is registered in a runtime that handed it nothing to write with. */
export const INTENT_APPLY_UNAVAILABLE_REASON =
	"spirits: /spirits-intent-apply is unavailable in this runtime: it could not be given the change resolver and the intent page builder.";

/**
 * Sent when `intent.md` would not take the write.
 *
 * It says nothing about what the file holds now, because this command opens the destination and writes it
 * in one step: an I/O failure after the open can leave the file empty or half-written (design Decision 12,
 * d-verify1 C-6). So the notice sends the person to the file rather than promising that nothing moved.
 */
export const INTENT_APPLY_WRITE_REASON =
	"spirits: intent.md could not be written. Check what intent.md holds now, and edit it directly if the text is broken.";

/** Sent when the payload's five headings are missing, repeated, or out of order. */
export const INTENT_APPLY_HEADINGS_REASON =
	"spirits: the intent edit payload does not hold the five intent headings in order (Anchor, In and Out of Scope, Completion Criteria, Open Questions, Original Request).";

/**
 * Sent when the payload's request section is not the one on disk, with at most one appended fence.
 *
 * The request is the scope's ground truth, so the check compares bytes and normalises nothing: a tab an
 * editor turned into spaces and a CR it turned into an LF are differences, and the terminal does both
 * (design Decision 8). Any words this command cannot account for produce this notice, and the only way left
 * is editing the file itself. What the file itself holds is no reason to refuse it (spec 改訂の判定,
 * d-verify3 C-1).
 */
export const INTENT_APPLY_EDIT_DIRECTLY_REASON =
	"spirits: the request section of this payload differs from intent.md, so nothing was written. The request is compared byte for byte; edit intent.md directly to change it.";

/** Sent after a successful apply. */
export const INTENT_APPLY_NOTICE =
	"spirits: intent.md rewritten, and intent.html rebuilt from it. The next step is in the input field; send it when you are ready.";

/**
 * Sent when `intent.md` was written and only the HTML regeneration failed.
 *
 * The intent is not taken back for a page that would not write (design Decision 12), so the notice has to
 * say so, and it cannot call the page stale while it does: the write opens its destination and writes it in
 * one step, so a failure can leave the previous page, an empty one, or a half-written one (design
 * Decision 9), and a change that never had a page has none at all. What `intent.html` holds, and whether it
 * holds anything, is the part this command does not promise (spec 成功時の挙動, d-verify3 S-2).
 */
export const INTENT_APPLY_HTML_FAILED_NOTICE =
	"spirits: intent.md is saved, but intent.html could not be regenerated: what that page holds now, and whether it exists at all, is not guaranteed. Edit intent.md directly, or propose again to have the page rewritten.";

/**
 * The line `/spirits-intent-apply` puts in the input field after a success, in place of `{change}`.
 *
 * It lands in the field and is never sent: the plan artifacts come after the intent, and whether to run
 * that update is the person's call (spec 成功時の挙動).
 */
export const INTENT_APPLY_NEXT_STEP =
	"/opsx-update {change} intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す";

// ---------------------------------------------------------------------------
// Review result HTML (`review.html`)
// ---------------------------------------------------------------------------

/**
 * The generated review page, written into the change directory it reviews.
 *
 * It is a copy of one run's answer, not a report file: the review skill's Markdown stays what the run
 * said, and this page is what makes that answer readable and answerable in a browser
 * (spec `opsx-review-html` / レビュー結果 HTML の作成).
 */
export const REVIEW_HTML_FILE_NAME = "review.html";

/**
 * The prefix of a saved review report: `review1.md`, `review2.md`, … beside the page it reviews.
 *
 * The review layer scans the change directory with {@link REVIEW_REPORT_FILE_EXTENSION} and builds the
 * next name from these two constants. The numbering lives there rather than in `verify/report-name.ts`
 * because the layer rule keeps `harness` and `verify` from importing each other, and one shared layer
 * for a single series was judged not worth the seam (design D2 of `add-numbered-review-reports`).
 */
export const REVIEW_REPORT_FILE_PREFIX = "review";

/** The extension of a saved review report — see {@link REVIEW_REPORT_FILE_PREFIX}. */
export const REVIEW_REPORT_FILE_EXTENSION = ".md";

/** Sent once after `review.html` is written, with the path of the file in place of `{path}`. */
export const REVIEW_HTML_NOTICE = "spirits: review page written to {path}";

/**
 * Sent when a review run ends and this layer cannot name the change to write into.
 *
 * Two readings end here, and they are one notice rather than two: an input with no first argument, and a
 * name the `openspec` CLI will not resolve (archived, misspelled, or no CLI). No path is offered because
 * there is none to offer (spec `opsx-review-html` / 対象の一致).
 */
export const REVIEW_TARGET_UNRESOLVED_NOTICE =
	"spirits: the review page was not written: this run names no change the openspec CLI resolves.";

/**
 * The command a review text opens with, ahead of the change name.
 *
 * A review text is pasted into the same input field a command is typed into, so its first line has to be
 * the command word and the change name — anything else arrives as prose. It lives here rather than in
 * `harness/review/paste.js` for the same reason {@link COMMAND_SPIRITS_INTENT_APPLY} does: that file is
 * what the browser runs and it can import nothing, so a copy of a product string there could outlive the
 * command it names (d-verify2 W-3).
 */
export const REVIEW_UPDATE_COMMAND = "/skill:openspec-update-change";

/** The shortest quotation fence a review text will write around free input, in backticks. */
export const REVIEW_FENCE_MIN = 3;

/** The label above the free-input field that stands in for an option of its own. */
export const REVIEW_OWN_IDEA_LABEL = "自分の案";

/** The label above the per-question supplement field. */
export const REVIEW_SUPPLEMENT_LABEL = "補足";

/** The label above the one field that speaks to the whole change rather than to one question. */
export const REVIEW_GLOBAL_INSTRUCTION_LABEL = "全体への指示";

/**
 * The sentences every review text ends with, in the order the page writes them.
 *
 * They are the product's words and not the browser's: `paste.js` holds no product string and takes these
 * from its caller (d-verify2 W-3), so a wording change lands here and reaches both the page and the test
 * that imports the same file. Each one closes a way an update could go wider or deeper than the answer.
 */
export const REVIEW_TEMPLATE_CONSTRAINTS: readonly string[] = [
	"選んだ選択肢・「自分の案」・補足・全体への指示は、利用者の決定として扱う。",
	"この文に載った回答済みの Q と機械的な R-n、および全体への指示だけを見る。未回答の Q は反映しない。",
	"範囲の基準は intent.md、それが無ければ proposal の Why と What Changes。基準から辿れない要求は実装せず「次の候補」として報告する。",
	"intent.md は変えない。意図の改訂は intent.html と /spirits-intent-apply が担う。",
	"git 操作・openspec archive・openspec sync はしない。",
];

/** The heading the list of mechanical findings is written under in a review text. */
export const REVIEW_TEMPLATE_MECHANICAL_HEADING = "機械的な指摘";

/** Shown instead of a text when no question, mechanical finding, or global instruction has an answer. */
export const REVIEW_TEMPLATE_NOTHING = "反映するものはありません。";

// ---------------------------------------------------------------------------
// Run-end report digests (deep verification and review)
// ---------------------------------------------------------------------------

/**
 * The custom session entry the review run's digest block is made of.
 *
 * Like the verification report's block it stays out of the LLM context and is appended only in a terminal;
 * unlike that one it stands behind the run's own final answer, which it never replaces (spec
 * `opsx-review-digest` / 正常終了したレビュー run の終端に要点ブロックを出す).
 */
export const REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE = "spirits_review_digest_transcript";

/** The block's first line, written before the change name the review was about (empty for a nameless run). */
export const REVIEW_DIGEST_HEADING = "レビュー要点";

/**
 * Appended to the verification report's heading while a deep series' block is folded, naming the operation
 * that shows the whole file. The default series keeps the plain heading and its full text in every expansion
 * state, because only the deep verification swaps between a digest and the file.
 */
export const VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX = "（展開操作で全文）";

/**
 * The character budget of a digest body, measured with `String.length` on the composed summary alone.
 *
 * Neither the block's heading line nor its saved-path text is counted — an absolute path and a change name
 * would make the budget depend on where a file sits — and the deep verification also excludes the body of
 * `### Fix Instructions`, which goes past the budget whole because it is a paste target (design Decision 6).
 */
export const DIGEST_CHAR_BUDGET = 2500;

/**
 * The one line a whole severity group collapses to when a digest is over budget: `- <group>: <count> 件 (<ids>)`.
 *
 * Merging is the single collapsing stage, and it keeps every ID of the group so no item goes silently
 * missing (spec 深い検証の run 終端ブロックは要点を描く / 超過の統合, opsx-review-digest /
 * Major と Minor が統合される).
 */
export function digestMergedLine(group: string, count: number, ids: readonly string[]): string {
	return `- ${group}: ${count} 件 (${ids.join(", ")})`;
}

/**
 * The section headings of the deep verification report the digest reads, as the verification skill's
 * Output Format writes them.
 *
 * They are the parser's whole vocabulary for a verification report: a section the report does not write
 * costs its digest part, and only {@link VERIFY_REPORT_HEADING_VERDICT} and
 * {@link VERIFY_REPORT_HEADING_FINDINGS} missing at all is severe enough to keep the block at the full text
 * (spec 深い検証の run 終端ブロックは要点を描く / 節が見つからなければ全文).
 */
export const VERIFY_REPORT_HEADING_VERDICT = "### Verdict";

/** The section the severity groups live in. */
export const VERIFY_REPORT_HEADING_FINDINGS = "### Findings";

/** The section of the items the verdict does not count; its name is also the digest's count label. */
export const VERIFY_REPORT_NOT_COUNTED_NAME = "Findings Not Counted";

/** {@link VERIFY_REPORT_NOT_COUNTED_NAME} as the report writes it. */
export const VERIFY_REPORT_HEADING_NOT_COUNTED = `### ${VERIFY_REPORT_NOT_COUNTED_NAME}`;

/** The section of verifications the environment refused; its items are listed with the findings. */
export const VERIFY_REPORT_HEADING_UNVERIFIED = "### Unverified Items";

/** The section quoted into the digest as it stands, next-to-last. */
export const VERIFY_REPORT_HEADING_NEXT_STEPS = "### Next Steps";

/** The section whose whole body — the `~~~text` fence included — ends the digest, outside the budget. */
export const VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS = "### Fix Instructions";

/**
 * The severity groups under {@link VERIFY_REPORT_HEADING_FINDINGS}, named as the report writes them.
 *
 * CRITICAL, SPEC and WARNING are listed one item per line in the digest; SUGGESTION only ever contributes
 * its count. The merged over-budget line names {@link VERIFY_REPORT_SEVERITY_WARNING}.
 */
export const VERIFY_REPORT_SEVERITY_CRITICAL = "CRITICAL";

/** {@link VERIFY_REPORT_SEVERITY_CRITICAL}: the group the over-budget merge collapses. */
export const VERIFY_REPORT_SEVERITY_WARNING = "WARNING";

/** {@link VERIFY_REPORT_SEVERITY_CRITICAL}: a finding about the artifacts rather than the implementation. */
export const VERIFY_REPORT_SEVERITY_SPEC = "SPEC";

/** {@link VERIFY_REPORT_SEVERITY_CRITICAL}: counted, never listed. */
export const VERIFY_REPORT_SEVERITY_SUGGESTION = "SUGGESTION";

/**
 * The SPEC verdict that asks for a human decision, matched whole after `Ruling:`.
 *
 * A SPEC entry carrying it is quoted into the deep verification's digest with its question and option lines
 * as written (spec 判断が要る SPEC は省略しない); the review report spells the same idea in other words and
 * its questions are read by section heading, not by this one.
 */
export const SPEC_VERDICT_USER_DECISION = "needs user decision";

/**
 * The severities the review digest collapses when it is over budget.
 *
 * A review heading names the severity before the `|` of its title (the same cut
 * `parseMechanicalFindings` makes); Blocker lines and anything else keep their individual line in every
 * shape of the summary, and these two merge into {@link REVIEW_DIGEST_MERGED_GROUP}'s single line
 * (spec `opsx-review-digest` / Major と Minor が統合される).
 */
export const REVIEW_SEVERITY_MAJOR = "Major";

/** The second merged severity — see {@link REVIEW_SEVERITY_MAJOR}. */
export const REVIEW_SEVERITY_MINOR = "Minor";

/** The group name of the review digest's merged line, which names both collapsed severities at once. */
export const REVIEW_DIGEST_MERGED_GROUP = "Major・Minor";

/** The finding field the review digest quotes as the item's summary; without it the line is the ID alone. */
export const REVIEW_FINDING_PROBLEM_FIELD = "Problem";

// ---------------------------------------------------------------------------
// Failure patterns (`add-failure-patterns`)
// ---------------------------------------------------------------------------

/**
 * File name of the project's failure-pattern store, kept under the `openspec/` directory of the
 * project root the OpenSpec CLI resolution already gives the verification steps.
 *
 * The store is written only by the product's recording (`verify/register.ts` through
 * `shared/failure-patterns.ts`): a skill and the model never touch it, which is what keeps the deep
 * verification's read-only guarantee standing except for this one update (spec `failure-patterns` /
 * 保管ファイルの形式と読み取り, sprt-opsx-verify-deep / 読み取り専用).
 */
export const FAIL_PATTERNS_FILE_NAME = "failure-patterns.md";

/**
 * The section a re-verification report writes its confirmed failure patterns into.
 *
 * Real sections only: a `### Failure Patterns` quoted inside a fenced template copy is content, the same
 * rule the review scan applies to a quoted `## Findings` (`shared/markdown-sections.ts`).
 */
export const FAIL_PATTERN_REPORT_SECTION = "### Failure Patterns";

/**
 * The system-prompt section key the failure-pattern supply rides in.
 *
 * One key for all four consumers (opsx-propose, sprt-opsx-review-change, opsx-apply without a
 * briefing, sprt-opsx-verify-deep), so no run carries two pattern sections (design Decision 3).
 */
export const FAIL_PATTERN_PROMPT_SECTION = "spirits_failure_patterns";

/** The heading of the supply section a propose / review / apply step's run receives. */
export const FAIL_PATTERN_STEP_HEADING = "## 失敗の型";

/**
 * The heading of the failure-pattern block inside an `/spirits-apply` briefing's fixed part.
 *
 * The block sits between `### Project context` and `### intent.md`, in English like every other
 * heading and explanation of the fixed part (spec `spirits-apply` / 指示文と出力の言語); only the stored
 * pattern names and avoidances keep their original text.
 */
export const APPLY_FAIL_PATTERNS_HEADING = "### Failure patterns";

/**
 * The three cautions placed over supplied patterns, in English for the `/spirits-apply` fixed part.
 *
 * They bound what a pattern may ask of a chunk: an inapplicable pattern adds no requirement, task,
 * test, or finding, and the request's scope and the skill's rules outrank it (intent A4).
 */
export const APPLY_FAIL_PATTERNS_CAUTIONS: readonly string[] = [
	"- Check only the patterns that apply to what this change touches.",
	"- Do not add requirements, tasks, tests, or findings for a pattern that does not apply.",
	"- The request's scope and the skill's rules outrank these patterns.",
];

/**
 * The one line shown when recording a report into the store failed.
 *
 * The interactive form; {@link FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE} is its stderr twin, named the
 * way the auto-save notices split their two routes. It blames nothing further: the report stands and
 * the run is not failed by a store that did not move (spec 記録の失敗を 1 行で伝える).
 */
export const FAIL_PATTERN_RECORD_FAILED_NOTICE =
	"spirits: this verification report's failure patterns were not recorded in openspec/failure-patterns.md.";

/** The non-interactive form of {@link FAIL_PATTERN_RECORD_FAILED_NOTICE}. */
export const FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE =
	"spirits: failure patterns not recorded in openspec/failure-patterns.md.";

// ---------------------------------------------------------------------------
// Change name completion (`%` in the input field)
// ---------------------------------------------------------------------------

/**
 * The marker that opens the change-name list.
 *
 * Pi owns `/` for command names and `@` for file attachments, so the marker is a character the host
 * leaves alone and hands to the provider through `triggerCharacters` (spec `change-name-completion` /
 * `%` で補完の一覧を開く).
 */
export const CHANGE_COMPLETION_MARKER = "%";

/**
 * Full-width prose punctuation, as a regex source: the character that separates a sentence from a word.
 *
 * Written out from pi-tui's `cjkPunctuationRegex` (`pi-tui/dist/utils.js`), which builds it from
 * `cjkBreakRegex`: a CJK-script character counts only when it is also punctuation, so a kanji like
 * `更` stays part of the word.
 */
const CJK_PUNCTUATION_SOURCE = String.raw`(?:(?=\p{Punctuation})[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Hangul}\p{Script_Extensions=Bopomofo}]|[，．：；！？（）［］｛｝“”‘’…—])`;

/**
 * A word boundary in the input field: the start of the line, whitespace, or full-width punctuation.
 *
 * This is pi's `autocompleteBoundaryRegex` (`@earendil-works/pi-tui` `dist/utils.js`, which pi builds
 * as `(?:^|(?:\s|<punctuation>))`) copied here, because pi-tui does not export that name from its root
 * entry point and a deep import is forbidden (`docs/architecture/convention-registry.md`
 * ARCH-PI-BOUNDARY). The four cases the specification fixes — `100%` and `変更%` are no marker, `変更 %`
 * and `変更（%` are — are pinned by `test/change-completion.test.ts` against the result, not the
 * expression, so a host that moves the boundary shows up as a failing scenario rather than as prose
 * (spec `change-name-completion` / `%` を印と見なす位置).
 */
export const CHANGE_COMPLETION_WORD_BOUNDARY = new RegExp(`(?:^|(?:\\s|${CJK_PUNCTUATION_SOURCE}))`, "u");

/**
 * What a `%` word continues with, as a regex character class.
 *
 * The marker itself is not in the class: a `%` inside a word is prose, which is what keeps
 * `@src/%notes` a file path instead of a change name.
 */
export const CHANGE_COMPLETION_WORD_CHARS = "[A-Za-z0-9._-]";

/**
 * A change name spirits is willing to put on screen as a completion candidate: a lower-case alphanumeric
 * head, then lower-case alphanumerics and `-`.
 *
 * `openspec new` validates names to this shape (`openspec/dist/utils/change-utils.js`
 * `validateChangeName`), so anything else is a hand-made directory, and a name with control characters
 * or spaces must reach neither the list, the inserted value, nor a notice
 * (spec `change-name-completion` / 安全な change 名だけを画面に出す).
 */
export const CHANGE_COMPLETION_NAME = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The one notice a change-name read that failed sends, once per registration.
 *
 * The CLI's own stderr is never appended: it carries paths and names this layer has not screened
 * (design Decision 8 of the change-name-completion change).
 */
export const CHANGE_COMPLETION_FAILURE_NOTICE =
	"spirits: % completion could not read the OpenSpec change list; type the change name. @ and / completion still work.";

// ---------------------------------------------------------------------------
// OpenSpec integration (`add-openspec-bootstrap`)
// ---------------------------------------------------------------------------

/**
 * Environment variable that turns the OpenSpec layer off: detection, prompt supply, and the project
 * initialization prompt all stop. Only `0` disables, the same rule as {@link ENV_BUNDLED_SKILLS}.
 *
 * It is read once where the handlers are registered rather than inside each handler, because a handler
 * added later that forgot the check would keep running otherwise (design Decision 10).
 */
export const ENV_OPENSPEC_DISABLED = "SPIRITS_OPENSPEC";

/**
 * The lowest OpenSpec version treated as installed.
 *
 * `openspec init --scope` exists only from this release and the initialization procedure is built on
 * it (design Context F-8), so an older CLI reads as not installed rather than as half working.
 */
export const OPENSPEC_MIN_VERSION = "2.1.0";

/** Prefix of every prompt name the OpenSpec layer supplies, taken from the step names it derives. */
export const OPENSPEC_COMMAND_PREFIX = "opsx-";

/**
 * The repository whose releases the OpenSpec CLI is fetched from.
 *
 * Neither the selected version nor the archive's digest is a fixed value: the placement resolves the
 * newest eligible release at run time and verifies the archive against the checksum list of that same
 * release (`bundle-latest-openspec` D2, D3). Only the contract words below are pinned here.
 */
export const OPENSPEC_RELEASE_REPOSITORY: GitHubRepository = { owner: "Fission-AI", repo: "OpenSpec" };

/** Release tag prefix of {@link OPENSPEC_RELEASE_REPOSITORY}. */
export const OPENSPEC_RELEASE_TAG_PREFIX = "v";

/**
 * The shortest age of an OpenSpec release the launcher will place. Unit: seconds (2 days).
 *
 * A release younger than this has had no independent use to fail in, and an unreadable `published_at`
 * cannot clear the gate, so such a release is never eligible (spec `binary-distribution`).
 */
export const OPENSPEC_RELEASE_MIN_AGE_SECONDS = 172800;

/** The archive asset of the selected release that holds the CLI. */
export const OPENSPEC_ARCHIVE_ASSET_NAME = "openspec-linux-x64.tar.gz";

/** The checksum list of the same release, whose entry for the archive is the digest of trust. */
export const OPENSPEC_CHECKSUM_ASSET_NAME = "SHA256SUMS";

/** Environment variable that keeps an `openspec` process spirits starts from sending usage analytics. */
export const OPENSPEC_TELEMETRY_ENV = "OPENSPEC_TELEMETRY";

/** The value of {@link OPENSPEC_TELEMETRY_ENV} that disables the telemetry (design Decision 6). */
export const OPENSPEC_TELEMETRY_OFF = "0";

/**
 * The confirmation asked on a session start in a directory with no `openspec/` root (design Decision 6).
 *
 * It names the shared skill location and says other agent products read it, because that visibility is
 * what the consent buys. A refusal and a timeout are both recorded per directory as "not here".
 */
export const OPENSPEC_INIT_QUESTION = [
	"Set up OpenSpec in this project?",
	"`openspec init --scope global --tools pi` creates the planning files the step starters read and puts",
	"the OpenSpec skills under ~/.agents/skills, which other agent products on this machine also see.",
].join(" ");

/** The line pointing at OpenSpec's own workflow-profile switch, part of the initialization notice. */
export const OPENSPEC_INIT_PROFILE_LINE =
	"Run `openspec config profile` to choose which OpenSpec workflows are installed.";

/** The reload line of the same notice: a skill written after this session started is not in it yet. */
export const OPENSPEC_INIT_RELOAD_LINE = "Run `/reload` to pick up what was just written.";

/**
 * The guidance shown instead of running `openspec init` when the existing files cannot be confirmed
 * unchanged (design Decision 6, and F-2 / F-12: `init` and `update` prune unreleased generated files).
 */
export const OPENSPEC_MANUAL_SETUP_GUIDANCE = [
	"spirits did not run `openspec init` here, because it cannot confirm that your existing OpenSpec",
	"files and shared skills would stay unchanged. Set it up yourself instead: keep the prompt templates",
	"and skills where you keep them, or run `openspec init --scope global --tools pi <directory>` by hand.",
].join(" ");

/** One supplied prompt template: the step's own name, and the skill its content is copied from. */
export interface OpenspecPromptSource {
	/** The step name, which is also the file name of the supplied template. */
	name: string;
	/** The skill whose frontmatter description and body the template copies. */
	skill: string;
}

/**
 * The workflow steps that have a matching skill, derived from {@link STEP_DEFINITIONS}.
 *
 * The step table is the single source. A second table pairing prompt names with skill names would put
 * that pairing in two places, where fixing one leaves an inconsistency nothing shows (design Decision 3).
 */
export function openspecPromptSources(): OpenspecPromptSource[] {
	const sources: OpenspecPromptSource[] = [];
	for (const step of STEP_DEFINITIONS) {
		if (!step.name.startsWith(OPENSPEC_COMMAND_PREFIX)) continue;
		const starter = step.starters.find((candidate) => candidate.startsWith(SKILL_COMMAND_PREFIX));
		if (starter === undefined) continue;
		sources.push({ name: step.name, skill: starter.slice(SKILL_COMMAND_PREFIX.length) });
	}
	return sources;
}

/**
 * The first launcher argument that belongs to the OpenSpec layer instead of the host (design Decision 5).
 *
 * Reserving it is the breaking half of that decision: `spirits openspec …` used to reach the host, and now
 * has to be spelled `spirits -- openspec …`.
 */
export const OPENSPEC_LAUNCHER_WORD = "openspec";

/** The one subcommand under {@link OPENSPEC_LAUNCHER_WORD}. */
export const OPENSPEC_INSTALL_SUBCOMMAND = "install";

/** Name of the archive inside the temporary download directory. */
export const OPENSPEC_ARCHIVE_NAME = "openspec.tar.gz";

/** Usage line shown for `spirits openspec <anything that is not install>`. */
export const OPENSPEC_SUBCOMMAND_USAGE = "Usage: spirits openspec install";

/** Why that usage line is the whole answer: there is one subcommand, and it fetches and places the CLI. */
export const OPENSPEC_SUBCOMMAND_NOTE =
	"`install` is the only OpenSpec subcommand; it fetches the CLI and places it next to the launcher.";

/**
 * The phrase in {@link OPENSPEC_HELP_LINE} that identifies a launcher able to resolve and fetch the
 * newest stable OpenSpec release (`bundle-latest-openspec` D1).
 *
 * The installer and the self-update call the automatic fetch only when the placed launcher's public
 * `--help` carries this text (spec `binary-distribution` / インストーラによる OpenSpec の自動取得). A
 * launcher that only knows the fixed-version `spirits openspec install` marker prints no such phrase,
 * and those callers leave its existing OpenSpec file alone. `scripts/install.sh` and
 * `scripts/install.test.sh` grep for exactly this string; the real 0.9.14 help contains the old marker
 * but never this phrase.
 */
export const OPENSPEC_DYNAMIC_HELP_MARKER = "latest stable OpenSpec";

/**
 * The help line naming the OpenSpec subcommand, printed by the launcher's public `--help`.
 *
 * The line carries {@link OPENSPEC_DYNAMIC_HELP_MARKER}, so the help doubles as the capability marker
 * the installer and the self-update read before an automatic fetch.
 */
export const OPENSPEC_HELP_LINE = `  spirits openspec install                   fetch the ${OPENSPEC_DYNAMIC_HELP_MARKER} CLI here`;

/**
 * The tail of the shadow line, appended to the path that answers to `openspec` before the placed file.
 *
 * It is a notice, not a failure: the placement did happen, and the launcher's own subcommand still works.
 * Only a placement that is actually shadowed says this (spec `binary-distribution` / ほかの場所の openspec
 * との関係を案内する).
 */
export const OPENSPEC_SHADOW_TAIL = "resolves before the file spirits placed, so a plain `openspec` runs that one.";

/**
 * The line every successful placement ends with: how a word meant for the host gets past the reserved
 * first argument (spec `binary-distribution` / 起動役による OpenSpec 実行ファイルの配置).
 *
 * It is not part of the shadow notice. The breaking rename in Decision 5 applies to a plain
 * `spirits openspec …` whatever else answers to the name on this machine.
 */
export const OPENSPEC_PASS_THROUGH_LINE = "A word meant for the host goes behind the separator: `spirits -- openspec ...`.";

// ---------------------------------------------------------------------------
// Chunked apply (`add-spirits-apply`)
// ---------------------------------------------------------------------------

/**
 * A task label as it opens a task line in `tasks.md`: `1.1`, `5.5`, `10.2`.
 *
 * Written once as a source because the task line and the two report forms below wrap the same label in
 * different surroundings, and a label shape that moved in one of them but not the others is how a task
 * stops being counted in exactly one place.
 */
const APPLY_TASK_LABEL_SOURCE = String.raw`\d+(?:\.\d+)+`;

/** Command that works a change through one `## 番号.` task group at a time. */
export const COMMAND_SPIRITS_APPLY = "spirits-apply";

/** Name of the bundled skill each chunk run is started with, and the directory it is written to. */
export const APPLY_SKILL_NAME = "sprt-opsx-apply";

/**
 * System prompt section carrying the project context, the change's own documents, the earlier chunks'
 * summaries, and the extra instructions.
 *
 * The name is the key of `systemPromptOptions.sections`, so it is what tells this section apart from the
 * intent section a propose run gets (`harness/intent/prompt.ts`).
 */
export const APPLY_PROMPT_SECTION = "spirits_apply";

/** The one progress log file, written inside a change directory. */
export const APPLY_LOG_FILE_NAME = "spirits-apply-log.jsonl";

/** The completed implementation summary, written inside a change directory. */
export const APPLY_SUMMARY_FILE_NAME = "apply-summary.md";

/**
 * Custom session entry carrying the completed apply summary for display. pi keeps custom entries
 * out of the LLM context, so this is display data only and never becomes a context message.
 */
export const APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE = "spirits_apply_summary_transcript";

/** The task file a chunk is cut from, and the file the checked boxes are read out of. */
export const APPLY_TASKS_FILE_NAME = "tasks.md";

/** A task group heading in `tasks.md`: `## 1. 定数とステップ表 (…)`, captured as its number. */
export const APPLY_GROUP_HEADING = new RegExp(`^##[ \\t]+(\\d+)\\.`, "u");

/**
 * A task line in `tasks.md`: `- [ ] 5.5 …` — the box, then the label that opens the description.
 *
 * A line with no label is not a task (spec `spirits-apply` / 塊は tasks.md のグループ 1 つ), which is what
 * keeps prose and a task's own sub-bullets out of the counts.
 */
export const APPLY_TASK_LINE = new RegExp(`^[ \\t]*-[ \\t]+\\[([ xX])\\][ \\t]+(${APPLY_TASK_LABEL_SOURCE})(?=[ \\t]|$)`, "u");

/** The word that marks an unfinished task in a chunk's final message. */
export const APPLY_BLOCKED_WORD = "BLOCKED";

/** The word between a stopped task and the task it waits for. */
export const APPLY_DEPENDENCY_WORD = "ON";

/** `<label> BLOCKED ON <label>`: a task held up by a named later task. */
export const APPLY_BLOCKED_DEPENDENCY = new RegExp(
	`^(${APPLY_TASK_LABEL_SOURCE})[ \\t]+${APPLY_BLOCKED_WORD}[ \\t]+${APPLY_DEPENDENCY_WORD}[ \\t]+(${APPLY_TASK_LABEL_SOURCE})$`,
	"u",
);

/** `<label> BLOCKED <reason>`: a task stopped for a reason of its own. */
export const APPLY_BLOCKED_REASON = new RegExp(`^(${APPLY_TASK_LABEL_SOURCE})[ \\t]+${APPLY_BLOCKED_WORD}[ \\t]+(.+)$`, "u");

/** Maximum length of one summary item, and of one blocked reason. Unit: characters. */
export const APPLY_SUMMARY_ITEM_MAX_CHARS = 320;

/** The two kinds of line the progress log holds: a chunk's result, and an accepted extra instruction. */
export const APPLY_LOG_KIND_CHUNK = "chunk";
export const APPLY_LOG_KIND_INSTRUCTIONS = "instructions";

/** The headings the skill is asked to end its final message with, in the order it writes them. */
export const APPLY_SUMMARY_HEADINGS = ["Decisions", "Deviations from design", "Interfaces for later chunks", "Remaining issues"] as const;

/**
 * The four summary fields in log order. Display names come from {@link APPLY_SUMMARY_HEADINGS},
 * so the report parser, prompt brief, and final summary cannot drift to different headings.
 */
export const APPLY_SUMMARY_PARTS = [
	{ key: "decisions", heading: APPLY_SUMMARY_HEADINGS[0] },
	{ key: "deviations", heading: APPLY_SUMMARY_HEADINGS[1] },
	{ key: "interfaces", heading: APPLY_SUMMARY_HEADINGS[2] },
	{ key: "leftovers", heading: APPLY_SUMMARY_HEADINGS[3] },
] as const;

export type ApplySummaryPartKey = (typeof APPLY_SUMMARY_PARTS)[number]["key"];

/** The heading of the terminal summary block. */
export const APPLY_SUMMARY_BLOCK_HEADING = "Apply summary";

/** The top-level heading of the summary Markdown file. */
export const APPLY_SUMMARY_FILE_HEADING = "# Apply summary";

/** The heading of the changed-files list in the summary Markdown file. */
export const APPLY_SUMMARY_CHANGED_FILES_HEADING = "## Changed files";

/** The openspec subcommand the loop reads its completion state with, before `--change <name> --json`. */
export const APPLY_INSTRUCTIONS_APPLY_ARGS = ["instructions", "apply"] as const;

/** `tasks.md` has no `## 番号.` group, so there is no chunk to build (design Decision 9). */
export const APPLY_NO_GROUPS_NOTICE = "spirits-apply: this change's tasks.md has no numbered task group, so nothing was started.";

/** The completion state could not be read from the openspec CLI, so nothing counts as finished. */
export const APPLY_STATE_UNREADABLE_NOTICE =
	"spirits-apply: the task completion state could not be read from the openspec CLI, so it stopped without advancing.";

/** A task that maps to no heading in `tasks.md`, so the chunk boundaries cannot be trusted. */
export const APPLY_TASKS_UNMATCHED_NOTICE =
	"spirits-apply: an unfinished task does not map to a task group in tasks.md, so it stopped without advancing.";

/** The progress log could not be appended, so no further chunk is sent (spec 進行ログ 1 ファイル). */
export const APPLY_LOG_UNWRITABLE_NOTICE = "spirits-apply: the progress log could not be written, so no further chunk was sent.";

/** The bundled skill a chunk runs on is not loaded here, so no chunk can start. */
export const APPLY_SKILL_UNAVAILABLE_NOTICE =
	"spirits-apply: the bundled skill sprt-opsx-apply is not loaded in this session, so nothing was started.";

/** `/spirits-apply` already holds this session, so the new line is refused before anything is read. */
export const APPLY_BUSY_REASON = "an /spirits-apply run is already in progress for this session";

/** The change list could not be read, so no change can be picked and nothing runs. */
export const APPLY_LIST_UNAVAILABLE_NOTICE =
	"spirits-apply: the OpenSpec change list could not be read, so nothing was started.";

/** The list is empty, or the offered choice was cancelled. */
export const APPLY_NO_CHANGE_NOTICE = "spirits-apply: no OpenSpec change was chosen, so nothing was started.";

/** The prompt the chooser shows when a session has more than one un-archived change. */
export const APPLY_PICK_TITLE = "Which change should spirits-apply work through?";

/** This runtime has no chunked apply to hand the line to: the layer behind the command did not start. */
export const APPLY_NOT_WIRED_NOTICE = "spirits-apply: this runtime has no chunked apply, so nothing was started.";

/** A named change that is not on the un-archived list; no other change is picked in its place. */
export function applyChangeNotFoundNotice(name: string): string {
	return `spirits-apply: "${escapeTerminalControlChars(name)}" is not an un-archived OpenSpec change, so nothing was started.`;
}

/** The whole `tasks.md` is checked; the loop ends on this notice and nothing else. */
export const APPLY_COMPLETED_NOTICE = "spirits-apply: every task in this change is complete.";

/** A chunk ended with unfinished tasks, so the loop waits for the conversation instead of sending the next. */
export function applyWaitingNotice(heading: string, reports: readonly string[]): string {
	const stops = reports.length === 0 ? "" : ` (${reports.join(", ")})`;
	return `spirits-apply: ${escapeTerminalControlChars(heading)} left unfinished tasks and is waiting for you${stops}`;
}

/** A chunk's run was stopped or ended on an error, so the loop stops even with everything checked. */
export const APPLY_STOPPED_NOTICE = "spirits-apply: the chunk run did not finish cleanly, so it stopped here.";

/** The host refused to take a chunk's launch line, so nothing runs and nothing waits for it. */
export const APPLY_SEND_FAILED_NOTICE = "spirits-apply: the chunk could not be sent, so it stopped here.";

/** A run is already going, which is the one state a chunked apply cannot start beside. */
export const APPLY_RUN_IN_FLIGHT_NOTICE = "spirits-apply: a run is in progress, so nothing was started. Stop it or wait for it.";

// ---------------------------------------------------------------------------
// OpenSpec repository layout (`align-fixed-value-constants`)
// ---------------------------------------------------------------------------

/**
 * The proposal document inside a change directory, written by the `openspec` CLI.
 *
 * Chunked apply hands it to the model as the fixed part's first document
 * (`commands/apply-prompt.ts`); the layout belongs to the CLI, so a rename there has to be found here.
 */
export const OPENSPEC_PROPOSAL_FILE_NAME = "proposal.md";

/**
 * The design document inside a change directory, the fixed part's second document.
 * Same layout fact as {@link OPENSPEC_PROPOSAL_FILE_NAME}.
 */
export const OPENSPEC_DESIGN_FILE_NAME = "design.md";

/** The directory under a change that holds its spec deltas, one directory per capability. */
export const OPENSPEC_SPECS_DIRECTORY_NAME = "specs";

/** The file a capability directory holds its spec delta in: `specs/<capability>/spec.md`. */
export const OPENSPEC_SPEC_FILE_NAME = "spec.md";

/**
 * The project-level OpenSpec root directory name: its presence above the cwd marks an OpenSpec
 * project (`harness/openspec/init-prompt.ts`), and the failure-pattern store sits inside it
 * (`shared/failure-patterns.ts`, beside {@link FAIL_PATTERNS_FILE_NAME}).
 *
 * A different fact from {@link OPENSPEC_CLI_NAME} (the program spirits runs) and
 * {@link OPENSPEC_LAUNCHER_WORD} (the reserved first launcher argument), even though all three spell
 * `openspec`.
 */
export const OPENSPEC_ROOT_DIRECTORY_NAME = "openspec";

// ---------------------------------------------------------------------------
// Units and HTTP (`align-fixed-value-constants`)
// ---------------------------------------------------------------------------

/** Bytes in one kibibyte (binary). Unit: bytes. */
export const BYTES_PER_KIBI = 1024;

/** Milliseconds in one second. Unit: ms. */
export const MS_PER_SECOND = 1000;

/** Milliseconds in one minute. Unit: ms. */
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** Milliseconds in one day. Unit: ms. */
export const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

/** The method that asks for the body: one of the two the loopback servers answer. */
export const HTTP_METHOD_GET = "GET";

/** The method that asks for the headers only; the answer then carries no body. */
export const HTTP_METHOD_HEAD = "HEAD";

/** HTTP 200: the response that carries the served page or file. */
export const HTTP_STATUS_OK = 200;

/** HTTP 404: the refusal that names nothing (`harness/intent/serve.ts`), and the missing dev-server file. */
export const HTTP_STATUS_NOT_FOUND = 404;

/** HTTP 405: a method outside {@link HTTP_METHOD_GET} / {@link HTTP_METHOD_HEAD}, refused before anything is read. */
export const HTTP_STATUS_METHOD_NOT_ALLOWED = 405;

/** HTTP 500: the handler failed unexpectedly. */
export const HTTP_STATUS_INTERNAL_SERVER_ERROR = 500;
