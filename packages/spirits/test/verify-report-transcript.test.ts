/**
 * The verification report's run-end block (spec `verification-report-saving` /
 * レポートを先に保存し保存済み本文をモード分担で表示する).
 *
 * The block is driven through the whole verify layer rather than through `transcript.ts` alone, because
 * the rule under test is which **run** gets a block: the save, the auto-save, the fallback that files a
 * refused body, and the nudge all live in `register.ts` and all decide it. Each case runs the same
 * events a session does — an opening input, a save through the registered tool, `agent_end`, the settle
 * boundary — and then reads the entries the runtime appended.
 *
 * The renderer cases sit at the bottom: they need no run at all, only the component the host would draw.
 */

import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initTheme } from "@earendil-works/pi-coding-agent";
import type { EntryRenderOptions, ExtensionContext, SessionEntry, Theme } from "@earendil-works/pi-coding-agent";
import {
	TOOL_NAME_VERIFY_REPORT_SAVE,
	STEP_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX,
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_HEADING,
} from "../src/constants.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerVerifyReportSaving } from "../src/verify/register.ts";
import type { ChangeNameList, ChangeRootResolver } from "../src/verify/change-root.ts";
import {
	assistantMessage,
	asExtensionApi,
	customEntry,
	erasedToolContext,
	nextEntryId,
	slashCommandInfo,
} from "./host/fake-pi.ts";
import type { AgentMessage } from "../src/types/host.ts";
import { AUTO_SELECTION, FakePi, fakeCatalog, makeInputEvent, makeSettledEvent } from "./routing/fake-pi.ts";
import { sessionEntryToContextMessages, SessionManager } from "./pi-runtime/session-manager.ts";

interface Setup {
	pi: FakePi;
	dir: string;
	ctx: ExtensionContext;
	mode: "tui" | "rpc" | "print" | "json";
	notices: string[];
	saveTool: FakePi["tools"][number];
	/** The routing's phase, so a case can stand for a reload restoring a step. */
	phase: ReturnType<typeof registerDualModelRouting>["phase"];
	dispose(): Promise<void>;
}

async function setup(
	mode: "tui" | "rpc" | "print" | "json" = "tui",
	overrides: {
		resolveChangeRoot?: ChangeRootResolver;
		listChangeNames?: (storeId: string | undefined) => Promise<ChangeNameList>;
		reportFallbackRoot?: () => string;
		/** The entries `ctx.sessionManager.getBranch()` reports, for a runtime that came back into a session. */
		branch?: readonly SessionEntry[];
		/** A host of the case's own, for a runtime whose appends land somewhere else too. */
		host?: FakePi;
	} = {},
): Promise<Setup> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-transcript-"));
	const pi = overrides.host ?? new FakePi();
	const routing = registerDualModelRouting(asExtensionApi(pi));
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: routing.phase,
		listChangeNames: overrides.listChangeNames ?? (async () => ({ kind: "ok", names: ["alpha", "beta"] })),
		resolveChangeRoot: overrides.resolveChangeRoot ?? (async () => ({ kind: "ok", changeRoot: dir })),
		reportFallbackRoot: overrides.reportFallbackRoot,
		writeStderr: () => {},
	});
	pi.slashCommands = [slashCommandInfo("opsx-verify", "prompt"), slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const catalog = fakeCatalog({
		mode,
		available: [],
		authedProviders: ["anthropic"],
		model: AUTO_SELECTION,
		...(overrides.branch === undefined ? {} : { branch: overrides.branch }),
	});
	const saveTool = pi.tools.find((tool) => tool.name === TOOL_NAME_VERIFY_REPORT_SAVE);
	if (!saveTool) throw new Error("the verify layer did not register its tool");
	return {
		pi,
		dir,
		ctx: catalog.ctx,
		mode,
		notices: catalog.notices,
		saveTool,
		phase: routing.phase,
		dispose: async () => void (await rm(dir, { recursive: true, force: true })),
	};
}

/** End a run the way the host does: `agent_end` with the messages the run produced. */
async function runEnded(s: Setup, messages: AgentMessage[]): Promise<void> {
	await s.pi.fire("agent_end", { type: "agent_end", messages }, s.ctx);
}

