/**
 * The one-time nudge: an unsaved, pinned verification gets exactly one continuation, then exactly
 * one notice, then silence; a pending (un-pinned) settle is neither; non-interactive modes get the
 * stderr notice only; a restored step never nudges (spec `verification-report-saving` /
 * 保存されるまで検証を完了として扱わない, 督促の境界).
 */

import { expect, test } from "bun:test";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_NUDGE_CUSTOM_TYPE,
	VERIFY_REPORT_NUDGE_MESSAGE,
	VERIFY_REPORT_FAILED_BODY_RETRY_REASON,
	VERIFY_REPORT_UNPINNED_NOTICE,
	VERIFY_REPORT_UNPINNED_STDERR_NOTICE,
	VERIFY_REPORT_UNSAVED_NOTICE,
	VERIFY_REPORT_UNSAVED_STDERR_NOTICE,
} from "../src/constants.ts";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerVerifyReportSaving } from "../src/verify/register.ts";
import type { ChangeRootResolver } from "../src/verify/change-root.ts";
import { asExtensionApi, assistantMessage, erasedToolContext, fakeModel, slashCommandInfo } from "./host/fake-pi.ts";
import { AUTO_SELECTION, FakePi, fakeCatalog, makeInputEvent, makeRequest, makeSettledEvent } from "./routing/fake-pi.ts";

interface Setup {
	pi: FakePi;
	/** The phase the wiring reads; the restore test drives it the way the session record would. */
	phase: ReturnType<typeof registerDualModelRouting>["phase"];
	dir: string;
	/** The report's second destination, outside the change directory (design Decision 15). */
	fallbackDir: string;
	ctx: ExtensionContext;
	notices: string[];
	stderrLines: string[];
	/** How many change-name reads happened: `pin.offer` is its only caller, so zero proves nothing was offered. */
	listCalls(): number;
	/** Fire `agent_before_settle` the way the host does at the last boundary, and read the answers. */
	settle(): Promise<unknown[]>;
	/** Say the step's request resolved, so a following plain input does not close the step. */
	resolved(): void;
	dispose(): Promise<void>;
}

async function setup(
	mode: "tui" | "rpc" | "print" | "json" = "tui",
	overrides: { resolveChangeRoot?: ChangeRootResolver; reportFallbackRoot?: () => string } = {},
): Promise<Setup> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-nudge-"));
	// The fallback gets its own directory, outside the change: a test that blocks the change still has
	// somewhere for the report to go, and nothing is written under the agent directory these tests share.
	const fallbackDir = await mkdtemp(join(tmpdir(), "spirits-verify-nudge-fallback-"));
	const pi = new FakePi();
	const routing = registerDualModelRouting(asExtensionApi(pi));
	const stderrLines: string[] = [];
	let lists = 0;
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: routing.phase,
		// Several changes on purpose: an omitted name then asks instead of auto-selecting, which is
		// the state the pending-settle and un-pinned-close cases below need (task 1.1 of the
		// auto-select change: the un-pinned fixtures must not fire the auto-select).
		listChangeNames: async () => {
			lists += 1;
			return { kind: "ok", names: ["alpha", "beta"] };
		},
		resolveChangeRoot: overrides.resolveChangeRoot ?? (async () => ({ kind: "ok", changeRoot: dir })),
		reportFallbackRoot: overrides.reportFallbackRoot ?? (() => fallbackDir),
		writeStderr: (line) => void stderrLines.push(line),
	});
	pi.slashCommands = [
		slashCommandInfo("opsx-verify", "prompt"),
		slashCommandInfo("skill:sprt-opsx-verify-deep", "skill"),
	];
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const catalog = fakeCatalog({
		mode,
		available: [fakeModel("anthropic", "claude-sonnet-4-5")],
		authedProviders: ["anthropic"],
		model: AUTO_SELECTION,
	});
	return {
		pi,
		phase: routing.phase,
		dir,
		fallbackDir,
		ctx: catalog.ctx,
		notices: catalog.notices,
		stderrLines,
		listCalls: () => lists,
		settle: () =>
			pi.fire(
				"agent_before_settle",
				{ type: "agent_before_settle", entries: [], continue: false, outcome: "completed", context: { canContinue: true } },
				catalog.ctx,
			),
		resolved: () => void pi.route()(makeRequest(), catalog.ctx),
		dispose: async () => {
			await rm(dir, { recursive: true, force: true });
			await rm(fallbackDir, { recursive: true, force: true });
		},
	};
}

