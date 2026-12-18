/**
 * The cell child process: the entry the supervisor spawns, and the only file in `src/repl/` that reads a
 * channel, an environment variable, or a file descriptor.
 *
 * Running a cell is the same `Repl` the in-process design used. The child builds a host function registry out
 * of the built-ins it answers itself (`print`, `out`, `use`) plus one proxy per host function the parent
 * reported, and hands cells to it. What is new here is the outer loop: a cell is started, its escaped failures
 * are caught by name, and its result is sent when it is decided.
 *
 * This module imports nothing outside `src/repl/` (design D2). It is bundled on its own and embedded in the
 * extension bundle, so a child never reads a file from disk, and it never reaches `rlm`, the memory, the
 * skills, or the goal: those live in layers `src/repl/` may not import.
 *
 * Startup is `bun run -` with this bundle on standard input. A process started that way reports
 * `import.meta.main === false` and leaves standard input to the cell, so the entry point is announced through
 * `SPIRITS_TSREPL_CHILD_ENTRY=1` in the spawn environment instead (design D1).
 */

import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import process from "node:process";
import { Worker } from "node:worker_threads";
import { Repl, type CellRunResult } from "./cell.ts";
import { appendNotice, formatCapturedFailure, formatFailure, formatLateNotice, type FormattedResult } from "./format.ts";
import { createBuiltinHostFns } from "./hostfns.ts";
import {
	emptyCellMetrics,
	type CaptureKind,
	type CapturePhase,
	type CaptureRecord,
	type CellMetrics,
} from "./metrics.ts";
import {
	BYTES_PER_KIBI,
	CHILD_ENTRY_ENV,
	CHILD_PROTOCOL_ENV,
	encodeArgs,
	CHILD_PROTOCOL_VERSION,
	CHILD_SYNC_REQUEST_FD_ENV,
	CHILD_SYNC_RESPONSE_FD_ENV,
	CHILD_WATCHDOG_FD_ENV,
	FrameDecoder,
	UntransferableValueError,
	assertTransferable,
	encodeFrame,
	readCarriedValue,
	type CellCommand,
	type CellReport,
	type ChildCommand,
	type ChildReport,
	type HelloCommand,
	type HostFnError,
	type ReadyReport,
	type SyncCallRequest,
	type SyncCallResponse,
} from "./protocol.ts";
import { HostFnRegistry, type CellToolContext, type HostFnCallable, type HostFnEntry } from "./registry.ts";

/**
 * Host functions a cell answers inside the child.
 *
 * `out` and `print` write to the running cell and `use` imports a module into it, so both belong where the
 * cell runs. Everything else belongs where the thing it acts on lives, which is the parent, and is reached
 * through a proxy. The names are matched against what the parent reported, so a later phase that adds or
 * renames a host function needs no change here.
 */
export const LOCAL_HOST_FN_NAMES: readonly string[] = ["out", "print", "use"];

/** A failure that left the cell that started it, as the child's guards saw it. */
export interface EscapedFailure {
	kind: CaptureKind;
	error: unknown;
}

/**
 * The phases of a cell in the child: the three a capture record names, plus `done`, which is when a failure can
 * only ever be a note.
 */
type CellPhase = CapturePhase | "done";

/** A cell as its own escapes see it. */
interface CellRecord {
	readonly id: number;
	phase: CellPhase;
	/** The failure that took this cell, with the phase it was still in when it landed. */
	captured?: { kind: CaptureKind; error: unknown; phase: CapturePhase };
	/** Cut the cell's own wait short, while it is running. */
	abort(): void;
	/**
	 * End the wait between the cell's value and its result.
	 *
	 * Set while that wait is open, so a capture that lands during it does not have to wait for the check.
	 */
	settleResolve?: () => void;
}

