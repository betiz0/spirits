/**
 * The Pi-side supervisor of the cell child process.
 *
 * One supervisor belongs to one tsrepl tool, so one child holds one session's REPL state. The child starts on
 * the first cell rather than when the tool is built: registering a tool must not start a process, and a session
 * that never runs a cell never pays for one.
 *
 * The supervisor owns three things the child cannot see:
 *
 * - the process itself: how it starts, how it is asked to stop, and what losing it means,
 * - the host functions a cell calls, which run here because the session, the tools, and the model are here,
 * - the account of a cell that outlived its process, which is the only record left once the child is gone.
 *
 * Design references are D1 (startup), D3 (loss), D4 (the watchdog pipe), D6 (host calls), D8 (the grace after a
 * cutoff).
 */

import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clampCellTimeout } from "./cell.ts";
import { childSource } from "./child-source.ts";
import { formatFailure } from "./format.ts";
import type { FormattedResult } from "./format.ts";
import { isPromiseLike } from "./guards.ts";
import {
	CELL_OUTCOME_ABORTED,
	CELL_OUTCOME_OK,
	CELL_OUTCOME_TIMEOUT_CELL,
	emptyCellMetrics,
	type CellMetrics,
	type ChildExitRecord,
	type PendingHostFnRecord,
	type ToolCallRecord,
} from "./metrics.ts";
import {
	CHILD_CELL_BUN_ENV,
	CHILD_ENTRY_ENV,
	CHILD_PROTOCOL_ENV,
	CHILD_PROTOCOL_VERSION,
	CHILD_SYNC_REQUEST_FD_ENV,
	CHILD_SYNC_RESPONSE_FD_ENV,
	CHILD_WATCHDOG_FD_ENV,
	FrameDecoder,
	assertTransferable,
	carryValue,
	decodeArgs,
	encodeFrame,
	type CellReport,
	type ChildCommand,
	type ChildReport,
	type HostFnError,
	type SettleCommand,
	type SyncCallRequest,
	type SyncCallResponse,
} from "./protocol.ts";
import type { CellToolContext, HostFnCallable, HostFnRegistry, HostFnScope } from "./registry.ts";

/**
 * How long the supervisor waits after asking a child to stop before it stops the process itself.
 *
 * Local to this file because nothing outside the supervisor decides it: the child has been asked, and the only
 * question left is how long a process that has stopped answering is given (design D8). The same value bounds
 * the shutdown of a healthy child, which answers by exiting.
 */
export const CHILD_SHUTDOWN_GRACE_MS = 1000;

/**
 * How much later the parent's cutoff falls than the cell's own.
 *
 * Both are armed with the same `timeout`, and the child decides first when it can: it is the one that knows what
 * it was waiting for, and a cell that stops on its own keeps its state and leaves the child reusable. The
 * parent's cutoff is the backstop for the cell that cannot stop, so it has to fall after the child's, not at the
 * same instant. Arming both at the same value makes the same cell report `timeout_cell` or `aborted` depending
 * on which timer happens to fire first.
 */
export const PARENT_CUTOFF_MARGIN_MS = 250;

/** Prefix of the neutral directory the child starts in. */
export const CHILD_TMPDIR_PREFIX = "spirits-repl-child-";

/** Descriptors the child reads and writes by number, in the order `stdio` lays them out. */
const CHILD_SYNC_REQUEST_FD = 3;
const CHILD_SYNC_RESPONSE_FD = 4;
const CHILD_WATCHDOG_FD = 5;

/**
 * The child's command line.
 *
 * The executable is the running Bun, or the managed set's bundled Bun when the route names one
 * (`childExecutable`). `BUN_BE_BUN=1` makes a process
 * started from inside a compiled single-file binary behave as the runtime rather than as that binary.
 * `--no-env-file` keeps a `.env` from being read, and `run -` takes the body from standard input, so the child
 * needs no file on disk (design D1).
 */
export const CHILD_ARGS: readonly string[] = ["--no-env-file", "run", "-"];

/** How the child ended, as the parent observed it, plus whether the parent asked for it. */
export interface ChildStop {
	exit: ChildExitRecord;
	/** Whether the supervisor itself asked for the process to stop. */
	requested: boolean;
}