/** End a run with the answer the model gave, the way the host's `agent_end` does. */
async function endedRun(s: Setup, text: string): Promise<void> {
	await s.pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage(text)] }, s.ctx);
}

/**
 * A change root whose write cannot land: the saver's `mkdir` reaches through `blocked`, which is a
 * regular file. Stands for the disk-side failures the auto-save has to report honestly.
 */
async function blockedRoot(dir: string): Promise<{ resolver: ChangeRootResolver; path: string; clear(): Promise<void> }> {
	const blocker = join(dir, "blocked");
	await writeFile(blocker, "not a directory\n");
	const path = join(blocker, "alpha");
	return {
		resolver: async () => ({ kind: "ok", changeRoot: path }),
		path,
		clear: async () => {
			await rm(blocker, { force: true });
			await mkdir(path, { recursive: true });
		},
	};
}

/** The one nudge answer shape the host accepts: a custom_message draft and `continue`. */
function isNudge(result: unknown): boolean {
	const r = result as { continue?: boolean; entries?: Array<{ type?: string; customType?: string; content?: string }> };
	return (
		r?.continue === true &&
		r.entries?.length === 1 &&
		r.entries[0]?.type === "custom_message" &&
		r.entries[0]?.customType === VERIFY_NUDGE_CUSTOM_TYPE &&
		r.entries[0]?.content === VERIFY_REPORT_NUDGE_MESSAGE
	);
}

test("a pinned, unsaved settle nudges once, then notices once, then stays quiet", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);

		const first = await s.settle();
		expect(first.filter(isNudge)).toHaveLength(1);

		const second = await s.settle();
		expect(second.filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);

		const third = await s.settle();
		expect(third.filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// ---------------------------------------------------------------------------
// The auto-save and the nudge, in the one route (always-save-deep-verify-report section 3)
// ---------------------------------------------------------------------------

// Spec `verification-report-saving` / 深い検証のレポートは spirits が自動で保存する and
// / 検証レポートが未保存のまま run が終わったら 1 回だけ督促する (task 3.1, re-read by the user decision that a
// deep verification always leaves its report on disk): the auto-save's result decides what the settle
// produces. A deep verification is never nudged, because the report is either written or its loss has
// just been said with its reason; the nudge stays the default verification's route.
test("a deep verification neither nudges nor claims a report unsaved when its write landed", async () => {
	// (a) A deep verification whose auto-save wrote the report: no nudge, and nothing claims it unsaved.
	const saved = await setup();
	try {
		await saved.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), saved.ctx);
		await endedRun(saved, "the deep report");
		expect((await saved.settle()).filter(isNudge)).toHaveLength(0);
		expect(saved.notices.filter((line) => line.includes("not saved"))).toEqual([]);
		expect(await readdir(saved.dir)).toEqual(["d-verify1.md"]);
	} finally {
		await saved.dispose();
	}

	// (b) A deep verification whose change could not hold the report: the fallback takes it, so the settle
	// still neither nudges nor calls the verification unsaved (design Decision 15).
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-nudge-blocked-"));
	const blocked = await blockedRoot(base);
	const failed = await setup("tui", { resolveChangeRoot: blocked.resolver });
	try {
		await failed.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), failed.ctx);
		await endedRun(failed, "the deep report");
		const results = await failed.settle();
		expect(results.filter(isNudge)).toHaveLength(0);
		expect(failed.notices.filter((line) => line.includes("not saved"))).toEqual([]);
		expect(
			failed.notices.filter((line) => line.includes(join(failed.fallbackDir, "alpha", "d-verify1.md"))),
		).toHaveLength(1);
		// The change owns its directory under the fallback root (d-verify2 W-2).
		expect((await readdir(failed.fallbackDir)).sort()).toEqual(["alpha"]);
		// Nothing was written under the change's parent: the blocker is still the only thing there.
		expect(await readdir(base)).toEqual(["blocked"]);
	} finally {
		await failed.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// The continuation of a stopped deep run is a saved verification too: its write ends the run inside the
// auto-save, so neither the stopped run nor the run that finishes it is asked for a save, and nothing
// calls the verification unsaved (design Decision 16).
test("a deep verification continued after a stop neither nudges nor claims a report unsaved", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await endedRun(s, "# partial report");
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await s.settle()).filter(isNudge)).toHaveLength(0);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toEqual([]);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await endedRun(s, "# completed report\n\n### Verdict\n\n- verdict: PASS");
		const results = await s.settle();

		expect(results.filter(isNudge)).toHaveLength(0);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toEqual([]);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
	} finally {
		await s.dispose();
	}
});

