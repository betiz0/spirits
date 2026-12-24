/**
 * The verification context around the save tool, and the pin it carries.
 *
 * The routing layer owns the step; this file registers after it, so the assertions here are exactly
 * the ordering the verify header claims: the `input` handler reads the step the routing just updated,
 * and `agent_settled` sees a closed step for the non-continuing deep verification (abort included).
 * The window is no longer that step: it is opened by a verification's starting input and closed by an
 * input that starts another workflow, a session start, a tree move, and the settle of a run the host called
 * completed that wrote a finished report. The deep verification's ordinary settle, abort, exhausted retry,
 * and empty answer therefore leave the save tool visible and callable — as does a save that landed in such
 * a run, whose mark keeps the continuation owed — while the pin still moves only while its step is open
 * (spec `verification-report-saving` / 検証のコンテキストのあいだ保存手段を有効にする, 検証対象は入力から固定し).
 */

import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext, SessionEntry } from "@earendil-works/pi-coding-agent";
import {
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_CONTINUATION_ENTRY_TYPE,
	VERIFY_REPORT_FAILED_BODY_RETRY_REASON,
	VERIFY_REPORT_NOT_VERIFYING_REASON,
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_UNPINNED_NOTICE,
	VERIFY_REPORT_UNSAVED_NOTICE,
	VERIFY_TARGET_PROMPT_SECTION,
} from "../src/constants.ts";
import { parseCommandInput } from "../src/routing/phase.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerVerifyReportSaving } from "../src/verify/register.ts";
import type { ChangeNameList, ChangeRootResolver, ProjectRootReader } from "../src/verify/change-root.ts";
import {
	assistantMessage,
	asExtensionApi,
	customEntry,
	erasedToolContext,
	fakeBeforeAgentStartEvent,
	fakeModel,
	fakeSystemPromptOptions,
	fakeToolCall,
	nextEntryId,
	slashCommandInfo,
	userMessage,
} from "./host/fake-pi.ts";
import type { AgentMessage } from "../src/types/host.ts";
import { AUTO_SELECTION, FakePi, fakeCatalog, makeInputEvent, makeRequest, makeSettledEvent } from "./routing/fake-pi.ts";

interface Setup {
	pi: FakePi;
	dir: string;
	ctx: ExtensionContext;
	/** The mode this session runs in; the tool's failure display branches on it. */
	mode: "tui" | "rpc" | "print" | "json";
	notices: string[];
	stderrLines: string[];
	/** The registered save tool, driven the way the host would. */
	saveTool: FakePi["tools"][number];
	/** The routing's phase, so a case can stand for a reload restoring a step. */
	phase: ReturnType<typeof registerDualModelRouting>["phase"];
	/** Route one request so the step counts as resolved, the way a real run does. */
	resolved(): void;
}

async function setup(
	mode: "tui" | "rpc" | "print" | "json" = "tui",
	overrides: {
		resolveChangeRoot?: ChangeRootResolver;
		listChangeNames?: (storeId: string | undefined) => Promise<ChangeNameList>;
		/** Where a report goes when the change directory refused it (design Decision 15). */
		reportFallbackRoot?: () => string;
		/** The entries `ctx.sessionManager.getBranch()` reports, for a runtime that came back into a session. */
		branch?: readonly SessionEntry[];
		/** Where the project root is, for the failure-pattern record of a closing settle. */
		projectRoot?: ProjectRootReader;
	} = {},
): Promise<Setup & { dispose(): Promise<void> }> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-verify-register-"));
	const pi = new FakePi();
	const routing = registerDualModelRouting(asExtensionApi(pi));
	const stderrLines: string[] = [];
	registerVerifyReportSaving(asExtensionApi(pi), {
		phase: routing.phase,
		// Several changes by default: an omitted name then asks instead of auto-selecting, which is
		// the state most of these cases drive (the auto-select cases override the list).
		listChangeNames: overrides.listChangeNames ?? (async () => ({ kind: "ok", names: ["alpha", "beta"] })),
		resolveChangeRoot: overrides.resolveChangeRoot ?? (async () => ({ kind: "ok", changeRoot: dir })),
		reportFallbackRoot: overrides.reportFallbackRoot,
		...(overrides.projectRoot === undefined ? {} : { projectRoot: overrides.projectRoot }),
		writeStderr: (line) => void stderrLines.push(line),
	});
	// The starters have to be commands pi would really expand (routing phase, design Decision 9).
	pi.slashCommands = [
		slashCommandInfo("opsx-verify", "prompt"),
		slashCommandInfo("skill:sprt-opsx-verify-deep", "skill"),
		slashCommandInfo("opsx-apply", "prompt"),
	];
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const catalog = fakeCatalog({
		mode,
		available: [fakeModel("anthropic", "claude-sonnet-4-5")],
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
		stderrLines,
		saveTool,
		phase: routing.phase,
		/** Stand for the run's request having really resolved, the way the route records it. */
		resolved: () => void pi.route()(makeRequest(), catalog.ctx),
		dispose: async () => void (await rm(dir, { recursive: true, force: true })),
	};
}

/** One run's `before_agent_start`, fired against this session and read back after the handlers ran. */
async function runStarted(setup: Setup): Promise<string | undefined> {
	const event = fakeBeforeAgentStartEvent({ systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }) });
	await setup.pi.fire("before_agent_start", event, setup.ctx);
	return event.systemPromptOptions.sections[VERIFY_TARGET_PROMPT_SECTION];
}

/** End a run the way the host does: `agent_end` with the messages the run produced. */
async function runEnded(setup: Setup, messages: AgentMessage[]): Promise<void> {
	await setup.pi.fire("agent_end", { type: "agent_end", messages }, setup.ctx);
}

/**
 * The last settle boundary, whose answers a test reads for a continuation or a notice.
 *
 * `outcome` is the host's own verdict on the run (`AgentBeforeSettleEvent extends BoundaryState`):
 * `completed`, `aborted`, or `error`. A run whose provider retries were exhausted arrives as `error`
 * with `agent_settled(aborted: false)` (d-verify3 W-2, measured in `evidence/tmux/ctrlc2.json`).
 */
async function settleBoundary(setup: Setup, outcome: "completed" | "aborted" | "error" = "completed"): Promise<unknown[]> {
	return await setup.pi.fire(
		"agent_before_settle",
		{ type: "agent_before_settle", entries: [], continue: false, outcome, context: { canContinue: true } },
		setup.ctx,
	);
}

/** One content part of an assistant message, read off the fake host's own message builder. */
type AnswerPart = NonNullable<NonNullable<Parameters<typeof assistantMessage>[1]>["content"]>[number];

/**
 * An assistant message whose content parts stand for one run's answer: the text blocks are what the
 * auto-save joins, and a `toolCall` part is what must never reach the report body.
 */
function answer(...parts: AnswerPart[]): AgentMessage {
	return assistantMessage("", { content: parts });
}

/**
 * An assistant message for a run the host did not let finish.
 *
 * `stopReason` is the fact the host reads its own outcome from, so a test that wants the retry-exhausted
 * shape sets it rather than leaning on the settle boundary alone (d-verify3 W-2).
 */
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
		erasedToolContext(setup.saveTool, { mode: setup.mode }),
	);
}

test("the starter opens the window and its argument pins the target", async () => {
	const s = await setup();
	try {
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		// The pinned target is what the save writes under; an unpinned save would refuse.
		const result = await saveThrough(s, "report body");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("report body");
	} finally {
		await s.dispose();
	}
});

for (const [starter, filename] of [
	["/opsx-verify", "verify1.md"],
	["/skill:sprt-opsx-verify-deep", "d-verify1.md"],
] as const) {
	test(`reopening with ${starter} announces the unpinned close once and saves the new report`, async () => {
		const targets: string[] = [];
		const s = await setup("tui", {
			resolveChangeRoot: async (name) => {
				targets.push(name);
				return { kind: "ok", changeRoot: s.dir };
			},
		});
		try {
			await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
			expect(s.notices).not.toContain(VERIFY_REPORT_UNPINNED_NOTICE);
			await s.pi.fire("input", makeInputEvent(`${starter} beta`), s.ctx);
			expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
			expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
			expect((await saveThrough(s, "replacement report")).isError).toBeUndefined();
			expect(targets).toEqual(["beta"]);
			expect(await Bun.file(join(s.dir, filename)).text()).toBe("replacement report");
			await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
			await s.pi.fire("input", makeInputEvent("/opsx-apply beta"), s.ctx);
			expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
		} finally {
			await s.dispose();
		}
	});
}

