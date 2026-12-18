/**
 * The failure-pattern record of saved verification reports (add-failure-patterns task 3.1/3.2,
 * design Decision 4).
 *
 * Saving a re-verification report can update `openspec/failure-patterns.md`, and only that. The write
 * waits for `agent_settled` of a run that ended without a stop — a `agent_before_settle` is not enough,
 * since the host can still interrupt there and that boundary can continue the run; each held body merges
 * once; and every case the spec
 * keeps out of the store — a run stopped right after its save, an errored run, `None`, a missing
 * section, a normal-mode report, the default verification, a `--store` verification — leaves the file
 * byte-identical while the report itself still lands where it always did. A location that stands where
 * the store belongs but opens as no regular file is neither created into nor written over, and the
 * record's only cost there is one notice line, mode-split like every other one in this layer.
 */

import { afterAll, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	FAIL_PATTERN_RECORD_FAILED_NOTICE,
	FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE,
	TOOL_NAME_VERIFY_REPORT_SAVE,
} from "../src/constants.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerVerifyReportSaving } from "../src/verify/register.ts";
import type { AgentMessage } from "../src/types/host.ts";
import {
	assistantMessage,
	asExtensionApi,
	erasedToolContext,
	fakeModel,
	slashCommandInfo,
} from "./host/fake-pi.ts";
import { AUTO_SELECTION, FakePi, fakeCatalog, makeInputEvent, makeSettledEvent } from "./routing/fake-pi.ts";

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

interface Setup {
	pi: FakePi;
	/** The change directory every save of this session resolves to. */
	changeDir: string;
	/** Where the failure-pattern store sits for this session's project root. */
	store: string;
	ctx: ExtensionContext;
	notices: string[];
	stderrLines: string[];
	/** The registered save tool, driven the way the host would. */
	saveTool: FakePi["tools"][number];
}

/**
 * The save day the record stamps a touched row with: the running day, in the store's form.
 *
 * The record takes the clock of the process, like every other write here, so a test names the same day
 * rather than handing the layer one of its own. Rows whose own date is later than today still move to it:
 * the rule is "the day of this save", not "never backwards".
 */
