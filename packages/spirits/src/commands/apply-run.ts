/**
 * The `/spirits-apply` orchestrator: one `## 番号.` group at a time, with the conversation cut between them.
 *
 * The loop is small and the care is all in where it gets its facts. A chunk is started the way a person
 * would start it — `pi.sendUserMessage("/skill:sprt-opsx-apply <change> …", { expandPromptTemplates: true })`
 * — so it opens the `opsx-apply` step and takes that step's role and thinking level, exactly as typing the
 * line would (design Decision 2). Before every chunk a `spirits_clear` boundary goes in, which is what
 * `/spirits-clear` already means to the `context` handler: a chunk sees the section this change gives it and
 * nothing of the chunks behind it.
 *
 * A chunk's life has five stages and they are not one event:
 *
 * 1. **sent** — `sendUserMessage` is called and the chunk is held as an unconfirmed launch. Nothing that
 *    return says tells whether a run followed it: the host's action answers `void`
 *    (`core/extensions/loader.js`) and a session with no model, no auth, or a compaction in progress
 *    starts nothing and settles nothing either.
 * 2. **confirmed** — the host fires `input` for the line with `source: "extension"` and then a
 *    `before_agent_start` whose user prompt carries that same launched text (`_preparePrompt`,
 *    `_expandSkillCommand`). Both halves are asked, because neither alone is enough: a *typed* line with
 *    identical text is another entry's start, and a `before_agent_start` nobody matched to a launch is some
 *    other run (spec 同じ文でも手で打ち始めた開始は自前の起動にしない). Until then the run gets no section:
 *    the brief belongs to the chunk it describes, not to whatever else happened to be running. A send that
 *    was never acknowledged is dropped by the next command line rather than held as a busy session —
 *    anything else makes a start that never began a reason the retry cannot be accepted (d-verify4 C-1);
 * 3. **answered** — every `agent_end` adds its final text, because a chunk can end on more than one and the
 *    work and the report can land in different ones (spec 完了と編集が複数の model の応答に分かれても両方が残る);
 * 4. **settled** — the run's end is the settle boundary: `agent_before_settle.outcome` for a run that got
 *    there, `agent_settled.aborted` for one the user stopped, which never passes the first;
 * 5. **branch** — the round is written up first, whatever the boundary said, and only then does the loop
 *    decide where to go: clean and nothing left open moves on, and a stopped or failed round stops there.
 *
 * Completion is read from none of that. It comes from one round of `openspec instructions apply --json`
 * matched onto the change's own `tasks.md`, which is the same reading that picks the next group: a chunk's
 * record, its branch, and the summary it hands on are all built from boxes the CLI reported at lines this
 * file can point at (spec 塊は tasks.md のグループ 1 つ). An answer that will not map is a stop, never a
 * "nothing left".
 */

import path from "node:path";
import type { ExtensionAPI, ExtensionContext, InputEvent, SlashCommandInfo } from "@earendil-works/pi-coding-agent";
import {
	APPLY_BLOCKED_WORD,
	APPLY_BUSY_REASON,
	APPLY_COMPLETED_NOTICE,
	APPLY_DEPENDENCY_WORD,
	APPLY_INSTRUCTIONS_APPLY_ARGS,
	APPLY_LOG_KIND_CHUNK,
	APPLY_LOG_UNWRITABLE_NOTICE,
	APPLY_NO_GROUPS_NOTICE,
	APPLY_RUN_IN_FLIGHT_NOTICE,
	APPLY_SEND_FAILED_NOTICE,
	APPLY_SUMMARY_PARTS,
	APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE,
	APPLY_SKILL_NAME,
	APPLY_SKILL_UNAVAILABLE_NOTICE,
	APPLY_STATE_UNREADABLE_NOTICE,
	APPLY_STOPPED_NOTICE,
	APPLY_TASKS_FILE_NAME,
	APPLY_TASKS_UNMATCHED_NOTICE,
	CLEAR_ENTRY_TYPE,
	EXTENSION_MODE_TUI,
	INPUT_SOURCE_EXTENSION,
	OPENSPEC_CLI_TIMEOUT_MS,
	RUN_OUTCOME_ABORTED,
	RUN_OUTCOME_ERROR,
	applyWaitingNotice,
	isInteractiveMode,
} from "../constants.ts";
import type { ChangeRootAnswer } from "../shared/change-root-answer.ts";
import {
	appendRegularFileLine,
	createRegularFileAtomically,
	readRegularTextFileForUpdate,
	replaceRegularFileAtomically,
	type AtomicRewriteFailpoint,
} from "../shared/regular-file.ts";
import { lastAssistantText } from "../shared/run-answer.ts";
import {
	checkedSince,
	chunkOfState,
	findGroup,
	readProjectContext,
	readTaskLayout,
	readTracked,
	readTrackedTasks,
	tasksOfSource,
	type ChunkSelection,
	type TaskGroup,
	type TaskLayout,
	type TaskState,
} from "./apply-chunk.ts";
import {
	applyLogPath,
	capItem,
	instructionsLine,
	readApplyLog,
	readChunkReport,
	type ApplyLogLine,
	type BlockedTask,
	type ChunkSummary,
} from "./apply-log.ts";
import type { ApplyPromptState, ChunkSummaryEntry } from "./apply-prompt.ts";
import {
	buildApplySummary,
	renderApplySummaryTranscript,
	type ApplySummaryTranscriptData,
} from "./apply-summary.ts";

