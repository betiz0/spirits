/**
 * `/spirits-role`: the argument grammar, the model-reference resolution it does before writing, and
 * the order the writes and the reload land in.
 *
 * The settings file itself is exercised in `managed-commands.test.ts`; the running report in
 * `managed-role-status.test.ts`; the warnings in `managed-role-warning.test.ts`; the completion in
 * `managed-role-completion.test.ts`. Everything here runs against the test doubles, so no pi process
 * and no settings file is involved.
 */

import { expect, test } from "bun:test";
import { asExtensionApi, customEntry, fakeModel, nextEntryId, slashCommandInfo } from "./host/fake-pi.ts";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { PiModel } from "../src/types/host.ts";
import { COMMAND_SPIRITS_ROLE, ROLE_ENTRY_TYPE, STEP_ENTRY_TYPE } from "../src/constants.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import { parseRoleCommand, resolveModelTarget } from "../src/commands/role.ts";
import type { SettingsPatch, SettingsPath } from "../src/commands/settings-store.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { fakeCommandContext, FakePi } from "./routing/fake-pi.ts";
import { mergeSettingsPatch } from "./support.ts";

const FAKE_MODEL: PiModel = fakeModel("compat-fake", "fake-model", { name: "Fake", api: "openai" });
const FAKE_STRONG: PiModel = fakeModel("compat-fake", "fake-strong", { name: "Fake Strong", api: "openai" });
const CATALOG = [FAKE_MODEL, FAKE_STRONG];
/** The selection that puts the routing in force, which is what the badge projects from. */
const AUTO: PiModel = fakeModel("spirits", "auto", { name: "Auto", api: "pi-virtual" });
/** Settings both roles resolve under, so a badge has a role and a model to name.
 *  Every wiring here that draws the badge reads them. */
const SETTINGS = { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } };

/** One wiring of the command surface, with both settings writers replaced by recorders. */
function wire(branch: readonly SessionEntry[] = []) {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	const flat: SettingsPatch[] = [];
	const paths: Array<{ path: SettingsPath; value: unknown }> = [];
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettings: (patch) => flat.push(patch),
		patchSettingsPath: (path, value) => paths.push({ path, value }),
	});
	return { pi, phase, flat, paths, set: paths };
}

async function run(pi: FakePi, args: string, options: Parameters<typeof fakeCommandContext>[0] = {}) {
	// The registry holds the routing model, because the wiring that registers these commands is the same
	// wiring that registers `spirits/auto`. A case that wants a catalog without it says so.
	const context = fakeCommandContext({ available: CATALOG, registered: [AUTO, ...CATALOG], ...options });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler(args, context.ctx);
	return context;
}

// --------------------------------------------------------------- the grammar

// spec "managed-commands / 対象 項目 値の文法で設定する". One case per shape, because the shapes are
// what the caller has to get right and each fails in its own way.
test("grammar reads object, item, and value", () => {
	// A bare role locks; a bare step is a usage, because a step names no action by itself. The default
	// write target is the project (design Decision 1 of `add-project-role-settings`).
	expect(parseRoleCommand("strong")).toEqual({ kind: "lock", role: "strong", scope: "project" });
	expect(parseRoleCommand("normal")).toEqual({ kind: "lock", role: "normal", scope: "project" });
	// No arguments is the settings list, and `status` is the report.
	expect(parseRoleCommand("")).toEqual({ kind: "panel" });
	expect(parseRoleCommand("   ")).toEqual({ kind: "panel" });
	expect(parseRoleCommand("status")).toEqual({ kind: "status" });

	// A role's own items.
	expect(parseRoleCommand("strong model compat-fake/fake-strong")).toEqual({
		kind: "set",
		setting: { target: "role", name: "strong", item: "model" },
		value: "compat-fake/fake-strong",
		scope: "project",
	});
	expect(parseRoleCommand("normal thinking high")).toEqual({
		kind: "set",
		setting: { target: "role", name: "normal", item: "thinking" },
		value: "high",
		scope: "project",
	});
	// A step's items, and the `unset` word, which the caller reads as "delete the key".
	expect(parseRoleCommand("opsx-propose role strong")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-propose", item: "role" },
		value: "strong",
		scope: "project",
	});
	expect(parseRoleCommand("opsx-propose thinking high")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-propose", item: "thinking" },
		value: "high",
		scope: "project",
	});
	expect(parseRoleCommand("opsx-propose thinking unset")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-propose", item: "thinking" },
		value: undefined,
		scope: "project",
	});
});

