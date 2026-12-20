/**
 * The message contract between the Pi process and the cell child process.
 *
 * Two channels carry these messages. Node's IPC (`send` / `message`) carries everything a waiting cell can
 * take its time with, and a pair of pipes (design D6) carries the one exchange a cell cannot take its time
 * with: a synchronous host function call, where the child blocks in `readSync` and the parent answers from
 * its own event loop.
 *
 * Both channels carry the same frames: a 4-byte big-endian body length followed by one JSON object. A pipe
 * delivers no message boundaries, so the decoder holds whatever a chunk left unfinished and returns a
 * message only when its frame is complete.
 *
 * Only values JSON can carry cross either channel. `assertTransferable` is the single place that decides it,
 * so a cell that hands a function to `tool()` meets one catchable error naming the value kind, on the
 * argument side and on the return side alike.
 */

import type { FormattedResult } from "./format.ts";
import { isPromiseLike } from "./guards.ts";
import type { CellMetrics } from "./metrics.ts";

/** Protocol version, so a child built by another build is refused instead of misread. */
export const CHILD_PROTOCOL_VERSION = 1;

/**
 * Environment variables that tell the launched process it is the cell child.
 *
 * They are part of the contract rather than of either side because the parent sets all of them and the child
 * reads all of them, and the entry point cannot be recognised any other way: a process started with `run -`
 * reports `import.meta.main === false` and leaves standard input to the cell (design D1).
 */
export const CHILD_ENTRY_ENV = "SPIRITS_TSREPL_CHILD_ENTRY";
/** Environment variable carrying the protocol version the parent speaks. */
export const CHILD_PROTOCOL_ENV = "SPIRITS_TSREPL_CHILD_PROTOCOL";
/** Environment variable naming the descriptor the parent-death watchdog blocks on. */
export const CHILD_WATCHDOG_FD_ENV = "SPIRITS_TSREPL_WATCHDOG_FD";
/** Environment variable naming the descriptor host function requests are written to. */
export const CHILD_SYNC_REQUEST_FD_ENV = "SPIRITS_TSREPL_SYNC_REQUEST_FD";
/** Environment variable naming the descriptor host function replies are read from. */
export const CHILD_SYNC_RESPONSE_FD_ENV = "SPIRITS_TSREPL_SYNC_RESPONSE_FD";
/**
 * Environment variable naming the Bun executable the managed set bundles for cell children.
 *
 * The managed launcher sets it into the Pi process environment (`managed-pi/environment.ts` declares the
 * same string, because `spirits:repl` may not import another spirits layer and may not reach
 * `constants.ts` — design D6, kept equal by a contract test), and the supervisor reads it here when it
 * picks the child executable. Unset or empty means no bundled runtime: the child stays on the running
 * Bun (design D5).
 */
export const CHILD_CELL_BUN_ENV = "SPIRITS_TSREPL_CELL_BUN";

/** Byte length of the frame prefix. */
export const FRAME_LENGTH_BYTES = 4;

/**
 * Bytes in one kibibyte, the unit every buffer size in this layer is written in.
 *
 * Spelled as a power of two: design D2 and ARCH-REPL keep this layer free of `spirits:shared` imports,
 * so this is the layer's own single unit definition and every size under `repl/` derives from it here.
 */
export const BYTES_PER_KIBI = 2 ** 10;

/** A frame larger than this is a lost prefix, not a message a cell asked for. 32 MiB. */
export const DEFAULT_FRAME_LIMIT_BYTES = 32 * BYTES_PER_KIBI * BYTES_PER_KIBI;

/** Deepest container inspected in a value. Deeper than this is a value no host function needs. */
export const TRANSFER_MAX_DEPTH = 64;

/** A host-side failure, reduced to the two fields a cell can read. */
export interface HostFnError {
	name: string;
	message: string;
}

// ---------------------------------------------------------------------------
// Parent -> child
// ---------------------------------------------------------------------------

/**
 * Open the child's world: the directory to work in, the descriptor the parent-death watchdog blocks on, and
 * the host function names a cell may call. The names arrive here rather than in the cell because a cell sees
 * one proxy per name, and the list is what the Pi-side registry holds at that moment.
 */
export interface HelloCommand {
	kind: "hello";
	protocol: number;
	cwd: string;
	watchdogFd: number;
	hostFns: string[];
}