/** The tools whose successful results count as an edit or a creation for the log line. */
const EDIT_TOOLS = new Set(["edit", "write"]);

/** The boxes of a change nobody has read: the state a first round starts from when nothing is known. */
const NOTHING_KNOWN: TaskState = { tasks: new Map(), groupOf: new Map() };

/** `openspec <args>` answered with its stdout, or nothing when the round did not answer. */
export type OpenspecRun = (args: readonly string[], timeoutMs: number) => Promise<string | undefined>;

/** What the orchestrator needs from the layers around it, all of it injected (`ARCH-SPIRITS-LAYER`). */
export interface ApplyRunDeps {
	/** One openspec CLI round; `undefined` is the answer for a run that produced no stdout. */
	runOpenspec: OpenspecRun;
	/** Where a named change lives, from `verify/change-root.ts` through the entry. */
	resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer>;
	/** A file's text, or nothing when there is no readable file at that path. */
	readFile: (filePath: string) => Promise<string | undefined>;
	/** pi's command list, for the bundled-skill check. */
	listCommands: () => readonly SlashCommandInfo[];
	/**
	 * Whether the input pi is reading opened a step — the routing phase's own answer (`stepStartedByInput`).
	 *
	 * Waiting and running are released by a start this layer did not send, and only by one pi would really
	 * expand: a word that merely looks like a starter is plain text to pi and starts nothing (spec
	 * `dual-model-routing` / 開始コマンドの判定). The routing layer answers it and this layer may not reach
	 * into another (`ARCH-SPIRITS-LAYER`), so the entry hands the read over.
	 */
	stepStarted: () => boolean;
	/**
	 * The directory bundled skills are written under (`<agentDir>/bundled-skills`).
	 *
	 * The check that a chunk runs on spirits' own copy of its skill rather than a person's file of the
	 * same name asks where the loaded file sits, and only the entry point — which builds that tree — may
	 * name the harness path (`ARCH-SPIRITS-LAYER`: `commands` and `harness` are siblings).
	 */
	bundledSkillsRoot: string;
	/**
	 * Where a line goes when no person can be shown a notice (`print` / `json`).
	 *
	 * The loop's progress, its stops, and its end are facts the person has to hear in every mode (spec
	 * 起動確認と知らせの届け先), and a scripted session's stdout keeps its own shape, so the entry hands the
	 * stream over here the way `verify/register.ts` does (d-verify4 C-12).
	 */
	writeStderr: (line: string) => void;
	/** Test seam that makes the summary's atomic write or rename fail. */
	rewriteFailpoint?: AtomicRewriteFailpoint;
}

/** The one thing `start` needs: which change, and any extra instructions the line carried. */
export interface ApplyRequest {
	changeName: string;
	extraInstructions?: string;
	/** The session's working directory, which is where the CLI looks for a nearest root. */
	cwd: string;
}

/** What one command line that reached the orchestrator did. */
export type ApplyStartResult = { kind: "started" } | { kind: "done" } | { kind: "refused"; reason: string };

/** The orchestration one session holds, in flight or waiting. The prompt section reads this shape. */
export interface Orchestration extends ApplyPromptState {
	/** Running while a chunk's run is going, waiting while the conversation is asked to finish one. */
	phase: "running" | "waiting";
	/** The change's `tasks.md` as last read, which is what a group lookup answers from. */
	layout?: TaskLayout;
	/**
	 * The boxes the last written record was built from, which is what the next run's diff runs on.
	 *
	 * A chunk that waits and is finished by the conversation has to be measured against the state its own
	 * record reported, not against the file as it stood when the command was typed, or the tasks that
	 * record already named would be counted a second time in the continuation's line.
	 */
	baseline?: TaskState;
}

