/**
 * The `/spirits-role` settings list.
 *
 * The list is tested as what it is: a row builder over a snapshot, an edit handler that goes through the
 * command's own writes, and a pi-tui adapter that opens the screen and reloads once when it closes.
 *
 * Two kinds of test appear below, and the difference matters. A row-level test reads the rows the panel
 * builds and calls its `edit`, which is enough for what a row says. A screen-level test drives the
 * `SettingsList` the command handed `ctx.ui.custom()` with the keys a terminal would send — Enter, the
 * arrows, Escape — because the submenu plumbing lives in pi-tui, and a test that calls the row callbacks
 * directly cannot see a screen that will not close (spec `managed-commands` /
 * 一覧の候補は Esc で閉じられる).
 */

import { expect, test } from "bun:test";
import { getKeybindings, type KeyId, KeybindingsManager, setKeybindings, TUI_KEYBINDINGS } from "@earendil-works/pi-tui";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asExtensionApi, fakeModel, fakeModelRegistry, fakeTheme, slashCommandInfo } from "./host/fake-pi.ts";
import type { Component, ExtensionModelRegistry, PiModel } from "../src/types/host.ts";
import {
	COMMAND_SPIRITS_ROLE,
	ENV_AGENT_DIR,
	MODEL_ROLE_NORMAL,
	MODEL_ROLE_STRONG,
	SETTINGS_FILE_NAME,
	ROLE_MODEL_STATUS_KEY,
	ROLE_STATUS_KEY,
	STEP_DEFINITIONS,
} from "../src/constants.ts";
import type { IgnoredSetting, RoutingSettings } from "../src/config.ts";
import { readIgnoredSettings, readRoutingSettings } from "../src/config.ts";

/** The diagnostics scan of one settings object, the way the single-file path reads it. */
function ignoredOf(raw: unknown): readonly IgnoredSetting[] {
	return readIgnoredSettings({ user: { state: "content", content: raw } });
}
import { registerManagedCommands } from "../src/commands/register.ts";
import {
	missingStartersFor,
	modelChoices,
	openRolePanel,
	RolePanel,
	rowSetting,
	rowSubmenu,
	selectListTheme,
	settingsListTheme,
	stepRowValue,
	type PanelRead,
} from "../src/commands/role-panel.ts";
import type { RolePanelSnapshot } from "../src/commands/role-panel.ts";
import type { RoleWriteDeps } from "../src/commands/role-write.ts";
import { deleteGlobalSettingsPathIfPresent, writePathValue } from "../src/commands/settings-store.ts";
import { resolveRequestPlan } from "../src/routing/plan.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { createNotificationGuard, createRoutingRoute } from "../src/routing/router.ts";
import { modelKey } from "../src/routing/resolve.ts";
import { fakeCommandContext, FakePi } from "./routing/fake-pi.ts";
import { mergeSettingsPatch } from "./support.ts";
// The screen driver, the models every screen case resolves against, and the way to ask the same host for the
// report live in `role-screen.ts`, so `managed-role-status.test.ts` drives the same screen.
import { AUTO, driveScreen, DOWN, ENTER, ESCAPE, FAKE_MODEL, FAKE_STRONG, LOCKABLE, rowValueOn, screenText, statusLine, UP, type ScreenList, type ScreenRun } from "./role-screen.ts";

/**
 * A physical catalog entry that spells the routing model's name.
 *
 * An extension's provider namespace is not reserved, so a catalog can hold a real model at `spirits/auto`.
 * Only the virtual kind makes the routing model the routing model, and a surface that compared the name
 * alone would call this one the routing.
 */
const PHYSICAL_AUTO: PiModel = fakeModel("spirits", "auto", { api: "openai" });

/**
 * The candidate that widens a model row's list to every model that can answer.
 *
 * Its spelling is the implementation's choice (design Open Questions). The cases below reach it by its place —
 * the item above `unset` — and name its text only to check where that text has to appear, and that its
 * neighbours say nothing about the session's scope.
 */
const WIDEN_CANDIDATE = "all models";

// The words a candidate list must not say: the host's surface names, the scope's own vocabulary, and the
// gestures that pick a line. The list shows what can be chosen and nothing about why the set is what it is —
// `status` is where the scope and its operations are written (design Decision 6).
const SCOPE_VOCABULARY = ["model selector", "selector", "scoped", "scope", "enabledModels", "--models", "Enter", "Tab", "Space", "click"];

const SETTINGS: RoutingSettings = {
	defaultProvider: "compat-fake",
	defaultModelId: "fake-model",
	strong: { provider: "compat-fake", modelId: "fake-strong" },
};

/**
 * A model catalog in the shape the host reports.
 *
 * The rows describe what the routing would reach, and that is a question about this object: which models
 * exist and which providers have credentials. Passing a real one is what makes a row description say
 * something a test can trust.
 */
function registry(models: readonly PiModel[], authed: readonly string[] = ["compat-fake"]): ExtensionModelRegistry {
	return fakeModelRegistry({
		getAvailable: () => models.filter((model) => authed.includes(model.provider)),
		find: (provider, modelId) => models.find((model) => model.provider === provider && model.id === modelId),
		hasConfiguredAuth: (model) => authed.includes(model.provider),
	});
}

function snapshot(overrides: Partial<RolePanelSnapshot> = {}): RolePanelSnapshot {
	return {
		lock: "normal",
		settings: SETTINGS,
		lookup: registry([FAKE_MODEL, FAKE_STRONG]),
		sessionThinkingLevel: "medium",
		modelChoices: modelChoices([AUTO, FAKE_MODEL, FAKE_STRONG]),
		missingStarters: new Set<string>(),
		...overrides,
	};
}

/** The row of a panel by id, which is how every test here finds what it is checking. */
function rowOf(panel: RolePanel, id: string) {
	const row = panel.rows().find((candidate) => candidate.id === id);
	if (!row) throw new Error(`no row ${id}`);
	return row;
}

/** A panel over a fixed snapshot, with the writes replaced by recorders. */
function panelOf(
	overrides: Partial<RolePanelSnapshot> = {},
	writes: Partial<RoleWriteDeps> = {},
	hooks: { lockDrawn?: (role: string) => void } = {},
) {
	const locked: Array<{ path: readonly string[]; value: unknown }> = [];
	const locks: string[] = [];
	const panel = new RolePanel(
		() => snapshot(overrides),
		{
			lockRole: (role) => locks.push(role),
			patchSettings: () => {},
			patchSettingsPath: (path, value) => locked.push({ path, value }),
			// The file holds every key a row built here was read from. A panel-level case that means "nothing is
			// saved" says so through the snapshot, and the screen cases answer this through `driveScreen`.
			settingsPathExists: () => true,
			deleteSettingsPathIfPresent: () => true,
			...writes,
		},
		hooks,
	);
	return { panel, locked, locks };
}

// --- the rows ---------------------------------------------------------------------------------

// spec scenario "一覧の開閉": one row per setting, and every row that pi-tui draws has to carry the
// fields it reads. A row without a `description` or a `currentValue` renders as a blank line the user
// cannot tell apart from a setting that is off.
test("rows carry every required field", () => {
	const { panel } = panelOf();
	const rows = panel.rows();

	// The lock, the two roles' model and thinking, one row for every listed step, and the save target
	// that closes the list: a step is a pair of settings shown as one setting, not two rows (spec
	// 一覧のステップの行は 2 段で選ぶ). There is no action row and no separator, so every row carries a
	// label, a description, a value, and candidates (spec `managed-commands` / 一覧の開閉,
	// 区行は操作を受け付けない).
	expect(rows).toHaveLength(1 + 2 * 2 + STEP_DEFINITIONS.length + 1);
	for (const row of rows) {
		expect(row.id.length).toBeGreaterThan(0);
		expect(row.label.length).toBeGreaterThan(0);
		expect(row.description.length).toBeGreaterThan(0);
		expect(row.currentValue.length).toBeGreaterThan(0);
		expect(Array.isArray(row.values)).toBe(true);
		// A model row carries the candidates it shows and the values a write accepts apart from each other, and
		// both end with the way back to unset: no model row opens with nothing to offer (spec
		// `managed-commands` / 一覧のロールのモデルの行が受け付ける値).
		if (row.models === true) {
			expect(row.values.at(-1)).toBe("unset");
			expect(row.accepted?.at(-1)).toBe("unset");
		}
		// Every row but the lock and the save target names the setting it changes: a role's item by its own
		// id, a step by the two halves its submenu writes. The save target chooses where the edits write
		// and names no setting of its own (spec `managed-commands` / 一覧は保存先を切り替えられる).
		if (row.step !== undefined) {
			for (const item of ["role", "thinking"]) expect(rowSetting(`${row.id}.${item}`)).toBeDefined();
		} else if (row.id !== "lock" && row.id !== "save-target") {
			expect(rowSetting(row.id)).toBeDefined();
		}
	}
	// The lock leads, and the save target closes the list on the project by default.
	expect(rows[0]?.id).toBe("lock");
	expect(rows.at(-1)?.id).toBe("save-target");
	expect(rows.at(-1)?.currentValue).toBe("project");
	expect(rows.at(-1)?.values).toEqual(["project", "user"]);
	expect(rowSetting("lock")).toBeUndefined();
	expect(rowSetting("save-target")).toBeUndefined();

	// The rows the spec lists by name are all there.
	const ids = rows.map((row) => row.id);
	for (const id of ["lock", "normal.model", "normal.thinking", "strong.model", "strong.thinking", "step:opsx-propose"]) {
		expect(ids).toContain(id);
	}
	// A step is one row, so its halves are never listed apart.
	expect(ids).not.toContain("step:opsx-propose.role");
	expect(ids).not.toContain("step:opsx-propose.thinking");
});

// The pair is one value on the row, spelled the way the command spells it.
test("a step row shows its pair as one value", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, steps: { "opsx-propose": { role: "strong", thinking: "low" } } } });

	expect(rowOf(panel, "step:opsx-propose").currentValue).toBe("strong / low");
	// Nothing set is not nothing shown: the row says `unset` for each half it holds nothing for.
	expect(rowOf(panel, "step:opsx-apply").currentValue).toBe("unset / unset");
	// And the value splits back into the halves the submenu preselects.
	expect(stepRowValue("strong / low")).toEqual({ role: "strong", thinking: "low" });
	expect(stepRowValue("unset / unset")).toEqual({ role: "unset", thinking: "unset" });
});

// spec "一覧の説明は実際の解決結果を示す": the description names the model that would answer, which is
// not the same statement as "this is what the settings file holds". A row that read the settings would
// call an unusable target the answer, and the user would only find out from a request.
test("an unusable target row names the model that answers", () => {
	const unknown = panelOf({
		settings: { ...SETTINGS, strong: { provider: "compat-fake", modelId: "ghost" } },
		lookup: registry([FAKE_MODEL, FAKE_STRONG]),
	});
	const goneRow = rowOf(unknown.panel, "strong.model");
	expect(goneRow.description).toContain("cannot use what is set");
	expect(goneRow.description).toContain("runs compat-fake/fake-model");

	// A reference whose provider has no credentials is unusable the same way.
	const unauthenticated = panelOf({ lookup: registry([FAKE_MODEL, FAKE_STRONG], []) });
	expect(rowOf(unauthenticated.panel, "strong.model").description).toContain("cannot use what is set");

	// A usable target says so plainly, with the setting behind it.
	const usable = panelOf();
	expect(rowOf(usable.panel, "strong.model").description).toContain("strong answers with compat-fake/fake-strong");

	// A value the settings reader dropped is neither unset nor unusable: the file holds something routing
	// refused to read, and only the ignored list says so.
	const unreadable = panelOf({
		settings: { ...SETTINGS, strong: undefined },
		ignored: [{ path: "models.strong", reason: "is not a model reference", scope: "user" }],
	});
	expect(rowOf(unreadable.panel, "strong.model").description).toContain("cannot read");
	expect(rowOf(unreadable.panel, "strong.model").description).toContain("is not a model reference");
});

// spec scenario "読めない normal でも実際に応答するモデルを出す": a `models.normal` the reader dropped is
// a diagnosis, not a replacement for the answer — the row still names the model that will handle the
// request, and the reason the setting is not used.
test("an unreadable normal still names the answering model", () => {
	const { panel } = panelOf({
		lookup: registry([FAKE_MODEL, FAKE_STRONG]),
		ignored: [{ path: "models.normal", reason: "not a model reference", scope: "user" }],
	});

	const description = rowOf(panel, "normal.model").description;
	expect(description).toContain("models.normal");
	expect(description).toContain("not a model reference");
	expect(description).toContain("compat-fake/fake-model");
});

// The same rule read on strong, which is the role that has to fall back rather than answer: the diagnosis
// stays, and the same line names the model a strong request runs on. The spelling is the one the unusable
// target already uses — `runs <model> (<where it came from>)` — and the row's own warning is what says the
// request runs normal (spec `managed-commands` / 一覧の説明は実際の解決結果を示す: 読めない設定値の診断).
test("an unreadable strong row names the model a strong request runs on", () => {
	const deep: PiModel = fakeModel("deep-fake", "a", { api: "openai" });
	const raw = { models: { strong: 42, normal: "deep-fake/a" } };
	const { panel } = panelOf({
		settings: readRoutingSettings(raw),
		lookup: registry([deep], ["deep-fake"]),
		ignored: ignoredOf(raw),
	});

	const description = rowOf(panel, "strong.model").description;
	expect(description).toContain("models.strong");
	expect(description).toContain("not a provider/id or model id");
	expect(description).toContain("runs deep-fake/a (models.normal)");
	expect(description).toContain("these requests run normal");
});

