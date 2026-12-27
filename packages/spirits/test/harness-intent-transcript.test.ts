import { expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createReadTool, initTheme } from "@earendil-works/pi-coding-agent";
import type { EntryRenderOptions, ExecResult, ExtensionContext, SessionEntry, Theme } from "@earendil-works/pi-coding-agent";
import { asExtensionApi, customEntry, fakeContext, fakeSessionManager, nextEntryId, slashCommandInfo } from "./host/fake-pi.ts";
import { registerIntentPrompt } from "../src/harness/intent/prompt.ts";
import { registerIntentTranscript } from "../src/harness/intent/transcript.ts";
import { createIntentTargetTracker, observedPath } from "../src/harness/intent/target.ts";
import { createRoutingPhase, parseCommandInput, spiritsStepEntry } from "../src/routing/phase.ts";
import { parseChangeRoot } from "../src/verify/change-root.ts";
import { ENV_BUNDLED_SKILLS, INTENT_TRANSCRIPT_ENTRY_TYPE, STEP_ENTRY_TYPE, STEP_NAME_OPSX_PROPOSE } from "../src/constants.ts";
import { sessionEntryToContextMessages, SessionManager } from "./pi-runtime/session-manager.ts";
import { FakePi, makeInputEvent } from "./routing/fake-pi.ts";

/**
 * The three things the phase tells this layer: the step now running, the run that opened it, and whether
 * an input just opened it.
 *
 * `runId` is the identifier the layer keys its per-propose state on and writes on the display, so a test
 * that wants to say which run an entry belongs to says it with this string. The real phase mints a uuid
 * per start; this fake counts starts as `run-1`, `run-2`, … for the same reason and to the same effect.
 */
interface PhaseState {
	step: string | undefined;
	started: boolean;
	instance: { name: string } | undefined;
	runId: string | undefined;
	/** How many step starts this fake has handed out identifiers for. */
	starts: number;
}

/** The identifier of the first run a fake phase opens. */
const FIRST_RUN = "run-1";

/** The phase of a step that is running but was not opened by an input. */
function phaseState(step: string | undefined): PhaseState {
	const running = step !== undefined;
	// `starts` counts the identifiers handed out, so the first run a phase opens is `run-1` and the next is
	// `run-2`. A restored run is named by the caller rather than counted here, the way the real phase adopts
	// the identifier a record carries.
	return { step, started: false, instance: running ? { name: step } : undefined, runId: running ? FIRST_RUN : undefined, starts: 0 };
}

/** The phase as the three readers `registerIntentTranscript` asks for. */
function phaseOf(state: PhaseState): {
	step: () => { name: string } | undefined;
	runId: () => string | undefined;
	stepStartedByInput: () => boolean;
} {
	return {
		step: () => state.instance,
		runId: () => state.runId,
		stepStartedByInput: () => state.started,
	};
}

/**
 * A fake host whose `appendEntry()` lands on the branch, the way the real session manager does.
 *
 * "Already shown" is read off the branch rather than kept in memory, so a fake that only records the
 * append would let the second settle of one propose append again and the test would prove nothing.
 */
class BranchRecordingHost extends FakePi {
	branch: SessionEntry[];

	constructor(branch: SessionEntry[]) {
		super();
		this.branch = branch;
	}

	override appendEntry(customType: string, data?: unknown): void {
		super.appendEntry(customType, data);
		this.branch.push(customEntry(customType, data, nextEntryId()));
	}
}

/**
 * The target tracker the entry would hand this layer: the observation is no longer the display's own,
 * so every harness here builds one over the same phase and the same fake `exec` (task 2.1).
 */
function trackerFor(pi: FakePi, phase: ReturnType<typeof phaseOf>) {
	return createIntentTargetTracker({
		phase,
		parseCommandInput,
		parseChangeRoot,
		exec: (command, args, options) => pi.exec(command, args, options),
	});
}

/** A host that refuses renderers, which is the one failure the layer must not subscribe past. */
class RendererRefusingHost extends FakePi {
	override registerEntryRenderer(): void {
		throw new Error("renderers are not available in this runtime");
	}
}

/**
 * A host whose appends also land in the host's own in-memory session.
 *
 * The session is pi's, not a double: what the model is sent is built from the stored entries, so a test
 * that wants to know whether a display reached the context asks pi rather than its own fake.
 */
class HostWithRealSession extends BranchRecordingHost {
	readonly session: SessionManager;

	constructor(branch: SessionEntry[], cwd: string) {
		super(branch);
		this.session = SessionManager.inMemory(cwd);
	}

	override appendEntry(customType: string, data?: unknown): void {
		super.appendEntry(customType, data);
		this.session.appendCustomEntry(customType, data);
	}
}

function harness(options: {
	branch?: SessionEntry[];
	cwd?: string;
	mode?: ExtensionContext["mode"];
	step?: string;
	/** The run the phase comes back with, for a runtime that restores one rather than opening it. */
	runId?: string;
} = {}) {
	const branch = options.branch ?? [];
	const state = phaseState(options.step);
	if (options.runId !== undefined) state.runId = options.runId;
	const pi = new BranchRecordingHost(branch);
	const ctx = fakeContext({
		mode: options.mode ?? "tui",
		cwd: options.cwd ?? "/work",
		sessionManager: fakeSessionManager({ getBranch: () => [...branch] }),
	});
	registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phaseOf(state)) });
	return { pi, ctx, state, branch };
}

