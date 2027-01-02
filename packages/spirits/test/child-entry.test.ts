/**
 * The cell child process, run for real.
 *
 * The behaviours under test are the ones that only exist in a second process: which cell an escaped failure is
 * attributed to, how long a determined value waits before it is confirmed, and what a notice may say about a
 * failure that belongs to an earlier cell. An in-process harness cannot observe any of them, because the test
 * runner takes the escaped failures first. So these tests start the child through the supervisor, with the body
 * read from the source tree, and read back what the child reported.
 */

import { afterAll, describe, expect, test } from "bun:test";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ChildSupervisor } from "../src/repl/supervisor.ts";
import { CHILD_CELL_BUN_ENV } from "../src/repl/protocol.ts";
import { createBuiltinHostFns, createShHostFn } from "../src/repl/hostfns.ts";
import { HostFnRegistry, type HostFnEntry } from "../src/repl/registry.ts";
import { fakeToolCall } from "./host/fake-pi.ts";
import { makeToolContext } from "./support.ts";
import type { SupervisorCellResult } from "../src/repl/supervisor.ts";

const root = mkdtempSync(path.join(tmpdir(), "spirits-child-test-"));
/** The session directory: the child starts somewhere else and is told this path. */
const sessionDir = path.join(root, "session");
mkdirSync(sessionDir, { recursive: true });
writeFileSync(path.join(sessionDir, ".env"), "SPIRITS_PROBE=from-dotenv\n");

/** Supervisors started by the tests, closed at the end of the file whatever happened inside them. */
const started: ChildSupervisor[] = [];

interface ChildHarness {
	run(code: string, options?: { timeout?: number; reset?: boolean; signal?: AbortSignal }): Promise<SupervisorCellResult>;
	/** Run one cell as if the session were working in another directory. */
	runFrom(dir: string, code: string): Promise<SupervisorCellResult>;
	close(): Promise<void>;
}

function createHarness(
	options: {
		entries?: HostFnEntry[];
		cwd?: string;
		/** Replace the tool pipeline. A test that needs a command to really run supplies it here. */
		executeTool?: ExtensionToolContext["executeTool"];
	} = {},
): ChildHarness {
	const registry = new HostFnRegistry(createBuiltinHostFns());
	for (const entry of options.entries ?? []) registry.register(entry);
	const supervisor = new ChildSupervisor({ registry, tempRoot: () => root });
	started.push(supervisor);
	const toolContext = makeToolContext({
		cwd: options.cwd ?? sessionDir,
		// The shape the host's own tool pipeline returns: the content, the structured content the tool
		// declared, and whether the call is an error. `sh()` reads the structured part.
		executeTool:
			options.executeTool ??
			(async () => ({
				toolCall: fakeToolCall("bash"),
				result: {
					content: [{ type: "text", text: "child-output" }],
					details: undefined,
					structuredContent: { output: "child-output", exit_code: 0 },
				},
				isError: false,
			})),
	});
	const base = options.cwd ?? sessionDir;
	return {
		run: (code, runOptions = {}) =>
			supervisor.run({
				code,
				cwd: base,
				toolContext: runOptions.signal === undefined ? toolContext : makeToolContext({ cwd: base, signal: runOptions.signal }),
				...(runOptions.timeout === undefined ? {} : { timeout: runOptions.timeout }),
				...(runOptions.reset === undefined ? {} : { reset: runOptions.reset }),
			}),
		runFrom: (dir, code) => supervisor.run({ code, cwd: dir, toolContext: makeToolContext({ cwd: dir }) }),
		close: () => supervisor.close(),
	};
}

afterAll(async () => {
	for (const supervisor of started) await supervisor.close();
});

