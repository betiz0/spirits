/**
 * The failure-pattern store module: the two line forms, the merge, the selection, and the sections.
 *
 * The storage rules are the ones the spec fixes to the letter (spec `failure-patterns`): a broken row
 * drops without stopping its neighbours, an existing row of the same name keeps its avoidance and its
 * stages while only the change set and the date move, the same change never raises the count, every
 * other line stays byte-identical, and the supply picks the newest ten of a stage before taking at most
 * five of those by count. The report reading is gated twice before it parses anything: the `- Mode:`
 * value in the header alone decides re-verification, and only the real `### Failure Patterns` section
 * outside a fence carries lines — a template copy of that heading and its rows quotes nothing (spec
 * 模板引用の見出しと行は記録しない).
 */

import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FAIL_PATTERN_STEP_HEADING } from "../src/constants.ts";
import {
	buildFailurePatternNamesSection,
	buildFailurePatternSection,
	mergeFailurePatterns,
	parseStoredFailurePatterns,
	readFailurePatterns,
	readReportedFailurePatterns,
	selectFailurePatterns,
	type FailurePatternStage,
	type ReportedFailurePattern,
	type StoredFailurePattern,
} from "../src/shared/failure-patterns.ts";

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** A stored pattern with a generated avoidance. */
function stored(name: string, stages: readonly FailurePatternStage[], changes: readonly string[], date: string): StoredFailurePattern {
	return { name, stages, avoidance: `${name} を次に避ける文`, changes, date };
}

/** A reported line: the stored row without changes and date, holding a previous report ID. */
function reported(name: string, stages: readonly FailurePatternStage[]): ReportedFailurePattern {
	return { name, stages, avoidance: `${name} を次に避ける文`, previousReportId: "d-verify1.md" };
}

// --- storage parsing (spec 保管ファイルの形式と読み取り) -----------------------------------------

const SEED_LIKE = [
	"# 失敗の型",
	"",
	"CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html | 2026-12-17",
	"画面に出す外部由来の文字列 | propose, review, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-openspec-bootstrap | 2026-12-17",
].join("\n");

test("a broken storage line drops and its neighbours survive", () => {
	const text = [
		SEED_LIKE,
		// A note without the separator, wrong field counts, an unknown stage, a bad date, an empty part.
		"人間が書いた注意書き",
		"短い | propose | 避け方 | 2026-12-17",
		"長い | propose | 避け方 | changes | 2026-12-17 | 余分",
		"工程違い | proposal | 避け方 | changes | 2026-12-17",
		"日付_bad | apply | 避け方 | changes | 2026/12/17",
		"| apply | 避け方 | changes | 2026-12-17",
		"change 名が空 | apply | 避け方 |  | 2026-12-17",
	].join("\n");
	const patterns = parseStoredFailurePatterns(text);
	expect(patterns.map((pattern) => pattern.name)).toEqual(["CRLF の改行", "画面に出す外部由来の文字列"]);
	const first = patterns[0]!;
	expect(first.stages).toEqual(["propose", "review", "apply"]);
	expect(first.changes).toEqual(["add-intent-edit-html", "add-review-html"]);
	// Counting is the change-name list's length (spec 回数は change 名の数).
	expect(first.changes.length).toBe(2);
	expect(first.date).toBe("2026-12-17");
});

test("a duplicated change name counts once", () => {
	const patterns = parseStoredFailurePatterns("dup | apply | 避け方 | c1, c1, c2 | 2026-12-17");
	expect(patterns.length).toBe(1);
	expect(patterns[0]!.changes).toEqual(["c1", "c2"]);
});

test("CRLF storage parses like the LF one", () => {
	const patterns = parseStoredFailurePatterns(`${SEED_LIKE.split("\n").join("\r\n")}\r\n`);
	expect(patterns.map((pattern) => pattern.name)).toEqual(["CRLF の改行", "画面に出す外部由来の文字列"]);
});

// --- reading the store (spec ファイルが無ければ空) ---------------------------------------------