export interface ApplyOrchestrator {
	/** The orchestration this session holds, in flight or waiting. */
	state(): ApplyPromptState | undefined;
	/**
	 * The brief for the run being built: {@link ApplyOrchestrator.state} while its own launch is confirmed.
	 *
	 * A section describes one chunk, so it goes where that chunk's request goes. Handing it to whatever run
	 * happens to be going is how a run of another making gets briefed on this one (spec 他のステップの run
	 * には節を入れない).
	 */
	briefing(): ApplyPromptState | undefined;
	/** Whether this session already holds an orchestration, which is what a second line is refused for. */
	occupied(): boolean;
	/** Begin one orchestration from a resolved command line. */
	start(request: ApplyRequest, ctx: ExtensionContext): Promise<ApplyStartResult>;
	/** End it: what `/spirits-clear`'s handler and a start another entry opened call. */
	release(): void;
}

/** One run this layer is inside: the chunk sent or confirmed, or the conversation that answers for it. */
interface HeldRun {
	group: TaskGroup;
	/** The boxes as they stood when the run began, which is what the log's diff runs on. */
	before: TaskState;
	/** The line this layer sent, which is how its own launch is told from another input. */
	launch?: string;
	/** Whether the host passed that exact line through an `input` of its own (stage 1 above). */
	acknowledged: boolean;
	/** A send matched at a `before_agent_start`. An unconfirmed send answers for nothing (stage 2 above). */
	confirmed: boolean;
	answers: string[];
	files: string[];
}

/** One round of reading the change: its groups, the CLI's boxes for them, and what comes next. */
interface ChangeReading {
	choice: ChunkSelection;
	layout?: TaskLayout;
	state?: TaskState;
	/** The project context the same CLI answer carried. */
	projectContext?: string;
	/** The exact readings used to select the chunk, retained for the final summary. */
	tasksMarkdown?: string;
	instructionsJson?: string;
}

/**
 * The orchestrator of one session, with its event subscriptions.
 *
 * It reaches `pi` only for `sendUserMessage`, `appendEntry`, `registerEntryRenderer`, and the events;
 * everything else comes through {@link ApplyRunDeps}. One orchestration at a time, and what it hands the prompt section is this very
 * object, so a section and a run cannot end up about different changes.
 */