/** What the child needs from outside the REPL: a report channel, a host call channel, and a process. */
export interface ChildDeps {
	/** Send one report to the parent. */
	post(report: ChildReport): void;
	/**
	 * Write one host call request and block until its reply has been read.
	 *
	 * Synchronous by contract: a host function that returns a value has to keep returning a value to the cell.
	 */
	exchange(request: SyncCallRequest): SyncCallResponse;
	/**
	 * Report every failure that escapes, and return the function that stops reporting.
	 *
	 * The real implementation registers the process handlers. It is a seam because a unit test that runs the
	 * child inside its own process must not take over that process's failure handling.
	 */
	onEscaped(failure: (escaped: EscapedFailure) => void): () => void;
	readonly pid: number;
	chdir(dir: string): void;
	/** Stop this process when the parent's end of the watchdog pipe closes. */
	watchParent(fd: number): void;
	/** Stop this process now. */
	exit(code: number): void;
}

/**
 * The child's cell loop.
 *
 * Everything reaching outside the REPL goes through `deps`, so a unit test drives this with an in-process
 * channel and a surface that does not touch the test process, while the real entry point uses pipes.
 */
export class ChildRuntime {
	readonly #deps: ChildDeps;
	readonly #localEntries: readonly HostFnEntry[];
	readonly #storage = new AsyncLocalStorage<CellRecord>();
	/** Host calls the parent is still running, keyed so a settle message can find its promise. */
	readonly #waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
	/** Capture items that changed no cell's outcome, in first-arrival order, waiting for the next result. */
	readonly #notices: CaptureRecord[] = [];
	#repl: Repl | undefined;
	/** The session directory the parent last told this child about. */
	#sessionCwd: string | undefined;
	#sequence = 0;
	#current: CellRecord | undefined;
	#detachGuards: (() => void) | undefined;

	constructor(deps: ChildDeps, entries: readonly HostFnEntry[] = createBuiltinHostFns()) {
		this.#deps = deps;
		this.#localEntries = entries.filter((entry) => LOCAL_HOST_FN_NAMES.includes(entry.name));
	}

	/**
	 * Start catching the failures that escape a cell.
	 *
	 * Registering a handler for both events is what keeps the child alive: with none, Bun prints the failure and
	 * exits, so the loss of one cell would take the REPL with it. The handler records two facts and never
	 * inspects the failure further (design D5).
	 */
	installGuards(): void {
		this.#detachGuards ??= this.#deps.onEscaped((escaped) => this.#observe(escaped.kind, escaped.error));
	}

	/** Stop catching failures, for a caller that shares its process with the child. */
	dispose(): void {
		this.#detachGuards?.();
		this.#detachGuards = undefined;
	}

	/** Handle one command from the parent. */
	async handle(command: ChildCommand): Promise<void> {
		switch (command.kind) {
			case "hello": {
				try {
					this.#onHello(command);
				} catch (error: unknown) {
					// Nothing can be reported in a form the parent reads before the handshake exists, and a child
					// that cannot open its world has no way to run a cell either. Stopping is the answer the parent
					// can act on: it reports a startup failure rather than waiting for a ready that will not come.
					process.stderr.write(`child handshake failed: ${String(error)}\n`);
					this.#deps.exit(1);
				}
				return;
			}
			case "cell":
				await this.#runCell(command);
				return;
			case "interrupt":
				// The parent stopped waiting for the cell that is running. Cut its wait so a cell the caller
				// abandoned does not keep the REPL busy. A cell that already answered has nothing to interrupt,
				// and an interruption never ends the process.
				this.#current?.abort();
				return;
			case "settle": {
				const waiting = this.#waiting.get(command.id);
				if (waiting === undefined) return;
				this.#waiting.delete(command.id);
				if (command.ok) waiting.resolve(readCarriedValue(command));
				else waiting.reject(reconstructHostFnError(command.error ?? unknownHostFnError()));
				return;
			}
		}
	}