// With no normal to answer on either, the row keeps saying there is no answering model. It does not invent
// one to fill the line.
test("an unreadable strong row with no normal still says nothing answers", () => {
	const raw = { models: { strong: 42, normal: 42 } };
	const { panel } = panelOf({
		settings: readRoutingSettings(raw),
		ignored: ignoredOf(raw),
	});

	const description = rowOf(panel, "strong.model").description;
	expect(description).toContain("not a provider/id or model id");
	expect(description).toContain("runs nothing");
});

// spec scenario "振り分けが無効なときは仮定法で述べる": the model a row names in place of a strong it cannot use
// follows the same verb rule as every other answer on the screen, because the row describes a resolution the
// session is not running on. `status` states that same resolution in the present tense, so this is read off
// the row: an off session whose row said `runs <model>` promised a model it will not use.
test("an unreadable strong row names its substitute in the conditional while the routing is off", () => {
	const deep: PiModel = fakeModel("deep-fake", "a", { api: "openai" });
	const raw = { models: { strong: 42, normal: "deep-fake/a" } };
	const { panel } = panelOf({
		settings: readRoutingSettings(raw),
		lookup: registry([deep], ["deep-fake"]),
		ignored: ignoredOf(raw),
		routingOff: true,
		currentModel: "deep-fake/a",
	});

	const description = rowOf(panel, "strong.model").description;
	// The lead still states the assumption the rest of the row reads under, and the substitute is named on it.
	expect(description).toContain("routing is off while deep-fake/a is selected");
	expect(description).toContain("would run deep-fake/a (models.normal)");
	expect(description).not.toContain("; runs ");
});

// The last successful response is a target the settings file cannot show at all, and it is the one a
// normal request falls back to. A description that ignored it would call normal unset while a request was
// answering on it (spec `dual-model-routing` / normal の対象解決).
test("a normal row names the last response when that is what answers", () => {
	const { panel } = panelOf({ settings: { defaultProvider: "other", defaultModelId: "gone" }, previous: FAKE_MODEL });

	expect(rowOf(panel, "normal.model").description).toContain("compat-fake/fake-model");
	expect(rowOf(panel, "normal.model").description).not.toContain("has no model of its own");
});

// spec scenario "ステップの既定ロールで走っている間もロックの行はロックを出す": the lock row is the lock,
// and the role the running step takes belongs on the step's row.
test("the lock row shows the lock during a strong-default step", () => {
	const running = {
		name: "sprt-opsx-verify-deep",
		defaultRole: "strong",
		continuing: false,
		starters: ["/skill:sprt-opsx-verify-deep"],
	};
	const { panel } = panelOf({ lock: "normal", step: running });

	expect(rowOf(panel, "lock").currentValue).toBe("normal");
	expect(rowOf(panel, "lock").description).toContain("The sprt-opsx-verify-deep step is running and runs strong");
	expect(rowOf(panel, "step:sprt-opsx-verify-deep").description).toContain("Runs strong, its step-list default");
});

// The notice a command sends has nowhere to go in a list, so the lock row says it instead (spec
// `managed-commands` / 設定時の警告は書き込んだ値で判定し、一覧では行の説明で伝える).
test("the lock row carries the warnings a command would notify", () => {
	const strongWithNothing = panelOf({ lock: "strong", settings: { defaultProvider: "compat-fake", defaultModelId: "fake-model" }, lookup: registry([FAKE_MODEL]) });
	expect(rowOf(strongWithNothing.panel, "lock").description).toContain("strong has no usable model");

	// The other half of the notice: a session on a physical model is not routed at all.
	const off = panelOf({ lock: "normal", routingOff: true });
	expect(rowOf(off.panel, "lock").description).toContain("routing is off");

	// And the way out of a step, which is the thing a user reading this row is most likely after.
	expect(rowOf(off.panel, "lock").description).toContain("/spirits-clear");
});

// The lock row is the one surface that also names the model behind the role the strong requests fall back
// to: "these requests run normal" on a row this wide leaves the reader to work out which model that is, and
// the row already resolves it for every other row (spec `managed-commands` / 一覧の説明は実際の解決結果を示す:
// 設定済みで使えない対象の行には、使えない旨とその理由、代わりに応答するモデルを出す).
test("the lock row names the model that answers in place of a strong with nothing to run on", () => {
	const settings: RoutingSettings = { defaultProvider: "compat-fake", defaultModelId: "fake-model" };
	const routed = panelOf({ lock: MODEL_ROLE_STRONG, settings, lookup: registry([FAKE_MODEL]) });
	expect(rowOf(routed.panel, "lock").description).toContain(
		"strong has no usable model, so these requests run normal on compat-fake/fake-model.",
	);

	// An off session gets the conditional verb the rest of its rows use, with the same model named on it.
	const off = panelOf({
		lock: MODEL_ROLE_STRONG,
		settings,
		lookup: registry([FAKE_MODEL]),
		routingOff: true,
		currentModel: "compat-fake/fake-model",
	});
	expect(rowOf(off.panel, "lock").description).toContain(
		"strong has no usable model, so these requests would run normal on compat-fake/fake-model.",
	);

	// Where nothing answers normal either, the row keeps the sentence it has always had rather than naming
	// the `unresolved` of the resolution as if it were a model.
	const nothing = panelOf({
		lock: MODEL_ROLE_STRONG,
		settings: { defaultProvider: "nowhere", defaultModelId: "gone" },
		lookup: registry([]),
	});
	expect(rowOf(nothing.panel, "lock").description).toContain("so these requests run normal. set one with");
});

// spec scenario "一覧の説明は実際の解決結果を示す" for a step: the row describes what a request in that
// step would do, which is the same resolution the route reaches, and not the two settings alone
// (d-verify2 C-2: the model, the level, and whether the step continues).
test("a step row names the model that answers and whether it continues", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, steps: { "opsx-apply": { role: "strong", thinking: "high" } } } });

	const description = rowOf(panel, "step:opsx-apply").description;
	expect(description).toContain("Runs strong, which you set");
	expect(description).toContain("It answers with compat-fake/fake-strong");
	expect(description).toContain("It asks for high");
	// A continuing step is the one that keeps costing the user the step's model, so the row says which it is.
	expect(description).toContain("continues after its run");
	expect(rowOf(panel, "step:sprt-opsx-verify-deep").description).toContain("ends with its run");
});

// A step set to strong is where the warning has to appear: the lock row only sees the step that happens to
// be running, so setting a step from the list would otherwise warn nowhere at all (design Decision 4).
test("a step set to strong warns on its row when strong has nothing to run on", () => {
	const { panel } = panelOf({
		settings: { defaultProvider: "compat-fake", defaultModelId: "fake-model", steps: { "opsx-propose": { role: "strong" } } },
		lookup: registry([FAKE_MODEL]),
	});

	const description = rowOf(panel, "step:opsx-propose").description;
	expect(description).toContain("strong has no usable model");
	// And it names what answers instead of leaving the user to guess.
	expect(description).toContain("compat-fake/fake-model");
});

// spec scenario "強が落ちるステップの行は normal のレベルを示す": the step row asks for the level the
// request will carry. A strong that has nothing to run on answers normal, so normal's level goes out;
// a row that resolved thinking on the requested role would name a level no request sends (d-verify3 C-1).
test("a step row names the level its requests carry when strong falls back", () => {
	const settings: RoutingSettings = {
		defaultProvider: "compat-fake",
		defaultModelId: "fake-model",
		thinking: { normal: "low", strong: "max" },
		steps: { "opsx-propose": { role: "strong" } },
	};
	const lookup = registry([FAKE_MODEL]);
	const { panel } = panelOf({ settings, lookup });

	const step = STEP_DEFINITIONS.find((candidate) => candidate.name === "opsx-propose")!;
	const routed = createRoutingRoute({
		phase: { current: () => "strong", step: () => step },
		readSettings: () => settings,
		guard: createNotificationGuard(),
	})(
		{ model: fakeModel("spirits", "auto"), thinkingLevel: "medium", reason: "user", messages: [] },
		{ modelRegistry: lookup, ui: { notify: () => {} } } as unknown as Parameters<ReturnType<typeof createRoutingRoute>>[1],
	) as { model: PiModel; thinkingLevel?: string };

	const description = rowOf(panel, "step:opsx-propose").description;
	expect(description).toContain(`It answers with ${modelKey(routed.model)}.`);
	expect(description).toContain(`It asks for ${routed.thinkingLevel}.`);
	expect(description).not.toContain("It asks for max");
});

// spec "一覧の説明は実際の解決結果を示す", read with design Decision 11's note on d-verify4 W-2: strong with
// nothing saved answers on normal's model, and the row has to name that model rather than stop at the word
// "normal" — which is what the row for a configured-but-unusable strong already does. The expected model
// comes from the route under the same conditions, not from the test.
test("an unset strong model row names the model that answers", () => {
	const settings: RoutingSettings = { defaultProvider: "compat-fake", defaultModelId: "fake-model" };
	const lookup = registry([FAKE_MODEL, FAKE_STRONG]);
	const { panel } = panelOf({ settings, lookup });

	const routed = createRoutingRoute({
		phase: { current: () => MODEL_ROLE_STRONG },
		readSettings: () => settings,
		guard: createNotificationGuard(),
	})(
		{ model: fakeModel("spirits", "auto"), thinkingLevel: "medium", reason: "user", messages: [] },
		{ modelRegistry: lookup, ui: { notify: () => {} } } as unknown as Parameters<ReturnType<typeof createRoutingRoute>>[1],
	) as { model: PiModel };

	expect(rowOf(panel, "strong.model").description).toContain(`runs normal on ${modelKey(routed.model)}`);
});

// spec scenario "使えない strong の thinking レベルの行": the row names the level a strong request
// actually carries when it falls back to normal, not the strong setting that has nowhere to run.
test("the strong thinking row names the level a fallback carries", () => {
	const settings: RoutingSettings = {
		defaultProvider: "compat-fake",
		defaultModelId: "fake-model",
		thinking: { normal: "low", strong: "max" },
	};
	const { panel } = panelOf({ settings, lookup: registry([FAKE_MODEL]) });

	const description = rowOf(panel, "strong.thinking").description;
	expect(description).toContain("strong requests run normal");
	expect(description).toContain("low");
	expect(description).not.toContain("carry max");
});

// A step that only sets a level has no role of its own, and the row has to say that rather than
// "nothing is set": the level is a setting the user made (d-verify3 G-2).
test("a step with only a level set says no role is set", () => {
	const { panel } = panelOf({
		settings: { ...SETTINGS, steps: { "opsx-propose": { thinking: "low" } } },
	});

	const description = rowOf(panel, "step:opsx-propose").description;
	expect(description).toContain("No role is set");
	expect(description).toContain("It asks for low");
});

// spec scenario "ロール未指定のステップはロックに従う旨、既定ロールが効いている行はその旨".
test("a step tells a lock it follows from a default it inherited", () => {
	const following = panelOf({ lock: "strong", settings: { ...SETTINGS, steps: { "opsx-apply": { thinking: "low" } } } });
	expect(rowOf(following.panel, "step:opsx-apply").description).toContain("follows the lock (strong)");
	expect(rowOf(following.panel, "step:opsx-apply").description).toContain("It asks for low");

	const defaulted = panelOf();
	const review = rowOf(defaulted.panel, "step:sprt-opsx-review-change").description;
	expect(review).toContain("step-list default");
	expect(review).toContain("Unset follows the lock");
});

// spec scenario "開始コマンドが無いステップ": the row says so and stays editable.
test("marks a step whose starters are absent", () => {
	const present = [
		slashCommandInfo("skill:openspec-apply-change", "skill"),
		slashCommandInfo("opsx-propose", "prompt"),
	];
	const missing = missingStartersFor(present);
	expect(missing.has("opsx-apply")).toBe(false);
	expect(missing.has("opsx-archive")).toBe(true);

	const { panel, locked } = panelOf({ missingStarters: missing });
	expect(rowOf(panel, "step:opsx-archive").description).toContain("none of its starter commands");
	// Setting it is still accepted; the skill may arrive tomorrow.
	panel.edit("step:opsx-archive.role", "strong");
	expect(locked).toEqual([{ path: ["models", "steps", "opsx-archive", "role"], value: "strong" }]);
});

// spec scenario "開始コマンドが無いステップ": an extension command of the same name is not a starter,
// because pi handles it before it ever fires `input` and so no step can open through it. The list and the
// phase have to count the same commands (design Decision 9).
test("an extension command is not a starter", () => {
	const extensionOnly = missingStartersFor([
		slashCommandInfo("opsx-propose", "extension"),
		slashCommandInfo("spirits-role", "extension"),
	]);
	expect(extensionOnly.has("opsx-propose")).toBe(true);

	// The same name from a template is a starter, and then the step is not missing.
	expect(missingStartersFor([slashCommandInfo("opsx-propose", "prompt")]).has("opsx-propose")).toBe(false);
});

// --- the writes -------------------------------------------------------------------------------

// spec "一覧での編集はコマンドと同じ書き込みを行う": the key path a list edit writes is the path the
// command's own grammar produces for the same change.
test("an edit writes through the same settings path", () => {
	const { panel, locked, locks } = panelOf();

	panel.edit("lock", "strong");
	panel.edit("strong.model", "compat-fake/fake-strong");
	panel.edit("normal.thinking", "high");
	panel.edit("step:opsx-propose.role", "unset");

	// The lock goes through the same role-lock the command runs, not through a settings path.
	expect(locks).toEqual(["strong"]);
	expect(locked).toEqual([
		{ path: ["models", "strong"], value: "compat-fake/fake-strong" },
		{ path: ["models", "thinking", "normal"], value: "high" },
		{ path: ["models", "steps", "opsx-propose", "role"], value: undefined },
	]);
});