test("an absent, a directory, and a linked store all read as empty", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-failure-patterns-"));
	dirs.push(root);

	// Absent: no `openspec/` at all.
	expect(await readFailurePatterns(root)).toEqual([]);

	await mkdir(path.join(root, "openspec"));
	// A directory standing at the store path.
	await mkdir(path.join(root, "openspec", "failure-patterns.md"));
	expect(await readFailurePatterns(root)).toEqual([]);

	// A real store moved aside and replaced by a link: the supply side reads nothing through it.
	const real = path.join(root, "real-store.md");
	await writeFile(real, SEED_LIKE, "utf8");
	await rm(path.join(root, "openspec", "failure-patterns.md"), { recursive: true });
	await symlink(real, path.join(root, "openspec", "failure-patterns.md"));
	expect(await readFailurePatterns(root)).toEqual([]);

	// The regular file answers with its rows.
	await rm(path.join(root, "openspec", "failure-patterns.md"));
	await writeFile(path.join(root, "openspec", "failure-patterns.md"), SEED_LIKE, "utf8");
	expect((await readFailurePatterns(root)).map((pattern) => pattern.name)).toEqual([
		"CRLF の改行",
		"画面に出す外部由来の文字列",
	]);
});

/** The three rows the change seeded, as they must keep reading. Their change lists and dates are what a
 * later record of another change is allowed to move (spec 既にある型は change 名と日付だけ動く). */
const SEED_ROWS = [
	{
		name: "CRLF の改行",
		stages: ["propose", "review", "apply"],
		avoidance: "本文を行で扱う処理は、LF と CRLF で同じ結果にする",
		changes: ["add-intent-edit-html", "add-review-html", "show-report-digest-at-run-end"],
	},
	{
		name: "画面に出す外部由来の文字列",
		stages: ["propose", "review", "apply"],
		avoidance: "CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す",
		changes: ["verify-save-before-display", "add-openspec-bootstrap", "show-report-digest-at-run-end"],
	},
	{
		name: "ファイルの実体の確認",
		stages: ["propose", "review", "apply"],
		avoidance: "利用者のファイルを読み書きする処理は、リンクと通常ファイル以外を区別し、既存の内容を壊さない。shared/regular-file.ts を使う",
		changes: ["add-project-role-settings", "add-intent-edit-html", "serve-intent-html", "add-review-html", "add-openspec-bootstrap", "add-spirits-apply"],
	},
] as const;

/** The date form a stored row's fifth field has to hold. */
const STORED_DATE = /^\d{4}-\d{2}-\d{2}$/u;

// The spec scenario 既定の 3 行が読める runs on this repository's real store, not a copy of it (tasks 5.2).
// It looks each seed row up by name and checks what the store rules keep: its stages, its one sentence, and
// the change names it was seeded with. The change list and the date are exactly the two fields a recorded
// re-verification is allowed to move, so an exact whole-file comparison would hold only until the next
// verification of any change in this repository records a row.
test("this repository's own store holds the three seed patterns in readable form", async () => {
	const repoRoot = path.join(import.meta.dir, "..", "..", "..");
	const rows = await readFailurePatterns(repoRoot);
	for (const seed of SEED_ROWS) {
		const row = rows.find((pattern) => pattern.name === seed.name);
		expect(row).toBeDefined();
		expect(row!.stages).toEqual([...seed.stages]);
		expect(row!.avoidance).toBe(seed.avoidance);
		// Every seeded change name is still there, and a later record may have added one of its own (回数は
		// change 名の数). Dropping a seeded name would shrink the count and pass an append-only check.
		for (const change of seed.changes) expect(row!.changes).toContain(change);
		// The date is not merely shaped like one: reading its parts back off a calendar date reproduces the
		// same string, so an impossible day like `2026-99-99` fails. A touched row may carry any real day of
		// a later save — only not a broken one.
		expect(row!.date).toMatch(STORED_DATE);
		const [seedYear, seedMonth, seedDay] = row!.date.split("-").map((part) => Number(part));
		const calendarDay = new Date(seedYear!, seedMonth! - 1, seedDay!);
		expect(
			`${calendarDay.getFullYear()}-${String(calendarDay.getMonth() + 1).padStart(2, "0")}-${String(calendarDay.getDate()).padStart(2, "0")}`,
		).toBe(row!.date);
	}
});

// --- reading a report (tasks 1.3: the gate and the real section) -------------------------------

