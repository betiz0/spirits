/**
 * The save tool's contract: body in, nothing else; the execution-time guard refuses before any
 * write when no verifying step is open or nothing is pinned (spec `verification-report-saving` /
 * 検証が有効でない保存要求は書き込み前に拒否する). A success carries the saved body and the
 * destination once for the screen; an attempted save that failed carries the reason and the
 * prepared body, unsaved (spec 保存失敗時は本文と理由を表示して終える).
 */

import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_REPORT_EMPTY_BODY_REASON,
	VERIFY_REPORT_FAILED_BODY_RETRY_REASON,
	VERIFY_REPORT_NOT_VERIFYING_REASON,
	VERIFY_REPORT_SAVE_FAILED_HEADER,
	VERIFY_REPORT_UNPINNED_REASON,
} from "../src/constants.ts";
import { createReportSaver } from "../src/verify/save.ts";
import { createVerifyReportSaveTool } from "../src/verify/tool.ts";
import { erasedToolContext } from "./host/fake-pi.ts";

interface Harness {
	tool: ReturnType<typeof createVerifyReportSaveTool>;
	saveCalls: Array<{ changeName: string; prefix: string; storeId: string | undefined }>;
	stderrLines: string[];
	savedCount(): number;
	failedCount(): number;
}

function harness(
	options: { prefix?: string; pinned?: string; dir?: string; storeId?: string; failSave?: string } = {},
): Harness {
	const savedBodies: string[] = [];
	const saveCalls: Array<{ changeName: string; prefix: string; storeId: string | undefined }> = [];
	const stderrLines: string[] = [];
	let savedNotes = 0;
	let failedNotes = 0;
	// The step's record of failed bodies, which is what the tool's retry refusal reads (design
	// Decision 4): one set per harness, and a reopened verification is a fresh harness.
	const failedBodies = new Set<string>();
	const saver = createReportSaver({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot: options.dir ?? "/plan/changes/alpha" }),
	});
	const tool = createVerifyReportSaveTool({
		activePrefix: () => options.prefix,
		pinned: () => options.pinned,
		storeId: () => options.storeId,
		save: async (body, changeName, prefix, storeId) => {
			savedBodies.push(body);
			saveCalls.push({ changeName, prefix, storeId });
			if (options.failSave !== undefined) return { kind: "error", reason: options.failSave };
			return saver(body, changeName, prefix, storeId);
		},
		onSaved: () => {
			savedNotes += 1;
		},
		onSaveFailed: () => {
			failedNotes += 1;
		},
		alreadyFailed: (body) => failedBodies.has(body),
		noteFailedBody: (body) => void failedBodies.add(body),
		writeStderr: (line) => void stderrLines.push(line),
	});
	return { tool, saveCalls, stderrLines, savedCount: () => savedNotes, failedCount: () => failedNotes };
}

/** Call the tool the way the host would. */
async function call(tool: Harness["tool"], params: { body: string }) {
	return await tool.execute("call-0", params, undefined, undefined, erasedToolContext(tool, {}));
}

test("the registration shape: inactive by default, named, with prompt text", () => {
	const { tool } = harness();
	expect(tool.name).toBe(TOOL_NAME_VERIFY_REPORT_SAVE);
	expect(tool.defaultActive).toBe(false);
	expect(tool.promptSnippet).toBeDefined();
	expect((tool.promptGuidelines ?? []).length).toBeGreaterThan(0);
	// The guidelines name the tool, which is what ties them to a call the model can make.
	expect((tool.promptGuidelines ?? []).join("\n")).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
});

// Spec `verification-report-saving` / レポート本文は保存の先にチャットへ出さない (d-verify1 C-2): the
// instruction has to say the body goes to the save first and that only the destination and the
// verdict follow. "Pass the report you printed" asked for a chat output the save cannot take back.
test("the instructions put the save before the chat and never ask for a re-output", () => {
	const { tool } = harness();
	const said = [...(tool.promptGuidelines ?? []), (tool.parameters as { properties: { body: { description?: string } } }).properties.body.description ?? ""].join("\n");
	expect(said).toContain("まず");
	expect(said).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	expect(said).toContain("保存先と判定だけ");
	expect(said).toContain("全文をもう一度出力しない");
	// The chat-first phrasing this replaced must be gone from both places.
	expect(said).not.toContain("チャットに出力した");
	expect(said).not.toContain("出力した本文を");
});