/** The supervisor's view of the child process, so a test can supply one that is not a process. */
export interface ChildHandle {
	readonly pid: number;
	/** Send one command over the message channel. */
	send(command: ChildCommand): void;
	/** Answer every framed request the child writes, in arrival order. Set once, before the first command. */
	onRequest(handler: (request: SyncCallRequest) => void): void;
	/** Write one framed response back to the child. */
	writeResponse(response: SyncCallResponse): void;
	/** Receive every report the child sends, in arrival order. Set once, before the first command. */
	onReport(handler: (report: ChildReport) => void): void;
	/** Observe the process ending, once. A process that is killed reports this too. */
	onStop(handler: (stop: ChildStop) => void): void;
	/** Close the message channel, which a healthy child reads as leave. */
	disconnect(): void;
	/** Stop the process. The supervisor escalates to this once the shutdown grace has passed. */
	kill(): void;
}

/** Start a child process running `body` in the neutral directory `cwd`. The seam a test replaces. */
export type SpawnChild = (body: string, cwd: string) => ChildHandle;

/** One cell the supervisor runs. */
export interface SupervisorCellRequest {
	code: string;
	/** The session directory the parent is working in, sent so the child can follow it. */
	cwd: string;
	toolContext: CellToolContext;
	timeout?: number;
	reset?: boolean;
}

/** One cell the supervisor answered, with the measurement of the same cell. */
export interface SupervisorCellResult {
	result: FormattedResult;
	metrics: CellMetrics;
}

export interface ChildSupervisorOptions {
	/** The host functions a cell may call through the parent, as the Pi-side registry holds them. */
	registry: HostFnRegistry;
	/** Replace the body the child runs. Defaults to the embedded body. */
	source?: () => string;
	/** Replace the process. Tests use it to watch startup and to simulate a lost child. */
	spawn?: SpawnChild;
	/** Replace the directory the child's temporary directory is created in. */
	tempRoot?: () => string;
}

/** The cell the supervisor is waiting on, and everything a loss has to account for. */
interface RunningCell {
	readonly id: number;
	readonly request: SupervisorCellRequest;
	readonly calls: CellHostCalls;
	/**
	 * The process this cell was handed to, once it was.
	 *
	 * Unset while the cell waits for a child to start. A child the supervisor already let go of ends nothing unless
	 * this names it, so the unset value also refuses a late exit: the death of a child that is starting is reported
	 * by the startup, not by a loss (d-verify3 C-1).
	 */
	child: ChildHandle | undefined;
	/** Ends the host calls this cell started, for the reasons that end them: a cutoff, or a lost child. */
	readonly cut: AbortController;
	readonly startedAt: number;
	/** Why the supervisor asked for this cell to stop, when it did. */
	cutoff: "timeout" | "abort" | undefined;
	resolve(result: SupervisorCellResult): void;
}

/**
 * The child process, started on demand and replaced when it is lost.
 *
 * Cells are serialized here as well as in the child: one process holds one REPL, and starting a second cell
 * before the first was accounted for would attribute a loss to the wrong cell.
 */
export class ChildSupervisor {
	readonly #registry: HostFnRegistry;
	readonly #source: () => string;
	readonly #spawn: SpawnChild;
	readonly #tempRoot: () => string;
	#child: ChildHandle | undefined;
	#starting: Promise<ChildHandle> | undefined;
	#directory: string | undefined;
	#calls: CellHostCalls | undefined;
	#cell: RunningCell | undefined;
	/**
	 * Children the supervisor let go of, so that their exit ends nothing.
	 *
	 * `close()` asks a child to leave and returns without waiting for it, so a session that switched, forked, or
	 * simply ran the next cell has a running cell of its own by the time that process reports. Reading a late exit
	 * as this cell's loss would answer a cell that was about to succeed with a state loss it never had, and the
	 * child would look like the one the cell is waiting on because a supervisor holds exactly one at a time
	 * (d-verify2 C-2).
	 */
	readonly #released = new Set<ChildHandle>();
	#sequence = 0;
	#tail: Promise<unknown> = Promise.resolve();
	/** Whether a child ever got as far as being usable, which is what decides a loss of state. */
	#hadChild = false;

	constructor(options: ChildSupervisorOptions) {
		this.#registry = options.registry;
		this.#source = options.source ?? childSource;
		this.#spawn = options.spawn ?? spawnChildProcess;
		this.#tempRoot = options.tempRoot ?? tmpdir;
	}

