/**
 * The report-saving constants: the step table, the name collision, the temporary name, and the run-end
 * digests.
 *
 * These hold the parts a drift would silently break: a step added to the table without a step definition
 * would number reports for a step that never opens, a temporary name matching a series would make the
 * numbering count half-written files, a tool-name collision would let one registration shadow the other,
 * and a digest entry type shared with another block would put one layer's data through the other's
 * renderer.
 */

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	APPLY_FAIL_PATTERNS_CAUTIONS,
	APPLY_FAIL_PATTERNS_HEADING,
	APPLY_PROMPT_SECTION,
	DIGEST_CHAR_BUDGET,
	REVIEW_DIGEST_HEADING,
	REVIEW_DIGEST_MERGED_GROUP,
	REVIEW_FINDING_PROBLEM_FIELD,
	REVIEW_SEVERITY_MAJOR,
	REVIEW_SEVERITY_MINOR,
	REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
	SPEC_VERDICT_USER_DECISION,
	STEP_DEFINITIONS,
	STEP_NAME_OPSX_VERIFY,
	STEP_NAME_VERIFY_DEEP,
	TOOL_NAME_PROMPT_SET,
	TOOL_NAME_SKILL_DELETE,
	TOOL_NAME_SKILL_LIST,
	TOOL_NAME_SKILL_SAVE,
	VERIFY_REPORT_AUTO_SAVE_PREFIX,
	VERIFY_REPORT_NOT_VERIFYING_REASON,
	VERIFY_REPORT_PREFIXES,
	VERIFY_REPORT_TEMP_PREFIX,
	VERIFY_REPORT_HEADING_FINDINGS,
	VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS,
	VERIFY_REPORT_HEADING_NEXT_STEPS,
	VERIFY_REPORT_HEADING_NOT_COUNTED,
	VERIFY_REPORT_HEADING_UNVERIFIED,
	VERIFY_REPORT_HEADING_VERDICT,
	VERIFY_REPORT_NOT_COUNTED_NAME,
	VERIFY_REPORT_SEVERITY_CRITICAL,
	VERIFY_REPORT_SEVERITY_SPEC,
	VERIFY_REPORT_SEVERITY_SUGGESTION,
	VERIFY_REPORT_SEVERITY_WARNING,
	VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX,
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_HEADING,
	VERIFY_REPORT_UNPINNED_NOTICE,
	VERIFY_REPORT_UNPINNED_REASON,
	FAIL_PATTERNS_FILE_NAME,
	FAIL_PATTERN_REPORT_SECTION,
	FAIL_PATTERN_PROMPT_SECTION,
	FAIL_PATTERN_STEP_HEADING,
	FAIL_PATTERN_RECORD_FAILED_NOTICE,
	FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE,
	INTENT_FILE_NAME,
	VERIFY_TARGET_PROMPT_SECTION,
	INTENT_TRANSCRIPT_ENTRY_TYPE,
	STEP_ENTRY_TYPE,
	VERIFY_CONTINUATION_ENTRY_TYPE,
	TOOL_NAME_VERIFY_REPORT_SAVE,
	digestMergedLine,
	verifyReportAutoSaveFailedNotice,
	verifyReportAutoSaveFailedStderrNotice,
	verifyReportAutoSavedNotice,
	verifyReportAutoSavedStderrNotice,
} from "../src/constants.ts";
import { FINDING_SECTION, QUESTION_SECTION, REVIEW_OVERVIEW_SECTION } from "../src/shared/markdown-sections.ts";
import { reportSeriesPattern } from "../src/verify/report-name.ts";
import { MANAGE_TODOS_TOOL_NAME } from "../src/todo/tool.ts";

test("the report table names exactly the two verifying steps of the step list", () => {
	expect(Object.keys(VERIFY_REPORT_PREFIXES).sort()).toEqual(["opsx-verify", "sprt-opsx-verify-deep"]);
	for (const name of Object.keys(VERIFY_REPORT_PREFIXES)) {
		expect(STEP_DEFINITIONS.some((step) => step.name === name)).toBe(true);
	}
	expect(VERIFY_REPORT_PREFIXES["opsx-verify"]).toBe("verify");
	expect(VERIFY_REPORT_PREFIXES["sprt-opsx-verify-deep"]).toBe("d-verify");
});