/** The settle boundary, with the host's own verdict on the run it ends. */
async function settleBoundary(s: Setup, outcome: "completed" | "aborted" | "error" = "completed"): Promise<unknown[]> {
	return await s.pi.fire(
		"agent_before_settle",
		{ type: "agent_before_settle", entries: [], continue: false, outcome, context: { canContinue: true } },
		s.ctx,
	);
}

/** An assistant message whose text blocks stand for one run's answer. */
function answer(text: string): AgentMessage {
	return assistantMessage("", { content: [{ type: "text", text }] });
}

/** Save through the registered tool, the way the model's call reaches it. */
async function saveThrough(s: Setup, body: string) {
	return await s.saveTool.execute("call-0", { body }, undefined, undefined, erasedToolContext(s.saveTool, { mode: s.mode }));
}

/** The blocks this runtime appended, whatever else it wrote to the session. */
function displayed(pi: FakePi): Array<{ customType: string; data: unknown }> {
	return pi.entries.filter((entry) => entry.customType === VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE);
}

/** The blocks a branch carries, whoever appended them. */
function displayedOn(branch: readonly SessionEntry[]): SessionEntry[] {
	return branch.filter((entry) => entry.type === "custom" && entry.customType === VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE);
}

// ---------------------------------------------------------------------------
// 4.1 the block, and the modes that get none
// ---------------------------------------------------------------------------

test("a saved report is read back off the disk and put on the transcript at the run's end", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n- verdict: PASS\n\nlast line")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toEqual([
			{
				customType: VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
				data: { path: join(s.dir, "d-verify1.md"), content: "# Report\n\n- verdict: PASS\n\nlast line" },
			},
		]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The block is a screen event. RPC forwards the session's own events and print / json have no screen, so
// what those modes must not gain is the entry and the `entry_appended` the host would derive from it;
// their whole-body guarantee stays on the tool result event, which this file does not re-measure.
for (const mode of ["rpc", "print", "json"] as const) {
	test(`${mode} appends no report entry`, async () => {
		const s = await setup(mode);
		try {
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
			expect((await saveThrough(s, "# Report\n\n- verdict: PASS")).isError).toBeUndefined();
			await runEnded(s, [answer("保存しました。")]);
			await settleBoundary(s);

			expect(displayed(s.pi), mode).toEqual([]);
			// The routing's own step record is all this session appends: the display adds no entry, and so
			// nothing for the host to forward as an `entry_appended`.
			expect(s.pi.entries.map((entry) => entry.customType), mode).toEqual([STEP_ENTRY_TYPE]);
			expect(s.pi.errors, mode).toEqual([]);
		} finally {
			await s.dispose();
		}
	});
}

