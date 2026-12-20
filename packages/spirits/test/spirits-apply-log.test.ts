/**
 * The progress log: one append-only JSON-lines file per change.
 *
 * The cases are the ones the format exists for. A line appended after a truncated tail must not join it;
 * a read must rebuild the newest instruction and summaries whatever the last line happened to be; a path
 * that is a link is refused rather than written through; and one unparseable line costs one entry, never
 * the file (design Decision 4).
 */

import { expect, test } from "bun:test";
import { appendFile, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { APPLY_LOG_FILE_NAME, APPLY_SUMMARY_ITEM_MAX_CHARS } from "../src/constants.ts";
import { appendRegularFileLine } from "../src/shared/regular-file.ts";
import { applyLogPath, capItem, instructionsLine, readApplyLog, readChunkReport } from "../src/commands/apply-log.ts";

const dirs: string[] = [];
async function changeDir(): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), "spirits-apply-log-"));
	dirs.push(dir);
	return dir;
}

/** One chunk line, spelled the way `run.ts` writes it. */
function chunkLine(group: string, extra: Record<string, unknown> = {}): string {
	return JSON.stringify({ kind: "chunk", change: "add-example", group, tasks: [`${group}.1`], ts: 1 });
}

test("the log lives in the change directory under its own name", async () => {
	expect(applyLogPath("/changes/add-one")).toBe(path.join("/changes/add-one", APPLY_LOG_FILE_NAME));
});

test("appends land on their own lines, including after a tail that stopped mid-line", async () => {
	const dir = await changeDir();
	const file = applyLogPath(dir);
	expect(await appendRegularFileLine(file, chunkLine("1"))).toBe(true);
	// A run killed inside an earlier write leaves no separator; the next append must not weld itself on.
	await appendFile(file, '{"kind":"chunk","change":"add-example","gro');
	expect(await appendRegularFileLine(file, chunkLine("2"))).toBe(true);

	const lines = (await readFile(file, "utf8")).trimEnd().split("\n");
	// The broken head stays exactly as broken, and the new line is its own element.
	expect(lines).toHaveLength(3);
	expect(lines[1]).toBe('{"kind":"chunk","change":"add-example","gro');
	expect(JSON.parse(lines[2] ?? "")).toEqual({ kind: "chunk", change: "add-example", group: "2", tasks: ["2.1"], ts: 1 });

	// The read skips the broken middle and keeps both readable entries; a bad line in the middle is not a
	// broken tail, which is only ever the last one.
	const state = await readApplyLog(dir);
	expect(state.chunks.map((entry) => entry.group)).toEqual(["1", "2"]);
	expect(state.tailBroken).toBe(false);
});

test("a broken tail is reported, and the readable lines before it still stand", async () => {
	const dir = await changeDir();
	await writeFile(applyLogPath(dir), `${chunkLine("1")}\n{"kind":"chun`, "utf8");
	const state = await readApplyLog(dir);
	expect(state.tailBroken).toBe(true);
	expect(state.chunks.map((entry) => entry.group)).toEqual(["1"]);
});

test("an absent log reads as no history, not as a broken one", async () => {
	const state = await readApplyLog(await changeDir());
	expect(state).toEqual({ chunks: [], tailBroken: false, extraInstructions: undefined });
});

test("rows with invalid known field types are skipped before defaults are applied", async () => {
	const dir = await changeDir();
	const invalid = [
		{ kind: "chunk", change: "add-example", group: 42, files: ["bad.ts"], ts: 1 },
		{ kind: 42, change: "add-example", group: "2", ts: 1 },
		{ kind: "chunk", change: "add-example", group: "2", ts: "1" },
		{ kind: "chunk", change: "add-example", groupHeading: 42, ts: 1 },
		{ kind: "chunk", change: "add-example", tasks: [42], ts: 1 },
		{ kind: "chunk", change: "add-example", open: [42], ts: 1 },
		{ kind: "chunk", change: "add-example", blocked: [{}], ts: 1 },
		{ kind: "instructions", change: "add-example", extraInstructions: 42, ts: 1 },
	].map((row) => JSON.stringify(row));
	await writeFile(applyLogPath(dir), `${[...invalid, chunkLine("1")].join("\n")}\n`, "utf8");

	const state = await readApplyLog(dir);
	expect(state.chunks.map((entry) => entry.group)).toEqual(["1"]);
	expect(state.extraInstructions).toBeUndefined();
	expect(state.tailBroken).toBe(false);
});

test("a symlinked log path is refused and its target is left alone", async () => {
	const dir = await changeDir();
	const elsewhere = path.join(dir, "elsewhere.jsonl");
	await writeFile(elsewhere, "someone else's line\n", "utf8");
	await symlink(elsewhere, applyLogPath(dir));

	expect(await appendRegularFileLine(applyLogPath(dir), chunkLine("1"))).toBe(false);
	expect(await readFile(elsewhere, "utf8")).toBe("someone else's line\n");

	// A directory where the file belongs is refused for the same reason: nothing was written.
	const asDir = await changeDir();
	await mkdir(path.join(asDir, APPLY_LOG_FILE_NAME));
	expect(await appendRegularFileLine(applyLogPath(asDir), chunkLine("1"))).toBe(false);
});

