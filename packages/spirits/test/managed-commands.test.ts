/**
 * The managed command surface: argument grammar, persistence, the role badge, and the conversation
 * boundary.
 *
 * The route branch itself (`registerModelRoles` present or absent) is covered here by registering the
 * whole extension against both hosts. The routing side of that decision is in
 * `routing-register.test.ts`, and the boundary against real pi sessions is in
 * `managed-commands-clear.test.ts`. Both files here run against the test doubles, so no pi process is
 * involved.
 */

import { afterAll, expect, test } from "bun:test";
import { asExtensionApi, customEntry, entryWithoutId, fakeModel, messageEntry, systemMessage, userMessage } from "./host/fake-pi.ts";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { AgentMessage, PiModel } from "../src/types/host.ts";
import { CLEAR_ENTRY_TYPE, COMMAND_SPIRITS_APPLY, COMMAND_SPIRITS_CLEAR, COMMAND_SPIRITS_INTENT_APPLY, COMMAND_SPIRITS_ROLE, ENV_AGENT_DIR, PI_VIRTUAL_MODEL_API, ROLE_ENTRY_TYPE, ROLE_MODEL_STATUS_KEY, ROLE_STATUS_KEY, ROUTING_STATE_ENTRY_TYPE } from "../src/constants.ts";
import { alreadyCleared, boundaryCompactionResult, clearBoundaryIndex, clearedMessageCount } from "../src/commands/clear.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import { inheritedRole, roleBadgeLines, roleModelDisplay } from "../src/commands/role.ts";
import {
	deleteProjectSettingsPathIfPresent,
	patchProjectSettings,
	patchProjectSettingsPath,
	patchSettingsFile,
	patchSettingsPath,
	planProjectWriteTarget,
	projectSettingsPath,
} from "../src/commands/settings-store.ts";
import type { SettingsPatch } from "../src/commands/settings-store.ts";
import { readRoutingSettings } from "../src/config.ts";
import spiritsExtension from "../src/index.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { fakeCatalog, fakeCommandContext, FakePi, makeModelSelectEvent, makeThinkingLevelSelectEvent } from "./routing/fake-pi.ts";

const MODEL_A: PiModel = fakeModel("anthropic", "claude-sonnet-4-5", { name: "Sonnet", api: "anthropic" });
const MODEL_B: PiModel = fakeModel("openai", "gpt-5-mini", { name: "GPT-5 Mini", api: "openai" });
/** The catalog the badge cases resolve against, and the selection that puts the routing in force. */
const COMPAT_MODEL: PiModel = fakeModel("compat-fake", "fake-model", { api: "openai" });
const COMPAT_STRONG: PiModel = fakeModel("compat-fake", "fake-strong", { api: "openai" });
const AUTO: PiModel = fakeModel("spirits", "auto", { api: "pi-virtual" });
const CATALOG = [COMPAT_MODEL, COMPAT_STRONG];

const tempDirs: string[] = [];
function tempDir(name: string): string {
	const dir = mkdtempSync(join(tmpdir(), `spirits-${name}-`));
	tempDirs.push(dir);
	return dir;
}

afterAll(() => {
	for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function entry(id: string, customType: string, data?: unknown): SessionEntry {
	return customEntry(customType, data, id);
}

function userEntry(id: string, text: string): SessionEntry {
	return messageEntry(userMessage(text), id);
}

function systemEntry(id: string): SessionEntry {
	return messageEntry(systemMessage("prompt"), id);
}

/** Commands and patches a wiring produced, with the settings writer replaced by a recorder. */
function wire(branch: readonly SessionEntry[] = [], settings: Record<string, unknown> = {}) {
	const pi = new FakePi();
	pi.settings = settings;
	const phase = createRoutingPhase();
	const patches: SettingsPatch[] = [];
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: (patch) => patches.push(patch) });
	return { pi, phase, patches };
}

/** A context on the routing model, with the catalog that resolves both roles. */
function routed(options: Parameters<typeof fakeCommandContext>[0] = {}) {
	return fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO, ...options });
}

/**
 * Wait for a spawned process to reach a state.
 *
 * A child that takes a lock does not take it at a predictable moment, and a test that slept for a guessed
 * duration would measure the guess. The states themselves — the lock directory present, the child gone —
 * are what the test waits on.
 */