const HEAD = [
	"## Deep Verification Report: add-example",
	"",
	"- Verification target: abc..def (uncommitted changes: no)",
];

/** A re-verification report with `body` as the content of its real `### Failure Patterns` section. */
function reverify(body: string, mode = "- Mode: reverification (previous report: d-verify1.md)"): string {
	return [
		...HEAD,
		mode,
		"",
		"### Verdict",
		"FAIL",
		"",
		"### Failure Patterns",
		body,
		"",
		"### Next Steps",
		"- FAIL：修正指示の項目だけを apply で修正し、再検証モードで実行する",
	].join("\n");
}

const REPORTED_CRLF_LINE = "CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | d-verify1.md";

test("a real line is read and a fenced template copy of it is not", () => {
	const templateCopy = [
		"~~~markdown",
		"### Failure Patterns",
		"<型の名前> | <工程> | <次に避ける 1 文> | <前回レポート ID>",
		REPORTED_CRLF_LINE,
		"~~~",
	].join("\n");
	const report = reverify(`${templateCopy}\n${REPORTED_CRLF_LINE}`);
	const found = readReportedFailurePatterns(report);
	expect(found.map((entry) => entry.name)).toEqual(["CRLF の改行"]);
	expect(found[0]!.previousReportId).toBe("d-verify1.md");
});

test("a report holding only quoted headings and lines records nothing", () => {
	const quote = ["## Quoted Summary", "", "```markdown", "### Failure Patterns", REPORTED_CRLF_LINE, "```"].join("\n");
	// The same heading and line also appear as a plain mention under another real section.
	const report = [...HEAD, "- Mode: reverification (previous report: d-verify1.md)", "", "### Comparison with verify1", quote, "本文の中に `### Failure Patterns` と " + REPORTED_CRLF_LINE + " を書いた引用。"].join("\n");
	expect(readReportedFailurePatterns(report)).toEqual([]);
});

test("lines outside the failure section and broken lines inside it carry nothing", () => {
	// The same-shaped rows sit under `### Comparison with verify1` and a `#### Failure Patterns`.
	const report = [
		...HEAD,
		"- Mode: reverification (previous report: d-verify1.md)",
		"",
		"### Comparison with verify1",
		REPORTED_CRLF_LINE,
		"",
		"### Findings Not Counted",
		"#### Failure Patterns",
		REPORTED_CRLF_LINE,
	].join("\n");
	expect(readReportedFailurePatterns(report)).toEqual([]);

	// Inside the real section: a bullet is accepted, a three-field row and a `None` are not patterns.
	const inside = reverify(["- 名前a | propose | 避け方の文 | d-verify1.md", "項目数不足 | propose | 避け方", "None"].join("\n"));
	const found = readReportedFailurePatterns(inside);
	expect(found.map((entry) => entry.name)).toEqual(["名前a"]);
});

test("no failure section and a None-only section both record nothing", () => {
	const without = [...HEAD, "- Mode: reverification (previous report: d-verify1.md)", "", "### Verdict", "PASS"].join("\n");
	expect(readReportedFailurePatterns(without)).toEqual([]);
	expect(readReportedFailurePatterns(reverify("None"))).toEqual([]);
});

test("the mode gate reads the header value alone", () => {
	const withEntries = reverify(REPORTED_CRLF_LINE);
	// normal mode.
	expect(readReportedFailurePatterns(reverify(REPORTED_CRLF_LINE, "- Mode: normal"))).toEqual([]);
	// No `- Mode:` in the header at all — a re-verification value written under a later section is not
	// the head's value, and the real failure section next to it stays unread.
	const noMode = [
		...HEAD,
		"",
		"### Comparison with verify1",
		"- Mode: reverification (previous report: d-verify1.md)",
		"",
		"### Failure Patterns",
		REPORTED_CRLF_LINE,
	].join("\n");
	expect(readReportedFailurePatterns(noMode)).toEqual([]);
	// The untouched re-verification report does read its line.
	expect(readReportedFailurePatterns(withEntries).length).toBe(1);
});

// --- merging (spec 保管を更新する規則) -----------------------------------------------------------

const STORE_TEXT = [
	"# 失敗の型",
	"",
	"CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html | 2026-12-17",
	"画面に出す外部由来の文字列 | propose, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display | 2026-11-30",
].join("\n");