test("a run that saved nothing appends nothing", async () => {
	const s = await setup();
	try {
		// The default verification is the series the auto-save never writes, so the report here exists only
		// as the nudge's unanswered ask — and an unanswered ask has no file to read back.
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await runEnded(s, [answer("# Report the model never saved")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toEqual([]);
		expect(await readdir(s.dir)).toEqual([]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a report that cannot be read back shows nothing and fails nothing", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		const path = join(s.dir, "d-verify1.md");
		expect((await saveThrough(s, "# Report\n")).isError).toBeUndefined();
		// The save succeeded, and the file is gone by the time the run ends: a display never takes a run
		// down, and the save's own notice has already named the destination.
		await rm(path);
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toEqual([]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// ---------------------------------------------------------------------------
// 4.2 one block per run
// ---------------------------------------------------------------------------

// pi ends a run at its settle boundary more than once — an automatic retry that settles twice, and the
// continuation the nudge asks for — and each end is a `agent_before_settle` for the same run. The memory
// side of the guard is what answers the second one.
test("one run that reaches the boundary twice appends one block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "# Report\n")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);
		await settleBoundary(s);

		expect(displayed(s.pi)).toHaveLength(1);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The slot is a runtime's memory, so a `/reload` ends the run it belonged to in the strongest sense
// available: the report the first runtime displayed is not on offer a second time, and a restored run
// that saves nothing shows nothing.
test("a reload does not repeat the run before it", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "# Report\n")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);
		expect(displayed(s.pi)).toHaveLength(1);

		// The branch the first runtime left, display entry included.
		const branch = s.pi.entries.map((entry, index) => customEntry(entry.customType, entry.data, `restored-${index}`));
		const second = await setup("tui", { branch });
		try {
			// Stands for a `/reload`: the command surface puts the step back, and this layer's start handler
			// adopts the window that goes with it.
			second.phase.restoreStep("sprt-opsx-verify-deep");
			await second.pi.fire("session_start", { reason: "reload" }, second.ctx);
			await second.pi.fire("input", makeInputEvent("alpha"), second.ctx);
			await runEnded(second, [answer("保存はしていません")]);
			await settleBoundary(second);

			expect(displayed(second.pi)).toEqual([]);
			expect(displayedOn(branch)).toHaveLength(1);
			expect(second.pi.errors).toEqual([]);
		} finally {
			await second.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// One block per run, not one per verification: the continuing default verification's next run that saves
// its own report gets its own block, because the slot the previous boundary spent is empty again.
test("each run that saves gets its own block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "# First report")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);
		expect(displayed(s.pi)).toHaveLength(1);

		// A plain input on the same verification: the step continues, the window stays, and this run saves
		// the next number.
		await s.pi.fire("input", makeInputEvent("そこをもう少し詳しく"), s.ctx);
		expect((await saveThrough(s, "# Revised report")).isError).toBeUndefined();
		await runEnded(s, [answer("保存し直しました。")]);
		await settleBoundary(s);

		const blocks = displayed(s.pi);
		expect(blocks).toHaveLength(2);
		expect(blocks[1]?.data).toMatchObject({ path: join(s.dir, "verify2.md"), content: "# Revised report" });
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The route `save-worked-after-the-step-closed` measures on the wire: the deep verification's step is
// closed by its own settle, the save route stays open with it, and a later plain input's run saves
// through the tool. That run has no step and no run identifier to be keyed on, and its boundary still
// puts its own report on the screen (spec レポートを先に保存し保存済み本文をモード分担で表示する).
test("the run that saves after the deep verification's step closed gets its block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer("検証しました。保存はしていません")]);
		await settleBoundary(s);
		// Routing closes a step that does not continue at `agent_settled`, so the step is gone from here on.
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.phase.step()).toBeUndefined();
		expect(displayed(s.pi)).toEqual([]);

		await s.pi.fire("input", makeInputEvent("保存していないので保存して"), s.ctx);
		expect((await saveThrough(s, "# Saved after the step closed")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toHaveLength(1);
		expect(displayed(s.pi)[0]?.data).toMatchObject({ content: "# Saved after the step closed" });
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The other direction of the same rule: a save belongs to the run that made it, and a run the user
// stopped never leaves its save for the next run's boundary to display.
test("a stopped run's save does not surface at the next run's boundary", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "# Report of the run that was stopped")).isError).toBeUndefined();
		// The stopped run ends at the abort boundary, without ever reaching the settle one.
		await runEnded(s, [answer("# Partial")]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect(displayed(s.pi)).toEqual([]);

		// The continuation answers and saves nothing: the previous run's file is not its report to show.
		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer("続きを答えました")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toEqual([]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// spec シナリオ「督促で続いた run だけに出す」: the first run never saved, so the boundary asked; the run
// the ask continued is the one that saved, and it is the one that shows. Nothing reaches back to the
// first run, because nothing was on disk when it ended.
test("the run a save nudge continued is the one that shows", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await runEnded(s, [answer("検証しました、保存はしていません")]);

		const asked = await settleBoundary(s);
		expect(asked.filter((result) => result !== undefined)).toHaveLength(1);
		expect(displayed(s.pi)).toEqual([]);

		// The continuation saves, and its own boundary is the one with a file to read.
		expect((await saveThrough(s, "# Report\n\n- verdict: PASS")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toHaveLength(1);
		expect(displayed(s.pi)[0]?.data).toMatchObject({ path: join(s.dir, "verify1.md"), content: "# Report\n\n- verdict: PASS" });
	} finally {
		await s.dispose();
	}
});

// ---------------------------------------------------------------------------
// 4.3 the runs whose body the screen already has
// ---------------------------------------------------------------------------

// The auto-save files the run's own answer, which is on the screen as that answer; the notice names the
// destination. A block here would print the same text a second time.
test("an auto-saved run appends no block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer("# Deep report the model only answered with")]);
		await settleBoundary(s);

		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(s.notices.filter((line) => line.includes(join(s.dir, "d-verify1.md")))).toHaveLength(1);
		expect(displayed(s.pi)).toEqual([]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// A stopped run has its partial answer on the screen and its version announced by `agent_settled`, which
// is where a stopped run ends. Neither that route nor a boundary that reports the stop appends.
test("an interrupted run appends no block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer("# Partial report\n\n- verdict: unknown (stopped)")]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(displayed(s.pi)).toEqual([]);

		// And for a host that does end a stopped run at the boundary: the outcome is the reading, not the
		// arrival of the event.
		const other = await setup();
		try {
			await other.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), other.ctx);
			expect((await saveThrough(other, "# Report the stopped run had already saved")).isError).toBeUndefined();
			await settleBoundary(other, "aborted");
			expect(displayed(other.pi)).toEqual([]);
			expect(other.pi.errors).toEqual([]);
		} finally {
			await other.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// spec シナリオ「保存に失敗した run は別ブロックを出さない」: the tool result already showed the reason and the
// body, and the run's boundary files that same body outside the change. The file exists; the screen has
// had its text since the failure, and the fallback's destination is the existing notice's to tell.
test("a run whose save failed appends no block, fallback save included", async () => {
	const fallback = await mkdtemp(join(tmpdir(), "spirits-verify-transcript-fallback-"));
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "error", reason: "the openspec root is missing" }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "the body the model could not save")).isError).toBe(true);
		await runEnded(s, [answer("the answer that follows the failed save")]);
		await settleBoundary(s);

		expect(await Bun.file(join(fallback, "alpha", "d-verify1.md")).text()).toBe("the body the model could not save");
		expect(displayed(s.pi)).toEqual([]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
		await rm(fallback, { recursive: true, force: true });
	}
});

// ---------------------------------------------------------------------------
// 4.5 the default verification is under the same rule
// ---------------------------------------------------------------------------

test("the default verification's report is shown by the same rule", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "# Verify report\n\n- 14 要件すべて対応")).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		expect(displayed(s.pi)).toEqual([
			{
				customType: VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
				data: { path: join(s.dir, "verify1.md"), content: "# Verify report\n\n- 14 要件すべて対応" },
			},
		]);
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// ---------------------------------------------------------------------------
// 4.4 the renderer
// ---------------------------------------------------------------------------

/** The theme a renderer is handed. A stub is enough: the component is built here, never drawn. */
const stubTheme = { fg: (_color: string, text: string) => text } as unknown as Theme;

const renderOptions: EntryRenderOptions = {
	expanded: false,
	keyText: () => "",
	keyHint: (_key, description) => description,
};

/** The registration's renderer for this session's report entries. */
function rendererOf(pi: FakePi): ReturnType<FakePi["entryRenderers"]["get"]> {
	return pi.entryRenderers.get(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE);
}

/** A verify layer on its own, for a case that needs no run. */
function bareLayer(pi: FakePi = new FakePi()): FakePi {
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: { step: () => undefined, stepStartedByInput: () => false },
		listChangeNames: async () => ({ kind: "ok", names: [] }),
	});
	return pi;
}

// The deep series' folded state: the extracted digest over a heading naming the operation that reveals
// the file (spec 深い検証の run 終端ブロックは要点を描く). These entries stand for what a run appended;
// building the digest from a report is `verify-report-digest.test.ts`, and deciding which run appends one
// is the flow above.
const DIGESTED_FULL_TAIL = "末尾の行です（全文専用）。";
const DIGESTED_FULL_BODY = `# Report\n\n## Verdict\n\n- PASS\n\n${DIGESTED_FULL_TAIL}\n`;
const DIGESTED_SUMMARY_TAIL = "要点の行のみ（digest 専用）。";
const DIGESTED_SUMMARY = `### Verdict\n\n- FAIL — synthetic.\n\n- C-1 something broken here.\n\n${DIGESTED_SUMMARY_TAIL}`;
const expandedRenderOptions: EntryRenderOptions = { ...renderOptions, expanded: true };

/** A saved report a digest can be built from: the two required sections and one listed item. */
const REPORT_WITH_SECTIONS = [
	"### Verdict",
	"**FAIL — synthetic.** the report a digest can be built from.",
	"",
	"### Findings",
	"",
	"#### CRITICAL",
	"- **[C-1] sample finding。**",
].join("\n");

test("a folded deep-series entry draws its digest under a heading naming the expand operation", () => {
	// `getMarkdownTheme()` is a proxy over the theme a running session initializes, so a test that draws
	// one has to initialize it the way the host does before it can be rendered.
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{ path: "/work/changes/a/d-verify1.md", content: DIGESTED_FULL_BODY, digest: DIGESTED_SUMMARY },
		nextEntryId(),
	);

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";

	expect(lines).toContain(VERIFY_REPORT_TRANSCRIPT_HEADING);
	expect(lines).toContain("/work/changes/a/d-verify1.md");
	expect(lines).toContain(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX);
	expect(lines).toContain(DIGESTED_SUMMARY_TAIL);
	expect(lines).not.toContain(DIGESTED_FULL_TAIL);
});

// spec シナリオ「TUI は全文を表示する」: the same entry under the expand operation.
test("the expand operation switches that entry to the whole file", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{ path: "/work/changes/a/d-verify1.md", content: DIGESTED_FULL_BODY, digest: DIGESTED_SUMMARY },
		nextEntryId(),
	);

	const lines = renderer?.(entry, expandedRenderOptions, stubTheme)?.render(120).join("\n") ?? "";

	expect(lines).toContain(DIGESTED_FULL_TAIL);
	expect(lines).not.toContain(DIGESTED_SUMMARY_TAIL);
	// The suffix named an operation that has already been taken; the expanded heading is the plain one.
	expect(lines).not.toContain(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX);
});

// spec シナリオ「描かれる時点で展開されていれば全文を表示する」: `addCustomEntryToChat` hands a freshly
// created component the current expansion state, so a deep block added while Ctrl+O is already on never
// draws its digest at all — there is no first paint of the summary to switch away from.
test("an entry created while already expanded shows the whole file", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{ path: "/work/changes/a/d-verify2.md", content: DIGESTED_FULL_BODY, digest: DIGESTED_SUMMARY },
		nextEntryId(),
	);

	const lines = renderer?.(entry, expandedRenderOptions, stubTheme)?.render(120).join("\n") ?? "";

	expect(lines).toContain(DIGESTED_FULL_TAIL);
	expect(lines).not.toContain(DIGESTED_SUMMARY_TAIL);
});

// spec シナリオ「既定の検証も同じ表示規則を使う」: the default series never carries a digest, so both
// expansion states draw the whole file — the rule this change keeps for `verify<N>.md`.
test("the default verification is under the same rule whatever the expansion state", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, { path: "/work/changes/a/verify1.md", content: DIGESTED_FULL_BODY }, nextEntryId());

	for (const options of [renderOptions, expandedRenderOptions]) {
		const lines = renderer?.(entry, options, stubTheme)?.render(120).join("\n") ?? "";
		expect(lines).toContain(DIGESTED_FULL_TAIL);
		expect(lines).not.toContain(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX);
	}
});