// spec scenario "書き込みの失敗後は表示が戻る": the rows are read from the settings, so a write that
// never landed cannot leave the screen showing a value nobody saved.
test("a failed write restores the row", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, thinking: { normal: "low" } } }, {
		patchSettingsPath: () => {
			throw new Error("EACCES: permission denied");
		},
	});

	const before = rowOf(panel, "normal.thinking");
	const result = panel.edit("normal.thinking", "max");
	const after = rowOf(panel, "normal.thinking");

	expect(result.saved).toBe(false);
	expect(result.message).toContain("EACCES");
	expect(after.currentValue).toBe(before.currentValue);
	expect(after.currentValue).toBe("low");
	// A row the file refused does not count as a change waiting for a reload.
	expect(panel.hasWrites()).toBe(false);
});

// spec scenario "書き込みの失敗後は表示が戻る" for a step: the pair is one row, so either half's refusal is
// written on that row rather than on a half-row the screen no longer has.
test("a refused step write names the step row", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, steps: { "opsx-apply": { role: "normal", thinking: "low" } } } }, {
		patchSettingsPath: (path) => {
			if (path.at(-1) === "role") throw new Error("EACCES: permission denied");
		},
	});

	expect(panel.edit("step:opsx-apply.role", "strong").saved).toBe(false);

	const step = rowOf(panel, "step:opsx-apply");
	expect(step.description).toContain("not saved:");
	expect(step.description).toContain("EACCES");
	expect(rowOf(panel, "lock").description).not.toContain("not saved:");
});

// spec "一覧での編集はコマンドと同じ書き込みを行う": a model row accepts only what it offered, because a
// value the row never listed is a value nobody chose.
test("the model row offers the available models without the routing model", () => {
	const { panel, locked } = panelOf();

	const row = rowOf(panel, "strong.model");
	expect(row.values).toContain("compat-fake/fake-strong");
	expect(row.values).toContain("compat-fake/fake-model");
	expect(row.values).not.toContain("spirits/auto");
	// `unset` is the last choice, so a row can be returned to unset from the same screen.
	expect(row.values.at(-1)).toBe("unset");

	panel.edit("strong.model", "compat-fake/fake-strong");
	expect(locked).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);
});

// spec scenario "一覧の候補も api 値で除く": the exclusion reads the api, not the provider or the name, so
// a virtual model another extension registered is excluded too.
test("the model row drops every virtual model by its api", () => {
	const foreign = fakeModel("other", "router", { api: "pi-virtual" });
	const named = fakeModel("compat-fake", "auto-pilot", { name: "Auto Pilot", api: "openai" });
	const { panel } = panelOf({ modelChoices: modelChoices([AUTO, foreign, named, FAKE_MODEL]) });

	const values = rowOf(panel, "normal.model").values;
	expect(values).toContain("compat-fake/auto-pilot");
	expect(values).toContain("compat-fake/fake-model");
	expect(values).not.toContain("spirits/auto");
	expect(values).not.toContain("other/router");
});

// spec "managed-commands / ロールのモデルの候補はセッションのモデルスコープに従う" and
// 「一覧のロールのモデルの行が受け付ける値」: the two sets one function builds. The scope cuts the candidates
// and nothing else, because a role's target is resolved and written without regard to it.
test("the candidate sets cut the models that can answer by the scope", () => {
	const scope = (names: readonly string[]) => new Set(names);

	// No scope is pi's own spelling of "this session limits nothing", and then the candidates are everything.
	const unscoped = modelChoices([AUTO, FAKE_MODEL, FAKE_STRONG]);
	expect(unscoped.all).toEqual(["compat-fake/fake-model", "compat-fake/fake-strong"]);
	expect(unscoped.display).toEqual(unscoped.all);
	expect(unscoped.narrowed).toBe(false);

	// A scope that leaves one of them out narrows the display, and the write goes on taking both.
	const partial = modelChoices([AUTO, FAKE_MODEL, FAKE_STRONG], scope(["compat-fake/fake-model", "spirits/auto"]));
	expect(partial.display).toEqual(["compat-fake/fake-model"]);
	expect(partial.narrowed).toBe(true);
	expect(partial.accepted).toEqual([...partial.all, "unset"]);

	// A scope that covers every model that can answer narrows nothing, entries it holds beyond them included.
	const covering = modelChoices([FAKE_MODEL, FAKE_STRONG], scope(["compat-fake/fake-model", "compat-fake/fake-strong", "spirits/auto"]));
	expect(covering.display).toEqual(covering.all);
	expect(covering.narrowed).toBe(false);

	// A scope of the routing model alone leaves no candidate, and that is a narrowed display rather than an
	// escape back to the full list: the row and the host's selector open on the same empty set.
	const virtualOnly = modelChoices([AUTO, FAKE_MODEL, FAKE_STRONG], scope(["spirits/auto"]));
	expect(virtualOnly.display).toEqual([]);
	expect(virtualOnly.narrowed).toBe(true);

	// A name the scope holds that cannot answer is no candidate — `ctx.scopedModels` records a resolution, and a
	// candidate has to be a model the write can use the moment it is chosen. Nor does it count as narrowing:
	// the switch offers the models that can answer, and it has nothing left to offer here.
	const stale = modelChoices([FAKE_STRONG], scope(["compat-fake/fake-model", "compat-fake/fake-strong"]));
	expect(stale.display).toEqual(["compat-fake/fake-strong"]);
	expect(stale.narrowed).toBe(false);

	// With nothing that can answer, the only value a write accepts is the way back to unset, and the switch to
	// every model is not in it: the switch is a display state, never a target (design Decision 4).
	const none = modelChoices([]);
	expect(none.all).toEqual([]);
	expect(none.display).toEqual([]);
	expect(none.narrowed).toBe(false);
	expect(none.accepted).toEqual(["unset"]);
});

// spec scenarios "利用できるモデルが無ければ書き込まない" and "利用できる物理モデルが 0 件でも解除は選べる":
// an empty catalog is a real state, and it leaves the row a candidate rather than nothing to offer.
test("an empty model list offers only the way back to unset", () => {
	const { panel, locked } = panelOf({ modelChoices: modelChoices([]) });

	const row = rowOf(panel, "normal.model");
	// The row is no longer a row with nothing to offer: the way back to unset is always a candidate, so the
	// screen never writes where the user chose nothing, and it never shows an empty list either.
	expect(row.values).toEqual(["unset"]);
	// The row still says what normal answers with today, so the screen is not blank about it.
	expect(row.description).toContain("pi's default model");
	// Nothing that can answer also means nothing to widen to, so the row carries no switch candidate here —
	// and a value outside the accepted set, an empty one or a name the catalog does not hold, writes nothing.
	expect(row.values).not.toContain(WIDEN_CANDIDATE);
	expect(panel.edit("normal.model", "").saved).toBe(false);
	expect(panel.edit("normal.model", "somewhere/nothing").saved).toBe(false);
	expect(locked).toEqual([]);
});

// spec scenarios "切り替えた先のモデルを選ぶとコマンドと同じ書き込みになる" and "受理集合にない値では設定を書かない",
// read at the row: a narrowed candidate list does not narrow the write, and a value outside the accepted set
// is refused without touching the file.
test("a narrowed row writes a model it does not display and nothing it does not accept", () => {
	const { panel, locked } = panelOf({ modelChoices: modelChoices([FAKE_MODEL, FAKE_STRONG], new Set(["compat-fake/fake-model"])) });

	const row = rowOf(panel, "strong.model");
	// One model shown, then the switch, then `unset`, and both models behind the write. The switch's spelling
	// carries no `/`, so it cannot name a model reference (design Decision 4).
	expect(row.values).toHaveLength(3);
	expect(row.values[0]).toBe("compat-fake/fake-model");
	expect(row.values.at(-1)).toBe("unset");
	const widened = row.values[1]!;
	expect(widened).not.toContain("/");
	expect(widened).not.toBe("unset");
	expect(row.accepted).toEqual(["compat-fake/fake-model", "compat-fake/fake-strong", "unset"]);

	// The model the scope hides is the one the switched list offers, and writing it is the command's write.
	expect(panel.edit("strong.model", "compat-fake/fake-strong").saved).toBe(true);
	expect(locked).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);

	// The virtual routing model, an empty value, and the switch's own value are outside the accepted set.
	expect(panel.edit("strong.model", "spirits/auto").saved).toBe(false);
	expect(panel.edit("strong.model", "").saved).toBe(false);
	expect(panel.edit("strong.model", widened).saved).toBe(false);
	expect(locked).toHaveLength(1);
});

// spec "一覧のロックの行は保存に失敗してもセッションのロックを示す": the session keeps the lock a list
// edit applied, the row keeps showing it, and the badge goes up anyway.
test("a failed lock save keeps the session lock on the row", () => {
	let lock = "normal";
	const drawn: string[] = [];
	const panel = new RolePanel(
		() => snapshot({ lock }),
		{
			// The session takes the lock; only the settings file refuses it.
			lockRole: (role) => {
				lock = role;
			},
			patchSettings: () => {
				throw new Error("EACCES: the settings file is read-only");
			},
			patchSettingsPath: () => {},
			settingsPathExists: () => true,
			deleteSettingsPathIfPresent: () => true,
		},
		{ lockDrawn: (role) => drawn.push(role) },
	);

	const result = panel.edit("lock", "strong");

	expect(result.saved).toBe(false);
	expect(lock).toBe("strong");
	expect(rowOf(panel, "lock").currentValue).toBe("strong");
	expect(rowOf(panel, "lock").description).toContain("not saved:");
	expect(rowOf(panel, "lock").description).toContain("read-only");
	// The badge is drawn whatever the file answered: the session really is locked.
	expect(drawn).toEqual(["strong"]);
});

// spec scenario "書き込んだ直後の行の説明": the host's settings stay as they were until the reload that
// closes the screen, so the list has to carry its own writes into the next read. Without that, the row
// the user just edited keeps describing the model the session has already left.
test("a row follows the write it just made", () => {
	const file: Record<string, unknown> = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	// The same fold `register.ts` does: the writes applied to the raw settings object with the primitive
	// the write itself uses, then read back through the settings reader.
	const read: PanelRead = (written) => {
		const raw = written.reduce<unknown>((current, change) => writePathValue(current, change.path, change.value), file);
		return snapshot({ settings: readRoutingSettings(raw) });
	};
	const panel = new RolePanel(read, {
		lockRole: () => {},
		patchSettings: () => {},
		patchSettingsPath: () => {},
		settingsPathExists: () => true,
		deleteSettingsPathIfPresent: () => true,
	});

	const before = rowOf(panel, "strong.model");
	expect(before.currentValue).toBe("unset");
	expect(before.description).toContain("has no model of its own");

	expect(panel.edit("strong.model", "compat-fake/fake-strong").saved).toBe(true);

	const after = rowOf(panel, "strong.model");
	// Both halves move: a value that updated while the description stayed on the old target would leave
	// the screen naming a model the settings no longer hold.
	expect(after.currentValue).toBe("compat-fake/fake-strong");
	expect(after.description).toContain("strong answers with compat-fake/fake-strong");
	expect(after.description).not.toContain("has no model of its own");
});

// --- the row order ---------------------------------------------------------------------------

// spec scenario "一覧の開閉" and scenario "区行は操作を受け付けない": `role lock` leads, the two roles' model and
// thinking follow, then the steps, and neither an action row nor a blank separator stands in front of them.
test("the rows are role lock, roles, steps", async () => {
	const run = await driveScreen(() => {});
	const shown = run.text();

	const lines = shown.split("\n");
	expect(lines[0]).toContain("role lock");
	expect(lines[1]).toContain("normal model");
	expect(lines[2]).toContain("normal thinking");
	expect(lines[3]).toContain("strong model");
	expect(lines[4]).toContain("strong thinking");
	expect(lines[5]).toContain("opsx-propose");
	expect(shown).not.toContain(`use ${MODEL_ROLE_NORMAL}`);
	expect(shown).not.toContain(`use ${MODEL_ROLE_STRONG}`);

	// No row line is blank: the separator took the cursor and the scroll like a setting and did nothing with
	// either, and it is gone with the row it separated. The first twelve lines are the visible rows, and the
	// cursor on the lock row puts the lock's own description under them.
	const rowLines = lines.slice(0, 12);
	expect(rowLines.every((line) => line.trim() !== "")).toBe(true);
	expect(shown).toContain("Requests run on the locked role");

	// Enter on the first row opens the ordinary lock candidates, which is the only action that row has.
	const lockCandidates = await driveScreen((list) => {
		list.handleInput(ENTER);
	});
	expect(lockCandidates.text()).toContain("normal");
	expect(lockCandidates.text()).toContain("strong");
});

// spec "一覧での編集はコマンドと同じ書き込みを行う" の「書き込みの失敗後は表示が戻る」と「閉じるときに 1 回だけ
// 再読み込む」を並べて読む: the earlier edit's write and its close-time reload survive a later edit the host
// refused, and the failure stays on the row that was pressed.
test("a failed edit keeps an earlier edit and its reload", async () => {
	let refuse = false;
	const run = await driveScreen((list) => {
		list.selectItem("normal.thinking");
		list.handleInput(ENTER);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(ENTER);
		// The first edit landed; from here the file refuses.
		refuse = true;
		list.selectItem("strong.thinking");
		list.handleInput(ENTER);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(ENTER);
		expect(screenText(list)).toContain("not saved:");
	}, { fail: () => refuse });

	// The earlier write stands, the refused row names the refusal, and the screen is still open.
	expect(run.written).toEqual([{ path: ["models", "thinking", "normal"], value: "high" }]);
	expect(run.text()).toContain("read-only");
	expect(run.text()).toContain("role lock");
	expect(run.closes()).toBe(0);
	// The one close-time reload belongs to the edit that landed, and the later failure neither adds one nor
	// takes it away.
	expect(run.reloads).toBe(1);
});

