import { expect, test } from "bun:test";
import { ACTION_GUARD_MODE_ENFORCE, ACTION_GUARD_MODE_OFF, ACTION_GUARD_MODE_WARN, DEFAULT_INTENT_HTML_ADDRESS, DEFAULT_INTENT_HTML_PORT, DEFAULT_MEMORY_FILE_LINE_LIMIT, DEFAULT_MEMORY_INJECTION_CHAR_LIMIT, DEFAULT_MEMORY_PREVIEW_LINES, DEFAULT_TODO_MAX_LINES, DEFAULT_TODO_TOGGLE_KEY, ENV_ACTION_GUARD, ENV_BUNDLED_SKILLS, ENV_INTENT_HTML_ADDRESS, ENV_INTENT_HTML_PORT, ENV_MEMORY_CHAR_LIMIT, ENV_MEMORY_LINE_LIMIT, ENV_MEMORY_PREVIEW_LINES, ENV_OPENSPEC_DISABLED, ENV_TODO_MAX_LINES, ENV_TODO_TOGGLE_KEY } from "../src/constants.ts";
import {
	loadConfig,
	readActionGuardMode,
	readDefaultRoleSetting,
	readIntentHtmlListen,
	readRoutingSettings,
	readStrongModelSetting,
	resolveOutputLanguage,
	resolveOutputLanguageName,
	resolveRlmChildDurationMs,
	resolveTodoConfig,
} from "../src/config.ts";

test("intent html listen defaults when unset", () => {
	expect(readIntentHtmlListen({})).toEqual({ address: DEFAULT_INTENT_HTML_ADDRESS, port: DEFAULT_INTENT_HTML_PORT });
	expect(DEFAULT_INTENT_HTML_ADDRESS).toBe("0.0.0.0");
	expect(DEFAULT_INTENT_HTML_PORT).toBe(4738);
});

// 未設定・空・整数でない・0・1 未満・65535 超のポートは既定へ戻し、通知はしない (design Decision 2).
test("intent html listen falls back when the port is unreadable", () => {
	for (const value of ["", "abc", "0", "65536", "99999999999999999999", "1.5", "-1", "+4738", " 4738"]) {
		expect(readIntentHtmlListen({ [ENV_INTENT_HTML_PORT]: value }).port, value).toBe(DEFAULT_INTENT_HTML_PORT);
	}
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_PORT]: "1" }).port).toBe(1);
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_PORT]: "65535" }).port).toBe(65535);
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_PORT]: "04738" }).port).toBe(4738);
});

test("intent html listen keeps 0.0.0.0", () => {
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_ADDRESS]: "0.0.0.0" })).toEqual({
		address: "0.0.0.0",
		port: DEFAULT_INTENT_HTML_PORT,
	});
	// 空でないアドレスは有効性を判定せずそのまま返す。特定の IP はそのアドレスだけで待つ (spec 意図編集 HTML の待ち受け).
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_ADDRESS]: "192.0.2.10" }).address).toBe("192.0.2.10");
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_ADDRESS]: "not-a-resolvable-address" }).address).toBe(
		"not-a-resolvable-address",
	);
	// 空のアドレスは既定へ戻る。
	expect(readIntentHtmlListen({ [ENV_INTENT_HTML_ADDRESS]: "" }).address).toBe(DEFAULT_INTENT_HTML_ADDRESS);
});

test("defaults when unset", () => {
	expect(loadConfig({})).toEqual({
		memory: {
			previewLines: DEFAULT_MEMORY_PREVIEW_LINES,
			injectionCharLimit: DEFAULT_MEMORY_INJECTION_CHAR_LIMIT,
			fileLineLimit: DEFAULT_MEMORY_FILE_LINE_LIMIT,
		},
		todo: { maxLines: DEFAULT_TODO_MAX_LINES, toggleKey: DEFAULT_TODO_TOGGLE_KEY, startCollapsed: false },
		bundledSkills: { enabled: true },
		openspec: { enabled: true },
	});
});

// spec `openspec-integration` / 無効化スイッチ: only `0` turns the layer off, and the entry gates the whole
// layer on this resolved value.
test("the resolved OpenSpec setting is on unless the variable is exactly 0", () => {
	expect(loadConfig({}).openspec.enabled).toBe(true);
	expect(loadConfig({ [ENV_OPENSPEC_DISABLED]: "" }).openspec.enabled).toBe(true);
	expect(loadConfig({ [ENV_OPENSPEC_DISABLED]: "1" }).openspec.enabled).toBe(true);
	expect(loadConfig({ [ENV_OPENSPEC_DISABLED]: "0" }).openspec.enabled).toBe(false);
});