// A deep-series entry without a digest: the report had no readable Verdict or Findings section, or the record was
// stored by a version before digests existed. Both keep the whole text, as they did before this change.
test("digest-less records keep the whole body, closed included", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, { path: "/work/changes/a/d-verify9.md", content: DIGESTED_FULL_BODY }, nextEntryId());

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";

	expect(lines).toContain(DIGESTED_FULL_TAIL);
	expect(lines).not.toContain(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX);
});

// The file keeps what was saved; only the screen sees the escape. A report that quotes CLI output can
// carry a raw control character, and the line structure has to survive the neutralizing.
test("the renderer neutralizes control characters and keeps the body's lines", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const body = "# Report\n\n\u001b[31mred\u001b[0m\n\n末尾の行です。\n";
	const entry = customEntry(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, { path: "/work/a/verify1.md", content: body }, nextEntryId());

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";

	// The host's own markdown theme paints with escape sequences; what must not survive is the body's.
	expect(lines).not.toContain("\u001b[31m");
	expect(lines).toContain("\\x1b[31mred\\x1b[0m");
	// The body's line structure survives the neutralizing: its rows stay rows, so the block still reads as
	// a report rather than as one long line.
	const rows = lines.split("\n");
	expect(rows.filter((row) => row.includes("\\x1b[31mred")).length).toBe(1);
	expect(rows.filter((row) => row.includes("末尾の行です。")).length).toBe(1);
});