// spec scenario "global 語でユーザー設定に保存する": the leading word switches the write target and
// nothing else — the rest of the line reads as it would without it.
test("the global word switches the write target to the user", () => {
	expect(parseRoleCommand("global strong model compat-fake/fake-strong")).toEqual({
		kind: "set",
		setting: { target: "role", name: "strong", item: "model" },
		value: "compat-fake/fake-strong",
		scope: "user",
	});
	expect(parseRoleCommand("global normal thinking high")).toEqual({
		kind: "set",
		setting: { target: "role", name: "normal", item: "thinking" },
		value: "high",
		scope: "user",
	});
	expect(parseRoleCommand("global opsx-propose role strong")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-propose", item: "role" },
		value: "strong",
		scope: "user",
	});
	// The lock carries the scope too: `global <role>` locks as always and writes the default role to
	// the user file (design Decision 6).
	expect(parseRoleCommand("global strong")).toEqual({ kind: "lock", role: "strong", scope: "user" });
	// Case is ignored like every other word.
	expect(parseRoleCommand("GLOBAL STRONG")).toEqual({ kind: "lock", role: "strong", scope: "user" });
});

// spec scenario "global 単独と status への global は誤り": neither names a setting to write.
test("global alone and global status are bad lines", () => {
	const alone = parseRoleCommand("global");
	expect(alone.kind).toBe("usage");
	const statusLine = parseRoleCommand("global status");
	expect(statusLine.kind).toBe("usage");
	// A second `global` names no object either.
	expect(parseRoleCommand("global global strong").kind).toBe("usage");
	// The report itself is unchanged by any of this.
	expect(parseRoleCommand("status")).toEqual({ kind: "status" });
});

// spec scenario "大文字小文字を区別しない"
test("every word matches without regard to case", () => {
	expect(parseRoleCommand("STRONG")).toEqual({ kind: "lock", role: "strong", scope: "project" });
	expect(parseRoleCommand("OpsX-Propose Role STRONG")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-propose", item: "role" },
		value: "strong",
		scope: "project",
	});
	expect(parseRoleCommand("Normal Thinking OFF")).toEqual({
		kind: "set",
		setting: { target: "role", name: "normal", item: "thinking" },
		value: "off",
		scope: "project",
	});
	expect(parseRoleCommand("opsx-verify THINKING Unset")).toEqual({
		kind: "set",
		setting: { target: "step", name: "opsx-verify", item: "thinking" },
		value: undefined,
		scope: "project",
	});
});

// spec scenario "空白を含むモデル参照": only a model reference runs to the end of the line.
test("a model reference keeps its spaces", () => {
	expect(parseRoleCommand("normal model Local/Qwen3.8 Flash Next").kind).toBe("set");
	expect(parseRoleCommand("normal model Local/Qwen3.8 Flash Next")).toEqual({
		kind: "set",
		setting: { target: "role", name: "normal", item: "model" },
		value: "Local/Qwen3.8 Flash Next",
		scope: "project",
	});
	// A thinking level is one word, so a second word is not part of it.
	expect(parseRoleCommand("normal thinking high strong").kind).toBe("usage");
});

// spec scenarios "空白を含むモデル参照" and "ID に空白を含む": the reference runs to the end of the
// line, and the resolution matches it against `provider/id` and the id, not against the display name.
test("resolves and saves a model whose id has spaces", async () => {
	const spaced: PiModel = fakeModel("Local", "Qwen3.8 Flash Next", { api: "openai" });
	const { pi, paths } = wire();

	const { notices } = await run(pi, "normal model Local/Qwen3.8 Flash Next", { available: [spaced] });

	expect(notices.some((notice) => notice.includes("no model matches"))).toBe(false);
	expect(paths).toEqual([{ path: ["models", "normal"], value: "Local/Qwen3.8 Flash Next" }]);

	// A model whose display name has the spaces but whose id does not is not reachable by that name: the
	// rule matches the id, as the retired model-selection command did (design Decision 7).
	const namedOnly: PiModel = fakeModel("Local", "qwen3.8-flash-next", { name: "Qwen3.8 Flash Next", api: "openai" });
	const named = wire();
	const refused = await run(named.pi, "normal model Qwen3.8 Flash Next", { available: [namedOnly] });
	expect(named.paths).toEqual([]);
	expect(refused.notices.at(-1)).toContain("no model matches");
});