/** The step record the routing layer writes when a step opens, naming the run it opened. */
function stepRecord(step: string | undefined, runId?: string): SessionEntry {
	return customEntry(STEP_ENTRY_TYPE, { step, ...(runId === undefined ? {} : { runId }) }, nextEntryId());
}

/** A `tool_call` payload as pi fires it, carrying the nesting id only a nested call has. */
function toolCallEvent(toolName: string, input: Record<string, unknown>, parentToolCallId?: string): unknown {
	return { type: "tool_call", toolCallId: "call-1", toolName, input, ...(parentToolCallId === undefined ? {} : { parentToolCallId }) };
}

/** The settle boundary. The layer reads no field of it, so this is only what pi fires. */
function settleEvent(): unknown {
	return { type: "agent_before_settle" };
}

/** Send one input, with the step-start flag routing would have left behind for it. */
async function sendInput(pi: FakePi, ctx: ExtensionContext, state: PhaseState, text: string, streamingBehavior?: "steer" | "followUp"): Promise<void> {
	// Routing clears the flag on every input and sets it only for a starter that opened a step; a steer
	// and a follow-up join a run in progress and never open one. Opening a step is also what hands the
	// phase a new step object, so an idle input here replaces the instance the same way.
	state.started = streamingBehavior === undefined;
	if (state.started && state.step !== undefined) {
		state.instance = { name: state.step };
		// A start is a new run, and the next run of the same step is still a different one.
		state.runId = `run-${state.starts + 1}`;
		state.starts += 1;
	}
	await pi.fire("input", makeInputEvent(text, streamingBehavior), ctx);
}

/** The display entries the layer appended, without the step records the routing hook wrote beside them. */
function displayed(pi: FakePi): Array<{ customType: string; data: unknown }> {
	return pi.entries.filter((entry) => entry.customType === INTENT_TRANSCRIPT_ENTRY_TYPE);
}

/** The identifiers of the runs the appended displays belong to. */
function displayedRunIds(pi: FakePi): Array<unknown> {
	return displayed(pi).map((entry) => (entry.data as { runId?: unknown }).runId);
}

/** The display entries a branch carries, whatever appended them. */
function displayedOn(branch: readonly SessionEntry[]): SessionEntry[] {
	return branch.filter((entry) => entry.type === "custom" && entry.customType === INTENT_TRANSCRIPT_ENTRY_TYPE);
}

/**
 * A harness on the real routing phase, wired the way the entry wires it: routing's input handler runs
 * first and writes the step record through the hook, the transcript layer reads the phase after it, and a
 * tree move puts the phase back on the branch it landed on.
 *
 * The real phase is the point here. Only it knows that an undo puts the step object the stopped input had
 * displaced back, and that a move builds a new one — the two identities the layer's per-propose state has
 * to tell apart (d-verify1 C-1). A fake phase cannot tell "the same propose again" from "a new one".
 */
function routingHarness(options: { branch: SessionEntry[]; cwd: string; commands: readonly string[] }) {
	const pi = new BranchRecordingHost(options.branch);
	pi.slashCommands = options.commands.map((name) => slashCommandInfo(name, "skill"));
	const phase = createRoutingPhase({
		listCommands: () => pi.getCommands(),
		// The record a reload and a tree move read back, written the way the routing layer writes it.
		hooks: { onStepChange: (step, runId) => pi.appendEntry(STEP_ENTRY_TYPE, { step, runId }) },
	});
	pi.on("input", (event) => {
		phase.handleInput(event.text, event.streamingBehavior);
	});
	pi.on("session_tree", (_event, ctx) => {
		phase.followStepRecord(spiritsStepEntry(ctx.sessionManager.getBranch()));
	});
	registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phase) });
	let branch = options.branch;
	const ctx = fakeContext({
		mode: "tui",
		cwd: options.cwd,
		sessionManager: fakeSessionManager({ getBranch: () => [...branch] }),
	});
	return {
		pi,
		ctx,
		phase,
		/** Stand for a tree move: the branch the session reads becomes `next`. */
		moveTo(next: SessionEntry[]): void {
			branch = next;
			pi.branch = next;
		},
	};
}

/** The starters the routing layer opens a step with, as commands pi would really expand. */
const STARTERS = [STEP_NAME_OPSX_PROPOSE, "opsx-apply"] as const;

/** A real change on disk at `<root>/openspec/changes/<change>/intent.md`, so the layer's own read is what is under test. */
async function makeChange(body: string, change = "add-one"): Promise<{ root: string; changeRoot: string; file: string }> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-transcript-"));
	const changeRoot = path.join(root, "openspec", "changes", change);
	const file = path.join(changeRoot, "intent.md");
	await mkdir(changeRoot, { recursive: true });
	await writeFile(file, body, "utf8");
	return { root, changeRoot, file };
}

function execResult(partial: Partial<ExecResult> = {}): ExecResult {
	return { stdout: "", stderr: "", code: 0, killed: false, truncated: false, ...partial };
}

/** The answer a working CLI gives for a change that exists. */
function statusAnswer(changeRoot: string): ExecResult {
	return execResult({ stdout: JSON.stringify({ changeRoot }) });
}

/** The theme a renderer is handed. A stub is enough: the component is built here, never drawn. */
const stubTheme = { fg: (_color: string, text: string) => text } as unknown as Theme;