test("leaving the workflow closes the window", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("input", makeInputEvent("/opsx-apply alpha"), s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 検証のコンテキストのあいだ保存手段を有効にする, シナリオ
// 「ステップが終われば元に戻す」「別のワークフローを開始すると外れる」
// (always-save-deep-verify-report task 1.1): the deep verification's step is closed by its own settle
// — routing's handler runs before this layer's — and that ends the step and nothing else. The save
// tool stays visible and callable through the settle, the empty answer, and the abort, and only an
// input that starts another workflow takes it back out.
test("the deep verification's run settling or aborting keeps the save tool active; another workflow closes it", async () => {
	for (const aborted of [false, true]) {
		const s = await setup();
		try {
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
			expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

			await s.pi.fire("agent_settled", makeSettledEvent(aborted), s.ctx);
			expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

			// A plain input is nobody's new workflow: still visible, and the frozen target still saves.
			await s.pi.fire("input", makeInputEvent("what changed since then?"), s.ctx);
			expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
			expect((await saveThrough(s, "post-settle report")).isError).toBeUndefined();
			expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("post-settle report");

			// The other workflow's input is what closes the verification context.
			await s.pi.fire("input", makeInputEvent("/opsx-apply beta"), s.ctx);
			expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
			expect((await saveThrough(s, "refused now")).isError).toBe(true);
		} finally {
			await s.dispose();
		}
	}
});

// Spec `verification-report-saving` / 検証対象は入力から固定し, シナリオ「検証ステップが閉じたあとも
// 凍結対象へ保存できる」「検証のコンテキストを閉じると固定も消える」(task 1.3): the pin *moves* only
// while the step is open, and is *cleared* only by an input that closes the context.
test("the frozen target still saves after the step closes, and only closing the context clears it", async () => {
	const dirs: Record<string, string> = {};
	for (const name of ["alpha", "beta"]) dirs[name] = await mkdtemp(join(tmpdir(), `spirits-verify-window-${name}-`));
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta", "gamma"] }),
		resolveChangeRoot: async (changeName) => ({ kind: "ok", changeRoot: dirs[changeName] ?? s.dir }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		// The step is closed; the answer names another listed change. It fixes nothing.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "alpha's report")).isError).toBeUndefined();
		expect(await Bun.file(join(dirs.alpha!, "d-verify1.md")).text()).toBe("alpha's report");
		expect(await readdir(dirs.beta!)).toEqual([]);

		// The context closes on the other workflow's input, and only then does the fix disappear.
		await s.pi.fire("input", makeInputEvent("/opsx-apply beta"), s.ctx);
		expect((await saveThrough(s, "nowhere")).isError).toBe(true);
		expect(await readdir(dirs.beta!)).toEqual([]);
		expect(await readdir(dirs.alpha!)).toEqual(["d-verify1.md"]);
	} finally {
		await s.dispose();
		for (const dir of Object.values(dirs)) await rm(dir, { recursive: true, force: true });
	}
});

// Spec `verification-report-saving` / 検証種別ごとの連番でファイル名を決める, シナリオ
// 「検証ステップが閉じたあとの保存も同じ系列を使う」(task 1.2): the series comes from the open
// verification context, so the report after the step is closed is still the deep series' next number.
test("the save after the step closed keeps the deep series and takes the next number", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "in the step")).isError).toBeUndefined();
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await saveThrough(s, "after the step")).isError).toBeUndefined();
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]); // prettier-ignore
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe("after the step");
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 失敗した本文の再試行は同じ検証では受け付けない, シナリオ
// 「検証ステップが閉じたあとも同じ本文を拒否する」「開き直した検証では同じ本文を保存できる」
// (task 1.4): the refusal follows the verification context, not the step.
test("a body that failed to save stays refused for the rest of the verification context", async () => {
	// One failing resolver for the first verification only: the reopened one must be able to save.
	let failures = 1;
	const s = await setup("tui", {
		resolveChangeRoot: async () =>
			failures > 0 ? ((failures -= 1), { kind: "error", reason: "the disk is full" }) : { kind: "ok", changeRoot: s.dir },
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "the report")).isError).toBe(true);

		// The step ends; the refusal outlives it.
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		const retry = await saveThrough(s, "the report");
		expect(retry.isError).toBe(true);
		expect((retry.content[0] as { text: string }).text).toBe(VERIFY_REPORT_FAILED_BODY_RETRY_REASON);
		expect(await readdir(s.dir)).toEqual([]);

		// Reopening the verification is a new context: the same body saves.
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "the report")).isError).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 対象を固定できないまま終わった検証を伝える, シナリオ
// 「深い検証の聞き返しのあとの settle」(task 1.6): the notice still arrives at the settle and still
// comes once, while the window itself stays open.
test("the un-pinned close notice still fires at settle and stays one, with the window open", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toEqual([]);

		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// Later inputs neither repeat the notice nor close the window, and still pin nothing.
		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		await s.pi.fire("input", makeInputEvent("or beta?"), s.ctx);
		expect(s.notices.filter((line) => line === VERIFY_REPORT_UNPINNED_NOTICE)).toHaveLength(1);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("the continuing verify keeps its window open across an aborted settle", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		// The answer to the step's question arrives on the next run; the tool has to be visible there.
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("a save keeps the window open for the continuing step", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await saveThrough(s, "first");
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("the window only ever touches this tool's name in the active set", async () => {
	const s = await setup();
	try {
		s.pi.setActiveTools(["other-extension-tool"]);
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect(s.pi.getActiveTools().sort()).toEqual(["other-extension-tool", TOOL_NAME_VERIFY_REPORT_SAVE]);
		await s.pi.fire("input", makeInputEvent("/opsx-apply alpha"), s.ctx);
		expect(s.pi.getActiveTools()).toEqual(["other-extension-tool"]);
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 検証が有効でない保存要求は書き込み前に拒否する, シナリオ
// 「検証ステップが開いていない呼び出し」(task 1.5): the active set can gain this tool through another
// route (`--tools`, a restored session), and the execution-time guard reads the verification context,
// not the set, so a save with no context open is refused before anything is written.
test("a save with no verification context is refused before any write, even while the tool is active", async () => {
	const s = await setup();
	try {
		s.pi.setActiveTools([TOOL_NAME_VERIFY_REPORT_SAVE]);
		const result = await saveThrough(s, "report from outside a verification");
		expect(result.isError).toBe(true);
		expect((result.content[0] as { text: string }).text).toBe(VERIFY_REPORT_NOT_VERIFYING_REASON);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a session start takes the tool back out", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("session_start", { reason: "resume" }, s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

test("a plain answer pins only when it names a listed change exactly", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		// Unpinned: the save refuses, nothing is written.
		expect((await saveThrough(s, "body")).isError).toBe(true);

		await s.pi.fire("input", makeInputEvent("それ"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);

		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
	} finally {
		await s.dispose();
	}
});

test("a steering input changes neither the window nor the pin", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		await s.pi.fire("input", makeInputEvent("mid-run steer", "steer"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// d-verify1 W-5: the verify layer reads the line through the routing's one split, so "is this a
// command pi expands" and "where is its first argument" can never disagree between the layers.
test("the command line is read once, the routing's way", () => {
	expect(parseCommandInput("/opsx-verify alpha")).toMatchObject({
		commandName: "opsx-verify",
		firstArgument: "alpha",
		rest: "alpha",
	});
	expect(parseCommandInput("/skill:sprt-opsx-verify-deep beta --store s")).toMatchObject({
		commandName: "skill:sprt-opsx-verify-deep",
		firstArgument: "beta",
		rest: "beta --store s",
	});
	expect(parseCommandInput("/opsx-verify")).toMatchObject({ firstArgument: "", rest: "" });
	expect(parseCommandInput("/skill:sprt-opsx-verify-deep")).toMatchObject({ firstArgument: "", rest: "" });
	expect(parseCommandInput("alpha")).toBeUndefined();
	// pi reads a skill name to the first space only: a tab there is nobody's argument boundary, and
	// the name pi would read matches no starter, so no step opens either way.
	expect(parseCommandInput("/skill:foo\tbar")).toMatchObject({ commandName: "skill:foo\tbar", firstArgument: "" });
});

test("a later input naming another change does not move the save destination (d-verify1 C-1)", async () => {
	const dirs: Record<string, string> = {};
	for (const name of ["alpha", "beta"]) dirs[name] = await mkdtemp(join(tmpdir(), `spirits-verify-${name}-`));
	const s = await setup("tui", {
		resolveChangeRoot: async (changeName) => ({ kind: "ok", changeRoot: dirs[changeName]! }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		s.resolved();
		// The user answers a clarification with another listed change's name: the pin is frozen at
		// alpha, so the report still lands in alpha's directory and beta's stays empty.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		const result = await saveThrough(s, "alpha's report");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(dirs.alpha!, "verify1.md")).text()).toBe("alpha's report");
		expect(await readdir(dirs.beta!)).toEqual([]);
	} finally {
		await s.dispose();
		for (const dir of Object.values(dirs)) await rm(dir, { recursive: true, force: true });
	}
});

test("the opening line's --store reaches the resolver; a bare answer carries none (d-verify1 W-1)", async () => {
	const seen: Array<{ changeName: string; storeId: string | undefined }> = [];
	const s = await setup("tui", {
		resolveChangeRoot: async (changeName, storeId) => {
			seen.push({ changeName, storeId });
			return { kind: "ok", changeRoot: s.dir };
		},
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha --store s1"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "alpha", storeId: "s1" }]);

		// A clarification answer names the change but carries no store: the resolver is asked to
		// resolve nearest, and the flag form `--store=s2` travels the same way as the spaced form.
		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), s.ctx);
		s.resolved();
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "beta", storeId: undefined }]);

		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta --store=s2"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "beta", storeId: "s2" }]);

		// d-verify2 C-1: an opening line that carries the store but no change name — the answer
		// names it, and the resolution must still go through the opening line's store.
		seen.length = 0;
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		s.resolved();
		await s.pi.fire("input", makeInputEvent("alpha"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual([{ changeName: "alpha", storeId: "s1" }]);
	} finally {
		await s.dispose();
	}
});

// d-verify3 C-1: the product wiring reads the pin's name list through the same store the save
// resolves against. A change that lives only in the named store pins; a change the store does not
// have stays un-pinned instead of pinning against a different change set. The store holds several
// changes so the opening line's omitted name asks instead of auto-selecting (the auto-select
// boundaries are their own cases below).
test("pinning and saving read the same store (d-verify3 C-1)", async () => {
	const listedStores: Array<string | undefined> = [];
	const resolved: Array<{ changeName: string; storeId: string | undefined }> = [];
	const s = await setup("tui", {
		listChangeNames: async (storeId) => {
			listedStores.push(storeId);
			// The store holds `in-store` (and a twin); the nearest root holds `local-only`.
			return storeId === "s1" ? { kind: "ok", names: ["in-store", "in-store-twin"] } : { kind: "ok", names: ["local-only"] };
		},
		resolveChangeRoot: async (changeName, storeId) => {
			resolved.push({ changeName, storeId });
			return storeId === "s1" && changeName === "in-store"
				? { kind: "ok", changeRoot: s.dir }
				: { kind: "error", reason: `no change ${changeName} in ${storeId ?? "the nearest root"}` };
		},
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		s.resolved();

		// A local-only name does not pin while the verification carries a store: the save is refused
		// before anything is written, and nothing reached the resolver.
		await s.pi.fire("input", makeInputEvent("local-only"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		expect(resolved).toEqual([]);

		// The store's own change pins through the same store, and the save resolves against it.
		await s.pi.fire("input", makeInputEvent("in-store"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
		// Every read — the opening line's auto-select included — goes through the store's list.
		expect(listedStores).toEqual(["s1", "s1", "s1"]);
		expect(resolved).toEqual([{ changeName: "in-store", storeId: "s1" }]);
	} finally {
		await s.dispose();
	}
});

// The omitted-name boundaries of the auto-select change (tasks 1.2 and 1.3): one active change
// pins without a confirmation round and the choice is displayed once; several leave the choice to
// the answer; an invalid explicit name does not fall back; a failed read stops without a candidate.

test("an omitted name auto-selects the single active change and displays it once", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		// The target is pinned without a confirmation round: the save writes under it right away.
		const result = await saveThrough(s, "report body");
		expect(result.isError).toBeUndefined();
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("report body");
		// The one-time display names the choice; a second input does not repeat it.
		const said = s.notices.filter((line) => line.includes("alpha"));
		expect(said).toHaveLength(1);
		await s.pi.fire("input", makeInputEvent("and now?"), s.ctx);
		expect(s.notices.filter((line) => line.includes("alpha"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("the auto-select display goes to stderr in stdout modes", async () => {
	const s = await setup("print", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify", undefined, "interactive"), s.ctx);
		// stdout's shape does not change: no ui notice, the fact rides stderr like the other notices.
		expect(s.notices).toEqual([]);
		expect(s.stderrLines.filter((line) => line.includes("alpha"))).toHaveLength(1);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 対象が一意に決まらない run では、候補または理由を検証の本体が
// 始まる前に表示し (d-verify1 C-1): the candidates are what the user is shown when spirits did not
// choose, and the verification starts on none of them until an answer names one.
test("an omitted name with several changes shows the candidates and pins nothing", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		// The choice belongs to the answer, not to spirits: the save is refused until one arrives.
		expect((await saveThrough(s, "body")).isError).toBe(true);
		// Both candidates are named once, and no target was chosen for the user.
		const said = s.notices.filter((line) => line.includes("alpha") && line.includes("beta"));
		expect(said).toHaveLength(1);
		expect(s.stderrLines).toEqual([]);
		// The exact answer still pins, the way the clarification always did.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

test("the candidates go to stderr in stdout modes, once", async () => {
	const s = await setup("print");
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify", undefined, "interactive"), s.ctx);
		expect(s.notices).toEqual([]);
		expect(s.stderrLines.filter((line) => line.includes("alpha") && line.includes("beta"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("an invalid explicit name does not fall back to the auto-select", async () => {
	// The list holds one change, but the name was explicit: an unresolvable one stops instead of
	// choosing the single active change (spec 解決できない対象は停止する).
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify nope"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		// d-verify2 C-1: the failure is no longer silent — the reason is told once, below.
		expect(s.notices.filter((line) => line.includes("could not be resolved"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// d-verify2 C-1: an explicit name that does not resolve is told once with its reason, on the same
// notify/stderr branch the omitted name's unresolved outcome uses, and the reason rides the run's
// prompt section — the verification starts knowing the target is not fixed.
test("an invalid explicit name says why once and puts the reason in the run's section", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify nope"), s.ctx);
		const said = s.notices.filter((line) => line.includes("nope"));
		expect(said).toHaveLength(1);
		expect(said[0]).toContain("could not be resolved");
		expect(said[0]).toContain("the change list does not hold the name");
		const section = await runStarted(s);
		expect(section).toContain("nope");
		expect(section).toContain("対象が確定するまで検証の本体を進めない");
	} finally {
		await s.dispose();
	}
});

test("a failed list read on an explicit name says why once", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "error", reason: "the openspec CLI is down" }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBe(true);
		const said = s.notices.filter((line) => line.includes("the openspec CLI is down"));
		expect(said).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// d-verify2 C-6: the names are external output — `openspec list --json` carries directory names
// with control characters as is, and a typed candidate is a line the user pasted. The display
// escapes them; the terminal must not read data as operations.
test("a candidate name with control characters is displayed escaped", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "ok", names: ["al\npha\u001b[31m", "beta"] }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		const said = s.notices.filter((line) => line.includes("which change should this verification target"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\n");
		expect(said[0]).not.toContain("\u001b");
		expect(said[0]).toContain("\\x0a");
		expect(said[0]).toContain("\\x1b");
	} finally {
		await s.dispose();
	}
});

test("an auto-selected name with control characters is displayed escaped", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["al\tpa"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		const said = s.notices.filter((line) => line.includes("auto-selected"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\t");
		expect(said[0]).toContain("\\x09");
	} finally {
		await s.dispose();
	}
});

test("a typed candidate with control characters is escaped in the failure reason", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify al\u001bpha"), s.ctx);
		const said = s.notices.filter((line) => line.includes("could not be resolved"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("\u001b");
		expect(said[0]).toContain("\\x1b");
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 解決できない対象は停止する: the reason is shown instead of a
// candidate being substituted, and the run that follows is told nothing was chosen either.
test("a failed change list leaves an omitted name un-pinned and says why once", async () => {
	const s = await setup("tui", {
		listChangeNames: async () => ({ kind: "error", reason: "the openspec CLI is down" }),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		// The stop: no candidate is substituted, and the save is refused before any write.
		expect((await saveThrough(s, "body")).isError).toBe(true);
		expect(await readdir(s.dir)).toEqual([]);
		const said = s.notices.filter((line) => line.includes("the openspec CLI is down"));
		expect(said).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

test("a store-only opening line auto-selects inside the store", async () => {
	const seen: Array<string | undefined> = [];
	const s = await setup("tui", {
		listChangeNames: async (storeId) => {
			seen.push(storeId);
			return storeId === "s1" ? { kind: "ok", names: ["in-store"] } : { kind: "ok", names: ["local-only", "local-two"] };
		},
	});
	try {
		// `--store s1` is the first argument pi's split reads, but it is a flag, not a name: the
		// line is a name omission and the choice happens inside the store's change set.
		await s.pi.fire("input", makeInputEvent("/opsx-verify --store s1"), s.ctx);
		expect((await saveThrough(s, "body")).isError).toBeUndefined();
		expect(seen).toEqual(["s1"]);
		expect(await Bun.file(join(s.dir, "verify1.md")).text()).toBe("body");
	} finally {
		await s.dispose();
	}
});

// Design Decision 6: the target the opening line decided reaches the verification itself through the
// `before_agent_start` section, and the answer that fixes it replaces the candidates there.
test("the run's prompt carries the target the opening line decided", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha", "beta"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		s.resolved();
		const asked = await runStarted(s);
		expect(asked).toContain("alpha");
		expect(asked).toContain("beta");
		expect(asked).toContain("対象が確定するまで検証の本体を進めない");

		// The answer fixes the target: the next run is told the name instead of the candidates.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		const pinnedSection = await runStarted(s);
		expect(pinnedSection).toContain("beta");
		expect(pinnedSection).toContain("この検証のレポートはその変更を対象とする");
	} finally {
		await s.dispose();
	}
});

test("no verification section outside a verifying step", async () => {
	const s = await setup("tui", { listChangeNames: async () => ({ kind: "ok", names: ["alpha"] }) });
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify"), s.ctx);
		await s.pi.fire("input", makeInputEvent("/opsx-apply"), s.ctx);
		expect(await runStarted(s)).toBeUndefined();
	} finally {
		await s.dispose();
	}
});

// ---------------------------------------------------------------------------
// The deep verification's auto-save (always-save-deep-verify-report section 2)
// ---------------------------------------------------------------------------

// Spec `verification-report-saving` / 深い検証のレポートは spirits が自動で保存する, シナリオ
// 「保存されないまま settle すると自動保存される」「自動保存は本文へ注記を加えない」, and design
// Decision 3's three boundaries (task 2.2): the body is the **last** assistant message's text blocks,
// joined. A run that ends with no text writes nothing, and an earlier message is not reached.
test("the auto-save writes the last assistant message's text, joined and unannotated", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [
			userMessage("verify beta deeply"),
			answer({ type: "text", text: "I will run the checks now." }),
			answer(fakeToolCall("bash")),
			answer({ type: "text", text: "# Deep report\n\n" }, { type: "text", text: "- verdict: PASS\n" }),
		]);
		const results = await settleBoundary(s);

		// The file holds the last message's two text blocks and nothing else: no earlier progress note,
		// no tool call, no date, verdict, or "saved automatically" line.
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("# Deep report\n\n- verdict: PASS\n");
		// The screen keeps its rule: the run's own answer is the body, and spirits adds the destination.
		const said = s.notices.filter((line) => line.includes("d-verify1.md"));
		expect(said).toHaveLength(1);
		expect(said[0]).not.toContain("# Deep report");
		// No continuation was asked for a report that is on disk.
		expect(results.filter((result) => result !== undefined)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("a run that ends with no text is not saved automatically", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		// The last assistant message carries a tool call only: the text of the one before it is not
		// reached (design Decision 3), so the auto-save has no body and writes nothing.
		await runEnded(s, [answer({ type: "text", text: "# Deep report" }), answer(fakeToolCall("read"))]);
		await settleBoundary(s);
		expect(await readdir(s.dir)).toEqual([]);
		expect(s.notices.filter((line) => line.includes("automatic"))).toEqual([]);
	} finally {
		await s.dispose();
	}
});

test("an empty answer writes nothing, whatever the verdict would have been", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [userMessage("verify beta"), answer({ type: "text", text: "   \n  " })]);
		await settleBoundary(s);
		expect(await readdir(s.dir)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// Task 2.4: the auto-save writes through the same `createReportSaver` the tool uses, so the series'
// numbering and the non-overwrite rule are one implementation, not a second one (design Decision 12).
test("the auto-save takes the next number and never rewrites an existing report", async () => {
	const s = await setup();
	try {
		// A report this change already holds, so the numbering has to step over it.
		await writeFile(join(s.dir, "d-verify1.md"), "an earlier verification's report\n");
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "auto-saved second report" })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("an earlier verification's report\n");
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe("auto-saved second report");
	} finally {
		await s.dispose();
	}
});

// Task 2.5: the notification's mode split — a person who can read a notice gets one, and a stdout
// mode gets the same fact on stderr with its stdout and JSON event shapes untouched.
test("the auto-save notification splits by mode", async () => {
	for (const mode of ["tui", "rpc"] as const) {
		const s = await setup(mode);
		try {
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta", undefined, mode === "rpc" ? "rpc" : "interactive"), s.ctx);
			await runEnded(s, [answer({ type: "text", text: "report" })]);
			await settleBoundary(s);
			expect(s.notices.filter((line) => line.includes("d-verify1.md"))).toHaveLength(1);
			expect(s.stderrLines).toEqual([]);
		} finally {
			await s.dispose();
		}
	}

	for (const mode of ["print", "json"] as const) {
		const s = await setup(mode);
		try {
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta", undefined, mode === "json" ? "rpc" : "interactive"), s.ctx);
			await runEnded(s, [answer({ type: "text", text: "report" })]);
			await settleBoundary(s);
			// No ui notice, and the report still lands: the mode split is about the notice alone.
			expect(s.notices).toEqual([]);
			expect(s.stderrLines.filter((line) => line.includes("d-verify1.md"))).toHaveLength(1);
			expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("report");
		} finally {
			await s.dispose();
		}
	}
});

// Task 2.6: the runs the auto-save stays out of, after the user decision that a deep verification
// always leaves its report on disk. What is left here is one case per reason that is *not* a report the
// change is owed: the model's own successful save (no second copy), the default verification (its nudge
// rule is untouched), and a verification with no target (no destination to invent). A failed explicit
// save and an interrupted run moved to the fallback cases below (design Decision 15).
test("the auto-save writes no second copy, leaves the default verification alone, and invents no target", async () => {
	// (a) A save that succeeded: the report exists, and the auto-save does not add a second copy.
	const saved = await setup();
	try {
		await saved.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), saved.ctx);
		expect((await saveThrough(saved, "the model's own report")).isError).toBeUndefined();
		await runEnded(saved, [answer({ type: "text", text: "the model's own report" })]);
		await settleBoundary(saved);
		expect(await readdir(saved.dir)).toEqual(["d-verify1.md"]);
	} finally {
		await saved.dispose();
	}

	// (b) The default verification keeps its nudge and writes nothing by itself.
	const plain = await setup();
	try {
		await plain.pi.fire("input", makeInputEvent("/opsx-verify alpha"), plain.ctx);
		await runEnded(plain, [answer({ type: "text", text: "a report the default verification never saved" })]);
		const results = await settleBoundary(plain);
		expect(await readdir(plain.dir)).toEqual([]);
		// The nudge is still the default verification's route.
		expect(results.filter((result) => result !== undefined)).toHaveLength(1);
	} finally {
		await plain.dispose();
	}

	// (c) No target pinned: the auto-save never invents a destination (spec intent A5).
	const unpinned = await setup();
	try {
		await unpinned.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep"), unpinned.ctx);
		await runEnded(unpinned, [answer({ type: "text", text: "a report with no target" })]);
		await settleBoundary(unpinned);
		expect(await readdir(unpinned.dir)).toEqual([]);
	} finally {
		await unpinned.dispose();
	}

});

// Task 3.3: a save that could not be written anywhere leaves the model's route open. The verification
// is still open, the destination is still the change the opening line fixed, and the report lands as
// one file. Both destinations are blocked here, because a fallback that works is the case the report
// is not the model's to write again.
test("a save through the model still works after every auto-save destination failed", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-autosave-blocked-"));
	// A regular file where both destinations' parents would be, so the change's numbering read and the
	// fallback's `mkdir` both fail. Clearing it stands for the disk-side problem going away.
	const blocker = join(base, "blocked");
	await writeFile(blocker, "not a directory\n");
	const changeRoot = join(blocker, "alpha");
	const fallback = join(blocker, "unsaved");
	const clear = async () => {
		await rm(blocker, { force: true });
		await mkdir(changeRoot, { recursive: true });
	};
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "deep report" })]);
		const boundary = await settleBoundary(s);
		expect(await readdir(base)).toEqual(["blocked"]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);
		// The notice is the answer: the settle does not also nudge for a report that was said missing.
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);

		await clear();
		await s.pi.fire("input", makeInputEvent("save that report"), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		expect((await saveThrough(s, "deep report")).isError).toBeUndefined();
		expect(await readdir(changeRoot)).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(changeRoot, "d-verify1.md")).text()).toBe("deep report");

		// And the auto-save adds no second copy of what the model just saved.
		await settleBoundary(s);
		expect(await readdir(changeRoot)).toEqual(["d-verify1.md"]);
	} finally {
		await s.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// d-verify1 F-2, as the user decided it: a deep verification always leaves its report on disk. A save
// the model attempted and lost is filed by the auto-save, holding the body the model tried to write.
test("a save that failed is filed by the auto-save fallback in the same run", async () => {
	const fallback = await mkdtemp(join(tmpdir(), "spirits-verify-fallback-"));
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "error", reason: "the openspec root is missing" }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "the body the model could not save")).isError).toBe(true);
		await runEnded(s, [answer({ type: "text", text: "the answer that follows the failed save" })]);
		const boundary = await settleBoundary(s);

		expect(await readdir(s.dir)).toEqual([]);
		// The change owns a directory of its own under the fallback root (d-verify2 W-2).
		expect((await readdir(fallback)).sort()).toEqual(["alpha"]);
		expect(await Bun.file(join(fallback, "alpha", "d-verify1.md")).text()).toBe("the body the model could not save");
		// The notice names where it went, so the report is findable, and the settle adds no nudge.
		expect(s.notices.filter((line) => line.includes(join(fallback, "alpha", "d-verify1.md")))).toHaveLength(1);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
	} finally {
		await s.dispose();
		await rm(fallback, { recursive: true, force: true });
	}
});

// The same decision for a run the user stopped: `agent_end` carried the partial answer and the settle
// boundary never comes, so `agent_settled(aborted)` files it. "Interrupted" stays in the notice; the
// file holds the answer as it was.
test("an interrupted run's answer is filed with a notice that says the run was interrupted", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial report\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe(
			"# Partial report\n\n- verdict: unknown (stopped)",
		);
		expect(s.notices.filter((line) => line.toLowerCase().includes("interrupted"))).toHaveLength(1);
		expect(s.notices.filter((line) => line.includes(join(s.dir, "d-verify1.md")))).toHaveLength(1);
		// The verification stays open, so a later run can still save a completed report.
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// The change directory is the report's home, but it is not the only place it can go: a directory that
// cannot hold it sends it to the fallback location, and the notice says that location.
test("a change directory that cannot hold the report sends it to the fallback location and says so", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-change-blocked-"));
	const blocker = join(base, "blocked");
	await writeFile(blocker, "not a directory\n");
	const fallback = join(base, "unsaved");
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot: join(blocker, "alpha") }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "deep answer the change could not take" })]);
		const boundary = await settleBoundary(s);

		expect((await readdir(fallback)).sort()).toEqual(["alpha"]);
		expect(await Bun.file(join(fallback, "alpha", "d-verify1.md")).text()).toBe("deep answer the change could not take");
		expect(s.notices.filter((line) => line.includes(join(fallback, "alpha", "d-verify1.md")))).toHaveLength(1);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
	} finally {
		await s.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// And the last way out: both destinations refused. The user is told the report is not on disk — with the
// reason — and the settle does not repeat itself as a nudge.
test("when both destinations refuse the report, the user is told it is not on disk", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-both-blocked-"));
	const blocker = join(base, "blocked");
	await writeFile(blocker, "not a directory\n");
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "error", reason: "no openspec root" }),
		reportFallbackRoot: () => join(blocker, "unsaved"),
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "a report with nowhere to go" })]);
		const boundary = await settleBoundary(s);

		expect(await readdir(base)).toEqual(["blocked"]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toHaveLength(1);
		// The reason is one line of its own, naming both destinations, and it never claims a save.
		expect(s.notices.filter((line) => line.includes("no openspec root") && line.includes("not on disk"))).toHaveLength(1);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
		expect(s.stderrLines).toEqual([]);
	} finally {
		await s.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// The other side of the rule: an explicit save that worked files exactly one report, and the fallback
// location stays empty.
test("a successful explicit save leaves the fallback location empty", async () => {
	const fallback = await mkdtemp(join(tmpdir(), "spirits-verify-fallback-idle-"));
	const s = await setup("tui", { reportFallbackRoot: () => fallback });
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "# The model's own report\n\n- verdict: PASS\n")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "# The model's own report\n\n- verdict: PASS\n" })]);
		const boundary = await settleBoundary(s);

		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(await readdir(fallback)).toEqual([]);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
	} finally {
		await s.dispose();
		await rm(fallback, { recursive: true, force: true });
	}
});

// Task 2.7 / design Decision 6: one auto-save per verification context. A later run in the same
// context — the user says "続けて" and the model answers without saving — adds no second report.
test("the auto-save runs at most once for one verification context", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "the first answer" })]);
		await settleBoundary(s);
		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);

		// A second run of the same verification, answering again without saving.
		await s.pi.fire("input", makeInputEvent("keep going"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "a second answer" })]);
		await settleBoundary(s);
		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(s.notices.filter((line) => line.includes("d-verify1.md"))).toHaveLength(1);
		// And the saved verification is never reported unsaved afterwards.
		expect(s.notices.filter((line) => line.includes("not saved"))).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// d-verify1 W-2: the auto-save follows the run the deep verification was open for, not the bare
// existence of an obligation. These three boundaries are the ones a future change to either side
// breaks first, and each stands for a host shape: two run ends with no settle boundary between them
// (an abort on a host that skips it), a second settle boundary inside one run (another extension's
// `continue`), and a step a reload handed back.

// A host that ends the stopped run without ever reaching a settle boundary leaves routing's step open
// (the plain input does not end a step that already resolved), so nothing but the run count separates
// the stopped run from the unrelated one that follows it. The stopped run's own answer is filed at its
// `agent_end`, which is the point of writing there (design Decision 16): it is the last moment the body
// exists and the process is known to be running. The unrelated answer that follows it is not filed: one
// write is outstanding per window, and the verification's single auto-save is spent by the first.
test("an answer from a run that followed an unsettled run is not filed", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		s.resolved();
		await runEnded(s, [answer({ type: "text", text: "a run the user stopped" })]);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		await s.pi.fire("input", makeInputEvent("what does register.ts do?"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "register.ts wires the save tool" })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("a run the user stopped");
		expect(s.notices.filter((line) => line.includes("saved automatically"))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// The verification's own report is on disk, so a second boundary inside the same run asks for nothing:
// the auto-save ended the obligation as saved (design Decision 6).
test("a settle boundary reached again after a saved report neither nudges nor adds a file", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Deep report\n\n- verdict: PASS\n" })]);
		const first = await settleBoundary(s);
		expect(first.filter((result) => result !== undefined)).toEqual([]);
		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);

		// No `agent_settled` between the two boundaries: the window is the only state that knows the
		// report is already saved.
		await runEnded(s, [answer({ type: "text", text: "an answer that is not a report" })]);
		const second = await settleBoundary(s);

		expect(second.filter((result) => result !== undefined)).toEqual([]);
		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(s.notices.filter((line) => line.includes("not saved"))).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 深い検証のレポートは spirits が自動で保存する, with no exclusion for
// a step the reload handed back (d-verify1 S-1): the run the restored step is running is that
// verification's own run, so its answer is filed like any other.
test("a deep verification restored by a reload saves its own run's answer", async () => {
	const s = await setup();
	try {
		// Stands for the command surface restoring the step before this layer's start handler runs.
		s.phase.restoreStep("sprt-opsx-verify-deep");
		await s.pi.fire("session_start", { reason: "reload" }, s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// The restored step is open, so the answer still pins the target.
		await s.pi.fire("input", makeInputEvent("beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Restored report\n\n- verdict: PASS\n" })]);
		const boundary = await settleBoundary(s);

		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
		expect(await readdir(s.dir)).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("# Restored report\n\n- verdict: PASS\n");
	} finally {
		await s.dispose();
	}
});

// d-verify2 W-1, as the user decided it: an interrupted deep verification marks its window as waiting
// for the continuation, and the next run that ends in that window is filed as the next number even
// though the deep step closed long before it. The mark is what carries the report across the boundary,
// so the verification is never left holding only the partial version.
test("the run that continues an interrupted deep verification files its completed answer next", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// A plain input, starting no workflow: the window is still the deep verification's, and its
		// answer is the report the interrupted run never finished.
		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Completed\n\n### Verdict\n\n- verdict: PASS" })]);
		const boundary = await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe("# Completed\n\n### Verdict\n\n- verdict: PASS");
		// The continuation is a save like any other: its destination is said, it buys no nudge, and the
		// verification is never called unsaved afterwards.
		expect(s.notices.filter((line) => line.includes(join(s.dir, "d-verify2.md")))).toHaveLength(1);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line.includes("not saved"))).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The mark also stands for a run the user stopped before it answered anything: there is no body to file
// in that run, and the report is owed by the next one (spec 自動保存の本文は run が用意していた本文を使う).
test("a deep verification interrupted with no answer is filed by the run that continues it", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer()]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual([]);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Completed after an empty stop\n\n### Verdict\n\n- verdict: PASS" })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe(
			"# Completed after an empty stop\n\n### Verdict\n\n- verdict: PASS",
		);
	} finally {
		await s.dispose();
	}
});

