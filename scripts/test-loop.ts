/**
 * Run the package tests through the two loops the project promises.
 *
 * Usage:
 *   bun scripts/test-loop.ts --fast
 *   bun scripts/test-loop.ts --all
 *
 * The fast loop leaves the managed-pi integration test out and runs the rest with `bun test
 * --parallel`. The full loop runs the same parallel process alongside the integration test in its
 * own process, then combines the two outcomes. Output is labelled so the two children can be told
 * apart while their streams are interleaved.
 */

import { dlopen, ptr } from "bun:ffi";
import { readdirSync, readFileSync } from "node:fs";
import { availableParallelism, constants as osConstants } from "node:os";
import { resolve } from "node:path";

const PARALLELISM_ENV = "TEST_PARALLEL";
const MAX_PARALLELISM = 4;
const PARALLELISM_FLAG = "--parallel";
const INTEGRATION_IGNORE = "**/managed-pi-integration.test.ts";
const INTEGRATION_FILE = "test/managed-pi-integration.test.ts";
const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const SIGNAL_EXIT_BASE = 128;
const LIBC_LIBRARY = "libc.so.6"; // Linux C library for prctl and waitpid.
const PR_SET_CHILD_SUBREAPER = 36; // Linux prctl option: adopt orphaned descendants.
const SUBREAPER_ENABLE = 1; // prctl arg2: enable the child-subreaper setting.
const WAIT_PID_WNOHANG = 1; // waitpid option: poll without blocking.
const PROC_ZOMBIE = "Z"; // /proc/<pid>/stat state: exited but not reaped.

type Mode = "fast" | "all";
type StopSignal = (typeof STOP_SIGNALS)[number];

export type ProcessOutcome = {
	exitCode: number;
	signal: string | null;
};

/** One child the entry point launches. Tests pass short-lived commands through the same shape. */
export type LaunchCommand = {
	/** Label the process's output and its report line carry, e.g. `parallel` or `integration`. */
	label: string;
	command: string;
	args: readonly string[];
	cwd?: string;
};

export type TestProcessResult = {
	label: string;
	outcome: ProcessOutcome;
	durationMs: number;
	passCount: number | undefined;
	failCount: number | undefined;
	fileCount: number | undefined;
	spawnError: string | undefined;
	/** The line the entry point writes for this process, with the label and the outcome in it. */
	reportLine: string;
};

export type ConcurrentRun = {
	results: TestProcessResult[];
	/** Set when the entry point itself was asked to stop; the code is 128 + the signal number. */
	stopped: { signal: StopSignal; code: number } | undefined;
};

/** The default is `min(nproc, 4)`; an override must be an integer in `1..cpuCount`. */
export function resolveParallelism(cpuCount: number, override: string | undefined): number {
	const defaultParallelism = Math.min(cpuCount, MAX_PARALLELISM);
	if (override === undefined) return defaultParallelism;
	if (!Number.isInteger(cpuCount) || cpuCount < 1) {
		throw new Error(`CPU count must be an integer of at least 1, received ${cpuCount}`);
	}
	const value = override.trim();
	if (!/^\d+$/u.test(value)) {
		throw new Error(`TEST_PARALLEL must be an integer from 1 to ${cpuCount}, received ${JSON.stringify(override)}`);
	}
	const parsed = Number(value);
	if (parsed < 1 || parsed > cpuCount) {
		throw new Error(`TEST_PARALLEL must be an integer from 1 to ${cpuCount}, received ${JSON.stringify(override)}`);
	}
	return parsed;
}

/** A signal is a failure even when the runtime reports a numeric exit code for it. */
export function combineTestExitCodes(outcomes: readonly ProcessOutcome[]): number {
	return outcomes.some((outcome) => outcome.signal !== null || outcome.exitCode !== 0) ? 1 : 0;
}

type ModeResult = { ok: true; mode: Mode } | { ok: false; message: string };

function parseMode(args: readonly string[]): ModeResult {
	if (args.length === 1 && args[0] === "--fast") return { ok: true, mode: "fast" };
	if (args.length === 1 && args[0] === "--all") return { ok: true, mode: "all" };
	return { ok: false, message: "Usage: bun scripts/test-loop.ts --fast | --all" };
}

/** The commands the entry point launches for a mode, with no I/O and no process state. */
export function buildLaunchCommands(mode: Mode, parallelism: number, cwd: string): LaunchCommand[] {
	const parallel: LaunchCommand = {
		label: "parallel",
		command: process.execPath,
		args: ["test", `${PARALLELISM_FLAG}=${parallelism}`, "--path-ignore-patterns", INTEGRATION_IGNORE],
		cwd,
	};
	if (mode === "all") {
		return [parallel, { ...parallel, label: "integration", args: ["test", INTEGRATION_FILE] }];
	}
	return [parallel];
}