const renderOptions: EntryRenderOptions = {
	expanded: false,
	keyText: () => "",
	keyHint: (_key, description) => description,
};

// ---------------------------------------------------------------------------
// 2.1 the input handler
// ---------------------------------------------------------------------------

test("the next propose start replaces what the run before it touched", async () => {
	const { root, changeRoot } = await makeChange("# one\n");
	const { pi, ctx, state, branch } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
	pi.execAnswers.push(statusAnswer(changeRoot));

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(pi.entries).toHaveLength(1);

	// The next propose opens a new step record and its own input, and what the run before it touched is
	// gone with that run: nothing was observed, and this input carried no change name.
	branch.push(stepRecord(STEP_NAME_OPSX_PROPOSE));
	await sendInput(pi, ctx, state, "/opsx-propose");
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toHaveLength(1);
	expect(pi.execs).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

test("both starters carry their first argument through", async () => {
	const { root, changeRoot, file } = await makeChange("# one\n");

	for (const starter of ["/opsx-propose add-one", "/skill:openspec-propose add-one"]) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
		pi.execAnswers.push(statusAnswer(changeRoot));
		await sendInput(pi, ctx, state, starter);
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		expect(pi.execs).toHaveLength(1);
		expect(pi.execs[0]).toMatchObject({ command: "openspec", args: ["status", "--change", "add-one", "--json"] });
		expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# one\n", runId: state.runId } }]);
		expect(pi.errors).toEqual([]);
	}
});

test("an input with no first argument records no change name", async () => {
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: "/work", step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose");
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.execs).toEqual([]);
	expect(pi.entries).toEqual([]);
	expect(pi.errors).toEqual([]);
});

test("a steer and a follow-up join the run and leave what it touched alone", async () => {
	const { root, changeRoot } = await makeChange("# one\n");

	for (const streamingBehavior of ["steer", "followUp"] as const) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
		pi.execAnswers.push(statusAnswer(changeRoot));
		await sendInput(pi, ctx, state, "/opsx-propose add-one");
		// A second input carrying no change name would clear the recorded one if the layer reset on every
		// input instead of only on the start of a propose.
		await sendInput(pi, ctx, state, "/opsx-propose", streamingBehavior);
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		expect(pi.execs.map((call) => call.args)).toEqual([["status", "--change", "add-one", "--json"]]);
		expect(pi.entries).toHaveLength(1);
		expect(pi.errors).toEqual([]);
	}
});

// What this case can show is the record side only: a new runtime over a branch that already carries the
// display. The undo and the branch switch need the real phase, and are three cases below.
test("a reload and a move onto a branch that already showed read the record and show nothing twice", async () => {
	const { root, file } = await makeChange("# one\n");
	const branch = [stepRecord(STEP_NAME_OPSX_PROPOSE, FIRST_RUN)];
	const first = harness({ branch, cwd: root, step: STEP_NAME_OPSX_PROPOSE });
	await sendInput(first.pi, first.ctx, first.state, "/opsx-propose add-one");
	await first.pi.fire("tool_call", toolCallEvent("read", { path: file }), first.ctx);
	await first.pi.fire("agent_before_settle", settleEvent(), first.ctx);
	expect(first.pi.entries).toHaveLength(1);

	// A new runtime over the same branch is what a `/reload` and a move onto the same branch look like from
	// here. It is restored into the run the branch records — the same identifier, because a restore puts
	// that run back rather than opening another one — and finds the display of that run on the branch.
	const reloaded = harness({ branch, cwd: root, step: STEP_NAME_OPSX_PROPOSE, runId: FIRST_RUN });
	await reloaded.pi.fire("agent_before_settle", settleEvent(), reloaded.ctx);

	expect(reloaded.pi.entries).toEqual([]);
	expect(reloaded.pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 2.2 the tool_call handler
// ---------------------------------------------------------------------------

test("of two observations the last path is the one shown", async () => {
	const first = await makeChange("# first\n", "add-one");
	const second = await makeChange("# last\n", "add-two");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: first.root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: first.file }), ctx);
	await pi.fire("tool_call", toolCallEvent("read", { path: second.file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: second.file, content: "# last\n", runId: state.runId } }]);
	expect(pi.errors).toEqual([]);
});

test("a nested read, a bash call, a tsrepl cell and a bare intent.md are not observations", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("read", { path: file }, "call-0/1"), ctx);
	await pi.fire("tool_call", toolCallEvent("bash", { command: `cat ${file}` }), ctx);
	await pi.fire("tool_call", toolCallEvent("tsrepl", { code: `read(${JSON.stringify(file)})` }), ctx);
	await pi.fire("tool_call", toolCallEvent("read", { path: "intent.md" }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	// None of the four was observed, which is why the CLI is still asked: an observation would have
	// ended the search before the fallback, and none of them named a readable intent.
	expect(pi.execs).toHaveLength(1);
	expect(pi.entries).toEqual([]);
	expect(pi.errors).toEqual([]);
});

test("a step that is not propose observes nothing", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord("opsx-apply")], cwd: root, step: "opsx-apply" });

	await sendInput(pi, ctx, state, "/opsx-apply add-one");
	await pi.fire("tool_call", toolCallEvent("read", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.execs).toEqual([]);
	expect(pi.entries).toEqual([]);
	expect(pi.errors).toEqual([]);
});