async function waitFor(check: () => boolean, what: string, limitMs = 5_000): Promise<void> {
	const start = Date.now();
	while (!check()) {
		if (Date.now() - start > limitMs) throw new Error(`timed out waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
}

/**
 * The command surface writing pi's settings file at `path` with the production writer.
 *
 * Both halves of the writer go to the same file: the item writes take the path form, and the lock write takes
 * the field form, so a case that locks a role lands `models.role` in this file rather than in the real agent
 * directory.
 */
function writesTo(path: string): { pi: FakePi; phase: ReturnType<typeof createRoutingPhase> } {
	const pi = new FakePi();
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), {
		phase,
		patchSettings: (fields) => patchSettingsFile({ settingsPath: path, fields }),
		patchSettingsPath: (settingsPath, value) => patchSettingsPath({ settingsPath: path, path: settingsPath, value }),
	});
	return { pi, phase };
}

// --------------------------------------------------------------- role record and badge

test("a resumed session takes its role from the spirits record, then from a fork's record", () => {
	expect(inheritedRole([entry("1", ROLE_ENTRY_TYPE, { role: "strong" })])).toBe("strong");
	expect(inheritedRole([entry("1", ROUTING_STATE_ENTRY_TYPE, { provider: "spirits", modelId: "auto", role: "strong" })])).toBe(
		"strong",
	);
	expect(
		inheritedRole([
			entry("1", ROUTING_STATE_ENTRY_TYPE, { role: "strong" }),
			entry("2", ROLE_ENTRY_TYPE, { role: "normal" }),
		]),
	).toBe("normal");
	expect(inheritedRole([entry("1", ROLE_ENTRY_TYPE, { role: "gpt-5" })])).toBeUndefined();
	expect(inheritedRole([])).toBeUndefined();
});

test("a fork record without a role inherits nothing, so the configured default stands", () => {
	expect(inheritedRole([entry("1", ROUTING_STATE_ENTRY_TYPE, { provider: "spirits", modelId: "auto" })])).toBeUndefined();
});

// spec scenario "分岐ごとにロールを持つ": the role is read off the branch that was loaded, not off a
// session-wide value. Two branches with different records decide differently, and the same branch read
// again decides the same way — which is what a move between them shows.
test("each branch answers with the role it recorded", () => {
	const strongBranch = [entry("1", ROLE_ENTRY_TYPE, { role: "strong" })];
	const normalBranch = [entry("1", ROLE_ENTRY_TYPE, { role: "normal" })];

	expect(inheritedRole(strongBranch)).toBe("strong");
	expect(inheritedRole(normalBranch)).toBe("normal");
	expect(inheritedRole(strongBranch)).toBe("strong");
});

// spec scenario "読み取れない記録はロール未決定": a record whose role is not a word the vocabulary carries —
// a number, say — decides nothing, and reading the branch that holds one still finishes.
test("a record with a role that is not a word decides nothing", async () => {
	const unreadable = [entry("1", ROLE_ENTRY_TYPE, { role: 5 })];
	const { pi, phase } = wire(unreadable);
	const started = fakeCommandContext({ branch: unreadable });

	await pi.fire("session_start", { type: "session_start", reason: "resume" }, started.ctx);

	expect(inheritedRole(unreadable)).toBeUndefined();
	// Nothing was inherited, so the start settles on the unset default and the draw completes: pi would
	// show no badge here because no role was ever decided.
	expect(phase.lock()).toBe("normal");
	expect(pi.errors).toEqual([]);
});

// spec "managed-commands / role badge は拡張の status 行に出す": the badge is a projection with four states
// — a role with the level it asks for, a role with no level to ask for, the routing being off, and
// nothing answering at all — and each state is the word the spec spells.
test("the badge shows the role and level, or the word for the state that has neither", () => {
	expect(roleBadgeLines({ kind: "role", role: "strong", model: MODEL_A, thinkingLevel: "high" })).toEqual({
		role: "[strong high]",
		model: "claude-sonnet-4-5",
	});
	// A level nothing resolves is not a level to draw, and inventing one would name a request nobody sends.
	expect(roleBadgeLines({ kind: "role", role: "normal", model: MODEL_A }).role).toBe("[normal]");
	// The two states with no answering model draw one word and no model: the host's own stats row already
	// names the model the session sits on, and there is nothing to add to `[!]`.
	expect(roleBadgeLines({ kind: "off" })).toEqual({ role: "[off]", model: undefined });
	expect(roleBadgeLines({ kind: "none" })).toEqual({ role: "[!]", model: undefined });

	// spec scenario "制御文字を含む role は描画しない": without the escape byte the sequence is inert, so the
	// printable remainder shows as text, and a value that is nothing but control characters draws nothing.
	expect(roleBadgeLines({ kind: "role", role: "\u001b[31mred\u001b[0m", model: MODEL_A }).role).toBe("[[31mred[0m]");
	expect(roleBadgeLines({ kind: "role", role: "\u0001\u0007", model: MODEL_A }).role).toBeUndefined();
});

// spec scenario "id が境界の長さの応答モデル": the limit is a length, so the test names both sides of it —
// the id that still fits whole and the one that gives up its tail to the ellipsis.
test("an answering model id keeps its whole self up to the limit and its head past it", () => {
	expect(roleModelDisplay({ id: "x".repeat(23) })).toBe("x".repeat(23));
	expect(roleModelDisplay({ id: "x".repeat(24) })).toBe("x".repeat(24));
	expect(roleModelDisplay({ id: "x".repeat(25) })).toBe(`${"x".repeat(23)}\u2026`);
	expect(roleModelDisplay({ id: "x".repeat(26) })).toBe(`${"x".repeat(23)}\u2026`);
});

// spec scenarios "provider を含む長い id" and "id に空白が含まれる": a setting names a model as
// `provider/id`, and the footer has no room to repeat the provider the host already knows. A space inside
// an id is one of the characters counted, not a place to break — the line has a width, not a word list.
test("a long target shows the head of its id with no provider in front", async () => {
	const spaced = "reasoning model 2025 preview";
	const long: PiModel = fakeModel("deep-think", spaced);
	const { pi } = wire([], { defaultProvider: "deep-think", defaultModel: spaced });

	const started = routed({ available: [long, AUTO], authedProviders: ["deep-think"] });
	await pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);

	expect(started.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe(`${spaced.slice(0, 23)}\u2026`);
	expect(started.statuses.get(ROLE_MODEL_STATUS_KEY)).not.toContain("deep-think");
});

// spec scenario "モデル切り替えで badge が従う": `/model` is the host's command and spirits writes nothing to
// it, so the event is the only notice this surface gets, and the line cannot wait for a request to notice.
// The host rebuilds the context it emits with, so the selection the event carries is the selection the
// context carries too, and that is what the draw reads.
test("a model change redraws the badge without waiting for a request", async () => {
	const { pi } = wire([], { defaultProvider: "compat-fake", defaultModel: "fake-model" });
	const started = routed();
	await pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");

	const physical = routed({ model: COMPAT_MODEL });
	await pi.fire("model_select", makeModelSelectEvent(COMPAT_MODEL, AUTO), physical.ctx);

	expect(physical.statuses.get(ROLE_STATUS_KEY)).toBe("[off]");
	expect(physical.statuses.get(ROLE_MODEL_STATUS_KEY)).toBeUndefined();
});

// A session limited by `enabledModels` to physical models still routes — the selector's list is the host's
// business, and the model answering stays spirits' — and the line reports the selection it holds.
test("a session scoped to physical models still routes and shows the selection it holds", async () => {
	const { pi } = wire([], { defaultProvider: "compat-fake", defaultModel: "fake-model" });
	const scoped = routed({ scopedModels: [{ model: COMPAT_MODEL }] });

	await pi.fire("session_start", { type: "session_start", reason: "startup" }, scoped.ctx);

	// The selector holds a list of its own, but the model answering is still the routing's to choose.
	expect(scoped.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");
	expect(scoped.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-model");
});

// spec scenario "thinking レベルの切り替えで badge が従う": no role level is set, so the level the session
// selected is the level a request carries, and that is the level the line has to show.
test("a thinking level change redraws the level the request asks for", async () => {
	const { pi } = wire([], { defaultProvider: "compat-fake", defaultModel: "fake-model" });
	const started = routed({ thinkingLevel: "medium" });
	await pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[normal medium]");

	// The session's selection is what the host reports on the context of the event it fires.
	const raised = routed({ thinkingLevel: "high" });
	await pi.fire("thinking_level_select", makeThinkingLevelSelectEvent("high", "medium"), raised.ctx);

	expect(raised.statuses.get(ROLE_STATUS_KEY)).toBe("[normal high]");
});

// pi fires `thinking_level_select` only when the level really moves, so an operation that ends with the level
// where it started gives the line no event to react to. The redraw builds the value from the state rather than
// from the event, so a level that never changed still reads right — the line is not a log of notifications.
test("an operation that leaves the level alone still reads right on the line", async () => {
	const { pi } = wire([], {
		defaultProvider: "compat-fake",
		defaultModel: "fake-model",
		models: { strong: "compat-fake/fake-strong", thinking: { strong: "high" } },
	});
	// The session already selected the level locking strong is about to ask for.
	const started = routed({ thinkingLevel: "high" });
	await pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[normal high]");

	const locked = routed({ thinkingLevel: "high" });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("strong", locked.ctx);

	// No `thinking_level_select` was fired between the two lines, and the line moved anyway.
	expect(locked.statuses.get(ROLE_STATUS_KEY)).toBe("[strong high]");
	expect(locked.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-strong");
});

// spec "managed-commands / 物理モデル選択中はロールを出さない" and the routed half of the same requirement:
// the session's model decides whether there is a role to show at all.
test("the session start draws the badge for the model the session runs on", async () => {
	const { pi } = wire([], { defaultProvider: "compat-fake", defaultModel: "fake-model" });

	const physical = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: COMPAT_MODEL });
	await pi.fire("session_start", { type: "session_start", reason: "start" }, physical.ctx);
	expect(physical.statuses.get(ROLE_STATUS_KEY)).toBe("[off]");
	// No answering model: the host's footer already names the physical model, twice would be one too often.
	expect(physical.statuses.get(ROLE_MODEL_STATUS_KEY)).toBeUndefined();

	const started = routed();
	await pi.fire("session_start", { type: "session_start", reason: "start" }, started.ctx);
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[normal]");
	expect(started.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-model");
});

// Reloading extensions replaces the runtime that drew the badge, so the redraw is what keeps the role
// visible after a `/spirits-role` setting line reloaded the extension.
test("a reload draws the badge again", async () => {
	const { pi, phase } = wire([], { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } });
	phase.setRole("strong");
	const reloaded = routed();

	await pi.fire("session_start", { type: "session_start", reason: "reload" }, reloaded.ctx);

	expect(reloaded.statuses.get(ROLE_STATUS_KEY)).toBe("[strong]");
	expect(reloaded.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-strong");
});

test("a resumed session takes the lock back from its entries before showing the badge", async () => {
	const pi = new FakePi();
	// pi's settings are what a badge is projected from, and this session has a strong target of its own.
	pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model", models: { strong: "compat-fake/fake-strong" } };
	const phase = createRoutingPhase();
	registerManagedCommands(asExtensionApi(pi), { phase, patchSettings: () => {} });
	const started = routed({ branch: [entry("1", ROLE_ENTRY_TYPE, { role: "strong" })] });

	await pi.fire("session_start", { type: "session_start", reason: "resume" }, started.ctx);

	expect(phase.current()).toBe("strong");
	expect(started.statuses.get(ROLE_STATUS_KEY)).toBe("[strong]");
	expect(started.statuses.get(ROLE_MODEL_STATUS_KEY)).toBe("fake-strong");
});

// --------------------------------------------------------------- settings file

test("a settings write keeps the keys it was not told about, including pi's own", () => {
	const path = join(tempDir("settings-merge"), "settings.json");
	writeFileSync(
		path,
		JSON.stringify(
			{
				enabledModels: ["fake/model-a", "spirits/auto"],
				transport: "sse",
				quietStartup: true,
				tools: { deny: ["write"] },
				models: { strong: "fake/model-b", role: "normal" },
				customKey: { keep: 1 },
			},
			null,
			2,
		),
	);

	patchSettingsFile({ settingsPath: path, fields: { defaultModel: "model-a", models: { role: "strong" } } });

	const written = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
	expect(written).toEqual({
		enabledModels: ["fake/model-a", "spirits/auto"],
		transport: "sse",
		quietStartup: true,
		tools: { deny: ["write"] },
		// Only `role` changed inside `models`; `strong` is another owner's key.
		models: { strong: "fake/model-b", role: "strong" },
		customKey: { keep: 1 },
		defaultModel: "model-a",
	});
});

/**
 * The settings writes a role edit performs, against a real file and real processes.
 *
 * The command and the list share the writer (`role-write.ts`), and what this file owns is the other half:
 * that the lock is taken before the file is read, that a write which cannot get it leaves no file behind,
 * and that a merge keeps what it was not told about. The list's own cases are in
 * `managed-role-panel.test.ts`. One coexistence case drives Pi's own writer in a second process, so the
 * other side of that merge is the host's code rather than a copy of what it would do.
 */

// spec "managed-commands / 設定ファイルの作成はロック下で行う" の scenario 「ロックがない状態から初回保存する」,
// driven as an ordinary role edit: `/spirits-role normal thinking high` into a settings file that does not
// exist yet, while another process holds its lock.
test("a first edit that loses the lock creates no file, and the same command again keeps the other key", async () => {
	const dir = tempDir("settings-first-write-contended");
	const path = join(dir, "settings.json");
	const proceed = join(dir, "failure-observed");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	// (1) Another process takes the lock and keeps it until this test says it saw the failed write. Nothing
	// here guesses how long the retry budget takes: the budget is spent because the lock was held.
	const holder = Bun.spawn([process.execPath, child, path, "other", "hold", proceed], { stdout: "ignore", stderr: "pipe" });
	await waitFor(() => existsSync(`${path}.lock`), "the other process to hold the settings lock");

	const { pi } = writesTo(path);
	const command = pi.commands.get(COMMAND_SPIRITS_ROLE)!;

	// (2) The edit is told as a failure, no reload follows, and the file the writer could not lock is not
	// created — not even an empty one a later first write could mistake for the settings.
	const failed = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO });
	await command.handler("normal thinking high", failed.ctx);
	expect(failed.notices.at(-1)).toContain("the setting was not saved");
	expect(failed.notifications.at(-1)?.type).toBe("error");
	expect(failed.reloads()).toBe(0);
	expect(existsSync(path)).toBe(false);

	// (3) The holder lands its own key under the lock it still holds, and only then releases it.
	writeFileSync(proceed, "seen", "utf8");
	expect(await holder.exited).toBe(0);
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ other: "done" });

	// (4) The same command, run again, writes its own key and leaves that one alone.
	const again = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO });
	await command.handler("normal thinking high", again.ctx);
	expect(again.notices.at(-1)).toContain("set normal thinking high");
	expect(again.reloads()).toBe(1);
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ other: "done", models: { thinking: { normal: "high" } } });
}, 30_000);

// spec "managed-commands / 設定ファイルの作成はロック下で行う" の scenario 「同時の初回保存で両方のキーが残る」:
// two spirits writers into a missing file both land, because neither creates an empty file on its way to the
// lock. Pi as the other first writer is a known limitation, not a guarantee (design Decision 6).
test("two concurrent first writes keep both keys", async () => {
	const dir = tempDir("settings-first-concurrent");
	const path = join(dir, "settings.json");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	const writers = ["first", "second"].map((key) =>
		Bun.spawn([process.execPath, child, path, key, "write", "1"], { stdout: "pipe", stderr: "pipe" }),
	);
	const results = await Promise.all(writers.map((writer) => writer.exited));
	expect(results).toEqual([0, 0]);

	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ first: "done", second: "done" });
	expect(existsSync(`${path}.lock`)).toBe(false);
}, 30_000);

// spec "managed-commands / 設定の書き込みは Pi と同じロック手順で行う" の scenario 「ステップ 1 件の変更でほかのステップが残る」
test("a step write keeps the sibling steps", () => {
	const path = join(tempDir("settings-step-path"), "settings.json");
	writeFileSync(
		path,
		JSON.stringify(
			{
				enabledModels: ["fake/model-a"],
				models: {
					role: "normal",
					strong: "fake/model-b",
					steps: { "opsx-propose": { role: "strong" }, "opsx-verify": { thinking: "low" } },
				},
			},
			null,
			2,
		),
	);

	patchSettingsPath({ settingsPath: path, path: ["models", "steps", "opsx-propose", "thinking"], value: "high" });

	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		enabledModels: ["fake/model-a"],
		models: {
			role: "normal",
			strong: "fake/model-b",
			steps: { "opsx-propose": { role: "strong", thinking: "high" }, "opsx-verify": { thinking: "low" } },
		},
	});
});

// spec scenario "保存されたロールの対象が次のセッションで効く": the command's write lands as one string
// under `models.normal`, and the settings read a reload performs returns that value.
test("a saved role target is one string a reloaded read returns", async () => {
	const path = join(tempDir("settings-normal-round-trip"), "settings.json");
	const { pi } = writesTo(path);

	const context = fakeCommandContext({ available: [MODEL_A] });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("normal model anthropic/claude-sonnet-4-5", context.ctx);

	const saved = JSON.parse(readFileSync(path, "utf8"));
	expect(saved.models.normal).toBe("anthropic/claude-sonnet-4-5");
	// The fresh runtime's first read after the reload sees the value the command saved.
	expect(readRoutingSettings(saved).normal).toEqual({ provider: "anthropic", modelId: "claude-sonnet-4-5" });
});

// spec scenario "未設定へ戻すとキーが消える": the key is deleted, not written as `"unset"`.
test("unset deletes only the named key", () => {
	const path = join(tempDir("settings-unset"), "settings.json");
	writeFileSync(
		path,
		JSON.stringify({ models: { role: "normal", steps: { "opsx-propose": { role: "strong", thinking: "high" } } } }, null, 2),
	);

	patchSettingsPath({ settingsPath: path, path: ["models", "steps", "opsx-propose", "thinking"], value: undefined });

	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		models: { role: "normal", steps: { "opsx-propose": { role: "strong" } } },
	});

	// Deleting a key that was never there changes nothing but the file's own content, and an unset of a
	// whole branch leaves its parent object alone.
	patchSettingsPath({ settingsPath: path, path: ["models", "steps", "opsx-teleport", "role"], value: undefined });
	patchSettingsPath({ settingsPath: path, path: ["models", "thinking", "normal"], value: "max" });
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		models: { role: "normal", thinking: { normal: "max" }, steps: { "opsx-propose": { role: "strong" } } },
	});
});

test("a settings write creates the file when the agent dir has none", () => {
	const path = join(tempDir("settings-create"), "settings.json");
	patchSettingsFile({ settingsPath: path, fields: { defaultModel: "model-a" } });
	expect(readFileSync(path, "utf8")).toContain('"defaultModel": "model-a"');
});

// spec scenario "a settings file that is empty": pi treats an empty settings file as no settings, so
// writing to one is not a corrupted-file case.
test("an empty settings file is written as a settings object", () => {
	const path = join(tempDir("settings-empty"), "settings.json");
	writeFileSync(path, "", "utf8");
	patchSettingsFile({ settingsPath: path, fields: { defaultModel: "model-a" } });
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ defaultModel: "model-a" });
});

// A byte-order mark is what some editors leave behind. It is not part of the JSON text, so the file
// stays readable by pi afterwards.
test("a settings file with a byte-order mark is merged and written back without it", () => {
	const path = join(tempDir("settings-bom"), "settings.json");
	writeFileSync(path, "\uFEFF" + JSON.stringify({ base: true }), "utf8");
	patchSettingsFile({ settingsPath: path, fields: { defaultModel: "model-a" } });

	const text = readFileSync(path, "utf8");
	expect(text.startsWith("\uFEFF")).toBe(false);
	expect(JSON.parse(text)).toEqual({ base: true, defaultModel: "model-a" });
});

// --------------------------------------------------------------- the project scope

// spec `managed-commands` / 設定ファイルの作成はロック下で行う on the project path: the first project
// write creates `<cwd>/.spirits/settings.json` under the lock, and the write is the same merge the
// global file gets (design Decision 1 of `add-project-role-settings`).
test("a first project write creates the settings file under the lock", () => {
	const dir = tempDir("settings-project-first");
	const cwd = join(dir, "work");
	mkdirSync(cwd, { recursive: true });
	expect(existsSync(projectSettingsPath(cwd))).toBe(false);

	patchProjectSettingsPath({ cwd, path: ["models", "strong"], value: "compat-fake/fake-strong" });

	const written = JSON.parse(readFileSync(projectSettingsPath(cwd), "utf8")) as Record<string, unknown>;
	expect(written).toEqual({ models: { strong: "compat-fake/fake-strong" } });
	// The flat form merges into the object on disk the same way, beside keys another owner put there.
	patchProjectSettings({ cwd, fields: { models: { role: "strong" }, theme: "dark" } });
	expect(JSON.parse(readFileSync(projectSettingsPath(cwd), "utf8"))).toEqual({
		models: { strong: "compat-fake/fake-strong", role: "strong" },
		theme: "dark",
	});
});

// The project writers take the lock of the project path, so a write that loses it fails and leaves no
// file behind, exactly like the global first-write case above.
test("a project first write that loses the lock creates no file", async () => {
	const dir = tempDir("settings-project-contended");
	const cwd = join(dir, "work");
	// The directory is there and the settings file is not: the guarantee under test is that the file is
	// not created, and the lock itself needs the directory to live in.
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	const path = projectSettingsPath(cwd);
	const proceed = join(dir, "failure-observed");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	const holder = Bun.spawn([process.execPath, child, path, "other", "hold", proceed], { stdout: "ignore", stderr: "pipe" });
	await waitFor(() => existsSync(`${path}.lock`), "the other process to hold the project settings lock");

	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "strong" } } })).toThrow();
	expect(existsSync(path)).toBe(false);

	writeFileSync(proceed, "seen", "utf8");
	expect(await holder.exited).toBe(0);
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ other: "done" });

	// The same write again lands beside the key the other process left.
	patchProjectSettings({ cwd, fields: { models: { role: "strong" } } });
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ other: "done", models: { role: "strong" } });
}, 30_000);

// spec scenario "未設定へ戻すとキーが消える" on the project scope: the delete removes the one key and
// keeps its siblings, and a key the file does not hold is not rewritten.
test("a project unset deletes only the named key", () => {
	const dir = tempDir("settings-project-unset");
	const cwd = join(dir, "work");
	const path = join(cwd, ".spirits", "settings.json");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify({ models: { role: "normal", steps: { "opsx-propose": { role: "strong", thinking: "high" } } } }, null, 2),
		"utf8",
	);

	expect(deleteProjectSettingsPathIfPresent({ cwd, path: ["models", "steps", "opsx-propose", "thinking"] })).toBe(true);
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		models: { role: "normal", steps: { "opsx-propose": { role: "strong" } } },
	});

	// A second delete of the same key finds nothing and leaves the bytes alone.
	expect(deleteProjectSettingsPathIfPresent({ cwd, path: ["models", "steps", "opsx-propose", "thinking"] })).toBe(false);
});

// spec scenario "プロジェクトのパスが作業ディレクトリの外を指けば書かない": a `.spirits` directory or a
// `settings.json` that is a link out of the working directory refuses every project write, and the
// file on the other side of the link does not change.
test("a project write through a link outside the working directory is refused", () => {
	const dir = tempDir("settings-project-escape");
	const cwd = join(dir, "work");
	const outside = join(dir, "outside");
	mkdirSync(cwd, { recursive: true });
	mkdirSync(outside, { recursive: true });
	const outsideSettings = join(outside, "settings.json");
	writeFileSync(outsideSettings, JSON.stringify({ models: { role: "normal" } }), "utf8");

	// (1) The `.spirits` directory itself is the link.
	symlinkSync(outside, join(cwd, ".spirits"));
	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "strong" } } })).toThrow(/outside the working directory/);
	expect(() => patchProjectSettingsPath({ cwd, path: ["models", "strong"], value: "compat-fake/fake-strong" })).toThrow(
		/outside the working directory/,
	);
	expect(() => deleteProjectSettingsPathIfPresent({ cwd, path: ["models", "role"] })).toThrow(/outside the working directory/);
	expect(JSON.parse(readFileSync(outsideSettings, "utf8"))).toEqual({ models: { role: "normal" } });
	rmSync(join(cwd, ".spirits"), { recursive: true });

	// (2) The directory is real and the settings file inside it is the link.
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	symlinkSync(outsideSettings, join(cwd, ".spirits", "settings.json"));
	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "strong" } } })).toThrow(/outside the working directory/);
	expect(JSON.parse(readFileSync(outsideSettings, "utf8"))).toEqual({ models: { role: "normal" } });

	// (3) A plain in-directory project file writes fine, so the guard is about the link, not the path.
	rmSync(join(cwd, ".spirits", "settings.json"));
	patchProjectSettingsPath({ cwd, path: ["models", "strong"], value: "compat-fake/fake-strong" });
	expect(JSON.parse(readFileSync(join(cwd, ".spirits", "settings.json"), "utf8"))).toEqual({
		models: { strong: "compat-fake/fake-strong" },
	});
});

// d-verify1 C-2: `existsSync` reads a link to a file that is not there as an absent file, while the
// write still creates it at the link's target. The guard walks the links the way the write does, so a
// first creation through a dangling link is refused too — inside a real `.spirits` directory and with
// the directory itself dangling.
test("a first-creation write through a link to a file that is not there is refused", () => {
	const dir = tempDir("settings-project-dangling-link");
	const cwd = join(dir, "work");
	const outside = join(dir, "outside");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	mkdirSync(outside, { recursive: true });
	const missing = join(outside, "settings.json");

	// (1) The settings file is a link to a file that does not exist yet: the first write would create
	// it outside the working directory.
	symlinkSync(missing, join(cwd, ".spirits", "settings.json"));
	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "strong" } } })).toThrow(/outside the working directory/);
	expect(() => patchProjectSettingsPath({ cwd, path: ["models", "strong"], value: "compat-fake/fake-strong" })).toThrow(
		/outside the working directory/,
	);
	expect(() => deleteProjectSettingsPathIfPresent({ cwd, path: ["models", "role"] })).toThrow(/outside the working directory/);
	expect(existsSync(missing)).toBe(false);
	rmSync(join(cwd, ".spirits"), { recursive: true });

	// (2) The `.spirits` directory itself is a dangling link: the walk finds the link where
	// `existsSync` finds nothing, and the first creation is refused at the link's target, with the
	// refusal's own reason instead of whatever the directory creation would have said.
	symlinkSync(join(outside, "deep"), join(cwd, ".spirits"));
	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "strong" } } })).toThrow(/outside the working directory/);
	expect(existsSync(join(outside, "deep", "settings.json"))).toBe(false);
});

// d-verify2 C-2: the lock and the write are tied to the landing path the boundary check verified, and
// the check runs again under that lock. The plan names the verified landing, the write lands there,
// and when the links move afterwards the plan's own check refuses — the write cannot slip to the place
// the inspection did not look.
test("the project write is tied to the inspected landing path", () => {
	const dir = tempDir("settings-project-landing-tie");
	const cwd = join(dir, "work");
	// The landing is inside the working directory; the swap target is outside it.
	const real = join(cwd, "realdir");
	const outside = join(dir, "outside");
	mkdirSync(cwd, { recursive: true });
	mkdirSync(real, { recursive: true });
	mkdirSync(outside, { recursive: true });
	const outsideSettings = join(outside, "settings.json");
	writeFileSync(outsideSettings, JSON.stringify({ models: { role: "normal" } }), "utf8");
	symlinkSync(real, join(cwd, ".spirits"));

	// The plan is the verified landing, not the spelling: the link's target inside the working directory.
	const plan = planProjectWriteTarget(cwd);
	expect(plan.settingsPath).toBe(join(realpathSync(real), "settings.json"));
	expect(() => plan.confirmUnchanged()).not.toThrow();

	// The write lands on the verified landing path.
	patchProjectSettings({ cwd, fields: { models: { role: "strong" } } });
	expect(JSON.parse(readFileSync(plan.settingsPath, "utf8"))).toEqual({ models: { role: "strong" } });

	// The link now points out of the working directory: the plan's under-the-lock check refuses, and so
	// does a fresh write, with the file on the other side of the link untouched.
	rmSync(join(cwd, ".spirits"));
	symlinkSync(outside, join(cwd, ".spirits"));
	expect(() => plan.confirmUnchanged()).toThrow(/changed under the lock/);
	expect(() => patchProjectSettings({ cwd, fields: { models: { role: "normal" } } })).toThrow(/outside the working directory/);
	expect(JSON.parse(readFileSync(outsideSettings, "utf8"))).toEqual({ models: { role: "normal" } });
});

// d-verify2 C-2 on the first creation: a dangling link inside the working directory writes to the
// landing the inspection verified — creating the landing's directory — instead of failing halfway or
// following a path the inspection never resolved.
test("a first creation through a dangling link inside the working directory lands where the inspection verified", () => {
	const dir = tempDir("settings-project-dangling-inside");
	const cwd = join(dir, "work");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	// A relative link whose target directory does not exist yet: `existsSync` reads the link as absent.
	symlinkSync("../landing/settings.json", join(cwd, ".spirits", "settings.json"));

	const plan = planProjectWriteTarget(cwd);
	expect(() => plan.confirmUnchanged()).not.toThrow();
	patchProjectSettingsPath({ cwd, path: ["models", "strong"], value: "compat-fake/fake-strong" });

	// The bytes landed at the verified landing, and the link now resolves to that same file.
	const landing = join(cwd, "landing", "settings.json");
	expect(existsSync(landing)).toBe(true);
	expect(JSON.parse(readFileSync(landing, "utf8"))).toEqual({ models: { strong: "compat-fake/fake-strong" } });
	expect(JSON.parse(readFileSync(join(cwd, ".spirits", "settings.json"), "utf8"))).toEqual({
		models: { strong: "compat-fake/fake-strong" },
	});
});

// spec requirement "managed コマンドの登録": 登録はロードごとに必ず行う。host 側の分岐は無くなったので、
// entry point を通して 4 コマンドだけを数える (それ以上でもそれ以下でもないことを見る)。
test("registers spirits-role, spirits-clear, spirits-intent-apply, and spirits-apply on every load", () => {
	const pi = new FakePi();
	spiritsExtension(asExtensionApi(pi));
	expect([...pi.commands.keys()].sort()).toEqual(
		[COMMAND_SPIRITS_APPLY, COMMAND_SPIRITS_INTENT_APPLY, COMMAND_SPIRITS_CLEAR, COMMAND_SPIRITS_ROLE].sort(),
	);
});

// spec scenario "プロジェクト保存はユーザーファイルを変えない" end to end through the entry: the entry
// injects the project writers with the session's working directory, so a default settings change
// lands in `<cwd>/.spirits/settings.json` and the user file in the agent directory is never created
// (design Decision 1 of `add-project-role-settings`).
test("the entry writes default settings changes to the project file", async () => {
	const dir = tempDir("entry-project-write");
	const cwd = join(dir, "work");
	const agentDir = join(dir, "agent");
	mkdirSync(cwd, { recursive: true });
	mkdirSync(agentDir, { recursive: true });
	const previous = process.env[ENV_AGENT_DIR];
	process.env[ENV_AGENT_DIR] = agentDir;
	try {
		const pi = new FakePi();
		pi.settings = { defaultProvider: "compat-fake", defaultModel: "fake-model" };
		spiritsExtension(asExtensionApi(pi));

		// The session reports its working directory at start, the way a real host does.
		const host = { available: CATALOG, registered: [AUTO, ...CATALOG], authedProviders: ["compat-fake"], model: AUTO, cwd };
		const started = fakeCommandContext(host);
		await pi.fire("session_start", { type: "session_start", reason: "startup" }, started.ctx);

		const context = fakeCommandContext(host);
		await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("strong model compat-fake/fake-strong", context.ctx);

		// The key is in the project file, the user file was never created, and the reload followed.
		expect(JSON.parse(readFileSync(join(cwd, ".spirits", "settings.json"), "utf8"))).toEqual({
			models: { strong: "compat-fake/fake-strong" },
		});
		expect(existsSync(join(agentDir, "settings.json"))).toBe(false);
		expect(context.reloads()).toBe(1);
	} finally {
		if (previous === undefined) delete process.env[ENV_AGENT_DIR];
		else process.env[ENV_AGENT_DIR] = previous;
	}
});

test("a settings file that is not JSON is reported instead of overwritten", () => {
	const path = join(tempDir("settings-invalid"), "settings.json");
	writeFileSync(path, "{ not json");
	expect(() => patchSettingsFile({ settingsPath: path, fields: { defaultModel: "model-a" } })).toThrow(/not valid JSON/);
	expect(readFileSync(path, "utf8")).toBe("{ not json");
});

test("two processes that write different fields both land, and the file stays readable", async () => {
	const dir = tempDir("settings-concurrent");
	const path = join(dir, "settings.json");
	writeFileSync(path, JSON.stringify({ base: true }), "utf8");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	const writers = ["first", "second"].map((key) =>
		Bun.spawn([process.execPath, child, path, key, "write", "25"], { stdout: "pipe", stderr: "pipe" }),
	);
	const results = await Promise.all(writers.map((child) => child.exited));
	expect(results).toEqual([0, 0]);

	const written = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
	expect(written).toEqual({ base: true, first: "done", second: "done" });
}, 30_000);

/**
 * Pi's own writer in a process of its own, through the published API (`SettingsManager.create`, a Pi setter,
 * `flush`) rather than a stand-in for it.
 *
 * The child drains `SettingsManager.drainErrors()` after `flush()` and exits 1 with the drained messages when
 * Pi itself reported a problem, so the parent reads that exit as Pi's own verdict. `wait` makes the child park
 * on a flag before it writes, which is how the coexistence race is started without a duration.
 */
function spawnPiWriter(dir: string, key: string, wait?: { ready: string; go: string }) {
	return Bun.spawn(
		[
			process.execPath,
			join(import.meta.dir, "fixtures", "pi-settings-writer-child.ts"),
			dir,
			dir,
			key,
			...(wait ? ["--wait", wait.ready, wait.go] : []),
		],
		{ stdout: "ignore", stderr: "pipe" },
	);
}

/** A Pi writer's exit, with Pi's own words carried into the failure when it reports anything. */
async function cleanPiWrite(child: ReturnType<typeof spawnPiWriter>, what: string): Promise<void> {
	const code = await child.exited;
	if (code === 0) return;
	throw new Error(`${what} exited ${code}: ${await new Response(child.stderr).text()}`);
}

// spec "managed-commands / 設定の書き込みは Pi と同じロック手順で行う" の scenario 「Pi の書き込みと交互に書く」,
// driven in the order the scenario states rather than as a race, so the result is the same every run: Pi saves
// its default thinking level and flushes, spirits writes the default role between that and a second Pi save of
// another key, and every key stands at the end. The file already exists, because Pi 1.6.0 builds its write out
// of an empty content before it takes the lock when the file is missing — the first-creation race with Pi is a
// known limitation (design Decision 6), not this guarantee.
test("Pi's writer and an ordinary edit alternate and keep every key", async () => {
	const dir = tempDir("settings-pi-alternating");
	const path = join(dir, "settings.json");
	writeFileSync(path, JSON.stringify({ base: true, enabledModels: ["fake/model-a"], models: { role: "normal" } }, null, 2));

	// (1) Pi saves the default thinking level and flushes, and (2) its own error list stands empty.
	await cleanPiWrite(spawnPiWriter(dir, "thinking"), "Pi's first write");

	// (3) spirits writes the default role — a key Pi never touches — into the file Pi just rewrote.
	const { pi } = writesTo(path);
	const locked = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO });
	await pi.commands.get(COMMAND_SPIRITS_ROLE)!.handler("strong", locked.ctx);
	// The write notice, and the separate warning that strong has nothing to run on in this catalog.
	expect(locked.notices.join("\n")).toContain("role locked to strong");

	// (4) Pi saves another key, again with nothing of its own to report.
	await cleanPiWrite(spawnPiWriter(dir, "theme"), "Pi's second write");

	// (5) Both Pi keys, the role spirits wrote, and the keys neither writer owns.
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		base: true,
		enabledModels: ["fake/model-a"],
		defaultThinkingLevel: "high",
		theme: "pi-coexistence",
		models: { role: "strong" },
	});
	expect(existsSync(`${path}.lock`)).toBe(false);
}, 60_000);

// spec "managed-commands / 設定の書き込みは Pi と同じロック手順で行う" の scenario 「別プロセスとの同時書き込み」:
// the two writers are started by one shared signal, never by a duration. Each round the Pi child loads the
// settings, raises a ready flag and parks on a go flag; the parent waits for that ready flag, raises the go
// flag and writes its own key immediately, so both reach the lock from the same moment. The rounds each give
// both sides a key of their own, so a write the lock lost cannot hide behind a key the other side holds.
test("Pi's writer and spirits write at the same moment and keep every key", async () => {
	const dir = tempDir("settings-pi-simultaneous");
	const path = join(dir, "settings.json");
	writeFileSync(path, JSON.stringify({ base: true, enabledModels: ["fake/model-a"] }, null, 2));

	const { pi } = writesTo(path);
	const command = pi.commands.get(COMMAND_SPIRITS_ROLE)!;
	// One Pi key and one spirits setting per round, twelve keys in all.
	const rounds: Array<{ piKey: string; line: string }> = [
		{ piKey: "thinking", line: "strong" },
		{ piKey: "theme", line: "normal thinking high" },
		{ piKey: "steering", line: "strong thinking max" },
		{ piKey: "followUp", line: "normal model compat-fake/fake-model" },
		{ piKey: "shellPath", line: "strong model compat-fake/fake-strong" },
		{ piKey: "hideThinking", line: "opsx-propose role strong" },
	];

	for (const [round, step] of rounds.entries()) {
		const ready = join(dir, `pi-ready-${round}`);
		const go = join(dir, `go-${round}`);
		const child = spawnPiWriter(dir, step.piKey, { ready, go });
		await waitFor(() => existsSync(ready), `the Pi writer to park for round ${round}`, 20_000);
		// Raising the flag and writing on the next statement is the whole ordering this case states.
		writeFileSync(go, "go", "utf8");
		const context = fakeCommandContext({ available: CATALOG, authedProviders: ["compat-fake"], model: AUTO });
		const raced = command.handler(step.line, context.ctx);
		await cleanPiWrite(child, `the Pi write of round ${round}`);
		await raced;
		expect(context.notices.at(-1)).not.toContain("not saved");
	}

	// Every key of both writers, and the keys neither of them owns, in a file that still parses.
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		base: true,
		enabledModels: ["fake/model-a"],
		defaultThinkingLevel: "high",
		theme: "pi-coexistence",
		steeringMode: "one-at-a-time",
		followUpMode: "one-at-a-time",
		shellPath: "/bin/sh",
		hideThinkingBlock: true,
		models: {
			role: "strong",
			normal: "compat-fake/fake-model",
			strong: "compat-fake/fake-strong",
			thinking: { normal: "high", strong: "max" },
			steps: { "opsx-propose": { role: "strong" } },
		},
	});
	expect(existsSync(`${path}.lock`)).toBe(false);
}, 120_000);

// --------------------------------------------------------------- conversation boundary

test("the boundary index and the already-cleared check read the newest entry", () => {
	expect(clearBoundaryIndex([userEntry("1", "a")])).toBe(-1);
	expect(clearBoundaryIndex([userEntry("1", "a"), entry("2", CLEAR_ENTRY_TYPE, { at: 1 }), userEntry("3", "b")])).toBe(1);
	expect(alreadyCleared([userEntry("1", "a"), entry("2", CLEAR_ENTRY_TYPE, { at: 1 })])).toBe(true);
	expect(alreadyCleared([userEntry("1", "a"), entry("2", CLEAR_ENTRY_TYPE, { at: 1 }), userEntry("3", "b")])).toBe(false);
});

test("the cleared count covers the conversation before the boundary and nothing after it", () => {
	const branch = [systemEntry("s"), userEntry("1", "first"), userEntry("2", "second"), entry("3", CLEAR_ENTRY_TYPE), userEntry("4", "after")];
	const { ctx } = fakeCatalog({ branch });
	expect(clearedMessageCount(ctx.sessionManager)).toBe(2);
});

test("a boundary that is not on the branch, or one with no id, drops nothing", () => {
	const unlocatable: SessionEntry = entryWithoutId(CLEAR_ENTRY_TYPE);
	const { ctx } = fakeCatalog({ branch: [userEntry("1", "first"), unlocatable] });
	expect(clearedMessageCount(ctx.sessionManager)).toBe(0);
});

// Whether a summary would carry cleared conversation is a fact about pi's projection, and the fake
// projection here cannot show it: it projects only message entries. The compaction takeover is
// therefore tested against real pi sessions, in `managed-commands-clear.test.ts`.