test("env overrides each limit", () => {
	const config = loadConfig({
		[ENV_MEMORY_PREVIEW_LINES]: "5",
		[ENV_MEMORY_CHAR_LIMIT]: "500",
		[ENV_MEMORY_LINE_LIMIT]: "10",
	});
	expect(config.memory).toEqual({ previewLines: 5, injectionCharLimit: 500, fileLineLimit: 10 });
});

test("invalid values fall back to default", () => {
	const invalid = ["abc", "0", "-1", "1.5", "05", "+5", " 5", "", "9".repeat(30)];
	for (const value of invalid) {
		expect(loadConfig({ [ENV_MEMORY_PREVIEW_LINES]: value }).memory.previewLines).toBe(
			DEFAULT_MEMORY_PREVIEW_LINES,
		);
		expect(loadConfig({ [ENV_MEMORY_CHAR_LIMIT]: value }).memory.injectionCharLimit).toBe(
			DEFAULT_MEMORY_INJECTION_CHAR_LIMIT,
		);
		expect(loadConfig({ [ENV_MEMORY_LINE_LIMIT]: value }).memory.fileLineLimit).toBe(
			DEFAULT_MEMORY_FILE_LINE_LIMIT,
		);
	}
});

test("limits resolve independently", () => {
	const config = loadConfig({ [ENV_MEMORY_CHAR_LIMIT]: "999" });
	expect(config.memory.injectionCharLimit).toBe(999);
	expect(config.memory.previewLines).toBe(DEFAULT_MEMORY_PREVIEW_LINES);
	expect(config.memory.fileLineLimit).toBe(DEFAULT_MEMORY_FILE_LINE_LIMIT);
});

test("todo max lines defaults to 5", () => {
	expect(DEFAULT_TODO_MAX_LINES).toBe(5);
	expect(loadConfig({}).todo.maxLines).toBe(5);
});

test("todo max lines reads SPIRITS_TODO_MAX_LINES", () => {
	expect(loadConfig({ [ENV_TODO_MAX_LINES]: "3" }).todo.maxLines).toBe(3);
});

test("todo max lines falls back on 0, abc, -1", () => {
	for (const value of ["0", "abc", "-1"]) {
		expect(loadConfig({ [ENV_TODO_MAX_LINES]: value }).todo.maxLines).toBe(DEFAULT_TODO_MAX_LINES);
	}
});

// spec "session-todo / 開閉キーは設定ファイル、環境変数、既定値の順に決まる"
test("the default todo toggle key", () => {
	// The default has to work where spirits runs, and that includes tmux, which leaves kitty key
	// reporting off. `ctrl+shift+l` therefore arrives as `0x0c`, the byte pi binds to clearing the model.
	// `ctrl+alt+p` arrives as `ESC` + `0x10`, which no pi keybinding claims and no other no-protocol
	// key produces.
	expect(DEFAULT_TODO_TOGGLE_KEY).toBe("ctrl+alt+p");
	expect(resolveTodoConfig({}, {})).toEqual({
		maxLines: DEFAULT_TODO_MAX_LINES,
		toggleKey: DEFAULT_TODO_TOGGLE_KEY,
		startCollapsed: false,
	});
	expect(loadConfig({}).todo.toggleKey).toBe(DEFAULT_TODO_TOGGLE_KEY);
});

test("設定ファイルの開閉キーが環境変数より優先される", () => {
	expect(
		resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+shift+j" }, { todo: { toggleKey: "ctrl+shift+k" } }).toggleKey,
	).toBe("ctrl+shift+k");
	expect(resolveTodoConfig({}, { todo: { toggleKey: "ctrl+shift+k" } }).toggleKey).toBe("ctrl+shift+k");
	expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+shift+j" }, {}).toggleKey).toBe("ctrl+shift+j");
});

test("設定ファイルの開閉キーが構文不正なら環境変数を使う", () => {
	for (const value of ["", "   ", "ctrl+", "ctrl l", "shift+ctrl+", 1, true, null, ["ctrl+k"]]) {
		expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+shift+j" }, { todo: { toggleKey: value } }).toggleKey).toBe(
			"ctrl+shift+j",
		);
	}
	// `todo` がオブジェクトでない場合も項目が無いものとして扱う。
	expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+shift+j" }, { todo: "ctrl+k" }).toggleKey).toBe(
		"ctrl+shift+j",
	);
});

