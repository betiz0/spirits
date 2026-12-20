/**
 * The `/spirits-apply` loop: one group at a time, cut apart by a conversation boundary.
 *
 * A chunk's life is driven through its five stages here — send, confirm, answer, settle, branch — with the
 * fake host firing the events in the order pi does. The change directory is real because the log line and
 * the group lookup are read from disk, and the openspec round answers from the same `tasks.md`, which is
 * what lets a test move one box between chunks the way the skill does.
 */

import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { InputEvent, SlashCommandInfo } from "@earendil-works/pi-coding-agent";
import {
	APPLY_BUSY_REASON,
	APPLY_COMPLETED_NOTICE,
	MODEL_ROLE_STRONG,
	APPLY_LOG_FILE_NAME,
	APPLY_LOG_UNWRITABLE_NOTICE,
	APPLY_SKILL_UNAVAILABLE_NOTICE,
	APPLY_STATE_UNREADABLE_NOTICE,
	APPLY_STOPPED_NOTICE,
	APPLY_TASKS_UNMATCHED_NOTICE,
	APPLY_RUN_IN_FLIGHT_NOTICE,
	APPLY_LOG_KIND_CHUNK,
	APPLY_SUMMARY_FILE_NAME,
	APPLY_SUMMARY_ITEM_MAX_CHARS,
	APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE,
	CLEAR_COMPACTION_SUMMARY,
	CLEAR_ENTRY_TYPE,
} from "../src/constants.ts";
import type { RoutingSettings } from "../src/config.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { resolveRequestRole, resolveRequestThinkingLevel } from "../src/routing/plan.ts";
import { createApplyOrchestrator } from "../src/commands/apply-run.ts";
import type { AtomicRewriteFailpoint } from "../src/shared/regular-file.ts";
import { boundaryCompactionResult, clearedMessageCount } from "../src/commands/clear.ts";
import { registerApplyPrompt } from "../src/commands/apply-prompt.ts";
import { APPLY_PROMPT_SECTION } from "../src/constants.ts";
import type { ExtensionMode, ReadonlySessionManager } from "../src/types/host.ts";
import { assistantMessage, asExtensionApi, fakeBeforeAgentStartEvent, fakeCompactEvent, fakeCompactionPreparation, fakeContext, fakeCustomScreen, fakeProjection, fakeSessionManager, fakeSourceInfo, fakeUi, systemMessage, userMessage } from "./host/fake-pi.ts";
import { SessionManager } from "./pi-runtime/session-manager.ts";
import { FakePi } from "./routing/fake-pi.ts";

// Two groups, three tasks. `## 1.` is the chunk a fresh run picks, and the file the fake CLI reads.
const TASKS = ["# Tasks", "", "## 1. 定数", "", "- [ ] 1.1 値を置く", "- [ ] 1.2 表を直す", "", "## 2. 塊の組み立て", "", "- [ ] 2.1 グループを読む", ""].join("\n");

const DONE_TASKS = TASKS.replaceAll("- [ ]", "- [x]");

const LONG_SUMMARY = {
	decisions: "あ".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 20),
	deviations: "い".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 20),
	interfaces: "う".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 20),
	leftovers: "え".repeat(APPLY_SUMMARY_ITEM_MAX_CHARS + 20),
};
const LONG_SUMMARY_ANSWER = [
	`### Decisions\n${LONG_SUMMARY.decisions}`,
	`### Deviations from design\n${LONG_SUMMARY.deviations}`,
	`### Interfaces for later chunks\n${LONG_SUMMARY.interfaces}`,
	`### Remaining issues\n${LONG_SUMMARY.leftovers}`,
].join("\n");

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** One loop and its change directory, wired to a fake host. */
interface Loop {
	pi: FakePi;
	ctx: ReturnType<typeof fakeContext>;
	changeRoot: string;
	bundledSkillsRoot: string;
	notices: string[];
	orchestrator: ReturnType<typeof createApplyOrchestrator>;
	/** Stand for the skill checking boxes; the next round reads what is written here. */
	setTasks(markdown: string): void;
	sent(): string[];
	/** What the loop wrote to stderr, which is the only notice a scripted session gets. */
	stderr(): string[];
}

interface LoopOptions {
	tasks?: string;
	/** Which copy of the chunk skill the session loaded, or none at all. */
	skill?: "bundled" | "user" | "absent";
	resolveError?: string;
	refuseSend?: boolean;
	/** Sees every round of the CLI, which is how a test counts chunk decisions. */
	onAsk?: (args: readonly string[]) => void;
	/** An existing change directory and bundled tree, for a second loop over the same change. */
	changeRoot?: string;
	bundledSkillsRoot?: string;
	/** Stands in for the CLI's answer, for the rounds that answer wrongly. */
	trackedOf?: (asking: { markdown: string; tasksPath: string }) => string;
	/** Put the prompt section on this host too, behind the orchestrator, the way the entry wires them. */
	section?: boolean;
	/** The mode pi reports for this session. A stdout mode has no screen to show a notice on. */
	mode?: ExtensionMode;
	/** Whether the host reports itself idle, which is what a start re-checks before its boundary. */
	idle?: boolean;
	/** Test seam that makes the summary's atomic write or rename fail. */
	rewriteFailpoint?: AtomicRewriteFailpoint;
	/** A real pi session behind the context, for the cases that read a conversation back. */
	// biome-ignore lint/suspicious/noExplicitAny: the host's session type is a union the fakes erase.
	/** pi's own session shape, for a case that reads a conversation back out of it. */
	sessionManager?: ReadonlySessionManager;
}