export function createApplyOrchestrator(pi: ExtensionAPI, deps: ApplyRunDeps): ApplyOrchestrator {
	let session: Orchestration | undefined;
	/** The run in flight: sent-but-unconfirmed, or confirmed and working. */
	let held: HeldRun | undefined;
	/** Whether the run being built is the one this orchestration briefed, set by the handler below. */
	let briefed = false;
	/** What the settle boundary of the run in flight said about it, reset by every settle. */
	let boundaryClean = true;

	// The entry is display data only. Register the renderer when the orchestrator is created, beside the
	// layer that appends this entry type, just as the review digest does.
	pi.registerEntryRenderer<ApplySummaryTranscriptData>(APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE, renderApplySummaryTranscript);

	function release(): void {
		session = undefined;
		held = undefined;
		briefed = false;
		reserved = false;
	}

	/** One line, mode-split: a person behind a screen hears a notice, a scripted session reads stderr. */
	function tell(message: string, ctx: ExtensionContext): void {
		if (isInteractiveMode(ctx.mode)) {
			ctx.ui.notify(message, "warning");
			return;
		}
		deps.writeStderr(`${message}\n`);
	}

	// --- subscriptions -------------------------------------------------------

	pi.on("before_agent_start", (event) => {
		const current = session;
		briefed = false;
		if (current === undefined) return undefined;
		const run = held;
		if (run !== undefined) {
			// A chunk in flight is confirmed by its own prompt and by nothing else, and the brief is granted
			// on the same read: a request that does not carry this launch carries no brief for it either.
			if (event.messageType === "user" && launchConfirmed(event.prompt, run)) {
				run.confirmed = true;
				briefed = true;
			}
			return undefined;
		}
		// Nothing in flight: this is the conversation answering for a chunk that waited, which is what the
		// waiting phase exists for (design Decision 7). A run another entry started has already ended the
		// orchestration in the `input` handler below, so what reaches here is about this change.
		const group = current.layout === undefined ? undefined : findGroup(current.layout, current.groupNumber);
		if (group === undefined) return undefined;
		held = { group, before: current.baseline ?? NOTHING_KNOWN, acknowledged: true, confirmed: true, answers: [], files: [] };
		briefed = true;
		return undefined;
	});

	pi.on("tool_result", (event) => {
		const run = held;
		if (run === undefined || !run.confirmed || event.isError) return undefined;
		if (!EDIT_TOOLS.has(event.toolName)) return undefined;
		const target = filePathOf(event.input);
		if (target !== undefined) run.files.push(target);
		return undefined;
	});

	pi.on("agent_end", (event) => {
		const run = held;
		if (run === undefined || !run.confirmed) return undefined;
		const text = lastAssistantText(event.messages);
		if (text !== undefined) run.answers.push(run.answers.length === 0 ? text : `${run.answers.at(-1)}\n\n${text}`);
		return undefined;
	});

	// The two settle boundaries, read the way `verify/register.ts` reads them: an interrupted run reaches
	// `agent_settled(aborted)` without ever passing `agent_before_settle`, and the boundary's own `outcome`
	// is what speaks for a run that got that far — provider retries exhausted says `error` with `aborted`
	// still false, which is why both are asked.
	pi.on("agent_before_settle", (event) => {
		boundaryClean = event.outcome !== RUN_OUTCOME_ERROR && event.outcome !== RUN_OUTCOME_ABORTED;
		return undefined;
	});

	pi.on("agent_settled", async (event, ctx) => {
		const run = held;
		held = undefined;
		briefed = false;
		const clean = boundaryClean;
		boundaryClean = true;
		const current = session;
		if (run === undefined || current === undefined) return undefined;
		// A settle behind a launch that was never confirmed is some other run's end. The chunk that did not
		// start is dropped whole — no section for the run that came after it, and no wait for a chunk that
		// has no run to answer for it (spec run を始めない入力を待たない).
		if (!run.confirmed) {
			release();
			return undefined;
		}
		await finishChunk(run, current, ctx, !event.aborted && clean);
		return undefined;
	});

	// A session this loop was not started in ends it: a new session or `/reload`, a move to another branch,
	// and a session going away. The conversation boundary the chunks are cut with belongs to the branch it
	// was written on, so none of these three keeps a hold on it (design Decision 7).
	pi.on("session_start", () => {
		release();
	});
	pi.on("session_tree", () => {
		release();
	});
	pi.on("session_shutdown", () => {
		release();
	});

	// A start another entry opened ends this session's orchestration, and `/spirits-clear`'s handler calls
	// {@link ApplyOrchestrator.release} for the same reason. Two inputs are not that: the line this layer
	// sent itself, and anything pi does not expand into a step — prose, a word off the step table, a
	// command of the extension's own like `/spirits-intent-apply` (spec 別の step を始めたらやめる,
	// /spirits-clear で待機も解除, ステップを開始しない入力では待機を解かない).
	pi.on("input", (event: InputEvent) => {
		// A steer or a follow-up joins the run in progress; it starts nothing and ends nothing.
		if (event.streamingBehavior !== undefined) return undefined;
		// The send this layer made, seen at the host's own input pass, which fires ahead of the run's
		// `before_agent_start`. Only an extension-origin line is ours: the same text typed at the prompt
		// arrives as `interactive` and is another entry's start rather than one to be swallowed (d-verify4
		// C-2, spec 同じ文でも手で打ち始めた開始は自前の起動にしない).
		if (held !== undefined && !held.confirmed && held.launch === event.text && event.source === INPUT_SOURCE_EXTENSION) {
			held.acknowledged = true;
			return undefined;
		}
		if (session === undefined) return undefined;
		if (startsNoStep(event.text)) return undefined;
		if (deps.stepStarted()) release();
		return undefined;
	});

	// --- the loop ------------------------------------------------------------

	/** The change's own `tasks.md` and the CLI's tracked tasks, read once and matched to each other. */
	async function readChange(changeRoot: string, changeName: string): Promise<ChangeReading> {
		const tasksPath = path.join(changeRoot, APPLY_TASKS_FILE_NAME);
		const markdown = await deps.readFile(tasksPath);
		if (markdown === undefined) return { choice: { kind: "unreadable" } };
		const layout = readTaskLayout(markdown);
		if (layout.groups.length === 0) return { choice: { kind: "no-groups" }, layout };
		const stdout = await deps.runOpenspec([...APPLY_INSTRUCTIONS_APPLY_ARGS, "--change", changeName, "--json"], OPENSPEC_CLI_TIMEOUT_MS);
		if (stdout === undefined) return { choice: { kind: "unreadable" }, layout };
		const tracked = readTrackedTasks(stdout);
		if (tracked === undefined) return { choice: { kind: "unreadable" }, layout };
		const own = tasksOfSource(tracked, tasksPath);
		// The state and the next chunk come out of one match, so a round cannot decide the branch from one
		// reading and the record from another.
		const state = readTracked(layout, own);
		if (state === undefined) return { choice: { kind: "unmatched" }, layout };
		return {
			choice: chunkOfState(layout, state),
			layout,
			state,
			projectContext: readProjectContext(stdout),
			tasksMarkdown: markdown,
			instructionsJson: stdout,
		};
	}

	/** The chunk's log line: what got checked where, what the run edited, and what it said. */
	function buildLine(run: HeldRun, current: Orchestration, state: TaskState): ApplyLogLine {
		const group = findGroup(current.layout ?? { groups: [] }, run.group.number) ?? run.group;
		const report = readChunkReport(run.answers.at(-1));
		const split = checkedSince(run.before, state, group.number);
		return {
			kind: APPLY_LOG_KIND_CHUNK,
			change: current.changeName,
			group: group.number,
			groupHeading: group.heading,
			tasks: group.tasks.map((task) => task.label),
			doneInChunk: split.doneInChunk,
			doneOutside: split.doneOutside,
			files: [...new Set(run.files)],
			// Everything the run reported as stopped, checked or not: an old report is kept and moves
			// nothing (spec 古い申告は完了判定を動かさない).
			blocked: report.blocked,
			open: group.tasks.filter((task) => state.tasks.get(task.label) !== true).map((task) => task.label),
			summary: report.summary,
			ts: Date.now(),
		};
	}

	/**
	 * The chunk is over: write it up, then take the branch its end and its boxes agree on.
	 *
	 * The round is written whatever the boundary said — a stopped run's edits and answer are work the next
	 * chunk reads about — and the branch comes after the write, because the record is what makes a restart
	 * able to pick the group up (spec 会話で解決した塊も行として残る).
	 */
	async function finishChunk(run: HeldRun, current: Orchestration, ctx: ExtensionContext, clean: boolean): Promise<void> {
		const next = await readChange(current.changeRoot, current.changeName);
		const state = next.state;
		// A change whose boxes cannot be read cannot be finished, and a round whose end is not knowable is
		// not a chunk either: no record, no next send (spec 完了状態を読み直せないでは進めない).
		if (state === undefined || next.layout === undefined) {
			release();
			tell(refusalOf(next.choice), ctx);
			return;
		}
		current.layout = next.layout;
		current.projectContext = next.projectContext;
		const line = buildLine(run, current, state);
		// The record exists before the next chunk goes out: a restart reads the log and the boxes, not a
		// memory of what this process was doing (spec 必要な記録が書けないときは通知し、その後の塊を送出しない).
		if (!(await appendRegularFileLine(applyLogPath(current.changeRoot), JSON.stringify(line)))) {
			current.phase = "waiting";
			tell(APPLY_LOG_UNWRITABLE_NOTICE, ctx);
			return;
		}
		// The state this line was written from is what the next run's diff runs on.
		current.baseline = state;
		current.summaries = [...current.summaries, summaryEntry(line)];
		// A run that did not finish cleanly stops the loop even with every box checked, and the group it was
		// sent for stays the group in flight so a later conversation answers for that one and not for the
		// next one (spec 中断では自動で次へ進まない).
		if (!clean) {
			current.phase = "waiting";
			tell(APPLY_STOPPED_NOTICE, ctx);
			return;
		}
		if (line.open !== undefined && line.open.length > 0) {
			current.phase = "waiting";
			// A task the run checked is not one it is still waiting on, whatever its message said.
			const open = new Set(line.open);
			tell(applyWaitingNotice(line.groupHeading ?? "", blockedWords((line.blocked ?? []).filter((entry) => open.has(entry.label)))), ctx);
			return;
		}
		await advance(next, current, ctx);
	}

	/** Write the final summary from the same reading that selected the last chunk. */
	async function writeCompletedSummary(
		next: ChangeReading,
		current: Pick<Orchestration, "changeName" | "changeRoot">,
		ctx: ExtensionContext,
	): Promise<void> {
		if (next.tasksMarkdown === undefined || next.instructionsJson === undefined) return;
		const logged = await readApplyLog(current.changeRoot);
		// An instruction-only log is still a progress log. Its valid row is a presence marker; the
		// summary builder uses chunk rows only for group text and files.
		const log = logged.extraInstructions === undefined
			? logged.chunks
			: [instructionsLine(current.changeName, logged.extraInstructions, 0), ...logged.chunks];
		if (log.length === 0) return;
		const summary = buildApplySummary({
			changeName: current.changeName,
			changeRoot: current.changeRoot,
			tasksMarkdown: next.tasksMarkdown,
			instructionsJson: next.instructionsJson,
			log,
		});
		if (summary === undefined) return;

		// Distinguish an absent target from anything already standing there. Atomic creation and
		// replacement both refuse a symlink or another non-regular file at the final open.
		const existing = await readRegularTextFileForUpdate(summary.summaryPath);
		if (existing.kind === "unreadable") return;
		const written =
			existing.kind === "absent"
				? await createRegularFileAtomically(summary.summaryPath, summary.file, deps.rewriteFailpoint)
				: await replaceRegularFileAtomically(summary.summaryPath, summary.file, deps.rewriteFailpoint);
		if (!written || ctx.mode !== EXTENSION_MODE_TUI) return;
		try {
			pi.appendEntry<ApplySummaryTranscriptData>(APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE, {
				changeName: summary.changeName,
				block: summary.block,
			});
		} catch {
			// The file is already safe; a display failure must not turn completion into a failure.
		}
	}

	/** Send the next chunk of a reading already taken, or end the loop with the notice that says there is none. */
	async function advance(next: ChangeReading, current: Orchestration, ctx: ExtensionContext): Promise<void> {
		if (next.choice.kind === "done") {
			try {
				await writeCompletedSummary(next, current, ctx);
			} catch {
				// Summary generation is an output artifact, never a reason to overturn the CLI's completion.
			}
			// Keep the orchestration occupied during the asynchronous write; a second command must not
			// start beside it and race the same summary path.
			release();
			tell(APPLY_COMPLETED_NOTICE, ctx);
			return;
		}
		if (next.choice.kind !== "chunk") {
			release();
			tell(refusalOf(next.choice), ctx);
			return;
		}
		current.groupNumber = next.choice.group.number;
		current.groupHeading = next.choice.group.heading;
		current.taskLines = next.choice.tasks.map((task) => task.line);
		current.phase = "running";
		await launch(next.choice.group, current, ctx);
	}

	/** Whether the chunk actually went out. A send that threw means the loop is not running. */
	async function launch(group: TaskGroup, current: Orchestration, ctx: ExtensionContext): Promise<boolean> {
		// The boundary goes in before the send, so this chunk's conversation starts here (spec 区切りの記入).
		pi.appendEntry(CLEAR_ENTRY_TYPE, { at: Date.now() });
		const taskLines = group.tasks.map((task) => task.line);
		const text = `/skill:${APPLY_SKILL_NAME} ${current.changeName}\n\n${group.heading}\n${taskLines.join("\n")}`;
		held = { group, before: current.baseline ?? NOTHING_KNOWN, launch: text, acknowledged: false, confirmed: false, answers: [], files: [] };
		try {
			await pi.sendUserMessage(text, { expandPromptTemplates: true });
			return true;
		} catch {
			// A send that threw started nothing. The orchestration is released rather than parked in
			// `waiting`: a waiting phase adopts the next run of the session as the chunk's answer, and here
			// there is no chunk to answer for — holding one would let an unrelated run earn the record of
			// work that never happened.
			release();
			tell(APPLY_SEND_FAILED_NOTICE, ctx);
			return false;
		}
	}

	function refusalOf(choice: ChunkSelection): string {
		if (choice.kind === "no-groups") return APPLY_NO_GROUPS_NOTICE;
		if (choice.kind === "unmatched") return APPLY_TASKS_UNMATCHED_NOTICE;
		return APPLY_STATE_UNREADABLE_NOTICE;
	}

	// --- public --------------------------------------------------------------

	/**
	 * Whether one start is already in flight, from the moment it was accepted.
	 *
	 * The flag is taken **before** the first await of {@link ApplyOrchestrator.start}, because the reads that
	 * pick a change are awaits: a second line accepted while the first is still reading would pass the
	 * "something is already here" test and write a second boundary into the same conversation (d-verify4
	 * C-6). It is released when that start ends, succeeds into a run, or is let go of below.
	 */
	let reserved = false;

	/**
	 * Whether anything here is a run.
	 *
	 * A send the host never passed through its input pass started nothing: `sendUserMessage` answers with
	 * `void`, so a failure before the run begins reaches the host on its own path and leaves this layer
	 * holding a launch that no `before_agent_start` and no settle will ever answer for. Counting it as
	 * in-flight would make the change un-startable for the rest of the session, which is how one refused
	 * start turns into a dead end (d-verify4 C-1).
	 */
	function running(): boolean {
		if (held !== undefined) return !unstartedSend();
		return session !== undefined;
	}

	/** A held launch that neither started nor was ever passed through the host's input pass. */
	function unstartedSend(): boolean {
		return held !== undefined && !held.confirmed && !held.acknowledged;
	}

	return {
		state: () => session,
		briefing: () => (briefed ? session : undefined),
		occupied: () => reserved || running(),
		release,
		async start(request, ctx) {
			// The two states a chunk cannot start from are another run in flight and an orchestration already
			// holding this session, which is the re-invocation the spec refuses before anything is read
			// (spec 再投入は対象解決の前に断られる).
			if (reserved || running()) return { kind: "refused", reason: APPLY_BUSY_REASON };
			reserved = true;
			// A send the host never passed through is let go of here: it is not a run, and keeping it would
			// turn a start that began nothing into a session that cannot be started again (d-verify4 C-1).
			held = undefined;
			session = undefined;
			if (!bundledSkillLoaded()) {
				reserved = false;
				return { kind: "refused", reason: APPLY_SKILL_UNAVAILABLE_NOTICE };
			}

			const resolved = await deps.resolveChangeRoot(request.changeName);
			if (resolved.kind !== "ok") {
				reserved = false;
				return { kind: "refused", reason: resolved.reason };
			}
			const changeRoot = path.isAbsolute(resolved.changeRoot) ? resolved.changeRoot : path.resolve(request.cwd, resolved.changeRoot);

			const next = await readChange(changeRoot, request.changeName);
			if (next.choice.kind === "done") {
				try {
					await writeCompletedSummary(next, { changeName: request.changeName, changeRoot }, ctx);
				} catch {
					// Summary generation is an output artifact, never a reason to overturn the CLI's completion.
				}
				reserved = false;
				return { kind: "done" };
			}
			if (next.choice.kind !== "chunk") {
				reserved = false;
				return { kind: "refused", reason: refusalOf(next.choice) };
		}

			// An argument-less re-run inherits the last instruction the log holds; a new one is written as
			// its own line, which replaces it for the chunks that follow (spec 指示の置き換え). Inheriting
			// needs no record: the line it came from is already in the file.
			const logged = await readApplyLog(changeRoot);
			const extraInstructions = request.extraInstructions ?? logged.extraInstructions;
			session = {
				phase: "running",
				changeName: request.changeName,
				changeRoot,
				groupNumber: next.choice.group.number,
				groupHeading: next.choice.group.heading,
				taskLines: next.choice.tasks.map((task) => task.line),
				summaries: logged.chunks.map(summaryEntry),
				extraInstructions,
				projectContext: next.projectContext,
				layout: next.layout,
				baseline: next.state,
			};
			// The last gate before the boundary goes in: everything above awaited, and a run that started
			// meanwhile is precisely the run a chunk's boundary would cut in half (design Decision 7).
			if (ctx.isIdle?.() === false) {
				session = undefined;
				reserved = false;
				return { kind: "refused", reason: APPLY_RUN_IN_FLIGHT_NOTICE };
			}
			// The instruction line goes in before the first chunk does, so a run that died before it started
			// still leaves its instruction behind for the next one (spec 最初の塊が走らなくても指示が残る).
			if (request.extraInstructions !== undefined && request.extraInstructions.trim() !== "") {
				const written = await appendRegularFileLine(
					applyLogPath(changeRoot),
					JSON.stringify(instructionsLine(request.changeName, request.extraInstructions, Date.now())),
				);
				if (!written) {
					session = undefined;
					reserved = false;
					tell(APPLY_LOG_UNWRITABLE_NOTICE, ctx);
					return { kind: "refused", reason: APPLY_LOG_UNWRITABLE_NOTICE };
				}
			}
			// The orchestration is held by its run from here on; the command line that started it is done.
			const started = await launch(next.choice.group, session, ctx);
			reserved = false;
			return started ? { kind: "started" } : { kind: "refused", reason: APPLY_SEND_FAILED_NOTICE };
		},
	};

	/**
	 * Whether pi loaded spirits' own copy of the chunk skill.
	 *
	 * Two things are asked, and one without the other is not enough: `source === "skill"` says the entry
	 * came from a scanned skill tree rather than an extension or a prompt template, and the path being
	 * under the written bundled tree says it is the copy this binary wrote. A person's `sprt-opsx-apply`
	 * under `<agentDir>/skills/` is loaded ahead of the bundled one by pi's own precedence and must not
	 * start a chunk here (spec 同名の利用者版だけでは起動しない).
	 */
	function bundledSkillLoaded(): boolean {
		let commands: readonly SlashCommandInfo[];
		try {
			commands = deps.listCommands();
		} catch {
			return false;
		}
		return commands.some(
			(command) =>
				command.name === `skill:${APPLY_SKILL_NAME}` &&
				command.source === "skill" &&
				within(deps.bundledSkillsRoot, command.sourceInfo.path),
		);
	}
}