test("すべての候補が構文不正なら既定値", () => {
	for (const value of ["", "ctrl+", " ctrl ++ ", "ctrl+k l", "shift+ctrl+"]) {
		expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: value }, {}).toggleKey).toBe(DEFAULT_TODO_TOGGLE_KEY);
	}
	expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+" }, { todo: { toggleKey: "" } }).toggleKey).toBe(
		DEFAULT_TODO_TOGGLE_KEY,
	);
});

test("記号の基底キーを受け付ける", () => {
	for (const value of ["alt+,", "ctrl+.", "super+/", "ctrl+shift+-", "alt+9", "ctrl+`", "shift+~"]) {
		expect<string>(resolveTodoConfig({}, { todo: { toggleKey: value } }).toggleKey).toBe(value);
	}
	// `+` は pi がキー id を分割するため基底キーにできず、候補ごと飛ばす。
	expect(resolveTodoConfig({}, { todo: { toggleKey: "ctrl++" } }).toggleKey).toBe(DEFAULT_TODO_TOGGLE_KEY);
});

test("大文字と前後の空白を正規化する", () => {
	expect(resolveTodoConfig({}, { todo: { toggleKey: " Ctrl+Shift+K " } }).toggleKey).toBe("ctrl+shift+k");
	expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "\tALT+L\n" }, {}).toggleKey).toBe("alt+l");
});

test("存在しないキー名はそのまま採用する", () => {
	expect<string>(resolveTodoConfig({}, { todo: { toggleKey: "ctrl+foo" } }).toggleKey).toBe("ctrl+foo");
	expect<string>(resolveTodoConfig({}, { todo: { toggleKey: "ctrl+shift+notakey" } }).toggleKey).toBe("ctrl+shift+notakey");
});

test("startCollapsed は真偽値 true のときだけ true", () => {
	expect(resolveTodoConfig({}, { todo: { startCollapsed: true } }).startCollapsed).toBe(true);
	for (const value of ["true", 1, "1", false, null, undefined, {}]) {
		expect(resolveTodoConfig({}, { todo: { startCollapsed: value } }).startCollapsed).toBe(false);
	}
	// 環境変数を持たないため、環境だけでは折りたたまれない。
	expect(resolveTodoConfig({ [ENV_TODO_TOGGLE_KEY]: "ctrl+k" }, {}).startCollapsed).toBe(false);
	expect(resolveTodoConfig({}, "not an object").startCollapsed).toBe(false);
});

// 未設定・不正な値は通知せず既定（undefined → hostfn が RLM_MAX_CHILD_DURATION_MS）へ戻る。正の整数分だけ ms になる。
test("resolveRlmChildDurationMs は rlm.timeoutMinutes だけを読み、不正は undefined", () => {
	const invalidSettings: unknown[] = [
		{},
		"not an object",
		{ rlm: null },
		{ rlm: {} },
		{ rlm: { timeoutMinutes: "10" } },
		{ rlm: { timeoutMinutes: true } },
		{ rlm: { timeoutMinutes: null } },
		{ rlm: { timeoutMinutes: 1.5 } },
		{ rlm: { timeoutMinutes: Number.NaN } },
		{ rlm: { timeoutMinutes: Number.POSITIVE_INFINITY } },
		{ rlm: { timeoutMinutes: 0 } },
		{ rlm: { timeoutMinutes: -5 } },
		{ rlm: { timeoutMinutes: 35792 } }, // ms に直すと 2147483647 を超える (setTimeout がすぐ発火する)
	];
	for (const settings of invalidSettings) {
		expect(resolveRlmChildDurationMs(settings)).toBeUndefined();
	}
	expect(resolveRlmChildDurationMs({ rlm: { timeoutMinutes: 1 } })).toBe(60000);
	expect(resolveRlmChildDurationMs({ rlm: { timeoutMinutes: 35791 } })).toBe(2147460000);
});

// spec `output-language / 出力言語の設定は全体の設定ファイルだけから読む`: 前後の空白を除いて空でない
// 文字列なら何でも通り、文字列でない値と空だけが未設定になる。読み方と未設定の扱いは
// resolveRlmChildDurationMs と同じで、通知はしない。
test("resolveOutputLanguage reads any non-empty string and drops everything else", () => {
	expect(resolveOutputLanguage({ output: { language: "ja_JP" } })).toBe("ja_JP");
	expect(resolveOutputLanguage({ output: { language: "en" } })).toBe("en");
	expect(resolveOutputLanguage({ output: { language: " en-US " } })).toBe("en-US");
	expect(resolveOutputLanguage({ output: { language: "zh-Hans-CN" } })).toBe("zh-Hans-CN");
	// ロケール形式に合わない値もそのまま受理する (design D1)。
	expect(resolveOutputLanguage({ output: { language: "japanese" } })).toBe("japanese");
	expect(resolveOutputLanguage({ output: { language: "Written Cantonese（書面粵語）" } })).toBe(
		"Written Cantonese（書面粵語）",
	);
	const invalidSettings: unknown[] = [
		{},
		"not an object",
		{ output: null },
		{ output: {} },
		{ output: "ja_JP" },
		{ output: { language: 2 } },
		{ output: { language: true } },
		{ output: { language: null } },
		{ output: { language: ["ja_JP"] } },
		{ output: { language: "" } },
		{ output: { language: "   " } },
		// プロジェクトの設定ファイルは候補にしない: 渡されるのは全体の設定のオブジェクトだけ。
		{ language: "ja_JP" },
	];
	for (const settings of invalidSettings) {
		expect(resolveOutputLanguage(settings), JSON.stringify(settings)).toBeUndefined();
	}
});

