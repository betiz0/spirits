import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CHILD_ARGS, CHILD_SHUTDOWN_GRACE_MS, CHILD_TMPDIR_PREFIX, childExecutable, type ChildHandle, type ChildStop } from "../src/repl/supervisor.ts";
import { ChildSupervisor } from "../src/repl/supervisor.ts";
import {
	CHILD_CELL_BUN_ENV,
	CHILD_PROTOCOL_VERSION,
	type CellCommand,
	type CellReport,
	type ChildCommand,
	type ChildReport,
	type SyncCallRequest,
	type SyncCallResponse,
} from "../src/repl/protocol.ts";
import { HostFnRegistry, type HostFnEntry } from "../src/repl/registry.ts";
import type { CellMetrics } from "../src/repl/metrics.ts";
import { MIN_TIMEOUT as MIN_CELL_TIMEOUT } from "../src/repl/cell.ts";
import { makeToolContext } from "./support.ts";

/** A child that does exactly what a test tells it to, and remembers what it was told. */
class FakeChild implements ChildHandle {
	readonly pid = 4242;
	readonly sent: ChildCommand[] = [];
	readonly responses: SyncCallResponse[] = [];
	kills = 0;
	disconnects = 0;
	#onReport: ((report: ChildReport) => void) | undefined;
	#onRequest: ((request: SyncCallRequest) => void) | undefined;
	#onStop: ((stop: ChildStop) => void) | undefined;
	#sequence = 0;

	send(command: ChildCommand): void {
		this.sent.push(command);
	}
	onRequest(handler: (request: SyncCallRequest) => void): void {
		this.#onRequest = handler;
	}
	writeResponse(response: SyncCallResponse): void {
		this.responses.push(response);
	}
	onReport(handler: (report: ChildReport) => void): void {
		this.#onReport = handler;
	}
	onStop(handler: (stop: ChildStop) => void): void {
		this.#onStop = handler;
	}
	disconnect(): void {
		this.disconnects += 1;
	}
	kill(): void {
		this.kills += 1;
		this.#onStop?.({ exit: { code: null, signal: "SIGKILL" }, requested: true });
	}