// spec scenarios "項目を省略したステップ指定" and "空のモデル参照"
test("an omitted item or an empty value is a usage", () => {
	expect(parseRoleCommand("opsx-propose").kind).toBe("usage");
	expect(parseRoleCommand("normal model").kind).toBe("usage");
	expect(parseRoleCommand("normal thinking").kind).toBe("usage");
	expect(parseRoleCommand("opsx-apply role").kind).toBe("usage");
	expect(parseRoleCommand("status now").kind).toBe("usage");
});

// spec scenarios "解釈できない入力は変更しない" and "一覧に無い語は設定を変更しない"
test("leaves everything alone on an unparseable line", async () => {
	const { pi, phase, flat, paths } = wire();

	for (const args of ["strong bogus high", "teleport role strong", "gpt-5", "opsx-propose model strong", "opsx-propose thinking teleport"]) {
		const { notices, reloads } = await run(pi, args);
		expect(phase.current()).toBe("normal");
		expect(flat).toEqual([]);
		expect(paths).toEqual([]);
		expect(pi.entries).toEqual([]);
		expect(reloads()).toBe(0);
		expect(notices.at(-1)).toContain("use /spirits-role");
	}
});

// The usage is the only place the command explains itself, and a continuing step is the state a user is
// most likely to want out of, so the line names how a step ends (spec `managed-commands` /
// `/spirits-role` は対象 項目 値の文法で設定する, design Risks).
test("the usage names how a step ends", async () => {
	const { pi } = wire();

	const { notices } = await run(pi, "gibberish");

	const usage = notices.at(-1) ?? "";
	expect(usage).toContain("/spirits-clear");
	expect(usage).toMatch(/step ends|a step ends/);
	// A lock ends a step too, which is the other half of the way out.
	expect(usage).toContain("a role lock");
});

// spec scenario "引数誤りの使い方に save が載る" の新節: the usage says where a change lands by
// default and the word that chooses the user file instead.
test("the usage names the write target and the global word", async () => {
	const { pi } = wire();

	const { notices } = await run(pi, "gibberish");

	const usage = notices.at(-1) ?? "";
	expect(usage).toContain(".spirits/settings.json");
	expect(usage).toContain("global");
	expect(usage).toMatch(/user's settings/);
});

// spec scenario "global 語でユーザー設定に保存する" on the writers: the scope reaches the file the
// change lands in — the project writers take the default line, the user writers the `global` line,
// and the lock writes the default role the way it always has.
test("the write scope follows the line", async () => {
	const pi = new FakePi();
	// One recorder per scope's writers: which recorder a line reaches is which file the change lands in.
	const userSeen: unknown[] = [];
	const projectSeen: unknown[] = [];
	registerManagedCommands(asExtensionApi(pi), {
		phase: createRoutingPhase(),
		patchSettings: (patch) => userSeen.push(patch),
		patchSettingsPath: (path, value) => userSeen.push({ path, value }),
		patchProjectSettings: (patch) => projectSeen.push(patch),
		patchProjectSettingsPath: (path, value) => projectSeen.push({ path, value }),
	});

	await run(pi, "strong model compat-fake/fake-strong");
	await run(pi, "global strong model compat-fake/fake-strong");
	await run(pi, "global normal");

	// The default line wrote the project file; the `global` lines wrote the user file, the lock's
	// default-role patch included.
	expect(projectSeen).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);
	expect(userSeen).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }, { models: { role: "normal" } }]);
});

// spec scenario "global 単独と status への global は誤り" at the command: nothing is written, locked,
// or recorded, and the usage is what the user hears.
test("global alone and global status change nothing", async () => {
	const { pi, phase, flat, paths } = wire();

	for (const args of ["global", "global status"]) {
		const { notices, reloads } = await run(pi, args);
		expect(phase.current()).toBe("normal");
		expect(flat).toEqual([]);
		expect(paths).toEqual([]);
		expect(pi.entries).toEqual([]);
		expect(reloads()).toBe(0);
		expect(notices.at(-1)).toContain("use /spirits-role");
	}
});