/**
 * Run one cell.
 *
 * `timeout` is the requested value; the child clamps it the way `cell.ts` does. `cwd` is the session
 * directory the parent is working in: the child moves there only when that directory moved, so a directory
 * the cell itself changed with `chdir()` stays changed (spec: セルの副作用が子に閉じる範囲).
 */
export interface CellCommand {
	kind: "cell";
	id: number;
	code: string;
	cwd: string;
	timeout?: number;
	reset?: boolean;
}

/**
 * Cut the running cell. The parent sends it when the requested timeout expires or the tool call is aborted,
 * and then waits the shutdown grace for the child's own answer before deciding the child is unreachable
 * (design D8).
 */
export interface InterruptCommand {
	kind: "interrupt";
	id: number;
}

/**
 * Finish a host function call the parent answered as pending.
 *
 * The cell side holds a promise for it, so the wait is the cell's own and `Promise.resolve`-like semantics
 * stay intact.
 */
export interface SettleCommand {
	kind: "settle";
	id: number;
	ok: boolean;
	value?: unknown;
	error?: HostFnError;
	/** Positions inside `value` that hold `undefined`, as paths from it. */
	undefinedPaths?: UndefinedPath[];
}

export type ChildCommand = HelloCommand | CellCommand | InterruptCommand | SettleCommand;

// ---------------------------------------------------------------------------
// Child -> parent
// ---------------------------------------------------------------------------

/** The child read the handshake and is ready for cells. */
export interface ReadyReport {
	kind: "ready";
	protocol: number;
	pid: number;
	/** Every host function name the cell can call: the child's own plus the parent's proxies. */
	hostFns: string[];
}

/**
 * One finished cell, already formatted and measured.
 *
 * `toolCalls` is empty here by construction: `tool()` runs on the parent, which fills the field in before the
 * cell is logged. `captures` is the child's own record, because only the child saw them.
 */
export interface CellReport {
	kind: "cell";
	id: number;
	result: FormattedResult;
	metrics: CellMetrics;
}

export type ChildReport = ReadyReport | CellReport;

// ---------------------------------------------------------------------------
// Host function calls asked by a cell
// ---------------------------------------------------------------------------

/**
 * Where one value sits inside a carried value: an index in an array, a key in an object.
 *
 * A path is a list of segments rather than a string joined by `.` because an object key may contain a dot, and
 * two values would then name the same place.
 */
export type UndefinedPathSegment = string | number;
export type UndefinedPath = UndefinedPathSegment[];

/**
 * A value that crossed the channel, with the positions of its `undefined` values named beside it.
 *
 * JSON has no undefined: a key holding one disappears and an array slot holding one turns into `null`. Structural
 * clone keeps both, and `undefined` is a value a host function may legitimately hand over — `{ timeout: undefined }`
 * and `{}` are different requests to a function that reads `"timeout" in args`. So the positions travel next to the
 * JSON body and are put back on the way in, at every depth.
 *
 * Arity needs no help: a call with no arguments arrives with none.
 */
export interface CarriedValue {
	value: unknown;
	undefinedPaths?: UndefinedPath[];
}

/** One host function call, asked where the cell may not wait. */
export interface SyncCallRequest {
	kind: "call";
	id: number;
	name: string;
	args: unknown[];
	/** Positions inside `args` that hold `undefined`, as paths from the argument list. */
	undefinedPaths?: UndefinedPath[];
}

/** Write a value so every `undefined` in it survives the trip as one, at any depth. */
export function carryValue(value: unknown): CarriedValue {
	const undefinedPaths: UndefinedPath[] = [];
	collectUndefinedPaths(value, [], undefinedPaths, 0);
	return undefinedPaths.length === 0 ? { value } : { value, undefinedPaths };
}

/**
 * Read a carried value the way its writer held it.
 *
 * The parameter is the pair rather than {@link CarriedValue} because a settle message carries the same two
 * fields with `value` optional: a failure answers with no value at all.
 */
export function readCarriedValue<T>(carried: { value?: unknown; undefinedPaths?: UndefinedPath[] }): T {
	const paths = carried.undefinedPaths;
	if (paths === undefined || paths.length === 0) return carried.value as T;
	if (!isContainer(carried.value)) return carried.value as T;
	// The copy is only the top container. What a path below it touches is a value that came off the channel, so
	// writing into it reaches nobody else's object.
	const copy: unknown = Array.isArray(carried.value) ? [...carried.value] : { ...(carried.value as object) };
	for (const path of paths) placeUndefined(copy, path);
	return copy as T;
}