// spec scenario "project が同じキーを設定している一覧で編集する": the ordinary rows and the report answer with the
// project's settings, before an edit and after a reload that re-reads both files.
//
// What is observed here and what is built by hand are different things, and this is where they part: the
// fake host keeps whatever settings it was handed, so the merge of the global file and the trusted project
// file is composed by the test with the same primitive the settings writer uses, not read out of a running
// host. The rows and the report run for real against the injected merge; only the host's own merge step is
// stood in for.
test("a trusted project still answers before and after the reload", async () => {
	// The global file says `strong` and resolves normal on `compat-fake/fake-strong`. The trusted project
	// overrides the defaults with `normal` on `compat-fake/fake-model`, and that is what the session runs on.
	const globalFile = { models: { role: MODEL_ROLE_STRONG, normal: "compat-fake/fake-strong" } };
	const project = { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { role: MODEL_ROLE_NORMAL, normal: "compat-fake/fake-model" } };
	const settings = mergeSettingsPatch(globalFile, project);
	const normalRow = (text: string) => text.split("\n").find((line) => line.includes("normal model")) ?? "";

	const before = await driveScreen(() => {}, { file: { ...globalFile }, settings });
	// A browse that changes nothing reports the project's target and costs no reload.
	expect(normalRow(before.text())).toContain("compat-fake/fake-model");
	expect(before.written).toEqual([]);
	expect(before.reloads).toBe(0);

	// The report on the same wiring answers with the project's target, not the global file's.
	const reportBeforeReload = await statusLine(before.pi, { model: AUTO, authedProviders: ["compat-fake"] });
	expect(reportBeforeReload).toMatch(/normal: compat-fake\/fake-model/);
	expect(reportBeforeReload).not.toContain("compat-fake/fake-strong");

	// An ordinary edit writes the file it is pointed at and earns the one reload, which re-reads pi's settings
	// from the two files — and the project still wins on both surfaces.
	const edit = await driveScreen(
		(list) => {
			list.selectItem("normal.thinking");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
		},
		{ file: { ...globalFile }, settings },
	);
	expect(edit.written).toHaveLength(1);
	expect(edit.reloads).toBe(1);

	const afterReload = writePathValue(settings, edit.written[0]!.path, edit.written[0]!.value);
	const reloaded = await driveScreen(() => {}, { file: { ...globalFile }, settings: afterReload });
	expect(normalRow(reloaded.text())).toContain("compat-fake/fake-model");

	// The report reads the same merge and names the same target, so the two surfaces still agree on the
	// project's answer. `afterReload` is the merge the test composes (see the header above): what is observed
	// is that both surfaces follow whatever merge the host hands them, not that a real host produces this one.
	before.pi.getSettings = () => afterReload;
	const report = await statusLine(before.pi, { model: AUTO, authedProviders: ["compat-fake"] });
	expect(report).toMatch(/normal: compat-fake\/fake-model/);
});

/**
 * Activate the row under the cursor the way a terminal's click does.
 *
 * `SettingsList` reads a press and a click as a pair of events on a row index, so the test drives both
 * rather than reaching into the component for the activation behind them. While a submenu is open the host
 * hands the event to that submenu, and `line` counts the submenu's own rows from its first line.
 */
function activateByMouse(list: ScreenList, line = 0): void {
	const withMouse = list as unknown as {
		handleMouse(event: { type: string; button: string; x: number; y: number }): unknown;
	};
	// The cursor the test just moved to is the row a click on the first list line lands on.
	withMouse.handleMouse({ type: "press", button: "left", x: 2, y: line });
	withMouse.handleMouse({ type: "click", button: "left", x: 2, y: line });
}

/**
 * Point the list's confirm key somewhere else for one test.
 *
 * The rule under test is that a candidate answers the Enter the session confirms with, and that is only
 * visible by moving the binding: with the default the two agree, and only the disagreement shows the rule. This
 * goes through pi-tui's own configuration rather than a stand-in, so the list under the keys is the one the
 * host would build.
 */
function useConfirmKey(key: KeyId): { restore(): void } {
	const previous = getKeybindings();
	setKeybindings(new KeybindingsManager(TUI_KEYBINDINGS, { "tui.select.confirm": key }));
	return {
		restore: () => {
			setKeybindings(previous);
		},
	};
}

// --- the screen -------------------------------------------------------------------------------

// spec scenario "一覧での編集は行の説明で伝える": the list has no notices, so a change that a command
// would announce has to be readable on the row. A physical selection and an unset strong are two
// separate facts, and both belong on the lock row.
test("a list edit on a physical model sends no notice", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		{
			model: FAKE_MODEL,
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model" },
		},
	);

	// No notice stack behind the screen a user is still reading.
	expect(run.notices).toEqual([]);
	const shown = run.text();
	// The lead names the model the session sits on, because "off" is a statement about that selection, and
	// it says once: the warning below it adds no second copy of the same fact (spec
	// `managed-commands` / 振り分けが働いていない旨は 1 つの説明に 1 度だけ出す).
	expect(shown).toContain("routing is off while compat-fake/fake-model is selected");
	expect(shown.match(/routing is off/g)).toHaveLength(1);
	// The sentence wraps at the screen width, so check the words rather than the unbroken line.
	expect(shown).toContain("strong has no");
	expect(shown).toContain("usable model");
});

// spec scenario "振り分けが無効なときは仮定法で述べる": the rows go on describing the routing's resolution —
// that is the whole reason to read them on a session that is not routing — but they say it as the
// assumption it is, and every one of them says which model the session sits on instead of leaving the user
// to work out which session they are looking at.
test("every row leads with the routing being off and answers in the conditional", () => {
	const { panel } = panelOf({
		routingOff: true,
		currentModel: "compat-fake/fake-model",
		settings: { ...SETTINGS, steps: { "opsx-propose": { role: "strong", thinking: "high" } } },
	});

	// Every settings row on the screen carries the resolution rules' answer and states the routing being
	// off once when it is off, which is the next case's business. The save row names where edits write,
	// not a resolution, so it carries no lead.
	for (const row of panel.rows()) {
		if (row.id === "save-target") continue;
		expect(row.description.startsWith("routing is off while compat-fake/fake-model is selected;")).toBe(true);
	}

	const step = rowOf(panel, "step:opsx-propose");
	expect(step.description).toContain("It would answer with compat-fake/fake-strong");
	expect(step.description).toContain("It would ask for high");
	expect(step.description).not.toContain("It answers with");
	// The level row speaks the same mood; which level it names is a separate rule, checked elsewhere.
	expect(rowOf(panel, "strong.thinking").description).toContain("strong requests would ask for");
});

// spec scenario "振り分けが働いていない旨は 1 つの説明に 1 度だけ出す": the warning a command would send and the
// lead every row carries are two ways of stating one fact, and a row that stated it twice would read as two
// separate failures.
test("a row on a physical model states the routing being off once", () => {
	const { panel } = panelOf({
		routingOff: true,
		currentModel: "compat-fake/fake-model",
		lock: "strong",
		settings: { defaultProvider: "compat-fake", defaultModelId: "fake-model" },
	});

	for (const id of ["lock", "strong.model", "strong.thinking", "step:opsx-propose"]) {
		expect(rowOf(panel, id).description.match(/routing is off/g)).toHaveLength(1);
	}
	// The rows that set or run on strong carry the other half, which is the part the lead says nothing about.
	expect(rowOf(panel, "lock").description).toContain("strong has no usable model");
	expect(rowOf(panel, "strong.model").description).toContain("strong has no usable model");
});

// spec scenario "振り分けが無効なときは仮定法で述べる": that other half is a sentence of the screen too, so the
// two rows that carry it below the lead say the fallback as the assumption it is. The assertive sentence
// promised requests the session will never send, on a `strong` row whose saved value nothing can read and on
// a step set to strong alike (d-verify2 C-1). Neither row names the substitute model: both already name what
// answers in their own sentences.
test("the strong warning on the strong row and a strong step row stays conditional while the routing is off", () => {
	const raw = { models: { strong: 42, normal: "compat-fake/fake-model" } };
	const { panel } = panelOf({
		settings: { ...readRoutingSettings(raw), steps: { "opsx-propose": { role: "strong" } } },
		lookup: registry([FAKE_MODEL]),
		ignored: ignoredOf(raw),
		routingOff: true,
		currentModel: "compat-fake/fake-model",
	});

	for (const id of ["strong.model", "step:opsx-propose"]) {
		const description = rowOf(panel, id).description;
		expect(description).toContain("strong has no usable model, so these requests would run normal.");
		expect(description).not.toContain("these requests run normal");
	}
});

// spec scenario "スコープが設定されていなければ従来どおりの全候補": a session that limits nothing opens the row
// on every model that can answer, and has nothing to widen to.
test("an unscoped session offers every model that can answer and no way to widen", async () => {
	const run = await driveScreen((list) => {
		list.selectItem("strong.model");
		list.handleInput(ENTER);
		const submenu = screenText(list);
		expect(submenu).toContain("compat-fake/fake-model");
		expect(submenu).toContain("compat-fake/fake-strong");
		expect(submenu).toContain("back to unset");
		expect(submenu).not.toContain(WIDEN_CANDIDATE);
		list.handleInput(ESCAPE);
	});

	expect(run.written).toEqual([]);
	// And no row diagnoses a scope the resolution never consulted.
	expect(run.text()).not.toContain("outside the models this session selects");
});

// spec scenario "スコープが利用できる物理モデルすべてを覆うなら切り替えの項目は出ない": the switch belongs to the
// display being narrower, not to a scope being set, so a scope that covers every model that can answer — and
// some names outside the catalog besides — shows the same list an unscoped session sees.
test("a scope covering every model that can answer shows them all and no way to widen", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			const submenu = screenText(list);
			expect(submenu).toContain("compat-fake/fake-model");
			expect(submenu).toContain("compat-fake/fake-strong");
			expect(submenu).toContain("back to unset");
			expect(submenu).not.toContain(WIDEN_CANDIDATE);
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, FAKE_STRONG, AUTO] },
	);

	expect(run.written).toEqual([]);
});

// spec scenario "スコープ内の物理モデルだけが候補に出る": the candidates open on the scope, and the row adds the
// one candidate that reaches the rest.
test("the candidates open on the scope with one candidate that widens them", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			const submenu = screenText(list);
			expect(submenu).toContain("compat-fake/fake-model");
			expect(submenu).not.toContain("compat-fake/fake-strong");
			// The routing model routes instead of answering, so holding it in the scope makes it no candidate.
			expect(submenu).not.toContain("spirits/auto");
			expect(submenu).toContain(WIDEN_CANDIDATE);
			expect(submenu).toContain("back to unset");
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);

	expect(run.written).toEqual([]);
});

// spec scenario "スコープ内に利用できる物理モデルが無ければ候補は切り替えと解除だけになる": a session scoped to the
// routing model alone opens the row with no model in it, which is the case the old rule retreated from. The
// widening and the unset are the list, and the widening is one keystroke from the catalog.
test("a scope of the routing model alone leaves only the widening and the unset", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			const empty = screenText(list);
			expect(empty).not.toContain("compat-fake/fake-model");
			expect(empty).not.toContain("compat-fake/fake-strong");
			expect(empty).toContain(WIDEN_CANDIDATE);
			expect(empty).toContain("back to unset");
			// The row holds `unset`, the last candidate, so one step up is the widening.
			list.handleInput(UP);
			list.handleInput(ENTER);
			expect(screenText(list)).toContain("compat-fake/fake-model");
			expect(screenText(list)).toContain("compat-fake/fake-strong");
			list.handleInput(ESCAPE);
		},
		{ scoped: [AUTO] },
	);

	expect(run.written).toEqual([]);
});

// spec scenario "開き直すとスコープに従った候補に戻る" and "スコープ設定下の候補と切り替えは Esc で閉じられる": the
// widened list is a state of the open submenu, not of the row or the setting. Esc leaves it the way it found
// the row, and an reopen reads the scope again.
test("the widening writes nothing and lives only while the list is open", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			expect(screenText(list)).not.toContain("compat-fake/fake-strong");
			list.handleInput(UP);
			list.handleInput(ENTER);
			expect(screenText(list)).toContain("compat-fake/fake-strong");
			// Back to the list: no write, and the row still reads as the row the session came in with — its
			// value and the resolution its description states alike.
			list.handleInput(ESCAPE);
			expect(rowValueOn(screenText(list), "strong model")).toBe("unset");
			// The description wraps at the screen width, so the phrase is read unwrapped.
			expect(screenText(list).replace(/\s*\n\s*/g, " ")).toContain("strong has no model of its own");
			// Opening the same row again opens on the scope, not on the set the submenu was left on.
			list.handleInput(ENTER);
			expect(screenText(list)).not.toContain("compat-fake/fake-strong");
			expect(screenText(list)).toContain(WIDEN_CANDIDATE);
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);

	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
});

// spec scenario "切り替えた先のモデルを選ぶとコマンドと同じ書き込みになる": the widened list is a way to reach a
// candidate, not a weaker one. The write is the one `/spirits-role strong model <provider/id>` performs.
test("a model reached through the widening writes what the command writes", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			// The widened list holds `unset` as its last candidate, so one step up is the strong model.
			list.handleInput(UP);
			list.handleInput(ENTER);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);

	expect(run.written).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);
	expect(run.reloads).toBe(1);
});