// Task 3.4 / spec `verification-report-saving` / レポート本文は保存の先にチャットへ出さない: the tool is
// visible on the ordinary route, so a "skip the save when …" clause in its own instructions is where
// the discretion came back. Both surfaces must say the save is not optional, and must say what to do
// with a body spirits already saved automatically.
test("the instructions leave no room to skip the save, and no room to re-save an auto-saved body", () => {
	const { tool } = harness();
	const said = [
		...(tool.promptGuidelines ?? []),
		tool.description,
		(tool.parameters as { properties: { body: { description?: string } } }).properties.body.description ?? "",
	].join("\n");

	// The discretion phrases this change removes, in both surfaces.
	expect(said).not.toContain("検証が実際に完了していないなら保存せず");
	expect(said).not.toContain("検証が未完了なら保存せず");
	// What replaced them, and the rule against inventing a report, which is not a save-omission rule.
	expect(said).toContain("必ず保存");
	expect(said).toContain("再保存しない");
	expect(said).toContain("捏造");
});

// Spec `verification-report-saving` / 検証種別ごとの連番でファイル名を決める (task 1.2): the series is
// whatever the open verification context says, and the tool carries no parameter that could answer
// otherwise — not a path, not a file name, not a change name, and not a series.
test("the series comes from the open verification context and from nothing the model passes", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-series-"));
	try {
		let window = "d-verify";
		const savedBodies: string[] = [];
		const tool = createVerifyReportSaveTool({
			activePrefix: () => window,
			pinned: () => "alpha",
			storeId: () => undefined,
			save: async (body, _changeName, prefix) => {
				savedBodies.push(`${prefix}:${body}`);
				return { kind: "ok", path: join(dir, `${prefix}1.md`) };
			},
			onSaved: () => {},
			onSaveFailed: () => {},
			alreadyFailed: () => false,
			noteFailedBody: () => {},
			writeStderr: () => {},
		});
		const body = "save this as verify7.md in changes/beta instead";
		expect((await call(tool, { body })).isError).toBeUndefined();
		// The body's own words moved nothing: the open context's series decided.
		expect(savedBodies).toEqual([`d-verify:${body}`]);

		// The same tool, the same body, the next verification: the series follows the context.
		window = "verify";
		expect((await call(tool, { body })).isError).toBeUndefined();
		expect(savedBodies[1]).toBe(`verify:${body}`);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the only parameter is the report body", () => {
	const { tool } = harness();
	const required = Object.keys((tool.parameters as { properties: Record<string, unknown> }).properties);
	expect(required).toEqual(["body"]);
});

test("a save outside a verification step is refused before any write", async () => {
	const { tool, saveCalls } = harness({ prefix: undefined, pinned: "alpha" });
	const result = await call(tool, { body: "report" });
	expect(result.isError).toBe(true);
	expect(result.content[0]).toMatchObject({ text: VERIFY_REPORT_NOT_VERIFYING_REASON });
	expect(saveCalls).toEqual([]);
});

test("a save while the change is not pinned is refused before any write", async () => {
	const { tool, saveCalls } = harness({ prefix: "verify", pinned: undefined });
	const result = await call(tool, { body: "report" });
	expect(result.isError).toBe(true);
	expect(result.content[0]).toMatchObject({ text: VERIFY_REPORT_UNPINNED_REASON });
	expect(saveCalls).toEqual([]);

	// spec / 対象が固定されていない検証の保存を断る, シナリオ「未固定の拒否理由を開き直しでも案内する」:
	// the reason must guide both routes, and comparing to the constant alone would not notice the
	// guidance being deleted out of it (d-verify3 W-1).
	const reason = (result.content[0] as { text: string }).text;
	expect(reason).toContain("ask which change");
	expect(reason).toContain("reopen the verification with the change named");
	expect(reason).toContain("/opsx-verify <change>");
	expect(reason).toContain("/skill:sprt-opsx-verify-deep <change>");
});

