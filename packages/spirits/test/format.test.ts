import { expect, test } from "bun:test";
import {
	appendNotice,
	applyOutputLimit,
	formatCapturedFailure,
	formatFailure,
	formatLateNotice,
	formatRuntimeError,
	formatSuccess,
	OUTPUT_HEAD,
	OUTPUT_LIMIT,
	OUTPUT_TAIL,
} from "../src/repl/format.ts";
import { Repl } from "../src/repl/cell.ts";
import { createBuiltinHostFns } from "../src/repl/hostfns.ts";
import { HostFnRegistry } from "../src/repl/registry.ts";
import { makeToolContext } from "./support.ts";

test("result layout", () => {
	const result = formatSuccess("a 1", 42);
	expect(result.isError).toBe(false);
	expect(result.text).toBe("[printed]\na 1\n\n[value]\n42");
	expect(result.details.printed).toBe("a 1");
	expect(result.details.value).toBe("42");
	expect(result.details.truncated).toBe(false);

	const valueOnly = formatSuccess("", 42);
	expect(valueOnly.text).toBe("[value]\n42");

	const printedOnly = formatSuccess("a 1", undefined);
	expect(printedOnly.text).toBe("[printed]\na 1");

	const empty = formatSuccess("", undefined);
	expect(empty.text).toBe("(no output)");
	expect(empty.details.printed).toBeUndefined();
	expect(empty.details.value).toBeUndefined();
});

test("truncate exact limit", () => {
	const exact = "x".repeat(OUTPUT_LIMIT);
	const result = applyOutputLimit(exact);
	expect(result.truncated).toBe(false);
	expect(result.truncatedChars).toBe(0);
	expect(result.text).toBe(exact);
});

test("truncate over limit", () => {
	const result = applyOutputLimit("x".repeat(63200));
	expect(result.truncated).toBe(true);
	expect(result.truncatedChars).toBe(12000);
	expect(result.text.startsWith("x".repeat(OUTPUT_HEAD))).toBe(true);
	expect(result.text.endsWith("x".repeat(OUTPUT_TAIL))).toBe(true);
	expect(result.text).toContain("12000");
});

test("truncate keeps head and tail ratio", () => {
	expect(applyOutputLimit("x".repeat(OUTPUT_LIMIT)).truncated).toBe(false);

	const over = applyOutputLimit("x".repeat(OUTPUT_LIMIT + 1));
	expect(over.truncated).toBe(true);
	expect(over.truncatedChars).toBe(1);
	expect(over.text.startsWith("x".repeat(OUTPUT_HEAD))).toBe(true);
	expect(over.text.endsWith("x".repeat(OUTPUT_TAIL))).toBe(true);
	expect(OUTPUT_HEAD + OUTPUT_TAIL).toBe(51200);
});

test("truncate error", () => {
	const result = formatFailure("e".repeat(120000));
	expect(result.isError).toBe(true);
	expect(result.details.truncated).toBe(true);
	expect(result.details.truncatedChars).toBe("[error]\n".length + 120000 - OUTPUT_LIMIT);
	expect(result.text).toContain("characters truncated");
	expect(result.raw).toBe(`[error]\n${"e".repeat(120000)}`);
});

test("runtime error excerpt", () => {
	const convertedCode = "(async () => {\n  const o = null;\n  return o.x;\n})();\n";
	const error = {
		name: "TypeError",
		message: "null is not an object (evaluating 'o.x')",
		stack: [
			"TypeError: null is not an object (evaluating 'o.x')",
			"    at <anonymous> (tsrepl-cell.js:3:11)",
			"    at tsrepl-cell.js:4:3",
			"    at runInContext (unknown)",
		].join("\n"),
	};
	const text = formatRuntimeError(error, convertedCode);
	expect(text).toContain("TypeError");
	expect(text).toContain("行: 2");
	expect(text).toContain("return o.x");
	expect(text).toContain("提案:");
});

test("host frames removed", () => {
	const convertedCode = "(async () => {\n  return missing;\n})();\n";
	const error = {
		name: "ReferenceError",
		message: "missing is not defined",
		stack: [
			"ReferenceError: missing is not defined",
			"    at <anonymous> (tsrepl-cell.js:2:10)",
			"    at runCell (/home/betiz/project/spirits/packages/spirits/src/repl/cell.ts:42:5)",
			"    at /home/betiz/project/spirits/packages/spirits/test/cell.test.ts:10:2",
		].join("\n"),
	};
	const text = formatRuntimeError(error, convertedCode);
	expect(text).not.toContain("packages/spirits/src");
	expect(text).not.toContain("cell.test.ts");
	expect(text).toContain("globalThis.missing");
});