// spec ロールのモデルの候補はセッションのモデルスコープに従う and 一覧のロールのモデルの行が受け付ける値:
// the two candidate sets and the write at the end of them, read as sets rather than as the presence of one line.
// The row opens on the scope, the switch reaches every model that can answer, and the model reached through it
// is written the way the command writes it.
test("the candidate list switches as a set and writes the model it reaches", async () => {
	// Records what the settings file was asked to take, and lets it through: `written` only holds what
	// landed, so "no write was attempted" needs the request counted rather than the result (task 2.5).
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			// The scoped set, exactly: the one model the scope leaves, the switch, and the way back to unset.
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", WIDEN_CANDIDATE, "unset"].sort());

			list.handleInput(UP);
			list.handleInput(ENTER);
			// Every model that can answer plus `unset`, and the switch itself is gone: it belongs to the
			// narrowed list, which is the only set that has somewhere wider to go.
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", "compat-fake/fake-strong", "unset"].sort());
			// Getting here asked the settings file for nothing.
			expect(attempts).toEqual([]);

			// The model the scope hides, one step up from the `unset` the widened list preselects, lands as
			// the command's write — on the row's value column, not only in the file.
			list.handleInput(UP);
			list.handleInput(ENTER);
			expect(rowValueOn(screenText(list), "strong model")).toBe("compat-fake/fake-strong");
		},
		{ scoped: [FAKE_MODEL, AUTO], fail: (path) => (attempts.push(path), false) },
	);

	expect(attempts).toEqual([["models", "strong"]]);
	expect(run.written).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);

	// A value the accepted set does not hold — the switch's own spelling, the routing model, an empty
	// reference, a name the catalog has never held — writes nothing. No keystroke carries such a value, so
	// this half is read off the row over the same scope.
	const { panel, locked } = panelOf({ modelChoices: modelChoices([AUTO, FAKE_MODEL, FAKE_STRONG], new Set(["compat-fake/fake-model", "spirits/auto"])) });
	for (const refused of [WIDEN_CANDIDATE, "spirits/auto", "", "somewhere/nothing"]) {
		expect(panel.edit("strong.model", refused).saved).toBe(false);
	}
	expect(locked).toEqual([]);
});

// spec "開き直すとスコープに従った候補に戻る" and "スコープ設定下の候補と切り替えは Esc で閉じられる": the switch is
// a state of the open candidate list and nothing else. `Esc` leaves either set with the settings and the row
// exactly as they were, and opening the row again builds the candidates from the scope once more.
test("escape leaves either candidate set untouched and an reopen follows the scope again", async () => {
	const scoped = [FAKE_MODEL, AUTO];
	// Back to the list from the widened set, and the reopened list holds the scoped set again — model,
	// switch, and unset alike, with nothing the widening had left in it.
	const fromWidened = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", "compat-fake/fake-strong", "unset"].sort());
			list.handleInput(ESCAPE);
			expect(rowValueOn(screenText(list), "strong model")).toBe("unset");
			expect(screenText(list).replace(/\s*\n\s*/g, " ")).toContain("strong has no model of its own");
			// A widening is not a write that failed, so no refusal stands on the row either.
			expect(screenText(list)).not.toContain("not saved:");

			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", WIDEN_CANDIDATE, "unset"].sort());
			// And `Esc` from the scoped list, which never widened, lands on the same row.
			list.handleInput(ESCAPE);
			expect(rowValueOn(screenText(list), "strong model")).toBe("unset");
			expect(screenText(list).replace(/\s*\n\s*/g, " ")).toContain("strong has no model of its own");
		},
		{ scoped },
	);

	expect(fromWidened.written).toEqual([]);
	expect(fromWidened.reloads).toBe(0);

	// The same `Esc` on a list that was never widened, on its own.
	const fromScoped = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", WIDEN_CANDIDATE, "unset"].sort());
			list.handleInput(ESCAPE);
			expect(rowValueOn(screenText(list), "strong model")).toBe("unset");
			expect(screenText(list).replace(/\s*\n\s*/g, " ")).toContain("strong has no model of its own");
		},
		{ scoped },
	);

	expect(fromScoped.written).toEqual([]);
	expect(fromScoped.reloads).toBe(0);
});

// spec 「切り替えの項目は設定を書かず、候補の一覧だけを変えなければならない」, measured where a failed write is
// indistinguishable from an unattempted one: `written` records successes, so this counts the attempts the
// settings file was asked to take. A candidate that only widens the list must leave the count at zero even on
// a host that refuses every write, and must not move the row's value back as a failure would.
test("the widening asks the settings file nothing even when every write fails", async () => {
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			// The list widened, so the keystroke did its work without the file.
			expect(screenText(list)).toContain("compat-fake/fake-strong");
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, AUTO], fail: (path) => (attempts.push(path), true) },
	);

	expect(attempts).toEqual([]);
	expect(run.written).toEqual([]);
	// No refusal stands on the row either: nothing was attempted, so nothing failed to land, and the row is
	// on the value it started on rather than returned to it.
	expect(run.text()).not.toContain("not saved:");
	expect(rowValueOn(run.text(), "strong model")).toBe("unset");
	expect(run.reloads).toBe(0);
});

// spec 「候補の集合の切り替えは他の候補と同じ操作で作動する」: the widening is a candidate of the same list, so
// the mouse and the key the session confirms with reach it exactly as they reach a model. A step's stages hand
// the mouse to no list; a model row's stages have to.
test("the widening and the models behind it answer the mouse and the confirm key", async () => {
	// The scoped list: a click on its one model writes what Enter writes.
	const scoped = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			activateByMouse(list);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);
	expect(scoped.written).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-model" }]);

	// The widened list: the same gesture, one line down, writes the model the scope hides. The click picks the
	// row it lands on, so the selection the keys left behind is not what answers.
	const widened = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			activateByMouse(list, 1);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);
	expect(widened.written).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);

	// The widening answers this session's confirm input rather than a key of its own, so moving that input
	// moves the widening with it — and Enter, no longer the confirm input, leaves the list alone.
	const moved = useConfirmKey("ctrl+y");
	try {
		const confirm = await driveScreen(
			(list) => {
				list.selectItem("strong.model");
				list.handleInput("\x19");
				expect(screenText(list)).toContain(WIDEN_CANDIDATE);
				// One step up from `unset`, confirmed with the moved key, is the widened list.
				list.handleInput(UP);
				expect(screenText(list)).not.toContain("compat-fake/fake-strong");
				list.handleInput("\x19");
				expect(screenText(list)).toContain("compat-fake/fake-strong");
				list.handleInput(ESCAPE);
			},
			{ scoped: [FAKE_MODEL, AUTO] },
		);
		expect(confirm.written).toEqual([]);
	} finally {
		moved.restore();
	}
});

// spec scenario "スコープ内の対象で利用できないものは候補に出ない": the candidates are built from the models that
// can answer at the moment the row is built, and the scope only cuts them. `compat-fake/fake-model` is named
// by the scope and is not among the models that can answer, so no candidate is made of it while
// `compat-fake/fake-strong`, which can, is.
test("a scoped name that cannot answer is no candidate", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			const submenu = screenText(list);
			expect(submenu).toContain("compat-fake/fake-strong");
			expect(submenu).not.toContain("compat-fake/fake-model");
			list.handleInput(ESCAPE);
		},
		{ available: [AUTO, FAKE_STRONG], scoped: [FAKE_MODEL, FAKE_STRONG, AUTO] },
	);

	expect(run.written).toEqual([]);
});

// spec scenario "スコープ内の対象で利用できないものは候補に出ない" with the unusable name inside the catalog:
// `getAll()` reports `unauth/unused` because its provider registered, while `getAvailable()` leaves it out for
// want of credentials. The scope holding the name makes it no candidate, because the candidates are the models
// that can answer at the moment the row is built (design Risks: no mid-session change of either set is carried
// into the list, and the provider is kept out of the authenticated ones so the fake cannot answer on it).
test("a registered model with no credentials is no candidate", async () => {
	const unauthenticated = fakeModel("unauth", "unused", { api: "openai" });
	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			// `compat-fake/fake-strong` answers and is a candidate. `unauth/unused` is named by the scope and is
			// not, and a name that cannot answer is not a model the widened list has to offer either.
			expect(candidateSet(list)).toEqual(["compat-fake/fake-strong", "unset"]);
			expect(screenText(list)).not.toContain("unauth/unused");
			list.handleInput(ESCAPE);
		},
		{
			available: [AUTO, FAKE_STRONG],
			registered: [AUTO, FAKE_STRONG, unauthenticated],
			authed: ["compat-fake"],
			scoped: [unauthenticated, FAKE_STRONG, AUTO],
		},
	);

	expect(run.written).toEqual([]);
});

// spec scenario "保存済みの対象がスコープ外でも説明に診断を出さない" and "候補の集合と切り替えは解決の規則を変えない": a
// strong target the session's scope leaves out is still the row's value and still the model that answers. The
// scope belongs to `status`, and the candidate list — opened, widened, closed — reaches no resolution.
test("a target saved outside the scope keeps its row, its answer, and no diagnosis", async () => {
	const settings = { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } };
	// The route's answer for a strong request under these settings, read the way a row reads it.
	const routing = readRoutingSettings(settings);
	const lookup = registry([AUTO, FAKE_MODEL, FAKE_STRONG]);
	const answers: string[] = [];

	const run = await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			const shown = screenText(list).replace(/\s*\n\s*/g, " ");
			// The value column is the saved reference, whatever the scope makes of it.
			expect(rowValueOn(screenText(list), "strong model")).toBe("compat-fake/fake-strong");
			expect(shown).toContain("strong answers with compat-fake/fake-strong");
			// Neither the scope's diagnosis nor the host's own operations are named on the screen.
			expect(shown).not.toContain("model scope");
			expect(shown).not.toContain("/scoped-models");
			expect(shown).not.toContain("enabledModels");
			expect(shown).not.toContain("model selector");
			answers.push(modelKey(resolveRequestPlan({ settings: routing, phaseRole: MODEL_ROLE_STRONG, lookup }).model!));

			list.handleInput(ENTER);
			// The candidates leave the saved target out, and the widening is what reaches it. The row's own value
			// is in none of them, so the list opens on its first candidate and the switch is the step down to it.
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", WIDEN_CANDIDATE, "unset"].sort());
			list.handleInput(DOWN);
			list.handleInput(ENTER);
			// Widened, the saved target is a candidate again — and it is the one the widened list selects, which
			// is the same row value the list has been showing all along.
			expect(candidateSet(list)).toEqual(["compat-fake/fake-model", "compat-fake/fake-strong", "unset"].sort());
			expect(screenText(list).split("\n").find((line) => line.startsWith("\u2192 "))).toContain("compat-fake/fake-strong");
			answers.push(modelKey(resolveRequestPlan({ settings: routing, phaseRole: MODEL_ROLE_STRONG, lookup }).model!));
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, AUTO], settings },
	);

	// One answer before the widening and after it, and nothing written or reloaded on the way.
	expect(answers).toEqual(["compat-fake/fake-strong", "compat-fake/fake-strong"]);
	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
});

test("a candidate list says nothing about the scope or the gesture that picks a line", async () => {
	await driveScreen(
		(list) => {
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			const narrowed = screenText(list);
			// The widening is there, and it says nothing but what it opens. Its spelling carries no `/`, so it
			// cannot name a model reference (design Decision 4).
			expect(narrowed).toContain(WIDEN_CANDIDATE);
			expect(WIDEN_CANDIDATE).not.toContain("/");
			for (const words of SCOPE_VOCABULARY) expect(narrowed).not.toContain(words);
			list.handleInput(UP);
			list.handleInput(ENTER);
			const widened = screenText(list);
			expect(widened).toContain("compat-fake/fake-strong");
			for (const words of SCOPE_VOCABULARY) expect(widened).not.toContain(words);
			list.handleInput(ESCAPE);
		},
		{ scoped: [FAKE_MODEL, AUTO] },
	);
});

/**
 * The open candidate list as a set of labels, sorted so a test can compare it for equality.
 *
 * Checking that one candidate appears would let a second, wrong one slip by, and the rule is about which
 * models the list holds. `SettingsList` renders only the open submenu while one is open, so these lines are
 * the candidate set and nothing else: each is the cursor and then the candidate's own text, with a shared
 * padding column before the description only `unset` carries. A candidate label holds one space and its
 * padding is two or more, so the label is what stands before the first run of two spaces.
 */
function candidateSet(list: ScreenList): string[] {
	return screenText(list)
		.split("\n")
		.map((line) => line.replace(/\u001b\[[0-9;]*m/g, "").replace(/^\u2192 /, "  "))
		// The scroll indicator counts the list rather than naming a candidate of it.
		.filter((line) => line.trim() !== "" && !/^\s*\(\d+\/\d+\)\s*$/.test(line))
		.map((line) => line.trimStart().split(/ {2,}/)[0]!.trim())
		.sort();
}

// spec "managed-commands / 一覧の説明は実際の解決結果を示す": the scope and its operations are `status`'s
// business, not the list's, and the routing-off sentence is stated once per row rather than once per fact
// about the session. Counted here because both halves are things a row must not do. The same words are checked
// inside an open candidate list, where the narrowing is visible, by the case above.
test("a row states the routing being off once and says nothing about the scope", () => {
	const { panel } = panelOf({
		routingOff: true,
		currentModel: "compat-fake/fake-model",
		lock: "strong",
		settings: { ...SETTINGS, strong: { provider: "compat-fake", modelId: "nowhere" } },
	});

	for (const row of panel.rows()) {
		if (row.id === "save-target") continue;
		expect(row.description.match(/routing is off/g)).toHaveLength(1);
		expect(row.description).not.toContain("scope");
		expect(row.description).not.toContain("enabledModels");
		expect(row.description).not.toContain("/scoped-models");
	}
});

// spec `managed-commands` / 一覧のロックの行は保存に失敗してもセッションのロックを示す, read against
// 「badge は解決した応答ロール」「行の値はロック」: the row's value is the lock the session holds and the badge
// is the role that answers, which are two different answers wherever strong has nothing to run on.
test("the lock row keeps the lock while the badge follows the resolution", async () => {
	// strong cannot answer: the row still says strong, because that is what the session locked, and the badge
	// says normal with the model that does answer.
	const fallback = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		// A strong target the catalog does not hold, and a settings file that refuses the lock as well.
		{ failLock: true, settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "nowhere/nothing" } } },
	);

	expect(fallback.phase.lock()).toBe("strong");
	expect(fallback.text()).toMatch(/role lock\s+strong/);
	expect(fallback.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");
	expect(fallback.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-model");

	// With a strong that can answer, the two agree, level included — which is the case that makes the row and
	// the badge the same statement rather than two answers to two questions.
	const usable = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		{
			failLock: true,
			settings: {
				defaultProvider: "compat-fake",
				defaultModel: "fake-model",
				models: { strong: "compat-fake/fake-strong", thinking: { strong: "low" } },
			},
		},
	);

	expect(usable.statuses.get(ROLE_STATUS_KEY)).toBe("[strong low]");
	expect(usable.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-strong");
});