test("a relative path is read against the session's working directory", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("read", { path: path.join("openspec", "changes", "add-one", "intent.md") }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# one\n", runId: state.runId } }]);
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 2.3 the fallback resolution
// ---------------------------------------------------------------------------

test("every way the fallback can fail ends as no target and no failed run", async () => {
	const { root } = await makeChange("# one\n");
	// A change directory with no intent in it, which is what a name that resolves to nothing looks like.
	const empty = path.join(root, "openspec", "changes", "empty");
	await mkdir(empty, { recursive: true });

	const cases: Array<{ label: string; answers: Array<ExecResult | Error> }> = [
		{ label: "a CLI that is not installed", answers: [] },
		{ label: "a non-zero exit", answers: [execResult({ code: 1, stderr: "no such change" })] },
		{ label: "an answer without a changeRoot", answers: [execResult({ stdout: JSON.stringify({ changes: [] }) })] },
		{ label: "an answer that is not JSON", answers: [execResult({ stdout: "not json" })] },
		{ label: "a CLI that throws on the way out", answers: [new Error("spawn openspec ENOENT")] },
		{ label: "a CLI that did not answer in time", answers: [execResult({ killed: true })] },
		{ label: "a change root with no intent.md in it", answers: [statusAnswer(empty)] },
	];

	for (const item of cases) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
		pi.execAnswers.push(...item.answers);
		await sendInput(pi, ctx, state, "/opsx-propose add-one");
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		expect(pi.entries, item.label).toEqual([]);
		expect(pi.errors, item.label).toEqual([]);
	}
});

test("the CLI is never asked while a path was observed", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.execs).toEqual([]);
	expect(pi.entries).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

test("a relative changeRoot is resolved against the working directory", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
	// The CLI answers with the change root relative to the directory it was asked in.
	pi.execAnswers.push(statusAnswer(path.join("openspec", "changes", "add-one")));

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.execs).toHaveLength(1);
	expect(pi.execs[0]?.options).toMatchObject({ cwd: root });
	expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# one\n", runId: state.runId } }]);
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 2.4 the settle boundary
// ---------------------------------------------------------------------------

test("the appended entry carries the path, the whole file, and the run it belongs to", async () => {
	const { root, file } = await makeChange("# Intent\n\n本文です。\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# Intent\n\n本文です。\n", runId: state.runId } }]);
	expect(pi.errors).toEqual([]);
});

test("the second settle of the same propose appends nothing, a plain follow-up included", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, phase } = routingHarness({ branch: [], cwd: root, commands: STARTERS });

	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	phase.requestResolved();
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(displayed(pi)).toHaveLength(1);

	// A plain follow-up is not a starter, so the routing layer leaves the step alone and the run that
	// answers it settles again — twice, because a step that continues can settle more than once.
	await pi.fire("input", makeInputEvent("understood, no further changes needed"), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(displayed(pi)).toHaveLength(1);
	expect(displayed(pi)[0]?.data).toMatchObject({ path: file });
	expect(pi.errors).toEqual([]);
});

test("the next propose shows again, because its own step record is newer", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state, branch } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(pi.entries).toHaveLength(1);

	branch.push(stepRecord(STEP_NAME_OPSX_PROPOSE));
	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toHaveLength(2);
	expect(pi.errors).toEqual([]);
});

// spec `opsx-intent` / 意図表示の発火条件: what a non-terminal session must not gain is the intent display's
// own entry and its `entry_appended`. That is what the first assertion pins; the second says the layer adds
// nothing else either. The `spirits_step` record such a session writes belongs to the routing layer and
// keeps its `runId`, which `test/routing-register.test.ts` fixes.
test("rpc, print and json append no intent entry", async () => {
	const { root, file } = await makeChange("# one\n");

	for (const mode of ["rpc", "print", "json"] as const) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, mode, step: STEP_NAME_OPSX_PROPOSE });
		await sendInput(pi, ctx, state, "/opsx-propose add-one");
		await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		expect(displayed(pi), mode).toEqual([]);
		expect(pi.entries, mode).toEqual([]);
		expect(pi.errors, mode).toEqual([]);
	}
});

test("no display outside a propose step, whatever the run touched", async () => {
	const { root, file } = await makeChange("# one\n");

	for (const step of ["opsx-apply", "opsx-new", undefined]) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(step)], cwd: root, step });
		await sendInput(pi, ctx, state, "/opsx-propose add-one");
		await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		expect(pi.entries, String(step)).toEqual([]);
		expect(pi.errors, String(step)).toEqual([]);
	}
});

test("an observed path that cannot be read shows nothing and fails nothing", async () => {
	// A directory named `intent.md`: the path is a real observation, and reading it as text fails.
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-unreadable-"));
	const file = path.join(root, "openspec", "changes", "add-one", "intent.md");
	await mkdir(file, { recursive: true });
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	// The observation ended the search, so the CLI is never asked, and the unreadable file ends it too.
	expect(pi.execs).toEqual([]);
	expect(pi.entries).toEqual([]);
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 3.1 the renderer
// ---------------------------------------------------------------------------

test("the renderer is registered, and draws a component without throwing", () => {
	const pi = new FakePi();
	registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phaseOf(phaseState(STEP_NAME_OPSX_PROPOSE))) });

	const renderer = pi.entryRenderers.get(INTENT_TRANSCRIPT_ENTRY_TYPE);
	expect(renderer).toBeInstanceOf(Function);

	const full = customEntry(INTENT_TRANSCRIPT_ENTRY_TYPE, { path: "/work/intent.md", content: "# Intent\n\n本文です。\n" }, nextEntryId());
	expect(renderer?.(full, renderOptions, stubTheme)).toBeDefined();

	const empty = customEntry(INTENT_TRANSCRIPT_ENTRY_TYPE, { path: "", content: "" }, nextEntryId());
	expect(() => renderer?.(empty, renderOptions, stubTheme)).not.toThrow();
	expect(pi.errors).toEqual([]);
});