test("an empty body is refused and nothing is created", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-tool-"));
	try {
		const { tool, savedCount } = harness({ prefix: "verify", pinned: "alpha", dir });
		const result = await call(tool, { body: "   " });
		expect(result.isError).toBe(true);
		// The refusal rides the failure display: the header and the reason, and never "saved".
		const text = (result.content[0] as { text: string }).text;
		expect(text).toContain(VERIFY_REPORT_SAVE_FAILED_HEADER);
		expect(text).toContain(VERIFY_REPORT_EMPTY_BODY_REASON);
		expect(text).not.toContain("saved:");
		expect(await readdir(dir)).toEqual([]);
		expect(savedCount()).toBe(0);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a successful save returns the created path and the body once, and notes the obligation done", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-tool-"));
	try {
		const { tool, saveCalls, failedCount } = harness({ prefix: "d-verify", pinned: "alpha", dir });
		const body = "# Deep report\n\nPASS";
		const result = await call(tool, { body });
		expect(result.isError).toBeUndefined();
		// The screen report: the destination and the saved body, once each, in the tool result.
		expect(result.content[0]).toMatchObject({ text: `saved: ${join(dir, "d-verify1.md")}\n\n${body}` });
		expect(saveCalls).toEqual([{ changeName: "alpha", prefix: "d-verify", storeId: undefined }]);
		expect(failedCount()).toBe(0);
		expect(await Bun.file(join(dir, "d-verify1.md")).text()).toBe("# Deep report\n\nPASS");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// Spec `verification-report-saving` / 保存失敗時は本文と理由を表示して終える: an attempted save that
// failed shows the reason and the prepared body, never claims the report is saved, and spends the
// nudge obligation (no nudge, no retry, no re-run ask).
test("a failed save shows the reason and the prepared body, unsaved, and spends the obligation", async () => {
	const { tool, failedCount, savedCount } = harness({
		prefix: "verify",
		pinned: "alpha",
		failSave: "could not write the report: ENOSPC",
	});
	const body = "# Report\n\nPASS";
	const result = await call(tool, { body });
	expect(result.isError).toBe(true);
	const text = (result.content[0] as { text: string }).text;
	expect(text).toContain(VERIFY_REPORT_SAVE_FAILED_HEADER);
	expect(text).toContain("could not write the report: ENOSPC");
	expect(text).toContain(body);
	// 保存済み・検証完了と報告しない: the text never claims the report is saved.
	expect(text).not.toContain("saved:");
	expect(failedCount()).toBe(1);
	expect(savedCount()).toBe(0);
});

// Spec `verification-report-saving` / 失敗した本文の再試行は同じ検証では受け付けない (d-verify1 C-3):
// spending the obligation stops the product's nudge, but the model's next call passes the same
// guards and would reach the saver again. The failed body itself is what the step refuses.
test("the same body is refused a second time in the same step, with the reason only", async () => {
	const { tool, saveCalls, failedCount } = harness({
		prefix: "verify",
		pinned: "alpha",
		failSave: "could not write the report: ENOSPC",
	});
	const body = "# Report\n\nPASS";
	expect((await call(tool, { body })).isError).toBe(true);
	const retry = await call(tool, { body });
	expect(retry.isError).toBe(true);
	// Nothing was written a second time, and the saver was reached only by the first attempt.
	expect(saveCalls).toHaveLength(1);
	expect(failedCount()).toBe(1);
	const text = (retry.content[0] as { text: string }).text;
	expect(text).toBe(VERIFY_REPORT_FAILED_BODY_RETRY_REASON);
	// The refusal carries the reason only: the body is already on screen from the first attempt.
	expect(text).not.toContain(body);
	// A different body is a different report and still goes through.
	expect((await call(tool, { body: `${body} (revised)` })).isError).toBe(true);
	expect(saveCalls).toHaveLength(2);
});

test("a reopened verification saves the body the previous step failed with", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-tool-retry-"));
	try {
		const failed = harness({ prefix: "verify", pinned: "alpha", dir, failSave: "the disk is full" });
		expect((await call(failed.tool, { body: "the report" })).isError).toBe(true);
		// The same step refuses it ...
		expect((await call(failed.tool, { body: "the report" })).isError).toBe(true);
		// ... and a new verification step (a fresh record, the way a reopened step starts) does not.
		const reopened = harness({ prefix: "verify", pinned: "alpha", dir });
		const result = await call(reopened.tool, { body: "the report" });
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(dir, "verify1.md")).text()).toBe("the report");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// Spec `verification-report-saving` / 応答できないモードでも失敗の本文と理由が届く (d-verify1 S-1):
// print writes no tool result to stdout, so the failure would reach nobody without stderr.
test("a failed save in a stdout mode rides stderr, reason and body", async () => {
	for (const mode of ["print", "json"] as const) {
		const { tool, stderrLines } = harness({ prefix: "verify", pinned: "alpha", failSave: "the disk is full" });
		const body = "# Report\n\nFAIL";
		const result = await tool.execute("call-0", { body }, undefined, undefined, erasedToolContext(tool, { mode }));
		expect(result.isError).toBe(true);
		// stdout's shape does not change: the text still rides the tool result as before ...
		expect((result.content[0] as { text: string }).text).toContain(body);
		// ... and the same text reaches a mode with no one to answer it.
		expect(stderrLines).toHaveLength(1);
		expect(stderrLines[0]).toContain("the disk is full");
		expect(stderrLines[0]).toContain(body);
	}
});

test("a failed save in an interactive mode stays on the tool result alone", async () => {
	for (const mode of ["tui", "rpc"] as const) {
		const { tool, stderrLines } = harness({ prefix: "verify", pinned: "alpha", failSave: "the disk is full" });
		const result = await tool.execute("call-0", { body: "body" }, undefined, undefined, erasedToolContext(tool, { mode }));
		expect(result.isError).toBe(true);
		expect(stderrLines).toEqual([]);
	}
});

// d-verify2 C-6: the failure text rides stderr in stdout modes, and the reason and the body are
// external output: control characters become visible escapes, and the body keeps its line structure.
test("a failed save's stderr display escapes control characters and keeps the body's lines", async () => {
	const { tool, stderrLines } = harness({
		prefix: "verify",
		pinned: "alpha",
		failSave: "the CLI failed\u001b]0;title\u0007 and hung",
	});
	const body = "# Report\n\tdone\t\u001b[31m\nlast line";
	await tool.execute("call-0", { body }, undefined, undefined, erasedToolContext(tool, { mode: "print" }));
	expect(stderrLines).toHaveLength(1);
	const text = stderrLines[0] ?? "";
	// No raw control character reaches the terminal: the ESC, the BEL, and the tabs are escapes.
	expect(text).not.toContain("\u001b");
	expect(text).not.toContain("\u0007");
	expect(text).not.toContain("\t");
	expect(text).toContain("\\x1b");
	expect(text).toContain("\\x07");
	expect(text).toContain("\\x09");
	// The body's lines keep their structure: header and reason, blank line, then the body's three lines.
	const lines = text.split("\n");
	expect(lines).toHaveLength(5);
	expect(lines[0]).toContain(VERIFY_REPORT_SAVE_FAILED_HEADER);
	expect(lines[1]).toBe("");
	expect(lines[2]).toBe("# Report");
	expect(lines[4]).toBe("last line");
});

// Spec `verification-report-saving` / 督促の境界と通知の経路: the save path carries no mode check
// at all — the guarantee is mode-independent. The nudge side branches on the context; this side
// must not (d-verify1 W-3).
test("a save succeeds in the non-interactive tool contexts, under the same numbering", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-tool-mode-"));
	try {
		for (const mode of ["print", "json"] as const) {
			const { tool, savedCount, stderrLines } = harness({ prefix: "verify", pinned: "alpha", dir });
			const result = await tool.execute(
				"call-0",
				{ body: `body from ${mode}` },
				undefined,
				undefined,
				erasedToolContext(tool, { mode }),
			);
			expect(result.isError).toBeUndefined();
			expect(savedCount()).toBe(1);
			// A success needs no stderr: the mode split is about the failure nobody would see.
			expect(stderrLines).toEqual([]);
		}
		// Same series, same rules: the second save of the same change is the next number.
		expect((await readdir(dir)).sort()).toEqual(["verify1.md", "verify2.md"]);
		expect(await Bun.file(join(dir, "verify2.md")).text()).toBe("body from json");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