/** One logged chunk as the summary entry the prompt section reads. */
function summaryEntry(line: ApplyLogLine): ChunkSummaryEntry {
	return { groupNumber: line.group ?? "", groupHeading: line.groupHeading, text: summaryText(line) };
}

/**
 * The launch this layer sent, recognised in a prompt the host has read: the skill named as the command, and
 * that group's own task lines standing on their own lines.
 *
 * A `/skill:` line reaches the run with its argument text placed after the skill body
 * (`_expandSkillCommand`), so the sent line's tail survives expansion whole; a line that was never expanded
 * holds it too. The whole launched text is asked for rather than one shared line, because a task line two
 * groups both carry is not a match for this chunk (d-verify4 C-1).
 */
function launchConfirmed(prompt: string | undefined, run: HeldRun): boolean {
	if (prompt === undefined || prompt === "") return false;
	if (!prompt.includes(APPLY_SKILL_NAME)) return false;
	const launched = run.launch ?? "";
	const at = launched.indexOf(" ");
	if (at >= 0 && prompt.includes(launched.slice(at))) return true;
	const lines = prompt.split("\n");
	return run.group.tasks.length > 0 && run.group.tasks.every((task) => lines.some((line) => line.trim() === task.line));
}

/** The file a successful edit or write result names, which is what the log line records. */
function filePathOf(input: Record<string, unknown>): string | undefined {
	for (const key of ["path", "filePath", "file"]) {
		const value = input[key];
		if (typeof value === "string" && value !== "") return value;
	}
	return undefined;
}