async function makeLoop(options: LoopOptions = {}): Promise<Loop> {
	const fresh = options.changeRoot === undefined;
	const dir = fresh ? await mkdtemp(path.join(tmpdir(), "spirits-apply-run-")) : path.dirname(options.changeRoot as string);
	if (fresh) dirs.push(dir);
	const bundledSkillsRoot = options.bundledSkillsRoot ?? path.join(dir, "bundled-skills");
	const changeRoot = options.changeRoot ?? path.join(dir, "changes", "add-example");
	await mkdir(changeRoot, { recursive: true });
	await mkdir(bundledSkillsRoot, { recursive: true });

	const tasksPath = path.join(changeRoot, "tasks.md");
	const seed = options.tasks ?? (await readFile(tasksPath, "utf8").catch(() => TASKS));
	if (options.tasks !== undefined) await writeFile(tasksPath, options.tasks, "utf8");
	const files = new Map<string, string | undefined>([[tasksPath, seed]]);

	const pi = new FakePi();
	pi.refuseSend = options.refuseSend === true;
	if (options.sessionManager !== undefined) {
		// pi's own session behind the loop: `appendEntry` goes where a real host would put it, which is the
		// only way a test can read a boundary back out of a projection.
		const manager = options.sessionManager as unknown as { appendCustomEntry(customType: string, data?: unknown): void };
		pi.appendEntry = (customType: string, data?: unknown): void => {
			manager.appendCustomEntry(customType, data);
		};
	}
	// The step machine pi's routing runs, registered ahead of the orchestrator so an `input` moves the
	// phase before the loop reads it — which is the order the entry point wires in production.
	const phase = createRoutingPhase({ listCommands: () => pi.getCommands() });
	pi.on("input", (event) => {
		const input = event as InputEvent;
		phase.handleInput(input.text, input.streamingBehavior);
	});
	// The starters the session really has, so a test can name a step and have it be one pi would expand.
	pi.slashCommands = [
		templateCommand("opsx-apply"),
		templateCommand("opsx-verify"),
		skillCommand("skill:openspec-apply-change", "skill", "/nowhere/apply/SKILL.md"),
	];
	if (options.skill !== "absent") {
		// The loaded copy of the skill, at a path inside or outside the bundled tree.
		const from = options.skill === "user" ? path.join(dir, "skills", "sprt-opsx-apply", "SKILL.md") : path.join(bundledSkillsRoot, "1.0.0", "sprt-opsx-apply", "SKILL.md");
		await mkdir(path.dirname(from), { recursive: true });
		await writeFile(from, "---\nname: sprt-opsx-apply\n---\n", "utf8");
		pi.slashCommands.push(skillCommand("skill:sprt-opsx-apply", "skill", from));
	}
	const notices: string[] = [];
	const stderrLines: string[] = [];
	// The context pi would hand a handler or a command: the mode decides which half of `tell()` speaks, and
	// the session behind it is what a boundary counts against.
	const ctx = fakeContext({
		ui: fakeUi({
			setHeader: () => {},
			setWidget: () => {},
			setStatus: () => {},
			notify: (message: string) => {
				notices.push(message);
			},
			custom: fakeCustomScreen({ components: [], closes: [] }),
		}),
		mode: options.mode ?? "tui",
		isIdle: () => options.idle !== false,
		sessionManager:
			options.sessionManager ??
			fakeSessionManager({ getBranch: () => [], buildSessionProjection: () => fakeProjection({ entries: [] }) }),
	});
	const orchestrator = createApplyOrchestrator(asExtensionApi(pi), {
		stepStarted: () => phase.stepStartedByInput(),
		runOpenspec: async (args) => {
			options.onAsk?.(args);
			const markdown = files.get(tasksPath) ?? "";
			return options.trackedOf === undefined ? trackedAnswer(tasksPath, markdown) : options.trackedOf({ markdown, tasksPath });
		},
		resolveChangeRoot: async () => (options.resolveError === undefined ? { kind: "ok", changeRoot } : { kind: "error", reason: options.resolveError }),
		readFile: async (filePath) => files.get(filePath),
		listCommands: () => pi.getCommands(),
		bundledSkillsRoot,
		...(options.rewriteFailpoint === undefined ? {} : { rewriteFailpoint: options.rewriteFailpoint }),
		writeStderr: (line) => {
			stderrLines.push(line.trimEnd());
		},
	});
	if (options.section === true) {
		// Registered after the orchestrator, as `index.ts` does: the launch check runs first and decides
		// whether this request is briefed.
		registerApplyPrompt(asExtensionApi(pi), { state: () => orchestrator.briefing() });
	}
	return {
		pi,
		ctx,
		changeRoot,
		bundledSkillsRoot,
		notices,
		stderr: () => [...stderrLines],
		orchestrator,
		setTasks(markdown: string) {
			files.set(tasksPath, markdown);
		},
		sent: () => pi.sent.map((entry) => entry.text),
	};
}

function skillCommand(name: string, source: SlashCommandInfo["source"], filePath: string): SlashCommandInfo {
	return { name, source, sourceInfo: fakeSourceInfo(filePath) };
}

/** A prompt template pi would expand, which is what a plain `/opsx-…` line is. */
function templateCommand(name: string): SlashCommandInfo {
	return skillCommand(name, "prompt", `/tmp/prompts/${name}.md`);
}

/** The CLI's answer for a `tasks.md`: every labelled line with the line it sits on. */
function trackedAnswer(sourcePath: string, markdown: string): string {
	const lines = markdown.split("\n");
	const tasks: unknown[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? "";
		if (!/^[ \t]*-[ \t]+\[[ xX]\][ \t]+\d+(?:\.\d+)+/u.test(line)) continue;
		tasks.push({ description: line.replace(/^[ \t]*-[ \t]+\[[ xX]\][ \t]*/u, ""), done: /\[[xX]\]/u.test(line), line: index + 1, sourcePath });
	}
	return JSON.stringify({ tasks });
}

/**
 * The input pass pi runs for a send of its own, ahead of that send's `before_agent_start`.
 *
 * It is what tells an extension's launch from the same words typed at the prompt (d-verify4 C-2), so the
 * tests that are about exactly that fire it themselves rather than every run doing so — a conversation that
 * answers a waiting chunk arrives as prose, not as this line.
 */
async function passLaunchThroughInput(loop: Loop, text = launchLine(loop), source: "extension" | "interactive" = "extension"): Promise<void> {
	await loop.pi.fire("input", { type: "input", text, source }, loop.ctx);
}

/** A request of the run in flight: the launch line, and the section slot pi would fill. */
async function briefOf(loop: Loop, prompt: string): Promise<string | undefined> {
	const event = fakeBeforeAgentStartEvent({ prompt, messageType: "user", systemPromptOptions: { sections: {} } });
	await loop.pi.fire("before_agent_start", event, loop.ctx);
	return event.systemPromptOptions.sections?.[APPLY_PROMPT_SECTION];
}

/**
 * One chunk's run, the way pi brings it about: the line passes the input handlers with its own origin,
 * then `before_agent_start` carries the prompt, then the work, then the two settle boundaries.
 */