/** Write an argument list so every `undefined` in it survives the trip as one. */
export function encodeArgs(args: readonly unknown[]): { args: unknown[]; undefinedPaths?: UndefinedPath[] } {
	const carried = carryValue([...args]);
	return carried.undefinedPaths === undefined
		? { args: [...args] }
		: { args: [...args], undefinedPaths: carried.undefinedPaths };
}

/** Read an argument list the way the cell wrote it. */
export function decodeArgs(request: SyncCallRequest): unknown[] {
	const undefinedPaths = request.undefinedPaths;
	if (undefinedPaths === undefined || undefinedPaths.length === 0) return request.args;
	const args = [...request.args];
	for (const path of undefinedPaths) placeUndefined(args, path);
	return args;
}

/** Name every position inside `value` that holds `undefined`, in walk order. */
function collectUndefinedPaths(value: unknown, path: UndefinedPath, found: UndefinedPath[], depth: number): void {
	if (depth >= TRANSFER_MAX_DEPTH || !isContainer(value)) return;
	if (Array.isArray(value)) {
		for (let index = 0; index < value.length; index += 1) {
			const item = value[index];
			const at: UndefinedPath = [...path, index];
			if (item === undefined) found.push(at);
			else collectUndefinedPaths(item, at, found, depth + 1);
		}
		return;
	}
	for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
		const at: UndefinedPath = [...path, key];
		if (item === undefined) found.push(at);
		else collectUndefinedPaths(item, at, found, depth + 1);
	}
}

/** Put `undefined` back where the writer had one, creating the object key JSON dropped. */
function placeUndefined(root: unknown, path: UndefinedPath): void {
	if (path.length === 0 || !isContainer(root)) return;
	const last = path[path.length - 1];
	let cursor: unknown = root;
	for (const segment of path.slice(0, -1)) {
		if (!isContainer(cursor)) return;
		cursor = (cursor as Record<string, unknown>)[String(segment)];
	}
	if (!isContainer(cursor)) return;
	(cursor as Record<string | number, unknown>)[last as string] = undefined;
}

/** Whether `value` is a container JSON can hold positions in. */
function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
	return value !== null && typeof value === "object";
}

/**
 * The parent's answer to one host function call.
 *
 * `value` and `throw` are the two shapes a synchronous callable has. `pending` is a call id for a callable
 * that returned a Promise: the child's proxy returns a promise of its own and the settle arrives later over
 * IPC, so a long call never holds the child's event loop.
 */
export type SyncCallResponse =
	| ({ kind: "value"; id: number } & CarriedValue)
	| { kind: "throw"; id: number; error: HostFnError }
	| { kind: "pending"; id: number };

// ---------------------------------------------------------------------------
// Framing
// ---------------------------------------------------------------------------

/** Encode one message as `<4-byte length><JSON body>`. */
export function encodeFrame(payload: unknown): Buffer {
	const body = Buffer.from(JSON.stringify(payload), "utf8");
	const frame = Buffer.allocUnsafe(FRAME_LENGTH_BYTES + body.length);
	frame.writeUInt32BE(body.length, 0);
	body.copy(frame, FRAME_LENGTH_BYTES);
	return frame;
}

/**
 * Reassemble framed messages out of a byte stream that has no boundaries of its own.
 *
 * One `push` may carry several messages and may end in the middle of one, so the messages a push completes
 * come back in order and whatever is left over stays held for the next push.
 */
export class FrameDecoder<T = unknown> {
	#buffer: Buffer = Buffer.alloc(0);
	#offset = 0;

	readonly limitBytes: number;

	constructor(limitBytes: number = DEFAULT_FRAME_LIMIT_BYTES) {
		this.limitBytes = limitBytes;
	}