	/**
	 * Run one cell in the child.
	 *
	 * A cell that loses its child gets an error saying so and a record of what was lost. It is never run again
	 * on a new child: its side effects may already have happened, and a retry would repeat them (design D3).
	 */
	async run(request: SupervisorCellRequest): Promise<SupervisorCellResult> {
		const previous = this.#tail;
		let release: () => void = () => {};
		this.#tail = new Promise<void>((resolve) => {
			release = resolve;
		});
		await previous;
		try {
			return await this.#runCell(request);
		} finally {
			release();
		}
	}

	/**
	 * Stop the child, leaving no process and no temporary directory behind.
	 *
	 * Idempotent: the session shutting down and the tool being replaced can ask at the same moment. A child
	 * that does not leave when asked is stopped after the same grace a cut-off cell is given.
	 *
	 * This is not the end of the supervisor. A session that switches or forks keeps the same tool and starts a
	 * different conversation, so the next cell has to be answerable; it gets a new process and a new context.
	 */
	close(): Promise<void> {
		const child = this.#child;
		if (child !== undefined) {
			this.#child = undefined;
			this.#released.add(child);
			this.#stop(child);
			return this.#removeDirectory();
		}
		const starting = this.#starting;
		if (starting === undefined) return this.#removeDirectory();
		// A startup in flight still ends with a process. Waiting for it is what keeps close() from leaking the
		// one it is about to create.
		return starting
			.then((started) => {
				this.#released.add(started);
				this.#stop(started);
				return this.#removeDirectory();
			})
			.catch(() => this.#removeDirectory());
	}

	async #runCell(request: SupervisorCellRequest): Promise<SupervisorCellResult> {
		const startedAt = Date.now();
		const id = ++this.#sequence;
		// A cell that was cut off takes its in-flight host calls with it. The caller's own signal is not enough:
		// a cell that timed out on its own was aborted by nobody, and a child session left running after the cell
		// stopped waiting for it is a run nobody asked for any more.
		const cut = new AbortController();
		const calls = new CellHostCalls(this.#registry, request, cut.signal);
		this.#calls = calls;

		let resolveCell: (result: SupervisorCellResult) => void = () => {};
		const settled = new Promise<SupervisorCellResult>((resolve) => {
			resolveCell = resolve;
		});
		const cell: RunningCell = {
			id,
			request,
			calls,
			child: undefined,
			cut,
			startedAt,
			cutoff: undefined,
			resolve: resolveCell,
		};
		this.#cell = cell;

		let child: ChildHandle;
		try {
			child = await this.#ensureChild(request.cwd);
		} catch (error: unknown) {
			this.#cell = undefined;
			this.#calls = undefined;
			return {
				result: formatFailure(startupMessage(error)),
				metrics: {
					...lossMetrics(
						request,
						calls.records,
						calls.pending,
						error instanceof ChildStartupFailure ? error.exit : null,
						Date.now() - startedAt,
					),
					// A session that never had a working child has no state to lose. One that had a child and
					// could not start a replacement lost the state the earlier cells built.
					stateLost: this.#hadChild,
				},
			};
		}

		cell.child = child;
		child.send({
			kind: "cell",
			id,
			code: request.code,
			cwd: request.cwd,
			...(request.timeout === undefined ? {} : { timeout: request.timeout }),
			...(request.reset === undefined ? {} : { reset: request.reset }),
		});
		// The cutoff is armed after the cell has been handed over. A cutoff that was already in effect — the
		// caller aborted while the child was still starting — interrupts the cell, and a child that has not been
		// told to run a cell yet has no cell to interrupt: it would drop the request and run the cell normally.
		const cutoff = this.#watchCutoff(child, cell);
		const result = await settled;
		cutoff.stop();
		this.#calls = undefined;
		return withDuration(result, Date.now() - startedAt);
	}

	async #ensureChild(cwd: string): Promise<ChildHandle> {
		const current = this.#child;
		if (current !== undefined) return current;
		if (this.#starting === undefined) {
			const starting = this.#startChild(cwd);
			this.#starting = starting;
			starting.catch(() => undefined).finally(() => {
				if (this.#starting === starting) this.#starting = undefined;
			});
		}
		return await this.#starting;
	}

	async #startChild(cwd: string): Promise<ChildHandle> {
		const directory = await mkdtemp(path.join(this.#tempRoot(), CHILD_TMPDIR_PREFIX));
		this.#directory = directory;
		const child = this.#spawn(this.#source(), directory);
		this.#child = child;

		return await new Promise<ChildHandle>((resolve, reject) => {
			let started = false;
			child.onRequest((request) => {
				this.#dispatch(child, request);
			});
			child.onReport((report) => {
				if (report.kind === "ready") {
					if (!started) {
						started = true;
						this.#hadChild = true;
						resolve(child);
					}
					return;
				}
				this.#onCellReport(report);
			});
			child.onStop((stop) => {
				if (this.#child === child) this.#child = undefined;
				if (!started) {
					started = true;
					this.#released.delete(child);
					reject(new ChildStartupFailure(stop.exit));
					return;
				}
				this.#accountForLoss(child, stop);
				// One process reports once, so the record of letting it go is spent here.
				this.#released.delete(child);
			});
			child.send({
				kind: "hello",
				protocol: CHILD_PROTOCOL_VERSION,
				cwd,
				watchdogFd: CHILD_WATCHDOG_FD,
				hostFns: this.#registry.list().map((entry) => entry.name),
			});
		});
	}

	/** Pass one host function request to the cell that asked for it, and answer it. */
	#dispatch(child: ChildHandle, request: SyncCallRequest): void {
		const calls = this.#calls;
		if (calls === undefined) {
			// A request with no cell running is a request from a cell the supervisor has already accounted
			// for. Nothing runs for it, and the child is told so rather than left blocked on a read.
			child.writeResponse({
				kind: "throw",
				id: request.id,
				error: { name: "HostFnUnavailableError", message: "実行中のセルがありません。" },
			});
			return;
		}
		const answer = calls.call(request);
		if (answer.kind === "answered") {
			child.writeResponse(answer.response);
			return;
		}
		child.writeResponse({ kind: "pending", id: request.id });
		void answer.promise.then(
			(value: unknown) => this.#settle(child, { kind: "settle", id: request.id, ok: true, value }),
			(error: unknown) => this.#settle(child, { kind: "settle", id: request.id, ok: false, error: describeError(error) }),
		);
	}

	/**
	 * Send a host call's eventual answer, if the child that asked is still there.
	 *
	 * A call that outlived its cell has nowhere to report to. The value is checked here rather than dropped:
	 * the same rule applies to a promise as to a synchronous return, and a settle that cannot carry it would
	 * leave the cell waiting on a value that can never arrive.
	 */
	#settle(child: ChildHandle, settle: SettleCommand): void {
		if (this.#child !== child) return;
		if (settle.ok) {
			try {
				assertTransferable(settle.value, "cell へ返す値");
			} catch (error: unknown) {
				child.send({ ...settle, ok: false, value: undefined, error: describeError(error) } satisfies SettleCommand);
				return;
			}
			// The value crosses as JSON, so the positions of its `undefined` values go with it.
			child.send({ ...settle, ...carryValue(settle.value) } satisfies SettleCommand);
			return;
		}
		child.send(settle);
	}

	#onCellReport(report: CellReport): void {
		const cell = this.#cell;
		if (cell === undefined || report.id !== cell.id) return;
		this.#cell = undefined;
		const metrics: CellMetrics = {
			...report.metrics,
			// The child never called a tool: `tool()` and `sh()` run here, so the calls are measured here.
			toolCalls: cell.calls.records,
		};
		// A cell that ended by being cut off ends the calls it started, whoever did the cutting. The child runs
		// its own timeout, so this is the path where a timed-out cell cancels the tool it was waiting for.
		if (cell.cutoff !== undefined || report.metrics.outcome === CELL_OUTCOME_TIMEOUT_CELL || report.metrics.outcome === CELL_OUTCOME_ABORTED) {
			cell.cut.abort();
		}
		if (cell.cutoff === undefined) {
			cell.resolve({ result: report.result, metrics });
			return;
		}
		// The caller had already stopped waiting. A child that answers anyway is not evidence that the cell
		// succeeded: what the caller asked for was to stop, and the answer it gets says the cell was cut off.
		// The child's own account of a cutoff is kept as it stands, because that is the same fact in the words
		// the cell's own timeout produces.
		const contradicts = report.metrics.outcome === CELL_OUTCOME_OK;
		cell.resolve({
			result: contradicts ? formatFailure(cutoffMessage(cell.cutoff, cell.request.timeout)) : report.result,
			metrics: contradicts ? { ...metrics, outcome: cell.cutoff === "timeout" ? "timeout_cell" : "aborted" } : metrics,
		});
	}

	/**
	 * Account for a cell whose child is gone.
	 *
	 * The outcome follows what the supervisor was waiting for, not how the process happened to end: a child
	 * killed after a timeout is a timeout, one killed after an abort is an abort, and a child that ended on its
	 * own is a failure of the cell that was running. The REPL state is gone in every case, because it lived in
	 * that process (design D3).
	 *
	 * A child the supervisor let go of ends nothing once the cell that is running belongs to a different process.
	 * The state it took with it is not the state that cell is using, and the caller would read a loss for a cell
	 * that was about to answer.
	 */
	#accountForLoss(child: ChildHandle, stop: ChildStop): void {
		const cell = this.#cell;
		if (cell === undefined) return;
		// A child the supervisor let go of ends a cell only when that cell is the one it was running. The cell that
		// has no process yet is waiting for a different one, and this process has nothing to do with it: read as a
		// loss it would answer a cell that was about to start with a state it never had (d-verify3 C-1).
		if (this.#released.has(child) && cell.child !== child) return;
		this.#cell = undefined;
		// The calls that were waiting on this child have nowhere to answer. Ending them is what keeps a tool
		// started by a lost cell from running on for the rest of the session.
		cell.cut.abort();
		const outcome = cell.cutoff === "timeout" ? "timeout_cell" : cell.cutoff === "abort" ? "aborted" : "error";
		cell.resolve({
			result: formatFailure(stateLostMessage(stop.exit)),
			metrics: {
				...lossMetrics(cell.request, cell.calls.records, cell.calls.pending, stop.exit, Date.now() - cell.startedAt),
				outcome,
			},
		});
	}

	/**
	 * Watch the two ways a cell is cut off, and stop the child if it does not accept the cut.
	 *
	 * The cell's own timeout belongs to the child, which is the side that would cut the wait. The parent's
	 * timer is the backstop for a child that cannot run its own timer, and it starts where the child's would
	 * have ended. The caller's abort belongs here, because the caller is here (design D8).
	 */
	#watchCutoff(child: ChildHandle, cell: RunningCell): { stop(): void } {
		const stoppers: (() => void)[] = [];
		const clampedMs = clampCellTimeout(cell.request.timeout);
		if (clampedMs !== undefined) {
			const timer = setTimeout(() => {
				cell.cutoff = "timeout";
				cell.cut.abort();
				child.send({ kind: "interrupt", id: cell.id });
				stoppers.push(this.#scheduleKill(child));
			}, clampedMs + PARENT_CUTOFF_MARGIN_MS);
			stoppers.push(() => clearTimeout(timer));
		}
		const signal = cell.request.toolContext.signal;
		if (signal !== undefined) {
			const onAbort = (): void => {
				cell.cutoff = "abort";
				cell.cut.abort();
				child.send({ kind: "interrupt", id: cell.id });
				stoppers.push(this.#scheduleKill(child));
			};
			if (signal.aborted) {
				onAbort();
			} else {
				signal.addEventListener("abort", onAbort, { once: true });
				stoppers.push(() => signal.removeEventListener("abort", onAbort));
			}
		}
		return {
			stop: () => {
				for (const stop of stoppers) stop();
			},
		};
	}

	/**
	 * The kill that follows a cutoff the child did not accept, and the undo of that timer.
	 *
	 * This one goes straight to stopping the process: the grace the child was given to accept the cutoff has
	 * already passed, and asking it to leave politely a second time would only extend a cell the caller has
	 * already given up on.
	 */
	#scheduleKill(child: ChildHandle): () => void {
		const timer = setTimeout(() => {
			if (this.#child === child) this.#child = undefined;
			child.kill();
		}, CHILD_SHUTDOWN_GRACE_MS);
		timer.unref();
		return () => clearTimeout(timer);
	}

	#stop(child: ChildHandle): void {
		child.disconnect();
		const timer = setTimeout(() => child.kill(), CHILD_SHUTDOWN_GRACE_MS);
		timer.unref();
	}

	async #removeDirectory(): Promise<void> {
		const directory = this.#directory;
		this.#directory = undefined;
		if (directory === undefined) return;
		await rm(directory, { recursive: true, force: true }).catch(() => undefined);
	}
}