	#onHello(command: HelloCommand): void {
		if (command.protocol !== CHILD_PROTOCOL_VERSION) {
			// The two sides disagree about every message that would follow, so there is nothing this child could
			// report in a form the parent reads. Stop, and let the parent report a startup failure.
			this.#deps.exit(1);
			return;
		}
		this.#follow(command.cwd);
		this.#deps.watchParent(command.watchdogFd);
		const entries: HostFnEntry[] = [...this.#localEntries];
		for (const name of command.hostFns) {
			if (!LOCAL_HOST_FN_NAMES.includes(name)) entries.push(this.#proxyEntry(name));
		}
		this.#repl = new Repl(new HostFnRegistry(entries), {
			settle: () => (this.#current === undefined ? Promise.resolve(undefined) : this.#settle(this.#current)),
		});
		const report: ReadyReport = {
			kind: "ready",
			protocol: CHILD_PROTOCOL_VERSION,
			pid: this.#deps.pid,
			hostFns: entries.map((entry) => entry.name),
		};
		this.#deps.post(report);
	}

/**
	 * Move to the directory the parent says the session is working in.
	 *
	 * Two things keep this from being a plain `chdir`. Chasing the directory on every cell would undo a directory
	 * the previous cell changed with `chdir()`, and a relative import that cell left behind would stop resolving,
	 * so a session that stayed put is not followed. And a directory that cannot be entered — one the session was
	 * started in and someone deleted — is not the cell's mistake: the cell runs where the child already was, and
	 * only a cell that actually needs that directory notices. Before the first successful move the target stays
	 * remembered, so a directory that appears later is picked up.
	 */
	#follow(directory: string): void {
		if (directory === this.#sessionCwd) return;
		try {
			this.#deps.chdir(directory);
			this.#sessionCwd = directory;
		} catch {
			// Left where the child was. The next cell asks again.
			this.#sessionCwd = undefined;
		}
	}