// The digest is display-made Markdown like the file, and while folded it is all the screen gets — so
// the escaping has to run on it too, not only on the full body (design Decision 8).
test("the renderer neutralizes control characters in a digest body too", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{
			path: "/work/a/d-verify3.md",
			content: `# Report\n\nplain file。\n\n${DIGESTED_FULL_TAIL}\n`,
			digest: "### Verdict\n\n- C-1 \u001b[31mred\u001b[0m。\n",
		},
		nextEntryId(),
	);

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";

	// The host's own markdown theme paints with escape sequences; what must not survive is the digest's.
	expect(lines).not.toContain("\u001b[31m");
	expect(lines).toContain("\\x1b[31mred\\x1b[0m");
	// While folded, the file itself stays off the screen: the escaped rows belong to the digest.
	expect(lines).not.toContain(DIGESTED_FULL_TAIL);
	const rows = lines.split("\n");
	expect(rows.filter((row) => row.includes("\\x1b[31mred")).length).toBe(1);
});

// The destination is the CLI's answer for a change directory, and a folded heading is the only place the
// user learns which file this block is: both states escape it once, over the shared title (d-verify1 C-3).
test("the heading neutralizes a control character in the saved path, folded and expanded", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const dirty = "/work/a\u001b[31md-verify4.md";
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{ path: dirty, content: DIGESTED_FULL_BODY, digest: DIGESTED_SUMMARY },
		nextEntryId(),
	);

	for (const options of [renderOptions, expandedRenderOptions]) {
		const lines = renderer?.(entry, options, stubTheme)?.render(120).join("\n") ?? "";
		expect(lines).not.toContain(dirty);
		expect(lines).toContain("/work/a\\x1b[31md-verify4.md");
	}
});