// A continuation the user stops again is still a stopped deep run: its own answer is filed and the mark
// stays up, so a third run is expected as well. Both continuation bodies carry the verdict heading, which
// is what a closed-step write now demands (fix-deep-verify-report-window task 1.2).
test("a continuation that is itself interrupted keeps the window waiting for the next run", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "first partial" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [
			answer({ type: "text", text: "# Second partial\n\n### Verdict\n\n- verdict: unknown (stopped)" }),
		]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);

		await s.pi.fire("input", makeInputEvent("そして完了させて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# The finished report\n\n### Verdict\n\n- verdict: PASS" })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
		expect(await Bun.file(join(s.dir, "d-verify3.md")).text()).toBe(
			"# The finished report\n\n### Verdict\n\n- verdict: PASS",
		);
	} finally {
		await s.dispose();
	}
});

// Spec `verification-report-saving` / 終わらなかった run は続きを待つ印を残す, シナリオ
// 「印の立ったあとの無関係な回答は保存しない」 (fix-deep-verify-report-window task 1.2): the continuation's
// auto-save is conditioned on the body being a finished report — the `### Verdict` heading **outside** a
// fenced block. An answer without it is nobody's report: nothing is written, and the mark keeps waiting.
test("continuation: an unrelated answer is not filed and the mark keeps waiting", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// The step is closed and the mark is up. This answer quotes a verdict heading inside a fence only:
		// a finished report carries the heading outside a fence, so this stays an unrelated answer.
		await s.pi.fire("input", makeInputEvent("register.ts って何をしますか？"), s.ctx);
		await runEnded(s, [
			answer({
				type: "text",
				text: "レポートはこういう形ですね。\n\n```md\n### Verdict\n\n- verdict: PASS\n```\n\n以上です。",
			}),
		]);
		const boundary = await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		// The mark stands: the newest continuation record still waits, so a later finished report filed as
		// the next number is not yet refused, and nothing about this answer was announced.
		const records = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((records.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);
		expect(s.notices.filter((line) => line.includes("d-verify2.md"))).toEqual([]);
		expect(s.notices.filter((line) => line.includes(VERIFY_REPORT_UNSAVED_NOTICE))).toEqual([]);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The other half of the same condition (task 1.2): the finished report **is** filed, as the next number,
// and filing it answers the mark — recorded, so no later runtime takes an answered mark back.
test("continuation: a finished report is filed next and lowers the mark", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		const finished = "# Completed\n\n### Verdict\n\n- verdict: PASS";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		const records = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((records.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(false);
	} finally {
		await s.dispose();
	}
});

// Task 1.3: the completion condition is a gate on the closed-step **answer** only. A body the model's own
// save refused is filed whatever its shape — here after the step closed and with the mark up, where the
// answer alone would have been refused — because the verification is owed that report either way
// (design Decision 2 of fix-deep-verify-report-window, design Decision 15 of the saving change).
test("the auto-save of a refused body is not conditioned on the verdict heading", async () => {
	const fallback = await mkdtemp(join(tmpdir(), "spirits-verify-refused-body-heading-"));
	// The interrupted run's auto-save lands in the change; every later write through the change is refused.
	let resolutions = 0;
	const s = await setup("tui", {
		resolveChangeRoot: async () =>
			++resolutions === 1 ? { kind: "ok", changeRoot: s.dir } : { kind: "error", reason: "the change went away" },
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// The step is closed and the mark is up. The model tries its own save and loses it: the refused
		// body carries no `### Verdict`, and it is filed anyway.
		await s.pi.fire("input", makeInputEvent("そのレポートを保存して"), s.ctx);
		expect((await saveThrough(s, "the report body the model could not save")).isError).toBe(true);
		await runEnded(s, [answer({ type: "text", text: "保存に失敗しました。" })]);
		await settleBoundary(s);

		expect(await Bun.file(join(fallback, "beta", "d-verify1.md")).text()).toBe(
			"the report body the model could not save",
		);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// fix-deep-verify-report-window C-2: that unfinished filing spent neither the mark nor the
		// continuation's write. The finished report that follows still takes its number — the fallback's here,
		// the change still refusing — and answers the mark.
		await s.pi.fire("input", makeInputEvent("完成版を続けて"), s.ctx);
		const finished = "# Completed\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect(await Bun.file(join(fallback, "beta", "d-verify2.md")).text()).toBe(finished);
		const answered = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((answered.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(false);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
		await rm(fallback, { recursive: true, force: true });
	}
});

// The other unfinished route (C-2): a draft the model saved **successfully** while the mark stands. It
// takes a number and leaves the mark, the open window, and the finished report's own write intact — the
// save tool's success answers only the save, never the verification.
test("completed: an unfinished save while the mark stands keeps the continuation's write", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		await s.pi.fire("input", makeInputEvent("まず草稿を保存して"), s.ctx);
		expect((await saveThrough(s, "draft: still working")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "草稿を保存しました。" })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		const standing = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((standing.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		await s.pi.fire("input", makeInputEvent("完成版を続けて"), s.ctx);
		const finished = "# Completed\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
		expect(await Bun.file(join(s.dir, "d-verify3.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window C-2 (d-verify2): while the mark stands, the run that saved its own
// finished report through the tool must not file that same text again from its answer — the explicit
// save's suppression of the answer's auto-save is that run's own, so the same-text answer grows the
// series by exactly the tool's file.
test("completed: a run's own tool save is not filed again from its answer while the mark stands", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		const finished = "# Completed through the tool\n\n### Verdict\n\n- verdict: PASS\n";
		await s.pi.fire("input", makeInputEvent("完成版を保存して"), s.ctx);
		expect((await saveThrough(s, finished)).isError).toBeUndefined();
		// The run answers with the same text it just saved: no second file, and the completed verdict
		// closes the verification.
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window d-verify3 C-2: the host ends each automatic retry with its own
// `agent_end` before the run settles, so a save the run made must keep suppressing the answer's auto-save
// across those ends. The suppression ends with the run, not with its first end event: after the run settles
// the next run's same-text answer still takes its number.
test("completed: an automatic retry does not file the run's own tool save, and the next run saves", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		const finished = "# Completed through the tool\n\n### Verdict\n\n- verdict: PASS\n";
		await s.pi.fire("input", makeInputEvent("完成版を保存して"), s.ctx);
		expect((await saveThrough(s, finished)).isError).toBeUndefined();

		// The run's attempt ends on a retryable error and the host retries it before the run settles. Both
		// `agent_end`s belong to the run that saved, so neither files the answer again.
		await runEnded(s, [answerEnding("error", { type: "text", text: finished })]);
		await runEnded(s, [answer({ type: "text", text: finished })]);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);

		// The run is stopped before its settle, so the mark stands and the window stays open. The next run
		// does not carry this run's suppression: its same-text answer takes the next number.
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
		expect(await Bun.file(join(s.dir, "d-verify3.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// The suppression does not carry over (C-2): an interrupted run's own save leaves the mark standing, and
// the next run's answer — even the **same text** — files exactly one more report, because the earlier
// save belongs to the run that made it. Later runs' saves are never blocked.
test("completed: a later run files the same finished text once more while the mark stands", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial\n\n- verdict: unknown (stopped)" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		const finished = "# Completed through the tool, stopped after\n\n### Verdict\n\n- verdict: PASS\n";
		await s.pi.fire("input", makeInputEvent("完成版を保存して"), s.ctx);
		expect((await saveThrough(s, finished)).isError).toBeUndefined();
		// The same-text answer is not filed a second time in this run, and the stop keeps the mark up.
		await runEnded(s, [answerEnding("aborted", { type: "text", text: finished })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// A later run answers with the same text: the earlier run's save does not suppress it, and the
		// series grows by exactly one more report.
		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md", "d-verify3.md"]);
		expect(await Bun.file(join(s.dir, "d-verify3.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window task 2.2, spec `verification-report-saving` /
// 検証のコンテキストのあいだ保存手段を有効にする, シナリオ「完成したレポートが保存されると閉じる」: a finished
// report written through the save tool closes the verification at the settle of the run that saved it.
// A correction the model cannot read as a starting command then finds no save tool, files nothing, and
// grows no `d-verify` series.
test("completed: a report saved through the tool closes the verification at the run's settle", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: PASS\n")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "検証を報告します。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// The correction is no starting command: the tool is gone, its answer files nothing, and a save
		// attempt refuses.
		await s.pi.fire("input", makeInputEvent("C-1 を直しました。再検証してください。"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Re-report\n\n### Verdict\n\n- verdict: PASS\n" })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect((await saveThrough(s, "a correction report")).isError).toBe(true);
		expect(s.notices.filter((line) => line.includes("d-verify2.md"))).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The auto-save's finished write closes the same way (task 2.2): the unrelated answers that follow save
// nothing, and reopening the deep verification is a fresh context whose report takes the next number
// (完了条件「その後に deep verify を開き直すと、次の番号に保存できる」).
test("completed: an auto-saved report closes the verification and later answers add no file", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		const finished = "# Completed\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// An unrelated question about the report: nothing is filed.
		await s.pi.fire("input", makeInputEvent("d-verify1 の C-1 は？"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "register.ts の閉じ順の件です。" })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// Reopening the verification is a new context: its report takes the next number and closes again.
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Re-verification\n\n### Verdict\n\n- verdict: PASS\n" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
	} finally {
		await s.dispose();
	}
});

// The other half of シナリオ「完成していない本文の保存では閉じない」: a body without the verdict heading
// leaves the window open, and the finished report that follows still takes the series' next number and
// then closes it.
test("completed: saving an unfinished body leaves the verification open", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "a draft with no verdict heading")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "まだ途中です。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		await s.pi.fire("input", makeInputEvent("完成版を保存して"), s.ctx);
		expect((await saveThrough(s, "# Completed\n\n### Verdict\n\n- verdict: PASS\n")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "保存しました。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// A saved report does not close a run the host stopped (spec WHEN「その run が中断されずに終わる」): the
// window stays open and its tool stays visible, so the continuation still has its save route.
test("completed: an interrupted run does not close the verification on a saved report", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: PASS\n")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("aborted", { type: "text", text: "途中まで。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window C-1: a save that landed is not the verification finishing. The stopped run
// leaves its version **and** the mark, so the same screen still owes the report to the run that finishes —
// the save tool's success does not spend the continuation's auto-save (spec 終わらなかった run は続きを待つ
// 印を残す, 完了条件「同じ画面で続けると次の番号に入る」).
test("completed: an interrupted run's save raises the mark and its continuation is still filed", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: FAIL\n")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("aborted", { type: "text", text: "途中で止まりました。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		// The save succeeded and the mark still went up: the run did not finish, so its file is a version.
		const raised = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect(raised).toHaveLength(1);
		expect((raised[0]?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		// The same screen: the continuation's finished report takes the next number, and the run the host
		// completed closes the verification.
		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		const finished = "# Completed after the stop\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window C-1 (d-verify2): the mark follows the run's unfinished verdict, not the
// window's save history. When the **first** save was an unfinished draft and the run was then stopped,
// the waiting mark still goes up, and the same screen files the finished continuation as the next number.
test("completed: an interrupted draft save raises the mark and its continuation is filed", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "draft: still working")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("aborted", { type: "text", text: "途中で止まりました。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		// The draft on disk did not stop the waiting from starting: the run did not finish, so it owes
		// its finished successor, and the draft's own answer is not filed a second time.
		const raised = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect(raised).toHaveLength(1);
		expect((raised[0]?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// The same screen: the finished continuation takes the next number, and the completed run closes.
		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		const finished = "# Completed after the draft stop\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// The same fact across a restart: the record the interrupted save left is what the new runtime takes back,
// so the report the user finishes reaches the same change's next number (C-1, 完了条件「開き直した会話で
// 続けると次の番号に入る」).
test("completed: a restarted runtime files the continuation of an interrupted save", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: FAIL\n")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("aborted", { type: "text", text: "止まりました。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		const record = s.pi.entries.find((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((record?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		const s2 = await setup("tui", {
			branch: [customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, record?.data, nextEntryId())],
			resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }),
		});
		try {
			await s2.pi.fire("session_start", { type: "session_start", reason: "startup" }, s2.ctx);
			expect(s2.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

			await s2.pi.fire("input", makeInputEvent("続けて"), s2.ctx);
			const finished = "# Completed after the restart\n\n### Verdict\n\n- verdict: PASS\n";
			await runEnded(s2, [answer({ type: "text", text: finished })]);
			await settleBoundary(s2);
			await s2.pi.fire("agent_settled", makeSettledEvent(false), s2.ctx);

			expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
			expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		} finally {
			await s2.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// The same first draft across a restart: the record the interrupted draft run left is what the new
// runtime takes back, so the finished continuation reaches the same change's next number
// (fix-deep-verify-report-window C-1, 完了条件「開き直した会話で続けると次の番号に入る」).
test("completed: a restarted runtime files the continuation of an interrupted draft save", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "draft: partial work")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("aborted", { type: "text", text: "止まりました。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		const record = s.pi.entries.find((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((record?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		const s2 = await setup("tui", {
			branch: [customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, record?.data, nextEntryId())],
			resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }),
		});
		try {
			await s2.pi.fire("session_start", { type: "session_start", reason: "startup" }, s2.ctx);
			expect(s2.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

			await s2.pi.fire("input", makeInputEvent("続けて"), s2.ctx);
			const finished = "# Completed after the restarted draft\n\n### Verdict\n\n- verdict: PASS\n";
			await runEnded(s2, [answer({ type: "text", text: finished })]);
			await settleBoundary(s2);
			await s2.pi.fire("agent_settled", makeSettledEvent(false), s2.ctx);

			expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
			expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		} finally {
			await s2.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// A run the host left on an exhausted provider retry is a second way to end without finishing: its save
// does not close the window either, and the mark it raises carries the continuation (C-1, spec
// 終わらなかった run を host の verdict で決める).
test("completed: a run that ended on an error keeps a saved report's continuation waiting", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: FAIL\n")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("error", { type: "text", text: "自動リトライが尽きました。" })]);
		await settleBoundary(s, "error");
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		const records = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((records.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		const finished = "# Completed after the failed retry\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// The same draft behind the other unfinished ending: an errored run raises the mark whatever the draft
// save landed, and the continuation after it takes the next number (fix-deep-verify-report-window C-1,
// spec 終わらなかった run は続きを待つ印を残す).
test("completed: a draft-saved run that ended on an error raises the mark and continues next", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		expect((await saveThrough(s, "draft: before the failure")).isError).toBeUndefined();
		await runEnded(s, [answerEnding("error", { type: "text", text: "自動リトライが尽きました。" })]);
		await settleBoundary(s, "error");
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		const records = s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect((records.at(-1)?.data as { awaitingContinuation?: boolean }).awaitingContinuation).toBe(true);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		const finished = "# Completed after the draft's failed retry\n\n### Verdict\n\n- verdict: PASS\n";
		await runEnded(s, [answer({ type: "text", text: finished })]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(finished);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
	}
});

// The close runs **after** the failure-pattern record (task 2.1, spec「閉じるのは…失敗の型の記録が済んだ
// 後」): the record reads the pinned target, so a close that ran first would clear it and silently lose
// the row.
test("completed: the closing settle records the report's failure patterns before it closes", async () => {
	const project = await mkdtemp(join(tmpdir(), "spirits-verify-close-record-"));
	await mkdir(join(project, "openspec"));
	const store = join(project, "openspec", "failure-patterns.md");
	const s = await setup("tui", { projectRoot: async () => project });
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [
			answer({
				type: "text",
				text: [
					"## Deep Verification Report: beta",
					"",
					"- Mode: reverification (previous report: d-verify1.md)",
					"",
					"### Verdict",
					"PASS",
					"",
					"### Failure Patterns",
					"- 閉じの順序 | apply | 失敗の型の記録を済ませてから検証の窓を閉じる | d-verify1.md",
				].join("\n"),
			}),
		]);
		await settleBoundary(s);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		// The row landed, and the same settle closed the window.
		expect(await Bun.file(store).text()).toContain(
			"閉じの順序 | apply | 失敗の型の記録を済ませてから検証の窓を閉じる | beta |",
		);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	} finally {
		await s.dispose();
		await rm(project, { recursive: true, force: true });
	}
});

// d-verify2 W-3: the write does not wait for a boundary. `agent_end` is the last point a run's answer
// exists and the process is guaranteed to still be running: a session killed after that event lost the
// report and said nothing, because only the settle boundary wrote it.
test("the report is on disk at agent_end, before any settle boundary", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Report written at the run's end\n" })]);

		// No settle boundary of any kind yet, and the file is already whole.
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe("# Report written at the run's end\n");

		// The boundary that does come announces the write once and adds nothing.
		const boundary = await settleBoundary(s);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);
		expect(s.notices.filter((line) => line.includes(join(s.dir, "d-verify1.md")))).toHaveLength(1);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
	} finally {
		await s.dispose();
	}
});

// d-verify2 W-2: the fallback location is one directory per change, so a change's own reports number
// from 1 and a reader tells them apart without opening them.
test("two changes that fall back each number their own directory", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-fallback-split-"));
	// A regular file where the change directories would be: every change refuses, so only the fallback
	// can hold a report, and the fallback has to tell the two changes apart.
	const blocker = join(base, "blocked");
	await writeFile(blocker, "not a directory\n");
	const fallback = join(base, "state");
	const s = await setup("tui", {
		resolveChangeRoot: async (changeName) => ({ kind: "ok", changeRoot: join(blocker, changeName) }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "alpha's report" })]);
		await settleBoundary(s);
		expect(await Bun.file(join(fallback, "alpha", "d-verify1.md")).text()).toBe("alpha's report");
		expect(s.notices.filter((line) => line.includes(join(fallback, "alpha", "d-verify1.md")))).toHaveLength(1);

		// The next deep verification, of the other change: a new window, and its own numbering.
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "beta's report" })]);
		await settleBoundary(s);

		expect((await readdir(fallback)).sort()).toEqual(["alpha", "beta"]);
		expect((await readdir(join(fallback, "alpha"))).sort()).toEqual(["d-verify1.md"]);
		expect((await readdir(join(fallback, "beta"))).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(fallback, "beta", "d-verify1.md")).text()).toBe("beta's report");
	} finally {
		await s.dispose();
		await rm(base, { recursive: true, force: true });
	}
});

// d-verify3 W-2: a run the user stopped is not the only ending that leaves a verification without its
// report. Letting pi's automatic retry run after a Ctrl-C ends the run with the host's outcome `error`
// and `agent_settled(aborted: false)` (`evidence/tmux/ctrlc2.json` s1), which raised no mark and left
// the completed continuation unsaid and unsaved. The mark therefore hangs on "the run did not finish",
// not on "the run was aborted" (design Decision 17).
test("a deep verification whose run ended in an error is filed by the run that continues it", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		// The run's own final message carries the host's error verdict, and the boundary that follows is fired
		// as a calm one: `evidence/tmux/ctrlc2.json` s1 measured exactly that, where the retry chain's boundary
		// looked settled while the file it spoke for held only a partial version.
		await runEnded(s, [answerEnding("error", { type: "text", text: "# Partial after the retries failed" })]);
		const boundary = await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		// The notice says what the file is: a version, not the finished report.
		expect(s.notices.filter((line) => line.includes("did not complete"))).toHaveLength(1);
		// An unfinished run buys no nudge: the auto-save spoke for it.
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [
			answer({ type: "text", text: "# Completed after the failed retry\n\n### Verdict\n\n- verdict: PASS" }),
		]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
		expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(
			"# Completed after the failed retry\n\n### Verdict\n\n- verdict: PASS",
		);
		expect(s.notices.filter((line) => line.includes(join(s.dir, "d-verify2.md")))).toHaveLength(1);
	} finally {
		await s.dispose();
	}
});

// The same ending with nothing to show for it. A run that fails before its final message carries any text
// leaves no body, so the mark is raised without a write and the run that finishes the job is still filed.
test("a deep verification that ended in error with no answer still files the run that continues it", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answerEnding("error", { type: "thinking", thinking: "the request failed" })]);
		const boundary = await settleBoundary(s, "error");

		expect((await readdir(s.dir))).toEqual([]);
		expect(boundary.filter((result) => result !== undefined)).toEqual([]);

		await s.pi.fire("input", makeInputEvent("続けて"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# The finished version\n\n### Verdict\n\n- verdict: PASS" })]);
		await settleBoundary(s);

		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(await Bun.file(join(s.dir, "d-verify1.md")).text()).toBe(
			"# The finished version\n\n### Verdict\n\n- verdict: PASS",
		);
	} finally {
		await s.dispose();
	}
});

// The mark is the verification's own debt, not a licence for whatever runs next in the same window. Once the
// finished report is on disk, a later run that errors is an unrelated question and stays out of the series.
test("a run that errored after the verification already had its report files nothing and marks nothing", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# The finished report" })]);
		await settleBoundary(s);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		await s.pi.fire("input", makeInputEvent("無関係な質問"), s.ctx);
		await runEnded(s, [answerEnding("error", { type: "text", text: "# A failed answer to something else" })]);
		await settleBoundary(s, "error");
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		// And the run after that is not pulled in as a continuation either.
		await s.pi.fire("input", makeInputEvent("そして?"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Still not a report" })]);
		await settleBoundary(s);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
	} finally {
		await s.dispose();
	}
});

// follow-ups F-2, from a **closed** window (fix-deep-verify-report-window C-1): the model saved a
// finished report (`### Verdict` outside a fence) and the run the host completed settled, so the
// verification closed and the failed run that follows has no window left to mark. The old shape of
// this case held the opposite: an unfinished body in a window that had not closed, where the mark is
// owed now.
test("a run that errored after the model saved the report marks nothing", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		// The model files its own finished report through the save tool, and the completed run closes.
		expect((await saveThrough(s, "# Report\n\n### Verdict\n\n- verdict: PASS\n")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "検証を報告します。" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(false), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

		// An unrelated question after the close ends in the retry-exhausted shape. It owes nothing: the
		// verification is closed, so no waiting mark is recorded.
		await s.pi.fire("input", makeInputEvent("無関係な質問"), s.ctx);
		await runEnded(s, [answerEnding("error", { type: "text", text: "# A failed answer to something else" })]);
		await settleBoundary(s, "error");
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		expect(s.pi.entries.filter((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE)).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// d-verify3 W-1: a start replaces the runtime while the conversation stays, and the waiting mark lived
// only in that runtime — the continuation after it was neither saved nor announced. The mark and what it
// needs (the target and the series) ride a session record, and the next runtime reads the **newest record
// of its own branch** back at `session_start`, whatever started it (design Decision 17,
// fix-deep-verify-report-window Decision 4: the start reason splits the ways back without separating the
// conversations that continue).
test("a reload puts the waiting mark back and the continuation after it is filed", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial before the reload" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

		const record = s.pi.entries.find((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		expect(record).toBeDefined();
		expect(record?.data).toMatchObject({ awaitingContinuation: true, changeName: "beta", series: "d-verify" });

		// The runtime after the reload: the same change directory, the branch carrying that record, and
		// no step (the deep verification's step ended with its run).
		const branch = [customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, record?.data, nextEntryId())];
		const s2 = await setup("tui", {
			branch,
			resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }),
		});
		try {
			await s2.pi.fire("session_start", { type: "session_start", reason: "reload" }, s2.ctx);
			// The verification context came back with the mark, so its save means are visible again.
			expect(s2.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
			// The announcement does not: a notify spoken while the TUI rebuilds its chat is never drawn, so it
			// waits for the input that continues (`evidence/tmux/ctrlc3.json` s2).
			expect(s2.notices.filter((line) => line.includes("waiting for its continuation"))).toHaveLength(0);

			await s2.pi.fire("input", makeInputEvent("続けて"), s2.ctx);
			const restored = s2.notices.filter((line) => line.includes("waiting for its continuation"));
			expect(restored).toHaveLength(1);
			expect(restored[0]).toContain("beta");
			await runEnded(s2, [answer({ type: "text", text: "# Completed after the reload\n\n### Verdict\n\n- verdict: PASS" })]);
			await settleBoundary(s2);

			expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
			expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(
				"# Completed after the reload\n\n### Verdict\n\n- verdict: PASS",
			);
			// The answered mark is recorded, so a later reload cannot put it back.
			expect(
				s2.pi.entries.some(
					(entry) =>
						entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE &&
						(entry.data as { awaitingContinuation?: boolean }).awaitingContinuation === false,
				),
			).toBe(true);
		} finally {
			await s2.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// fix-deep-verify-report-window: the branch's own record, not `SessionStartEvent.reason`, says this
// runtime came back into the conversation that was verifying. A `--continue`/`--session` startup, a
// `/resume`, and a `/fork` take the waiting mark back the way `/reload` did; the completion condition,
// not the start reason, is what keeps an unrelated answer out of the series.
for (const reason of ["startup", "resume", "fork"] as const) {
	test(`a ${reason} start takes the waiting mark back and files the continuation`, async () => {
		const s = await setup();
		try {
			await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
			await runEnded(s, [answer({ type: "text", text: "# Partial before the restart" })]);
			await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
			expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

			const record = s.pi.entries.find((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
			expect(record).toBeDefined();
			const branch = [customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, record?.data, nextEntryId())];
			const s2 = await setup("tui", { branch, resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }) });
			try {
				await s2.pi.fire("session_start", { type: "session_start", reason }, s2.ctx);
				// The verification context came back with the mark, so its save means are visible again.
				expect(s2.pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

				await s2.pi.fire("input", makeInputEvent("続けて"), s2.ctx);
				expect(s2.notices.filter((line) => line.includes("waiting for its continuation"))).toHaveLength(1);
				// An unrelated answer is not saved; the mark keeps waiting.
				await runEnded(s2, [answer({ type: "text", text: "# An unrelated answer" })]);
				await settleBoundary(s2);
				expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);

				await s2.pi.fire("input", makeInputEvent("検証を続ける"), s2.ctx);
				await runEnded(s2, [answer({ type: "text", text: "# Completed after the restart\n\n### Verdict\n\n- verdict: PASS" })]);
				await settleBoundary(s2);

				expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md", "d-verify2.md"]);
				expect(await Bun.file(join(s.dir, "d-verify2.md")).text()).toBe(
					"# Completed after the restart\n\n### Verdict\n\n- verdict: PASS",
				);
			} finally {
				await s2.dispose();
			}
		} finally {
			await s.dispose();
		}
	});
}

// `new` opens a fresh file, and a fresh file carries no record of any verification. The takeover reads
// only the branch, so on a new session it is a no-op without needing a reason check of its own.
test("a new session has no waiting mark to take back", async () => {
	const s = await setup();
	try {
		await s.pi.fire("session_start", { type: "session_start", reason: "new" }, s.ctx);
		expect(s.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
		expect(s.notices.filter((line) => line.includes("continuation"))).toHaveLength(0);

		await s.pi.fire("input", makeInputEvent("無関係な質問"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# An answer" })]);
		await settleBoundary(s);
		expect((await readdir(s.dir)).sort()).toEqual([]);
	} finally {
		await s.dispose();
	}
});

// The takeover notice promised "the next answer will be saved" while the auto-save saved it unconditionally;
// with the completion condition in place the notice says what actually happens: only a completed report
// is saved (fix-deep-verify-report-window, design Decision 5).
test("the restored notices say only a completed report will be saved", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial before the restart" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);
		const record = s.pi.entries.find((entry) => entry.customType === VERIFY_CONTINUATION_ENTRY_TYPE);
		const branch = [customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, record?.data, nextEntryId())];

		// Interactive: the deferred notify the next input carries.
		const tui = await setup("tui", { branch, resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }) });
		try {
			await tui.pi.fire("session_start", { type: "session_start", reason: "resume" }, tui.ctx);
			await tui.pi.fire("input", makeInputEvent("続けて"), tui.ctx);
			const notice = tui.notices.filter((line) => line.includes("waiting for its continuation"));
			expect(notice).toHaveLength(1);
			expect(notice[0]).toContain("only a completed report will be saved");
			expect(notice[0]).not.toContain("the next answer");
		} finally {
			await tui.dispose();
		}

		// print: the same fact on stderr, spoken while the session starts.
		const print = await setup("print", { branch, resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }) });
		try {
			await print.pi.fire("session_start", { type: "session_start", reason: "startup" }, print.ctx);
			const lines = print.stderrLines.filter((line) => line.includes("waiting for its continuation"));
			expect(lines).toHaveLength(1);
			expect(lines[0]).toContain("only a completed report will be saved");
			expect(lines[0]).not.toContain("the next answer");
		} finally {
			await print.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// A record the next runtime cannot act on must not be swallowed: a mark that silently disappears is the
// failure the record exists to close (design Decision 17).
test("a waiting mark this runtime cannot use is told, not swallowed", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "# Partial before the reload" })]);
		await s.pi.fire("agent_settled", makeSettledEvent(true), s.ctx);

		// A waiting record that names no target: nothing can be saved for it, and the user hears that.
		const branch = [
			customEntry(VERIFY_CONTINUATION_ENTRY_TYPE, { awaitingContinuation: true, changeName: "", series: "d-verify" }, nextEntryId()),
		];
		const s2 = await setup("tui", { branch, resolveChangeRoot: async () => ({ kind: "ok", changeRoot: s.dir }) });
		try {
			await s2.pi.fire("session_start", { type: "session_start", reason: "reload" }, s2.ctx);
			expect(s2.notices.filter((line) => line.includes("continuation was lost"))).toHaveLength(1);
			expect(s2.pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

			await s2.pi.fire("input", makeInputEvent("続けて"), s2.ctx);
			await runEnded(s2, [answer({ type: "text", text: "# Not a report" })]);
			await settleBoundary(s2);
			expect((await readdir(s.dir)).sort()).toEqual(["d-verify1.md"]);
		} finally {
			await s2.dispose();
		}
	} finally {
		await s.dispose();
	}
});

// d-verify3 W-3: the fallback directory's segment is built from the change name, and the change name is
// only ever as well-behaved as the resolver that answered it. A separator would walk out of the fallback
// root, a run of dots would climb, an oversized name would fail the file system, and a name that
// sanitises to nothing would land the report in the root itself.
test("an unfriendly change name still gets its own fallback directory", async () => {
	const base = await mkdtemp(join(tmpdir(), "spirits-verify-fallback-name-"));
	// A regular file where the change directory would be: every change refuses, so only the fallback
	// can hold a report and the segment is what is being measured.
	const blocker = join(base, "blocked");
	await writeFile(blocker, "not a directory\n");
	const fallback = join(base, "state");
	const names: Record<string, string> = {
		"a/b": "a_b",
		"..": "__",
		"....": "____",
		"a\u0000b": "a_b",
		["x".repeat(300)]: "x".repeat(120),
	};
	for (const [changeName, segment] of Object.entries(names)) {
		const s = await setup("tui", {
			listChangeNames: async () => ({ kind: "ok", names: [changeName] }),
			// Under the regular file, so every name refuses: a path built on the change name itself could
			// still be a writable directory (`..` is), which would save into the tree and test nothing.
			resolveChangeRoot: async () => ({ kind: "ok", changeRoot: join(blocker, "change", changeName) }),
			reportFallbackRoot: () => fallback,
		});
		try {
			await s.pi.fire("input", makeInputEvent(`/skill:sprt-opsx-verify-deep ${changeName}`), s.ctx);
			await runEnded(s, [answer({ type: "text", text: `report of ${changeName}` })]);
			await settleBoundary(s);

			expect((await readdir(fallback)).sort()).toEqual([segment]);
			expect(await Bun.file(join(fallback, segment, "d-verify1.md")).text()).toBe(`report of ${changeName}`);
			expect(segment.length).toBeLessThanOrEqual(120);
			await rm(join(fallback, segment), { recursive: true, force: true });
		} finally {
			await s.dispose();
		}
	}
	expect((await readdir(base)).sort()).toEqual(["blocked", "state"]);
	await rm(base, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// The per-run save record the run-end block reads (show-verify-report-at-run-end task 3.1).
//
// The record is the window's own save slot — the last path this run's own save wrote, spent by the
// boundary that ends the run — and the block it feeds is what makes it observable. So each case below
// reads the entries the layer appended instead of the field itself: the three properties are exactly the
// three ways a block could come out wrong.
// ---------------------------------------------------------------------------

/** The report blocks this runtime appended, whichever run each belongs to. */
function blocksOf(s: Setup): Array<{ customType: string; data: unknown }> {
	return s.pi.entries.filter((entry) => entry.customType === VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE);
}

test("a run that saves twice keeps its last destination", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "first report")).isError).toBeUndefined();
		expect((await saveThrough(s, "final report")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "保存しました。" })]);
		await settleBoundary(s);

		// One block, and it names the run's **last** file: the earlier number stays on disk and on its own
		// tool result, and the verification stands on the report written last.
		expect(blocksOf(s)).toHaveLength(1);
		expect(blocksOf(s)[0]?.data).toMatchObject({ path: join(s.dir, "verify2.md"), content: "final report" });
	} finally {
		await s.dispose();
	}
});

test("the next verification starts with no record of the run before it", async () => {
	const s = await setup();
	try {
		await s.pi.fire("input", makeInputEvent("/opsx-verify alpha"), s.ctx);
		expect((await saveThrough(s, "the first verification's report")).isError).toBeUndefined();
		await runEnded(s, [answer({ type: "text", text: "保存しました。" })]);
		await settleBoundary(s);
		expect(blocksOf(s)).toHaveLength(1);

		// Reopening the verification is a new window, and the window owns the save slot. Its boundary has
		// nothing of its own to read back: a record that carried over would show the previous verification's
		// file under a run that never saved, which is the one thing the block must never do.
		await s.pi.fire("input", makeInputEvent("/opsx-verify beta"), s.ctx);
		await runEnded(s, [answer({ type: "text", text: "まだ保存していません" })]);
		await settleBoundary(s);

		expect(blocksOf(s)).toHaveLength(1);
		expect(blocksOf(s)[0]?.data).toMatchObject({ path: join(s.dir, "verify1.md") });
	} finally {
		await s.dispose();
	}
});

test("a failed save leaves no record even when the run's fallback filed the body", async () => {
	const fallback = await mkdtemp(join(tmpdir(), "spirits-verify-run-record-"));
	const s = await setup("tui", {
		resolveChangeRoot: async () => ({ kind: "error", reason: "the openspec root is missing" }),
		reportFallbackRoot: () => fallback,
	});
	try {
		await s.pi.fire("input", makeInputEvent("/skill:sprt-opsx-verify-deep alpha"), s.ctx);
		expect((await saveThrough(s, "the body the model could not save")).isError).toBe(true);
		await runEnded(s, [answer({ type: "text", text: "the answer that follows the failed save" })]);
		await settleBoundary(s);

		// The body really reached the disk, by spirits' own fallback write — and that write is not a save
		// the run made, so the record stays empty and the block stays off a body already on screen.
		expect(await Bun.file(join(fallback, "alpha", "d-verify1.md")).text()).toBe("the body the model could not save");
		expect(blocksOf(s)).toEqual([]);
	} finally {
		await s.dispose();
		await rm(fallback, { recursive: true, force: true });
	}
});
