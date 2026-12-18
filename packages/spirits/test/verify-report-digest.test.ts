/**
 * The deep verification report's digest (spec `verification-report-saving` /
 * 深い検証の run 終端ブロックは要点を描く).
 *
 * The composition is measured, not admired: the fixture of record is {@link DEEP_VERIFY_SAMPLE}, the real
 * `d-verify1.md` of add-openspec-bootstrap whose full display pushed the conversation aside, and every
 * case below checks one clause of the spec against it or against a synthetic report that varies exactly
 * one thing. The renderer side (which state shows which text) is `verify-report-transcript.test.ts`.
 */

import { expect, test } from "bun:test";
import {
	DIGEST_CHAR_BUDGET,
	VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS,
	VERIFY_REPORT_HEADING_NEXT_STEPS,
	VERIFY_REPORT_HEADING_VERDICT,
	digestMergedLine,
} from "../src/constants.ts";
import { buildVerifyDigest } from "../src/verify/digest.ts";
import {
	ASKING_SPEC_LINES,
	DEEP_VERIFY_IDS,
	DEEP_VERIFY_SAMPLE,
	USER_DECISION_SPEC_SAMPLE,
	paddedReport,
} from "./verify-digest-fixtures.ts";

/** The digest of {@link DEEP_VERIFY_SAMPLE}, asserted to exist once at the top. */
const sampleDigest = buildVerifyDigest(DEEP_VERIFY_SAMPLE);

// 完了条件: the summary that replaces this report's on-screen wall of text fits the budget without its
// paste material and names every counted finding.
test("the d-verify1 digest holds all 23 finding IDs under the budget without the fix instructions", () => {
	expect(sampleDigest).toBeString();
	const digest = sampleDigest ?? "";
	for (const id of DEEP_VERIFY_IDS) {
		expect(digest, `missing ${id}`).toMatch(new RegExp(`^- ${id} `, "mu"));
	}
	// The budget is measured on the composed summary without the fix-instructions body (design Decision 6).
	const fixStart = digest.indexOf(VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS);
	expect(fixStart).toBeGreaterThan(0);
	expect(digest.slice(0, fixStart).length).toBeLessThanOrEqual(DIGEST_CHAR_BUDGET);
});

// The two groups that are never listed item by item still say how much they hold; the X items of a real
// report never reach the summary as lines.
test("the d-verify1 digest counts SUGGESTION and not-counted instead of listing them", () => {
	const digest = sampleDigest ?? "";
	expect(digest).toContain("- SUGGESTION: 0 件");
	expect(digest).toContain("- Findings Not Counted: 2 件");
	// Checked on the budget part: the X items do appear inside the quoted fix instructions, which list
	// them under `Not Fixing` exactly as the report does.
	const base = digest.slice(0, digest.indexOf(VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS));
	expect(base).not.toContain("X-1");
	expect(base).not.toContain("X-2");
});

// spec シナリオ「修正指示は元のフェンスごと末尾に出る」: the paste material survives whole at the end —
// the line-dropping reading would have deleted exactly it.
test("the d-verify1 digest ends with the fix instructions' fence exactly as written", () => {
	const digest = sampleDigest ?? "";
	const fence = DEEP_VERIFY_SAMPLE.slice(DEEP_VERIFY_SAMPLE.indexOf("~~~text"));
	expect(fence.startsWith("~~~text\n/skill:openspec-apply-change add-openspec-bootstrap")).toBe(true);
	expect(digest.endsWith(fence)).toBe(true);
});

// spec シナリオ「構成の順序」: verdict, the asking SPECs quoted whole, the one-line items (CRITICAL before
// the decided SPEC), the counts, then Next Steps.
test("the parts come in the fixed order, the quoted SPEC between verdict and the plain lines", () => {
	const digest = buildVerifyDigest(USER_DECISION_SPEC_SAMPLE) ?? "";
	const at = (needle: string): number => digest.indexOf(needle);
	expect(at(VERIFY_REPORT_HEADING_VERDICT)).toBeGreaterThanOrEqual(0);
	expect(at("- **[S-9] 旧環境変数を残すか落とすか。**")).toBeGreaterThan(at(VERIFY_REPORT_HEADING_VERDICT));
	expect(at("- C-1 something broken here.")).toBeGreaterThan(at("- **[S-9] 旧環境変数を残すか落とすか。**"));
	expect(at("- S-1 decided spec issue.")).toBeGreaterThan(at("- C-1 something broken here."));
	expect(at("- SUGGESTION: 0 件")).toBeGreaterThan(at("- S-1 decided spec issue."));
	expect(at(VERIFY_REPORT_HEADING_NEXT_STEPS)).toBeGreaterThan(at("- SUGGESTION: 0 件"));
});