/**
 * One cell's host functions, built from the Pi-side registry for the length of that cell.
 *
 * `print` and `setValue` are dropped here: the cell prints and returns in the child process, and a host
 * function that wrote to this side's output would be answering a result the child is assembling somewhere
 * else. The scope is otherwise the one a host function expects, so `tool()`, `sh()`, and a later phase's
 * functions run through the same code they run through today.
 */
class CellHostCalls {
	readonly pending: PendingHostFnRecord[] = [];
	readonly records: ToolCallRecord[] = [];
	readonly #callables = new Map<string, HostFnCallable>();
	/** The call whose tool use is being recorded, while one call is in the middle of happening. */
	#asking: PendingHostFnRecord | undefined;

	constructor(registry: HostFnRegistry, request: SupervisorCellRequest, cut: AbortSignal) {
		const scope: HostFnScope = {
			signal:
				request.toolContext.signal === undefined ? cut : AbortSignal.any([request.toolContext.signal, cut]),
			toolContext: request.toolContext,
			print: () => {},
			setValue: () => {},
			recordToolCall: (record) => {
				this.records.push(record);
				// `sh` and `tool()` reach a tool through this process. Carrying the tool name onto the pending
				// record is what lets a lost cell say which tool it was waiting for.
				if (this.#asking !== undefined) this.#asking.tool = record.name;
			},
			finished: false,
		};
		for (const entry of registry.list()) {
			this.#callables.set(entry.name, entry.create(scope));
		}
	}

	/**
	 * Make one call, and say how the child should present the answer.
	 *
	 * A callable that returns a value answers the child's blocked read. A callable that returns a promise
	 * answers with the same call id and the value follows over the message channel, because holding the child's
	 * read open for the length of a tool call would stop the whole child, including the wait that would cut it
	 * off (design D6).
	 */
	call(request: SyncCallRequest): CellHostCallAnswer {
		const callable = this.#callables.get(request.name);
		if (callable === undefined) {
			return { kind: "answered", response: unknownHostFn(request) };
		}
		const record: PendingHostFnRecord = { name: request.name, tool: null };
		this.pending.push(record);
		this.#asking = record;
		try {
			// The cell's own argument list, with the slots JSON could not carry put back.
			const outcome = callable(...decodeArgs(request));
			if (isPromiseLike(outcome)) {
				return {
					kind: "pending",
					promise: Promise.resolve(outcome).then(
						(value: unknown) => {
							this.#finish(record);
							assertTransferable(value, `${request.name}() の戻り値`);
							return value;
						},
						(error: unknown) => {
							this.#finish(record);
							throw error;
						},
					),
				};
			}
			this.#finish(record);
			assertTransferable(outcome, `${request.name}() の戻り値`);
			return { kind: "answered", response: { kind: "value", id: request.id, ...carryValue(outcome) } };
		} catch (error: unknown) {
			this.#finish(record);
			return { kind: "answered", response: { kind: "throw", id: request.id, error: describeError(error) } };
		} finally {
			this.#asking = undefined;
		}
	}

	#finish(record: PendingHostFnRecord): void {
		const index = this.pending.indexOf(record);
		if (index >= 0) this.pending.splice(index, 1);
	}
}