// The list, the badge, and the report are three surfaces over one resolution, so on one GIVEN they cannot
// name different models or different levels. This drives all three off one wiring, which is the only way a
// divergence between them would show up (spec `managed-commands` / 一覧の説明は実際の解決結果を示す and
// status のロックと解決結果は実際の位相と解決を示す).
test("the list, the badge, and the report read one resolution", async () => {
	const settings = {
		defaultProvider: "compat-fake",
		defaultModel: "fake-model",
		models: { strong: "nowhere/nothing", thinking: { normal: "low", strong: "max" }, steps: { "opsx-propose": { role: "strong" } } },
	};

	const screen = await driveScreen((list) => list.selectItem("step:opsx-propose"), { settings });
	// The screen wraps at its width, so the description is read unwrapped: what matters here is which model
	// and which level the row names, not where the line broke.
	const shown = screen.text().replace(/\s*\n\s*/g, " ");
	const report = await statusLine(screen.pi, { authedProviders: ["compat-fake"] });

	// What a strong request answers on, in both surfaces: the model that does answer, not the target that
	// cannot.
	expect(shown).toContain("compat-fake/fake-model");
	expect(report).toContain("runs compat-fake/fake-model");
	// The level that rides on it is normal's, in both, and neither names the level a strong request never
	// sends while strong has nothing to run on.
	expect(shown).toContain("It asks for low");
	expect(report).toContain("carries thinking low");
	// `strong thinking` still shows the saved `max` as its value — that is what the file holds — and neither
	// surface claims a request carries it.
	expect(shown).not.toContain("for max");
	expect(report).not.toContain("thinking max");

	// And the badge, drawn off the same settings on the same host at its start, names the same model the
	// list names and the same level the report carries.
	const started = fakeCommandContext({ available: [AUTO, FAKE_MODEL, FAKE_STRONG], authedProviders: ["compat-fake"], model: AUTO });
	await screen.pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);
	expect(started.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-model");
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[normal low]");
});

// spec scenario "物理モデル選択中のロックの保存が失敗する": the session really does hold the lock the row shows,
// and the footer still reports the routing off, because a lock is not a routing state.
test("a lock save that fails on a physical model keeps the row and draws the badge off", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		{ model: FAKE_MODEL, failLock: true, settings: { defaultProvider: "compat-fake", defaultModel: "fake-model" } },
	);

	expect(run.phase.lock()).toBe("strong");
	expect(run.statuses.get(ROLE_STATUS_KEY)).toBe("[off]");
	expect(run.statuses.get(ROLE_MODEL_STATUS_KEY)).toBeUndefined();

	const shown = run.text();
	expect(shown).toContain("not saved:");
	// The reason belongs behind the lead: it is a statement about one row's write, and in front it would
	// read as a statement about the whole screen.
	expect(shown.indexOf("routing is off")).toBeLessThan(shown.indexOf("not saved:"));
});

// spec scenario "ステップの 2 段選択": the scenario's GIVEN is strong / low, and it changes both halves
// to unset / high. The writes, the row value, and the description all have to follow.
test("the two stages from strong low to unset high", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("step:opsx-propose");
			list.handleInput(ENTER);
			// Stage one: role `strong` -> `unset`, which is the last choice.
			list.handleInput(DOWN);
			list.handleInput(ENTER);
			// Stage two opens on the current `low`; `high` is two steps down.
			list.handleInput(DOWN);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		{
			settings: {
				defaultProvider: "compat-fake",
				defaultModel: "fake-model",
				models: { steps: { "opsx-propose": { role: "strong", thinking: "low" } } },
			},
		},
	);

	expect(run.written).toEqual([
		{ path: ["models", "steps", "opsx-propose", "role"], value: undefined },
		{ path: ["models", "steps", "opsx-propose", "thinking"], value: "high" },
	]);
	const shown = run.text();
	expect(shown).toContain("unset / high");
	expect(shown).toContain("follows the lock");
	expect(shown).toContain("It asks for high");
});

/**
 * design D2 of `upgrade-pi-host-1-6-0`: the component the command hands `ctx.ui.custom()` is the host's own
 * `Component`, and the host owns the lines it renders. Assignability alone would hold on 1.5.0 as well, so
 * the case below checks the direction that differs: writing into the returned lines has to stay a `tsc`
 * failure, and the list has to hand out a fresh array rather than one an ancestor keeps reusing.
 */
test("the list screen is a host component and the host owns its lines", async () => {
	// The list is collected as the host's own `Component`, with no assertion at the capture site: the push is
	// what has to typecheck. A capture that never happened is a runtime failure, not a `!` that keeps compiling.
	const screens: Component[] = [];
	await driveScreen((list: Component) => void screens.push(list));
	const [component] = screens;
	if (!component) throw new Error("the command handed no component to ctx.ui.custom()");

	expect(component.render(100).length).toBeGreaterThan(0);
	// @ts-expect-error the rendered lines are the host's; an in-place edit must not compile
	component.render(100).push("in-place");
	expect(component.render(100)).not.toContain("in-place");
});

// spec scenario "候補の一覧を Esc で閉じる": the main list hands every key it receives while a submenu is
// open to that submenu, so a submenu with no cancel is a screen the user cannot leave. This drives the
// real `SettingsList`, because the wiring of that cancel is the thing under test.
test("escape closes a choice list without writing", async () => {
	const run = await driveScreen((list) => {
		list.selectItem("normal.thinking");
		list.handleInput(ENTER);
		list.handleInput(ESCAPE);
	});

	expect(run.written).toEqual([]);
	// Back on the list, with the row as it was.
	expect(run.text()).toContain("normal thinking");
	expect(run.text()).not.toContain("back to unset");
	// Nothing changed, so closing costs no runtime restart.
	expect(run.reloads).toBe(0);
});

// spec scenario "候補が空の案内を Esc で閉じる", which is a candidate list rather than a notice now: a model row
// always holds the way back to unset, so a session with no model that can answer opens a list of one and `Esc`
// still closes it with nothing changed (design Decision 7). The notice itself stays as a defense for a row
// shape the list no longer builds, and no row of it reaches that screen.
test("escape closes a list that holds only the way back to unset", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			list.handleInput(ENTER);
			const submenu = screenText(list);
			// A choice list, not a notice: `unset` is a candidate even where there is nothing to set.
			expect(submenu).toContain("back to unset");
			expect(submenu).not.toContain("no choices to offer");
			list.handleInput(ESCAPE);
		},
		{ available: [AUTO], authed: [] },
	);

	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
	expect(run.text()).toContain("normal model");
});

// spec scenario "利用できる物理モデルが 0 件でも解除は選べる": a row that cannot be pointed at a model can still
// be returned to unset from the list, and that is the delete the command performs. The candidate list is that
// one choice, not a notice that there is nothing to offer, and the delete still earns the close-time reload.
test("a session with no model that can answer unsets what was saved", async () => {
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			list.handleInput(ENTER);
			// `unset` alone: no model, no widening with nothing wider to reach, and no notice screen in place of
			// a candidate list (design Decision 7).
			expect(candidateSet(list)).toEqual(["unset"]);
			expect(screenText(list)).not.toContain("no choices to offer");
			list.handleInput(ENTER);
		},
		{
			available: [AUTO],
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { normal: "compat-fake/fake-strong" } },
			// Saved is the global file's own fact, which is the file this list writes to: the row reads the
			// effective settings, and an unset asks the file (design Decision 8).
			file: { models: { normal: "compat-fake/fake-strong" } },
			fail: (path) => (attempts.push(path), false),
		},
	);

	// The delete was asked for once and landed, and the screen's one close-time reload reads it back.
	expect(attempts).toEqual([["models", "normal"]]);
	expect(run.written).toEqual([{ path: ["models", "normal"], value: undefined }]);
	expect(run.reloads).toBe(1);
	// The row moved to what an unset normal reads as: pi's own default is what answers it.
	expect(rowValueOn(run.text(), "normal model")).toBe("pi default");
});

// spec scenario "未設定のままで解除を選ぶと設定は変わらない": the same choice on a key nobody saved changes nothing, so it
// asks the settings file for nothing and costs the screen no reload (design Decision 8). Counted as attempts,
// because a write never attempted and a write the file refused both leave `written` empty, and a row sent back
// on `not saved` would read as a write the file denied.
test("an unset that was never set leaves the settings as they were", async () => {
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["unset"]);
			list.handleInput(ENTER);
		},
		{
			available: [AUTO],
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model" },
			fail: (path) => (attempts.push(path), false),
		},
	);

	expect(attempts).toEqual([]);
	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
	expect(run.text()).not.toContain("not saved:");
	// The row keeps saying what an unset normal answers with, which is what it said before the choice.
	expect(rowValueOn(run.text(), "normal model")).toBe("pi default");
});

// spec scenario "読み解けない値が保存されていても一覧から解除できる": the row's diagnosis is a value pi will not read,
// and returning to unset has to clear it. Asking the effective settings here answered "nothing is saved" —
// `readRoutingSettings` drops the value — so the key, and the diagnosis it produced, stayed while the command
// line deleted both (d-verify2 C-1).
test("an unset clears a saved value the routing will not read", async () => {
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			expect(screenText(list)).toContain("models.normal not a provider/id or model id");
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["unset"]);
			list.handleInput(ENTER);
		},
		{
			available: [AUTO],
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { normal: 42 } },
			file: { models: { normal: 42 } },
			fail: (path) => (attempts.push(path), false),
		},
	);

	// The key was in the file, so the delete was asked for and landed, and the reload followed it.
	expect(attempts).toEqual([["models", "normal"]]);
	expect(run.written).toEqual([{ path: ["models", "normal"], value: undefined }]);
	expect(run.reloads).toBe(1);
	// With the key gone the row has no diagnosis left to show, and reads as the unset it now is.
	expect(run.text()).not.toContain("not a provider/id or model id");
	expect(rowValueOn(run.text(), "normal model")).toBe("pi default");
});

// spec scenario "書き込み先にキーが実在しなければ解除は何もしない": the session reads a saved normal the global file does
// not hold — a trusted project file's value, which `pi.getSettings()` merges and this surface never writes to.
// The delete would ask for a key that is not there, move the file's modification time, and buy a reload that
// changes nothing, so the choice asks for nothing and the row stays as it was.
test("an unset asks for nothing when only the project file holds the value", async () => {
	const attempts: Array<readonly string[]> = [];
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			expect(rowValueOn(screenText(list), "normal model")).toBe("compat-fake/fake-strong");
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["unset"]);
			list.handleInput(ENTER);
		},
		{
			available: [AUTO],
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { normal: "compat-fake/fake-strong" } },
			// The global file — the only thing this list writes — holds no `models.normal`.
			file: {},
			fail: (path) => (attempts.push(path), false),
		},
	);

	expect(attempts).toEqual([]);
	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
	expect(run.text()).not.toContain("not saved:");
	// The value the project file set is still what the row shows, and nothing reloaded it away.
	expect(rowValueOn(run.text(), "normal model")).toBe("compat-fake/fake-strong");
});

// design Decision 8's pair, seen from the row: the read that opens the way and the delete are two looks at
// the file, and the delete is the one that holds it. A key another process took away in between has to leave
// the file alone rather than rewritten, so the row trusts the delete's `false` — done, no change waiting for
// a reload, and no `not saved` (spec `managed-commands` / 書き込み先にキーが実在しなければ解除は何もしない).
test("an unset whose key went away before the delete asks for nothing", () => {
	const locked: Array<{ path: readonly string[]; value: unknown }> = [];
	const panel = new RolePanel(() => snapshot(), {
		lockRole: () => {},
		patchSettings: () => {},
		patchSettingsPath: (path, value) => locked.push({ path, value }),
		settingsPathExists: () => true,
		deleteSettingsPathIfPresent: () => false,
	});

	const result = panel.edit("strong.model", "unset");

	expect(result.saved).toBe(true);
	expect(result.wrote).toEqual([]);
	expect(result.message).toContain("was already unset");
	expect(panel.hasWrites()).toBe(false);
	expect(locked).toEqual([]);
});

// The same pair on a real file, where the lock is the thing under test: a key the file holds goes, whatever
// sits under it, and a key it does not hold leaves both the bytes and the modification time alone.
test("the settings file deletes a key it holds and leaves one it does not", () => {
	const dir = mkdtempSync(join(tmpdir(), "spirits-unset-"));
	const settingsPath = join(dir, SETTINGS_FILE_NAME);
	const previous = process.env[ENV_AGENT_DIR];
	process.env[ENV_AGENT_DIR] = dir;
	try {
		// A value pi will not read is still a key, and returning to unset has to clear it.
		const stored = JSON.stringify({ theme: "dark", models: { normal: 42 } }, null, 2);
		writeFileSync(settingsPath, stored, "utf-8");
		expect(deleteGlobalSettingsPathIfPresent(["models", "normal"])).toBe(true);
		const cleared = readFileSync(settingsPath, "utf-8");
		expect((JSON.parse(cleared) as { theme?: string }).theme).toBe("dark");
		expect((JSON.parse(cleared) as { models?: Record<string, unknown> }).models ?? {}).toEqual({});

		// The same key a second time: nothing to delete, so nothing written and the modification time kept.
		const mtime = statSync(settingsPath).mtimeMs;
		expect(deleteGlobalSettingsPathIfPresent(["models", "normal"])).toBe(false);
		expect(readFileSync(settingsPath, "utf-8")).toBe(cleared);
		expect(statSync(settingsPath).mtimeMs).toBe(mtime);
	} finally {
		if (previous === undefined) delete process.env[ENV_AGENT_DIR];
		else process.env[ENV_AGENT_DIR] = previous;
		rmSync(dir, { recursive: true, force: true });
	}
});