// spec 進行ログ 1 ファイル / 最終行の種類と独立に: the instruction is inherited from wherever it sits, and
// a newer one replaces an older one no matter what was appended in between.
test("the newest instruction is found wherever it sits, and a later one replaces it", async () => {
	const dir = await changeDir();
	const file = applyLogPath(dir);
	await appendRegularFileLine(file, chunkLine("1"));
	await appendRegularFileLine(file, JSON.stringify(instructionsLine("add-example", "テストは後に回す", 2)));
	await appendRegularFileLine(file, chunkLine("2"));
	expect((await readApplyLog(dir)).extraInstructions).toBe("テストは後に回す");

	await appendRegularFileLine(file, JSON.stringify(instructionsLine("add-example", "いや、先にテストを書く", 3)));
	const state = await readApplyLog(dir);
	expect(state.extraInstructions).toBe("いや、先にテストを書く");
	// The chunk lines survive in order: an instruction line is not a chunk and does not displace one.
	expect(state.chunks.map((entry) => entry.group)).toEqual(["1", "2"]);
});

test("summaries are per item and cut at the limit", async () => {
	const long = "あ".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 50);
	expect(capItem(long)).toHaveLength(APPLY_SUMMARY_ITEM_MAX_CHARS);
	expect(capItem("短い行")).toBe("短い行");
});

// ---------------------------------------------------------------------------
// Reading a chunk's final message: its four blocks and its report lines
// ---------------------------------------------------------------------------

const FINAL_MESSAGE = [
	"実装しました。",
	"",
	"### Decisions",
	"- 節は 1 ファイルから出す",
	"",
	"### Deviations from design",
	"なし",
	"",
	"### Interfaces for later chunks",
	"- `commands/apply-run.ts` の createApplyOrchestrator",
	"5.5 BLOCKED ON 6.3",
	"",
	"### Remaining issues",
	"7.2 が未実行",
	"7.2 BLOCKED この節の読み直しを書いていない",
].join("\n");

test("the four headings become the four summary parts, and both report forms are read", () => {
	const report = readChunkReport(FINAL_MESSAGE);
	expect(report.summary.decisions).toBe("- 節は 1 ファイルから出す");
	expect(report.summary.deviations).toBe("なし");
	expect(report.summary.interfaces).toContain("createApplyOrchestrator");
	// A report line under a heading belongs to that block as well as to the report list.
	expect(report.summary.leftovers).toContain("7.2 BLOCKED");
	expect(report.blocked).toEqual([
		{ label: "5.5", kind: "依存", ref: "6.3" },
		{ label: "7.2", kind: "理由", text: "この節の読み直しを書いていない" },
	]);
});

test("summary headings keep their full text when the report is read for the log", () => {
	const long = "あ".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 50);
	const report = readChunkReport(
		[
			"### Decisions",
			long,
			"### Deviations from design",
			long,
			"### Interfaces for later chunks",
			long,
			"### Remaining issues",
			long,
		].join("\n"),
	);
	expect(report.summary).toEqual({ decisions: long, deviations: long, interfaces: long, leftovers: long });
});

test("an unknown heading opens nothing, and text before the first heading is not a summary", () => {
	const report = readChunkReport(["前文", "", "## 雑談", "- 節とは関係ない", "9.9 BLOCKED ON 9.8"].join("\n"));
	expect(report.summary).toEqual({ decisions: "", deviations: "", interfaces: "", leftovers: "" });
	// The stop line is still a report: its label and words are what the loop reads, not its position.
	expect(report.blocked).toEqual([{ label: "9.9", kind: "依存", ref: "9.8" }]);
});

test("a reason behind the stop word is capped like any other item", () => {
	const long = "う".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 20);
	const report = readChunkReport(`### Remaining issues\n5.1 BLOCKED ${long}`);
	expect(report.blocked[0]?.text).toHaveLength(APPLY_SUMMARY_ITEM_MAX_CHARS);
});

// The two forms and nothing else: a label with no stop word is prose, and a stop line with no label after
// it is somebody quoting the rule (design Decision 6).
test("a line that is not one of the two forms is not a report", () => {
	for (const line of ["BLOCKED something", "5.5 何か", "5.5", "5.5 BLOCKED", "- 5.5 BLOCKED ON 6.3"]) {
		expect(readChunkReport(`### Remaining issues\n${line}`).blocked).toEqual([]);
	}
});

test("no message at all is an empty summary and no report", () => {
	expect(readChunkReport(undefined)).toEqual({
		summary: { decisions: "", deviations: "", interfaces: "", leftovers: "" },
		blocked: [],
	});
});