test("the save tool name collides with no tool spirits registers", () => {
	const registered = [
		"tsrepl",
		MANAGE_TODOS_TOOL_NAME,
		TOOL_NAME_SKILL_SAVE,
		TOOL_NAME_SKILL_LIST,
		TOOL_NAME_SKILL_DELETE,
		TOOL_NAME_PROMPT_SET,
	];
	expect(registered).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
});

// `STEP_DEFINITIONS` owns which commands open a verification (the layer check reads it there) and the
// guidance texts write those words by hand. Without this link a starter rename leaves every message
// naming a command nobody can type (d-verify3 W-3).
test("the reopening guidance names the commands the step table opens a verification with", () => {
	const openers = STEP_DEFINITIONS.filter((step) => VERIFY_REPORT_PREFIXES[step.name] !== undefined).map(
		(step) => step.starters[0],
	);
	expect(openers).toEqual(["/opsx-verify", "/skill:sprt-opsx-verify-deep"]);
	for (const guidance of [VERIFY_REPORT_NOT_VERIFYING_REASON, VERIFY_REPORT_UNPINNED_REASON, VERIFY_REPORT_UNPINNED_NOTICE]) {
		for (const opener of openers) expect(guidance).toContain(opener);
	}
});

// The auto-save covers one series and one step (spec `verification-report-saving` /
// 深い検証のレポートは spirits が自動で保存する: 既定の検証の系列には書かない), so the table, the step
// names, and the auto-save's series have to stay the one fact told three times (task 2.1).
test("the auto-save covers exactly the deep verification's step and series", () => {
	expect(VERIFY_REPORT_AUTO_SAVE_PREFIX).toBe("d-verify");
	expect(VERIFY_REPORT_AUTO_SAVE_PREFIX).toBe(VERIFY_REPORT_PREFIXES[STEP_NAME_VERIFY_DEEP]);
	expect(VERIFY_REPORT_PREFIXES[STEP_NAME_OPSX_VERIFY]).not.toBe(VERIFY_REPORT_AUTO_SAVE_PREFIX);
	expect(STEP_DEFINITIONS.find((step) => step.name === STEP_NAME_VERIFY_DEEP)?.continuing).toBe(false);
});

// Task 2.1: the auto-save's own words. Both directions are named in both display routes, and the
// failure never claims a save that did not happen.
test("the auto-save notices say where the report went, and say so when it did not", () => {
	const saved = verifyReportAutoSavedNotice("/plan/changes/alpha/d-verify1.md");
	expect(saved).toContain("saved automatically");
	expect(saved).toContain("/plan/changes/alpha/d-verify1.md");
	expect(verifyReportAutoSavedStderrNotice("/plan/changes/alpha/d-verify1.md")).toContain("d-verify1.md");

	const failed = verifyReportAutoSaveFailedNotice("could not write the report: ENOSPC");
	expect(failed).toContain("was not saved automatically");
	expect(failed).toContain("could not write the report: ENOSPC");
	// The rescue route is named, because the model's save is what fills this in.
	expect(failed).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	expect(failed).not.toContain("saved automatically to");
	expect(verifyReportAutoSaveFailedStderrNotice("ENOSPC")).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
});

// d-verify2 C-6: a resolved change directory is CLI output, and the auto-save's notice prints it.
test("the auto-save notice escapes a path with control characters", () => {
	const said = verifyReportAutoSavedNotice("/plan/changes/al\u001bpha/d-verify1.md");
	expect(said).not.toContain("\u001b");
	expect(said).toContain("\\x1b");
});

// The run-end display is a custom session entry, and a type another record already uses would put one
// layer's data through the other's renderer. The three named here are the entries whose data carries the
// same `{ path | changeName, …, runId }` shape, so a swap between them would read as a plausible record.
test("the report display names its own entry type and the one line it puts over the body", () => {
	expect(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE).toBe("spirits_verify_report_transcript");
	for (const other of [INTENT_TRANSCRIPT_ENTRY_TYPE, VERIFY_CONTINUATION_ENTRY_TYPE, STEP_ENTRY_TYPE]) {
		expect(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE).not.toBe(other);
	}
	// The heading is one line, because it is drawn over the body rather than beside it.
	expect(VERIFY_REPORT_TRANSCRIPT_HEADING).toBe("検証レポート");
	expect(VERIFY_REPORT_TRANSCRIPT_HEADING).not.toContain("\n");
});