async function runChunk(
	loop: Loop,
	options: {
		answer?: string;
		edits?: string[];
		outcome?: "completed" | "error" | "aborted";
		aborted?: boolean;
		prompt?: string;
		/** Where the line came from. pi passes an extension's own send through as `extension`. */
		source?: "extension" | "interactive" | "rpc";
	},
): Promise<void> {
	const prompt = options.prompt ?? (loop.pi.sent.at(-1)?.text ?? "");
	await loop.pi.fire(
		"before_agent_start",
		fakeBeforeAgentStartEvent({ prompt, messageType: "user", systemPromptOptions: {} }),
		loop.ctx,
	);
	for (const target of options.edits ?? []) {
		await loop.pi.fire("tool_result", { type: "tool_result", toolCallId: "call-0", toolName: "edit", input: { path: target }, content: [], isError: false }, loop.ctx);
	}
	if (options.answer !== undefined) {
		await loop.pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage(options.answer)] }, loop.ctx);
	}
	await loop.pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: options.outcome ?? "completed" }, loop.ctx);
	await loop.pi.fire("agent_settled", { type: "agent_settled", aborted: options.aborted === true }, loop.ctx);
}

/** The lines the change's log holds, newest last. */
async function loggedLines(loop: Loop): Promise<Record<string, unknown>[]> {
	const text = await readFile(path.join(loop.changeRoot, APPLY_LOG_FILE_NAME), "utf8").catch(() => "");
	return text
		.split("\n")
		.filter((line) => line.trim() !== "")
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** The line of the chunk this loop last sent, which is what the host hands back for it. */
function launchLine(loop: Loop): string {
	return loop.pi.sent.at(-1)?.text ?? "";
}

/** The summary entries are separate from the clear boundaries the loop writes. */
function summaryEntries(loop: Loop): Array<{ customType: string; data: unknown }> {
	return loop.pi.entries.filter((entry) => entry.customType === APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE);
}

/** The summary file, or undefined when the completion path did not create it. */
async function summaryFile(loop: Loop): Promise<string | undefined> {
	return await readFile(path.join(loop.changeRoot, APPLY_SUMMARY_FILE_NAME), "utf8").catch(() => undefined);
}

/** A completed change with one chunk row, including a task completed outside that chunk. */
async function seedCompletedLog(loop: Loop, doneOutside: readonly string[] = ["2.1"]): Promise<void> {
	const line = {
		kind: APPLY_LOG_KIND_CHUNK,
		change: "add-example",
		group: "1",
		groupHeading: "1. 定数",
		tasks: ["1.1", "1.2"],
		doneInChunk: ["1.1", "1.2"],
		doneOutside: [...doneOutside],
		files: ["/work/a.ts"],
		summary: {
			decisions: "- reopened decision",
			deviations: "- reopened deviation",
			interfaces: "- reopened interface",
			leftovers: "- reopened issue",
		},
		ts: 1,
	};
	await writeFile(path.join(loop.changeRoot, APPLY_LOG_FILE_NAME), `${JSON.stringify(line)}\n`, "utf8");
}

/** The four long items must be capped in the brief, not in the log. */
function expectCappedLongSummary(section: string | undefined): void {
	const text = section ?? "";
	expect(text).not.toBe("");
	for (const [label, body] of [
		["Decisions", LONG_SUMMARY.decisions],
		["Deviations from design", LONG_SUMMARY.deviations],
		["Interfaces for later chunks", LONG_SUMMARY.interfaces],
		["Remaining issues", LONG_SUMMARY.leftovers],
	] as const) {
		expect(text).toContain(`#### ${label}\n${body.slice(0, APPLY_SUMMARY_ITEM_MAX_CHARS)}`);
		expect(text).not.toContain(body);
	}
}

// --- starting a run ---------------------------------------------------------

test("a start that cannot name the change reads nothing", async () => {
	const loop = await makeLoop({ resolveError: "no openspec root here" });
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({
		kind: "refused",
		reason: "no openspec root here",
	});
	expect(loop.pi.sent).toEqual([]);
	expect(loop.pi.entries).toEqual([]);
	expect(loop.orchestrator.state()).toBeUndefined();
});

// spec 同名の利用者版だけでは起動しない: the copy pi loaded has to be the one this binary wrote.
test("a session without spirits' own skill does not start a chunk", async () => {
	for (const shape of ["absent", "user"] as const) {
		const loop = await makeLoop({ skill: shape });
		expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({
			kind: "refused",
			reason: APPLY_SKILL_UNAVAILABLE_NOTICE,
		});
		expect(loop.pi.sent).toEqual([]);
	}
});

// spec 再投入は対象解決の前に断られる: the busy answer costs a CLI round nothing.
// The host passed the launch through, so this is a run in flight and not a send that went nowhere.
test("a second line is refused before the change is looked up", async () => {
	let rounds = 0;
	const loop = await makeLoop({ onAsk: () => (rounds += 1) });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	await passLaunchThroughInput(loop);
	expect(rounds).toBe(1);
	expect(await loop.orchestrator.start({ changeName: "add-other", cwd: "/work" }, loop.ctx)).toEqual({ kind: "refused", reason: APPLY_BUSY_REASON });
	expect(rounds).toBe(1);
	expect(loop.pi.sent).toHaveLength(1);
});

test("re-starting a completed change without a progress log only reports done", async () => {
	const loop = await makeLoop({ tasks: DONE_TASKS });
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });
	expect(loop.pi.sent).toEqual([]);
	expect(loop.pi.entries).toEqual([]);
	// The command layer owns the notification for this start-done result. With no progress log there
	// is no summary artifact or display entry to add.
	expect(await summaryFile(loop)).toBeUndefined();
	expect(summaryEntries(loop)).toEqual([]);
});

test("re-starting with only an instruction row creates and regenerates the summary", async () => {
	for (const existing of [false, true]) {
		const loop = await makeLoop({ tasks: DONE_TASKS });
		const instruction = JSON.stringify({
			kind: "instructions",
			change: "add-example",
			extraInstructions: "instruction must not be summarized",
			ts: 1,
		});
		await writeFile(path.join(loop.changeRoot, APPLY_LOG_FILE_NAME), `${instruction}\n`, "utf8");
		if (existing) await writeFile(path.join(loop.changeRoot, APPLY_SUMMARY_FILE_NAME), "old summary\n", "utf8");

		expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });

		const file = await summaryFile(loop);
		expect(file).toContain("# Apply summary");
		expect(file).toContain("Progress: 3/3");
		expect(file).not.toContain("instruction must not be summarized");
		expect(file).not.toContain("old summary");
		expect(summaryEntries(loop)).toHaveLength(1);
	}
});