// spec scenario "引数誤りの使い方に save が載る": the usage line is where a user learns what the
// command takes, so the retired word must be gone from it and its explanation gone with it.
test("the usage does not name save", async () => {
	const { pi } = wire();

	const { notices } = await run(pi, "bogus");

	const usage = notices.at(-1) ?? "";
	expect(usage).toContain("use /spirits-role");
	expect(usage).not.toContain("/spirits-role save");
	expect(usage).not.toContain("no item or value");
});

// --------------------------------------------------------------- the writes

test("a role lock records the session entry and saves the default role", async () => {
	const { pi, phase, flat } = wire();
	const context = await run(pi, "strong", { model: FAKE_MODEL, thinkingLevel: "medium" });

	expect(phase.current()).toBe("strong");
	expect(pi.entries).toEqual([{ customType: ROLE_ENTRY_TYPE, data: { role: "strong" } }]);
	expect(flat).toEqual([{ models: { role: "strong" } }]);
	expect(context.reloads()).toBe(1);
	// spec scenario "現在のモデルのまま strong にする": a lock changes the role only. The session's model
	// and thinking level are still what pi selected before the command ran.
	expect(context.ctx.model).toBe(FAKE_MODEL);
	expect(context.ctx.thinkingLevel).toBe("medium");
	expect(pi.modelChanges).toEqual([]);
	expect(pi.thinkingChanges).toEqual([]);
});

// spec "dual-model-routing / ロールのロックはステップを終える": the lock is an end condition, and the
// step record the routing layer keeps has to say the same thing the phase does.
test("a role lock ends the running step", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase({ listCommands: () => [slashCommandInfo("skill:openspec-apply-change", "skill")] });
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: () => {}, patchSettingsPath: () => {} });

	// The routing layer's own `input` handler feeds the phase; the command surface only ends steps.
	phase.handleInput("/skill:openspec-apply-change x");
	phase.requestResolved();
	expect(phase.step()?.name).toBe("opsx-apply");

	await run(pi, "strong");

	expect(phase.step()).toBeUndefined();
	expect(phase.current()).toBe("strong");
});

test("a step setting writes only its own key path", async () => {
	const { pi, paths } = wire();

	await run(pi, "opsx-propose role strong");
	await run(pi, "opsx-propose thinking high");
	await run(pi, "normal thinking max");

	expect(paths).toEqual([
		{ path: ["models", "steps", "opsx-propose", "role"], value: "strong" },
		{ path: ["models", "steps", "opsx-propose", "thinking"], value: "high" },
		{ path: ["models", "thinking", "normal"], value: "max" },
	]);
});

test("an unset deletes the key rather than writing the word", async () => {
	const { pi, paths } = wire();

	await run(pi, "opsx-propose thinking unset");
	await run(pi, "strong model unset");

	expect(paths).toEqual([
		{ path: ["models", "steps", "opsx-propose", "thinking"], value: undefined },
		{ path: ["models", "strong"], value: undefined },
	]);
});

// The list asks whether the global file holds the key before it deletes (spec `managed-commands` /
// 書き込み先にキーが実在しなければ解除は何もしない). The command line does not: the delete and the reload are
// one unconditional pair here, so an unset of a key the file never held rewrites the same content and
// reloads anyway. Pinned because the two surfaces read as one operation from the user's side.
test("the command line unset neither asks about the key nor skips the write", async () => {
	const pi = new FakePi();
	const paths: Array<{ path: SettingsPath; value: unknown }> = [];
	let asks = 0;
	registerManagedCommands(asExtensionApi(pi), {
		phase: createRoutingPhase(),
		patchSettings: () => {},
		patchSettingsPath: (path, value) => paths.push({ path, value }),
		settingsPathExists: () => {
			asks += 1;
			return false;
		},
	});

	const { reloads } = await run(pi, "strong model unset");

	expect(asks).toBe(0);
	expect(paths).toEqual([{ path: ["models", "strong"], value: undefined }]);
	expect(reloads()).toBe(1);
});

