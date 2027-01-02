import { expect, test } from "bun:test";
import { type ToolDefinition } from "@earendil-works/pi-coding-agent";
import type { PiModel } from "../src/types/host.ts";
import { asExtensionApi, fakeModel } from "./host/fake-pi.ts";
import spiritsExtension from "../src/index.ts";
import { BASH_PIPE_ALLOW_FILTERS, TSREPL_CELL_ENTRY_TYPE } from "../src/constants.ts";
import type { CellMetrics } from "../src/repl/metrics.ts";
import { DEFAULT_SYNC_WATCHDOG, MAX_TIMEOUT, MIN_TIMEOUT } from "../src/repl/cell.ts";
import { OUTPUT_LIMIT } from "../src/repl/format.ts";
import { createShHostFn } from "../src/repl/hostfns.ts";
import { createRlmHostFn } from "../src/rlm/hostfn.ts";
import type { SpawnParams } from "../src/rlm/spawn.ts";
import { readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHILD_TMPDIR_PREFIX } from "../src/repl/supervisor.ts";
import { createTsreplTool, registerTsrepl, TSREPL_PROMPT_SNIPPET, type TsreplTool } from "../src/tools.ts";
import { sessionEntryToContextMessages, SessionManager } from "./pi-runtime/session-manager.ts";
import { FakePi } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";

const CHILD_MODEL: PiModel = fakeModel("p", "m");
const ZERO_TOKENS = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

function textOf(result: { content: readonly unknown[] }): string {
	const first = result.content[0];
	if (typeof first === "object" && first !== null && "text" in first && typeof first.text === "string") {
		return first.text;
	}
	return "";
}

/** The cell child directories the temporary root holds right now. */
function childDirectories(): string[] {
	return readdirSync(tmpdir()).filter((name) => name.startsWith(CHILD_TMPDIR_PREFIX));
}