// spec シナリオ「判断が要る SPEC は省略しない」: the entry is quoted with its own question and option
// lines — not the review report's numbered `- Options:` shape — and appears exactly once.
test("an asking SPEC is quoted whole, in its own shape, never also as a plain line", () => {
	const digest = buildVerifyDigest(USER_DECISION_SPEC_SAMPLE) ?? "";
	for (const line of ASKING_SPEC_LINES) {
		expect(digest, `missing line: ${line}`).toContain(line);
	}
	let occurrences = 0;
	for (const part of digest.split("S-9")) occurrences += 1;
	expect(occurrences).toBe(2);
	// The decided SPEC keeps its one-line form; the asking entry's fields are not flattened into it.
	expect(digest).toContain("- S-1 decided spec issue.");
});

// spec `output-language` シナリオ「句点でも読む」: the ruling value is cut at `。` and `.` alike, so the
// SPEC closed with either one is quoted whole rather than listed as a plain line.
test("a ruling closed with either sentence end still asks", () => {
	const digest = buildVerifyDigest(USER_DECISION_SPEC_SAMPLE) ?? "";
	for (const id of ["S-10", "S-11"]) {
		expect(digest, `not quoted whole: ${id}`).toContain(`- **[${id}]`);
		expect(digest, `listed as a plain line: ${id}`).not.toMatch(new RegExp(`^- ${id} `, "mu"));
	}
});

// spec `output-language` シナリオ「旧い日本語の見出しは読まない」: a report written with the old Japanese
// section headings is a document without this structure, so the block keeps the full text.
test("the old Japanese section headings build no digest", () => {
	const legacy = [
		"## Deep Verification Report: legacy",
		"",
		"### 判定",
		"**FAIL — legacy.** archive 不可。",
		"",
		"### 指摘",
		"",
		"#### CRITICAL",
		"- **[C-1] 旧見出しの指摘。**",
		"",
		"### 次の手順",
		"再検証する。",
	].join("\n");
	expect(buildVerifyDigest(legacy)).toBeUndefined();
});

// spec `output-language` シナリオ「本文の言語と値の区切りによらず読む」: an all-English report reads the
// same way the Japanese-bodied fixtures above do.
test("an English-bodied report reads the same", () => {
	const digest =
		buildVerifyDigest([
			"### Verdict",
			"**PASS WITH WARNINGS — english body.** nothing blocking.",
			"",
			"### Findings",
			"",
			"#### SPEC",
			"- **[S-1] one option per line.**",
			"  - Question: keep both names or drop the old one.",
			"  - Options: 1. keep both: cheap. 2. drop: risky",
			"  - Ruling: needs user decision.",
		].join("\n")) ?? "";
	expect(digest).toContain("- **[S-1] one option per line.**");
	expect(digest).toContain("1. keep both: cheap. 2. drop: risky");
});

// spec シナリオ「超過の統合」, first branch: over budget, and collapsing the WARNING group to one merged
// line brings the summary back inside it — every W ID still appears, on that line.
test("over the budget the WARNING group collapses to its merged line", () => {
	const ids: string[] = [];
	for (let index = 1; index <= 40; index += 1) ids.push(`W-${index}`);
	const digest = buildVerifyDigest(paddedReport(2, 40, 60)) ?? "";
	expect(digest).toContain(digestMergedLine("WARNING", 40, ids));
	for (const id of ids) {
		expect(digest, `still listed: ${id}`).not.toMatch(new RegExp(`^- ${id} `, "mu"));
	}
	expect(digest.length).toBeLessThanOrEqual(DIGEST_CHAR_BUDGET);
});

// spec シナリオ「超過の統合」, second branch: the CRITICAL lines alone are over budget, so merging the
// WARNINGs cannot save it — and nothing is cut to make it fit.
test("still over after merging, the digest goes out uncut", () => {
	const digest = buildVerifyDigest(paddedReport(60, 5, 60)) ?? "";
	expect(digest).toContain(digestMergedLine("WARNING", 5, ["W-1", "W-2", "W-3", "W-4", "W-5"]));
	expect(digest.length).toBeGreaterThan(DIGEST_CHAR_BUDGET);
	// Not cut: the last CRITICAL of the report is still in the summary, with its whole summary.
	expect(digest).toContain(`- C-60 ${"x".repeat(60)}。`);
});

// spec シナリオ「超過の統合」, third branch: a digest inside the budget lists every WARNING itself and
// carries no merged line at all.
test("inside the budget nothing is merged", () => {
	const digest = buildVerifyDigest(paddedReport(2, 3, 20)) ?? "";
	expect(digest).not.toContain("- WARNING: ");
	expect(digest).toContain(`- W-1 ${"x".repeat(20)}。`);
	expect(digest).toContain(`- W-3 ${"x".repeat(20)}。`);
});

