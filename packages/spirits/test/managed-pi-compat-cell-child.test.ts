/**
 * The cell-child observations' judgements, without a Pi.
 *
 * The runner measures these against a real host, and a run of it takes minutes. What the judgements do
 * with a measurement — which observation is a pass, which is a failure, and which is a missing number —
 * is a function of the recorded facts alone, so it is checked here against hand-written records.
 */

import { expect, test } from "bun:test";
import {
	cellAnswerSpans,
	cellValueText,
	classifyChildObservations,
	classifyCutOffCell,
	classifyEscapedFailure,
	classifyOrphan,
	classifyProjectFiles,
	CUT_OFF_MARKERS,
	ESCAPED_FAILURE_MARKERS,
	numberFromCellText,
	observedCells,
	parseProjectProbe,
	toolResultText,
} from "../../../scripts/managed-pi-compat/cell-child.ts";

/** A `tool_execution_end` record for a tsrepl cell, as the RPC stream carries it. */
function cellRecord(text: string, isError: boolean): Record<string, unknown> {
	return {
		type: "tool_execution_end",
		toolName: "tsrepl",
		isError,
		result: { content: [{ type: "text", text }] },
	};
}

const escapedText = `${ESCAPED_FAILURE_MARKERS[0]}: captured outside the cell\ncause: Error: ${ESCAPED_FAILURE_MARKERS[1]} spawn`;
const lostText = `${CUT_OFF_MARKERS[0]}: the cell outlived its process\n状態: 子プロセスの終了 (シグナル ${CUT_OFF_MARKERS[1]})`;

/** The three cells of the cut-off script: a pid, the unstoppable cell, and a pid again. */
function cutOffCells(before: number, after: number, cut = lostText): Record<string, unknown>[] {
	return [
		cellRecord(`[value]\n"${before}"`, false),
		cellRecord(cut, true),
		cellRecord(`[value]\n"alive:${after}"`, false),
	];
}

test("an escaped spawn failure passes only with its follow-up cell and no new crash record", () => {
	const cells = observedCells([cellRecord(escapedText, true), cellRecord("[value]\nalive:42", false)]);
	expect(classifyEscapedFailure(cells, 0, 0).holds).toBe(true);

	// A cell that reported its own ENOENT is not an escaped failure.
	expect(classifyEscapedFailure(observedCells([cellRecord("ENOENT but caught", true)]), 0, 0).holds).toBe(false);
	// A session that ended with the failure is the bug the item exists to catch.
	expect(classifyEscapedFailure(observedCells([cellRecord(escapedText, true)]), 0, 0).holds).toBe(false);
	// A host that took the failure down with it recorded a crash.
	expect(classifyEscapedFailure(cells, 0, 1).holds).toBe(false);
	// A follow-up cell that failed is a host that did not survive.
	expect(classifyEscapedFailure(observedCells([cellRecord(escapedText, true), cellRecord("nope", true)]), 0, 0).holds).toBe(false);
});

test("a cut-off cell passes only when its state is lost and its replacement ran once", () => {
	const cells = observedCells(cutOffCells(4242, 4343));
	expect(classifyCutOffCell(cells, 3, { before: 4242, after: 4343 }).holds).toBe(true);

	// A cell cut short by its own timer keeps its child: no signal, and the state is still there.
	expect(
		classifyCutOffCell(
			observedCells(cutOffCells(4242, 4343, "TimeoutError: 実行が 1500ms を超えたため打ち切りました。")),
			3,
			{ before: 4242, after: 4343 },
		).holds,
	).toBe(false);
	// The same pid on both sides is a child that survived, which is the thing the item says cannot happen.
	expect(classifyCutOffCell(observedCells(cutOffCells(4242, 4242)), 3, { before: 4242, after: 4242 }).holds).toBe(false);
	// A pid that could not be read is not evidence of a new child either.
	expect(classifyCutOffCell(observedCells(cutOffCells(4242, 4343)), 3, { before: null, after: 4343 }).holds).toBe(false);
	// A call that started four times for three results ran a lost cell again.
	expect(classifyCutOffCell(cells, 4, { before: 4242, after: 4343 }).holds).toBe(false);
	// A session that ended before the third cell never showed a replacement child.
	expect(classifyCutOffCell(observedCells(cutOffCells(4242, 4343).slice(0, 2)), 2, { before: 4242, after: null }).holds).toBe(
		false,
	);
	expect(classifyCutOffCell([], 0, { before: null, after: null }).holds).toBe(false);
});