test("re-starting a completed change creates a missing summary from its log", async () => {
	const loop = await makeLoop({ tasks: DONE_TASKS });
	await seedCompletedLog(loop);

	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });

	const file = await summaryFile(loop);
	expect(file).toContain("# Apply summary");
	expect(file).toContain("Progress: 3/3");
	expect(file).toContain("reopened decision");
	expect(summaryEntries(loop)).toHaveLength(1);
	expect(loop.pi.sent).toEqual([]);
});

test("re-starting after a manual completion includes it in the final group", async () => {
	const loop = await makeLoop({ tasks: DONE_TASKS });
	await seedCompletedLog(loop, []);

	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });

	const file = await summaryFile(loop);
	const secondGroup = file?.split("## 2. 塊の組み立て")[1] ?? "";
	expect(secondGroup).toContain("Completed tasks: 2.1");
	expect(secondGroup.match(/2\.1/g)).toHaveLength(1);
	expect(summaryEntries(loop)).toHaveLength(1);
});

test("re-starting a completed change regenerates an existing summary", async () => {
	const loop = await makeLoop({ tasks: DONE_TASKS });
	await seedCompletedLog(loop);
	const summaryPath = path.join(loop.changeRoot, APPLY_SUMMARY_FILE_NAME);
	await writeFile(summaryPath, "old summary\n", "utf8");

	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });

	expect(await summaryFile(loop)).not.toContain("old summary");
	expect(await summaryFile(loop)).toContain("reopened decision");
	expect(summaryEntries(loop)).toHaveLength(1);
});

test("a failed summary replacement keeps the original file and entry count", async () => {
	let temporaryPath = "";
	const loop = await makeLoop({
		tasks: DONE_TASKS,
		rewriteFailpoint: async (phase, candidate) => {
			if (phase !== "temp-created") return;
			temporaryPath = candidate;
			await rm(candidate);
			await mkdir(candidate);
		},
	});
	await seedCompletedLog(loop);
	const summaryPath = path.join(loop.changeRoot, APPLY_SUMMARY_FILE_NAME);
	await writeFile(summaryPath, "original summary\n", "utf8");
	const entriesBefore = loop.pi.entries.length;

	try {
		expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "done" });
		expect(temporaryPath).not.toBe("");
		expect(await summaryFile(loop)).toBe("original summary\n");
		expect(loop.pi.entries).toHaveLength(entriesBefore);
		expect(summaryEntries(loop)).toEqual([]);
	} finally {
		if (temporaryPath !== "") await rm(temporaryPath, { recursive: true, force: true });
	}
});

test("a send the host refuses leaves nothing waiting behind it", async () => {
	const loop = await makeLoop({ refuseSend: true });
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({
		kind: "refused",
		reason: "spirits-apply: the chunk could not be sent, so it stopped here.",
	});
	await runChunk(loop, { answer: "### Decisions\n- x" });
	// The unconfirmed launch was dropped by the settle: no record, and no second chunk either.
	expect(loop.notices).toContain("spirits-apply: the chunk could not be sent, so it stopped here.");
	// Nothing was sent, nothing is on record, and the session holds no orchestration to wait on.
	expect(loop.sent()).toEqual([]);
	expect(await loggedLines(loop)).toEqual([]);
	expect(loop.orchestrator.state()).toBeUndefined();
	expect(loop.orchestrator.occupied()).toBe(false);
});

// d-verify4 C-1: pi's `sendUserMessage` answers with nothing, so a start whose run never began cannot be
// told from one that ran. It holds no run — no brief, no record, no wait — and the next line is taken.
test("a send the host never began holds nothing, so the line can be given again", async () => {
	const loop = await makeLoop({ section: true });
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "started" });
	// No input pass, no `before_agent_start`: nothing stood up a run behind that send.
	expect(loop.orchestrator.occupied()).toBe(false);
	// A run that is not this one gets no brief, whatever it holds.
	expect(await briefOf(loop, "sprt-opsx-apply に add-example の 1.1 を足す手伝い")).toBeUndefined();

	// The same line again is taken, and it is the second launch that goes out.
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "started" });
	expect(loop.sent()).toHaveLength(2);
	expect(loop.pi.entries.filter((entry) => entry.customType === CLEAR_ENTRY_TYPE)).toHaveLength(2);
	// The dead launch left no record behind: the settle of a run it does not own drops it.
	await runChunk(loop, { answer: "### Decisions\n- x", prompt: "別の用事" });
	expect(await loggedLines(loop)).toEqual([]);
});

// d-verify4 C-6: the reads that pick a change are awaits, so "is something already running?" is answered
// before the first one and the boundary is guarded by a last look at the host right before it goes in.
test("two starts read at once still leave one chunk in the conversation", async () => {
	const loop = await makeLoop();
	const [first, second] = await Promise.all([
		loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx),
		loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx),
	]);
	expect([first, second].filter((outcome) => outcome.kind === "started")).toHaveLength(1);
	expect([first, second].filter((outcome) => outcome.kind === "refused")).toHaveLength(1);
	expect(loop.sent()).toHaveLength(1);
	expect(loop.pi.entries.filter((entry) => entry.customType === CLEAR_ENTRY_TYPE)).toHaveLength(1);
});

// The last gate before the boundary: a run that began while this start was reading is the run a chunk's
// boundary would cut in half, so the start lets it be (spec 実行中の run があれば断られる).
test("a host that became busy while the start was reading starts nothing", async () => {
	let idle = true;
	const loop = await makeLoop();
	// The gate reads the host at the moment it asks, and the answer turns false mid-flight.
	loop.ctx.isIdle = () => idle;
	const pending = loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	idle = false;
	expect(await pending).toEqual({ kind: "refused", reason: APPLY_RUN_IN_FLIGHT_NOTICE });
	expect(loop.pi.entries).toEqual([]);
	expect(loop.sent()).toEqual([]);
});

// --- two groups, run through -----------------------------------------------

// The loop asks the CLI one question and nothing else: it never runs `verify`, `archive`, or a git command,
// which is what keeps an finished change's archiving the person's decision (spec 検証・アーカイブを自動では走らせない).
test("the only round the loop runs is the one that picks the next group", async () => {
	const asked: string[][] = [];
	const loop = await makeLoop({ onAsk: (args) => asked.push([...args]) });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- x" });
	for (const args of asked) {
		expect(args[0]).toBe("instructions");
		expect(args[1]).toBe("apply");
	}
});

