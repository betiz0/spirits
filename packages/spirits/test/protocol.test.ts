import { describe, expect, test } from "bun:test";
import {
	CHILD_PROTOCOL_VERSION,
	FrameDecoder,
	TRANSFER_MAX_DEPTH,
	UntransferableValueError,
	assertTransferable,
	carryValue,
	decodeArgs,
	encodeArgs,
	encodeFrame,
	readCarriedValue,
	type CarriedValue,
	type CellCommand,
	type CellReport,
	type ChildCommand,
	type ChildReport,
	type HelloCommand,
	type ReadyReport,
	type SettleCommand,
	type SyncCallRequest,
	type SyncCallResponse,
} from "../src/repl/protocol.ts";
import type { CellMetrics } from "../src/repl/metrics.ts";

function roundTrip<T>(message: T): T {
	const decoder = new FrameDecoder<T>();
	const [decoded] = decoder.push(encodeFrame(message));
	return decoded;
}

const metrics: CellMetrics = {
	outcome: "ok",
	durationMs: 3,
	timeoutMs: null,
	reset: false,
	codeChars: 13,
	valueChars: 1,
	printedChars: 0,
	outputChars: 9,
	truncated: false,
	spill: null,
	underscoreSet: true,
	toolCalls: [],
	captures: [],
	stateLost: false,
	childExit: null,
	pendingHostFns: [],
};

describe("tsrepl プロトコルメッセージ", () => {
	test("メッセージの往復", () => {
		const hello: HelloCommand = {
			kind: "hello",
			protocol: CHILD_PROTOCOL_VERSION,
			cwd: "/tmp/session",
			watchdogFd: 5,
			hostFns: ["tool", "sh", "goal", "rlm"],
		};
		expect(roundTrip(hello)).toEqual(hello);

		const ready: ReadyReport = {
			kind: "ready",
			protocol: CHILD_PROTOCOL_VERSION,
			pid: 4242,
			hostFns: ["out", "print", "use", "tool"],
		};
		expect(roundTrip<ChildReport>(ready)).toEqual(ready);

		const cell: CellCommand = { kind: "cell", id: 7, code: "return 1 + 1;", cwd: "/tmp/session", timeout: 500 };
		expect(roundTrip(cell)).toEqual(cell);

		const report: CellReport = {
			kind: "cell",
			id: 7,
			result: { text: "value: 2", raw: "value: 2", isError: false, details: { truncated: false, truncatedChars: 0, value: "2" } },
			metrics,
		};
		expect(roundTrip(report)).toEqual(report);

		const request: SyncCallRequest = { kind: "call", id: 12, name: "sh", args: ["echo hi"] };
		expect(roundTrip(request)).toEqual(request);

		const value: SyncCallResponse = { kind: "value", id: 12, value: { output: "hi\n", exit_code: 0 } };
		expect(roundTrip(value)).toEqual(value);

		const thrown: SyncCallResponse = {
			kind: "throw",
			id: 12,
			error: { name: "UntransferableValueError", message: "関数を運べません" },
		};
		expect(roundTrip(thrown)).toEqual(thrown);

		const pending: SyncCallResponse = { kind: "pending", id: 12 };
		expect(roundTrip(pending)).toEqual(pending);

		const settle: SettleCommand = { kind: "settle", id: 12, ok: false, error: { name: "Error", message: "boom" } };
		expect(roundTrip(settle)).toEqual(settle);

		const interrupted = { kind: "interrupt", id: 7 } as const;
		expect(roundTrip(interrupted)).toEqual(interrupted);
	});

	test("フレームの途中まで読めたとき、続きの読み取りを要求する (1 フレームは 1 メッセージ)", () => {
		const message: CellCommand = { kind: "cell", id: 1, code: "return 1;", cwd: "/tmp" };
		const frame = encodeFrame(message);
		const decoder = new FrameDecoder<CellCommand>();
		// A pipe delivers bytes in arbitrary pieces: nothing comes out until the frame is whole.
		expect(decoder.push(frame.subarray(0, 2))).toEqual([]);
		expect(decoder.push(frame.subarray(2, frame.length - 1))).toEqual([]);
		expect(decoder.push(frame.subarray(frame.length - 1))).toEqual([message]);
		// The bytes of that message are gone: the next read starts a new message.
		const commands = new FrameDecoder<ChildCommand>();
		expect(commands.push(encodeFrame({ kind: "interrupt", id: 1 }))).toEqual([{ kind: "interrupt", id: 1 }]);
	});

	test("1 回の読み取りに複数のメッセージが収まるとき、順に 1 件ずつ取り出す", () => {
		const bytes = Buffer.concat([
			encodeFrame({ kind: "cell", id: 1, code: "return 1;", cwd: "/tmp" }),
			encodeFrame({ kind: "cell", id: 2, code: "return 2;", cwd: "/tmp" }),
		]);
		const decoder = new FrameDecoder<CellCommand>();
		const messages = decoder.push(bytes);
		expect(messages.map((message) => message.id)).toEqual([1, 2]);
	});

	test("プロトコル版数は親と子が同じ値を持つ", () => {
		expect(CHILD_PROTOCOL_VERSION).toBeGreaterThan(0);
		const hello: HelloCommand = { kind: "hello", protocol: CHILD_PROTOCOL_VERSION, cwd: "/tmp", watchdogFd: 5, hostFns: [] };
		expect(roundTrip(hello).protocol).toBe(CHILD_PROTOCOL_VERSION);
	});
});