// spec `output-language / 出力言語の節の中身`: 言語名はロケール形式なら Intl で `<英語名> / <現地語名>`、
// 2 つが同じなら 1 つ、形式外・英語名が無いタグは書かれた値のまま (design D2)。
test("resolveOutputLanguageName names a locale through Intl and keeps anything else as written", () => {
	expect(resolveOutputLanguageName("ja_JP")).toBe("Japanese (Japan) / 日本語 (日本)");
	expect(resolveOutputLanguageName("en_GB")).toBe("British English");
	expect(resolveOutputLanguageName("yue-Hant-HK")).toBe(
		"Cantonese (Traditional, Hong Kong SAR China) / 粵語 (繁體，中國香港特別行政區)",
	);
	// 形式外の値はそのまま。
	expect(resolveOutputLanguageName("Written Cantonese（書面粵語）")).toBe("Written Cantonese（書面粵語）");
	// Intl.Locale は受け付けるが英語名を持たないタグは値のまま。
	expect(resolveOutputLanguageName("ryu_JP")).toBe("ryu_JP");
});

test("reads a provider-qualified strong model setting", () => {
	expect(readStrongModelSetting({ models: { strong: "anthropic/claude-opus-4-7" } })).toEqual({
		provider: "anthropic",
		modelId: "claude-opus-4-7",
	});
	expect(readStrongModelSetting({ models: { strong: " anthropic / claude-opus-4-7 " } })).toEqual({
		provider: "anthropic",
		modelId: "claude-opus-4-7",
	});
});

test("keeps a bare strong model id unqualified", () => {
	expect(readStrongModelSetting({ models: { strong: "claude-opus-4-7" } })).toEqual({
		modelId: "claude-opus-4-7",
	});
	// Only the first separator splits the provider, so ids containing one survive.
	expect(readStrongModelSetting({ models: { strong: "openrouter/anthropic/claude-opus-4-7" } })).toEqual({
		provider: "openrouter",
		modelId: "anthropic/claude-opus-4-7",
	});
});

test("treats a blank strong model setting as unset", () => {
	for (const value of ["", "   ", "\t", "anthropic/", "/claude-opus-4-7"]) {
		expect(readStrongModelSetting({ models: { strong: value } })).toBeUndefined();
	}
	expect(readStrongModelSetting({})).toBeUndefined();
	expect(readStrongModelSetting({ models: {} })).toBeUndefined();
	expect(readStrongModelSetting(undefined)).toBeUndefined();
});

test("ignores a non-string strong model setting", () => {
	for (const value of [42, true, null, ["anthropic/claude-opus-4-7"]]) {
		expect(readStrongModelSetting({ models: { strong: value } })).toBeUndefined();
	}
	expect(readStrongModelSetting({ models: "anthropic/claude-opus-4-7" })).toBeUndefined();
	expect(readStrongModelSetting({ models: ["strong"] })).toBeUndefined();
});