// spec シナリオ「節が見つからなければ全文」: no verdict or no findings section, and the caller keeps the
// plain full-text block.
test("a report without the verdict or the findings section gets no digest", () => {
	// A findings section with real groups, but no Verdict at all.
	const noVerdict = "## Deep Verification Report: x\n\n### Findings\n\n#### CRITICAL\n- **[C-1] x。**\n";
	expect(buildVerifyDigest(noVerdict)).toBeUndefined();
	// A verdict, but nothing under it that is a findings section.
	const noFindings = "### Verdict\n**PASS — fine.** nothing to list.\n";
	expect(buildVerifyDigest(noFindings)).toBeUndefined();
	// The shape of the transcript tests' ordinary saved reports: neither anchor exists.
	expect(buildVerifyDigest("# Report\n\n- verdict: PASS\n\nlast line")).toBeUndefined();
});

// spec シナリオ「要約を取れない指摘は ID だけ」: an entry whose summary cannot be read keeps a line — with
// its ID and nothing else, bold or not.
// spec シナリオ「要約を取れない指摘は ID だけ」の反対側: a summary that *can* be read must not be cut short.
// The scan used to stop at the first `*`, which truncated a heading whose code span held an asterisk, and a
// Markdown link in one of an entry's own lines opened a phantom item that split the entry (d-verify1 C-2).
test("a code span holding an asterisk does not cut an item's summary", () => {
	const report = [
		"### Verdict",
		"**FAIL — synthetic.** reason.",
		"",
		"### Findings",
		"",
		"#### CRITICAL",
		"- **[C-1] `path/*` の glob が効かない。**",
	].join("\n");
	const digest = buildVerifyDigest(report) ?? "";
	expect(digest).toContain("- C-1 `path/*` の glob が効かない。");
});

// d-verify1 C-1: an indented bullet of the entry above it is that entry's content. A nested reference link
// must not become another item, and the emphasis around the verdict still reads as asking a person, so the
// whole SPEC entry — heading line, its fields and its options — rides the digest in one piece.
test("an indented field line never starts an item and an emphasized verdict still asks", () => {
	const asking = [
		"- **[S-9] 旧環境変数を残すか落とすか。**",
		"  - Location: `scripts/install.sh:10`",
		"  - [参考資料](https://example.invalid/doc) を見る。",
		"  - Options: 一年保持 / 今すぐ落とす",
		"  - Ruling: **needs user decision**",
	];
	const report = [`### Verdict`, "**BLOCKED — synthetic.** one asking entry.", "", "### Findings", "", "#### SPEC", ...asking].join("\n");
	const digest = buildVerifyDigest(report) ?? "";
	// Quoted whole, between the verdict and the SUGGESTION count that closes the listed part.
	expect(digest).toContain(asking.join("\n"));
	// The nested link is not an item of its own: only the two headings are lines of its own kind.
	expect(digest).not.toContain("- 参考資料");
	expect(digest.match(/\[S-9\]/gu)?.length).toBe(1);
});

// d-verify2 C-1: the summary ends at the entry's own bold close, the first `**` after the ID. A second
// emphasis pair further along the same line is entry content, not the heading's end — scanning to the last
// `**` ran into it and bloated the summary (which then pushed WARNING lines past the budget) — and an entry
// with no closed bold at all still reads as ID-only rather than failing (d-verify1 C-2).
test("a summary is cut at its own bold close, not a later emphasis pair on the line", () => {
	const report = [
		"### Verdict",
		"**FAIL — synthetic.** reason.",
		"",
		"### Findings",
		"",
		"#### CRITICAL",
		"- **[C-1] 既存の設定を見る。** (ref: **README.md**)",
		"- **[C-2] 閉じ太字の無い見出し * x",
	].join("\n");
	const digest = buildVerifyDigest(report) ?? "";
	const lines = digest.split("\n");
	// Cut at the entry's own close: the later emphasis pair never enters the summary.
	expect(lines).toContain("- C-1 既存の設定を見る。");
	expect(digest).not.toContain("(ref:");
	// No closed bold on the line: the ID alone, and the build does not fail.
	expect(lines).toContain("- C-2");
});

test("an item without a readable summary still gets its ID line", () => {
	const report = [
		"### Verdict",
		"**FAIL — synthetic.** reason.",
		"",
		"### Findings",
		"",
		"#### CRITICAL",
		"- **[C-1] has a summary。**",
		"- **[C-2]**",
		"",
		"#### WARNING",
		"- [W-7]",
	].join("\n");
	const digest = buildVerifyDigest(report) ?? "";
	const lines = digest.split("\n");
	expect(lines).toContain("- C-1 has a summary。");
	expect(lines).toContain("- C-2");
	expect(lines).toContain("- W-7");
});