test("completion writes the summary and appends one TUI entry", async () => {
	const loop = await makeLoop();
	expect(loop.pi.entryRenderers.has(APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE)).toBe(true);
	const summaryPath = path.join(loop.changeRoot, APPLY_SUMMARY_FILE_NAME);
	// An existing regular file takes the atomic replacement branch rather than being truncated.
	await writeFile(summaryPath, "old summary\n", "utf8");
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, {
		answer: "### Decisions\n- done\n\n### Deviations from design\n- real deviation\n\n### Remaining issues\nなし",
		edits: ["/work/a.ts"],
	});

	const file = await summaryFile(loop);
	expect(file).toContain("# Apply summary");
	expect(file).toContain("Change: add-example");
	expect(file).toContain("Progress: 3/3");
	expect(file).toContain("/work/a.ts");
	expect(file).not.toContain("old summary");
	const entries = summaryEntries(loop);
	expect(entries).toHaveLength(1);
	const data = entries[0]?.data as { changeName?: string; block?: string } | undefined;
	expect(data?.changeName).toBe("add-example");
	expect(data?.block).toContain("Progress: 3/3");
	expect(data?.block).toContain("real deviation");
	expect(data?.block).not.toContain("Remaining issues");
	expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
});

test("a waiting conversation that finishes the last task writes the same summary and one entry", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く"));
	await runChunk(loop, { answer: "### Remaining issues\n1.2 BLOCKED ON 2.1" });
	expect(loop.orchestrator.state()).toMatchObject({ phase: "waiting", groupNumber: "1" });

	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- finished in the conversation" });
	expect(await summaryFile(loop)).toContain("Progress: 3/3");
	expect(summaryEntries(loop)).toHaveLength(1);
	expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
});

test("non-TUI completion writes the file without adding a summary entry", async () => {
	for (const mode of ["rpc", "print", "json"] as const) {
		const loop = await makeLoop({ mode });
		await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
		loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
		await runChunk(loop, { answer: "### Decisions\n- done" });

		expect(await summaryFile(loop)).toContain("Progress: 3/3");
		expect(summaryEntries(loop)).toEqual([]);
		if (mode === "rpc") expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
		else expect(loop.stderr().at(-1)).toBe(APPLY_COMPLETED_NOTICE);
	}
});

// spec scenario "2 塊を 1 回の起動で進める": one boundary per chunk, in order, each launch naming the
// change and its own group, and every round of the CLI asked again.
test("two groups go out as two chunks between two boundaries", async () => {
	let rounds = 0;
	const loop = await makeLoop({ onAsk: () => (rounds += 1) });
	expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({ kind: "started" });
	expect(loop.sent()).toEqual(["/skill:sprt-opsx-apply add-example\n\n1. 定数\n- [ ] 1.1 値を置く\n- [ ] 1.2 表を直す"]);
	expect(loop.pi.entries.map((entry) => entry.customType)).toEqual([CLEAR_ENTRY_TYPE]);

	// The skill finishes group 1, and the settle that follows moves straight on to group 2.
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- 定数は constants に置く", edits: ["/work/a.ts", "/work/b.ts", "/work/a.ts"] });

	expect(loop.sent()).toHaveLength(2);
	expect(loop.sent()[1]).toContain("2. 塊の組み立て");
	expect(loop.sent()[1]).toContain("- [ ] 2.1 グループを読む");
	expect(loop.pi.entries.map((entry) => entry.customType)).toEqual([CLEAR_ENTRY_TYPE, CLEAR_ENTRY_TYPE]);

	// The last chunk finishes and the loop closes with its own notice.
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Remaining issues\nなし" });
	expect(loop.sent()).toHaveLength(2);
	expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
	expect(loop.orchestrator.state()).toBeUndefined();
	// One round for the first chunk, one for the second, one to find nothing left.
	expect(rounds).toBe(3);

	const lines = await loggedLines(loop);
	expect(lines.map((line) => line.group)).toEqual(["1", "2"]);
	expect(lines[0]?.files).toEqual(["/work/a.ts", "/work/b.ts"]);
	expect(lines[0]?.summary).toEqual({ decisions: "- 定数は constants に置く", deviations: "", interfaces: "", leftovers: "" });
	expect(lines[1]?.summary).toEqual({ decisions: "", deviations: "", interfaces: "", leftovers: "なし" });
});

// spec scenario /spirits-apply の追加の指示 and design Decision 4: the instruction is written ahead of the
// chunk it governs, so a run that never started still leaves it behind for the next one.
test("an instruction is recorded ahead of the chunk it governs", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", extraInstructions: "テストは最後にまとめて走らせる", cwd: "/work" }, loop.ctx);
	const lines = await loggedLines(loop);
	// The instruction line is not a chunk: the log holds no finished group yet its instruction stands.
	expect(lines).toHaveLength(1);
	expect(lines[0]?.kind).toBe("instructions");

	// A second loop over the same directory inherits it…
	const inherited = await makeLoop({ changeRoot: loop.changeRoot, bundledSkillsRoot: loop.bundledSkillsRoot });
	await inherited.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	expect(inherited.orchestrator.state()).toMatchObject({ extraInstructions: "テストは最後にまとめて走らせる" });

	// …and a newer line replaces it for the chunks that follow.
	const replaced = await makeLoop({ changeRoot: loop.changeRoot, bundledSkillsRoot: loop.bundledSkillsRoot });
	await replaced.orchestrator.start({ changeName: "add-example", extraInstructions: "いや、先にテストを書く", cwd: "/work" }, loop.ctx);
	expect(replaced.orchestrator.state()).toMatchObject({ extraInstructions: "いや、先にテストを書く" });
	// Both lines are in the one file — append-only — and the read took the newest of them.
	expect((await loggedLines(loop)).map((line) => line.kind)).toEqual(["instructions", "instructions"]);
});

// design Decision 2: the chunk goes out as a skill command, which is what lets the routing layer open its
// step. Both chunks of one run take that step's role and thinking level, not the session's default.
test("both chunks of a run open the step that decides their role", async () => {
	const settings: RoutingSettings = {
		defaultProvider: "anthropic",
		defaultModelId: "claude-sonnet-4-5",
		strong: { provider: "anthropic", modelId: "claude-opus-4-7" },
		steps: { "opsx-apply": { role: "strong", thinking: "high" } },
	};
	const phase = createRoutingPhase({ listCommands: () => [skillCommand("skill:sprt-opsx-apply", "skill", "/nowhere/SKILL.md")] });
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);

	// The host expands the sent line through its input pipeline, which is where a step is opened.
	const first = loop.pi.sent.at(0)?.text ?? "";
	phase.handleInput(first);
	expect(phase.step()?.name).toBe("opsx-apply");
	expect(resolveRequestRole(phase.step(), settings, phase.current())).toBe(MODEL_ROLE_STRONG);
	expect(resolveRequestThinkingLevel(settings, MODEL_ROLE_STRONG, "medium", phase.step())).toBe("high");

	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- x" });
	const second = loop.pi.sent.at(1)?.text ?? "";
	expect(second).toContain("2. 塊の組み立て");
	phase.handleInput(second);
	expect(phase.step()?.name).toBe("opsx-apply");
	expect(resolveRequestRole(phase.step(), settings, phase.current())).toBe(MODEL_ROLE_STRONG);
});