	// What a test drives.
	announceReady(): void {
		this.#onReport?.({ kind: "ready", protocol: CHILD_PROTOCOL_VERSION, pid: this.pid, hostFns: ["out"] });
	}
	sendCell(report: CellReport): void {
		this.#onReport?.(report);
	}
	askHostFn(name: string, args: unknown[] = []): SyncCallRequest {
		const request: SyncCallRequest = { kind: "call", id: ++this.#sequence, name, args };
		this.#onRequest?.(request);
		return request;
	}
	die(exit: { code: number | null; signal: string | null }): void {
		this.#onStop?.({ exit, requested: false });
	}
	/** The cell command the supervisor sent for the nth cell. */
	cellCommand(index = 0): CellCommand & { kind: "cell" } {
		const command = this.sent.filter((entry) => entry.kind === "cell")[index];
		if (command === undefined || command.kind !== "cell") throw new Error("no cell command was sent");
		return command;
	}
}

function cellReport(id: number, text: string, metrics: Partial<CellMetrics> = {}): CellReport {
	return {
		kind: "cell",
		id,
		result: { text, raw: text, isError: false, details: { truncated: false, truncatedChars: 0 } },
		metrics: {
			outcome: "ok",
			durationMs: 1,
			timeoutMs: null,
			reset: false,
			codeChars: 1,
			valueChars: 1,
			printedChars: 0,
			outputChars: text.length,
			truncated: false,
			spill: null,
			underscoreSet: true,
			toolCalls: [],
			captures: [],
			stateLost: false,
			childExit: null,
			pendingHostFns: [],
			...metrics,
		},
	};
}

interface Harness {
	supervisor: ChildSupervisor;
	/** The children the supervisor started, in order. */
	children: FakeChild[];
	directories: string[];
	spawnBody: () => string;
}

function createHarness(
	options: {
		entries?: HostFnEntry[];
		/** What the fake child does when the supervisor asks it to stop. */
		onDisconnect?: (child: FakeChild) => void;
	} = {},
): Harness {
	const children: FakeChild[] = [];
	const directories: string[] = [];
	let body = "";
	const supervisor = new ChildSupervisor({
		registry: new HostFnRegistry(options.entries ?? []),
		source: () => {
			body = "child body";
			return "child body";
		},
		tempRoot: () => root,
		spawn: (_body, cwd) => {
			const child = new FakeChild();
			if (options.onDisconnect !== undefined) {
				child.disconnect = () => {
					child.disconnects += 1;
					options.onDisconnect?.(child);
				};
			}
			children.push(child);
			directories.push(cwd);
			return child;
		},
	});
	return {
		supervisor,
		children,
		directories,
		spawnBody: () => body,
	};
}

/** A temporary tree that stands in for the project the session works in. */
const root = mkdtempSync(path.join(tmpdir(), "spirits-supervisor-test-"));
const sessionDir = path.join(root, "session");
mkdirSync(sessionDir, { recursive: true });
// The file a child must not read: it belongs to the session directory, and the child starts somewhere else.
writeFileSync(path.join(sessionDir, ".env"), "SPIRITS_PROBE=from-dotenv\n");

const runOptions = { cwd: sessionDir, toolContext: makeToolContext({ cwd: sessionDir }) };

describe("子の実行ファイルの選び方", () => {
	test("環境変数が設定されていれば一式の Bun を使う", () => {
		expect(childExecutable({ [CHILD_CELL_BUN_ENV]: "/set/bun" }, "/running/bun")).toBe("/set/bun");
	});

	test("未設定のときは実行中の Bun を使う", () => {
		expect(childExecutable({}, "/running/bun")).toBe("/running/bun");
	});

	test("空文字の環境変数は未設定として扱う", () => {
		expect(childExecutable({ [CHILD_CELL_BUN_ENV]: "" }, "/running/bun")).toBe("/running/bun");
	});
});

describe("tsrepl 子プロセスの監督", () => {
	test("ツール定義作成時には起動しない", () => {
		const harness = createHarness();
		expect(harness.children).toEqual([]);
	});

	test("初回セルで 1 度だけ起動する", async () => {
		const harness = createHarness();
		const first = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		harness.children[0]?.announceReady();
		const firstChild = harness.children[0];
		if (firstChild === undefined) throw new Error("no child");
		await waitForCell(firstChild);
		firstChild.sendCell(cellReport(firstChild.cellCommand().id, "value: 1"));
		expect((await first).result.text).toBe("value: 1");

		const second = harness.supervisor.run({ ...runOptions, code: "return 2" });
		await waitForCell(firstChild, 1);
		expect(harness.children.length).toBe(1);
		firstChild.sendCell(cellReport(firstChild.cellCommand(1).id, "value: 2"));
		expect((await second).result.text).toBe("value: 2");
	});

	test("子の起動には中立の作業ディレクトリと --no-env-file を使う", async () => {
		const harness = createHarness();
		void harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const directory = harness.directories[0] ?? "";
		// The directory is created for the child, under the neutral root, and is not the session directory
		// whose `.env` must not be read.
		expect(directory.startsWith(path.join(root, CHILD_TMPDIR_PREFIX))).toBe(true);
		expect(directory).not.toBe(sessionDir);
		expect(existsSync(directory)).toBe(true);
		expect(readdirSync(directory)).toEqual([]);
		expect(CHILD_ARGS).toContain("--no-env-file");
		expect(CHILD_ARGS).toContain("run");
		expect(CHILD_ARGS).toContain("-");
	});

	test("終了を 2 回呼んでも例外にならない", async () => {
		const harness = createHarness();
		await harness.supervisor.close();
		await harness.supervisor.close();
		expect(harness.children).toEqual([]);
	});

	test("起動に失敗しても要求が未解決のまま残らない", async () => {
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		harness.children[0]?.die({ code: 1, signal: null });
		const result = await running;
		expect(result.result.isError).toBe(true);
		expect(result.result.text).toContain("起動");
		expect(result.metrics.outcome).toBe("error");
		expect(result.metrics.stateLost).toBe(false);
		expect(result.metrics.childExit).toEqual({ code: 1, signal: null });
	});

	test("自発終了は childExit code 0 を観測として記録し SIGKILL しない", async () => {
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		child.die({ code: 0, signal: null });
		const result = await running;
		expect(result.result.isError).toBe(true);
		expect(result.metrics.stateLost).toBe(true);
		expect(result.metrics.childExit).toEqual({ code: 0, signal: null });
		expect(child.kills).toBe(0);
	});

	test("失われたセルの結果には実装ファイルのパスとスタックフレームが出ない", async () => {
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		child.die({ code: null, signal: "SIGSEGV" });
		const text = (await running).result.text;
		expect(text).not.toMatch(/\S+\.ts:\d+/);
		expect(text).not.toMatch(/at \S+ \(/);
		expect(text).not.toContain("node_modules");
		expect(text).toContain("reset: true");
		expect(text).toContain("Pi セッション");
	});

	test("応答しない子だけ猶予経過後に SIGKILL する", async () => {
		const harness = createHarness();
		const controller = new AbortController();
		const running = harness.supervisor.run({
			...runOptions,
			code: "await new Promise(() => {})",
			toolContext: makeToolContext({ cwd: sessionDir, signal: controller.signal }),
		});
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		await new Promise((resolve) => setTimeout(resolve, 20));
		controller.abort();
		await waitFor(() => child.kills > 0, CHILD_SHUTDOWN_GRACE_MS + 500);
		const result = await running;
		expect(child.sent.some((command) => command.kind === "interrupt")).toBe(true);
		expect(result.metrics.outcome).toBe("aborted");
		expect(result.metrics.stateLost).toBe(true);
		expect(result.metrics.childExit).toEqual({ code: null, signal: "SIGKILL" });
	});

	test("打ち切りを受理した子は猶予の後も生存し次のセルを受け付ける", async () => {
		const harness = createHarness();
		const controller = new AbortController();
		const running = harness.supervisor.run({
			...runOptions,
			code: "await new Promise(() => {})",
			toolContext: makeToolContext({ cwd: sessionDir, signal: controller.signal }),
		});
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		await waitForCell(child);
		controller.abort();
		// The child answers inside the grace, so it is not the kind of process that has to be stopped.
		child.sendCell(cellReport(child.cellCommand().id, "AbortError", { outcome: "aborted" }));
		const result = await running;
		expect(result.metrics.outcome).toBe("aborted");
		expect(result.metrics.stateLost).toBe(false);
		await new Promise((resolve) => setTimeout(resolve, CHILD_SHUTDOWN_GRACE_MS + 50));
		expect(child.kills).toBe(0);

		const next = harness.supervisor.run({ ...runOptions, code: "return 2" });
		await waitForCell(child, 1);
		child.sendCell(cellReport(child.cellCommand(1).id, "value: 2"));
		expect((await next).result.text).toBe("value: 2");
		expect(harness.children.length).toBe(1);
	});

	test("失われたセルを自動で再実行しない", async () => {
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		child.die({ code: null, signal: "SIGKILL" });
		await running;
		expect(harness.children.filter((entry) => entry === child).length).toBe(1);
		expect(child.sent.filter((command) => command.kind === "cell").length).toBe(1);
	});

	test("timeout 後の kill は outcome が timeout_cell になる", async () => {
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "await new Promise(() => {})", timeout: MIN_CELL_TIMEOUT });
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();
		await waitFor(() => child.kills > 0, CHILD_SHUTDOWN_GRACE_MS + MIN_CELL_TIMEOUT + 600);
		const result = await running;
		expect(result.metrics.outcome).toBe("timeout_cell");
		expect(result.metrics.stateLost).toBe(true);
		expect(result.metrics.timeoutMs).toBe(MIN_CELL_TIMEOUT);
	});

	test("進行中のホスト関数は呼び出しごとに全部残る", async () => {
		const pending = new Map<string, (value: unknown) => void>();
		const harness = createHarness({
			entries: [
				{ name: "goal", description: "", create: () => () => "the goal" },
				{
					name: "sh",
					description: "",
					create: (scope) => () =>
						new Promise((resolve) => {
							pending.set("sh", resolve);
							scope.recordToolCall({ name: "bash", isError: false, structured: true, exitCode: 0, threw: false });
						}),
				},
				{
					name: "rlm",
					description: "",
					create: () => () => new Promise((resolve) => pending.set("rlm", resolve)),
				},
			],
		});
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const child = requireChild(harness);
		child.announceReady();

		// A synchronous function answers the blocked read at once.
		const goal = child.askHostFn("goal");
		expect(child.responses.at(-1)).toEqual({ kind: "value", id: goal.id, value: "the goal" });

		// An asynchronous one answers with the same id and settles later.
		const sh = child.askHostFn("sh", ["ls"]);
		expect(child.responses.at(-1)).toEqual({ kind: "pending", id: sh.id });
		child.askHostFn("rlm", ["x"]);
		expect(child.responses.length).toBe(3);
		void pending;

		child.die({ code: null, signal: "SIGKILL" });
		const result = await running;
		expect(result.metrics.pendingHostFns).toEqual([
			{ name: "sh", tool: "bash" },
			{ name: "rlm", tool: null },
		]);
	});

	test("子を閉じた後のセルは新しい子で走る", async () => {
		// Closing ends the process the conversation had. The tool outlives that conversation: a session that
		// switched or forked keeps it, so the next cell has to be answerable rather than refused.
		const harness = createHarness();
		const running = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const first = requireChild(harness);
		first.announceReady();
		await waitForCell(first);
		first.sendCell(cellReport(first.cellCommand().id, "value: 1"));
		expect((await running).result.text).toBe("value: 1");

		await harness.supervisor.close();
		expect(harness.children.length).toBe(1);

		const next = harness.supervisor.run({ ...runOptions, code: "return 2" });
		await waitFor(() => harness.children.length === 2);
		const second = requireChild(harness);
		second.announceReady();
		await waitForCell(second);
		second.sendCell(cellReport(second.cellCommand().id, "value: 2"));
		expect((await next).result.text).toBe("value: 2");
	});

	test("閉じた子の終了は進行中のセルを落とさない", async () => {
		// `close()` does not wait for the process to leave: a session that switched or forked starts the next cell
		// while the old process is still on its way out. That exit says nothing about a cell running on a
		// different process (d-verify2 C-2).
		const harness = createHarness();
		const first = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const old = requireChild(harness);
		old.announceReady();
		await waitForCell(old);
		old.sendCell(cellReport(old.cellCommand().id, "value: 1"));
		expect((await first).result.text).toBe("value: 1");

		await harness.supervisor.close();

		const running = harness.supervisor.run({ ...runOptions, code: "return 2" });
		await waitFor(() => harness.children.length === 2);
		const current = requireChild(harness);
		current.announceReady();
		await waitForCell(current);

		// The old process reports here, while the new cell waits on its own child.
		old.die({ code: null, signal: "SIGKILL" });
		await new Promise((resolve) => setTimeout(resolve, 20));
		current.sendCell(cellReport(current.cellCommand().id, "value: 2"));
		const result = await running;
		expect(result.result.text).toBe("value: 2");
		expect(result.result.text).not.toContain("REPLStateLostError");
		expect(result.metrics.stateLost).toBe(false);
		expect(result.metrics.childExit).toBeNull();

		// The child that owns a cell still ends it: the guard is an identity, not a mute switch.
		const third = harness.supervisor.run({ ...runOptions, code: "return 3" });
		await waitForCell(current, 1);
		current.die({ code: null, signal: "SIGKILL" });
		const lost = await third;
		expect(lost.result.text).toContain("REPLStateLostError");
		expect(lost.metrics.stateLost).toBe(true);
	});

	test("閉じた子の終了は新しい子の起動中も進行中のセルを落とさない", async () => {
		// `close()` returns before the process is gone, and the next cell then spends the replacement's startup
		// waiting for a ready. An exit that lands inside that window names no process the cell runs on, so it ends
		// nothing: read as a loss it would answer a cell that was about to run with a state it never had, and drop
		// the result the child did produce (d-verify3 C-1).
		const harness = createHarness();
		const first = harness.supervisor.run({ ...runOptions, code: "return 1" });
		await waitFor(() => harness.children.length === 1);
		const old = requireChild(harness);
		old.announceReady();
		await waitForCell(old);
		old.sendCell(cellReport(old.cellCommand().id, "value: 1"));
		expect((await first).result.text).toBe("value: 1");

		await harness.supervisor.close();

		const running = harness.supervisor.run({ ...runOptions, code: "return 2" });
		await waitFor(() => harness.children.length === 2);
		const current = requireChild(harness);
		// The replacement has not announced itself yet: the cell has no process, which is the window the old one
		// reports inside.
		old.die({ code: null, signal: "SIGKILL" });
		await new Promise((resolve) => setTimeout(resolve, 20));
		current.announceReady();
		await waitForCell(current);
		current.sendCell(cellReport(current.cellCommand().id, "value: 2"));
		const result = await running;
		expect(result.result.text).toBe("value: 2");
		expect(result.result.text).not.toContain("REPLStateLostError");
		expect(result.metrics.stateLost).toBe(false);
		expect(result.metrics.childExit).toBeNull();
	});
});

function requireChild(harness: Harness): FakeChild {
	const child = harness.children.at(-1);
	if (child === undefined) throw new Error("no child was started");
	return child;
}

/** Wait until the supervisor has handed the nth cell to the child. */
async function waitForCell(child: FakeChild, index = 0): Promise<void> {
	await waitFor(() => child.sent.filter((command) => command.kind === "cell").length > index);
}

async function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
	const started = Date.now();
	while (!predicate()) {
		if (Date.now() - started > timeoutMs) throw new Error("condition not met in time");
		await new Promise((resolve) => setTimeout(resolve, 2));
	}
}