const SAVE_DAY = (() => {
	const now = new Date();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${String(now.getFullYear())}-${month}-${day}`;
})();

async function setup(options: { mode?: "tui" | "print"; projectRoot?: boolean } = {}): Promise<Setup> {
	const changeDir = await mkdtemp(join(tmpdir(), "spirits-fp-change-"));
	const project = await mkdtemp(join(tmpdir(), "spirits-fp-project-"));
	await mkdir(join(project, "openspec"));
	dirs.push(changeDir, project);
	const pi = new FakePi();
	const routing = registerDualModelRouting(asExtensionApi(pi));
	const stderrLines: string[] = [];
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: routing.phase,
		listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta"] }),
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot: changeDir }),
		// The store's one source of location; `projectRoot: false` stands for a layer wired without it.
		...(options.projectRoot === false ? {} : { projectRoot: async () => project }),
		writeStderr: (line) => void stderrLines.push(line),
	});
	pi.slashCommands = [
		slashCommandInfo("opsx-verify", "prompt"),
		slashCommandInfo("skill:sprt-opsx-verify-deep", "skill"),
		slashCommandInfo("opsx-apply", "prompt"),
	];
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const catalog = fakeCatalog({
		mode: options.mode ?? "tui",
		available: [fakeModel("anthropic", "claude-sonnet-4-5")],
		authedProviders: ["anthropic"],
		model: AUTO_SELECTION,
	});
	const saveTool = pi.tools.find((tool) => tool.name === TOOL_NAME_VERIFY_REPORT_SAVE);
	if (!saveTool) throw new Error("the verify layer did not register its tool");
	return {
		pi,
		changeDir,
		store: join(project, "openspec", "failure-patterns.md"),
		ctx: catalog.ctx,
		notices: catalog.notices,
		stderrLines,
		saveTool,
	};
}

/** End a run the way the host does: `agent_end` with the messages the run produced. */
async function runEnded(setup: Setup, messages: AgentMessage[]): Promise<void> {
	await setup.pi.fire("agent_end", { type: "agent_end", messages }, setup.ctx);
}

/**
 * The two boundaries that end a run: `agent_before_settle` announces (and may nudge), then `agent_settled`
 * says the run was not stopped — and only there does the failure-pattern record write (C-3).
 *
 * The deep report itself is written at `agent_end`. A record made inside the first handler could be followed
 * by `agent_settled(aborted)` or by a continuation the nudge asked for, so that handler only holds its
 * verdict; the second one spends the batch the run left.
 */
async function settleBoundary(setup: Setup, outcome: "completed" | "aborted" | "error" = "completed"): Promise<unknown[]> {
	const results = await setup.pi.fire(
		"agent_before_settle",
		{ type: "agent_before_settle", entries: [], continue: false, outcome, context: { canContinue: true } },
		setup.ctx,
	);
	await setup.pi.fire("agent_settled", makeSettledEvent(outcome === "aborted"), setup.ctx);
	return results;
}

type AnswerPart = NonNullable<NonNullable<Parameters<typeof assistantMessage>[1]>["content"]>[number];

function answer(...parts: AnswerPart[]): AgentMessage {
	return assistantMessage("", { content: parts });
}

/** An assistant message for a run the host did not let finish (the retry-exhausted shape). */
function answerEnding(stopReason: "aborted" | "error", ...parts: AnswerPart[]): AgentMessage {
	return assistantMessage("", { content: parts, stopReason });
}

/** Save through the registered tool, the way the model's call reaches it. */
async function saveThrough(setup: Setup, body: string) {
	return await setup.saveTool.execute(
		"call-0",
		{ body },
		undefined,
		undefined,
		erasedToolContext(setup.saveTool, { mode: "tui" }),
	);
}

// --- the store fixture ---------------------------------------------------------------------------

/** The two seeded rows: untouched by any report that does not name them, byte for byte. */
const SEED_CRLF =
	"CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | alpha | 2026-12-10";
const SEED_ESCAPE =
	"画面に出す外部由来の文字列 | propose, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | gamma | 2026-12-11";
const SEED = ["# 失敗の型", "", SEED_CRLF, SEED_ESCAPE].join("\n");

/** The reported form of the seeded CRLF row: no change list, no date, and a contradicting avoidance on purpose. */
const REPORT_CRLF = "CRLF の改行 | apply | 報告が書いた別の避け方 | d-verify1.md";
const REPORT_NEW = "記録の境界 | propose, apply | レポート保存の瞬間ではなく run 完了境界でマージし、中断と error は保持を落とす | d-verify1.md";
const REPORT_STOPPED = "中断 run の保持 | apply | この行はどの中断・error 経路でも保管に出てはならない | d-verify1.md";

/** A re-verification report whose real `### Failure Patterns` section holds `section`. */
function reverify(section: string): string {
	return [
		"## Deep Verification Report: beta",
		"",
		"- Verification target: abc..def (uncommitted changes: no)",
		"- Mode: reverification (previous report: d-verify1.md)",
		"",
		"### Verdict",
		"FAIL",
		"",
		"### Failure Patterns",
		section,
		"",
		"### Next Steps",
		"- FAIL：修正指示の項目だけを apply で修正し、再検証モードで実行する",
	].join("\n");
}

/** The same report as a normal-mode run's: the `- Mode:` gate keeps its section unread. */
function normalMode(section: string): string {
	return reverify(section).replace("- Mode: reverification (previous report: d-verify1.md)", "- Mode: normal");
}

// --- the two save routes record (spec 新しい型が行として足される, 既にある型は change 名と日付だけ動く) --

test("an auto-saved re-verification report adds a row and moves only the touched one", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	// The auto-save writes at `agent_end`: the report is on disk before any boundary speaks.
	await runEnded(s, [answer({ type: "text", text: reverify([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n")) })]);
	expect((await readdir(s.changeDir)).sort()).toEqual(["d-verify1.md"]);
	const results = await settleBoundary(s);
	// The announcement ran as it always does, and no nudge follows a saved report.
	expect(results.filter((r) => r !== undefined)).toEqual([]);

	const lines = (await Bun.file(s.store).text()).split("\n");
	// The touched row: the stored avoidance and stages win over the report's, `beta` joins the change
	// list, and the save date moves it (spec 既にある型は change 名と日付だけ動く).
	expect(lines[2]).toBe(
		`CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | alpha, beta | ${SAVE_DAY}`,
	);
	// The untouched neighbour row and the header stand exactly where they were, and the file keeps the one
	// line break it had: no blank line grows at the end (C-5).
	expect(lines[3]).toBe(SEED_ESCAPE);
	expect(lines.length).toBe(5);
	// The new name lands as a five-field row with the pinned change name and the save date filled in.
	expect(lines[4]).toBe(
		`記録の境界 | propose, apply | レポート保存の瞬間ではなく run 完了境界でマージし、中断と error は保持を落とす | beta | ${SAVE_DAY}`,
	);
});

test("the save tool's own report is recorded at the boundary that ends its finished run", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	expect((await saveThrough(s, reverify(`- ${REPORT_NEW}`))).isError).toBeUndefined();
	// The run ends with a plain answer: the auto-save stays out of it (the report exists), and the
	// record reads the saved body, not the answer.
	await runEnded(s, [answer({ type: "text", text: "レポートを保存しました。" })]);
	await settleBoundary(s);
	expect((await readdir(s.changeDir)).sort()).toEqual(["d-verify1.md"]);
	const text = await Bun.file(s.store).text();
	expect(text).toContain(
		`記録の境界 | propose, apply | レポート保存の瞬間ではなく run 完了境界でマージし、中断と error は保持を落とす | beta | ${SAVE_DAY}`,
	);
	// Neither seeded row moved: this report named neither.
	expect(text.split("\n")[2]).toBe(SEED_CRLF);
	expect(text.split("\n")[3]).toBe(SEED_ESCAPE);
});

test("a second verification of the same change leaves the store exactly as the first left it", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	// First verification of beta: the CRLF row gains `beta`, and a new name arrives.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	const body = reverify([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n"));
	await runEnded(s, [answer({ type: "text", text: body })]);
	await settleBoundary(s);
	const afterFirst = await Bun.file(s.store).text();

	// A second verification of the same change, reporting the same two rows: the change list grows by
	// nothing, no row is appended twice, and no byte of the file moves (spec 同じ change の 2 回では回数は増えない).
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: body })]);
	await settleBoundary(s);

	const afterSecondText = await Bun.file(s.store).text();
	expect(afterSecondText).toBe(afterFirst);
	const lines = afterSecondText.split("\n");
	expect(lines.length).toBe(5);
	expect(lines[2]).toContain("alpha, beta");
	// The untouched row still stands, and both reports are on disk, one series.
	expect(lines[3]).toBe(SEED_ESCAPE);
	expect((await readdir(s.changeDir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
});

// --- the cases that leave the file alone (spec 節が無い・「なし」では変わらない, 記録しない run 群) ----

test("a missing section, a None-only one, and a normal-mode report all leave the store untouched", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	// (a) An auto-saved deep report without any `### Failure Patterns`.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: "# Deep report\n\n- verdict: PASS\n" })]);
	await settleBoundary(s);
	// (b) A re-verification whose section says `None`.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify("None") })]);
	await settleBoundary(s);
	// (c) A report shaped like a re-verification but headed normal: its real rows stay unread.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: normalMode([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n")) })]);
	await settleBoundary(s);

	// The file never moved...
	expect(await Bun.file(s.store).text()).toBe(SEED);
	// ...while all three reports landed, at the same places as without the record.
	expect((await readdir(s.changeDir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
});

test("a save kept by a run the user stopped never reaches the store", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	// A tool save, then the stop: the settle boundary of a stopped run is `agent_settled(aborted)`, and
	// what it drops includes the save (spec 保存直後に中断した run).
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	expect((await saveThrough(s, reverify(`- ${REPORT_STOPPED}`))).isError).toBeUndefined();
	await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
	expect(await Bun.file(s.store).text()).toBe(SEED);
	expect(await readdir(s.changeDir)).toEqual(["d-verify1.md"]);

	// The same for an auto-saved version of a second stopped run.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify(`- ${REPORT_STOPPED}`) })]);
	await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
	expect(await Bun.file(s.store).text()).toBe(SEED);
	// The continuation of the interrupted verification ends finished and carries its own rows; only
	// these are recorded (中断 run のあと続く正常な run は各自の保持で記録する).
	await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify(`- ${REPORT_CRLF}`) })]);
	await settleBoundary(s);
	const text = await Bun.file(s.store).text();
	expect(text).toContain(
		`CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | alpha, beta | ${SAVE_DAY}`,
	);
	expect(text).not.toContain("中断 run の保持");
	expect((await readdir(s.changeDir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
});

test("a run that ended in an error leaves its saved version out of the store", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	// The d-verify3 W-2 shape: the run's own final message carries the error verdict, while the
	// boundary that follows is fired as a calm one. The version is filed, and not recorded.
	await runEnded(s, [answerEnding("error", { type: "text", text: reverify([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n")) })]);
	expect(await readdir(s.changeDir)).toEqual(["d-verify1.md"]);
	await settleBoundary(s);
	expect(await Bun.file(s.store).text()).toBe(SEED);
});

test("a verification that ran against a store records nothing", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	// `--store s1` is actually specified: neither save route may touch the project's store.
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta --store s1"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify(`- ${REPORT_NEW}`) })]);
	await settleBoundary(s);
	expect(await readdir(s.changeDir)).toEqual(["d-verify1.md"]);
	expect(await Bun.file(s.store).text()).toBe(SEED);
});

test("the default verification never records, through its own save route", async () => {
	const s = await setup();
	await writeFile(s.store, SEED, "utf8");
	await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
	// A body that carries a full reverification-shaped section: the series gate keeps it out regardless.
	expect((await saveThrough(s, reverify([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n")))).isError).toBeUndefined();
	await runEnded(s, [answer({ type: "text", text: "検証を保存しました。" })]);
	await settleBoundary(s);
	expect(await readdir(s.changeDir)).toEqual(["verify1.md"]);
	expect(await Bun.file(s.store).text()).toBe(SEED);
	// No record notice either: nothing about this window's saving changed.
	expect(s.notices.filter((line) => line === FAIL_PATTERN_RECORD_FAILED_NOTICE)).toEqual([]);
});

test("a layer wired without the project-root reader records nothing and saves as before", async () => {
	const s = await setup({ projectRoot: false });
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify([`- ${REPORT_CRLF}`, `- ${REPORT_NEW}`].join("\n")) })]);
	const results = await settleBoundary(s);
	expect(results.filter((r) => r !== undefined)).toEqual([]);
	// The report landed; no store was created anywhere under the project, and nothing was said.
	expect(await readdir(s.changeDir)).toEqual(["d-verify1.md"]);
	expect(await readdir(join(s.store, ".."))).toEqual([]);
	expect(s.notices.filter((line) => line.includes("failure patterns"))).toEqual([]);
});

// --- the record's failure is one line (spec 記録の失敗を 1 行で伝える) ------------------------------

test("a directory where the store belongs is neither written into nor replaced, and the report still lands", async () => {
	const s = await setup();
	await mkdir(s.store);
	const marker = join(s.store, "not-a-store.md");
	await writeFile(marker, "中のファイルはそのまま\n", "utf8");
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify(`- ${REPORT_NEW}`) })]);
	const results = await settleBoundary(s);
	// The report is where it always is, and the run is not made to fail.
	expect(await Bun.file(join(s.changeDir, "d-verify1.md")).text()).toStartWith("## Deep Verification Report");
	expect(results.filter((r) => r !== undefined)).toEqual([]);
	// Nothing was created over or into the location: it is still the directory with its one file.
	expect(await readdir(s.store)).toEqual(["not-a-store.md"]);
	// The one cost is a notice line, on the interactive side.
	expect(s.notices.filter((line) => line === FAIL_PATTERN_RECORD_FAILED_NOTICE)).toHaveLength(1);
});

test("a linked store is never written through, and a stdout session reads the failure on stderr", async () => {
	const s = await setup({ mode: "print" });
	const base = await mkdtemp(join(tmpdir(), "spirits-fp-link-"));
	dirs.push(base);
	const target = join(base, "kept.md");
	await writeFile(target, SEED, "utf8");
	await symlink(target, s.store);
	await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta", undefined, "interactive"), s.ctx);
	await runEnded(s, [answer({ type: "text", text: reverify(`- ${REPORT_NEW}`) })]);
	await settleBoundary(s);
	// The link stands and its target holds exactly what it held: no create, no overwrite (spec
	// 既在で読めない保管では元の内容とレポートが残る).
	expect((await lstat(s.store)).isSymbolicLink()).toBe(true);
	expect(await Bun.file(target).text()).toBe(SEED);
	// The report is saved as it is without any record, and the failure line rides stderr — no notify.
	expect(await readdir(s.changeDir)).toEqual(["d-verify1.md"]);
	expect(s.stderrLines.filter((line) => line === FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE)).toHaveLength(1);
	expect(s.notices).toEqual([]);
});