test("a new name is appended in the five-field form and the other lines do not move", () => {
	const merged = mergeFailurePatterns(
		STORE_TEXT,
		[reported("ファイルの実体の確認", ["propose", "review", "apply"])],
		"show-report-digest-at-run-end",
		"2026-12-20",
	);
	expect(merged).toBeDefined();
	const lines = (merged ?? "").split("\n");
	// The four-field reported line gained the change name and the save date; it lands after the rows.
	expect(lines[4]).toBe("ファイルの実体の確認 | propose, review, apply | ファイルの実体の確認 を次に避ける文 | show-report-digest-at-run-end | 2026-12-20");
	// The untouched rows and the header are byte-identical, in place.
	expect(lines[0]).toBe("# 失敗の型");
	expect(lines[2]).toBe(STORE_TEXT.split("\n")[2]);
	expect(lines[3]).toBe(STORE_TEXT.split("\n")[3]);
});

test("an existing row keeps its avoidance and stages while the change set and date move", () => {
	// The reported line disagrees about the stages and the avoidance; the stored row wins on both.
	const changed = reported("CRLF の改行", ["apply"]);
	const merged = mergeFailurePatterns(STORE_TEXT, [changed], "add-review-html", "2026-12-25");
	const rows = parseStoredFailurePatterns(merged ?? "");
	expect(rows.map((row) => row.name)).toEqual(["CRLF の改行", "画面に出す外部由来の文字列"]);
	const crlf = rows[0]!;
	expect(crlf.stages).toEqual(["propose", "review", "apply"]);
	expect(crlf.avoidance).toBe("本文を行で扱う処理は、LF と CRLF で同じ結果にする");
	// Already listed change names stay, and the date of this save moves the row — its count does not.
	expect(crlf.changes).toEqual(["add-intent-edit-html", "add-review-html"]);
	expect(crlf.date).toBe("2026-12-25");
	// A second save of the same change on a later day: the date moves, the count stays one row.
	const again = mergeFailurePatterns(merged ?? "", [changed], "add-review-html", "2026-12-28");
	const rowsAgain = parseStoredFailurePatterns(again ?? "");
	expect(rowsAgain[0]!.changes.length).toBe(crlf.changes.length);
	expect(rowsAgain[0]!.date).toBe("2026-12-28");
	// And the untouched neighbour row never changed in either merge.
	expect((again ?? "").split("\n")[3]).toBe(STORE_TEXT.split("\n")[3]);
});

test("an already-recorded report changes nothing", () => {
	const unchanged = reported("CRLF の改行", ["propose", "review", "apply"]);
	// The same change name and the same date the row already holds.
	expect(mergeFailurePatterns(STORE_TEXT, [unchanged], "add-review-html", "2026-12-17")).toBeUndefined();
	expect(mergeFailurePatterns(STORE_TEXT, [], "any-change", "2026-12-17")).toBeUndefined();
});

test("an absent store is created with the header, an unusable change name or date records nothing", () => {
	const created = mergeFailurePatterns(undefined, [reported("新しい型", ["propose"])], "add-new", "2026-12-27");
	expect((created ?? "").startsWith("# 失敗の型\n")).toBe(true);
	expect(parseStoredFailurePatterns(created ?? "")).toEqual([
		{ name: "新しい型", stages: ["propose"], avoidance: "新しい型 を次に避ける文", changes: ["add-new"], date: "2026-12-27" },
	]);
	expect(mergeFailurePatterns(undefined, [reported("x", ["propose"])], "", "2026-12-27")).toBeUndefined();
	expect(mergeFailurePatterns(undefined, [reported("x", ["propose"])], "add-x", "27/12/2026")).toBeUndefined();
});

test("a CRLF store keeps the untouched rows byte for byte while a touched row is rewritten", () => {
	const crlfStore = STORE_TEXT.split("\n").join("\r\n");
	const merged = mergeFailurePatterns(crlfStore, [reported("画面に出す外部由来の文字列", ["propose", "apply"])], "add-other", "2026-12-27");
	const lines = (merged ?? "").split("\n");
	// The untouched CRLF rows still end with their `\r`.
	expect(lines[0]).toBe("# 失敗の型\r");
	expect(lines[2]).toBe(STORE_TEXT.split("\n")[2] + "\r");
	// The touched row is rewritten whole.
	expect(lines[3]).toBe("画面に出す外部由来の文字列 | propose, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-other | 2026-12-27");
});