// spec "未提供のホストグローバルへの参照の提案": `process` / `Bun` / `require` は代入では取り戻せない。
test("未提供のホストグローバルは use() を提案する", () => {
	const convertedCode = "(async () => {\n  return 1;\n})();\n";
	const reference = (name: string) => ({
		name: "ReferenceError",
		message: `${name} is not defined`,
		stack: `ReferenceError: ${name} is not defined\n    at <anonymous> (tsrepl-cell.js:2:3)`,
	});

	const processText = formatRuntimeError(reference("process"), convertedCode);
	expect(processText).toContain("process");
	expect(processText).toContain('use("node:');
	expect(processText).not.toContain("globalThis.process =");

	const bunText = formatRuntimeError(reference("Bun"), convertedCode);
	expect(bunText).toContain('use("node:');
	expect(bunText).toContain("sh(");
	expect(bunText).toContain("ルートのセッション");
	expect(bunText).not.toContain("globalThis.Bun =");

	const requireText = formatRuntimeError(reference("require"), convertedCode);
	expect(requireText).toContain('await use("node:');
	expect(requireText).not.toContain("globalThis.require =");
});

// 差し戻し C-3: 専用提案は vm が投けた形だけ。メッセージに文字列として含まれるだけでは出さない。
test("未提供の提案はエラー種別と識別子全体で照合する", () => {
	const convertedCode = "(async () => {\n  return 1;\n})();\n";
	const suggestion = (error: { name: string; message: string }): string =>
		formatRuntimeError({ ...error, stack: "" }, convertedCode).split("提案: ")[1] ?? "";

	// 設定エラーが同じ語を言っていても `use("node:process")` にはしない。
	const configuration = suggestion({
		name: "Error",
		message: "process is not defined by this configuration",
	});
	expect(configuration).not.toContain('use("node:');

	// `$process` は `process` ではない。
	const dollar = suggestion({ name: "ReferenceError", message: "$process is not defined" });
	expect(dollar).not.toContain('use("node:');
	expect(dollar).toContain("$process");

	// 実セルの `require("fs")` は TypeError になる。この形は専用提案の対象のまま。
	const called = suggestion({
		name: "TypeError",
		message: `require is not a function. (In 'require("fs")', 'require' is undefined)`,
	});
	expect(called).toContain('await use("node:');

	// 別の型エラーが語を/includes していても出さない。
	const other = suggestion({
		name: "TypeError",
		message: "Cannot read properties of undefined (reading 'process is not defined')",
	});
	expect(other).not.toContain('use("node:');
});

test("それ以外の未定義の識別子は globalThis への代入を勧める", () => {
	const text = formatRuntimeError(
		{
			name: "ReferenceError",
			message: "notDefinedAnywhere is not defined",
			stack: "ReferenceError: notDefinedAnywhere is not defined\n    at <anonymous> (tsrepl-cell.js:2:3)",
		},
		"(async () => {\n  return 1;\n})();\n",
	);
	expect(text).toContain("globalThis.notDefinedAnywhere =");
});

test("console suggestion", () => {
	const convertedCode = "(async () => {\n  console.log(\"x\");\n})();\n";
	const error = {
		name: "ReferenceError",
		message: "console is not defined",
		stack: "ReferenceError: console is not defined\n    at <anonymous> (tsrepl-cell.js:2:3)",
	};
	const text = formatRuntimeError(error, convertedCode);
	expect(text).toContain("ReferenceError");
	expect(text).toContain("print");
});

test("circular value", () => {
	const value: Record<string, unknown> = { n: 1 };
	value.self = value;
	const result = formatSuccess("", value);
	expect(result.isError).toBe(false);
	expect(result.details.value).toContain("n");
	expect(result.details.value).toContain("[Circular]");
});

test("cell output truncation", async () => {
	const repl = new Repl(new HostFnRegistry(createBuiltinHostFns()), {
		writeOutput: async () => "/tmp/spirits-tsrepl-format-test.txt",
	});
	const result = await repl.run({ code: 'print("x".repeat(120000))' }, makeToolContext());
	expect(result.isError).toBe(false);
	expect(result.details.truncated).toBe(true);
	expect(result.details.truncatedChars).toBeGreaterThan(0);
	expect(result.text).toContain("characters truncated");
	expect(result.text).toContain("/tmp/spirits-tsrepl-format-test.txt");
});