type CellHostCallAnswer = { kind: "answered"; response: SyncCallResponse } | { kind: "pending"; promise: Promise<unknown> };

/** Why the child was not there to answer. */
class ChildStartupFailure extends Error {
	readonly exit: ChildExitRecord;

	constructor(exit: ChildExitRecord) {
		super("the cell process ended before it was ready");
		this.name = "ChildStartupFailure";
		this.exit = exit;
	}
}

function unknownHostFn(request: SyncCallRequest): SyncCallResponse {
	return {
		kind: "throw",
		id: request.id,
		error: { name: "UnknownHostFnError", message: `${request.name}() は登録されていません。` },
	};
}

function startupMessage(error: unknown): string {
	const detail = error instanceof ChildStartupFailure ? describeExit(error.exit) : String(error);
	return [
		"Error: セルを実行できませんでした。セル用の子プロセスを起動できなかったため、セルは実行されていません。",
		`状態: ${detail}`,
		"Pi セッションと会話は継続できます。もう一度実行するか、`reset: true` で子プロセスを新しくしてください。",
	].join("\n");
}

/**
 * The message of a cell that outlived its process.
 *
 * It says the cell may have run, that the REPL state is gone, and how to start over. It names no implementation
 * file and no stack frame: those belong to the process that died, and a path into the bundle is nothing a cell
 * can act on (design D3).
 */