	/**
	 * One observed failure: either the running cell's own, or a note for the next result.
	 *
	 * An async context belongs to the cell that created the emitter, not to whichever cell is running: a timer a
	 * cell registered keeps that cell's context even when it fires during a later cell. So a context naming a
	 * cell that is still running is a failure of that cell, and a context naming a finished cell is proof the
	 * failure belongs to that earlier one. No context proves nothing, which is the case for an unhandled
	 * rejection (design D5).
	 */
	#observe(kind: CaptureKind, error: unknown): void {
		const cell = this.#storage.getStore();
		if (kind === "uncaught" && cell !== undefined && cell.phase !== "done") {
			cell.captured ??= { kind, error, phase: cell.phase };
			if (cell.phase === "running") cell.abort();
			else cell.settleResolve?.();
			return;
		}
		// Attribution needs a context that names a cell, and that cell has to be one that already finished. A
		// rejection has no context to name anything.
		const attributed = kind === "uncaught" && cell !== undefined && cell.phase === "done";
		// The phase reads the cell whose result will carry the notice, which is not the cell the failure's own
		// context names: a rejection names none, and a timer left behind by an earlier cell carries that earlier
		// cell. A failure proved to come from a finished cell, and one observed with no cell running, are late
		// arrivals. Anything else takes the phase of the cell being decided, so a rejection a running cell raised
		// itself is not recorded as an escape (d-verify3 W-2).
		const host = this.#current;
		const phase = attributed || host === undefined || host.phase === "done" ? "late" : host.phase;
		// Aggregation happens where the failure is observed (design D1): a cell that keeps throwing adds to the
		// count of the group it falls in, so the number of items stays at the number of distinct groups no matter
		// how long the failures keep coming. Order is the first real arrival of each group (design D2).
		const group = this.#notices.find(
			(notice) => notice.kind === kind && notice.phase === phase && notice.attributed === attributed,
		);
		if (group === undefined) this.#notices.push({ kind, phase, attributed, count: 1 });
		else group.count += 1;
	}

	async #runCell(command: CellCommand): Promise<void> {
		this.#follow(command.cwd);
		const controller = new AbortController();
		const cell: CellRecord = {
			id: command.id,
			phase: "running",
			abort: () => controller.abort(),
		};
		this.#current = cell;
		const started = Date.now();
		let run: CellRunResult | undefined;
		let startupError: unknown;
		try {
			const repl = this.#repl;
			if (repl === undefined) throw new Error("the cell process has not been initialised");
			run = await this.#storage.run(cell, () =>
				repl.run({ code: command.code, timeout: command.timeout, reset: command.reset }, cellToolContext(controller.signal)),
			);
		} catch (error: unknown) {
			startupError = error;
		}
		const captured = cell.captured;
		cell.phase = "done";
		this.#current = undefined;

		if (captured !== undefined) {
			// A failure named this cell. Whatever its own wait produced is not this cell's result, and `_` stays
			// where it was. A notice the child was holding still belongs to this result: the failures it describes are
			// other cells', so carrying them here repeats nothing, and dropping them would lose the only report a
			// cell's escape ever gets (d-verify3 C-2).
			const notices = this.#notices.splice(0, this.#notices.length);
			let result = formatFailure(formatCapturedFailure(captured.kind, captured.error));
			if (notices.length > 0) result = appendNotice(result, formatLateNotice(notices));
			this.#deps.post(
				cellReport(command.id, started, run, command.code, result, {
					outcome: "error",
					underscoreSet: false,
					captures: [...notices, { kind: captured.kind, phase: captured.phase, attributed: true, count: 1 }],
				}),
			);
			return;
		}
		if (startupError !== undefined) {
			// The REPL reports a cell's own failures as results, so reaching here means the cell could not be
			// started at all. The child stays alive: the parent has a failed cell, not a dead REPL.
			const message = startupError instanceof UntransferableValueError ? startupError.message : `Error: ${String(startupError)}`;
			this.#deps.post(cellReport(command.id, started, undefined, command.code, formatFailure(message), { outcome: "error" }));
			return;
		}
		const notices = this.#notices.splice(0, this.#notices.length);
		this.#deps.post(successReport(command.id, started, run!, command.code, notices));
	}

	/**
	 * Wait between the cell's value and its result, for the failures that reveal themselves only here.
	 *
	 * The wait is one timer at the smallest delay followed by one check right after the microtask queue has
	 * emptied. The timer comes first because a cell's own smallest-delay timer was registered before this one and
	 * fires before it; a check without a timer would confirm the value and move `_` before that timer ever threw.
	 * A longer timer is a late arrival by design, like a pending timer in a cell that is not running.
	 */
	async #settle(cell: CellRecord): Promise<string | undefined> {
		cell.phase = "assembling";
		await new Promise<void>((resolve) => {
			const finish = (): void => {
				if (cell.settleResolve === undefined) {
					return;
				}
				cell.settleResolve = undefined;
				resolve();
			};
			// A capture during the wait ends it at once: the failure that lands here is already the answer.
			cell.settleResolve = finish;
			setTimeout(() => setImmediate(finish), 0);
		});
		const captured = cell.captured;
		return captured === undefined ? undefined : formatCapturedFailure(captured.kind, captured.error);
	}

	/**
	 * A host function the parent owns, callable from a cell.
	 *
	 * Arguments are checked before anything is written, so a cell that passes a function gets a synchronous
	 * exception at the call, exactly like an untransferable return value. The reply either carries the value,
	 * carries an error to throw, or says the call is still running, in which case the proxy returns a promise and
	 * the settle message decides it later.
	 */
	#proxyEntry(name: string): HostFnEntry {
		return {
			name,
			description: "",
			create: (): HostFnCallable => {
				return (...args: unknown[]): unknown => {
					const id = ++this.#sequence;
					assertTransferable(args, `${name}() の引数`);
					const reply = this.#deps.exchange({ kind: "call", id, name, ...encodeArgs(args) });
					if (reply.kind === "value") return readCarriedValue(reply);
					if (reply.kind === "throw") throw reconstructHostFnError(reply.error);
					const waiting = new Promise<unknown>((resolve, reject) => {
						this.#waiting.set(id, { resolve, reject });
					});
					// A cell that was cut off will never read this answer back. Without the handler the parent's
					// late failure would look like an unhandled rejection from a cell that is already gone.
					waiting.catch(() => {});
					return waiting;
				};
			},
		};
	}
}

