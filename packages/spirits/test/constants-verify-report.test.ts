/**
 * The report-saving constants: the step table, the name collision, and the temporary name.
 *
 * These three hold the parts a drift would silently break: a step added to the table without a
 * step definition would number reports for a step that never opens, a temporary name matching a
 * series would make the numbering count half-written files, and a tool-name collision would let one
 * registration shadow the other.
 */

import { expect, test } from "bun:test";
import {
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
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_HEADING,
	VERIFY_REPORT_UNPINNED_NOTICE,
	VERIFY_REPORT_UNPINNED_REASON,
	INTENT_TRANSCRIPT_ENTRY_TYPE,
	STEP_ENTRY_TYPE,
	VERIFY_CONTINUATION_ENTRY_TYPE,
	TOOL_NAME_VERIFY_REPORT_SAVE,
	verifyReportAutoSaveFailedNotice,
	verifyReportAutoSaveFailedStderrNotice,
	verifyReportAutoSavedNotice,
	verifyReportAutoSavedStderrNotice,
} from "../src/constants.ts";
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