function stateLostMessage(exit: ChildExitRecord): string {
	return [
		"REPLStateLostError: セル用の子プロセスが終了したため、このセルの結果は得られませんでした。セルの一部が実行されている可能性があります。",
		`状態: 子プロセスの終了 (${describeExit(exit)})`,
		"永続コンテキスト (`globalThis` と `_`) は失われました。次のセルは新しい子プロセスで始まります。",
		"`reset: true` で新しいコンテキストから実行できます。Pi セッションと会話は継続できます。",
		"失われたセルは自動で再実行されません。副作用が起きた可能性があるため、実行し直すかどうかはここで判断してください。",
	].join("\n");
}

/**
 * What a cell whose wait the supervisor ended reads as, when the child answered afterwards anyway.
 *
 * The child finished, so nothing was left half-run and no state went with a process. What was dropped is the
 * answer, which is why the text says the result was thrown away rather than that the context is broken.
 */
function cutoffMessage(reason: "timeout" | "abort", timeout: number | undefined): string {
	const cellMs = clampCellTimeout(timeout);
	return [
		reason === "timeout"
			? `TimeoutError: 実行が ${cellMs === undefined ? "指定時間" : `${cellMs}ms`} を超えたため打ち切りました。`
			: "AbortError: 呼び出し元の中断により実行を打ち切りました。",
		"子はその後答えを返しましたが、打ち切りの後に来た結果なので返しませんでした。",
		"`reset: true` でコンテキストを初期化できます。Pi セッションと会話は継続できます。",
	].join("\n");
}