// --------------------------------------------------------------- model references

// spec "managed-commands / ロールのモデルの参照は完全一致から部分一致で決める"
test("resolves a role model reference", () => {
	expect(resolveModelTarget(CATALOG, "compat-fake/fake-strong")).toEqual({ model: FAKE_STRONG });
	// A bare id reaches the same entry, and a case-insensitive substring does too.
	expect(resolveModelTarget(CATALOG, "fake-model")).toEqual({ model: FAKE_MODEL });
	expect(resolveModelTarget(CATALOG, "FAKE-STRONG")).toEqual({ model: FAKE_STRONG });

	// Through the command, the resolved `provider/id` is what gets saved.
	const { pi, paths } = wire();
	void run(pi, "strong model fake-strong");
	expect(paths).toEqual([{ path: ["models", "strong"], value: "compat-fake/fake-strong" }]);
});

test("refuses a reference that matches no model", async () => {
	const { pi, paths } = wire();

	const { notices, reloads } = await run(pi, "strong model nowhere/nothing");

	expect(paths).toEqual([]);
	expect(reloads()).toBe(0);
	expect(notices.at(-1)).toContain('no model matches "nowhere/nothing"');
});

test("refuses an ambiguous reference", async () => {
	const { pi, paths } = wire();

	const { notices, reloads } = await run(pi, "normal model fake");

	expect(paths).toEqual([]);
	expect(reloads()).toBe(0);
	// The message names the count and shows candidates, which is what the user types back.
	expect(notices.at(-1)).toContain("matches 2 models");
	expect(notices.at(-1)).toContain("compat-fake/fake-model");
});

// The routing entry routes requests instead of answering them, so it can never be a role target. The
// test reads the api, not the name: a routing entry called anything else is still excluded.
test("the routing model is never a role target", () => {
	const routing: PiModel = fakeModel("other", "router", { api: "pi-virtual" });
	expect(resolveModelTarget([routing, FAKE_MODEL], "other/router")).toHaveProperty("error");
	expect(resolveModelTarget([routing, FAKE_MODEL], "fake-model")).toEqual({ model: FAKE_MODEL });
});

// --------------------------------------------------------------- the order of writes and reload

// spec "managed-commands / `/spirits-role` は選んだ値を既定として保存する": the reload is the last
// statement, because it retires this command's `pi` handle and context.
test("reloads last", async () => {
	const order: string[] = [];
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettings: () => order.push("write"),
	});
	const context = fakeCommandContext({ available: CATALOG });
	const counted = new Proxy(context.ctx, {
		get(target, key) {
			if (key === "reload") {
				return async () => {
					order.push("reload");
					context.reloads();
				};
			}
			return Reflect.get(target, key);
		},
	});

	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("strong", counted);

	// The session lock came first, then the file, then the reload, and nothing after it.
	expect(order).toEqual(["write", "reload"]);
	expect(phase.current()).toBe("strong");
});

// spec scenario "role を選んだときに描画する": the badge is the session's, not the runtime's, so it goes
// up on the lock the command just applied and before the reload that replaces the runtime drawing it.
test("a role lock draws the badge before the reload", async () => {
	const order: string[] = [];
	const pi = new FakePi();
	pi.settings = SETTINGS;
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		badge: { update: (lines) => order.push(`badge:${lines.role}`) },
		patchSettings: () => order.push("write"),
	});
	const context = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO });
	const counted = new Proxy(context.ctx, {
		get(target, key) {
			if (key === "reload") {
				return async () => {
					order.push("reload");
				};
			}
			return Reflect.get(target, key);
		},
	});

	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("strong", counted);

	expect(order).toEqual(["write", "badge:[strong]", "reload"]);
	expect(phase.current()).toBe("strong");
});

// spec scenario "設定の書き込みが失敗する": the session keeps what pi accepted, and nothing is reloaded.
test("keeps the session lock when the settings write fails", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettings: () => {
			throw new Error("the file is locked");
		},
	});

	const { notices, reloads } = await run(pi, "strong");

	expect(phase.current()).toBe("strong");
	expect(pi.entries).toEqual([{ customType: ROLE_ENTRY_TYPE, data: { role: "strong" } }]);
	expect(notices.at(-1)).toContain("role locked to strong");
	expect(notices.at(-1)).toContain("the default role was not saved");
	expect(notices.at(-1)).toContain("the file is locked");
	expect(reloads()).toBe(0);
});