// `expanded` is ignored on purpose: what was asked for is the whole file, so the last line of the body is
// drawn with the entry closed too, which is the state a transcript is read in.
test("the renderer draws the whole intent, the body's last line included, while closed", () => {
	// `getMarkdownTheme()` is a proxy over the theme a running session initializes, so a test that draws
	// one has to initialize it the way the host does before it can be rendered.
	initTheme(undefined, false);
	const pi = new FakePi();
	registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phaseOf(phaseState(STEP_NAME_OPSX_PROPOSE))) });
	const renderer = pi.entryRenderers.get(INTENT_TRANSCRIPT_ENTRY_TYPE);
	const body = "# Intent\n\n## Anchor\n\n- 依頼の原文\n\n末尾の行です。\n";
	const entry = customEntry(INTENT_TRANSCRIPT_ENTRY_TYPE, { path: "/work/intent.md", content: body }, nextEntryId());

	const drawn = renderer?.(entry, renderOptions, stubTheme);
	const lines = drawn?.render(120).join("\n") ?? "";

	expect(lines).toContain("/work/intent.md");
	expect(lines).toContain("末尾の行です。");
	expect(pi.errors).toEqual([]);
});

test("a runtime that refuses the renderer never subscribes, so nothing is ever appended", () => {
	const pi = new RendererRefusingHost();

	expect(() =>
		registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phaseOf(phaseState(STEP_NAME_OPSX_PROPOSE))) }),
	).toThrow();

	expect(pi.handlersFor("agent_before_settle")).toBe(0);
	expect(pi.handlersFor("input")).toBe(0);
	expect(pi.handlersFor("tool_call")).toBe(0);
});