// spec "書き込み先にキーが実在しなければ解除は何もしない" の AND 節, on the path a redraw failure used to break: an
// `unset` that wrote nothing has no value to carry into a redraw that could not read the session, so the row
// keeps the model the project file holds and shows only the redraw's reason (d-verify6 C-2).
test("an unset that wrote nothing keeps its row when the redraw fails", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.model");
			expect(rowValueOn(screenText(list), "normal model")).toBe("compat-fake/fake-strong");
			list.handleInput(ENTER);
			expect(candidateSet(list)).toEqual(["unset"]);
			list.handleInput(ENTER);
		},
		{
			available: [AUTO],
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { normal: "compat-fake/fake-strong" } },
			// The global file holds no `models.normal`, so the choice writes nothing. Read 1 builds the screen
			// and read 2 is the accepted-set check inside the edit, so read 3 is the redraw.
			file: {},
			failRead: 3,
		},
	);

	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
	expect(run.text()).toContain("not redrawn:");
	expect(run.text()).not.toContain("not saved:");
	// The project file's model is still what the row answers with: nothing here moved it.
	expect(rowValueOn(run.text(), "normal model")).toBe("compat-fake/fake-strong");
});

// spec scenario "ステップの 2 段選択": one row, the role list, then the level list on the same row.
test("a step row edits role then thinking", async () => {
	const run = await driveScreen((list) => {
		list.selectItem("step:opsx-propose");
		list.handleInput(ENTER);
		// Stage one offers the roles with `unset` last, and the row's own value is unset.
		expect(screenText(list)).toContain("back to unset");
		list.handleInput(UP);
		list.handleInput(ENTER);
		// The role landed and the level list opened on the same row: the screen is a choice list again.
		expect(screenText(list)).toContain("medium");
		// Three steps up the level list from `unset` is `high`.
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(ENTER);
	});

	expect(run.written).toEqual([
		{ path: ["models", "steps", "opsx-propose", "role"], value: "strong" },
		{ path: ["models", "steps", "opsx-propose", "thinking"], value: "high" },
	]);
	// One reload for the pair of edits, when the screen closes.
	expect(run.reloads).toBe(1);
});

// spec scenario "ステップの 2 段目を Esc で閉じる": the role the user confirmed stays, and the level does
// not move.
test("escape on the second stage keeps the thinking level", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("step:opsx-propose");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			list.handleInput(ESCAPE);
		},
		{ settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { steps: { "opsx-propose": { thinking: "low" } } } } },
	);

	expect(run.written).toEqual([{ path: ["models", "steps", "opsx-propose", "role"], value: "strong" }]);
	// Back on the list with the pair showing the write and the level the user never chose to change.
	expect(run.text()).toContain("strong / low");
});

// d-verify2 W-7: a role the settings file refused must send the user back to the row that says why, not
// on to the level list.
test("a failed step role write does not open the second stage", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("step:opsx-propose");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			// The refusal is on the screen the user is back on, and no level list followed it.
			expect(screenText(list)).toContain("not saved:");
			expect(screenText(list)).not.toContain("back to unset");
		},
		{ fail: (path) => path.at(-1) === "role" },
	);

	// The refused role wrote nothing, and neither did anything after it.
	expect(run.written).toEqual([]);
});

// design Risks "パネルが拡張ごとクラッシュする": pi-tui calls `handleInput` without a try, so an exception
// that escapes an edit ends the process. The row has to catch it and stay on screen (d-verify3 W-1).
test("an exception in an edit stays inside the list", async () => {
	const { panel } = panelOf({}, {
		// The session record write is outside the settings file's own guard, so it is the one that used to
		// escape: `pi.appendEntry` raising is what the new catch has to cover.
		lockRole: () => {
			throw new Error("the session record could not be written");
		},
	});
	let handled = false;
	const context = fakeCommandContext({
		available: [AUTO, FAKE_MODEL, FAKE_STRONG],
		model: AUTO,
		onCustom: (component) => {
			const list = component as ScreenList;
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			expect(() => list.handleInput(ENTER)).not.toThrow();
			// Back on the list, with the reason on the row that raised.
			expect(screenText(list)).toContain("not saved:");
			expect(screenText(list)).toContain("session record could not be written");
			expect(screenText(list)).toContain("role lock");
			handled = true;
		},
	});

	const reloaded = await openRolePanel(context.ctx, panel);

	expect(handled).toBe(true);
	// Nothing was saved, so closing the screen does not restart the runtime.
	expect(reloaded).toBe(false);
	expect(context.reloads()).toBe(0);
});

// spec scenario "書き込みの失敗後は表示が戻る", on the screen rather than on the row object: the reason is
// inside the list, not in a notice the user reads after the screen is gone.
test("a failed write shows its reason inside the list", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.thinking");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		{
			settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { thinking: { normal: "low" } } },
			fail: () => true,
		},
	);

	const shown = run.text();
	expect(shown).toContain("not saved:");
	expect(shown).toContain("read-only");
	// The row itself did not move: the file never took the change.
	expect(shown).toContain("low");
	expect(run.reloads).toBe(0);
});

// spec "書き込みに成功した行は、再読み込みを待たずに、値と説明の解決結果の両方を新しい値へ更新する".
test("a saved edit refreshes the row description", async () => {
	const run = await driveScreen((list) => {
		list.selectItem("normal.thinking");
		expect(screenText(list)).toContain("normal requests ask for the session's level");
		list.handleInput(ENTER);
		// `high` is three up from `unset`, the level the row holds when nothing is saved.
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(UP);
		list.handleInput(ENTER);
	});

	expect(run.written).toEqual([{ path: ["models", "thinking", "normal"], value: "high" }]);
	const shown = run.text();
	expect(shown).toContain("normal requests ask for high");
	expect(shown).not.toContain("the session's level");
});

// spec scenario "一覧のロックの行は保存に失敗してもセッションのロックを示す" on the screen: the row keeps
// the lock the session took, and the badge goes up with it.
test("a lock edit draws the badge even when the save fails", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			list.handleInput(ENTER);
		},
		// A session with a strong that has something to run on, so the badge drawn from the lock has a role
		// to name rather than a fallback to report.
		{ failLock: true, settings: { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } } },
	);

	// The badge is the footer status the command writes, on the role the session is locked to.
	expect(run.statuses.get("spirits")).toBe("[strong]");
	expect(run.text()).toContain("not saved:");
	// A change that never reached the file earns no reload.
	expect(run.reloads).toBe(0);
});

// spec scenario "ロックの記録の追記が例外を投げる": applying a lock is the phase and then the record, and a
// record that throws leaves the session on the new lock. The row and the badge are read from the phase, so
// neither one stays behind it — and the exception still does not leave the screen (d-verify4 C-2).
//
// The failure is injected at the host boundary (`pi.appendEntry`) rather than by replacing `lockRole`, so
// the write runs in its real order: `phase.setRole()` first, the record second.
test("a lock record that fails to append keeps the row and the badge on the session lock", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			expect(() => list.handleInput(ENTER)).not.toThrow();
		},
		{ failAppend: true, settings: LOCKABLE },
	);

	// The session really moved to strong even though its record was refused.
	expect(run.phase.lock()).toBe(MODEL_ROLE_STRONG);
	expect(run.text()).toContain("not saved:");
	expect(run.text()).toContain("read-only volume");
	expect(run.text()).toMatch(/role lock\s+strong/);
	expect(run.statuses.get("spirits")).toBe("[strong]");
});

// spec "一覧のロックの行は保存に失敗してもセッションのロックを示す" の読み戻し側(d-verify5 W-1): a row is
// redrawn by reading the session back, and that read can fail after the write landed. A row that then said
// `not saved` would take back a change the session made, so the row keeps the value the edit moved, the
// badge comes from the phase, and the reload the change earned still runs.
test("a read that raises after a landed lock keeps the row and the badge on the session lock", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("lock");
			list.handleInput(ENTER);
			list.handleInput(DOWN);
			expect(() => list.handleInput(ENTER)).not.toThrow();
		},
		// Read 1 builds the screen; read 2 is the redraw that follows the edit.
		{ failRead: 2, settings: LOCKABLE },
	);

	// The lock is in the session, and the row says so rather than denying it.
	expect(run.phase.lock()).toBe(MODEL_ROLE_STRONG);
	expect(run.text()).toMatch(/role lock\s+strong/);
	// The badge is the lock the phase holds, so it does not depend on the read that failed.
	expect(run.statuses.get("spirits")).toBe("[strong]");
	// The failure is on the row, and it names the redraw rather than the write.
	expect(run.text()).toContain("not redrawn:");
	expect(run.text()).toContain("settings file went unreadable");
	expect(run.text()).not.toContain("not saved:");
	// A change that landed earns its reload, even when the screen could not be redrawn.
	expect(run.reloads).toBe(1);
});

// The same read failure on a step's first stage: the level list has to open, because the role the user
// picked did land (spec 一覧のステップの行は 2 段で選ぶ, d-verify5 W-1).
test("a read that raises after a step role edit still opens the level stage", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("step:opsx-propose");
			list.handleInput(ENTER);
			// `strong` is one down from `normal`, the role the step holds in these settings.
			list.handleInput(DOWN);
			list.handleInput(ENTER);
			// The level list is showing, which only happens when the role write reports success.
			expect(screenText(list)).toContain("back to unset");
			list.handleInput(ESCAPE);
		},
		{
			settings: {
				defaultProvider: "compat-fake",
				defaultModel: "fake-model",
				models: { steps: { "opsx-propose": { role: "normal", thinking: "low" } } },
			},
			failRead: 2,
		},
	);

	expect(run.written).toEqual([{ path: ["models", "steps", "opsx-propose", "role"], value: "strong" }]);
	// Back on the list, the row carries the pair the edit left: its own role moved, its level stayed.
	expect(run.text()).toMatch(/opsx-propose\s+strong \/ low/);
	expect(run.text()).not.toContain("not saved:");
	expect(run.reloads).toBe(1);
});

// spec scenario "閉じるときに 1 回だけ再読み込む": the reload waits for the screen to close.
test("reloads once on close", async () => {
	const { panel } = panelOf();
	const context = fakeCommandContext({
		available: [AUTO, FAKE_MODEL, FAKE_STRONG],
		authedProviders: ["compat-fake"],
		onCustom: () => {
			// Three edits while the screen is open, which is the case the spec names.
			panel.edit("normal.thinking", "high");
			panel.edit("strong.model", "compat-fake/fake-strong");
			panel.edit("step:opsx-apply.thinking", "max");
		},
	});

	const reloaded = await openRolePanel(context.ctx, panel);

	expect(context.reloads()).toBe(1);
	expect(reloaded).toBe(true);
	// The screen pi-tui was handed is the list itself, not a wrapper the caller has to dispose.
	expect(context.custom.components).toHaveLength(1);
});

// spec "managed-commands / `/spirits-role` は選んだ値を既定として保存する": a host that refuses the close-time
// reload does not take the edit back, and the refusal is one warning rather than a second story about the
// write. The screen-level path is the one worth driving here, because the refusal happens after the list is
// gone and the notice is all the user gets.
test("a refused close-time reload leaves the write and says so once", async () => {
	const run = await driveScreen(
		(list) => {
			list.selectItem("normal.thinking");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(UP);
			list.handleInput(UP);
			list.handleInput(ENTER);
			// Back on the list, Escape closes the screen, which is where the reload is asked for.
			list.handleInput(ESCAPE);
		},
		{ reloadError: "the session is answering" },
	);

	// The edit is in the file and the reload was asked for once.
	expect(run.written).toEqual([{ path: ["models", "thinking", "normal"], value: "high" }]);
	expect(run.reloads).toBe(1);
	// One warning, and it separates the write that landed from the reload that did not.
	const warnings = run.notifications.filter((note) => note.type === "warning");
	expect(warnings).toHaveLength(1);
	expect(warnings[0]?.message).toContain("saved, but the reload did not finish: the session is answering");
});

// A browse that changes nothing must not cost a runtime restart.
test("a browse that changes nothing does not reload", async () => {
	const { panel } = panelOf();
	const context = fakeCommandContext({ available: [AUTO, FAKE_MODEL, FAKE_STRONG] });

	const reloaded = await openRolePanel(context.ctx, panel);

	expect(context.reloads()).toBe(0);
	expect(reloaded).toBe(false);
});

// spec scenario "引数なしは表示だけ": the command with no arguments opens the list and changes neither the
// session nor the settings file. The rows are what the user came for.
test("an argumentless command opens the list without changing anything", async () => {
	const run = await driveScreen(() => {});

	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
	expect(run.notices).toEqual([]);
	expect(run.phase.current()).toBe("normal");
	expect(run.phase.step()).toBeUndefined();
	const shown = run.text();
	expect(shown).toContain("role lock");
	expect(shown).toContain("normal model");
	expect(shown).toContain("opsx-propose");
});