function describeExit(exit: ChildExitRecord): string {
	return exit.signal !== null ? `シグナル ${exit.signal}` : `終了コード ${exit.code === null ? "不明" : String(exit.code)}`;
}

function describeError(error: unknown): HostFnError {
	const name = error instanceof Error && error.name !== "" ? error.name : "Error";
	const message = error instanceof Error ? error.message : String(error);
	return { name, message };
}

function lossMetrics(
	request: SupervisorCellRequest,
	toolCalls: ToolCallRecord[],
	pending: readonly PendingHostFnRecord[],
	exit: ChildExitRecord | null,
	durationMs: number,
): CellMetrics {
	return {
		...emptyCellMetrics(request.code, durationMs),
		timeoutMs: clampCellTimeout(request.timeout) ?? null,
		reset: request.reset === true,
		toolCalls,
		// The state lived in that process, so losing it is losing the state.
		stateLost: true,
		childExit: exit,
		pendingHostFns: [...pending],
	};
}

function withDuration(result: SupervisorCellResult, durationMs: number): SupervisorCellResult {
	// The child measured its own cell. The parent's number is the one that includes starting a process, so it
	// is kept only when the child never got to measure anything.
	return result.metrics.durationMs > 0 ? result : { ...result, metrics: { ...result.metrics, durationMs } };
}

/**
 * The executable the cell child runs on.
 *
 * The managed route names the set's bundled Bun through `CHILD_CELL_BUN_ENV`; everywhere else — a
 * development `bun test`, a source run, a legacy set that recorded no Bun digest — the variable is
 * unset, and the child runs on the running Bun (design D5). An empty value is treated as unset: a
 * route that names no runtime must not fail a spawn on `""`. Pure so the choice is testable without
 * starting a process.
 */
export function childExecutable(env: Readonly<Record<string, string | undefined>>, runningBun: string): string {
	const bundled = env[CHILD_CELL_BUN_ENV];
	return bundled === undefined || bundled === "" ? runningBun : bundled;
}

/**
 * Start the child process.
 *
 * `stdio` is laid out by descriptor number because the child reads and writes them by number: standard input is
 * the body it was launched with, standard output and error are drained so a chatty cell cannot fill a pipe, then
 * the synchronous request pipe, the synchronous response pipe, the watchdog pipe the parent holds open, and last
 * the message channel (design D4 and D6).
 */