// The one case where a deep verification is told to be incomplete: nowhere would take the report. The
// user hears the reason and the fact, and the settle does not also ask the model for a save that has
// just been attempted and lost.
test("a deep verification whose every destination failed says the report is not on disk, without a nudge", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-nudge-nowhere-"));
	const blocked = await blockedRoot(base);
	// A regular file where the fallback directory would be, so both writes fail.
	const stateBlocker = join(base, "state");
	await writeFile(stateBlocker, "not a directory\n");
	const s = await setup("tui", {
		resolveChangeRoot: blocked.resolver,
		reportFallbackRoot: () => join(stateBlocker, "unsaved"),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await endedRun(s, "the deep report");
		const results = await s.settle();
		expect(results.filter(isNudge)).toHaveLength(0);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);
		expect(s.notices.filter((line) => line.includes("could not"))).toHaveLength(1);
		expect((await readdir(base)).sort()).toEqual(["blocked", "state"]);
	} finally {
		await s.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// Task 3.2: the default verification keeps the nudge and never gains an auto-save.
test("the default verification is still nudged and never auto-saved", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await endedRun(s, "a report the model never saved");
		expect((await s.settle()).filter(isNudge)).toHaveLength(1);
		// Nothing by the default series and nothing by the deep series either.
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("the nudge does not trust the event-side canContinue flag (it is false before drafts)", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		// Measured on pi 1.6.0: at a normally completed settle the event context reports
		// canContinue=false, because its last message is the assistant's. The host re-checks after
		// committing the nudge draft, which is what actually decides.
		const results = await pi_fire_false(s);
		expect(results.filter(isNudge)).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

async function pi_fire_false(s: Setup): Promise<unknown[]> {
	return s.pi.fire(
		"agent_before_settle",
		{ type: "agent_before_settle", entries: [], continue: false, outcome: "completed", context: { canContinue: false } },
		s.ctx,
	);
}

test("the nudge text allows answering \"not finished\" instead of a report", () => {
	// Decision 8: the pressure to save must not become pressure to invent.
	expect(VERIFY_REPORT_NUDGE_MESSAGE).toContain("do not invent one");
});

test("a settle after the save does not nudge and does not notice", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		const tool = s.pi.tools.find((t) => t.name === "spirits_verify_report_save")!;
		await tool.execute("call-0", { body: "the report" }, undefined, undefined, erasedToolContext(tool, {}));

		expect((await s.settle()).filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines).toEqual([]);
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("the report");
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 明示的な保存失敗後は督促しない (design Decision 4): an
// attempted save that failed spends the obligation — the settle neither asks again nor notices,
// because the failure display (reason + prepared body) already ended it. The nudge stays for a
// save never attempted.
test("a save that failed spends the obligation: the settle neither nudges nor notices", async () => {
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "error", reason: "the openspec CLI failed (exit 1): boom" }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		const tool = s.pi.tools.find((t) => t.name === "spirits_verify_report_save")!;
		const call = (body: string) =>
			tool.execute("call-0", { body }, undefined, undefined, erasedToolContext(tool, { mode: "tui" }));
		const result = await call("the report");
		expect(result.isError).toBe(true);
		// The failure display carried the reason and the prepared body, unsaved.
		const text = (result.content[0] as { text: string }).text;
		expect(text).toContain("boom");
		expect(text).toContain("the report");
		expect(await readdir(s.dir)).toEqual([]);

		// The settle at the nudge boundary: the obligation is spent — no nudge, no notice, no retry.
		expect((await s.settle()).filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines).toEqual([]);

		// The model's own retry (d-verify1 C-3): the guards it passes are the same ones, so the failed
		// body itself is what this step refuses — the reason only, and nothing written a second time.
		const retry = await call("the report");
		expect(retry.isError).toBe(true);
		expect((retry.content[0] as { text: string }).text).toBe(VERIFY_REPORT_FAILED_BODY_RETRY_REASON);
		expect(await readdir(s.dir)).toEqual([]);
		expect((await s.settle()).filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 検証プロンプトの再生成に依存しない (d-verify1 W-2,
// d-verify3 W-1): the fixture is a same-named prompt template whose regenerated body says the
// opposite of this change ("output only, do not save a file"). The expanded body is fed through the
// input path the way the run carries it, and the nudge still comes exactly once: the step name is
// the layer's only route to the workflow, and it never reads a template.
test("a regenerated verify prompt template body still earns exactly one nudge", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-prompt-"));
	const templateFile = join(dir, ".pi", "prompts", "opsx-verify.md");
	await mkdir(dirname(templateFile), { recursive: true });
	await writeFile(
		templateFile,
		"---\ndescription: verify (regenerated by a newer openspec CLI)\n---\n" +
			"検証結果をチャットに出力するだけでよく、ファイルへの保存はしないでください。対象: $ARGUMENTS\n",
	);
	// pi's own expansion of the template with the command's argument text.
	const expanded = (await Bun.file(templateFile).text()).replace("$ARGUMENTS", "alpha");
	expect(expanded).toContain("保存はしないでください");

	const s = await setup();
	try {
		s.pi.slashCommands = [slashCommandInfo("opsx-verify", "prompt")];
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		// The regenerated body joins the run in progress. A line the person steers with is nobody's
		// answer to a clarification and opens nothing, whatever its text says about saving.
		await s.pi.fire("input", makeInputEvent(expanded, "steer"), s.ctx);

		const first = await s.settle();
		expect(first.filter(isNudge)).toHaveLength(1);
		// The continuation asks in spirits' own words, not the template's.
		const second = await s.settle();
		expect(second.filter((result) => result !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);
		// Two phrases of the regenerated body, not one: the notices are spirits' own wording end to end.
		const said = s.notices.join("\n");
		expect(said).not.toContain("保存はしないでください");
		expect(said).not.toContain("チャットに出力するだけでよく");
	} finally {
		await s.dispose();
		await rm(dir, { recursive: true, force: true });
	}
});

test("the layer subscribes to the lifecycle events and the target section, and to no prompt body", () => {
	// The structural half of the prompt-regression guarantee: the only prompt-side event is
	// `before_agent_start`, and it carries the target the pin holds (design Decision 6) — no template
	// body, no `context` event, and nothing that reads what the verify prompt says.
	const alone = new FakePi();
	registerVerifyReportSaving(asExtensionApi(alone), {
		phase: { step: () => undefined, stepStartedByInput: () => false },
		listChangeNames: async () => ({ kind: "ok", names: [] }),
	});
	expect([...alone.handlers.keys()].sort()).toEqual([
		"agent_before_settle",
		"agent_end",
		"agent_settled",
		"before_agent_start",
		"input",
		"session_start",
		"session_tree",
	]);
});

test("a pending settle nudges nothing and does not spend the one nudge", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();

		// The run ended asking which change. Nothing to save to, nobody to blame — the only thing said
		// is the candidates the user has to answer with.
		expect((await s.settle()).filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line === VERIFY_REPORT_UNSAVED_NOTICE)).toEqual([]);

		// The user's answer pins the target; the nudge slot is still there for this step.
		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		const first = await s.settle();
		expect(first.filter(isNudge)).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("an aborted run is not nudged (the boundary never fires; the settle keeps the state)", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		// pi skips `agent_before_settle` on an abort and goes to `agent_settled` directly.
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines).toEqual([]);

		// The next real settle of the continuing step still owns its one nudge.
		const next = await s.settle();
		expect(next.filter(isNudge)).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("rpc nudges like tui", async () => {
	const s = await setup("rpc");
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha", undefined, "rpc"), s.ctx);
		expect((await s.settle()).filter(isNudge)).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("print and json modes never ask for the continuation and say it on stderr only", async () => {
	for (const mode of ["print", "json"] as const) {
		const s = await setup(mode);
		try {
			await s.pi.fire("input", makeInputEvent("/opsx-verify alpha", undefined, mode === "json" ? "rpc" : "interactive"), s.ctx);
			const results = await s.settle();
			expect(results.filter((r) => r !== undefined)).toEqual([]);
			expect(s.stderrLines.filter((line) => line === VERIFY_REPORT_UNSAVED_STDERR_NOTICE)).toHaveLength(1);
			// The stdout-side surfaces (ui notice) stay untouched: the output form does not change.
			expect(s.notices).toEqual([]);
		} finally {
			await s.dispose();
		}
	}
});

// Spec `verification-report-saving` / 対象を固定できないまま終わった検証を伝える (d-verify3 S-1): the
// two routes where no answer can pin anything any more still tell the user, once, that no report exists.
test("a deep verification that settles asking which change says no report was saved", async () => {
	const s = await setup();
	try {
		s.pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// The deep verification does not continue: the routing's own settle handler closed the step before
		// this layer's, so the clarification dies with it. The verification context does not: the save
		// tool stays callable and the refusal is the un-pinned one (spec
		// 検証対象は入力から固定し, シナリオ「継続しない検証の聞き返しでは固定されない」).
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		const told = s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE));
		expect(told).toHaveLength(1);
		expect(told[0]).toContain("/skill:sprt-opsx-verify-deep <change>");
		expect(s.stderrLines).toEqual([]);

		// The answer pins nothing and repeats nothing.
		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toHaveLength(1);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a physical model session that answers an un-named verification is told once", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		// No `resolved()`: a session on a physical model never resolves the step's request, so routing ends
		// the step at the next input — the answer itself.
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);

		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		// The step is closed and the answer cannot fix a target; the verification context stays open,
		// so the save tool is still visible (always-save-deep-verify-report task 1.3).
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toHaveLength(1);
		// The opening line read the list once for the auto-select (several changes, so nothing
		// pinned); the answer itself never reached the pin: the step was already closed.
		expect(s.listCalls()).toBe(1);
		expect(await readdir(s.dir)).toEqual([]);

		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("the un-pinned close goes to stderr in stdout modes and stays silent on an abort", async () => {
	// Both stdout modes, as the continuation notice test does: neither gets a ui notice (d-verify3 G-1).
	for (const mode of ["print", "json"] as const) {
		const s = await setup(mode);
		try {
			s.pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep", undefined, "rpc"), s.ctx);
			await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
			expect(s.notices).toEqual([]);
			expect(s.stderrLines.filter((line) => line === VERIFY_REPORT_UNPINNED_STDERR_NOTICE)).toHaveLength(1);
		} finally {
			await s.dispose();
		}
	}

	// An aborted run is the user's own stop: the continuation rule already keeps quiet, and so does this.
	const aborted = await setup();
	try {
		aborted.pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
		await aborted.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), aborted.ctx);
		await aborted.pi.fire("agent_settled", makeSettledEvent(true), aborted.ctx);
		// The abort says nothing beyond the candidates the opening line already showed.
		expect(aborted.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		expect(aborted.stderrLines.filter((line) => line === VERIFY_REPORT_UNPINNED_STDERR_NOTICE)).toEqual([]);
		// An abort ends the run and its step; the verification context, and with it the save tool, does
		// not close on it (spec 検証のコンテキストのあいだ, シナリオ「中断したあとも呼べる」).
		expect(aborted.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await aborted.dispose();
	}
});

// Spec `verification-report-saving` / 対象を固定できないまま終わった検証を伝える, シナリオ
// 「固定された検証の終了が後日の通知にならない」(d-verify3 C-1): a close consumes its obligation, so a
// verification that did have a target cannot be reported later as one that never got a name.
test("an aborted pinned deep verification is not announced by a later input", async () => {
	const s = await setup();
	try {
		s.pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// The run stopped by hand: no nudge boundary, and the non-continuing step closed with it.
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect(s.notices).toEqual([]);

		await s.pi.fire("input", makeInputEvent("what changed since then?"), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		expect(s.stderrLines).toEqual([]);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("leaving a pinned verification through another command announces nothing later", async () => {
	const s = await setup();
	try {
		s.pi.slashCommands = [slashCommandInfo("opsx-verify", "prompt"), slashCommandInfo("opsx-apply", "prompt")];
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		s.resolved();

		// The user leaves the workflow without saving. The target was pinned, so this verification's
		// unsaved fact belongs to the continuation, not to the un-pinned notice.
		await s.pi.fire("input", makeInputEvent("/opsx-apply other"), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);

		await s.pi.fire("input", makeInputEvent("and now?"), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		expect(s.stderrLines).toEqual([]);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a session start or tree move drops the window without the notice", async () => {
	const s = await setup();
	try {
		s.pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-verify-deep", "skill")];
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// Decision 10 again: the obligation is this runtime's fact about a run it watched, so a session
		// change drops it in silence, and the leftover run's settle then has nothing to say either.
		await s.pi.fire("session_start", { reason: "reload" }, s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);

		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		await s.pi.fire("session_tree", { type: "session_tree", newLeafId: "leaf-b", oldLeafId: "leaf-a" }, s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNPINNED_NOTICE))).toEqual([]);
		expect(s.stderrLines.filter((line) => line === VERIFY_REPORT_UNPINNED_STDERR_NOTICE)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a verify step restored by reload never nudges", async () => {
	const s = await setup();
	try {
		// The routing reads the step back from the session record; the pin and the obligation are
		// new-runtime facts and do not exist for it.
		s.phase.restoreStep("opsx-verify");
		await s.pi.fire("session_start", { reason: "reload" }, s.ctx);
		expect((await s.settle()).filter((r) => r !== undefined)).toEqual([]);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines).toEqual([]);
	} finally {
		await s.dispose();
	}
});