// spec scenario "対話端末以外では一覧を開かない": `hasUI` is true in RPC mode too, so the mode is the only
// thing that can decide this.
test("shows status outside the tui", async () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	registerManagedCommands(asExtensionApi(pi), { phase: createRoutingPhase(), patchSettings: () => {} });

	const context = fakeCommandContext({ available: [FAKE_MODEL], model: AUTO, mode: "rpc" });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("", context.ctx);

	expect(context.custom.components).toHaveLength(0);
	expect(context.notices.join("\n")).toContain("routing:");
});

test("opens the list on a terminal", async () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
	registerManagedCommands(asExtensionApi(pi), { phase: createRoutingPhase(), patchSettings: () => {} });

	const context = fakeCommandContext({ available: [FAKE_MODEL], model: AUTO, mode: "tui" });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("", context.ctx);

	expect(context.custom.components).toHaveLength(1);
	// Opening the list is not a change, so nothing is reloaded behind the user's back.
	expect(context.reloads()).toBe(0);
});

// --- the submenu parts and the themes ----------------------------------------------------------

/** A theme that adds no escape sequences, so a test reads the row text back as written. */
const PLAIN_THEME = fakeTheme();

/** A `RoleWrite` for a submenu test that only cares what the row asked for. */
const SAVED = { message: "set", saved: true, wrote: [] } as const;

// The three shapes a row can open, checked at the part level: rendering is part of the check because
// `SettingsList` and `SelectList` read every field of the theme they are handed, and a partially filled
// one throws inside the extension rather than drawing half a screen.
test("every submenu shape renders and closes", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, steps: { "opsx-apply": { role: "normal", thinking: "low" } } } });
	const closed: unknown[] = [];
	const close = (selected?: string) => {
		closed.push(selected);
	};
	const noop = () => SAVED;

	const choices = rowSubmenu(rowOf(panel, "strong.model"), "compat-fake/fake-strong", PLAIN_THEME, noop, close);
	const step = rowSubmenu(rowOf(panel, "step:opsx-apply"), "normal / low", PLAIN_THEME, noop, close);
	const empty = rowSubmenu(
		{ id: "empty", label: "empty", description: "", currentValue: "unset", values: [], lead: "" },
		"unset",
		PLAIN_THEME,
		noop,
		close,
	);

	for (const submenu of [choices, step, empty]) {
		expect(submenu.render(60).length).toBeGreaterThan(0);
		expect(submenu.handleInput).toBeDefined();
		submenu.handleInput?.(ESCAPE);
	}
	expect(closed).toEqual([undefined, undefined, undefined]);

	// The same five fields pi builds for its own settings screen, both themes.
	expect(Object.keys(settingsListTheme(PLAIN_THEME)).sort()).toEqual(["cursor", "description", "hint", "label", "value"]);
	expect(Object.keys(selectListTheme(PLAIN_THEME)).sort()).toEqual([
		"description",
		"noMatch",
		"scrollInfo",
		"selectedPrefix",
		"selectedText",
	]);
});

// A step's second stage has to appear inside the same submenu, since the step is one row: pi-tui has no
// second row to move to.
test("a step submenu shows the level list after the role list", () => {
	const { panel } = panelOf({ settings: { ...SETTINGS, steps: { "opsx-apply": { role: "normal", thinking: "low" } } } });
	const written: Array<[string, string]> = [];
	let closed = 0;

	const submenu = rowSubmenu(rowOf(panel, "step:opsx-apply"), "normal / low", PLAIN_THEME, (rowId, value) => {
		written.push([rowId, value]);
		return SAVED;
	}, () => {
		closed += 1;
	});

	// Stage one is the role list: it offers `unset`, which the level list does not name.
	expect(submenu.render(60).join("\n")).toContain("back to unset");
	submenu.handleInput?.(ENTER);
	expect(written).toEqual([["step:opsx-apply.role", "normal"]]);
	// The level list is showing on the same submenu, and closing it is the one close the row owns.
	submenu.handleInput?.(ESCAPE);
	expect(closed).toBe(1);
});

// ---------------------------------------------------------------------------
// The save target row (design Decision 6 of `add-project-role-settings`)
// ---------------------------------------------------------------------------

// spec scenario "既定の書き込み先はプロジェクト" and "保存先をユーザーに切り替えて編集する": the row
// routes the list's edits — the default writes the project file, the chosen user target routes the
// next edit to the user's writers, and choosing the target itself writes no setting and moves no lock.
test("the save row routes edits to the scope it chose", () => {
	const locked: Array<{ path: readonly string[]; value: unknown; scope: string }> = [];
	const locks: string[] = [];
	const { panel } = panelOf(
		{},
		{
			lockRole: (role) => locks.push(role),
			patchSettingsPath: (path, value, scope) => locked.push({ path, value, scope }),
		},
	);

	// The default edit writes the project file.
	panel.edit("strong.model", "compat-fake/fake-model");
	// Choosing the user target is not a settings write: nothing landed, no lock moved, and the row
	// shows the choice.
	const switched = panel.edit("save-target", "user");
	expect(switched.saved).toBe(true);
	expect(switched.wrote).toEqual([]);
	expect(locks).toEqual([]);
	expect(rowOf(panel, "save-target").currentValue).toBe("user");
	// The next edit writes the user file.
	panel.edit("strong.model", "compat-fake/fake-strong");

	expect(locked).toEqual([
		{ path: ["models", "strong"], value: "compat-fake/fake-model", scope: "project" },
		{ path: ["models", "strong"], value: "compat-fake/fake-strong", scope: "user" },
	]);
});

// spec scenario "開き直すとプロジェクトに戻る": the scope lives on the panel, so a list that opens
// again starts on the project whatever the last opening chose.
test("reopening the list starts on the project again", () => {
	const { panel: first } = panelOf();
	first.edit("save-target", "user");
	expect(rowOf(first, "save-target").currentValue).toBe("user");

	const { panel: second } = panelOf();
	expect(rowOf(second, "save-target").currentValue).toBe("project");
});

// spec scenario "行は出どころと承認状態を示す": the settings rows name the file each effective value
// came from and the approval state of the project settings, and a project with no file names neither.
test("rows name where the effective values come from and the approval state", () => {
	const project = { path: "/work/.spirits/settings.json", present: true };
	const { panel } = panelOf({
		settings: { ...SETTINGS, normal: { provider: "compat-fake", modelId: "fake-model" }, thinking: { strong: "high" } },
		provenance: { normal: "project", strong: "user", thinking: { strong: "user" } },
		project: { ...project, approval: { state: "approved" } },
	});

	// The model rows carry the resolution's source, which names the file, and the approval sentence.
	expect(rowOf(panel, "normal.model").description).toContain("(project models.normal)");
	expect(rowOf(panel, "strong.model").description).toContain("user models.strong");
	for (const id of ["normal.model", "strong.model", "normal.thinking", "strong.thinking", "step:opsx-propose"]) {
		expect(rowOf(panel, id).description).toContain("The project settings are approved.");
	}
	// The level row names the file its level came from; a level the session holds names no file.
	expect(rowOf(panel, "strong.thinking").description).toContain("(user models.thinking.strong)");
	expect(rowOf(panel, "normal.thinking").description).not.toContain("models.thinking.normal");

	// An unapproved project says routing does not read it; an expired one says the change.
	const unapproved = panelOf({
		settings: { ...SETTINGS },
		project: { ...project, approval: { state: "unapproved" } },
	});
	expect(rowOf(unapproved.panel, "strong.model").description).toContain(
		"The project settings are not approved, so routing does not read them.",
	);
	const expired = panelOf({
		settings: { ...SETTINGS },
		project: { ...project, approval: { state: "expired", reason: "the file changed since it was approved" } },
	});
	expect(rowOf(expired.panel, "strong.model").description).toContain(
		"The project settings changed since they were approved, so routing does not read them.",
	);
	// No project file: no approval sentence, because there is nothing to approve.
	const absent = panelOf({
		settings: { ...SETTINGS },
		project: { path: "/work/.spirits/settings.json", present: false, approval: { state: "unapproved" } },
	});
	expect(rowOf(absent.panel, "strong.model").description).not.toContain("project settings");
});

// d-verify1 C-5: the row's value is what the file holds once the edit landed, while the description
// and the resolution keep reading the settings the routing reads — the approved ones. A production
// reader answers with the pre-edit effective value until the approval (an unapproved project file
// takes no part), and the row must not hide what the user just saved behind it.
test("a landed edit shows its saved value while the description keeps the approved resolution", () => {
	const { panel } = panelOf({
		settings: {
			defaultProvider: "compat-fake",
			defaultModelId: "fake-model",
			strong: { provider: "compat-fake", modelId: "fake-strong" },
			normal: { provider: "compat-fake", modelId: "fake-model" },
		},
		provenance: { normal: "user" },
		project: { path: "/work/.spirits/settings.json", present: true, approval: { state: "unapproved" } },
	});

	expect(rowOf(panel, "normal.model").currentValue).toBe("compat-fake/fake-model");
	panel.edit("normal.model", "compat-fake/fake-strong");

	// The value is the saved one; the description still resolves from the approved settings.
	expect(rowOf(panel, "normal.model").currentValue).toBe("compat-fake/fake-strong");
	expect(rowOf(panel, "normal.model").description).toContain("(user models.normal)");
	expect(rowOf(panel, "normal.model").description).toContain("compat-fake/fake-model");

	// A step edit lands the same way: the pair shows the saved half beside the other half.
	panel.edit("step:opsx-propose.role", "strong");
	expect(rowOf(panel, "step:opsx-propose").currentValue).toBe("strong / unset");

	// An unset shows the row's own unset spelling.
	panel.edit("normal.model", "unset");
	expect(rowOf(panel, "normal.model").currentValue).toBe("pi default");
});

// d-verify1 C-6: the level row names the file of the key the adopted level actually rides on. Strong
// with no target to run on runs normal, so its row carries normal's level and normal's provenance —
// naming strong's key would name a setting no request carries.
test("the level row names the key the adopted level came from", () => {
	const { panel } = panelOf({
		settings: {
			defaultProvider: "compat-fake",
			defaultModelId: "fake-model",
			// strong is configured but the catalog cannot use it, so strong requests run normal.
			strong: { provider: "compat-fake", modelId: "missing" },
			thinking: { normal: "low", strong: "high" },
		},
		provenance: { thinking: { normal: "user", strong: "project" } },
		lookup: registry([FAKE_MODEL]),
	});

	// The strong level row: strong runs normal, so the level is normal's `low` from the user's file,
	// and strong's own key — which no request carries here — is not named.
	const description = rowOf(panel, "strong.thinking").description;
	expect(description).toContain("carry low");
	expect(description).toContain("(user models.thinking.normal)");
	expect(description).not.toContain("models.thinking.strong");

	// The normal row is unchanged by the fallback: it names its own key.
	expect(rowOf(panel, "normal.thinking").description).toContain("(user models.thinking.normal)");
});

// spec scenario "一覧を見て戻れば承認される" and "閉じるときの内容はすべて承認される": closing the
// list approves the project settings' content at that moment — a browse that changed nothing approves
// the same way, and it costs no reload because no setting moved.
test("closing the list approves the project settings", async () => {
	const approvals: number[] = [];
	const context = fakeCommandContext({ available: [AUTO, FAKE_MODEL, FAKE_STRONG], model: AUTO });
	const panel = new RolePanel(
		() => snapshot(),
		{ lockRole: () => {}, patchSettings: () => {}, patchSettingsPath: () => {}, settingsPathExists: () => true, deleteSettingsPathIfPresent: () => true },
	);

	const reloaded = await openRolePanel(context.ctx, panel, {
		onClose: () => {
			approvals.push(1);
		},
	});

	expect(approvals).toHaveLength(1);
	// Nothing was edited, so no reload; the approval stands on its own.
	expect(reloaded).toBe(false);
});

// spec scenario "一覧での編集は承認を新しい内容へ進める" on the failure half: an edit the file refuses
// never reached the file, so it is not in the approved content — and the approval of what the file
// does hold happens anyway (spec `managed-commands` / プロジェクトの role 設定の適用には承認が要る).
test("a failed edit does not hold the close-time approval back", async () => {
	const approvals: number[] = [];
	const context = fakeCommandContext({
		available: [AUTO, FAKE_MODEL, FAKE_STRONG],
		model: AUTO,
		onCustom: (component) => {
			const list = component as ScreenList;
			// One edit the file refuses; the reason rides on the row, and the screen still closes. The
			// row holds `compat-fake/fake-strong`, so one step up is the other model: a write, not the
			// unset that would take the delete path instead.
			list.selectItem("strong.model");
			list.handleInput(ENTER);
			list.handleInput(UP);
			list.handleInput(ENTER);
			expect(screenText(list)).toContain("not saved:");
		},
	});
	const panel = new RolePanel(
		() => snapshot(),
		{
			lockRole: () => {},
			patchSettings: () => {},
			patchSettingsPath: () => {
				throw new Error("EACCES: the settings file is read-only");
			},
			settingsPathExists: () => true,
			deleteSettingsPathIfPresent: () => true,
		},
	);

	await openRolePanel(context.ctx, panel, {
		onClose: () => {
			approvals.push(1);
		},
	});

	expect(approvals).toHaveLength(1);
});

// spec scenario "保存先をユーザーに切り替えて編集する" on the screen: choosing the target changes the
// row and writes no setting, so closing the screen costs no reload.
test("choosing the save target on the screen writes nothing and reloads nothing", async () => {
	const run = await driveScreen((list) => {
		// The row closes the list, past the visible window: selecting it brings it into view.
		list.selectItem("save-target");
		expect(rowValueOn(screenText(list), "save to")).toBe("project");
		list.handleInput(ENTER);
		// The candidate list offers the two targets with the row's own value preselected.
		list.handleInput(DOWN);
		list.handleInput(ENTER);
		expect(rowValueOn(screenText(list), "save to")).toBe("user");
	});

	expect(run.written).toEqual([]);
	expect(run.reloads).toBe(0);
});