function spawnChildProcess(body: string, cwd: string): ChildHandle {
	const child = spawn(childExecutable(process.env, process.execPath), [...CHILD_ARGS], {
		cwd,
		// Standard input carries the body and nothing else: a cell that reads standard input reads what it
		// writes, because the body has already been delivered by then.
		stdio: ["pipe", "pipe", "pipe", "pipe", "pipe", "pipe", "ipc"],
		env: {
			...process.env,
			BUN_BE_BUN: "1",
			[CHILD_ENTRY_ENV]: "1",
			[CHILD_PROTOCOL_ENV]: String(CHILD_PROTOCOL_VERSION),
			[CHILD_SYNC_REQUEST_FD_ENV]: String(CHILD_SYNC_REQUEST_FD),
			[CHILD_SYNC_RESPONSE_FD_ENV]: String(CHILD_SYNC_RESPONSE_FD),
			[CHILD_WATCHDOG_FD_ENV]: String(CHILD_WATCHDOG_FD),
		},
	});

	const requests = new FrameDecoder<SyncCallRequest>();
	// The descriptors are read by number because the child reads and writes them by number, and the host types
	// describe `stdio` as a tuple only as long as the shortest arrangement it knows about.
	const descriptors = child.stdio as unknown as readonly (NodeJS.ReadableStream | NodeJS.WritableStream | null)[];
	const requestStream = descriptors[CHILD_SYNC_REQUEST_FD] as NodeJS.ReadableStream | null;
	const responseStream = descriptors[CHILD_SYNC_RESPONSE_FD] as NodeJS.WritableStream | null;
	// The parent only ever holds this end open. Closing it would tell the child's watchdog that the parent is
	// gone, which is true only when this process actually ends.
	const watchdogStream = descriptors[CHILD_WATCHDOG_FD] as NodeJS.WritableStream | null;
	const handlers: {
		request?: (request: SyncCallRequest) => void;
		report?: (report: ChildReport) => void;
		stop?: (stop: ChildStop) => void;
	} = {};
	let stopping = false;
	let stopped = false;

	// A cell may write to standard output and error directly. Draining both keeps a full pipe from stopping a
	// cell that prints more than the pipe holds.
	child.stdout?.resume();
	child.stderr?.resume();
	requestStream?.on("data", (chunk: Buffer) => {
		for (const request of requests.push(chunk)) {
			handlers.request?.(request);
		}
	});

	child.on("message", (message: unknown) => {
		if (message !== null && typeof message === "object" && "kind" in (message as Record<string, unknown>)) {
			handlers.report?.(message as ChildReport);
		}
	});
	const reportStop = (code: number | null, signal: string | null): void => {
		if (stopped) return;
		stopped = true;
		watchdogStream?.end();
		handlers.stop?.({ exit: { code, signal }, requested: stopping });
	};
	child.on("exit", (code: number | null, signal: NodeJS.Signals | null) => {
		reportStop(code, signal === null ? null : String(signal));
	});
	child.on("error", () => {
		// A process that could not be started has no exit code worth reading. Treating it as an exit keeps
		// every caller on one path: the child is gone, so the cell is accounted for.
		reportStop(null, null);
	});

	// The body goes in last: a process that cannot be handed its body has no way to say so, and the stop
	// handler is the only report its caller reads.
	if (child.stdin === null) {
		reportStop(null, null);
	} else {
		child.stdin.on("error", () => {
			// The child stopped before reading everything, which the exit handler already reports.
		});
		child.stdin.end(body);
	}

	return {
		pid: child.pid ?? -1,
		send: (command: ChildCommand) => {
			try {
				child.send?.(command);
			} catch {
				// The channel closed with the process. The stop handler accounts for the cell.
			}
		},
		onRequest: (handler) => {
			handlers.request = handler;
		},
		writeResponse: (response: SyncCallResponse) => {
			responseStream?.write(encodeFrame(response));
		},
		onReport: (handler) => {
			handlers.report = handler;
		},
		onStop: (handler) => {
			handlers.stop = handler;
		},
		disconnect: () => {
			stopping = true;
			try {
				child.disconnect();
			} catch {
				// Already gone.
			}
		},
		kill: () => {
			stopping = true;
			try {
				child.kill("SIGKILL");
			} catch {
				// Already gone.
			}
		},
	};
}