/** The last match wins: a parallel run prints its summary once, and a child may repeat a line. */
function lastMatch(output: string, pattern: RegExp): RegExpExecArray | null {
	pattern.lastIndex = 0;
	let found: RegExpExecArray | null = null;
	let match = pattern.exec(output);
	while (match !== null) {
		found = match;
		match = pattern.exec(output);
	}
	return found;
}

function matchCount(output: string, label: "pass" | "fail" | "files"): number | undefined {
	if (label === "files") {
		const across = lastMatch(output, /across\s+(\d+)\s+files?\b/gu);
		return across?.[1] === undefined ? undefined : Number(across[1]);
	}
	const match = lastMatch(output, new RegExp(`(?:^|\\n)\\s*(\\d+)\\s+${label}\\b`, "gu"));
	return match?.[1] === undefined ? undefined : Number(match[1]);
}

function prefixLine(prefix: string, line: string): string {
	return line.length === 0 ? `${prefix} \n` : `${prefix} ${line}\n`;
}

async function pumpStream(
	stream: ReadableStream<Uint8Array>,
	prefix: string,
	write: (line: string) => void,
): Promise<string> {
	const decoder = new TextDecoder();
	const reader = stream.getReader();
	let output = "";
	let pending = "";
	let finished = false;

	while (!finished) {
		const { done, value } = await reader.read();
		if (done) {
			finished = true;
			break;
		}
		const text = decoder.decode(value, { stream: true });
		output += text;
		pending += text;
		let newline = pending.indexOf("\n");
		while (newline !== -1) {
			const line = pending.slice(0, newline).replace(/\r$/u, "");
			write(prefixLine(prefix, line));
			pending = pending.slice(newline + 1);
			newline = pending.indexOf("\n");
		}
	}
	output += decoder.decode();
	if (pending.length > 0) {
		write(prefixLine(prefix, pending));
	}
	return output;
}

function launch(command: LaunchCommand) {
	const startedAt = Date.now();
	try {
		const child = Bun.spawn([command.command, ...command.args], {
			cwd: command.cwd,
			stdout: "pipe",
			stderr: "pipe",
			env: process.env,
		});
		const stdout = pumpStream(child.stdout, `[${command.label}]`, (line) => process.stdout.write(line));
		const stderr = pumpStream(child.stderr, `[${command.label}]`, (line) => process.stderr.write(line));
		return { command, startedAt, child, stdout, stderr, spawnError: undefined };
	} catch (error) {
		return {
			command,
			startedAt,
			child: undefined,
			stdout: Promise.resolve(""),
			stderr: Promise.resolve(""),
			spawnError: error instanceof Error ? error.message : String(error),
		};
	}
}

type RunningProcess = ReturnType<typeof launch>;

async function finish(item: RunningProcess): Promise<TestProcessResult> {
	const { command, startedAt } = item;
	if (item.child === undefined) {
		const outcome = `spawn failed: ${item.spawnError}`;
		return {
			label: command.label,
			outcome: { exitCode: 1, signal: null },
			durationMs: Date.now() - startedAt,
			passCount: undefined,
			failCount: undefined,
			fileCount: undefined,
			spawnError: item.spawnError,
			reportLine: `[${command.label}] ${outcome}; files=? pass=? fail=?; duration=${((Date.now() - startedAt) / 1000).toFixed(3)}s`,
		};
	}
	const exitCode = await item.child.exited;
	const signal = item.child.signalCode;
	const output = `${await item.stdout}\n${await item.stderr}`;
	const durationMs = Date.now() - startedAt;
	const outcome = signal !== null ? `signal=${signal} exitCode=${exitCode}` : `exitCode=${exitCode}`;
	return {
		label: command.label,
		outcome: { exitCode, signal },
		durationMs,
		passCount: matchCount(output, "pass"),
		failCount: matchCount(output, "fail"),
		fileCount: matchCount(output, "files"),
		spawnError: undefined,
		reportLine: `[${command.label}] ${outcome}; files=${matchCount(output, "files") ?? "?"} pass=${matchCount(output, "pass") ?? "?"} fail=${matchCount(output, "fail") ?? "?"}; duration=${(durationMs / 1000).toFixed(3)}s`,
	};
}

type ProcInfo = { ppid: number; starttime: number; state: string };