// A captured failure is the one error the cell did not throw. The text has to say which kind arrived and that
// the wait was cut short to notice it, without carrying the failure's own message into a form the model has
// to act on.
test("捕捉の文案に種別と reset: true が入る", () => {
	const uncaught = formatCapturedFailure("uncaught", new TypeError("boom"));
	expect(uncaught).toContain("CapturedError");
	expect(uncaught).toContain("uncaughtException");
	expect(uncaught).toContain("TypeError: boom");
	expect(uncaught).toContain("`reset: true`");
	expect(uncaught).toContain("待機を待てずに");

	const rejection = formatCapturedFailure("rejection", new Error("nope"));
	expect(rejection).toContain("unhandledRejection");
	expect(rejection).not.toContain("uncaughtException");
});

test("注記は種別と発生元だけを 1 行で返す", () => {
	const notice = formatLateNotice([
		{ kind: "uncaught", phase: "late", attributed: true, count: 1 },
		{ kind: "rejection", phase: "late", attributed: false, count: 1 },
	]);
	expect(notice).toContain("[late]");
	expect(notice).toContain("発生元: 以前のセル");
	expect(notice).toContain("発生元不明");
	expect(notice.split("\n")).toHaveLength(1);
});

test("同じグループの後着が複数でも注記は 1 行で件数付き", () => {
	// A cell that keeps throwing adds to its group's count instead of adding notice lines (design D1): the
	// count is part of the fact that the failures happened and says nothing new about their source.
	const notice = formatLateNotice([{ kind: "uncaught", phase: "late", attributed: true, count: 2 }]);
	expect(notice).toContain("uncaughtException(発生元: 以前のセル) x2");
	expect(notice.split("\n")).toHaveLength(1);
	// One failure in a group carries no count: its wording is the one it has always been (design D4).
	const single = formatLateNotice([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]);
	expect(single).not.toContain(" x");
});

test("注記は発生元を特定できない失敗で発生元を断定しない", () => {
	// A rejection raised by the cell that carries the notice is the case the notice cannot place: calling it
	// another cell's would be the one claim the child never proved (d-verify3 C-3).
	const notice = formatLateNotice([{ kind: "rejection", phase: "running", attributed: false, count: 1 }]);
	expect(notice).toContain("unhandledRejection");
	expect(notice).toContain("発生元不明");
	expect(notice).not.toContain("前のセル");
});

test("捕捉の error の文案に保留中の後着が載る", () => {
	// A cell that failed on its own capture is still the destination of a notice the child was holding
	// (d-verify3 C-2): the two failures belong to different cells, so carrying both repeats nothing.
	const failure = formatFailure(formatCapturedFailure("uncaught", new Error("own-failure")));
	const withNotice = appendNotice(
		failure,
		formatLateNotice([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]),
	);
	expect(withNotice.isError).toBe(true);
	expect(withNotice.raw).toContain("CapturedError");
	expect(withNotice.raw).toContain("own-failure");
	expect(withNotice.raw).toContain("[late]");
	// The notice comes after the cell's own error text and replaces nothing in it.
	expect(withNotice.raw.indexOf("CapturedError")).toBeLessThan(withNotice.raw.indexOf("[late]"));
	expect(withNotice.details.error).toBe(failure.details.error);
});

test("捕捉の文案と注記に実装ファイルのパスとスタックフレームが出ない", () => {
	const text = formatCapturedFailure("uncaught", new Error("deep"));
	expect(text).not.toMatch(/\S+\.ts:\d+/);
	expect(text).not.toMatch(/at \S+ \(/);
	expect(text).not.toContain("node_modules");
	// The notice is the one place a failure the cell never saw could be described. It describes the kind.
	const notice = formatLateNotice([{ kind: "uncaught", phase: "late", attributed: true, count: 1 }]);
	expect(notice).not.toContain("deep");
	expect(notice).not.toMatch(/at \S+ \(/);
});

test("注記を足した結果はセル自身の記録を変えない", () => {
	const result = formatSuccess("printed line", { a: 1 });
	const withNotice = appendNotice(result, "[late] 何か検出した");
	expect(withNotice.raw).toContain("[late]");
	expect(withNotice.raw.startsWith(result.raw)).toBe(true);
	// The measurement of the cell is the cell's own: the notice is not output the cell printed.
	expect(withNotice.details.value).toBe(result.details.value);
	expect(withNotice.details.truncated).toBe(false);
	expect(withNotice.isError).toBe(result.isError);
});