	/** Append bytes and return every message that is now complete, in order. */
	push(chunk: Buffer): T[] {
		this.#append(chunk);
		const messages: T[] = [];
		for (;;) {
			if (this.#buffer.length - this.#offset < FRAME_LENGTH_BYTES) {
				this.#compact();
				return messages;
			}
			const bodyLength = this.#buffer.readUInt32BE(this.#offset);
			if (bodyLength > this.limitBytes) {
				throw new Error(`child message exceeds ${this.limitBytes} bytes (${bodyLength})`);
			}
			const start = this.#offset + FRAME_LENGTH_BYTES;
			const end = start + bodyLength;
			if (this.#buffer.length < end) {
				this.#compact();
				return messages;
			}
			messages.push(JSON.parse(this.#buffer.subarray(start, end).toString("utf8")) as T);
			this.#offset = end;
		}
	}

	/** Bytes held back so far, waiting for the rest of a frame. */
	get pendingBytes(): number {
		return this.#buffer.length - this.#offset;
	}

	#append(chunk: Buffer): void {
		if (this.#offset === 0) {
			this.#buffer = this.#buffer.length === 0 ? chunk : Buffer.concat([this.#buffer, chunk]);
			return;
		}
		// A chunk arriving after a partial frame is stitched in place. The bytes already read are dropped, so
		// the buffer only ever holds what has not been turned into a message yet.
		this.#buffer = Buffer.concat([this.#buffer.subarray(this.#offset), chunk]);
		this.#offset = 0;
	}

	#compact(): void {
		if (this.#offset === this.#buffer.length) {
			this.#buffer = Buffer.alloc(0);
			this.#offset = 0;
		}
	}
}

// ---------------------------------------------------------------------------
// What may cross the channel
// ---------------------------------------------------------------------------

/** A value the channel cannot carry. The message names the kind and where the value sat. */
export class UntransferableValueError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "UntransferableValueError";
	}
}

/**
 * Throw unless `value` survives a JSON round trip unchanged in kind.
 *
 * `label` says which side the value sat on, so the cell's error points at the argument or the result of the
 * call rather than at the channel. Functions, symbols, class instances, and promises are refused by name; a
 * cycle is refused as a cycle, because `JSON.stringify` would have thrown a message about itself.
 */
export function assertTransferable(value: unknown, label: string): void {
	checkTransferable(value, label, new Set(), 0);
}

function checkTransferable(value: unknown, label: string, seen: Set<object>, depth: number): void {
	if (value === null || value === undefined) {
		return;
	}
	const kind = typeof value;
	if (kind === "string" || kind === "boolean") {
		return;
	}
	if (kind === "number") {
		if (Number.isFinite(value as number)) {
			return;
		}
		throw new UntransferableValueError(`${label} は JSON に載せられません: JSON に表れない数値 (${String(value)})`);
	}
	if (kind === "bigint" || kind === "symbol" || kind === "function") {
		throw new UntransferableValueError(`${label} は JSON に載せられません: ${primitiveRefusal(kind, value)} を送れません`);
	}
	if (isPromiseLike(value)) {
		throw new UntransferableValueError(`${label} は JSON に載せられません: Promise を送れません`);
	}
	if (depth >= TRANSFER_MAX_DEPTH) {
		throw new UntransferableValueError(`${label} は JSON に載せられません: 深さ ${TRANSFER_MAX_DEPTH} を越えています`);
	}
	const object = value as object;
	if (seen.has(object)) {
		throw new UntransferableValueError(`${label} は JSON に載せられません: 循環参照を含みます`);
	}
	if (Array.isArray(object)) {
		seen.add(object);
		for (const item of object) {
			checkTransferable(item, label, seen, depth + 1);
		}
		seen.delete(object);
		return;
	}
	if (!isPlainObject(object)) {
		throw new UntransferableValueError(
			`${label} は JSON に載せられません: クラスインスタンス (${className(object)}) を送れません`,
		);
	}
	seen.add(object);
	for (const [key, item] of Object.entries(object)) {
		checkTransferable(item, `${label}.${key}`, seen, depth + 1);
	}
	seen.delete(object);
}

/**
 * A container whose shape JSON keeps: an object with no prototype, or with a prototype of its own that has
 * none — which is what `Object.prototype` is.
 *
 * The test reads the shape of the chain rather than comparing against `Object.prototype`, because the value
 * was built in another realm and a realm has its own `Object.prototype`. Comparing identities would refuse a
 * cell's plain `{ command: "ls" }` for being what every plain object is.
 */
function isPlainObject(value: object): boolean {
	const prototype = Object.getPrototypeOf(value);
	return prototype === null || Object.getPrototypeOf(prototype) === null;
}

function className(value: object): string {
	const name = (value as { constructor?: { name?: string } }).constructor?.name;
	return typeof name === "string" && name !== "" ? name : "無名のクラス";
}

/** `undefined` reads as a value a host function returned, so the message spells the reason out. */
function primitiveRefusal(kind: string, value: unknown): string {
	if (kind === "bigint") {
		return "BigInt";
	}
	if (kind === "symbol") {
		return "Symbol";
	}
	const name = (value as { name?: string }).name;
	return typeof name === "string" && name !== "" ? `関数 ${name}` : "関数";
}