/** The parent id and the start tick from `/proc/<pid>/stat`, or nothing when the process is gone. */
function readProcInfo(pid: number): ProcInfo | undefined {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		// `comm` is parenthesised and can contain spaces; everything after it starts at `state`.
		const close = stat.lastIndexOf(")");
		if (close === -1) return undefined;
		const fields = stat
			.slice(close + 2)
			.trim()
			.split(" ");
		const state = fields[0] ?? "";
		const ppid = Number(fields[1]);
		const starttime = Number(fields[19]);
		if (!Number.isFinite(ppid) || !Number.isFinite(starttime)) return undefined;
		return { ppid, starttime, state };
	} catch {
		return undefined;
	}
}

function snapshotProcs(): Map<number, ProcInfo> {
	const snapshot = new Map<number, ProcInfo>();
	for (const entry of readdirSync("/proc")) {
		if (!/^\d+$/u.test(entry)) continue;
		const pid = Number(entry);
		const info = readProcInfo(pid);
		if (info !== undefined) snapshot.set(pid, info);
	}
	return snapshot;
}

/** Record every process below `roots`, found through the parent links of one `/proc` snapshot. */
function recordDescendants(
	snapshot: Map<number, ProcInfo>,
	recorded: Map<number, number>,
	roots: readonly number[],
): void {
	const found = descendantsOf(snapshot, roots);
	for (const pid of found) {
		if (recorded.has(pid)) continue;
		const info = snapshot.get(pid);
		if (info !== undefined) recorded.set(pid, info.starttime);
	}
}

function descendantsOf(snapshot: Map<number, ProcInfo>, roots: readonly number[]): number[] {
	const found = new Set<number>();
	const queue = roots.slice();
	const visited = new Set<number>();
	while (queue.length > 0) {
		const parent = queue.shift() as number;
		if (visited.has(parent)) continue;
		visited.add(parent);
		for (const [pid, info] of snapshot) {
			if (info.ppid !== parent) continue;
			if (!found.has(pid)) {
				found.add(pid);
				queue.push(pid);
			}
		}
	}
	return [...found];
}

/** Signal a recorded process only when its start tick still matches, so a reused pid is left alone. */
function signalRecorded(recorded: Map<number, number>, signal: number): void {
	for (const [pid, starttime] of recorded) {
		const info = readProcInfo(pid);
		if (info === undefined || info.starttime !== starttime) continue;
		try {
			process.kill(pid, signal);
		} catch {}
	}
}

function livingRecorded(recorded: Map<number, number>, direct: ReadonlySet<number>): number[] {
	const living: number[] = [];
	for (const [pid, starttime] of recorded) {
		const info = readProcInfo(pid);
		if (info === undefined || info.starttime !== starttime) continue;
		// Bun reaps the direct children it launched. An adopted zombie still needs waitpid below.
		if (info.state === PROC_ZOMBIE && direct.has(pid)) continue;
		living.push(pid);
	}
	return living;
}