/**
 * The tool context of one cell, built from the command rather than from a host tool call.
 *
 * `cwd` is read from the child's own process rather than taken from the value the parent sent, because `use()`
 * resolves a relative import against the caller's directory and a cell may change it with `chdir()`.
 */
function cellToolContext(signal: AbortSignal): CellToolContext {
	return {
		get cwd() {
			return process.cwd();
		},
		signal,
		tools: [],
		// A child never executes a tool through a host context. `tool()` is a proxy to the parent, which runs it
		// in the parent's context with the parent's permission checks.
		executeTool: async () => {
			throw new Error("the cell process does not execute tools");
		},
	};
}

function reconstructHostFnError(error: HostFnError): Error {
	const reconstructed = new Error(error.message);
	reconstructed.name = error.name;
	return reconstructed;
}

function unknownHostFnError(): HostFnError {
	return { name: "Error", message: "親プロセスからの失敗の報告に詳細がありませんでした。" };
}

/** One cell's report: the REPL's measurement, plus what only the child knows. */
function cellReport(
	id: number,
	started: number,
	run: CellRunResult | undefined,
	code: string,
	result: FormattedResult,
	overrides: Partial<CellMetrics>,
): CellReport {
	// A cell that never reached the REPL's own measurement still gets the shape one has.
	const base = run?.metrics ?? emptyCellMetrics(code, Date.now() - started);
	return {
		kind: "cell",
		id,
		result,
		metrics: {
			...base,
			...overrides,
			outputChars: result.raw.length,
			truncated: result.details.truncated === true,
		},
	};
}

function successReport(id: number, started: number, run: CellRunResult, code: string, notices: CaptureRecord[]): CellReport {
	const formatted: FormattedResult = { text: run.text, raw: run.raw, isError: run.isError, details: run.details };
	const result = notices.length > 0 ? appendNotice(formatted, formatLateNotice(notices)) : formatted;
	return cellReport(id, started, run, code, result, { captures: notices });
}

// ---------------------------------------------------------------------------
// The process surface: pipes, the watchdog worker, and the entry point.
// ---------------------------------------------------------------------------

/** Read framed messages from a descriptor, blocking until one is complete. */
class FramedPipeReader {
	readonly #fd: number;
	readonly #decoder = new FrameDecoder();
	readonly #buffer = Buffer.allocUnsafe(64 * BYTES_PER_KIBI);
	#queued: unknown[] = [];

	constructor(fd: number) {
		this.#fd = fd;
	}