test("the temporary prefix matches neither report series", () => {
	// A temporary file the numbering could count would hand the next save a wrong number.
	for (const prefix of Object.values(VERIFY_REPORT_PREFIXES)) {
		expect(reportSeriesPattern(prefix).test(`${VERIFY_REPORT_TEMP_PREFIX}x.tmp`)).toBe(false);
	}
});

// The review's digest is its own entry beside the report block: a shared type would draw one layer's data
// with the other renderer, and both blocks measure their summaries against one budget so a change moves
// them together (spec opsx-review-digest / verification-report-saving).
test("the digest blocks are their own entries under one character budget", () => {
	expect(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE).toBe("spirits_review_digest_transcript");
	for (const other of [INTENT_TRANSCRIPT_ENTRY_TYPE, STEP_ENTRY_TYPE, VERIFY_CONTINUATION_ENTRY_TYPE, VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE]) {
		expect(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE).not.toBe(other);
	}
	expect(DIGEST_CHAR_BUDGET).toBe(2500);
	expect(REVIEW_DIGEST_HEADING).toBe("レビュー要点");
	expect(REVIEW_DIGEST_HEADING).not.toContain("\n");
	// The folded deep-verification heading names the operation on top of the plain heading it extends.
	expect(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX).toContain("展開");
	expect(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX).toContain("全文");
	expect(VERIFY_REPORT_TRANSCRIPT_HEADING + " <path>" + VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX).toContain(VERIFY_REPORT_TRANSCRIPT_HEADING);
});

// The digest parses exactly the sections the verification skill's Output Format writes: a heading constant that
// drifted from the skill would silently drop a whole part of every summary, and the asking-verdict word
// has to stay the one appearing in the SPEC format line (`Ruling: decided / needs user decision`).
test("the digest reads the skill's own report sections", () => {
	const skill = readFileSync(join(import.meta.dir, "../src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md"), "utf8");
	for (const heading of [
		VERIFY_REPORT_HEADING_VERDICT,
		VERIFY_REPORT_HEADING_FINDINGS,
		VERIFY_REPORT_HEADING_NOT_COUNTED,
		VERIFY_REPORT_HEADING_UNVERIFIED,
		VERIFY_REPORT_HEADING_NEXT_STEPS,
		VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS,
	]) {
		expect(skill, `skill lost the section ${heading}`).toContain(heading);
	}
	for (const name of [
		VERIFY_REPORT_SEVERITY_CRITICAL,
		VERIFY_REPORT_SEVERITY_WARNING,
		VERIFY_REPORT_SEVERITY_SPEC,
		VERIFY_REPORT_SEVERITY_SUGGESTION,
	]) {
		expect(skill, `skill lost the group ${name}`).toContain(`#### ${name}`);
	}
	expect(VERIFY_REPORT_HEADING_NOT_COUNTED).toBe(`### ${VERIFY_REPORT_NOT_COUNTED_NAME}`);
});

// Merging is the single collapsing stage and it keeps every ID of what it folds, so nothing goes silently
// missing; the decision-asking verdict has to be the word the deep verification's own format writes after
// `Ruling:`, or the digest quietly drops the SPECs a person has to answer (Anchor 6).
test("the merged digest line keeps ids and the user-decision verdict is the skill's own word", () => {
	expect(digestMergedLine("WARNING", 3, ["W-1", "W-2", "W-3"])).toBe("- WARNING: 3 件 (W-1, W-2, W-3)");
	const skill = readFileSync(join(import.meta.dir, "../src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md"), "utf8");
	expect(skill).toContain(`Ruling: decided / ${SPEC_VERDICT_USER_DECISION}`);
});

// The review digest reads its two anchor sections, the problem field, and the two merged severities by
// these names: a word that drifted from the review skill's Output Format would silently drop a whole part of
// every summary (spec opsx-review-digest / レビュー要点の内容と順序).
test("the review digest reads the review skill's own sections, field, and severities", () => {
	const skill = readFileSync(join(import.meta.dir, "../src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md"), "utf8");
	expect(skill).toContain(FINDING_SECTION);
	expect(skill).toContain(REVIEW_OVERVIEW_SECTION);
	expect(skill).toContain(`- ${REVIEW_FINDING_PROBLEM_FIELD}:`);
	expect(skill).toContain(REVIEW_SEVERITY_MAJOR);
	expect(skill).toContain(REVIEW_SEVERITY_MINOR);
	// The merged group names both collapsed severities and rides the shared line form.
	expect(REVIEW_DIGEST_MERGED_GROUP).toContain(REVIEW_SEVERITY_MAJOR);
	expect(REVIEW_DIGEST_MERGED_GROUP).toContain(REVIEW_SEVERITY_MINOR);
	expect(digestMergedLine(REVIEW_DIGEST_MERGED_GROUP, 2, ["R-2", "R-3"])).toBe(`- ${REVIEW_DIGEST_MERGED_GROUP}: 2 件 (R-2, R-3)`);
});