test("reads routing settings from a pi settings object", () => {
	expect(readRoutingSettings({ defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" })).toEqual({
		defaultProvider: "anthropic",
		defaultModelId: "claude-sonnet-4-5",
	});
	expect(readRoutingSettings({ defaultProvider: "anthropic", models: { strong: " claude-opus-4-7 " } })).toEqual({
		defaultProvider: "anthropic",
		strong: { modelId: "claude-opus-4-7" },
	});
	expect(readRoutingSettings({})).toEqual({});
});

// spec "dual-model-routing / 既定ロールの読み取り": strong / 大文字小文字 / 設定が無い / banana / 空
test("reads the default role from models.role", () => {
	expect(readDefaultRoleSetting({ models: { role: "strong" } })).toBe("strong");
	expect(readDefaultRoleSetting({ models: { role: "STRONG" } })).toBe("strong");
	expect(readDefaultRoleSetting({ models: { role: " Normal " } })).toBe("normal");
});

test("treats an unusable default role setting as unset", () => {
	for (const value of ["banana", "", "   ", 42, true, null, ["strong"]]) {
		expect(readDefaultRoleSetting({ models: { role: value } })).toBeUndefined();
	}
	expect(readDefaultRoleSetting({})).toBeUndefined();
	expect(readDefaultRoleSetting({ models: {} })).toBeUndefined();
	expect(readDefaultRoleSetting({ models: "strong" })).toBeUndefined();
	expect(readDefaultRoleSetting(undefined)).toBeUndefined();
});

test("carries the default role into the routing settings", () => {
	expect(readRoutingSettings({ defaultProvider: "anthropic", models: { role: "STRONG" } })).toEqual({
		defaultProvider: "anthropic",
		defaultRole: "strong",
	});
	expect(readRoutingSettings({ models: { role: "banana" } })).toEqual({});
});

// spec "dual-model-routing / normal ロールの対象設定" and "ステップ設定の読み取り": a value spirits cannot
// read is unset, never a partial value and never a rewrite of the file.
test("unreadable routing settings fall back to unset", () => {
	// Normal target: type mismatch, empty, and a half spec are all unset.
	for (const value of [42, true, null, [], "", "   ", "local/", "/qwen3.8-flash"]) {
		expect(readRoutingSettings({ models: { normal: value } }).normal).toBeUndefined();
	}
	expect(readRoutingSettings({ models: { normal: "local/qwen3.8-flash" } }).normal).toEqual({
		provider: "local",
		modelId: "qwen3.8-flash",
	});
	expect(readRoutingSettings({ models: { normal: "qwen3.8-flash" } }).normal).toEqual({ modelId: "qwen3.8-flash" });

	// Role thinking levels: only a word of the vocabulary survives, in either casing.
	expect(readRoutingSettings({ models: { thinking: { normal: "HIGH", strong: "max" } } })).toEqual({
		thinking: { normal: "high", strong: "max" },
	});
	for (const value of ["banana", "", 4, null, true, ["high"]]) {
		expect(readRoutingSettings({ models: { thinking: { normal: value } } }).thinking).toBeUndefined();
	}
	expect(readRoutingSettings({ models: { thinking: "high" } }).thinking).toBeUndefined();

	// Step settings: an unlisted name, a non-object entry, and a value outside either vocabulary drop
	// out, while the readable part of the same step survives.
	expect(
		readRoutingSettings({
			models: {
				steps: {
					"opsx-teleport": { role: "strong" },
					"opsx-propose": { role: "STRONG", thinking: "banana" },
					"opsx-sync": { role: true },
					"opsx-new": "strong",
					steps: { role: "strong" },
				},
			},
		}),
	).toEqual({ steps: { "opsx-propose": { role: "strong" } } });
	expect(readRoutingSettings({ models: { steps: ["opsx-new"] } }).steps).toBeUndefined();
});

// spec "action-surface-guard / 動作モードの切り替え": 既定 enforce、3 つの完全一致、それ以外は enforce。
test("action guard mode defaults to enforce", () => {
	expect(readActionGuardMode({})).toBe(ACTION_GUARD_MODE_ENFORCE);
});

test("action guard mode takes each mode on an exact match", () => {
	expect(readActionGuardMode({ [ENV_ACTION_GUARD]: "enforce" })).toBe(ACTION_GUARD_MODE_ENFORCE);
	expect(readActionGuardMode({ [ENV_ACTION_GUARD]: "warn" })).toBe(ACTION_GUARD_MODE_WARN);
	expect(readActionGuardMode({ [ENV_ACTION_GUARD]: "off" })).toBe(ACTION_GUARD_MODE_OFF);
});

test("action guard mode resolves anything else to enforce", () => {
	for (const value of ["strict", "Warn", "", " enforce", "enforce ", "off\n", "OFF", "warn "]) {
		expect(readActionGuardMode({ [ENV_ACTION_GUARD]: value })).toBe(ACTION_GUARD_MODE_ENFORCE);
	}
});

test("bundled skills are enabled unless SPIRITS_BUNDLED_SKILLS=0", () => {
	expect(loadConfig({}).bundledSkills.enabled).toBe(true);
	for (const value of ["1", "true", "yes", ""]) {
		expect(loadConfig({ [ENV_BUNDLED_SKILLS]: value }).bundledSkills.enabled).toBe(true);
	}
	expect(loadConfig({ [ENV_BUNDLED_SKILLS]: "0" }).bundledSkills.enabled).toBe(false);
});