// A box ticked by hand finishes its group, and the next round picks the following one.
test("a hand-ticked group is skipped by the round that follows", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// The person ticks 1.2 while the chunk runs; the CLI sees the file as it now stands.
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- x" });
	expect(loop.sent()).toHaveLength(1);
	expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
	const [line] = await loggedLines(loop);
	// `## 1.` is what the chunk was for; the box in `## 2.` is finished somewhere else as far as it knows.
	expect(line?.doneInChunk).toEqual(["1.1", "1.2"]);
	expect(line?.doneOutside).toEqual(["2.1"]);
});

// --- the branch a chunk's end takes ----------------------------------------

// spec run を始めない入力を待たない: a send no run carried away is dropped whole, and the run that came
// after it is nobody's chunk — no record, no wait, and no brief.
test("a launch that never started is dropped rather than waited for", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// A run begins on a prompt that is not the launch.
	await runChunk(loop, { answer: "別の用事", prompt: "何か起こった" });
	expect(await loggedLines(loop)).toEqual([]);
	expect(loop.sent()).toHaveLength(1);
	expect(loop.orchestrator.state()).toBeUndefined();
	expect(loop.orchestrator.briefing()).toBeUndefined();

	// The next run is a plain conversation: nothing adopts it and the loop sends nothing further.
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- boundaries" });
	expect(await loggedLines(loop)).toEqual([]);
	expect(loop.sent()).toHaveLength(1);
});

test("a run the user stopped stops the loop even with every box checked", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く"));
	await runChunk(loop, { answer: "### Decisions\n- done", aborted: true });
	expect(loop.notices).toContain(APPLY_STOPPED_NOTICE);
	// The stopped round's own work is on record; what it did not earn is the next chunk.
	expect((await loggedLines(loop)).map((line) => line.group)).toEqual(["1"]);
	expect(loop.orchestrator.state()).toMatchObject({ phase: "waiting", groupNumber: "1" });

	// The group stays the one in flight, so a later conversation answers for it and not the next one — and
	// its line counts only what that round checked, not the box the stopped round already reported.
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- done properly" });
	const lines = await loggedLines(loop);
	expect(lines.map((line) => line.group)).toEqual(["1", "1"]);
	expect(lines[0]?.doneInChunk).toEqual(["1.1"]);
	expect(lines[1]?.doneInChunk).toEqual(["1.2"]);
	// Everything is checked now, which ends the loop instead of sending a third chunk.
	expect(loop.sent()).toHaveLength(1);
	expect(loop.notices).toContain(APPLY_COMPLETED_NOTICE);
});

// A provider that ran out of retries reaches the settle boundary with `error` and `aborted` still false.
test("a run that ended in an error sends no further chunk", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く"));
	await runChunk(loop, { answer: "途中で切れた", outcome: "error", edits: ["/work/half.ts"] });
	expect(loop.notices).toContain(APPLY_STOPPED_NOTICE);
	expect(loop.sent()).toHaveLength(1);
	const [line] = await loggedLines(loop);
	expect(line?.doneInChunk).toEqual(["1.1"]);
	expect(line?.files).toEqual(["/work/half.ts"]);
	expect(loop.orchestrator.state()).toMatchObject({ phase: "waiting", groupNumber: "1" });
});

// spec 古い申告は完了判定を動かさない: the report stays on the line and the loop still moves on.
test("an old report is kept on the line and moves nothing", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Remaining issues\nなし\n\n1.1 BLOCKED ON 2.1" });
	const [line] = await loggedLines(loop);
	expect(line?.blocked).toEqual([{ label: "1.1", kind: "依存", ref: "2.1" }]);
	expect(line?.open ?? []).toEqual([]);
	expect(loop.sent()).toHaveLength(2);
	expect(loop.orchestrator.state()).toMatchObject({ phase: "running", groupNumber: "2" });
});

// design Decision 5 and d-verify4 C-3: an answer with a hole in it is no reading at all, and "no reading"
// is a stop on the way in as much as it is at a chunk's end. A hole is any part of a task's identification:
// the line it sits on, the file it came from, the label that names it, or the check itself.
test("an answer that will not map onto the file starts nothing", async () => {
	for (const broken of [
		// No line: which group a task sits in is not knowable.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", done: true }] }),
		// No file, so no way to say the answer speaks about this change at all.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", done: true, line: 5 }] }),
		// No `done`, which is a box nobody said anything about.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", line: 5, sourcePath: "/change/tasks.md" }] }),
	]) {
		const loop = await makeLoop({ trackedOf: () => broken });
		expect(await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx)).toEqual({
			kind: "refused",
			reason: APPLY_STATE_UNREADABLE_NOTICE,
		});
		expect(loop.pi.entries).toEqual([]);
		expect(loop.sent()).toEqual([]);
	}

	// The same file with an answer whose line belongs to another task is the other broken reading.
	const misplaced = await makeLoop({
		trackedOf: ({ tasksPath }) =>
			JSON.stringify({
				tasks: [
					{ description: "1.1 値を置く", done: true, line: 5, sourcePath: tasksPath },
					{ description: "1.2 表を直す", done: true, line: 6, sourcePath: tasksPath },
					// `## 2.`'s task reported at `## 1.`'s line: the answer contradicts the file.
					{ description: "2.1 グループを読む", done: false, line: 5, sourcePath: tasksPath },
					{ description: "3.1 グループを読む", done: false, line: 15, sourcePath: tasksPath },
				],
			}),
	});
	expect(await misplaced.orchestrator.start({ changeName: "add-example", cwd: "/work" }, misplaced.ctx)).toEqual({
		kind: "refused",
		reason: APPLY_TASKS_UNMATCHED_NOTICE,
	});
	expect(misplaced.sent()).toEqual([]);
});