	/**
	 * The next complete message, or `undefined` once the writer has closed its end.
	 *
	 * A short read keeps looping: a pipe delivers bytes in arbitrary chunks, and a framed message that arrived in
	 * three pieces is one message, not three.
	 */
	read(): unknown | undefined {
		for (;;) {
			if (this.#queued.length > 0) return this.#queued.shift();
			let count = 0;
			try {
				count = fs.readSync(this.#fd, this.#buffer, 0, this.#buffer.length, null);
			} catch {
				return undefined;
			}
			if (count === 0) return undefined;
			this.#queued.push(...this.#decoder.push(this.#buffer.subarray(0, count)));
		}
	}
}

/**
 * The watchdog worker's source: block on the parent's pipe, then stop this process.
 *
 * There is no polling, no timestamp, and no exit event to miss: when the parent dies by any means, including a
 * signal that skips its own cleanup, its last write end closes and the blocked read returns end-of-file. The
 * worker runs outside the main thread because the main thread is what a cell can occupy forever, and a worker is
 * stopped by the thread manager rather than by that loop (design D4).
 */
const WATCHDOG_WORKER_SOURCE = `
import fs from "node:fs";
import process from "node:process";
const fd = Number(process.env.${CHILD_WATCHDOG_FD_ENV});
const buffer = Buffer.allocUnsafe(1);
for (;;) {
  let count = 0;
  try {
    count = fs.readSync(fd, buffer, 0, 1, null);
  } catch {
    break;
  }
  if (count === 0) break;
}
process.kill(process.pid, "SIGKILL");
`;

function watchParentWithWorker(fd: number): void {
	// The source is a `file:`-free URL object rather than a string: a worker path has to be a path, and Bun
	// rejects a data URL that is not wrapped as a URL.
	const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(WATCHDOG_WORKER_SOURCE)}`), {
		env: { ...process.env, [CHILD_WATCHDOG_FD_ENV]: String(fd) } as NodeJS.ProcessEnv,
	});
	// The worker's only job is to outlive the main thread. If it cannot start, the parent's own deadline still
	// bounds the cell, so the child keeps running without the watchdog rather than failing a cell the user did
	// not ask about.
	worker.on("error", () => worker.unref());
	worker.unref();
}

/**
 * Start the child loop on the process this file was launched as.
 *
 * Standard input is not a message channel: the child's body came from it, and a cell may use it as data.
 * Commands and reports use the Bun parent-child IPC channel, synchronous host calls use the two pipe descriptors
 * the parent created, and the watchdog blocks on a third (design D4).
 */
export function startChildFromProcess(): ChildRuntime {
	const watchdogFd = Number(process.env[CHILD_WATCHDOG_FD_ENV] ?? "5");
	const syncRequestFd = Number(process.env[CHILD_SYNC_REQUEST_FD_ENV] ?? "3");
	const syncResponseFd = Number(process.env[CHILD_SYNC_RESPONSE_FD_ENV] ?? "4");
	// The mode this process was started in belongs to the supervisor, not to a cell that spawns a process.
	delete process.env.BUN_BE_BUN;

	const reader = new FramedPipeReader(syncResponseFd);
	const runtime = new ChildRuntime({
		pid: process.pid,
		chdir: (dir: string) => process.chdir(dir),
		watchParent: watchParentWithWorker,
		exit: (code: number) => process.exit(code),
		post: (report: ChildReport) => {
			process.send?.(report);
		},
		exchange: (request: SyncCallRequest): SyncCallResponse => {
			fs.writeSync(syncRequestFd, encodeFrame(request));
			const reply = reader.read();
			return reply === undefined ? hostFnUnavailable(request) : (reply as SyncCallResponse);
		},
		onEscaped: processEscapedReporter,
	});
	runtime.installGuards();

	process.on("message", (message: unknown) => {
		if (message !== null && typeof message === "object" && "kind" in (message as Record<string, unknown>)) {
			void runtime.handle(message as ChildCommand);
		}
	});
	// The parent closed the IPC channel, which happens when it exits cleanly. A cell whose caller is gone has
	// nowhere to report to.
	process.on("disconnect", () => process.exit(0));
	return runtime;
}

/**
 * Report the failures that escape the running code, through the process handlers.
 *
 * Exported because a unit test runs the child inside its own process and must register the same two events in
 * the same way. Registering them is what keeps a process alive past an escaped failure: with no handler, Bun
 * prints the failure and exits.
 */
export function processEscapedReporter(failure: (escaped: EscapedFailure) => void): () => void {
	const uncaught = (error: unknown): void => failure({ kind: "uncaught", error });
	const rejection = (reason: unknown): void => failure({ kind: "rejection", error: reason });
	process.on("uncaughtException", uncaught);
	process.on("unhandledRejection", rejection);
	return () => {
		process.off("uncaughtException", uncaught);
		process.off("unhandledRejection", rejection);
	};
}

function hostFnUnavailable(request: SyncCallRequest): SyncCallResponse {
	return {
		kind: "throw",
		id: request.id,
		error: { name: "HostFnUnavailableError", message: "同期呼び出しの応答パイプが閉じられました。" },
	};
}

/** True when this file was launched as the child's entry point. */
export function isChildEntryPoint(env: Record<string, string | undefined> = process.env): boolean {
	return env[CHILD_ENTRY_ENV] === "1";
}

if (isChildEntryPoint()) {
	startChildFromProcess();
}