/**
 * Whether this input line is something pi would not expand into a step at all.
 *
 * Prose, an empty line, and a command word no starter lists are read as plain text by pi, and none of them
 * says the person left the workflow. Only a line whose command pi can expand — checked against pi's own
 * list by the routing phase — ends the orchestration (spec 他のステップの run には節を入れない).
 */
function startsNoStep(text: string): boolean {
	return commandNameOf(text) === undefined;
}

/** True when `target` is `root` or below it, separator-aware. */
function within(root: string, target: string): boolean {
	const prefix = root.endsWith("/") ? root : `${root}/`;
	return target === root || target.startsWith(prefix);
}

/** pi's command word of one line: everything after the leading `/` up to the first whitespace. */
function commandNameOf(text: string): string | undefined {
	if (!text.startsWith("/")) return undefined;
	const end = text.search(/\s/u);
	const name = end < 0 ? text.slice(1) : text.slice(1, end);
	return name === "" ? undefined : name;
}

/** The stopped tasks of one chunk in the words a notice shows them in: `5.5 BLOCKED ON 6.3`. */
function blockedWords(blocked: readonly BlockedTask[]): string[] {
	return blocked.map((entry) =>
		entry.ref === undefined ? `${entry.label} ${APPLY_BLOCKED_WORD}` : `${entry.label} ${APPLY_BLOCKED_WORD} ${APPLY_DEPENDENCY_WORD} ${entry.ref}`,
	);
}

/** One chunk's summary as one block — its heading, then the labelled parts, empty ones dropped. */
function summaryText(line: { groupHeading?: string; group?: string; summary?: ChunkSummary }): string | undefined {
	const summary = line.summary;
	if (summary === undefined) return undefined;
	const parts: string[] = [];
	for (const { key, heading } of APPLY_SUMMARY_PARTS) {
		const body = summary[key];
		if (typeof body === "string" && body.trim() !== "") parts.push(`#### ${heading}\n${capItem(body)}`);
	}
	if (parts.length === 0) return undefined;
	const heading = line.groupHeading ?? (line.group === undefined ? undefined : `${line.group}.`);
	return heading === undefined ? undefined : [`### ${heading}`, ...parts].join("\n");
}