describe("tsrepl セル用子プロセスの実行", () => {
	test("セルは子の中で実行され、状態はセルをまたいで残る", async () => {
		const child = createHarness();
		const first = await child.run("globalThis.shared = 7; return 1;");
		expect(first.result.text).toContain("1");
		const second = await child.run("return shared;");
		expect(second.result.text).toContain("7");
		// The Pi process never ran cell code: a global set in a cell is not here.
		expect((globalThis as Record<string, unknown>).shared).toBeUndefined();
	});

	test("`spawn` の `ENOENT` が発生元セルの error になり待機を終らせる", async () => {
		const child = createHarness();
		const result = await child.run(
			`const cp = await use("node:child_process");
			 const proc = cp.spawn("./definitely-not-a-real-script.sh");
			 await new Promise((resolve) => proc.on("exit", resolve));
			 return "never";`,
			{ timeout: 8000 },
		);
		expect(result.result.isError).toBe(true);
		expect(result.result.text).toContain("CapturedError");
		expect(result.result.text).toContain("ENOENT");
		// The wait ended because the failure was caught, not because the cell ran out of time.
		expect(result.result.text).not.toContain("TimeoutError");
		expect(result.metrics.captures).toEqual([{ kind: "uncaught", phase: "running", attributed: true, count: 1 }]);
		expect(result.metrics.stateLost).toBe(false);

		// The child took the next cell, so the session kept its REPL.
		const next = await child.run("return 'alive';");
		expect(next.result.text).toContain("alive");
	});

	test("`setTimeout(…, 0)` の throw の直後に `return 9` するセルは error になる (value `9` は返らない)", async () => {
		const child = createHarness();
		await child.run("return 'before';");
		const result = await child.run('setTimeout(() => { throw new Error("boom-0"); }, 0); return 9;', { timeout: 5000 });
		expect(result.result.isError).toBe(true);
		expect(result.result.text).toContain("CapturedError");
		expect(result.result.text).toContain("boom-0");
		expect(result.result.text).not.toContain("9");
		expect(result.metrics.underscoreSet).toBe(false);
		expect(result.metrics.captures).toEqual([{ kind: "uncaught", phase: "assembling", attributed: true, count: 1 }]);
	});

	test("捕捉で error になったセルは `_` を変えない", async () => {
		const child = createHarness();
		await child.run("return 'kept';");
		const failed = await child.run('setTimeout(() => { throw new Error("boom-cut"); }, 0); return "lost";', { timeout: 5000 });
		expect(failed.result.isError).toBe(true);
		const after = await child.run("return _;");
		expect(after.result.text).toContain("kept");
		expect(after.result.text).not.toContain("lost");
	});

	test("`setTimeout(…, 5)` の throw は後着として次の結果に注記される", async () => {
		const child = createHarness();
		const first = await child.run('setTimeout(() => { throw new Error("boom-5"); }, 5); return "a";', { timeout: 5000 });
		expect(first.result.isError).toBe(false);
		expect(first.result.text).toContain("a");
		// Nothing of the failure reached the result of the cell that registered the timer.
		expect(first.result.text).not.toContain("boom-5");
		expect(first.metrics.captures).toEqual([]);

		await new Promise((resolve) => setTimeout(resolve, 60));
		const second = await child.run("return 'b';");
		expect(second.result.isError).toBe(false);
		expect(second.result.text).toContain("b");
		expect(second.result.text).toContain("uncaughtException");
		expect(second.result.text).not.toContain("boom-5");
		expect(second.metrics.captures).toEqual([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]);

		// The notice is told once.
		const third = await child.run("return 'c';");
		expect(third.result.text).not.toContain("uncaughtException");
		expect(third.metrics.captures).toEqual([]);
	});

	test("同じ種別の後着が複数でも 1 表記に集約される", async () => {
		// A cell that keeps throwing is one fact repeated: the group is one item with a count, not one item per
		// failure (design D1/D2, spec: 後着の注記の集約).
		const child = createHarness();
		const first = await child.run(
			`for (let i = 0; i < 3; i += 1) setTimeout(() => { throw new Error("swarm-" + i); }, 5); return "a";`,
			{ timeout: 5000 },
		);
		expect(first.result.isError).toBe(false);
		expect(first.metrics.captures).toEqual([]);

		// All three throws are observed as late arrivals before the next cell runs.
		await new Promise((resolve) => setTimeout(resolve, 80));
		const second = await child.run("return 'b';", { timeout: 5000 });
		expect(second.result.isError).toBe(false);
		// One item for the group, count 3: the item count no longer tracks the failure count.
		expect(second.metrics.captures).toEqual([{ kind: "uncaught", phase: "late", attributed: true, count: 3 }]);
		// The notice is one line carrying the count, and none of the failures' text travels into it.
		expect(second.result.text).toContain("uncaughtException(発生元: 以前のセル) x3");
		expect(second.result.text.split("[late]").length - 1).toBe(1);
		expect(second.result.text).not.toContain("swarm-");

		// The notice is told once: the next cell's entry does not carry it again.
		const third = await child.run("return 'c';", { timeout: 5000 });
		expect(third.result.text).not.toContain("[late]");
		expect(third.metrics.captures).toEqual([]);
	});

	test("種の異なる後着は混ぜて集約しない", async () => {
		// A throw and an unhandled rejection are different groups: each keeps its own item and its own notation.
		const child = createHarness();
		const first = await child.run(
			`setTimeout(() => { throw new Error("mixed-throw"); }, 5);
			 setTimeout(() => { Promise.reject(new Error("mixed-rejection")); }, 20);
			 return "a";`,
			{ timeout: 5000 },
		);
		expect(first.result.isError).toBe(false);
		expect(first.metrics.captures).toEqual([]);

		// Both are observed as late arrivals before the next cell runs.
		await new Promise((resolve) => setTimeout(resolve, 100));
		const second = await child.run("return 'b';", { timeout: 5000 });
		// Two items, one per group, in first-arrival order: the throw landed first.
		expect(second.metrics.captures).toEqual([
			{ kind: "uncaught", phase: "late", attributed: true, count: 1 },
			{ kind: "rejection", phase: "late", attributed: false, count: 1 },
		]);
		// The notice is still one line: the whole [late] line compares equal, so each group's notation appears
		// exactly once, in first-arrival order, with nothing else on the line.
		const lateLines = second.result.text.split("\n").filter((line) => line.startsWith("[late]"));
		expect(lateLines).toEqual([
			"[late] 未処理の失敗 (uncaughtException(発生元: 以前のセル), unhandledRejection(発生元不明)) を検出しました。この結果の値と出力には含みません。",
		]);
		expect(second.result.text).not.toContain("mixed-");
	});

	test("捕捉で error になった結果にも保留中の後着が 1 回だけ載る", async () => {
		// The notice the child was holding has one destination left when the next cell fails on its own capture.
		// Dropping it there would leave the earlier cell's escape with no report anywhere (d-verify3 C-2).
		const child = createHarness();
		const first = await child.run('setTimeout(() => { throw new Error("pending-left"); }, 50); return "a";', {
			timeout: 5000,
		});
		expect(first.result.isError).toBe(false);
		expect(first.metrics.captures).toEqual([]);

		await new Promise((resolve) => setTimeout(resolve, 150));
		const failed = await child.run('setTimeout(() => { throw new Error("own-failure"); }, 0); return 1;', {
			timeout: 5000,
		});
		expect(failed.result.isError).toBe(true);
		expect(failed.result.text).toContain("CapturedError");
		expect(failed.result.text).toContain("own-failure");
		// The cell's own capture text also names uncaughtException, so only the [late] line itself shows the
		// held notice reached this result (d-verify3 C-2).
		const lateLines = failed.result.text.split("\n").filter((line) => line.startsWith("[late]"));
		expect(lateLines).toEqual([
			"[late] 未処理の失敗 (uncaughtException(発生元: 以前のセル)) を検出しました。この結果の値と出力には含みません。",
		]);
		expect(failed.result.text).not.toContain("pending-left");
		// The held notice keeps the phase it was observed at, and the cell's own capture is the one that ended it.
		expect(failed.metrics.captures).toEqual([
			{ kind: "uncaught", phase: "late", attributed: true, count: 1 },
			{ kind: "uncaught", phase: "assembling", attributed: true, count: 1 },
		]);

		// The notice is told once.
		const third = await child.run("return 'c';");
		expect(third.result.text).not.toContain("uncaughtException");
		expect(third.metrics.captures).toEqual([]);
	});

	test("前のセルの残した失敗は実行中の別セルを失敗させず注記だけ付く", async () => {
		const child = createHarness();
		const first = await child.run('setTimeout(() => { throw new Error("left-behind"); }, 60); return "a";', { timeout: 5000 });
		expect(first.result.isError).toBe(false);

		// The second cell is still waiting when the first cell's timer throws. The async context names the
		// first cell, so the running cell keeps its own value and carries only the notice.
		const second = await child.run("await new Promise((resolve) => setTimeout(resolve, 250)); return 'b';", { timeout: 5000 });
		expect(second.result.isError).toBe(false);
		expect(second.result.text).toContain("b");
		expect(second.result.text).toContain("uncaughtException");
		expect(second.metrics.captures).toEqual([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]);
	});

	test("`Promise.reject` + `return 3` は value `3` と注記", async () => {
		const child = createHarness();
		const result = await child.run("Promise.reject(new Error('unhandled-1')); return 3;", { timeout: 5000 });
		expect(result.result.isError).toBe(false);
		expect(result.result.text).toContain("3");
		expect(result.result.text).toContain("unhandledRejection");
		expect(result.result.text).not.toContain("unhandled-1");
		expect(result.metrics.captures).toEqual([{ kind: "rejection", phase: "assembling", attributed: false, count: 1 }]);
	});

	test("実行中に観測した未処理の拒否は `running` で記録され `globalThis` が保たれる", async () => {
		// The rejection belongs to the cell that raised it, so it is not a late arrival even though it changes
		// nothing (d-verify3 W-2). The spec scenario 「発生元を証明できない失敗は状態を変えない」 also asks that the
		// child kept its state, which reads back as the marker the rejecting cell set.
		const child = createHarness();
		const result = await child.run(
			"globalThis.marker = 8; Promise.reject(new Error('during-run')); await new Promise((resolve) => setTimeout(resolve, 150)); return 3;",
			{ timeout: 5000 },
		);
		expect(result.result.isError).toBe(false);
		expect(result.result.text).toContain("3");
		expect(result.metrics.captures).toEqual([{ kind: "rejection", phase: "running", attributed: false, count: 1 }]);
		// The notice says the fact and no source (d-verify3 C-3), and no text of the failure with it.
		expect(result.result.text).toContain("unhandledRejection");
		expect(result.result.text).not.toContain("前のセル");
		expect(result.result.text).not.toContain("during-run");

		const kept = await child.run("return globalThis.marker;");
		expect(kept.result.text).toContain("8");
	});

	test("未処理の拒否の後に永久待機するセルは timeout まで待つ", async () => {
		const child = createHarness();
		const startedAt = Date.now();
		const result = await child.run("Promise.reject(new Error('never-settled')); await new Promise(() => {});", { timeout: 700 });
		// A rejection names no cell and ends no wait. Only the cell's own cutoff ends it, and the child lives.
		expect(result.metrics.outcome).toBe("timeout_cell");
		expect(Date.now() - startedAt).toBeGreaterThanOrEqual(600);
		expect(result.metrics.stateLost).toBe(false);
		expect(result.result.text).toContain("TimeoutError");

		const next = await child.run("return 'alive';");
		expect(next.result.text).toContain("alive");
	});

	test("ハンドラを付けた error は二重に捕捉しない", async () => {
		const child = createHarness();
		const result = await child.run(
			`const cp = await use("node:child_process");
			 const proc = cp.spawn("./definitely-not-a-real-script.sh");
			 const code = await new Promise((resolve) => {
			   proc.on("error", () => resolve("handled"));
			   proc.on("exit", () => resolve("exited"));
			 });
			 return code;`,
			{ timeout: 8000 },
		);
		expect(result.result.isError).toBe(false);
		expect(result.result.text).toContain("handled");
		expect(result.metrics.captures).toEqual([]);
	});

	test("`fs.createReadStream` の欠如は発生元セルの error になる", async () => {
		const child = createHarness();
		const result = await child.run(
			`const fs = await use("node:fs");
			 const stream = fs.createReadStream("/definitely/not/here.txt");
			 await new Promise((resolve) => stream.on("end", resolve));
			 return "never";`,
			{ timeout: 8000 },
		);
		expect(result.result.isError).toBe(true);
		expect(result.result.text).toContain("CapturedError");
		expect(result.result.text).toContain("ENOENT");
	});

	test("捕捉の記録に例外本文・コード・値が残らない", async () => {
		const child = createHarness();
		const result = await child.run('setTimeout(() => { throw new Error("secret-cell-text"); }, 0); return 1;', { timeout: 5000 });
		// The failure is the cell's own error, so the message is in what the model reads…
		expect(result.result.text).toContain("secret-cell-text");
		// …and nowhere in the measurement, which carries kind, phase, and attribution only.
		expect(JSON.stringify(result.metrics)).not.toContain("secret-cell-text");
	});

	test("子の作業ディレクトリはセッションを追い、子の `chdir` は子に留まる", async () => {
		const other = path.join(root, "elsewhere");
		mkdirSync(other, { recursive: true });
		const child = createHarness();
		const cwd = await child.run('const p = await use("node:process"); return p.cwd();');
		expect(cwd.result.text).toContain(sessionDir);

		await child.run(`const p = await use("node:process"); p.chdir(${JSON.stringify(other)}); return p.cwd();`);
		// The child stayed where the cell moved it…
		const after = await child.run('const p = await use("node:process"); return p.cwd();');
		expect(after.result.text).toContain(other);
		// …and the Pi process kept its own directory.
		expect(process.cwd()).not.toBe(other);

		// A session that moved to another directory is followed there, because the parent sends that directory
		// with the cell. A session that stayed put is not chased back, which is what keeps the cell's own
		// `chdir()` in effect.
		const elsewhere = path.join(root, "elsewhere");
		mkdirSync(elsewhere, { recursive: true });
		const followed = await child.runFrom(elsewhere, 'const p = await use("node:process"); return p.cwd();');
		expect(followed.result.text).toContain(elsewhere);
	});

	test("`.env` は子の環境に入らない", async () => {
		// The session directory holds a `.env`. The child starts in a neutral directory and is launched with
		// `--no-env-file`, so neither the file nor a preload from that directory is read.
		expect(existsSync(path.join(sessionDir, ".env"))).toBe(true);
		const child = createHarness();
		const probe = await child.run("const p = await use(\"node:process\"); return p.env.SPIRITS_PROBE ?? 'unset';");
		expect(probe.result.text).toContain("unset");
	});

	test("親が持つホスト関数は子から呼べて、同期のものは同期で返る", async () => {
		const child = createHarness({
			entries: [
				{
					name: "goal",
					description: "",
					create: () => {
						return (...args: unknown[]): string => {
							if (args.length === 0) return "the session goal";
							const text = args[0];
							if (typeof text !== "string" || text.trim() === "") {
								throw new Error("goal: text は空にできません。");
							}
							return `set:${text}`;
						};
					},
				},
				createShHostFn(),
			],
		});
		// `goal()` reads the session and answers without an await.
		const sync = await child.run("return goal();");
		expect(sync.result.text).toContain("the session goal");
		// A call with no await still runs the parent's function, which is what makes it synchronous.
		const set = await child.run("return goal('next');");
		expect(set.result.text).toContain("set:next");
		// The synchronous failure arrives as a throw the cell can catch.
		const failure = await child.run("try { goal(''); return 'no error'; } catch (error) { return `caught: ${String(error)}`; }");
		expect(failure.result.text).toContain("caught:");
		expect(failure.result.text).not.toContain("no error");

		// `sh()` reaches the bash tool through the parent and keeps the structured result.
		const structured = await child.run('const r = await sh("echo hi"); return `${r.output.trim()}/${r.exit_code}`;');
		expect(structured.result.text).toContain("child-output/0");
		// The call is measured on the parent, where the tool ran.
		expect(structured.metrics.toolCalls.map((call) => call.name)).toEqual(["bash"]);
		expect(structured.metrics.toolCalls[0]?.structured).toBe(true);
	});

	test("関数を引数に渡した呼び出しは子の中で例外になり、子は生き残る", async () => {
		const child = createHarness({ entries: [{ name: "noop", description: "", create: () => () => "ok" }] });
		const result = await child.run('try { noop(() => 1); return "no error"; } catch (error) { return `${error.name}`; }');
		expect(result.result.text).toContain("UntransferableValueError");
		const next = await child.run("return noop();");
		expect(next.result.text).toContain("ok");
	});

	test("`goal()` と `goal(undefined)` の区別は子を経ても変わらない", async () => {
		// Arity is the whole distinction, and an argument list that crossed as "one undefined" would erase it.
		const seen: string[][] = [];
		const child = createHarness({
			entries: [
				{
					name: "probe",
					description: "",
					create: () => {
						return (...args: unknown[]): string => {
							seen.push(args.map((entry) => (entry === undefined ? "undefined" : typeof entry)));
							return args.length === 0 ? "get" : `set:${String(args[0])}`;
						};
						// A call with no arguments and a call with one explicit `undefined` are different requests.
					},
				},
			],
		});
		const bare = await child.run('return probe();');
		expect(bare.result.text).toContain("get");
		const explicit = await child.run('return probe(undefined);');
		expect(explicit.result.text).toContain("set:undefined");
		expect(seen).toEqual([[], ["undefined"]]);
	});

	test("シンボルを返す関数は例外になり、子は生き残る", async () => {
		const child = createHarness({
			entries: [{ name: "symbolic", description: "", create: () => () => Symbol("no-crossing") }],
		});
		const result = await child.run('try { symbolic(); return "no error"; } catch (error) { return `${error.name}`; }');
		expect(result.result.text).toContain("UntransferableValueError");
		expect(result.result.text).not.toContain("no error");
		const next = await child.run("return 'alive';");
		expect(next.result.text).toContain("alive");
	});

	test("中断は進行中のホスト関数に伝わる", async () => {
		let observed = "running";
		let notifyListenerRegistered = () => {};
		const listenerRegistered = new Promise<void>((resolve) => {
			notifyListenerRegistered = () => resolve();
		});
		const child = createHarness({
			entries: [
				{
					name: "waiter",
					description: "",
					create: (scope) => {
						return () =>
							new Promise<string>((resolve) => {
								scope.signal.addEventListener("abort", () => {
									observed = "aborted";
									resolve("ended");
								});
								notifyListenerRegistered();
							});
					},
				},
			],
		});
		const controller = new AbortController();
		const running = child.run("return await waiter();", { signal: controller.signal });
		await listenerRegistered;
		expect(observed).toBe("running");
		controller.abort();
		const result = await running;
		// The call ends with the cell that was waiting for it, rather than running on for the session.
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(observed).toBe("aborted");
		expect(result.metrics.outcome).toBe("aborted");
	});

	test("`sh` と `tool()` の作業ディレクトリは Pi 側で、子だけが chdir しても変わらない", async () => {
		const seen: string[] = [];
		const child = createHarness({
			entries: [
				{
					name: "where",
					description: "",
					create: (scope) => {
						return () => {
							// What a tool sees is the directory of the process that runs it, which is the parent's.
							seen.push(scope.toolContext.cwd);
							return scope.toolContext.cwd;
						};
					},
				},
			],
		});
		const elsewhere = path.join(root, "child-only");
		mkdirSync(elsewhere, { recursive: true });
		const moved = await child.run(`const p = await use("node:process"); p.chdir(${JSON.stringify(elsewhere)}); return p.cwd();`);
		expect(moved.result.text).toContain(elsewhere);
		const parent = await child.run("return where();");
		expect(parent.result.text).toContain(sessionDir);
		expect(seen).toEqual([sessionDir]);
	});

	test("セッションの作業ディレクトリのモジュールを `use()` で読み、`chdir` の次は新しい先を読む", async () => {
		// The spec scenario 「相対 specifier が Pi のセッションディレクトリから解決される」 with the child running
		// the cell: `use()` resolves against the directory of the process that runs the cell.
		writeFileSync(path.join(sessionDir, "cell-utils.ts"), "export const answer = 41;\n");
		const moved = path.join(root, "moved-imports");
		mkdirSync(moved, { recursive: true });
		writeFileSync(path.join(moved, "moved-utils.ts"), "export const answer = 11;\n");
		// The same name also exists in the session directory: reading the moved value is what proves the child did
		// not fall back to the session's copy.
		writeFileSync(path.join(sessionDir, "moved-utils.ts"), "export const answer = 999;\n");

		const child = createHarness();
		const first = await child.run('const m = await use("./cell-utils.ts"); return m.answer + 1;');
		expect(first.result.isError).toBe(false);
		expect(first.result.text).toContain("42");

		await child.run(`const p = await use("node:process"); p.chdir(${JSON.stringify(moved)}); return 1;`);
		const after = await child.run('const m = await use("./moved-utils.ts"); return m.answer;');
		expect(after.result.text).toContain("11");
		expect(after.result.text).not.toContain("999");
	});

	test("`use()` は編集前のモジュールをキャッシュして返す", async () => {
		// The spec scenario 「オプションなしはキャッシュを使い回す」 with a real child: the module cache is the
		// child's, so an edit is invisible to a second `use()` of the same specifier. The fresh tests below
		// change only what `fresh: true` does.
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "cache-m.ts"), "export const v = 1;\n");
		const first = await child.run('return (await use("./cache-m.ts")).v');
		expect(first.result.isError).toBe(false);
		expect(first.result.text).toContain("1");

		writeFileSync(path.join(sessionDir, "cache-m.ts"), "export const v = 2;\n");
		const second = await child.run('return (await use("./cache-m.ts")).v');
		expect(second.result.text).toContain("1");
		expect(second.result.text).not.toContain("2");

		writeFileSync(path.join(sessionDir, "cache-dep.ts"), "export const dep = 1;\n");
		writeFileSync(
			path.join(sessionDir, "cache-main.ts"),
			'import { dep } from "./cache-dep.ts";\nexport const v = dep;\n',
		);
		const mainFirst = await child.run('return (await use("./cache-main.ts")).v');
		expect(mainFirst.result.text).toContain("1");
		writeFileSync(path.join(sessionDir, "cache-dep.ts"), "export const dep = 2;\n");
		const mainSecond = await child.run('return (await use("./cache-main.ts")).v');
		expect(mainSecond.result.text).toContain("1");
	});

	test("セルが書いた環境変数は親の `sh` に届かない", async () => {
		// The spec scenario 「子の `process.env` の変更は子に留まる」. `sh()` runs the tool in the Pi process, so a
		// write a cell made to its own environment must not reach the command that runs there.
		const child = createHarness({
			entries: [createShHostFn()],
			// The command really runs, in this process, so it inherits the environment a tool would see.
			executeTool: async (_name, args) => {
				const command = String((args as { command?: unknown } | undefined)?.command ?? "");
				const spawned = spawnSync("bash", ["-c", command], { encoding: "utf8" });
				const output = spawned.stdout;
				return {
					toolCall: fakeToolCall("bash"),
					result: {
						content: [{ type: "text", text: output }],
						details: undefined,
						structuredContent: { output, exit_code: spawned.status ?? 0 },
					},
					isError: false,
				};
			},
		});
		const wrote = await child.run(
			'const p = await use("node:process"); p.env.SPIRITS_PROBE = "in-child"; return p.env.SPIRITS_PROBE;',
		);
		expect(wrote.result.text).toContain("in-child");

		const probe = await child.run('const r = await sh("printf [] \\"$SPIRITS_PROBE\\""); return r.output;');
		expect(probe.result.isError).toBe(false);
		expect(probe.result.text).toContain('"[]"');
		// This process is the parent the cell called into, so the same fact reads directly here too.
		expect(process.env.SPIRITS_PROBE).toBeUndefined();
	});

	test("セルが見る pid は親の pid でなく、同じ tsrepl のセルでは変わらない", async () => {
		const child = createHarness();
		const first = await child.run('const p = await use("node:process"); return p.pid;');
		const second = await child.run('const p = await use("node:process"); return p.pid;');
		const firstPid = Number(first.result.details.value);
		expect(firstPid).toBeGreaterThan(0);
		// 親はテストプロセス自身なので、同じ値なら別プロセスになっていない。
		expect(firstPid).not.toBe(process.pid);
		expect(Number(second.result.details.value)).toBe(firstPid);
	});

	test("入れ子の `undefined` は親で元の形になる", async () => {
		// `assertTransferable` lets `undefined` through at any depth, so a nested one has to arrive as one: the
		// host function below is the side that reads key presence (d-verify2 C-1).
		const shapes: string[] = [];
		const child = createHarness({
			entries: [
				{
					name: "shape",
					description: "",
					create: () => {
						return (args: unknown): string => {
							const record = (args ?? {}) as Record<string, unknown>;
							const items = record.items as unknown[];
							shapes.push(
								JSON.stringify({
									hasTimeout: "timeout" in record,
									timeoutUndefined: record.timeout === undefined,
									hasSlot: "0" in items,
									slotUndefined: items[0] === undefined,
									secondValue: items[1],
								}),
							);
							return "seen";
						};
					},
				},
			],
		});
		const result = await child.run("return shape({ timeout: undefined, items: [undefined, 1] });");
		expect(result.result.text).toContain("seen");
		expect(shapes).toEqual([
			JSON.stringify({
				hasTimeout: true,
				timeoutUndefined: true,
				hasSlot: true,
				slotUndefined: true,
				secondValue: 1,
			}),
		]);
	});

	test("一式の Bun が無い実行の子は親の process.execPath で走る", async () => {
		// The spec scenario 「一式が無い実行の子」: a development `bun test` has no managed set, names no
		// cell runtime, and the child is the running Bun.
		expect(process.env[CHILD_CELL_BUN_ENV]).toBeUndefined();
		const child = createHarness();
		const result = await child.run('const p = await use("node:process"); return p.execPath;');
		expect(result.result.text).toContain(process.execPath);
	});

	test("managed 経路の子は一式の Bun で走る", async () => {
		// The spec scenario 「managed 経路の子は一式の Bun」, observed through a real cell. The fixture's
		// `<set>/bun` is a copy of the running Bun: the fact under test is that the child was spawned
		// from that file, so the reported `execPath` names the copy and not the parent's binary.
		const bundled = path.join(root, "set-bun");
		copyFileSync(process.execPath, bundled);
		chmodSync(bundled, 0o755);
		process.env[CHILD_CELL_BUN_ENV] = bundled;
		try {
			const child = createHarness();
			const result = await child.run('const p = await use("node:process"); return p.execPath;');
			expect(result.result.text).toContain(bundled);
			expect(result.result.text).not.toContain(process.execPath);
		} finally {
			delete process.env[CHILD_CELL_BUN_ENV];
		}
	});

	test("空文字の cell Bun 環境変数は未設定として親の Bun で走る", async () => {
		// A legacy set names nothing; an empty value must not fail the spawn either (design D5).
		process.env[CHILD_CELL_BUN_ENV] = "";
		try {
			const child = createHarness();
			const result = await child.run('const p = await use("node:process"); return p.execPath;');
			expect(result.result.text).toContain(process.execPath);
		} finally {
			delete process.env[CHILD_CELL_BUN_ENV];
		}
	});

	test("終了した子は消え、次のセルは新しい子で走る", async () => {
		const child = createHarness();
		const pid = await child.run('const p = await use("node:process"); return p.pid;');
		const childPid = Number(pid.result.details.value);
		expect(childPid).toBeGreaterThan(0);
		await child.close();
		await new Promise((resolve) => setTimeout(resolve, 200));
		// The process is gone: signalling it fails once it has stopped.
		expect(() => process.kill(childPid, 0)).toThrow();
	});

	test("`use(..., { fresh: true })` re-reads the body and its relative dependencies in the child", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-dep.ts"), "export const dep = 1;\n");
		writeFileSync(
			path.join(sessionDir, "fresh-indirect.ts"),
			'import { dep } from "./fresh-dep.ts";\nexport const v = dep;\n',
		);
		writeFileSync(
			path.join(sessionDir, "fresh-main.ts"),
			'import { v } from "./fresh-indirect.ts";\nexport const value = v;\n',
		);
		writeFileSync(path.join(sessionDir, "fresh-body.ts"), "export const v = 1;\n");

		// Prime the normal cache, then edit only the indirect dependency.
		expect((await child.run('return (await use("./fresh-main.ts")).value')).result.details.value).toBe("1");
		expect((await child.run('return (await use("./fresh-body.ts")).v')).result.details.value).toBe("1");
		writeFileSync(path.join(sessionDir, "fresh-dep.ts"), "export const dep = 2;\n");
		expect(
			(await child.run('return (await use("./fresh-main.ts", { fresh: true })).value')).result.details.value,
		).toBe("2");

		// The direct dependency is re-read too.
		writeFileSync(
			path.join(sessionDir, "fresh-indirect.ts"),
			'import { dep } from "./fresh-dep.ts";\nexport const v = dep + 10;\n',
		);
		expect(
			(await child.run('return (await use("./fresh-main.ts", { fresh: true })).value')).result.details.value,
		).toBe("12");

		// The body is re-read, and the normal cache is not replaced by fresh.
		writeFileSync(path.join(sessionDir, "fresh-body.ts"), "export const v = 3;\n");
		expect((await child.run('return (await use("./fresh-body.ts", { fresh: true })).v')).result.details.value).toBe(
			"3",
		);
		expect((await child.run('return (await use("./fresh-main.ts")).value')).result.details.value).toBe("1");
	});

	test("concurrent fresh and plain `use()` calls keep their own values in the child", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-a-dep.ts"), "export const dep = 1;\n");
		writeFileSync(path.join(sessionDir, "fresh-b-dep.ts"), "export const dep = 1;\n");
		writeFileSync(
			path.join(sessionDir, "fresh-a.ts"),
			'import { dep } from "./fresh-a-dep.ts";\nexport const v = dep;\n',
		);
		writeFileSync(
			path.join(sessionDir, "fresh-b.ts"),
			'import { dep } from "./fresh-b-dep.ts";\nexport const v = dep;\n',
		);
		await child.run('await use("./fresh-a.ts"); await use("./fresh-b.ts");');
		writeFileSync(path.join(sessionDir, "fresh-a-dep.ts"), "export const dep = 2;\n");
		writeFileSync(path.join(sessionDir, "fresh-b-dep.ts"), "export const dep = 2;\n");

		const result = await child.run(
			'const [a, b, plain] = await Promise.all([use("./fresh-a.ts", { fresh: true }), use("./fresh-b.ts", { fresh: true }), use("./fresh-a.ts")]); return [a.v, b.v, plain.v].join(",");',
		);
		expect(result.result.isError).toBe(false);
		expect(result.result.details.value).toBe('"2,2,1"');
	});

	test("a fresh import cut off by timeout does not block the next cell's fresh", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-hang.ts"), "await new Promise(() => {});\nexport const v = 1;\n");
		writeFileSync(path.join(sessionDir, "fresh-after-hang.ts"), "export const v = 5;\n");
		const cut = await child.run('await use("./fresh-hang.ts", { fresh: true })', { timeout: 500 });
		expect(cut.result.isError).toBe(true);
		const next = await child.run('return (await use("./fresh-after-hang.ts", { fresh: true })).v', { timeout: 5000 });
		expect(next.result.isError).toBe(false);
		expect(next.result.details.value).toBe("5");
	});

	test("a fresh import of a syntax error reports the path and a later fresh returns the fix", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-syntax.ts"), "export const v = ;\n");
		const bad = await child.run('await use("./fresh-syntax.ts", { fresh: true })');
		expect(bad.result.isError).toBe(true);
		expect(bad.result.text).toContain("./fresh-syntax.ts");
		writeFileSync(path.join(sessionDir, "fresh-syntax.ts"), "export const v = 3;\n");
		const fixed = await child.run('return (await use("./fresh-syntax.ts", { fresh: true })).v');
		expect(fixed.result.details.value).toBe("3");
	});

	test("fresh keeps `globalThis` and `_`", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-state.ts"), "export const v = 1;\n");
		await child.run("globalThis.freshKept = 7;");
		expect((await child.run("return 5;")).result.details.value).toBe("5");
		const result = await child.run(
			'await use("./fresh-state.ts", { fresh: true }); return [freshKept, _].join(",");',
		);
		expect(result.result.details.value).toBe('"7,5"');
	});

	test("a bare package inside a fresh graph is evaluated once in the child", async () => {
		const child = createHarness();
		const packageDir = path.join(sessionDir, "node_modules", "fresh-pkg");
		mkdirSync(packageDir, { recursive: true });
		writeFileSync(
			path.join(packageDir, "package.json"),
			JSON.stringify({ name: "fresh-pkg", version: "1.0.0", main: "index.js" }),
		);
		writeFileSync(
			path.join(packageDir, "state.js"),
			'import { appendFileSync } from "node:fs";\nimport path from "node:path";\nappendFileSync(path.join(import.meta.dir, "count.txt"), "x\\n");\nexport const n = 1;\n',
		);
		writeFileSync(
			path.join(packageDir, "index.js"),
			'import { n } from "./state.js";\nexport const value = n;\n',
		);
		writeFileSync(
			path.join(sessionDir, "fresh-pkg-main.ts"),
			'import { value as pkg } from "fresh-pkg";\nexport const value = pkg;\n',
		);
		expect(
			(await child.run('return (await use("./fresh-pkg-main.ts", { fresh: true })).value')).result.details.value,
		).toBe("1");
		expect(
			(await child.run('return (await use("./fresh-pkg-main.ts", { fresh: true })).value')).result.details.value,
		).toBe("1");
		// A plain read of the package's own file must not evaluate it again either.
		expect((await child.run('await use("./node_modules/fresh-pkg/state.js"); return "ok"')).result.isError).toBe(false);
		const count = readFileSync(path.join(packageDir, "count.txt"), "utf8").trim().split("\n").length;
		expect(count).toBe(1);
	});

	test("fresh on a node builtin returns the builtin", async () => {
		const child = createHarness();
		const result = await child.run(
			'const fs = await use("node:fs", { fresh: true }); return typeof fs.readFileSync',
		);
		expect(result.result.details.value).toBe('"function"');
	});

	test("fresh does not widen the import allowlist", async () => {
		const child = createHarness();
		writeFileSync(path.join(path.dirname(sessionDir), "outside.ts"), "export const v = 1;\n");
		const result = await child.run('await use("../outside.ts", { fresh: true })');
		expect(result.result.isError).toBe(true);
		expect(result.result.text).toContain("outside the session cwd");
	});

	test("a plain `use()` from a cell that returned without awaiting still completes", async () => {
		const child = createHarness();
		writeFileSync(
			path.join(sessionDir, "fresh-slow.ts"),
			'await new Promise((resolve) => setTimeout(resolve, 150));\nexport const v = 1;\n',
		);
		const started = await child.run(
			'use("./fresh-slow.ts").then((m) => { globalThis.freshBg = "loaded " + m.v }); return "started"',
		);
		expect(started.result.isError).toBe(false);
		expect(started.result.details.value).toBe('"started"');
		await new Promise((resolve) => setTimeout(resolve, 300));
		const bg = await child.run("return globalThis.freshBg");
		expect(bg.result.isError).toBe(false);
		expect(bg.result.details.value).toBe('"loaded 1"');
		// The import finished after its cell, and that is not an escaped failure.
		expect(bg.metrics.captures).toEqual([]);
		expect(bg.result.text).not.toContain("uncaughtException");
	});

	test("a plain `use()` called after the cell ended still returns the module", async () => {
		const child = createHarness();
		writeFileSync(path.join(sessionDir, "fresh-late.ts"), "export const v = 1;\n");
		// The delay must outlast the cell: a 0 ms timer fires before the cell's signal is aborted.
		const scheduled = await child.run(
			'setTimeout(async () => { globalThis.freshLate = "ok " + (await use("./fresh-late.ts")).v }, 80); return "scheduled"',
		);
		expect(scheduled.result.isError).toBe(false);
		await new Promise((resolve) => setTimeout(resolve, 400));
		const late = await child.run("return globalThis.freshLate");
		expect(late.result.isError).toBe(false);
		expect(late.result.details.value).toBe('"ok 1"');
	});
});