// --- selection (spec 日付 10 件から回数順に 5 件 (境界)) ----------------------------------------

test("the window is ten dates of the stage, then five by count", () => {
	// Eleven review rows with pairwise different dates; the oldest one (r01) is the most cited. One
	// newer propose-only row cites more than anything else.
	const counts = [8, 7, 6, 5, 4, 3, 3, 2, 2, 1, 1];
	const review = counts.map((count, index) => {
		const day = String(index + 1).padStart(2, "0");
		return stored(`r${day}`, ["review"], Array.from({ length: count }, (_, i) => `ch${i}`), `2026-01-${day}`);
	});
	const all = [...review, stored("propose-only", ["propose"], ["ch0", "ch1", "ch2", "ch3", "ch4", "ch5", "ch6", "ch7", "ch8"], "2026-02-01")];

	const picked = selectFailurePatterns(all, "review").map((pattern) => pattern.name);
	// r01 has the most review changes but the oldest date, so it is outside the ten-date window;
	// the propose-only row never enters it. The five are the most cited inside the window, and the
	// count tie of r06/r07 keeps the newer first.
	expect(picked).toEqual(["r02", "r03", "r04", "r05", "r07"]);

	// A stage with nothing to say picks nothing.
	expect(selectFailurePatterns(all, "apply")).toEqual([]);
});

test("the supply never exceeds five patterns", () => {
	const many = Array.from({ length: 12 }, (_, i) => stored(`p${i}`, ["propose"], ["c0", "c1"], `2026-01-${String((i % 9) + 1).padStart(2, "0")}`));
	expect(selectFailurePatterns(many, "propose").length).toBe(5);
});

// --- the supplied sections ----------------------------------------------------------------------

test("the supply section carries names, avoidances, and the three cautions only", () => {
	const picked = [
		stored("CRLF の改行", ["propose", "review", "apply"], ["a1", "a2", "a3"], "2026-12-17"),
		stored("ファイルの実体の確認", ["apply"], ["b1"], "2026-12-15"),
	];
	const section = buildFailurePatternSection(picked);
	expect(section).toBeDefined();
	expect(section!).toContain(FAIL_PATTERN_STEP_HEADING);
	expect(section!).toContain("この change が触る処理に当てはまる型だけを確かめる。");
	expect(section!).toContain("当てはまらない型のために、要件・タスク・テスト・指摘を足さない。");
	expect(section!).toContain("依頼の範囲とスキルの規則を優先する。");
	expect(section!).toContain("- CRLF の改行: CRLF の改行 を次に避ける文");
	// Name and avoidance only: no stage, date, or change name.
	expect(section!).not.toContain("2026-");
	expect(section!).not.toContain("a1");
	expect(section!).not.toContain("propose");
	expect(buildFailurePatternSection([])).toBeUndefined();
});

test("the names section lists every readable name and nothing else", () => {
	const many = [
		stored("n1", ["propose"], ["c0", "c1", "c2"], "2026-12-01"),
		stored("n2", ["review"], ["c0"], "2026-12-02"),
		stored("n3", ["apply"], [], "2026-12-03"),
		stored("n4", ["propose", "review", "apply"], ["c0"], "2026-12-04"),
		stored("n5", ["review"], ["c0", "c0"], "2026-12-05"),
		stored("n6", ["propose"], ["c0"], "2026-12-06"),
	];
	const section = buildFailurePatternNamesSection(many);
	expect(section).toBeDefined();
	// All six, no stage filter and no cap (spec 有効な行をすべて載せる), names only (spec 名前だけが出る).
	for (const pattern of many) expect(section!).toContain(`- ${pattern.name}`);
	expect(section!).not.toContain("を次に避ける文");
	expect(section!).not.toContain("2026-");
	expect(section!.split("\n").length).toBe(many.length + 3);
	expect(buildFailurePatternNamesSection([])).toBeUndefined();
});