// spec `opsx-intent` / 同梱スキルが無効でも出る: the switch is driven through the config the intent
// section reads (`loadConfig`, the reader the product runs on `process.env`), not through an emptied
// command list. With it off the section registers nothing at all, and the display still happens: the two
// layers share the step and nothing else.
test("the display does not depend on the bundled skills being on", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
	registerIntentPrompt(asExtensionApi(pi), { phase: phaseOf(state), env: { [ENV_BUNDLED_SKILLS]: "0" } });

	// The section layer is off for real: no subscription, so no run of any step can grow a section.
	expect(pi.handlersFor("before_agent_start")).toBe(0);

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(pi.entries).toEqual([{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# one\n", runId: state.runId } }]);
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 7.1 the frequency across an undo and a tree move (d-verify1 C-1)
// ---------------------------------------------------------------------------

// The three transitions below are the ones the record alone cannot answer. Each one is written against
// the real routing phase, because the identity that decides "the same propose again" from "a new one" is
// the run identifier the phase mints at a start and puts back on every restore: an undo returns to the
// run the stopped input found, and a move adopts the run the branch it landed on records.

test("an undo of another step's start does not show the same propose twice", async () => {
	const { root, file } = await makeChange("# one\n");
	const { pi, ctx, phase } = routingHarness({ branch: [], cwd: root, commands: STARTERS });

	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	// The run asked a model, which is what keeps the step alive across the next idle input.
	phase.requestResolved();
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(displayed(pi)).toHaveLength(1);

	// Another step starts, and the user stops that input before it was sent. The undo writes the step it
	// goes back to, so the newest record on the branch is no longer the one the display follows.
	await pi.fire("input", makeInputEvent("/opsx-apply other"), ctx);
	phase.undoInput(phase.undoToken());
	expect(phase.step()?.name).toBe(STEP_NAME_OPSX_PROPOSE);

	// A follow-up on the same propose runs and settles again.
	await pi.fire("input", makeInputEvent("thanks"), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(displayed(pi)).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

test("an undo of a same-named propose keeps the run on its own change", async () => {
	const first = await makeChange("# one\n", "add-one");
	const second = await makeChange("# two\n", "add-two");
	const { pi, ctx, phase } = routingHarness({ branch: [], cwd: first.root, commands: STARTERS });
	pi.execAnswers.push(statusAnswer(first.changeRoot), statusAnswer(second.changeRoot));

	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	phase.requestResolved();
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(displayed(pi)).toHaveLength(1);
	expect(displayed(pi)[0]?.data).toMatchObject({ path: first.file, content: "# one\n" });
	// The display names the run the routing recorded for this propose, which is what a later runtime reads
	// a restored step back into.
	expect(spiritsStepEntry(pi.branch)).toEqual({
		step: STEP_NAME_OPSX_PROPOSE,
		runId: (displayed(pi)[0]?.data as { runId?: string }).runId,
	});

	// A second propose of the same name starts and is stopped before it was sent. The name is the one
	// already recorded, so the correction the undo writes rests on the run identifier alone (d-verify3 C-1);
	// a `changed` that compared names left the branch naming the cancelled run.
	await pi.fire("input", makeInputEvent("/opsx-propose add-two"), ctx);
	phase.undoInput(phase.undoToken());
	expect(phase.step()?.name).toBe(STEP_NAME_OPSX_PROPOSE);

	await pi.fire("agent_before_settle", settleEvent(), ctx);

	// The continuing run of the first propose shows neither a second copy of its own intent nor the one
	// the stopped input had named: the CLI is asked once, about `add-one`.
	expect(displayed(pi)).toHaveLength(1);
	expect(pi.execs.map((call) => call.args)).toEqual([["status", "--change", "add-one", "--json"]]);
	expect(pi.errors).toEqual([]);
	expect(second.file).not.toBe(first.file);
});

test("a tree move to an unobserved point shows nothing the run before it touched", async () => {
	const first = await makeChange("# one\n", "add-one");
	const second = await makeChange("# two\n", "add-two");
	const { pi, ctx, phase, moveTo } = routingHarness({ branch: [], cwd: first.root, commands: STARTERS });

	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	phase.requestResolved();
	await pi.fire("tool_call", toolCallEvent("write", { path: first.file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);
	expect(displayed(pi)).toHaveLength(1);

	// A second propose observes a different intent and does not settle. Its observation belongs to that
	// step instance and to that branch alone.
	await pi.fire("input", makeInputEvent("/opsx-propose add-two"), ctx);
	await pi.fire("tool_call", toolCallEvent("write", { path: second.file }), ctx);

	// The user moves the branch back to the point before the first display, where nothing was observed.
	moveTo(pi.branch.slice(0, 1));
	await pi.fire("session_tree", { type: "session_tree" }, ctx);
	expect(phase.step()?.name).toBe(STEP_NAME_OPSX_PROPOSE);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	expect(displayed(pi)).toHaveLength(1);
	expect(displayed(pi)[0]?.data).toMatchObject({ path: first.file });
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 7.2 the path spellings the host's own tools accept (d-verify1 C-2, 1.12.0)
// ---------------------------------------------------------------------------

test("the host's own read tool keeps a leading @, so only the bare path shows the intent", async () => {
	const { root, file } = await makeChange("# one\n");
	// The premise, measured rather than assumed: since Pi 1.11.0 the public read tool keeps a leading `@`
	// as part of the path, so it cannot open the file under that spelling.
	await expect(createReadTool(root).execute("call-0", { path: "@openspec/changes/add-one/intent.md" })).rejects.toThrow("@openspec/changes/add-one/intent.md");
	const opened = await createReadTool(root).execute("call-0", { path: "openspec/changes/add-one/intent.md" });
	const text = opened.content.map((part) => (part.type === "text" ? part.text : "")).join("");
	expect(text).toContain("# one");

	for (const [spelling, shows] of [["openspec/changes/add-one/intent.md", true], ["@openspec/changes/add-one/intent.md", false]] as const) {
		const { pi, ctx, state } = harness({ branch: [stepRecord(STEP_NAME_OPSX_PROPOSE)], cwd: root, step: STEP_NAME_OPSX_PROPOSE });
		await sendInput(pi, ctx, state, "/opsx-propose add-one");
		await pi.fire("tool_call", toolCallEvent("read", { path: spelling }), ctx);
		await pi.fire("agent_before_settle", settleEvent(), ctx);

		// The bare spelling names the file the host opened. The `@` spelling is kept as `<cwd>/@openspec/...`
		// just as the host keeps it, so it is not treated as the file the bare path would name.
		expect(pi.entries, spelling).toEqual(shows ? [{ customType: INTENT_TRANSCRIPT_ENTRY_TYPE, data: { path: file, content: "# one\n", runId: state.runId } }] : []);
		expect(pi.errors, spelling).toEqual([]);
	}
});

// ---------------------------------------------------------------------------
// 7.3 the entry stays out of the model's context (d-verify1 W-1)
// ---------------------------------------------------------------------------

// spec `opsx-intent` / entry は LLM の文脈に入らない: asked of pi's own in-memory session, whose branch is
// what the context is built from, rather than of a double that could only repeat the assertion back.
test("the displayed entry is stored and projects to no context message", async () => {
	const { root, file } = await makeChange("# one\n");
	const pi = new HostWithRealSession([stepRecord(STEP_NAME_OPSX_PROPOSE)], root);
	const state = phaseState(STEP_NAME_OPSX_PROPOSE);
	const ctx = fakeContext({
		mode: "tui",
		cwd: root,
		sessionManager: fakeSessionManager({ getBranch: () => [...pi.branch] }),
	});
	registerIntentTranscript(asExtensionApi(pi), { tracker: trackerFor(pi, phaseOf(state)) });

	await sendInput(pi, ctx, state, "/opsx-propose add-one");
	await pi.fire("tool_call", toolCallEvent("write", { path: file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	const stored = pi.session.getBranch().filter((entry) => entry.type === "custom" && entry.customType === INTENT_TRANSCRIPT_ENTRY_TYPE);
	expect(stored).toHaveLength(1);
	expect(sessionEntryToContextMessages(stored[0])).toEqual([]);
	// What the store keeps is also what a later runtime matches a restored step against.
	expect((stored[0] as { data?: unknown }).data).toMatchObject({ runId: state.runId });
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 8.1 the run identifier across an undo and a reload (d-verify2 C-1)
// ---------------------------------------------------------------------------

// The sequence below is the one the 7.1 cases each took singly and missed together. It needs the real
// phase and a second runtime over the branch the first left, because the two facts that decide it are
// the identifier the phase mints at a start and the one it adopts when a record puts a step back.

test("an undo and then a reload do not make a propose display its intent a second time", async () => {
	const { root, file } = await makeChange("# one\n");
	const first = routingHarness({ branch: [], cwd: root, commands: STARTERS });

	await first.pi.fire("input", makeInputEvent("/opsx-propose add-one"), first.ctx);
	first.phase.requestResolved();
	await first.pi.fire("tool_call", toolCallEvent("write", { path: file }), first.ctx);
	await first.pi.fire("agent_before_settle", settleEvent(), first.ctx);
	expect(displayed(first.pi)).toHaveLength(1);
	const opened = (displayed(first.pi)[0]?.data as { runId?: string }).runId;
	expect(typeof opened).toBe("string");

	// Another step starts and the user stops that input. The undo writes the step it goes back to, so the
	// newest record is no longer the one the display follows: the position reading saw a step that had
	// never shown here, which is the half of d-verify2 C-1 the 7.1 cases could not reach.
	await first.pi.fire("input", makeInputEvent("/opsx-apply other"), first.ctx);
	first.phase.undoInput(first.phase.undoToken());

	// `/reload`: a new runtime over the branch the first one left, putting the step back from its record.
	const branch = [...first.pi.branch];
	const second = routingHarness({ branch, cwd: root, commands: STARTERS });
	const restored = spiritsStepEntry(branch);
	expect(restored).toEqual({ step: STEP_NAME_OPSX_PROPOSE, runId: opened });
	second.phase.restoreStep(STEP_NAME_OPSX_PROPOSE, restored?.runId);

	// The propose continues in a run the new runtime has never seen, and observes the same intent again.
	await second.pi.fire("input", makeInputEvent("keep going"), second.ctx);
	await second.pi.fire("tool_call", toolCallEvent("write", { path: file }), second.ctx);
	await second.pi.fire("agent_before_settle", settleEvent(), second.ctx);

	expect(displayed(second.pi)).toEqual([]);
	expect(displayedOn(branch)).toHaveLength(1);
	expect(second.pi.errors).toEqual([]);
});

test("an undo after a reload rewrites the step record with the run from before the reload", async () => {
	const restoredRun = "run-before-reload";
	const branch = [stepRecord(STEP_NAME_OPSX_PROPOSE, restoredRun)];
	const { pi, ctx, phase } = routingHarness({ branch, cwd: "/work", commands: STARTERS });

	// A session start reads the recorded step back with the identifier of the run that opened it.
	const record = spiritsStepEntry(branch);
	phase.restoreStep(STEP_NAME_OPSX_PROPOSE, record?.runId);
	expect(phase.runId()).toBe(restoredRun);

	// Another step starts and the user stops it. The record the undo writes has to carry the identifier of
	// the run it went back to: a fresh one would read as a propose that has never shown, and the same
	// propose would display again after the next reload.
	await pi.fire("input", makeInputEvent("/opsx-apply other"), ctx);
	phase.undoInput(phase.undoToken());

	expect(spiritsStepEntry(pi.branch)).toEqual({ step: STEP_NAME_OPSX_PROPOSE, runId: restoredRun });
	expect(pi.errors).toEqual([]);
});

test("the next propose is a new run, and it displays", async () => {
	const one = await makeChange("# one\n", "add-one");
	const two = await makeChange("# two\n", "add-two");
	const { pi, ctx } = routingHarness({ branch: [], cwd: one.root, commands: STARTERS });

	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	await pi.fire("tool_call", toolCallEvent("write", { path: one.file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	await pi.fire("input", makeInputEvent("/opsx-propose add-two"), ctx);
	await pi.fire("tool_call", toolCallEvent("write", { path: two.file }), ctx);
	await pi.fire("agent_before_settle", settleEvent(), ctx);

	const runs = displayedRunIds(pi);
	expect(runs).toHaveLength(2);
	expect(runs[0]).toBeTruthy();
	expect(runs[1]).toBeTruthy();
	expect(runs[1]).not.toBe(runs[0]);
	expect(displayed(pi)[1]?.data).toMatchObject({ path: two.file, content: "# two\n" });
	expect(pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 8.2 the home shorthand in an observed path (d-verify2 G-2)
// ---------------------------------------------------------------------------

// `os.homedir()` follows neither `HOME` nor anything a test sets, so the two shorthand branches of the
// normalizer are unreachable through a session. The normalizer takes the home for that reason and is
// asked here directly; the end-to-end case above still owns the `@` path behavior.
test("the normalizer expands the home shorthand and keeps the @ marker", () => {
	const home = "/home/rin";

	// Since Pi 1.11.0 the marker pi's editor puts in front of an attached path stays part of the path.
	expect(observedPath("@openspec/changes/add-one/intent.md", home)).toBe("@openspec/changes/add-one/intent.md");
	expect(observedPath("@@openspec/changes/add-one/intent.md", home)).toBe("@@openspec/changes/add-one/intent.md");
	expect(observedPath("openspec/changes/add-one/intent.md", home)).toBe("openspec/changes/add-one/intent.md");
	expect(observedPath("a@b/intent.md", home)).toBe("a@b/intent.md");
	// The shorthand alone is the home itself, and as a root it stands for the home with the rest appended.
	expect(observedPath("~", home)).toBe("/home/rin");
	expect(observedPath("~/openspec/changes/add-one/intent.md", home)).toBe("/home/rin/openspec/changes/add-one/intent.md");
	// A tilde that is not the whole first component is part of a name, as it is in a shell.
	expect(observedPath("~/intent ~/intent.md", home)).toBe("/home/rin/intent ~/intent.md");
	expect(observedPath("~rin/intent.md", home)).toBe("~rin/intent.md");
	// An empty argument is nothing to normalize rather than a crash.
	expect(observedPath("", home)).toBe("");
});

// ---------------------------------------------------------------------------
// 9.1 a cancelled propose of the same name, then a reload (d-verify3 C-1)
// ---------------------------------------------------------------------------

// The 8.1 cases undo another step's start, which the name comparison alone already caught. This one cancels
// a propose of the *same* name, which is what the start confirmation offers on a propose run, and then
// reloads: the two together are the sequence where a `changed` that reads only names left the newest record
// naming the cancelled run, and the new runtime restored that run and showed the intent a second time.
test("cancelling a second propose of the same name and reloading does not show the first one again", async () => {
	const { root, file } = await makeChange("# one\n");
	const first = routingHarness({ branch: [], cwd: root, commands: STARTERS });

	await first.pi.fire("input", makeInputEvent("/opsx-propose add-one"), first.ctx);
	first.phase.requestResolved();
	await first.pi.fire("tool_call", toolCallEvent("write", { path: file }), first.ctx);
	await first.pi.fire("agent_before_settle", settleEvent(), first.ctx);
	expect(displayed(first.pi)).toHaveLength(1);
	const opened = (displayed(first.pi)[0]?.data as { runId?: string }).runId;
	expect(typeof opened).toBe("string");

	// A second propose of the same name opens and the user stops it at the confirmation, the way managed
	// commands do. The phase goes back to the propose that was running.
	await first.pi.fire("input", makeInputEvent("/opsx-propose add-two"), first.ctx);
	first.phase.undoInput(first.phase.undoToken());
	expect(first.phase.runId()).toBe(opened);
	// The branch has to say the same thing the phase does, or a reload reads back the cancelled run.
	expect(spiritsStepEntry(first.pi.branch)).toEqual({ step: STEP_NAME_OPSX_PROPOSE, runId: opened });

	// `/reload`: a new runtime over the branch the first left, restoring the step from its record.
	const branch = [...first.pi.branch];
	const second = routingHarness({ branch, cwd: root, commands: STARTERS });
	const restored = spiritsStepEntry(branch);
	expect(restored).toEqual({ step: STEP_NAME_OPSX_PROPOSE, runId: opened });
	second.phase.restoreStep(STEP_NAME_OPSX_PROPOSE, restored?.runId);

	// The propose continues and observes the same intent again, and settles.
	await second.pi.fire("input", makeInputEvent("keep going"), second.ctx);
	await second.pi.fire("tool_call", toolCallEvent("write", { path: file }), second.ctx);
	await second.pi.fire("agent_before_settle", settleEvent(), second.ctx);

	expect(displayed(second.pi)).toEqual([]);
	expect(displayedOn(branch)).toHaveLength(1);
	expect(second.pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 9.2 a step record written before run identifiers existed (d-verify3 C-2)
// ---------------------------------------------------------------------------

// The branch below is one an older spirits wrote: `{ step }` and nothing else. Restoring it must not mint,
// because a minted identifier is not stored anywhere and the next reload would mint a third one, so the
// display that already happened would be forgotten on every start. What the record already carries is an
// entry id pi gives once and never rewrites, and the identifier is derived from that.
test("a record that names no run identifies the same run on every reload", async () => {
	const { root, file } = await makeChange("# one\n");
	const legacyEntryId = "legacy-step-entry";
	const branch = [customEntry(STEP_ENTRY_TYPE, { step: STEP_NAME_OPSX_PROPOSE }, legacyEntryId)];

	// The derivation is stable, and it is marked so it can never be read as a minted uuid.
	expect(spiritsStepEntry(branch)).toEqual({ step: STEP_NAME_OPSX_PROPOSE, runId: `legacy:${legacyEntryId}` });

	// Three runtimes over the one branch, each restoring the step from that record, observing the same
	// `intent.md`, and settling. The first shows; the two after it read their own display off the branch.
	const identifiers: Array<string | undefined> = [];
	for (const round of [0, 1, 2]) {
		const runtime = routingHarness({ branch, cwd: root, commands: STARTERS });
		runtime.phase.restoreStep(STEP_NAME_OPSX_PROPOSE, spiritsStepEntry(branch)?.runId);
		identifiers.push(runtime.phase.runId());

		await runtime.pi.fire("input", makeInputEvent("keep going"), runtime.ctx);
		await runtime.pi.fire("tool_call", toolCallEvent("write", { path: file }), runtime.ctx);
		await runtime.pi.fire("agent_before_settle", settleEvent(), runtime.ctx);

		expect(displayedOn(branch), `round ${round}`).toHaveLength(1);
		expect(runtime.pi.errors).toEqual([]);
	}

	// Every runtime named the same run, and the display carries that name.
	expect(identifiers).toEqual([`legacy:${legacyEntryId}`, `legacy:${legacyEntryId}`, `legacy:${legacyEntryId}`]);
	expect((displayedOn(branch)[0] as { data?: unknown }).data).toMatchObject({ runId: `legacy:${legacyEntryId}`, path: file });
});