test("a failed settings write for a step is reported the same way", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettingsPath: () => {
			throw new Error("EACCES: permission denied");
		},
	});

	const { notices, reloads } = await run(pi, "opsx-verify thinking low");

	expect(notices.at(-1)).toContain("set opsx-verify thinking low");
	expect(notices.at(-1)).toContain("the setting was not saved");
	expect(notices.at(-1)).toContain("EACCES");
	expect(reloads()).toBe(0);
});

// spec scenario "対話端末以外では一覧を開かない" for print: the argumentless command opens nothing and
// reports nothing, because print's stdout is the model's answer and the extension adds no second output.
test("print prints no status for the argumentless command", async () => {
	const { pi } = wire();

	const context = fakeCommandContext({ available: CATALOG, model: AUTO, mode: "print" });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("", context.ctx);

	expect(context.notices).toEqual([]);
	expect(context.custom.components).toHaveLength(0);
	expect(context.reloads()).toBe(0);
});

// spec scenario "save に項目や値を続けない": the retired word is an ordinary unknown target, so the grammar
// reads every spelling of it — bare, capitalized, padded, or continued with an item and a value — as a line
// it cannot read.
test("the retired save word parses as a usage", () => {
	for (const args of ["save", "SAVE", "  save  ", "save strong", "save models.role strong", "save now"]) {
		expect(parseRoleCommand(args).kind).toBe("usage");
	}
});

/**
 * The retired input is the unknown-word path, in every mode.
 *
 * The spec asks for the old `/spirits-role save` to land in the existing bad-input path rather than in a
 * notice of its own, so the check is not that a notice appears but that the notice is the one an arbitrary
 * unknown word gets: same reason with the word swapped, same warning kind, no settings write, no lock, no
 * session record, no reload, and no stdout of our own.
 *
 * print is told the same single notice because the grammar's bad-input path has no mode branch: what keeps
 * print's output clean is the host dropping notifications there, and what spirits owes is that it adds no
 * print-specific notice and writes nothing to stdout itself. The stdout watch below is the half spirits owns.
 *
 * One column runs the same lines on a session that sits on a physical model, which is the state where a
 * setting change would earn a routing-off notice: the refused line earns the unknown-word notice and
 * nothing else, one notice either way.
 */
test("the retired save input is told exactly like an unknown word in every mode", async () => {
	const written: string[] = [];
	const stdout = process.stdout.write.bind(process.stdout);
	process.stdout.write = ((chunk: string | Uint8Array) => {
		written.push(String(chunk));
		return true;
	}) as typeof process.stdout.write;
	const results: Array<{
		mode: string;
		/** Which selection this line ran on, so the baseline is the same session's unknown word. */
		session: string;
		args: string;
		notices: string[];
		notifications: Array<{ message: string; type: "info" | "warning" | "error" | undefined }>;
		reloads: number;
	}> = [];
	// The routing model and a physical model, because a physical selection is the one state that has a
	// routing notice to add — and a line the grammar cannot read does not add it.
	const sessions: Array<{ mode: "tui" | "rpc" | "print"; model: PiModel; name: string }> = [
		{ mode: "tui", model: AUTO, name: "routed" },
		{ mode: "rpc", model: AUTO, name: "routed" },
		{ mode: "print", model: AUTO, name: "routed" },
		{ mode: "tui", model: FAKE_MODEL, name: "physical" },
	];
	try {
		for (const session of sessions) {
			for (const args of ["teleport", "save", "save strong"]) {
				const { pi, phase, flat, paths } = wire();
				phase.setRole("strong");
				const context = await run(pi, args, { model: session.model, mode: session.mode });
				expect(phase.current()).toBe("strong");
				expect(phase.step()).toBeUndefined();
				expect(flat).toEqual([]);
				expect(paths).toEqual([]);
				expect(pi.entries).toEqual([]);
				expect(pi.modelChanges).toEqual([]);
				expect(pi.thinkingChanges).toEqual([]);
				results.push({
					mode: session.mode,
					session: session.name,
					args,
					notices: context.notices,
					notifications: context.notifications,
					reloads: context.reloads(),
				});
			}
		}
	} finally {
		process.stdout.write = stdout;
	}

	expect(results).toHaveLength(sessions.length * 3);
	for (const result of results) {
		const baseline = results.find(
			(candidate) => candidate.mode === result.mode && candidate.session === result.session && candidate.args === "teleport",
		);
		expect(baseline).toBeDefined();
		// The one difference from the unknown word is the word itself.
		if (result.args !== "teleport") expect(result.notices).toEqual([baseline!.notices[0].replace("teleport", "save")]);
		expect(result.notifications).toHaveLength(1);
		expect(result.notifications[0]?.type).toBe("warning");
		expect(result.notices[0]).toContain("is not a role, a step, or status");
		expect(result.notices[0]).toContain("use /spirits-role");
		// No save-specific guidance, no routing-off notice, and no enabling procedure ride along — on a
		// physical selection as much as on the routing model.
		expect(result.notices[0]).not.toContain("no item or value");
		expect(result.notices[0]).not.toContain("to enable");
		expect(result.notices.join("\n")).not.toContain("routing is off");
		expect(result.reloads).toBe(0);
	}
	// Nothing went to stdout in any mode: the result is told through the host's UI, or not at all.
	expect(written).toEqual([]);
});