function delay(ms: number): Promise<void> {
	return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

type Libc = {
	prctl(option: number, arg2: number, arg3: number, arg4: number, arg5: number): number;
	waitpid(pid: number, status: ReturnType<typeof ptr>, options: number): number;
};

let libcCache: Libc | undefined;
let libcTried = false;

function libc(): Libc | undefined {
	if (!libcTried) {
		libcTried = true;
		try {
			libcCache = dlopen(LIBC_LIBRARY, {
				prctl: { args: ["i32", "u64", "u64", "u64", "u64"], returns: "i32" },
				waitpid: { args: ["i32", "ptr", "i32"], returns: "i32" },
			}).symbols as Libc;
		} catch {
			libcCache = undefined;
		}
	}
	return libcCache;
}

/** `PR_SET_CHILD_SUBREAPER`: orphaned descendants reparent to this process, so a scan from the entry still reaches them. */
function ensureSubreaper(): void {
	libc()?.prctl(PR_SET_CHILD_SUBREAPER, SUBREAPER_ENABLE, 0, 0, 0);
}

/** Reap adopted children so a stopped descendant's zombie cannot keep the stop procedure waiting. */
function reapAdopted(recorded: Map<number, number>, direct: ReadonlySet<number>): void {
	const symbols = libc();
	if (symbols === undefined) return;
	const status = new Int32Array(1);
	const statusPointer = ptr(status);
	for (const [pid, starttime] of recorded) {
		if (direct.has(pid)) continue;
		const info = readProcInfo(pid);
		if (info === undefined || info.starttime !== starttime) continue;
		try {
			symbols.waitpid(pid, statusPointer, WAIT_PID_WNOHANG);
		} catch {}
	}
}

/** Whether every direct child has reported an exit, including a signal exit. */
function directChildrenExited(running: readonly RunningProcess[]): boolean {
	return running.every((item) => {
		const child = item.child;
		return child === undefined || child.exitCode !== null || child.signalCode !== null;
	});
}

/**
 * Stop the direct children and their descendants, then wait until none of them is left.
 *
 * The entry is a subreaper, so an orphaned branch stays reachable from the entry even when its
 * parent exited first. After the grace period every remaining process receives SIGKILL; scans,
 * identity checks, and reaping continue afterward because a stopped branch can still gain a
 * descendant before it disappears.
 */
async function stopEverything(running: readonly RunningProcess[], signal: StopSignal): Promise<void> {
	const direct = new Set<number>();
	for (const item of running) if (item.child?.pid !== undefined) direct.add(item.child.pid);
	const recorded = new Map<number, number>();
	const signalNumber = osConstants.signals[signal] ?? 0;
	let killed = false;
	const deadline = Date.now() + 5000;

	while (true) {
		recordDescendants(snapshotProcs(), recorded, [process.pid]);
		signalRecorded(recorded, killed ? 9 : signalNumber);
		reapAdopted(recorded, direct);

		// A child can spawn its last descendant while handling the signal and then exit. Do not
		// finish on an empty recorded set alone: wait for the direct children and scan once more.
		if (livingRecorded(recorded, direct).length === 0 && directChildrenExited(running)) {
			recordDescendants(snapshotProcs(), recorded, [process.pid]);
			reapAdopted(recorded, direct);
			if (livingRecorded(recorded, direct).length === 0) break;
		}
		if (!killed && Date.now() >= deadline) killed = true;
		await delay(25);
	}
}

/**
 * Launch every command at once, wait for all of them, and forward a stop signal to each child and
 * its descendants.
 *
 * The handlers live only for the lifetime of the run: leaving them installed would keep the module
 * listening after a normal exit and would answer a second run with a stale one.
 */
export async function runConcurrently(commands: readonly LaunchCommand[]): Promise<ConcurrentRun> {
	ensureSubreaper();
	const running = commands.map((command) => launch(command));
	let stopped: ConcurrentRun["stopped"];
	let stopProcedure: Promise<void> = Promise.resolve();
	const handlers = new Map<StopSignal, () => void>();
	for (const signal of STOP_SIGNALS) {
		const handler = () => {
			const code = SIGNAL_EXIT_BASE + (osConstants.signals[signal] ?? 0);
			if (stopped === undefined) {
				stopped = { signal, code };
				stopProcedure = stopEverything(running, signal);
			}
		};
		handlers.set(signal, handler);
	}
	for (const [signal, handler] of handlers) process.on(signal, handler);

	try {
		const results = await Promise.all(running.map((item) => finish(item)));
		await stopProcedure;
		return { results, stopped };
	} finally {
		for (const [signal, handler] of handlers) process.off(signal, handler);
	}
}

function reportResult(result: TestProcessResult, parallelism: number, cpuCount: number): void {
	const failed = result.spawnError !== undefined || result.outcome.signal !== null || result.outcome.exitCode !== 0;
	(failed ? process.stderr : process.stdout).write(`${result.reportLine}\n`);
	if (result.spawnError !== undefined || result.outcome.signal !== null) {
		process.stderr.write(
			`[test-loop] ${result.label} used parallelism=${parallelism}; lower it with ${PARALLELISM_ENV}=<n> where 1 <= n <= ${cpuCount}\n`,
		);
	}
}

async function main(): Promise<number> {
	const parsed = parseMode(process.argv.slice(2));
	if (!parsed.ok) {
		process.stderr.write(`[test-loop] ${parsed.message}\n`);
		return 2;
	}

	const cpuCount = availableParallelism();
	let parallelism: number;
	try {
		parallelism = resolveParallelism(cpuCount, process.env[PARALLELISM_ENV]);
	} catch (error) {
		process.stderr.write(`[test-loop] ${error instanceof Error ? error.message : String(error)}\n`);
		return 2;
	}

	const cwd = resolve(import.meta.dir, "../packages/spirits");
	const override = process.env[PARALLELISM_ENV];
	process.stdout.write(
		`[test-loop] mode=${parsed.mode} parallelism=${parallelism} cpuCount=${cpuCount}` +
			`${override === undefined ? "" : ` ${PARALLELISM_ENV}=${override}`}\n`,
	);

	const commands = buildLaunchCommands(parsed.mode, parallelism, cwd);

	const run = await runConcurrently(commands);
	for (const result of run.results) reportResult(result, parallelism, cpuCount);
	if (run.stopped !== undefined) {
		process.stderr.write(
			`[test-loop] stopped by ${run.stopped.signal}; parallelism=${parallelism}; ` +
				`lower it with ${PARALLELISM_ENV}=<n> where 1 <= n <= ${cpuCount}\n`,
		);
		return run.stopped.code;
	}
	return combineTestExitCodes(run.results.map((result) => result.outcome));
}

if (import.meta.main) {
	process.exitCode = await main();
}