// The supervisor starts the child at the first cell, not when the tool is built: a session that never runs a
// cell should not leave a process and a directory behind, and the extension registers this tool on every
// startup.
// The supervisor and this test both read `os.tmpdir()` per call, so pointing `TMPDIR` at a private
// directory makes `childDirectories()` count only this test's children even when another worker is
// running the same kind of cell.
test("ツール登録時点では子を起動しない", async () => {
	const savedTmpdir = process.env.TMPDIR;
	const privateRoot = await mkdtemp(join(tmpdir(), "spirits-tools-child-"));
	process.env.TMPDIR = privateRoot;
	try {
		const before = childDirectories().length;
		const pi = new FakePi();
		registerTsrepl(asExtensionApi(pi));
		const tool = pi.tools.find((entry) => entry.name === "tsrepl") as unknown as TsreplTool | undefined;
		if (tool === undefined) throw new Error("the extension registered no tsrepl tool");
		expect(childDirectories().length).toBe(before);

		await tool.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
		expect(childDirectories().length).toBeGreaterThan(before);

		// The session ending is what stops it again.
		for (const handler of pi.handlers.get("session_shutdown") ?? []) {
			await handler({ type: "session_shutdown" } as never, undefined as never);
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(childDirectories().length).toBe(before);
	} finally {
		if (savedTmpdir === undefined) delete process.env.TMPDIR;
		else process.env.TMPDIR = savedTmpdir;
		await rm(privateRoot, { recursive: true, force: true });
	}
}, 30_000);

test("切り替えが取り消されたら子は生き残る", async () => {
	// The host lets an extension answer `cancel` to a switch and to a fork, and then the session carries on. A
	// cell process closed at that point would leave a session that stayed put without its `globalThis` and `_`,
	// so only the point after the transition is watched (design D2).
	const pi = new FakePi();
	registerTsrepl(asExtensionApi(pi));
	const tool = pi.tools.find((entry) => entry.name === "tsrepl") as unknown as TsreplTool | undefined;
	if (tool === undefined) throw new Error("the extension registered no tsrepl tool");
	expect(pi.handlersFor("session_before_switch")).toBe(0);
	expect(pi.handlersFor("session_before_fork")).toBe(0);

	const first = await tool.execute(
		"id",
		{ code: "globalThis.acrossSwitch = 7; return 1" },
		undefined,
		undefined,
		makeToolContext(),
	);
	expect(textOf(first)).toContain("1");

	// The transition is announced and then called off. Nothing was subscribed to it, so the child is still the
	// one that holds the state the first cell left behind.
	for (const event of ["session_before_switch", "session_before_fork"]) {
		for (const handler of pi.handlers.get(event) ?? []) {
			await handler({ type: event } as never, undefined as never);
		}
	}
	const second = await tool.execute("id", { code: "return acrossSwitch" }, undefined, undefined, makeToolContext());
	expect(textOf(second)).toContain("7");
	await tool.close();
}, 30_000);

test("tool schema", () => {
	const tool = createTsreplTool();
	expect(tool.name).toBe("tsrepl");
	expect(tool.exposure).toBe("direct");
	expect(tool.executionMode).toBe("sequential");

	const schema = tool.parameters as unknown as {
		type: string;
		properties: Record<string, unknown>;
		required?: string[];
	};
	expect(schema.type).toBe("object");
	expect(Object.keys(schema.properties).sort()).toEqual(["code", "description", "reset", "timeout"]);
	expect(schema.required ?? []).toContain("code");
});

test("tool description", () => {
	const tool = createTsreplTool();
	expect(tool.description).toContain("globalThis");
});

test("tool prompt snippet and guidelines", () => {
	const tool = createTsreplTool();
	expect(tool.promptSnippet).toBeDefined();
	expect(tool.promptSnippet).not.toBe("");
	expect(tool.promptSnippet).not.toContain("\n");

	const guidelines = tool.promptGuidelines ?? [];
	// 変更 rebalance-action-surface-guidelines で 4 項目(読み書きの行き先が加わった)。内容の検査は
	// 下の「prompt guidelines are the four destinations of the action surface」。
	expect(guidelines.length).toBe(4);
	expect(guidelines.join("\n")).toContain("bash");
	expect(guidelines.join("\n")).toContain("tsrepl");
});

test("description explains the fresh re-import", () => {
	const description = createTsreplTool().description;
	expect(description).toContain('await use("./m.ts", { fresh: true })');
	expect(description).toContain("編集した後");
	expect(description).toContain("編集前");
});

// The expected numbers come from the constants, so a limit change cannot pass by editing only the test.
test("description states the new limits", () => {
	const description = createTsreplTool().description;
	for (const needle of [
		"既定なし",
		String(MAX_TIMEOUT),
		String(DEFAULT_SYNC_WATCHDOG),
		String(OUTPUT_LIMIT),
		"exit_code",
		"_",
	]) {
		expect(description).toContain(needle);
	}
});

// What the model has to know about a cell that runs beside it: where it runs, what happens to a failure that
// escapes it, what a lost child takes with it, and what a cutoff costs.
test("案内の掲載", () => {
	const description = createTsreplTool().description;
	for (const needle of [
		"別の子プロセス",
		"セルから抜け出した失敗",
		"`globalThis` と `_` は失われます",
		"自動で再実行しません",
		"子ごと終了させます",
		"作業ディレクトリと環境変数は子に留まり",
	]) {
		expect(description).toContain(needle);
	}
});

test("プロセス全体が応答しなくなる旨を含まない", () => {
	// The sentence described a cell that could take the host down with it. A cell no longer shares that
	// process, and telling the model otherwise would keep it away from the one shape that needs trying.
	const description = createTsreplTool().description;
	expect(description).not.toContain("プロセス全体");
	expect(description).not.toContain("応答しなく");
});

test("timeout parameter description matches the new limits", () => {
	const schema = createTsreplTool().parameters as unknown as {
		properties: Record<string, { description?: string }>;
	};
	const description = schema.properties.timeout?.description ?? "";
	expect(description).toContain("既定なし");
	expect(description).toContain(String(MIN_TIMEOUT));
	expect(description).toContain(String(MAX_TIMEOUT));
	expect(description).toContain(String(DEFAULT_SYNC_WATCHDOG));
	expect(description).not.toContain("120000");
});

test("child tsrepl declares no prompt guidelines", async () => {
	let childTool: SpawnParams["childTool"] | undefined;
	const pi = new FakePi();
	const rlm = createRlmHostFn({
		pi,
		depth: 0,
		maxDepth: 2,
		spawn: async (params) => {
			childTool = params.childTool;
			return { outcome: "completed", text: "ok", sessionId: "c", tokens: ZERO_TOKENS, cost: 0 };
		},
	});
	const parent = createTsreplTool({ hostFns: [rlm] });
	await parent.execute("id", { code: 'await rlm("x")' }, undefined, undefined, makeToolContext({ model: CHILD_MODEL }));

	expect(childTool).toBeDefined();
	expect(childTool?.promptGuidelines).toEqual([]);
	expect(childTool?.promptSnippet).toBe(TSREPL_PROMPT_SNIPPET);
});

test("tsrepl via extension without timeout", async () => {
	const pi = new FakePi();
	spiritsExtension(asExtensionApi(pi));
	const tool = pi.tools.find((candidate) => candidate.name === "tsrepl") as ToolDefinition;
	const result = await tool.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
	expect(result.isError).toBeFalsy();
	expect(textOf(result)).toContain("1");
	expect(textOf(result)).not.toContain("打ち切り");
});

function cellEntries(pi: FakePi): CellMetrics[] {
	return pi.entries
		.filter((entry) => entry.customType === TSREPL_CELL_ENTRY_TYPE)
		.map((entry) => entry.data as CellMetrics);
}

test("tsrepl_cell entry is appended per cell", async () => {
	const pi = new FakePi();
	const tool = createTsreplTool({ pi });
	await tool.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
	await tool.execute("id", { code: "throw new Error('x')" }, undefined, undefined, makeToolContext());

	const cells = cellEntries(pi);
	expect(cells.length).toBe(2);
	// The entry is the whole per-cell measurement, including the four fields the cell child process fills in.
	// These two cells caught nothing on the way, so the child reported nothing to report.
	expect(Object.keys(cells[0]).sort()).toEqual([
		"captures",
		"childExit",
		"codeChars",
		"durationMs",
		"outcome",
		"outputChars",
		"pendingHostFns",
		"printedChars",
		"reset",
		"spill",
		"stateLost",
		"timeoutMs",
		"toolCalls",
		"truncated",
		"underscoreSet",
		"valueChars",
	]);
	expect(cells[0].captures).toEqual([]);
	expect(cells[0].stateLost).toBe(false);
	expect(cells[0].childExit).toBeNull();
	expect(cells[0].pendingHostFns).toEqual([]);
	expect(cells[0].outcome).toBe("ok");
	expect(cells[0].timeoutMs).toBeNull();
	expect(cells[0].toolCalls).toEqual([]);
	expect(cells[0].underscoreSet).toBe(true);
	expect(cells[1].outcome).toBe("error");
});

// The four ways a cell child speaks about itself, read off the entry the tool appends rather than off the
// child's own report: a rejection nobody attributed, a failure that arrived after its cell answered, a child
// that ended itself, and a child the supervisor had to stop.
test("子実行のフィールドが載る", async () => {
	const pi = new FakePi();
	const tool = createTsreplTool({ pi });
	try {
		await tool.execute("id", { code: "Promise.reject(new Error('entry-rejection')); return 1;" }, undefined, undefined, makeToolContext());
		expect(cellEntries(pi)[0].captures).toEqual([{ kind: "rejection", phase: "assembling", attributed: false, count: 1 }]);
		expect(cellEntries(pi)[0].stateLost).toBe(false);

		await tool.execute("id", { code: "setTimeout(() => { throw new Error('entry-late'); }, 40); return 2;" }, undefined, undefined, makeToolContext());
		await new Promise((resolve) => setTimeout(resolve, 120));
		await tool.execute("id", { code: "return 3;" }, undefined, undefined, makeToolContext());
		expect(cellEntries(pi)[2].captures).toEqual([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]);
		// A (the cell that left the timer behind) keeps its success and its empty captures: the late failure is
		// recorded on B, the result that carried the notice (spec: 後着の記録先).
		expect(cellEntries(pi)[1].outcome).toBe("ok");
		expect(cellEntries(pi)[1].captures).toEqual([]);

		// A cell that ends its own process: the loss is recorded, and the cell that asked for it is the failure.
		const exited = await tool.execute(
			"id",
			{ code: 'const p = await use("node:process"); p.exit(0);' },
			undefined,
			undefined,
			makeToolContext(),
		);
		expect(exited.isError).toBeTruthy();
		const selfExit = cellEntries(pi)[3];
		expect(selfExit.childExit).toEqual({ code: 0, signal: null });
		expect(selfExit.stateLost).toBe(true);
		expect(selfExit.outcome).toBe("error");

		// A loop before the first `await` is the one the vm can stop. A loop after it runs outside the vm's
		// reach, and the cell that will not stop is stopped together with its process.
		const stuck = await tool.execute(
			"id",
			{ code: "await Promise.resolve(); while (true) {}", timeout: 600 },
			undefined,
			undefined,
			makeToolContext(),
		);
		expect(stuck.isError).toBeTruthy();
		const killed = cellEntries(pi).at(-1) as CellMetrics;
		expect(killed.outcome).toBe("timeout_cell");
		expect(killed.stateLost).toBe(true);
		expect(killed.childExit?.signal).toBe("SIGKILL");
		// A rejection the cell raised while it was still running is recorded with that cell's phase, not as a late
		// arrival: the entry says where the fact was seen, and `attributed` says whether a source was proved.
		await tool.execute(
			"id",
			{
				code: "Promise.reject(new Error('entry-during-run')); await new Promise((resolve) => setTimeout(resolve, 150)); return 8;",
			},
			undefined,
			undefined,
			makeToolContext(),
		);
		const duringRun = cellEntries(pi).at(-1) as CellMetrics;
		expect(duringRun.outcome).toBe("ok");
		expect(duringRun.captures).toEqual([{ kind: "rejection", phase: "running", attributed: false, count: 1 }]);

		// The measurement carries no exception text, code, or value from any of these.
		const recorded = JSON.stringify(cellEntries(pi));
		expect(recorded).not.toContain("entry-rejection");
		expect(recorded).not.toContain("entry-late");
		expect(recorded).not.toContain("entry-during-run");
		expect(recorded).not.toContain("while (true)");
	} finally {
		await tool.close();
	}
}, 30_000);

test("後着の注記の集約が tsrepl_cell エントリに載る", async () => {
	const pi = new FakePi();
	const tool = createTsreplTool({ pi });
	try {
		// One cell reserves three timers that throw the same way: three failures, one group.
		await tool.execute(
			"id",
			{ code: 'for (let i = 0; i < 3; i += 1) setTimeout(() => { throw new Error("entry-swarm-" + i); }, 40); return 1;' },
			undefined,
			undefined,
			makeToolContext(),
		);
		await new Promise((resolve) => setTimeout(resolve, 150));
		// The next cell carries the group: one item with the count, and the notice as one line with it.
		const carrying = await tool.execute("id", { code: "return 2;" }, undefined, undefined, makeToolContext());
		expect(textOf(carrying)).toContain("uncaughtException(発生元: 以前のセル) x3");
		expect(textOf(carrying).split("[late]").length - 1).toBe(1);
		expect(cellEntries(pi)[1].captures).toEqual([{ kind: "uncaught", phase: "late", attributed: true, count: 3 }]);
		// The notice is told once: the following cell's entry does not carry it again.
		await tool.execute("id", { code: "return 3;" }, undefined, undefined, makeToolContext());
		expect(cellEntries(pi)[2].captures).toEqual([]);
	} finally {
		await tool.close();
	}
});

test("tsrepl_cell entry has no cell contents", async () => {
	const pi = new FakePi();
	const tool = createTsreplTool({ pi });
	await tool.execute(
		"id",
		{ code: 'print("secret-token"); return "secret-value"' },
		undefined,
		undefined,
		makeToolContext(),
	);

	const recorded = JSON.stringify(pi.entries);
	expect(recorded).not.toContain("secret-token");
	expect(recorded).not.toContain("secret-value");
	expect(cellEntries(pi)[0].printedChars).toBe("secret-token".length);
});

test("tsrepl_cell append failure does not change the result", async () => {
	const tool = createTsreplTool({
		pi: {
			appendEntry(): void {
				throw new Error("append boom");
			},
		},
	});
	const result = await tool.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
	expect(result.isError).toBeFalsy();
	expect(textOf(result)).toContain("1");
});

test("tsrepl without appendEntry records nothing", async () => {
	const pi = new FakePi();
	const unrecorded = createTsreplTool();
	await unrecorded.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
	expect(pi.entries).toEqual([]);

	const recorded = createTsreplTool({ pi });
	await recorded.execute("id", { code: "return 2" }, undefined, undefined, makeToolContext());
	expect(cellEntries(pi).length).toBe(1);
});

test("child tsrepl records no tsrepl_cell", async () => {
	const pi = new FakePi();
	let childTool: SpawnParams["childTool"] | undefined;
	const rlm = createRlmHostFn({
		pi,
		depth: 0,
		maxDepth: 2,
		spawn: async (params) => {
			childTool = params.childTool;
			return { outcome: "completed", text: "ok", sessionId: "c", tokens: ZERO_TOKENS, cost: 0 };
		},
	});
	const parent = createTsreplTool({ hostFns: [rlm], pi });
	await parent.execute("id", { code: 'await rlm("x")' }, undefined, undefined, makeToolContext({ model: CHILD_MODEL }));

	const child = await childTool?.execute("cell", { code: "return 1" }, undefined, undefined, makeToolContext());
	expect(child?.isError).toBeFalsy();
	// Only the two root cells are recorded. The child's cell never reaches an `appendEntry`.
	expect(cellEntries(pi).length).toBe(1);
	expect(pi.entries.filter((entry) => entry.customType === "rlm_usage").length).toBe(1);
});

// spec "tsrepl / セル実行ログの記録": LLM コンテキストへ送らない(カスタムエントリは本文に出ない)
test("tsrepl_cell is not injected into context", () => {
	const sessionManager = SessionManager.inMemory(process.cwd());
	sessionManager.appendCustomEntry(TSREPL_CELL_ENTRY_TYPE, { outcome: "ok" });

	const custom = sessionManager.getBranch().filter((entry) => entry.type === "custom");
	expect(custom.length).toBe(1);
	expect(sessionEntryToContextMessages(custom[0])).toEqual([]);
});

test("success result", async () => {
	const tool = createTsreplTool();
	const result = await tool.execute(
		"id",
		{ code: "print(1); return 2" },
		undefined,
		undefined,
		makeToolContext(),
	);
	expect(result.isError).toBeFalsy();
	const text = textOf(result);
	expect(text).toContain("1");
	expect(text).toContain("2");
});

test("error result", async () => {
	const tool = createTsreplTool();
	const result = await tool.execute(
		"id",
		{ code: "throw new Error('boom')" },
		undefined,
		undefined,
		makeToolContext(),
	);
	expect(result.isError).toBe(true);
	expect(textOf(result)).toContain("boom");
});

test("two calls serialized", async () => {
	const tool = createTsreplTool();
	const first = tool.execute(
		"a",
		{ code: "await new Promise((r) => setTimeout(r, 100)); print('A')" },
		undefined,
		undefined,
		makeToolContext(),
	);
	const second = tool.execute("b", { code: "print('B')" }, undefined, undefined, makeToolContext());
	const [r1, r2] = await Promise.all([first, second]);
	expect(r1.details.printed).toBe("A");
	expect(r2.details.printed).toBe("B");
});

test("dev log enabled", async () => {
	const lines: string[] = [];
	const tool = createTsreplTool({ dev: { env: "1", sink: (line) => lines.push(line) } });
	await tool.execute(
		"id",
		{ code: "return 1", description: "first" },
		undefined,
		undefined,
		makeToolContext(),
	);
	const log = lines.join("\n");
	expect(log).toContain("first");
	expect(log).toContain("ok");
	expect(log).toContain("elapsed=");
});

test("dev log disabled", async () => {
	const lines: string[] = [];
	const tool = createTsreplTool({ dev: { env: "0", sink: (line) => lines.push(line) } });
	await tool.execute("id", { code: "return 1" }, undefined, undefined, makeToolContext());
	expect(lines).toEqual([]);
});

// change rebalance-action-surface-guidance: 規則は意図ごとの 4 項目。合計の目安は現行 3 項目
// (356 文字)の 1.5 倍で、システムプロンプトの規則の節が膨らむ見え方を作るための上限制限。
const GUIDELINE_CHAR_BUDGET = 534;

test("prompt guidelines are the four destinations of the action surface", () => {
	const guidelines = createTsreplTool().promptGuidelines ?? [];
	expect(guidelines).toHaveLength(4);
	// 1 項目目: ファイルの読み書きは read / edit / write へ向ける。
	expect(guidelines[0]).toContain("read");
	expect(guidelines[0]).toContain("edit / write");
	expect(guidelines[0]).toContain("sed -i");
	// 2 項目目の許可フィルタは guard が通す一覧そのもの(2 か所に書かない)。
	expect(guidelines[1]).toContain("1 回の起動");
	expect(guidelines[1]).toContain("出力を自分で読む");
	// spec 「規則のフィルタ一覧はガードと一致する」: 列挙されたフィルタの集合が許可一覧と同じこと。
	const runs = guidelines[1].match(/[a-z]+(?: \/ [a-z]+)+/g) ?? [];
	expect(runs).toEqual([BASH_PIPE_ALLOW_FILTERS.join(" / ")]);
	// 3 項目目: 出力をコードで扱う処理と使い捨てのコードは tsrepl。
	expect(guidelines[2]).toContain("出力をコードで扱う処理");
	expect(guidelines[2]).toContain("シェルの制御構文");
	expect(guidelines[2]).toContain("awk / jq / xargs");
	expect(guidelines[2]).toContain("使い捨てのコード");
	// 4 項目目: python は対象プロジェクトの実行も含めて実行しない。
	expect(guidelines[3]).toContain("python");
	expect(guidelines[3]).toContain("対象プロジェクトの実行も含めて一切実行しない");
});

test("prompt guidelines stay inside the character budget", () => {
	const total = (createTsreplTool().promptGuidelines ?? []).join("").length;
	expect(total).toBeLessThanOrEqual(GUIDELINE_CHAR_BUDGET);
});

// spec "ツール説明の use() の書き方": 指定子を言った例はすべて `await` 付き。
test("tool description awaits use() and names what a cell lacks", () => {
	const description = createTsreplTool().description;
	expect(description).toContain('await use("node:');
	expect(description).toContain('await use("bun:');
	expect(description).toContain('await use("./');
	for (const match of [...description.matchAll(/use\("/g)]) {
		const before = description.slice(Math.max(0, (match.index ?? 0) - 6), match.index);
		expect(before, description.slice(Math.max(0, (match.index ?? 0) - 30), (match.index ?? 0) + 20)).toBe("await ");
	}
	for (const name of ["process", "Bun", "require"]) {
		expect(description, name).toContain(name);
	}
});

test("sh host fn is described", () => {
	const withSh = createTsreplTool({ hostFns: [createShHostFn()] });
	expect(withSh.description).toContain("sh(command, options?)");
	expect(withSh.description).toContain('tool("bash"');
	// The `rlm` child builds its tsrepl without `sh`, so its description keeps no promise it cannot keep.
	expect(createTsreplTool().description).not.toContain("sh(command, options?)");
});