// spec 検証で確認できたタスクだけチェック: a report that names the group's task as stopped keeps it open,
// which is the case where the loop waits instead of moving past it.
test("a chunk that reports a stopped task leaves its group open and waits", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く"));
	await runChunk(loop, { answer: "### Remaining issues\n1.2 BLOCKED ON 2.1" });
	expect(loop.sent()).toHaveLength(1);
	const [line] = await loggedLines(loop);
	expect(line?.open).toEqual(["1.2"]);
	expect(line?.blocked).toEqual([{ label: "1.2", kind: "依存", ref: "2.1" }]);
	expect(line?.doneOutside).toEqual([]);
	expect(loop.orchestrator.state()).toMatchObject({ phase: "waiting", groupNumber: "1" });
});

// design Decision 7: waiting is not an end. The conversation that finishes the group is taken as the
// chunk's answer, recorded, and the loop carries on to the group after it.
test("a waiting loop resumes on the run that finishes the group", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// The chunk stops mid-group with a dependency behind it, and the loop waits on that group.
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く"));
	await runChunk(loop, { answer: "### Remaining issues\n1.2 BLOCKED ON 2.1" });
	expect(loop.orchestrator.state()).toMatchObject({ phase: "waiting", groupNumber: "1" });

	// The conversation is asked to finish `1.2` and does, which closes the group and sends `## 2.`.
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- 依存していた側を先に置く" });
	expect(loop.sent()).toHaveLength(2);
	expect(loop.sent()[1]).toContain("2. 塊の組み立て");
	// Two chunk lines for the one group: the stopped run's record, then the resumed run's.
	expect((await loggedLines(loop)).filter((line) => line.kind === "chunk").map((line) => line.group)).toEqual(["1", "1"]);
});

// spec 完了と編集が複数の model の応答に分かれても両方が残る: a chunk can end on more than one answer, and
// the report and the edits may sit in different ones.
test("an answer spread over two ends is one record", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// Stage 2 confirms the launch, then the work lands in pieces.
	await loop.pi.fire("before_agent_start", fakeBeforeAgentStartEvent({ prompt: loop.sent()[0], messageType: "user", systemPromptOptions: {} }), loop.ctx);
	await loop.pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage("### Decisions\n- 境界は 1 箇所")] }, loop.ctx);
	await loop.pi.fire("tool_result", { type: "tool_result", toolCallId: "call-0", toolName: "write", input: { path: "/work/new.ts" }, content: [], isError: false }, loop.ctx);
	await loop.pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage("### Remaining issues\n2.1 BLOCKED ON 9.1")] }, loop.ctx);
	await loop.pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: "completed" }, loop.ctx);
	await loop.pi.fire("agent_settled", { type: "agent_settled", aborted: false }, loop.ctx);

	const [line] = await loggedLines(loop);
	// Both halves of the report reached the one line, and so did the file the second half wrote.
	expect(line?.summary).toEqual({ decisions: "- 境界は 1 箇所", deviations: "", interfaces: "", leftovers: "2.1 BLOCKED ON 9.1" });
	expect(line?.files).toEqual(["/work/new.ts"]);
});

// The earlier chunk's summary reaches the next one, which is how a chunk sees decisions it was not in.
test("a finished chunk hands its summary to the next one", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- 定数は constants に置く" });
	expect(loop.orchestrator.state()).toMatchObject({
		phase: "running",
		groupNumber: "2",
		summaries: [{ groupNumber: "1", groupHeading: "1. 定数" }],
	});
});

test("long summaries stay full in the log and are capped in live and reopened briefs", async () => {
	const groupOneDone = TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す");
	const loop = await makeLoop({ section: true });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(groupOneDone);
	await runChunk(loop, { answer: LONG_SUMMARY_ANSWER });

	// The log keeps every character; only the brief built for the next chunk is cut.
	const [line] = await loggedLines(loop);
	expect(line?.summary).toEqual(LONG_SUMMARY);
	expectCappedLongSummary(await briefOf(loop, launchLine(loop)));

	// A new orchestrator rebuilds the same brief from the log, with the same four caps.
	const reopened = await makeLoop({
		changeRoot: loop.changeRoot,
		bundledSkillsRoot: loop.bundledSkillsRoot,
		tasks: groupOneDone,
		section: true,
	});
	expect(await reopened.orchestrator.start({ changeName: "add-example", cwd: "/work" }, reopened.ctx)).toEqual({
		kind: "started",
	});
	expectCappedLongSummary(await briefOf(reopened, launchLine(reopened)));
});

test("a log path that is not a regular file stops the loop without a send", async () => {
	const loop = await makeLoop();
	const outside = path.join(path.dirname(loop.changeRoot), "elsewhere.jsonl");
	await writeFile(outside, "", "utf8");
	await symlink(outside, path.join(loop.changeRoot, APPLY_LOG_FILE_NAME));
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- x" });
	expect(loop.notices).toContain(APPLY_LOG_UNWRITABLE_NOTICE);
	expect(loop.sent()).toHaveLength(1);
	// The file behind the link was not written through.
	expect(await readFile(outside, "utf8")).toBe("");
});

// d-verify4 C-12: a scripted session has no screen, and the reason a loop stopped is the one thing its
// operator has to see. stdout keeps the model's own output alone; stderr carries the notice.
test("a session with no screen reads the loop's lines on stderr", async () => {
	const loop = await makeLoop({ mode: "print" });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// A chunk that ends with its group still open parks the loop on a wait, and that line is written.
	await runChunk(loop, { answer: "### Decisions\n- 定数は constants に置く" });
	expect(loop.notices).toEqual([]);
	expect(loop.stderr()).toHaveLength(1);

	// The round that finishes the change says so on the same stream.
	loop.setTasks(TASKS.replaceAll("- [ ]", "- [x]"));
	await runChunk(loop, { answer: "### Decisions\n- done" });
	expect(loop.stderr().at(-1)).toBe(APPLY_COMPLETED_NOTICE);
	expect(loop.notices).toEqual([]);
});

// --- which run gets the brief ------------------------------------------------

// spec 他のステップの run には節を入れない: the section describes one chunk, so it goes with the run that
// carried that chunk's launch and with no other.
test("a chunk's section goes to its own run and to nobody else", async () => {
	const loop = await makeLoop({ section: true });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	expect(await briefOf(loop, loop.sent()[0] ?? "")).toContain("- [ ] 1.1 値を置く");
	expect(await briefOf(loop, "別の用事")).toBeUndefined();
	// d-verify4 C-1: naming the skill, the change, and one line of this group is not the launch. The whole
	// sent text stands for the chunk, so a run built from parts of it is somebody else's work.
	expect(await briefOf(loop, "sprt-opsx-apply add-example\n\n- [ ] 1.1 値を置く")).toBeUndefined();
});