// `add-failure-patterns`: the report's `### Failure Patterns` is located by its exact heading, so a name any
// other report or briefing section already owns would let one scan read two sections as one, and a
// supply section sharing a key with another prompt section would put one mechanism's text in the other's
// slot. None of the failure-pattern names repeats a heading the deep verification writes or a section
// the apply briefing builds.
test("the failure pattern headings collide with no report section, briefing block, or prompt key", () => {
	const skill = readFileSync(join(import.meta.dir, "../src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md"), "utf8");
	// Every heading the skill writes, template included: none may be a failure-pattern heading, and no
	// two of them share a name (which is what the exact-match scan would read as one section).
	const skillHeadings = skill.split("\n").map((line) => line.trim()).filter((line) => /^#{1,6} /u.test(line));
	expect(new Set(skillHeadings).size).toBe(skillHeadings.length);
	// `add-failure-patterns` 4.1: the re-verification template now carries the report's own
	// `### Failure Patterns`, and the unique-heading check above means it sits there exactly once — one real
	// section per report, template quotes aside (`shared/failure-patterns.ts`). The other failure-pattern
	// names stay foreign to every skill heading.
	expect(skillHeadings.filter((line) => line === FAIL_PATTERN_REPORT_SECTION).length).toBe(1);
	const skillOthers = skillHeadings.filter((line) => line !== FAIL_PATTERN_REPORT_SECTION);
	const briefing = ["### Project context", `### ${INTENT_FILE_NAME}`, "### proposal.md", "### design.md", "## This chunk"];
	const existing = [
		VERIFY_REPORT_HEADING_VERDICT,
		VERIFY_REPORT_HEADING_FINDINGS,
		VERIFY_REPORT_HEADING_NOT_COUNTED,
		VERIFY_REPORT_HEADING_UNVERIFIED,
		VERIFY_REPORT_HEADING_NEXT_STEPS,
		VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS,
		QUESTION_SECTION,
		FINDING_SECTION,
		REVIEW_OVERVIEW_SECTION,
		...skillOthers,
		...briefing,
	];
	for (const name of [FAIL_PATTERN_REPORT_SECTION, FAIL_PATTERN_STEP_HEADING, APPLY_FAIL_PATTERNS_HEADING]) {
		expect(existing).not.toContain(name);
	}
	// The three failure-pattern headings are three different strings of their own shapes.
	expect(new Set([FAIL_PATTERN_REPORT_SECTION, FAIL_PATTERN_STEP_HEADING, APPLY_FAIL_PATTERNS_HEADING]).size).toBe(3);
	expect(FAIL_PATTERN_REPORT_SECTION).toBe("### Failure Patterns");
	expect(FAIL_PATTERN_STEP_HEADING).toBe("## 失敗の型");
	expect(APPLY_FAIL_PATTERNS_HEADING).toBe("### Failure patterns");
	// The supply rides one key that is no other section's key.
	for (const key of [APPLY_PROMPT_SECTION, VERIFY_TARGET_PROMPT_SECTION, "spirits_intent", "spirits", "spirits_memory"]) {
		expect(key).not.toBe(FAIL_PATTERN_PROMPT_SECTION);
	}
	// Both notice forms are the one line they must be, and both name the file they failed to update.
	for (const notice of [FAIL_PATTERN_RECORD_FAILED_NOTICE, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE]) {
		expect(notice).toContain(FAIL_PATTERNS_FILE_NAME);
		expect(notice).not.toContain("\n");
	}
	// The briefing's cautions are the three English bounds of the supply.
	expect(APPLY_FAIL_PATTERNS_CAUTIONS.length).toBe(3);
	for (const caution of APPLY_FAIL_PATTERNS_CAUTIONS) {
		expect(caution.startsWith("- ")).toBe(true);
		expect(caution).not.toContain("\n");
	}
});