// spec scenario "モデル未選択では警告しない": a session that selected no model is not a physical selection, so
// an ordinary setting write earns no routing-off notice at all.
test("an unselected model is not a physical model", async () => {
	const { pi, paths } = wire();

	const { notices, notifications, reloads } = await run(pi, "normal thinking high", { model: undefined });

	expect(paths).toEqual([{ path: ["models", "thinking", "normal"], value: "high" }]);
	expect(notifications[0]?.type).toBe("info");
	expect(reloads()).toBe(1);
	expect(notices.join("\n")).not.toContain("routing is off");
});

// --------------------------------------------------------------- step restoration on reload

// spec "dual-model-routing / ステップの復元": a reload replaced the runtime, not the conversation.
test("a reload restores the step the session recorded", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: () => {} });
	const branch: SessionEntry[] = [
		customEntry(ROLE_ENTRY_TYPE, { role: "strong" }, nextEntryId()),
		customEntry(STEP_ENTRY_TYPE, { step: "opsx-apply" }, nextEntryId()),
	];

	await run(pi, "", { branch, mode: "rpc" });
	await pi.fire("session_start", { type: "session_start", reason: "reload" }, fakeCommandContext({ branch }).ctx);

	expect(phase.current()).toBe("strong");
	expect(phase.step()?.name).toBe("opsx-apply");
});

// spec scenario "復帰でも継続中のステップを戻す": the branch's own records say what runs on it, and a
// start reads them instead of ending what it finds. A start writes nothing, so a later reload of the same
// branch reads the same step back.
test("a start that is not a reload restores the step the branch recorded", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: () => {} });
	const branch: SessionEntry[] = [customEntry(STEP_ENTRY_TYPE, { step: "opsx-apply" }, nextEntryId())];

	await pi.fire("session_start", { type: "session_start", reason: "resume" }, fakeCommandContext({ branch }).ctx);

	expect(phase.step()?.name).toBe("opsx-apply");
	expect(pi.entries).toEqual([]);
});

// spec "dual-model-routing / 再読み込みをまたぐロックと継続中のステップ": a step that does not continue is
// the one kind an interrupted session leaves behind, and an interrupted run returns to the lock.
test("a start that is not a reload does not restore a step that ends with its run", async () => {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: () => {} });
	const branch: SessionEntry[] = [customEntry(STEP_ENTRY_TYPE, { step: "sprt-opsx-verify-deep" }, nextEntryId())];

	await pi.fire("session_start", { type: "session_start", reason: "resume" }, fakeCommandContext({ branch }).ctx);

	expect(phase.step()).toBeUndefined();
	// This wiring has no routing layer, so no step hook is attached and nothing can be recorded here. What the
	// rejection of such a record writes to the session file is checked in `routing-phase-reload.test.ts`,
	// where both layers are registered the way `src/index.ts` registers them.
	expect(pi.entries).toEqual([]);
});