test("an orphan is judged by the clock, and a pid that never went away fails", () => {
	expect(classifyOrphan(4242, 4, 5_000).holds).toBe(true);
	expect(classifyOrphan(4242, 6_000, 5_000).holds).toBe(false);
	expect(classifyOrphan(4242, null, 5_000).holds).toBe(false);
	// A cell that did not report a usable pid proves nothing about the child.
	expect(classifyOrphan(Number.NaN, 3, 5_000).holds).toBe(false);
});

test("the project probe fails on either half of the leak", () => {
	expect(classifyProjectFiles("unset", false).holds).toBe(true);
	expect(classifyProjectFiles("from-dotenv", false).holds).toBe(false);
	expect(classifyProjectFiles("unset", true).holds).toBe(false);
});

test("the child observations fail only on a number that could not be read", () => {
	expect(
		classifyChildObservations({
			firstAnswerMs: 36,
			warmAnswerMs: 1,
			rssBytes: 20_000_000,
			childBodyBytes: 42_052,
		}).holds,
	).toBe(true);
	// A surprising value is still an observation: a slow start-up is a fact, not a build failure.
	expect(
		classifyChildObservations({ firstAnswerMs: 9_999_999, warmAnswerMs: 1, rssBytes: 1, childBodyBytes: 0 }).holds,
	).toBe(true);
	expect(
		classifyChildObservations({ firstAnswerMs: null, warmAnswerMs: 1, rssBytes: 1, childBodyBytes: 1 }).holds,
	).toBe(false);
	// The warm span is a number the item exists to record: a session that answered once read nothing warm.
	expect(
		classifyChildObservations({ firstAnswerMs: 20, warmAnswerMs: null, rssBytes: 1, childBodyBytes: 1 }).holds,
	).toBe(false);
});

test("a tool result reads as one string, the same way for every judgement", () => {
	// Two text parts stay two lines, and a non-text part carries nothing.
	expect(toolResultText({ content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] })).toBe(
		"a\nb",
	);
	expect(toolResultText({ content: "not a list" })).toBe("");
	expect(toolResultText(undefined)).toBe("");
	expect(toolResultText(null)).toBe("");
});

test("a cell's answer is read through the result formatter's own shape", () => {
	// A returned string arrives JSON-quoted under the formatter's heading.
	expect(cellValueText('[value]\n"{\\"env\\":\\"unset\\"}"')).toBe('"{\\"env\\":\\"unset\\"}"');
	expect(numberFromCellText('[value]\n"2598038"')).toBe(2598038);
	expect(numberFromCellText("[value]\n12345")).toBe(12345);
	expect(numberFromCellText("[error]\nnothing")).toBe(null);

	const report = parseProjectProbe(
		'[value]\n"{\\"env\\":\\"unset\\",\\"ownPreloadMarker\\":false,\\"markers\\":[],\\"ownPid\\":7,\\"cwd\\":\\"/tmp/p\\",\\"sawProjectEnvFile\\":true}"',
	);
	expect(report?.env).toBe("unset");
	expect(report?.sawProjectEnvFile).toBe(true);
	expect(report?.cwd).toBe("/tmp/p");
	// An answer that is not the report is not a report.
	expect(parseProjectProbe("[value]\n42")).toBe(null);
});

test("cell spans pair a start and an end by call id", () => {
	const spans = cellAnswerSpans([
		{ type: "tool_execution_start", toolName: "tsrepl", toolCallId: "a", at: 100 },
		{ type: "tool_execution_end", toolName: "bash", toolCallId: "x", at: 120 },
		{ type: "tool_execution_end", toolName: "tsrepl", toolCallId: "a", at: 160 },
		{ type: "tool_execution_start", toolName: "tsrepl", toolCallId: "b", at: 200 },
	]);
	expect(spans).toEqual([60]);
});