// A CRLF report keeps its sections, and the paste material under `### Fix Instructions` has to stay pasterable: the
// folded body normalizes CRLF before the neutralizing, so no visible `\x0d` rides any of its lines while the
// entry and the file keep what they hold (d-verify1 C-4).
test("a folded digest of a CRLF report shows no carriage-return escapes", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const crlfDigest = "### Verdict\r\n\r\n- FAIL — synthetic.\r\n\r\n### Fix Instructions\r\n~~~text\r\n  paste line\r\n~~~";
	const entry = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{ path: "/work/a/d-verify5.md", content: `# Report\r\n\r\n${DIGESTED_FULL_TAIL}\r\n`, digest: crlfDigest },
		nextEntryId(),
	);

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";

	expect(lines).not.toContain("\\x0d");
	expect(lines).toContain("paste line");
	// Folded, only the digest is drawn: the file's own last line stays off this screen.
	expect(lines).not.toContain(DIGESTED_FULL_TAIL);
	// The expanded state keeps its own pre-existing rendering of the file body.
	expect(renderer?.(entry, expandedRenderOptions, stubTheme)?.render(120).join("\n") ?? "").not.toContain("paste line");
});

test("a renderer that cannot read its data returns undefined", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	// A stored entry whose data reads like a trap: the host draws an error box for a renderer that throws,
	// and a report that cannot be drawn is no reason to take the conversation down.
	const hostile = customEntry(
		VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
		{
			get path(): string {
				throw new Error("unreadable record");
			},
		},
		nextEntryId(),
	);

	expect(renderer?.(hostile, renderOptions, stubTheme)).toBeUndefined();
});

// ---------------------------------------------------------------------------
// 3.4 the block is stored display data: no context message, and a restored record redraws it
// ---------------------------------------------------------------------------

// The same parts `harness-intent-transcript.test.ts` puts together for the intent display: pi's own
// in-memory session under the fake host, so "no context message" is said by the session's projector
// rather than repeated back by a double.
class SessionRecordingHost extends FakePi {
	readonly session = SessionManager.inMemory("/work");