// tasks 8.2: a compaction inside the chunk costs it nothing — the next request of the same chunk is built
// again, with the fixed documents and the summary of the chunk before it.
// d-verify4 C-10: the cut a chunk makes is a count over pi's own projection, so this one runs on a real pi
// session rather than a fake host. The round before a boundary leaves the request that follows it, and a
// compaction whose span reaches back over the boundary takes the clear's summary instead of carrying that
// round into one.
test("a chunk's boundary cuts the round before it out of the next chunk's request", async () => {
	const sm = SessionManager.inMemory(process.cwd());
	sm.appendMessage(systemMessage("system prompt and tool loadout"));
	const loop = await makeLoop({ section: true, sessionManager: sm });

	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// The first chunk's round, stored the way pi stores a run.
	sm.appendMessage(userMessage(launchLine(loop)));
	sm.appendMessage(assistantMessage("1.1 と 1.2 を置いた"));
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- 定数は constants に置く" });

	// `## 2.` went out behind a second boundary, and the round above sits before it.
	const branch = sm.getBranch();
	const boundary = [...branch].reverse().find((entry) => entry.type === "custom" && entry.customType === CLEAR_ENTRY_TYPE);
	expect(boundary?.id).toBeDefined();
	expect(clearedMessageCount(sm)).toBe(2);

	// A compaction that would summarize down to the end of the branch reaches into the cleared round, so the
	// clear takes it over and keeps from its own boundary.
	const taken = boundaryCompactionResult(
		fakeCompactEvent({
			preparation: fakeCompactionPreparation({ firstKeptEntryId: branch.at(-1)?.id ?? "", tokensBefore: 9000 }),
			branchEntries: [...branch],
			reason: "threshold",
			willRetry: false,
			signal: new AbortController().signal,
		}),
		sm,
	);
	expect(taken?.compaction?.summary).toBe(CLEAR_COMPACTION_SUMMARY);
	expect(taken?.compaction?.firstKeptEntryId).toBe(boundary?.id);

	// And the chunk in flight is still briefed for its own next request, summary of the round before it included.
	const section = await briefOf(loop, launchLine(loop));
	expect(section).toContain("### Earlier chunk 1");
	expect(section).toContain("- [ ] 2.1 グループを読む");
});

// spec /spirits-apply の節 / プロジェクトの前提が節に入る: the context rides on the answer the boxes are read
// from, so it costs no round of its own, and every chunk is briefed on the one its own round answered.
test("a chunk is briefed on the project context of the round that picked it", async () => {
	let context = "Hard rule: no deep import";
	let rounds = 0;
	const loop = await makeLoop({
		section: true,
		onAsk: () => (rounds += 1),
		trackedOf: ({ markdown, tasksPath }) => JSON.stringify({ ...(JSON.parse(trackedAnswer(tasksPath, markdown)) as object), context }),
	});
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	expect(rounds).toBe(1);
	const first = await briefOf(loop, launchLine(loop));
	expect(first).toContain("### Project context");
	expect(first).toContain("Hard rule: no deep import");

	context = "Hard rule: exact pins only";
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- x" });
	expect(rounds).toBe(2);
	const second = await briefOf(loop, launchLine(loop));
	expect(second).toContain("Hard rule: exact pins only");
	expect(second).not.toContain("no deep import");
});

// d-verify4 C-2: the line this layer sent comes back through the host's input pass as an extension line.
// The same words arriving from a hand are a different start, and treating them as the layer's own would
// swallow a run that is not its own while leaving the loop holding a session it no longer speaks for.
test("the launch line typed at the prompt is another start, not this layer's own send", async () => {
	const loop = await makeLoop({ section: true });
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	await passLaunchThroughInput(loop, launchLine(loop), "interactive");
	expect(loop.orchestrator.state()).toBeUndefined();
	expect(loop.orchestrator.occupied()).toBe(false);
	// The run that line stands for gets no brief from this loop.
	expect(await briefOf(loop, launchLine(loop))).toBeUndefined();
});

// --- the ends of an orchestration -------------------------------------------

// The two starters of this very step are in the list on purpose: a plain `/opsx-apply` or the OpenSpec
// apply skill is a person starting an un-chunked apply, and it ends the loop (spec 他のステップの run には節を
// 入れない). What the loop already wrote stays written.
test("another start ends the orchestration, and the record it left stays", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	// One chunk finishes on record, so there is something to keep across the release.
	loop.setTasks(TASKS.replace("- [ ] 1.1 値を置く", "- [x] 1.1 値を置く").replace("- [ ] 1.2 表を直す", "- [x] 1.2 表を直す"));
	await runChunk(loop, { answer: "### Decisions\n- boundaries" });

	for (const text of ["/opsx-apply add-example", "/skill:openspec-apply-change", "/opsx-verify add-example"]) {
		await loop.pi.fire("input", { type: "input", text, source: "interactive" }, loop.ctx);
	}
	expect(loop.orchestrator.state()).toBeUndefined();
	expect(loop.orchestrator.occupied()).toBe(false);
	// The settle of the run that follows finishes nothing: the hold is gone, and the file still holds
	// the chunk written before the release.
	await runChunk(loop, { answer: "### Decisions\n- x" });
	expect((await loggedLines(loop)).map((line) => line.kind)).toEqual(["chunk"]);
});

// The line this layer sent is not another start, and prose, an empty line, and a command of the
// extension's own open no step — so none of them ends the orchestration.
test("its own launch line, plain prose, and an extension command leave the orchestration alone", async () => {
	const loop = await makeLoop();
	await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
	for (const text of [loop.sent()[0] ?? "", "このタスクは後にして", "", "/spirits-intent-apply add-example"]) {
		await loop.pi.fire("input", { type: "input", text, source: "extension" }, loop.ctx);
	}
	expect(loop.orchestrator.state()).toMatchObject({ phase: "running" });
});

test("a new session, a branch move, and a shutdown each end it", async () => {
	for (const event of ["session_start", "session_tree", "session_shutdown"]) {
		const loop = await makeLoop();
		await loop.orchestrator.start({ changeName: "add-example", cwd: "/work" }, loop.ctx);
		await passLaunchThroughInput(loop);
		expect(loop.orchestrator.occupied()).toBe(true);
		await loop.pi.fire(event, { type: event, reason: "test" }, loop.ctx);
		expect(loop.orchestrator.state()).toBeUndefined();
		expect(loop.orchestrator.occupied()).toBe(false);
	}
});