describe("tsrepl 子プロセスに運べる値", () => {
	test("関数・クラスインスタンス・Symbol を引数に渡したときの判定", () => {
		class Point {
			readonly x = 1;
		}

		// 関数: 実行できるコードは JSON に載らない。
		expect(() => assertTransferable([() => 1], "tool() の引数")).toThrow(UntransferableValueError);
		expect(() => assertTransferable([{ command: "ls" }, () => {}], "sh() の引数")).toThrow(/関数/);

		// Symbol: 同じく運べない。
		expect(() => assertTransferable([Symbol("s")], "sh() の引数")).toThrow(/Symbol/);

		// クラスインスタンス: 构造函数が失われるため、素のデータでないと受け取れない。
		expect(() => assertTransferable([new Point()], "sh() の引数")).toThrow(/クラスインスタンス/);
		expect(() => assertTransferable([{ nested: { deep: new Point() } }], "tool() の引数")).toThrow(/クラスインスタンス/);

		// 未完了の Promise も待てない。
		const pending = new Promise(() => {});
		expect(() => assertTransferable([pending], "tool() の引数")).toThrow(/Promise/);
		const rejected = Promise.reject(new Error("boom"));
		rejected.catch(() => {});
		expect(() => assertTransferable([rejected], "tool() の引数")).toThrow(/Promise/);

		// 判定は運べない値の種類を指摘する (修正場所がわかるように)。
		let message = "";
		try {
			assertTransferable([() => 1], "tool() の引数");
		} catch (error) {
			message = (error as Error).message;
		}
		expect(message).toContain("tool() の引数");
		expect(message).toContain("関数");

		// JSON に載る値は受け付ける。セルが作った素のデータはそのまま親へ渡る。
		expect(() => assertTransferable([{ command: "ls", timeout: 5000 }, "text", 1, true, null], "tool() の引数")).not.toThrow();
		expect(() => assertTransferable([{ nested: [1, "two", { three: null }] }], "tool() の引数")).not.toThrow();
	});

	test("同じ値を戻り値にしようとしたときの判定", () => {
		// 同じ規則が親の戻り値にも使われる。関数を含む結果は運べない値の種類で失敗になる。
		expect(() => assertTransferable({ content: [{ type: "text", text: "ok" }] }, "bash() の結果")).not.toThrow();
		expect(() => assertTransferable({ content: [], details: { run: () => 1 } }, "bash() の結果")).toThrow(/関数/);
		expect(() => assertTransferable(new Date(), "goal() の戻り値")).toThrow(/クラスインスタンス/);

		// 載せられる値は往復する。載せられないものは上の判定で止まる。
		const response: SyncCallResponse = { kind: "value", id: 1, value: { a: 1, b: "two", c: [3] } };
		expect(roundTrip(response)).toEqual(response);
	});

	test("越えられない値の判定", () => {
		// 循環参照は JSON そのものが運べない。
		const cyclic: Record<string, unknown> = { name: "a" };
		cyclic.self = cyclic;
		expect(() => assertTransferable(cyclic, "tool() の引数")).toThrow(/循環参照/);

		// BigInt と Infinity は JSON の数に表れない。
		expect(() => assertTransferable([10n], "tool() の引数")).toThrow(/BigInt/);
		expect(() => assertTransferable([Number.POSITIVE_INFINITY], "tool() の引数")).toThrow(/JSON に表れない数値/);

		// 越えられない深さも同じ扱いで、越えた深さを指摘する。
		let deep: unknown = 0;
		for (let index = 0; index <= TRANSFER_MAX_DEPTH; index += 1) deep = { deep };
		let message = "";
		try {
			assertTransferable(deep, "tool() の引数");
		} catch (error) {
			message = (error as Error).message;
		}
		expect(message).toContain("深さ");
		expect(message).toContain(String(TRANSFER_MAX_DEPTH));

		// 限界そのものは通る。境界の内外で判定が分かれることを固定する。
		let atLimit: unknown = 0;
		for (let index = 0; index < TRANSFER_MAX_DEPTH; index += 1) atLimit = { atLimit };
		expect(() => assertTransferable(atLimit, "tool() の引数")).not.toThrow();
	});

	test("引数の `undefined` は枠として残り、値として戻る", () => {
		const request: SyncCallRequest = { kind: "call", id: 1, name: "goal", ...encodeArgs(["x", undefined, 0]) };
		// JSON has no undefined, so an explicit one crosses as null and the position list is what puts it back.
		const crossed = JSON.parse(JSON.stringify(request)) as SyncCallRequest;
		expect(crossed.args[1]).toBeNull();
		const args = decodeArgs(crossed);
		expect(args).toEqual(["x", undefined, 0]);
		expect(args.length).toBe(3);
		expect("1" in args).toBe(true);

		// An arity-0 call is the other half of the distinction `goal()` and `goal(undefined)` live on.
		const bare: SyncCallRequest = { kind: "call", id: 2, name: "goal", ...encodeArgs([]) };
		expect(bare.undefinedPaths).toBeUndefined();
		expect(decodeArgs(bare)).toEqual([]);
	});

	test("入れ子の `undefined` は位置を保つ", () => {
		// 実測で `{v: undefined, a: [undefined]}` が `{a: [null]}` になった経路 (d-verify2 C-1)。
		const request: SyncCallRequest = {
			kind: "call",
			id: 3,
			name: "tool",
			...encodeArgs([{ timeout: undefined, items: [undefined, 1] }, undefined]),
		};
		// JSON の側で実際に化けていることも固定する。化けていないなら位置一覧は要らないものになる。
		const crossed = JSON.parse(JSON.stringify(request)) as SyncCallRequest;
		const crossedFirst = crossed.args[0] as { items: unknown[] } & Record<string, unknown>;
		expect("timeout" in crossedFirst).toBe(false);
		expect(crossedFirst.items[0]).toBeNull();
		expect(crossed.args[1]).toBeNull();

		const args = decodeArgs(crossed) as [Record<string, unknown>, unknown];
		expect("timeout" in args[0]).toBe(true);
		expect(args[0].timeout).toBeUndefined();
		const items = args[0].items as unknown[];
		expect(items.length).toBe(2);
		expect("0" in items).toBe(true);
		expect(items[0]).toBeUndefined();
		expect(items[1]).toBe(1);
		expect(args.length).toBe(2);
		expect("1" in args).toBe(true);
		expect(args[1]).toBeUndefined();

		// 入れ子に `undefined` が無い値は、位置一覧を添えない。
		expect(encodeArgs([{ timeout: 500 }, "text"]).undefinedPaths).toBeUndefined();
	});

	test("親から子へ返す値も入れ子の `undefined` を保つ", () => {
		const response: SyncCallResponse = {
			kind: "value",
			id: 4,
			...carryValue({ details: { run: undefined }, list: [undefined, 2] }),
		};
		const crossed = JSON.parse(JSON.stringify(response)) as SyncCallResponse;
		expect("run" in ((crossed as { value: { details: object } }).value as { details: object })).toBe(false);
		const value = readCarriedValue<{ details: Record<string, unknown>; list: unknown[] }>(
			crossed as unknown as CarriedValue,
		);
		expect("run" in value.details).toBe(true);
		expect(value.details.run).toBeUndefined();
		expect("0" in value.list).toBe(true);
		expect(value.list[0]).toBeUndefined();
		expect(value.list[1]).toBe(2);

		// 同じ往復を settle メッセージでも固定する (Promise を返すホスト関数の答えはこのメッセージで届く)。
		const settle: SettleCommand = { kind: "settle", id: 5, ok: true, ...carryValue({ a: undefined }) };
		const settled = JSON.parse(JSON.stringify(settle)) as SettleCommand;
		expect("a" in (settled.value as object)).toBe(false);
		const readValue = readCarriedValue<Record<string, unknown>>(settled);
		expect("a" in readValue).toBe(true);
		expect(readValue.a).toBeUndefined();
	});
});