	override appendEntry(customType: string, data?: unknown): void {
		super.appendEntry(customType, data);
		this.session.appendCustomEntry(customType, data);
	}
}

/** The branch entries of the report type a real session now carries. */
function storedOn(session: SessionManager): Array<Extract<SessionEntry, { type: "custom" }>> {
	return session
		.getBranch()
		.filter((entry): entry is Extract<SessionEntry, { type: "custom" }> => entry.type === "custom" && entry.customType === VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE);
}

// spec シナリオ「別ブロックはモデルのコンテキストに入らない」: the deep run's block lands on the session,
// and the session's own projection gives the model nothing from it.
test("a stored report block projects to no context message", async () => {
	const host = new SessionRecordingHost();
	const s = await setup("tui", { host });
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, REPORT_WITH_SECTIONS)).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		const stored = storedOn(host.session);
		expect(stored).toHaveLength(1);
		expect(sessionEntryToContextMessages(stored[0])).toEqual([]);
		// And the deep record carries its digest beside the body, which is what a redraw reads.
		expect((stored[0]?.data as { digest?: string }).digest).toContain("- C-1 sample finding。");
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// spec シナリオ「会話を再開すると記録から描画される」: the entry a resumed session still draws is the one
// its record carries, and folded it shows the summary — not the file's section structure.
test("a restored deep record redraws its folded digest", async () => {
	initTheme(undefined, false);
	const host = new SessionRecordingHost();
	const s = await setup("tui", { host });
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, REPORT_WITH_SECTIONS)).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		const restored = storedOn(host.session)[0];
		if (restored === undefined) throw new Error("the session kept no report entry");
		const lines = rendererOf(bareLayer())?.(restored, renderOptions, stubTheme)?.render(120).join("\n") ?? "";
		expect(lines).toContain(VERIFY_REPORT_TRANSCRIPT_HEADING);
		expect(lines).toContain(VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX);
		// (The markdown theme paints between the list marker and the ID, so the item line is matched
		// without its dash.)
		expect(lines).toContain("C-1 sample finding。");
		// The severity group heading exists only in the file, which the folded state does not draw.
		expect(lines).not.toContain("CRITICAL");
	} finally {
		await s.dispose();
	}
});

// Only the deep series gains the summary: the default verification's block keeps the plain whole-file
// display (spec 既定の検証も同じ表示規則を使う), so the same body run through both windows yields a digested
// entry for `d-verify1.md` and a digest-less one for `verify1.md`.
test("only the deep series puts a digest on its block", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, REPORT_WITH_SECTIONS)).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		const deepEntry = displayed(s.pi)[0];
		expect(deepEntry?.data).toMatchObject({ path: join(s.dir, "d-verify1.md"), content: REPORT_WITH_SECTIONS });
		expect((deepEntry?.data as { digest?: string }).digest).toContain("- C-1 sample finding。");

		// The default verification opens its own window and saves the same body.
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, REPORT_WITH_SECTIONS)).isError).toBeUndefined();
		await runEnded(s, [answer("保存しました。")]);
		await settleBoundary(s);

		const blocks = displayed(s.pi);
		expect(blocks).toHaveLength(2);
		expect(blocks[1]?.data).toEqual({ path: join(s.dir, "verify1.md"), content: REPORT_WITH_SECTIONS });
		expect(s.pi.errors).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The block is the one part of the verify layer a host can refuse without costing a report: the tool, the
// auto-save, and the nudge all stay registered, and the transcript simply never subscribes.
test("a runtime that refuses renderers keeps the save layer and gains no subscription", () => {
	class RendererRefusingHost extends FakePi {
		override registerEntryRenderer(): void {
			throw new Error("renderers are not available in this runtime");
		}
	}
	const pi = new RendererRefusingHost();

	expect(() => bareLayer(pi)).not.toThrow();

	expect(pi.tools.some((tool) => tool.name === TOOL_NAME_VERIFY_REPORT_SAVE)).toBe(true);
	// The layer's own boundary handler is there; the display added no second one.
	expect(pi.handlersFor("agent_before_settle")).toBe(1);
	expect(pi.handlersFor("input")).toBe(1);
});
