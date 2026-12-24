/**
 * Wiring of the verification report saving: the tool, the verification context around it, the target
 * pin, the auto-save, and the nudge that keeps an unsaved verification from reading as complete.
 *
 * Two lifetimes are held apart here, and the whole layer follows from telling them apart:
 *
 * - The **verification context** (`saveWindow`) is opened by a verifying step's starting input and
 *   closed only by an input that starts a different workflow, a session start, a tree move, and the settle
 *   of a run the host called **completed** that wrote a **finished** report (spec
 *   `verification-report-saving` / 検証のコンテキストのあいだ保存手段を有効にする). A run's settle, an empty
 *   answer, an abort, an exhausted retry, and the step's own end do **not** close it on their own, so the
 *   save tool stays visible and callable across them. A save reaching a file is not the verification
 *   finishing: only the run's own verdict ends it, which is what keeps a stopped or errored run's
 *   continuation owed its report (fix-deep-verify-report-window design Decision 3). The report series and
 *   the execution-time guard read this window.
 * - The **pin** (the target and its store) still *moves* only while the verifying step is open, so a
 *   later plain input cannot re-choose the target (design Decision 2), but it is *cleared* only when
 *   the context closes, so a report written after the step ended still lands under the frozen target.
 *
 * The registration runs **after** the routing layer registered its `input` handlers — the same
 * ordering dependency the fit gate writes down (routing design Decision D10): only after
 * `phase.handleInput` can `phase.step()` and `phase.stepStartedByInput()` say what this input did.
 * Routing's `agent_settled` handler also runs before this file's, so a step that does not continue
 * (the deep verification) is already closed here, aborted or not — which is exactly why the window
 * cannot be derived from the step.
 *
 * The obligation lives only in this runtime's memory: a reload or a reopened session has the step (the
 * routing restores it) but is never nudged. The auto-save is deliberately **not** tied to it — it
 * follows the window and the run that produced the answer, so a verification this runtime only adopted
 * still saves its own report (design Decision 13).
 *
 * A deep verification's report always reaches the disk (design Decisions 15 and 16). The auto-save writes
 * the body the model's save refused when there is one and the run's answer otherwise, **at `agent_end`**:
 * that is the last point a run's answer exists and the process is known to still be running, and a session
 * killed after it lost the report and said nothing. What the write decided is held for the boundary that
 * ends the run — `agent_before_settle`, or `agent_settled(aborted)` for a run the user stopped — which is
 * where the destination is announced. A change that will not hold the report sends it to
 * `<agent dir>/verify-reports/<change>`, one directory per change, and a report neither place will take is
 * announced as missing with both reasons. Only a save that *succeeded* takes a report out of the auto-save's
 * hands, and no path through it ends with nothing saved and nothing said.
 *
 * A run whose own save succeeded also ends with that report back on the screen: `transcript.ts` reads the
 * window's **save slot** (`pendingDisplay`, a path plus its report series — the deep series swaps its
 * run-end block for an extracted digest while folded), reads that file, and appends it as a session entry
 * only a terminal draws. The slot is the run's scope: the save tool fills it, the boundary that ends the run
 * spends it, and `agent_settled` clears it, so a save reaches exactly the screen of the run that made it
 * — the deep verification's step being closed included. It takes the save tool's success alone, which is
 * why the auto-save, an interrupted run, and a failed save get no block: those three already put their
 * body on the screen (spec `verification-report-saving` /
 * レポートを先に保存し保存済み本文をモード分担で表示する).
 *
 * An interrupted run also marks its window as **waiting for the continuation** (design Decision 16): the
 * report the stopped run did not finish is owed by the next run that ends in the same window, whose answer
 * is filed as the next number even though the deep step closed long before it. A stopped run therefore does
 * not spend the once-per-verification auto-save, and a continuation the user stops again leaves the mark up.
 *
 * A report that reached a file is also a candidate for the project's failure-pattern store (design
 * Decision 4 of `add-failure-patterns`): each run's successful saves — the save tool's and the auto-save's,
 * the fallback's included — are held until `agent_settled` of a run the host did not stop, where the
 * re-verification reports' real `### Failure Patterns` sections are merged into `openspec/failure-patterns.md` once per
 * body. Not `agent_before_settle`, which is where the announcements and the nudge live: the host takes an
 * interruption while that handler is awaited and fires `agent_settled(aborted)` after it, and a settled
 * boundary can continue the run, so a store written there would keep rows of a run the user stopped — the
 * before-settle boundary only leaves its verdict for `agent_settled` to weigh. A stopped or errored run
 * drops what it held, the default verification and a `--store` verification never reach the file, and a
 * record that cannot happen costs one notice line: no report, announcement, mark, or nudge changes because
 * of the record.
 *
 * Two routes end a verification with nothing pinned and nothing saved, and no later answer can fix
 * either: the deep verification does not continue, so a run that settled while still asking which
 * change closes its step, and a session on a physical model ends a verification step whose run never
 * resolved as soon as the next input arrives. {@link announceUnpinnedClose} says so once on either
 * route, because a report that will never exist must not end in silence (design Decision 14 of the
 * report-saving change).
 */

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { AgentEndEvent, ExtensionAPI, ExtensionContext, InputEvent } from "@earendil-works/pi-coding-agent";
import type { AgentActivityOutcome, AgentMessage, SessionEntry } from "../types/host.ts";
import { lastAssistantMessage, lastAssistantText } from "../shared/run-answer.ts";
import { sections } from "../shared/markdown-sections.ts";
import {
	failurePatternStoreLocation,
	mergeFailurePatterns,
	readReportedFailurePatterns,
	type ReportedFailurePattern,
} from "../shared/failure-patterns.ts";
import { createRegularFileExclusive, readRegularTextFileForUpdate, writeRegularFile } from "../shared/regular-file.ts";
import {
	COMMAND_SOURCE_EXTENSION,
	FAIL_PATTERN_RECORD_FAILED_NOTICE,
	FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE,
	INPUT_SOURCE_EXTENSION,
	isInteractiveMode,
	RUN_OUTCOME_ABORTED,
	RUN_OUTCOME_ERROR,
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_CONTINUATION_ENTRY_TYPE,
	VERIFY_CONTINUATION_LOST_NO_SERIES,
	VERIFY_CONTINUATION_LOST_NO_TARGET,
	VERIFY_NUDGE_CUSTOM_TYPE,
	VERIFY_REPORT_EMPTY_BODY_REASON,
	VERIFY_REPORT_FALLBACK_DIR_NAME,
	VERIFY_REPORT_FALLBACK_NAME_MAX,
	VERIFY_REPORT_FALLBACK_UNNAMED,
	VERIFY_REPORT_HEADING_VERDICT,
	VERIFY_REPORT_NUDGE_MESSAGE,
	VERIFY_REPORT_PREFIXES,
	VERIFY_REPORT_UNPINNED_NOTICE,
	VERIFY_REPORT_UNPINNED_STDERR_NOTICE,
	VERIFY_REPORT_UNSAVED_NOTICE,
	VERIFY_REPORT_AUTO_SAVE_PREFIX,
	VERIFY_REPORT_UNSAVED_STDERR_NOTICE,
	verifyReportAutoSaveFailedNotice,
	verifyReportAutoSaveFailedStderrNotice,
	verifyReportAutoSaveFallbackNotice,
	verifyReportAutoSaveFallbackStderrNotice,
	verifyReportAutoSaveIncompleteNotice,
	verifyReportAutoSaveIncompleteStderrNotice,
	verifyReportAutoSaveInterruptedNotice,
	verifyReportAutoSaveInterruptedStderrNotice,
	verifyReportAutoSavedNotice,
	verifyReportAutoSavedStderrNotice,
	verifyReportContinuationLostNotice,
	verifyReportContinuationLostStderrNotice,
	verifyReportContinuationRestoredNotice,
	verifyReportContinuationRestoredStderrNotice,
	verifyReportAutoSelectedNotice,
	verifyReportAutoSelectedStderrNotice,
	verifyReportCandidatesNotice,
	verifyReportCandidatesStderrNotice,
	verifyReportNameNotListedReason,
	verifyReportUnresolvedNotice,
	verifyReportUnresolvedStderrNotice,
	type VerifyTargetState,
} from "../constants.ts";
import { parseCommandInput, type RoutingPhase } from "../routing/phase.ts";
import {
	createOpenspecChangeNameLister,
	createOpenspecChangeRootResolver,
	type ChangeNameLister,
	type ProjectRootReader,
} from "./change-root.ts";
import type { AutoSelectOutcome } from "./pin.ts";
import { createVerifyPin } from "./pin.ts";
import { registerVerifyTargetPrompt } from "./prompt.ts";
import { createReportFile } from "./report-name.ts";
import { createReportSaver, type ReportSaver } from "./save.ts";
import { registerVerifyReportTranscript, type SavedReportSlot } from "./transcript.ts";
import { createVerifyReportSaveTool } from "./tool.ts";

/** A save the nudge is waiting for, and how far the one-time nudge got. */
interface SaveObligation {
	saved: boolean;
	nudged: boolean;
}

/**
 * One run's answer, as `agent_end` recorded it before that event's auto-save write took it (design
 * Decisions 3, 13, and 16).
 *
 * The flag is what lets the auto-save run without an obligation in front of it: it says *which* run the
 * answer came from, which the obligation never could.
 */
interface AnswerCandidate {
	/**
	 * The text blocks of the run's last assistant message, or undefined when that message carried no
	 * text (design Decision 3): an earlier message is not reached, so nothing is filed.
	 */
	text: string | undefined;
	/**
	 * Whether the deep verification's step was open for that run. This is the auto-save's subject: a
	 * run the step never covered is nobody's report, whatever the window still holds — unless the window is
	 * waiting for the continuation of a stopped run, which is the other way in (design Decision 16).
	 */
	deep: boolean;
	/**
	 * How far that run came, read off its own final message the way the host reads it (design Decision 17):
	 * `aborted` for a run the user stopped, `incomplete` for one that ended on the host's error outcome —
	 * which is what a deep verification whose provider retries were exhausted leaves behind, where
	 * `agent_settled` still says `aborted: false` (d-verify3 W-2).
	 */
	kind: RunReportKind;
	/**
	 * Whether that run saved a report through the save tool. The auto-save's suppression rides with the
	 * answer it belongs to: the run's own save stops **its** answer, and it stops no later run's, so a
	 * draft saved on one run leaves the finished report a waiting mark is owed still owed
	 * (fix-deep-verify-report-window C-2).
	 */
	modelSaved: boolean;
}

/**
 * How far the run that left a body came, told the way the host tells it (design Decision 17).
 */
type RunReportKind = "settled" | "aborted" | "incomplete";

/**
 * The host's own rule for that verdict: the final assistant message's `stopReason` decides it, which is how
 * the host sets `_lastActivityOutcome` (`agent-session.js`) before handing the outcome to
 * `agent_before_settle`. Reading it here at `agent_end` says what **this** run left, even when a later
 * run's boundary is the one that speaks.
 */
function runReportKind(messages: readonly AgentMessage[]): RunReportKind {
	const stop = lastAssistantMessage(messages)?.stopReason;
	if (stop === RUN_OUTCOME_ABORTED) return "aborted";
	if (stop === RUN_OUTCOME_ERROR) return "incomplete";
	return "settled";
}

/**
 * The same three-way verdict from the outcome the settle boundary carries, which is the host's reading of
 * the same `stopReason` — the two cannot disagree on a run that reached both, and only a boundary sees a
 * run that ended without an `agent_end`.
 */
function boundaryRunKind(outcome: AgentActivityOutcome): RunReportKind {
	if (outcome === RUN_OUTCOME_ABORTED) return "aborted";
	if (outcome === RUN_OUTCOME_ERROR) return "incomplete";
	return "settled";
}

/**
 * A finished report: the body carries {@link VERIFY_REPORT_HEADING_VERDICT} as a heading line outside a
 * fenced block (fix-deep-verify-report-window, design Decision 1). The shared scan owns the fence rules,
 * so a verdict heading quoted inside an example does not finish a report, and `digest.ts` reads the same
 * heading to cut the run-end summary.
 */
function completedReport(body: string): boolean {
	return sections(body).some((section) => section.heading === VERIFY_REPORT_HEADING_VERDICT);
}

/**
 * What a run's auto-save wrote, held from `agent_end` (which writes) to the boundary that ends the run
 * (which says where it went) — design Decisions 16 and 17.
 *
 * Holding it is what lets the write come first without announcing twice. The body travels with it so the
 * same text is never filed twice, and the kind decides which notice the boundary speaks: a version from an
 * unfinished run is announced as a version even when the boundary that reaches it belongs to a run the
 * host calls completed.
 */
interface PendingAutoSave {
	wrote: DeepReportWrite;
	body: string;
	kind: RunReportKind;
}

/**
 * Where one deep verification report landed: a file, with why the change refused it when the fallback
 * had to take it, or the reasons both destinations refused it (design Decision 15).
 */
type DeepReportWrite =
	| { kind: "written"; path: string; changeRefused?: string }
	| { kind: "refused"; reasons: string[] };

/**
 * One run's saved report bodies, filed under that run's own verdict for the failure-pattern record
 * (design Decision 4 of `add-failure-patterns`). Only a finished run's bodies are ever merged; a run
 * the user stopped or that ended on an error leaves nothing behind, and no body is reflected twice.
 */
interface SavedReportRun {
	readonly bodies: readonly string[];
	readonly settled: boolean;
}

/**
 * The open verification context (design Decision 1): what series its reports take, and the facts that
 * belong to that one verification rather than to one of its runs.
 */
interface SaveWindow {
	/** The report series every save in this window takes (`verify` / `d-verify`). */
	series: string;
	/** Whether the auto-save has already run for this verification (design Decision 6: at most once). */
	autoSaved: boolean;
	/**
	 * Where the model's own save last landed in the run now going on, with the series that wrote it, or
	 * undefined when that run saved nothing through the save tool — the run-end display's whole input.
	 *
	 * The series travels with the path because the display decides per series: only the deep verification's
	 * block swaps between its extracted digest and the whole file (design Decision 3).
	 *
	 * The field is the run's scope, not a key into one: written by a save, spent by the boundary that ends
	 * the run, and cleared by `agent_settled` so a run the user stopped cannot leave its save for the next
	 * run to display. A run that saved twice therefore gets one block, and it names the **last** file
	 * because that is the report the verification stands on.
	 *
	 * Written only by the save tool's own success: the auto-save and the fallback that files a body the save
	 * refused are spirits' writes, and their body is already on the screen, so putting them here would show
	 * it twice (design Decision 3, spec `verification-report-saving` /
	 * 保存に失敗した run は別ブロックを出さない).
	 */
	pendingDisplay: SavedReportSlot | undefined;
	/**
	 * Whether the model's own save succeeded in the run still going.
	 *
	 * A report a run saved itself is not filed again from that run's answer (design Decision 5), and the
	 * suppression ends with the run: `agent_end` takes the fact into the answer candidate, and
	 * `agent_settled` drops the flag, so a draft saved on one run never stops the finished report a later
	 * run is owed (fix-deep-verify-report-window C-2). Dropping it at the settle rather than at the first
	 * `agent_end` is what keeps an auto-retry's `agent_end` inside the same run suppressed
	 * (fix-deep-verify-report-window d-verify3 C-2). A failed save is not in here: its body is what the run's
	 * fallback files, because the verification is owed that report either way (design Decision 15). The
	 * auto-save reads this through the candidate instead of the obligation, which it must not depend on
	 * (design Decision 13).
	 */
	modelSavedThisRun: boolean;
	/**
	 * Whether a **finished** report — one carrying {@link VERIFY_REPORT_HEADING_VERDICT} outside a fence —
	 * reached a file during the run that is ending, through the save tool or the auto-save.
	 *
	 * This is what separates "a report exists" from "the verification is done", and it is scoped to one
	 * run: the settle of a run the host called completed closes the window on it, after the run-end display,
	 * the destination notices, and the failure-pattern record, while a run the host stopped or left on an
	 * exhausted retry weighs it as the reason its own save owes a continuation, then drops it (spec
	 * シナリオ「完成したレポートが保存されると閉じる」「完成していない本文の保存では閉じない」,
	 * fix-deep-verify-report-window design Decision 3).
	 */
	completedReportWritten: boolean;
	/**
	 * The body the model's save last failed to write, which the run's auto-save files instead.
	 *
	 * A model that wrote a report and lost it to an I/O failure must not have its prose answer filed in
	 * its place (design Decision 15). Consumed by the run's write, like the answer.
	 */
	failedBody: string | undefined;
	/**
	 * The run end whose answer the next write has not taken yet, or undefined while the window waits for a
	 * run to end (design Decision 13). Replaced by every `agent_end`, consumed by the write that follows it.
	 */
	answer: AnswerCandidate | undefined;
	/**
	 * Every body this window has filed, so a run that ends again with the same text never files it twice.
	 * This replaces "one write is outstanding at most" as the duplicate guard (design Decision 17): a run
	 * that ends a second time with a **different** body is the retry case whose answer must reach the disk.
	 */
	writtenBodies: Set<string>;
	/**
	 * What the run's auto-save wrote and its boundary has not announced (design Decision 16). A run that
	 * ends again before the announcement appends its own write rather than being dropped: the retry case
	 * leaves a partial version first and the finished one after (design Decision 17).
	 */
	pending: PendingAutoSave[];
	/**
	 * Whether a run that did not finish left this window owing a report, so the next run that ends here is
	 * filed as the next number (design Decisions 16 and 17). Raised by every deep run that ended stopped or
	 * errored, answered by the next run's write, and left standing when that run is unfinished too.
	 *
	 * It is also written to the session ({@link VERIFY_CONTINUATION_ENTRY_TYPE}) so a runtime that comes back
	 * into the same conversation takes it back: `/reload` replaces this memory while the conversation stays,
	 * and a mark lost there made its continuation neither saved nor announced (d-verify3 W-1).
	 */
	awaitingContinuation: boolean;
	/**
	 * True when this runtime took a waiting mark back from the session and the announcement still has to
	 * reach the user. The TUI rebuilds its chat while a session starts, so a notify spoken at that moment is
	 * never drawn (`evidence/tmux/ctrlc3.json` s2: the mark came back and its continuation was filed, but no
	 * line was visible). An interactive announcement therefore waits for the next input.
	 */
	restoredNotice: boolean;
	/**
	 * Bodies whose save failed in this verification. Spending the obligation stops the product's nudge
	 * but not the model's next call, so the failed bodies themselves are what the verification refuses
	 * (design Decision 4, d-verify1 C-3) — for as long as this window lives, its step's end included.
	 */
	failedBodies: Set<string>;
	/**
	 * The bodies saved during the run still going, awaiting that run's verdict (design Decision 4 of
	 * `add-failure-patterns`). Both save routes append here: the save tool's own success and the
	 * auto-save's write, the fallback's included. `agent_end` files them under its verdict.
	 */
	pendingRecords: string[];
	/**
	 * The saved bodies of the runs that ended since the last boundary, each filed by `agent_end` under
	 * its own run's verdict. The boundary that ends a finished run reflects only these into the
	 * failure-pattern store; an unfinished boundary drops them (spec 終わらなかった run と store 指定では記録しない).
	 */
	recordedRuns: SavedReportRun[];
	/**
	 * The verdict `agent_before_settle` held for the record, which does not write there.
	 *
	 * The host takes an interruption while that handler is awaited and fires `agent_settled(aborted)` after
	 * it, and a settled boundary can even continue the run — the nudge does exactly that. A store written
	 * from inside `agent_before_settle` would therefore keep a row of a run the user stopped, with nothing
	 * to take it back, so the boundary only states its verdict here and `agent_settled` spends the batch.
	 */
	pendingRecordKind: RunReportKind | undefined;
}

export interface VerifyReportDeps {
	/** The routing phase, read-only: which step runs, and whether the input just opened it. */
	phase: Pick<RoutingPhase, "step" | "stepStartedByInput">;
	/**
	 * Exact change names, for pinning, read through the store the verification carries. Defaults to
	 * `openspec list --json` (d-verify3 C-1: the same store as the save's resolution).
	 */
	listChangeNames?: ChangeNameLister;
	/** Change name → directory. Defaults to `openspec status --change <name> --json`. */
	resolveChangeRoot?: ReturnType<typeof createOpenspecChangeRootResolver>;
	/**
	 * Where a deep verification's report goes when the change directory refused it. Defaults to
	 * `<agent dir>/verify-reports`, a directory outside every change that holds nothing a change reads
	 * (design Decision 15). Each change gets a directory of its own **under** this root, so a change's
	 * fallback reports number from 1 and their path says whose they are (d-verify2 W-2, design Decision 16).
	 * A function because the agent directory is the host's answer at the moment of the write, not at
	 * registration.
	 */
	reportFallbackRoot?: () => string;
	/** Where the non-interactive notices go. Defaults to stderr; stdout keeps its shape. */
	writeStderr?: (line: string) => void;
	/**
	 * Where this session's OpenSpec project is: the failure-pattern store sits under it, and saving a
	 * re-verification report may record into that file (spec `failure-patterns` /
	 * 再検証レポートの保存が保管を更新する, design Decision 4 of `add-failure-patterns`). None means the record
	 * never runs — the store's location has exactly this one source, never a walk-up. A session records at
	 * the real calendar day of its save, like every other write in this layer.
	 */
	projectRoot?: ProjectRootReader;
}

/** The `--store <id>` / `--store=<id>` option in a command's argument text, if the line named one. */
function storeFlagFromArguments(argsText: string): string | undefined {
	return /(?:^|\s)--store(?:=|\s+)(\S+)/.exec(argsText)?.[1];
}

/** The flag prefix openspec options carry; file-local, read only where the opening line is cut. */
const OPTION_FLAG_PREFIX = "--";

/** What may not stand in a fallback directory name: a separator, or a run of dots for a parent. */
const FALLBACK_DIR_UNSAFE = /[^A-Za-z0-9._-]/g;
const FALLBACK_DIR_ALL_DOTS = /^\.+$/;

/**
 * The fallback directory's segment for one change: a name that cannot walk out of the fallback root.
 *
 * The change names that reach here come from `openspec list` and are kebab-case, so the substitution is
 * insurance against a resolver that answered something else, not a path parser.
 *
 * A name that sanitises to nothing (an empty name, or one made only of unsafe characters) takes
 * {@link VERIFY_REPORT_FALLBACK_UNNAMED}: an empty segment would drop the report into the fallback root
 * itself, where it stops being one change's report (d-verify3 W-3). The length cap is the file system's,
 * which fails a segment near 255 bytes before the write can start.
 */
function fallbackDirName(changeName: string): string {
	const named = changeName.replace(FALLBACK_DIR_UNSAFE, "_");
	const safe = FALLBACK_DIR_ALL_DOTS.test(named) ? named.replace(/\./g, "_") : named;
	const shorted = safe.slice(0, VERIFY_REPORT_FALLBACK_NAME_MAX);
	return shorted === "" ? VERIFY_REPORT_FALLBACK_UNNAMED : shorted;
}

/**
 * What the session records about a deep verification whose run ended without finishing (design
 * Decision 17). The newest record of {@link VERIFY_CONTINUATION_ENTRY_TYPE} answers, the way routing's
 * `spirits_step` record does: an answered mark appends `awaitingContinuation: false` so it stays answered.
 */
interface ContinuationRecord {
	awaitingContinuation: boolean;
	changeName: string;
	series: string;
	storeId: string | undefined;
}

/**
 * The newest continuation record on a session branch, or undefined when the branch records none.
 *
 * Unreadable data is no record rather than a guess: the caller tells a mark it cannot use (design
 * Decision 17), and a half-read change name would point a later report at the wrong change.
 */
function continuationRecordOf(branch: readonly SessionEntry[]): ContinuationRecord | undefined {
	for (let index = branch.length - 1; index >= 0; index -= 1) {
		const entry = branch[index];
		if (entry?.type !== "custom" || entry.customType !== VERIFY_CONTINUATION_ENTRY_TYPE) continue;
		const data = entry.data;
		if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
		const record = data as Partial<ContinuationRecord>;
		return {
			awaitingContinuation: record.awaitingContinuation === true,
			changeName: typeof record.changeName === "string" ? record.changeName : "",
			series: typeof record.series === "string" ? record.series : "",
			storeId: typeof record.storeId === "string" ? record.storeId : undefined,
		};
	}
	return undefined;
}

/**
 * Whether the opening line's first argument is no change name: absent, or a flag such as `--store`.
 *
 * pi's own split reads `--store` as the first argument of `/opsx-verify --store s1`, but a flag is
 * no name: a store-only line is a name omission, and the target is then chosen inside the store's
 * change set (design Decision 1 of the auto-select change). A change name never starts with the
 * flag prefix.
 */
function isOmittedName(firstArgument: string): boolean {
	return firstArgument === "" || firstArgument.startsWith(OPTION_FLAG_PREFIX);
}

/** Register the save tool and the verification context around it. */
export function registerVerifyReportSaving(pi: ExtensionAPI, deps: VerifyReportDeps): void {
	// One pin, one saver, and one store between them: the pin hands the store it holds to both the
	// name list and the save, so pinning and saving read the same change set (d-verify3 C-1).
	const pin = createVerifyPin({
		listChangeNames: deps.listChangeNames ?? createOpenspecChangeNameLister(),
	});
	const save = createReportSaver({
		resolveChangeRoot: deps.resolveChangeRoot ?? createOpenspecChangeRootResolver(),
	});
	// The report's second destination, asked for only when the change refused the first. It is a function
	// because the agent directory is the host's answer at the moment of the write, not at registration.
	const reportFallbackRoot =
		deps.reportFallbackRoot ??
		((): string => {
			return join(getAgentDir(), VERIFY_REPORT_FALLBACK_DIR_NAME);
		});
	const writeStderr =
		deps.writeStderr ??
		((line: string): void => {
			process.stderr.write(`${line}\n`);
		});
	// The failure-pattern store's location and its save-day clock (design Decision 4 of
	// `add-failure-patterns`). A session wired without the reader records nothing, which is what keeps a
	// layer registered without it — every earlier wiring — exactly the save layer it was.
	const projectRoot = deps.projectRoot;

	/** One line, mode-split: the TUI hears a notice, a scripted session reads the same fact on stderr. */
	const tell = (
		ctx: ExtensionContext,
		stderrText: string,
		noticeText: string,
		level: "info" | "warning",
	): void => {
		if (isInteractive(ctx)) ctx.ui.notify(noticeText, level);
		else writeStderr(stderrText);
	};

	/** The open verification context, or undefined while the session is verifying nothing. */
	let saveWindow: SaveWindow | undefined;
	let obligation: SaveObligation | undefined;
	/**
	 * What the opening line's auto-select answered when it did not pin: the candidates to ask about,
	 * or the reason nothing could be chosen. Carried for the prompt section (design Decision 6) and
	 * dropped with the rest of the verification's state.
	 */
	let unchosen: Extract<AutoSelectOutcome, { kind: "candidates" | "unresolved" }> | undefined;
	// Set on the last line of this function. A host that refuses one of the subscriptions below
	// leaves the earlier handlers registered (only a throwing factory extension discards them), and
	// a half-wired layer must not touch the active set, the CLI, or the pin from those handlers.
	let wired = false;

	/**
	 * The series the **running step** maps to; undefined when no verifying step is open.
	 *
	 * This is the boundary for everything that may only happen *during* a verification step: pinning
	 * an answer, and the run's prompt section (design Decision 9). It is also how `agent_end` knows
	 * which step its run belonged to (design Decision 13).
	 */
	const stepSeries = (): string | undefined => {
		const step = deps.phase.step();
		return step === undefined ? undefined : VERIFY_REPORT_PREFIXES[step.name];
	};

	/**
	 * The series the **open verification context** maps to; undefined when none is open.
	 *
	 * This is the boundary for the save tool's visibility and for its `execute` guard, so a settle,
	 * an abort, or the step's end leaves the tool callable (design Decision 1).
	 */
	const windowSeries = (): string | undefined => saveWindow?.series;

	/**
	 * Record that the deep verification is, or is no longer, waiting for the run that finishes it (design
	 * Decision 17).
	 *
	 * Only the deep verification carries a mark: the default verification is nudged instead, and a mark for it
	 * would file reports the spec keeps out of that mode. `keepsRecord` is false where the record would land
	 * on the wrong side of a session boundary.
	 */
	const setMark = (window: SaveWindow, awaiting: boolean, keepsRecord = true): void => {
		if (window.series !== VERIFY_REPORT_AUTO_SAVE_PREFIX) return;
		if (window.awaitingContinuation === awaiting) return;
		window.awaitingContinuation = awaiting;
		if (!wired || !keepsRecord) return;
		const store = pin.storeId();
		pi.appendEntry(VERIFY_CONTINUATION_ENTRY_TYPE, {
			awaitingContinuation: awaiting,
			changeName: pin.pinned() ?? "",
			series: window.series,
			...(store === undefined ? {} : { storeId: store }),
		});
	};

	/**
	 * Drop everything the verification owned: its window, its target, its failed bodies.
	 *
	 * A window the user moved out of ends its waiting mark too, recorded so no later runtime takes it back;
	 * a close at a session boundary records nothing (design Decision 17).
	 */
	const closeWindow = (keepsRecord = true): void => {
		if (saveWindow !== undefined) setMark(saveWindow, false, keepsRecord);
		saveWindow = undefined;
		obligation = undefined;
		unchosen = undefined;
		pin.clear();
	};

	/**
	 * Whether this input leaves the listed workflow: a command line pi really expands that opens no
	 * step of its own (routing ends the running step on exactly this rule).
	 *
	 * The verify layer reads the same one split of the line it reads for the pin's first argument, so
	 * "this input left the workflow" cannot disagree with what routing did with it (d-verify1 W-5).
	 * A host that reports no commands expands nothing, so no input closes the window this way.
	 */
	const leavesTheWorkflow = (event: InputEvent): boolean => {
		const command = parseCommandInput(event.text);
		if (command === undefined) return false;
		return pi.getCommands().some((info) => info.name === command.commandName && info.source !== COMMAND_SOURCE_EXTENSION);
	};

	/**
	 * Reopen the context for a verifying step this runtime did not open: the command surface restored
	 * it from the session record, or the branch a tree move landed on runs it. The step's series and
	 * target decide where a save goes. A restored session was never asked to save anything, so it comes
	 * with no obligation and is never nudged (design Decision 13); its own runs are still saved by the
	 * auto-save, whose gate reads the window and the run rather than the obligation.
	 */
	const adoptRestoredStep = (): void => {
		const step = deps.phase.step();
		if (step === undefined || saveWindow !== undefined) return;
		const series = VERIFY_REPORT_PREFIXES[step.name];
		if (series === undefined) return;
		openWindow(series);
	};

	/** Open the window for a verifying step and take the save obligation out of the previous one. */
	const openWindow = (series: string): SaveWindow => {
		closeWindow();
		saveWindow = {
			series,
			autoSaved: false,
			pendingDisplay: undefined,
			modelSavedThisRun: false,
			completedReportWritten: false,
			failedBody: undefined,
			answer: undefined,
			pending: [],
			writtenBodies: new Set<string>(),
			awaitingContinuation: false,
			restoredNotice: false,
			failedBodies: new Set<string>(),
			pendingRecords: [],
			recordedRuns: [],
			pendingRecordKind: undefined,
		};
		return saveWindow;
	};

	/**
	 * Take back a waiting mark the current branch recorded, whatever started this runtime.
	 *
	 * The branch's own record is what says "this is the conversation that was verifying". The start reason
	 * splits the ways of coming back (`/reload`, a `--continue`/`--session` startup, `/resume`, `/fork`)
	 * without separating the conversations that continue from the ones that do not, so it does not gate
	 * the takeover; a fresh file (`new`) simply carries no record. The record carries the target because
	 * the continuation is a plain input with no change name on it and no open step left to pin from.
	 *
	 * A mark this runtime cannot act on is told, never swallowed: the alternative is the silent ending the
	 * record exists to close (design Decision 17, d-verify3 W-1).
	 */
	const adoptContinuationRecord = (ctx: ExtensionContext): void => {
		const record = continuationRecordOf(ctx.sessionManager.getBranch());
		if (record === undefined || !record.awaitingContinuation) return;
		const tell = (notice: string, stderrNotice: string): void => {
			if (isInteractive(ctx)) ctx.ui.notify(notice, "warning");
			else writeStderr(stderrNotice);
		};
		if (record.series !== VERIFY_REPORT_AUTO_SAVE_PREFIX) {
			tell(
				verifyReportContinuationLostNotice(VERIFY_CONTINUATION_LOST_NO_SERIES),
				verifyReportContinuationLostStderrNotice(VERIFY_CONTINUATION_LOST_NO_SERIES),
			);
			return;
		}
		if (record.changeName === "") {
			tell(
				verifyReportContinuationLostNotice(VERIFY_CONTINUATION_LOST_NO_TARGET),
				verifyReportContinuationLostStderrNotice(VERIFY_CONTINUATION_LOST_NO_TARGET),
			);
			return;
		}
		const window = saveWindow ?? openWindow(VERIFY_REPORT_AUTO_SAVE_PREFIX);
		// The record already says "waiting", so the mark is taken as it stands instead of recorded again.
		window.awaitingContinuation = true;
		if (pin.pinned() === undefined) pin.restore(record.changeName, record.storeId);
		// A notify spoken while a session starts never reaches the screen, so an interactive session waits for
		// the input that continues; a scripted session reads stderr and hears it now.
		if (isInteractive(ctx)) window.restoredNotice = true;
		else writeStderr(verifyReportContinuationRestoredStderrNotice(record.changeName));
	};

	/**
	 * Tell the user that a verification whose target was never pinned ended without a report.
	 *
	 * The close consumes the obligation **before** deciding whether to speak (d-verify3 C-1): an
	 * obligation that outlived its window made the next unrelated input report an un-pinned close for
	 * a verification that did have a target, which is the opposite of what its notice says. So every
	 * close drops it, and only a verification that was un-pinned, unsaved, and not aborted is heard
	 * from. The window itself is not touched: an un-pinned close ends the *step*, and the save tool
	 * stays callable for as long as the verification context lives.
	 *
	 * One notice per verification follows from the same consumption: the other route that notices the
	 * same close finds nothing left. A verification that saved, or that has a pinned target and
	 * therefore owns the continuation and its own unsaved notice, hears nothing here. An aborted run
	 * stays silent, matching the rule the continuation already follows: the user stopped that run
	 * themselves.
	 */
	const announceUnpinnedClose = (ctx: ExtensionContext, aborted: boolean): void => {
		const closing = obligation;
		const pinnedAtClose = pin.pinned() !== undefined;
		obligation = undefined;
		if (closing === undefined || closing.saved || pinnedAtClose || aborted) return;
		if (isInteractive(ctx)) ctx.ui.notify(VERIFY_REPORT_UNPINNED_NOTICE, "warning");
		else writeStderr(VERIFY_REPORT_UNPINNED_STDERR_NOTICE);
	};

	/**
	 * Write one deep verification report where it will land: the change directory first, and the fallback
	 * directory outside the changes when the change refuses it (design Decision 15).
	 *
	 * `written` names the file, carrying why the change refused it when the fallback had to take the
	 * report. `refused` names both destinations' reasons. Both writes number in their own directory and
	 * never overwrite (design Decision 12), and the fallback directory belongs to one change alone, so a
	 * report of another change never takes its number (d-verify2 W-2, design Decision 16).
	 */
	const writeDeepReport = async (window: SaveWindow, body: string, changeName: string): Promise<DeepReportWrite> => {
		const primary = await save(body, changeName, window.series, pin.storeId());
		if (primary.kind === "ok") return { kind: "written", path: primary.path };
		const changeRefused = primary.kind === "error" ? primary.reason : VERIFY_REPORT_EMPTY_BODY_REASON;
		const fallback = await (async () => {
			const dir = join(reportFallbackRoot(), fallbackDirName(changeName));
			await mkdir(dir, { recursive: true });
			return await createReportFile(dir, window.series, body);
		})().catch((error: unknown) => ({
			kind: "error" as const,
			reason: error instanceof Error ? error.message : String(error),
		}));
		if (fallback.kind === "ok") return { kind: "written", path: fallback.path, changeRefused };
		// Both reasons are worth saying: the change's is usually a read-only tree or a disk that is full,
		// the fallback's is a state directory this process cannot write.
		return {
			kind: "refused",
			reasons: [changeRefused, fallback.kind === "error" ? fallback.reason : VERIFY_REPORT_EMPTY_BODY_REASON],
		};
	};

	/**
	 * The auto-save's write for the run that just ended (design Decisions 3, 4, 6, 13, 15, 16).
	 *
	 * Files the body the model's failed save refused, when there is one, and otherwise the run's answer.
	 * Writes nothing when the run is not the auto-save's — another series, already filed, saved by the
	 * model's own tool in that run, no target, no body — and holds what it did write for the boundary to
	 * announce, which is what
	 * lets the write happen at `agent_end` while the words stay at the boundary (design Decision 16).
	 *
	 * Two ways in for a body: the deep verification's step was open for this run, or a run that did not
	 * finish left this window owing the report the next one finishes. The second is what carries a report
	 * across a stop or an exhausted retry that left only a partial version, and it is why an unfinished run's
	 * write does not spend the auto-save (design Decisions 16 and 17).
	 *
	 * A body reaching the second way in is filed only when it is a finished report: an unrelated answer must
	 * not take a number, and the mark keeps waiting for the run that finishes the job
	 * (fix-deep-verify-report-window, design Decision 2). The step-open route and a body the model's save
	 * refused stay unconditioned.
	 *
	 * A body already filed by this window is never filed again, which is what keeps a run that ends five
	 * times during pi's automatic retries to one file (measured: `evidence/tmux/ctrlc2.json` s1) while a run
	 * that ends again with the **finished** version gets its own number.
	 */
	const writeRunReport = async (): Promise<void> => {
		const window = saveWindow;
		if (window === undefined) return;
		const candidate = window.answer;
		window.answer = undefined;
		// A body the model's save refused is filed whatever its shape: the verification is owed that report,
		// and the completion condition below gates the run's own answer only (design Decision 2).
		const failedBody = window.failedBody;
		const body = failedBody ?? candidate?.text;
		window.failedBody = undefined;
		// A run that did not finish owes its finished version to the next run in this window, whether or not
		// this one left a body to file and whether or not an earlier save landed: the debt follows the run's
		// own verdict alone, so the first draft's save never stops the waiting from starting (design
		// Decision 17, fix-deep-verify-report-window C-1). The debt is raised before the gate so a stopped
		// run that wrote nothing still leaves the window waiting.
		if (candidate !== undefined && candidate.kind !== "settled") setMark(window, true);
		const target = pin.pinned();
		// A finished body is what answers a waiting mark and what a completed run closes on. The test runs
		// on a body that may be absent, so it stays undefined-safe here and the gate below reads it as a fact.
		const finished = body !== undefined && completedReport(body);
		if (
			window.series !== VERIFY_REPORT_AUTO_SAVE_PREFIX ||
			candidate === undefined ||
			body === undefined ||
			body.trim() === "" ||
			// A report the model saved through the tool in this run is not filed again from this run's answer,
			// and the suppression ends with the run: it rode in on the candidate, so the finished report a
			// waiting mark is owed still reaches the next number after an earlier run's save — even after the
			// same text's (fix-deep-verify-report-window C-2).
			candidate.modelSaved ||
			target === undefined ||
			window.writtenBodies.has(body) ||
			(!window.awaitingContinuation && (window.autoSaved || !candidate.deep)) ||
			// The continuation route demands a finished report; the step-open route and a refused body do not.
			(!candidate.deep && failedBody === undefined && !completedReport(body))
		) {
			return;
		}
		window.writtenBodies.add(body);
		// A run that finished leaves the verification's report, and the once-per-verification limit is spent.
		// A run that did not leaves a version, so the limit stays unspent and the mark keeps waiting for the
		// run that finishes the job (design Decision 17).
		if (candidate.kind === "settled") window.autoSaved = true;
		const wrote = await writeDeepReport(window, body, target);
		window.pending.push({ wrote, body, kind: candidate.kind });
		// A report that reached a file is a failure-pattern record candidate under this run's own
		// verdict, whether the change took it or the fallback did (design Decision 4).
		if (wrote.kind === "written") window.pendingRecords.push(body);
		// The finished report answers the mark; a version keeps it standing, and so does a version the
		// destinations refused to take — the next run still owes the verification its report.
		// The finished report answers the mark; an unfinished body — the one the model's save refused, above
		// all — keeps it standing, and so does a version the destinations refused to take. The next run still
		// owes the verification its report (fix-deep-verify-report-window C-2).
		if (wrote.kind === "written" && candidate.kind === "settled" && finished) setMark(window, false);
		// Both routes raise the finished-report fact whatever the run's own verdict looked like at this
		// moment: the settle that ends the run is what decides whether it closes the verification or leaves
		// the mark standing (fix-deep-verify-report-window task 2.1, C-1).
		if (wrote.kind === "written" && finished) window.completedReportWritten = true;
	};

	/**
	 * Relabel the write this run left unannounced as one the user stopped (design Decision 17).
	 *
	 * The host's abort fact arrives after the write, and it is the stronger one: a run the user stopped did
	 * not finish, whatever its final message's `stopReason` said, so the file it left is a version. Taking
	 * back the finished-report credit is what lets the mark go up and the continuation be filed after it.
	 */
	const treatRunAsStopped = (window: SaveWindow): void => {
		const last = window.pending.at(-1);
		if (last === undefined || last.kind === "aborted") return;
		if (last.kind === "settled") window.autoSaved = false;
		last.kind = "aborted";
	};

	/** Leave nothing for the failure-pattern record: an unfinished run's saves never reach the store. */
	const dropSavedReportRecords = (window: SaveWindow): void => {
		window.pendingRecords = [];
		window.recordedRuns = [];
		window.pendingRecordKind = undefined;
	};

	/**
	 * Reflect one finished run's saved reports into the project's failure-pattern store (spec
	 * `failure-patterns` / 再検証レポートの保存が保管を更新する, design Decision 4).
	 *
	 * Nothing is ever written at the save: each body was filed under its own run's verdict by `agent_end`,
	 * an unfinished boundary drops what the window holds, and only a finished run's bodies are read for
	 * pattern lines — a body whose section is absent, 「なし」-only, or written by a normal-mode report
	 * carries nothing, and the store is not even opened for it (spec 節が無い・「なし」では変わらない). The
	 * verification's own gates come next: the deep series (the default verification never records), a
	 * pinned target, and no store — `--store` を実際に指定した run はどの経路でも呼ばない.
	 *
	 * The merge then runs once per body over the text the last merge produced, so an already-recorded name
	 * moves at most its date, and only the whole result is written back when some row moved — “更新する行以外は変えない”, on disk too.
	 *
 * The store is only opened where it is the project's own: {@link failurePatternStoreLocation} refuses an
	 * `openspec` that resolves outside the resolved root, so a linked directory is never read for supply and
	 * never written into (spec プロジェクトルート外へ出る経路は無い). And {@link readRegularTextFileForUpdate}
	 * tells an absent store from one that exists but cannot be read: creating is allowed only for the absent
	 * one, because `O_WRONLY | O_CREAT | O_TRUNC` over a file whose rows were never read would delete them
	 * (design Decision 6, spec 既在で読めない保管では元の内容とレポートが残る). And even that creation is
	 * exclusive (`O_EXCL`): a file that landed at the path after the absent read is another never-read
	 * original, so the write is refused and costs the same one notice line.
	 *
	 * Every failure — a project root this session cannot resolve, a location that leaves the root, an
	 * original that cannot be read, a refused write — costs one mode-split notice line and nothing else. A
	 * layer wired without any reader says nothing: it never had a store to reach. The record decides nothing
	 * the save did not already decide, and it never fails a run.
	 */
	const recordSavedFailurePatterns = async (window: SaveWindow, ctx: ExtensionContext): Promise<void> => {
		const runs = window.recordedRuns;
		const held = window.pendingRecords;
		// A body `agent_end` never filed under its own verdict counts only under a boundary that finished the
		// run. The batch is dropped either way, so a boundary that comes again in the same window records it once.
		const unfinishedBoundary = window.pendingRecordKind !== undefined && window.pendingRecordKind !== "settled";
		dropSavedReportRecords(window);
		if (unfinishedBoundary) return;
		const bodies: string[] = [];
		for (const saved of runs) if (saved.settled) bodies.push(...saved.bodies);
		bodies.push(...held);
		if (bodies.length === 0) return;
		if (window.series !== VERIFY_REPORT_AUTO_SAVE_PREFIX) return;
		const changeName = pin.pinned();
		if (changeName === undefined || pin.storeId() !== undefined) return;
		try {
			const reports: ReportedFailurePattern[][] = [];
			for (const body of bodies) {
				const found = readReportedFailurePatterns(body);
				if (found.length > 0) reports.push(found);
			}
			if (reports.length === 0) return;
			// A reader that cannot answer at this boundary is a record that did not happen, and it is told: the
			// listing is not pinned as failed, so the next finished run asks again (`add-failure-patterns` C-6).
			if (projectRoot === undefined) return;
			const root = await projectRoot();
			if (root === undefined) {
				tell(ctx, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE, "warning");
				return;
			}
			const store = await failurePatternStoreLocation(root);
			if (store === undefined) {
				tell(ctx, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE, "warning");
				return;
			}
			const reading = await readRegularTextFileForUpdate(store);
			if (reading.kind === "unreadable") {
				// Something stands here that is not a readable regular file: nothing is created and nothing of it
				// is replaced, and the record's whole cost is this line.
				tell(ctx, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE, "warning");
				return;
			}
			const original = reading.kind === "absent" ? undefined : reading.text;
			const saveDate = currentFailurePatternSaveDate();
			let text = original;
			for (const found of reports) {
				const merged = mergeFailurePatterns(text, found, changeName, saveDate);
				if (merged !== undefined) text = merged;
			}
			if (text === undefined || text === original) return;
			// The absent branch creates exclusively: the store may have appeared since {@link
			// readRegularTextFileForUpdate} said `absent`, and its unknown bytes outrank this record — a collision
			// writes nothing and costs the one notice line. A read original updates as before.
			const wrote = original === undefined ? await createRegularFileExclusive(store, text) : await writeRegularFile(store, text);
			if (!wrote) {
				tell(ctx, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE, "warning");
			}
		} catch {
			tell(ctx, FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE, "warning");
		}
	};

	/**
	 * Say where the run's reports went, at the boundary that ends the run (design Decisions 16 and 17).
	 *
	 * Returns whether anything was outstanding. Then the run ended inside the auto-save: it either names a
	 * file or says the report is missing, and the caller must not also nudge. No path through the auto-save
	 * ends with nothing saved and nothing said.
	 *
	 * Each write speaks with the notice its own run earned, and a boundary that reports a stop raises a write
	 * it can only describe as "did not complete" to the stronger word. The word belongs to the notice alone;
	 * the file holds the answer exactly as the run left it.
	 */
	const announceRunReport = (ctx: ExtensionContext, stoppedRun = false): boolean => {
		const window = saveWindow;
		if (window === undefined || window.pending.length === 0) return false;
		const announced = window.pending;
		window.pending = [];
		// One line per fact, mode-split, and never two lines for the same fact: a report that landed in the
		// change names its destination, or how far the run that produced it came (spec 自動保存は保存先を 1 回伝える,
		// 中断した run のレポートも残す). A report the change refused names where it went and why.
		const announce = (stderrText: string, noticeText: string, level: "info" | "warning"): void => {
			if (isInteractive(ctx)) ctx.ui.notify(noticeText, level);
			else writeStderr(stderrText);
		};
		for (const item of announced) {
			if (item.wrote.kind === "refused") {
				// Nowhere took the report. The user hears why, then that the verification is incomplete, and no
				// nudge follows: it would ask for a save that has just been attempted and lost twice.
				const reason = item.wrote.reasons.join("; ");
				announce(verifyReportAutoSaveFailedStderrNotice(reason), verifyReportAutoSaveFailedNotice(reason), "warning");
				announce(VERIFY_REPORT_UNSAVED_STDERR_NOTICE, VERIFY_REPORT_UNSAVED_NOTICE, "warning");
				continue;
			}
			const wrote = item.wrote;
			if (wrote.changeRefused !== undefined) {
				announce(
					verifyReportAutoSaveFallbackStderrNotice(wrote.path, wrote.changeRefused),
					verifyReportAutoSaveFallbackNotice(wrote.path, wrote.changeRefused),
					"warning",
				);
			}
			const kind = stoppedRun && item.kind === "incomplete" ? "aborted" : item.kind;
			if (kind === "aborted") {
				announce(
					verifyReportAutoSaveInterruptedStderrNotice(wrote.path),
					verifyReportAutoSaveInterruptedNotice(wrote.path),
					"info",
				);
			} else if (kind === "incomplete") {
				announce(
					verifyReportAutoSaveIncompleteStderrNotice(wrote.path),
					verifyReportAutoSaveIncompleteNotice(wrote.path),
					"info",
				);
			} else if (wrote.changeRefused === undefined) {
				announce(verifyReportAutoSavedStderrNotice(wrote.path), verifyReportAutoSavedNotice(wrote.path), "info");
			}
		}
		return true;
	};

	// Activation is the verification's, never the save's: a successful save does not take the tool
	// out, so a continuing step can re-verify and save the next number (design Decision 6).
	const syncActive = (): void => {
		const active = pi.getActiveTools();
		const ours = active.includes(TOOL_NAME_VERIFY_REPORT_SAVE);
		if (windowSeries() !== undefined) {
			if (!ours) pi.setActiveTools([...active, TOOL_NAME_VERIFY_REPORT_SAVE]);
		} else if (ours) {
			// Only this tool is ever removed; another extension's selection is left alone.
			pi.setActiveTools(active.filter((name) => name !== TOOL_NAME_VERIFY_REPORT_SAVE));
		}
	};

	pi.on("input", async (event: InputEvent, ctx: ExtensionContext) => {
		if (!wired) return undefined;
		// A steer or follow-up joins a run in progress; the step is already whatever it is, and the
		// line is nobody's answer to a clarification.
		if (event.streamingBehavior !== undefined) return undefined;
		if (saveWindow?.restoredNotice === true) {
			// The first input after a reload is the continuation, so this is where the restored mark is named.
			saveWindow.restoredNotice = false;
			const name = pin.pinned() ?? "";
			tell(ctx, verifyReportContinuationRestoredStderrNotice(name), verifyReportContinuationRestoredNotice(name), "info");
		}

		const started = deps.phase.stepStartedByInput();
		const opening = started ? stepSeries() : undefined;
		if (opening !== undefined) {
			// A verification opened. Its starter also closes any previous verification: check that
			// one's pin before clearing it, then take the new series as the window's own.
			announceUnpinnedClose(ctx, false);
			openWindow(opening);
			obligation = { saved: false, nudged: false };
		} else if (started || leavesTheWorkflow(event)) {
			// Another workflow started — its step opened, or a command pi expands closed the running
			// one without opening a step of its own. This is the one input that closes the verification
			// context, so the tool goes back out here and nowhere else (spec
			// 検証のコンテキストのあいだ保存手段を有効にする, シナリオ「別のワークフローを開始すると外れる」).
			announceUnpinnedClose(ctx, false);
			closeWindow();
			syncActive();
			return undefined;
		} else if (stepSeries() === undefined) {
			// A plain input with no verifying step running: the verification's step ended — its run
			// settled (the deep verification does not continue), it was aborted, or the run never
			// resolved and this answer is what ended it. The step's end is told once, and the context
			// stays open: the tool remains visible and callable, the frozen target still decides where
			// a save goes, and an answer cannot pin anything now the step is closed (spec
			// 検証対象は入力から固定し, design Decisions 1 and 2).
			announceUnpinnedClose(ctx, false);
			syncActive();
			return undefined;
		}
		// Otherwise: a plain input while a verifying step is open — the answer to its clarification,
		// which may pin. Nothing opens or closes, so the obligation and the window stay as they are.
		syncActive();
		// Pin candidates are user lines only — another extension's input has no person choosing a
		// change. A candidate with whitespace can never equal a listed name, so it is skipped
		// without consulting the CLI at all.
		if (event.source === INPUT_SOURCE_EXTENSION) return undefined;
		// One split of the line, the routing's: pi expands commands its own way, and the pin must
		// read the first argument exactly where pi cuts it (d-verify1 W-5).
		const line = started ? parseCommandInput(event.text) : undefined;
		if (line !== undefined) {
			// The store is held whether or not this line also names the change: `/opsx-verify --store
			// s1` clarifies, and only the answer names the change — the opening line's store must
			// survive to that resolution (design Decision 3, d-verify2 C-1).
			pin.rememberStore(storeFlagFromArguments(line.rest));
		}
		// The opening line may omit the change name — or lead with a flag, which is no name either.
		// The target is then chosen inside the change set: one active change pins itself and is
		// displayed once, several leave the choice to the answer, and a failed read stops without
		// substituting a candidate (design Decision 1 of the auto-select change). The conversation
		// is never consulted; the display names the choice instead of asking for it.
		if (line !== undefined && isOmittedName(line.firstArgument)) {
			const outcome = await pin.autoSelect();
			if (outcome.kind === "selected") {
				// The one-time display of the target spirits chose for the user; stdout modes carry
				// it on stderr, where the run's output shape does not change.
				if (isInteractive(ctx)) ctx.ui.notify(verifyReportAutoSelectedNotice(outcome.name), "info");
				else writeStderr(verifyReportAutoSelectedStderrNotice(outcome.name));
				return undefined;
			}
			// Nothing was chosen: the candidates or the reason are shown **before** this run's body
			// starts, and the target stays unpinned so the save refuses until an answer names one
			// (spec 対象が一意に決まらない run では、候補または理由を検証の本体が始まる前に表示し).
			unchosen = outcome;
			if (outcome.kind === "candidates") {
				if (isInteractive(ctx)) ctx.ui.notify(verifyReportCandidatesNotice(outcome.names), "warning");
				else writeStderr(verifyReportCandidatesStderrNotice(outcome.names));
			} else {
				if (isInteractive(ctx)) ctx.ui.notify(verifyReportUnresolvedNotice(outcome.reason), "warning");
				else writeStderr(verifyReportUnresolvedStderrNotice(outcome.reason));
			}
			return undefined;
		}
		const candidate = line !== undefined ? line.firstArgument : event.text.trim();
		if (candidate === "" || /\s/.test(candidate)) return undefined;
		// `offer` is frozen once the target is pinned, so a later line naming another listed change
		// cannot move the save destination (Decision 12 (5), d-verify1 C-1). A store on the pinning
		// line wins; without one, `offer` keeps the store remembered from the opening line.
		const offered = await pin.offer(candidate, line === undefined ? undefined : storeFlagFromArguments(line.rest));
		// d-verify2 C-1: an explicit name that does not resolve is told once, with its reason, on the
		// same notify/stderr branch the omitted name's unresolved outcome uses — and the reason rides
		// the prompt section, so the run starts knowing the target is not fixed. A frozen pin (the
		// target is already chosen) and a skipped line say nothing: neither failed to resolve.
		if (offered.kind === "not-listed" || offered.kind === "error") {
			const reason = offered.kind === "not-listed" ? verifyReportNameNotListedReason(candidate) : offered.reason;
			unchosen = { kind: "unresolved", reason };
			if (isInteractive(ctx)) ctx.ui.notify(verifyReportUnresolvedNotice(reason), "warning");
			else writeStderr(verifyReportUnresolvedStderrNotice(reason));
		}
		return undefined;
	});

	// The run's answer and what the run belonged to, kept for the auto-save that `agent_before_settle`
	// may attempt. Reading `agent_end` is the new seam of this layer (design Decision 11): it is the
	// only place the body of a run that never reached the save tool exists at all. The candidate is
	// **replaced** by every run end and **consumed** by every settle boundary, and it carries the two
	// facts the auto-save gates on in place of the obligation (design Decision 13): the step that was
	// running when the run ended, and whether another run end is still unsettled behind this one. The
	// compat runner measured that an interrupted run reaches `agent_end` and `agent_settled(aborted)` but
	// no `agent_before_settle`, so a held answer would otherwise be a body waiting to be filed by a
	// later, unrelated settle.
	pi.on("agent_end", async (event: AgentEndEvent) => {
		if (!wired || saveWindow === undefined) return;
		const window = saveWindow;
		const kind = runReportKind(event.messages);
		window.answer = {
			text: lastAssistantText(event.messages),
			// Routing closes a step that does not continue in its own `agent_settled`, which runs after
			// this event, so the verification's step is still the running one here — a step a reload
			// handed back included, which is what lets an adopted verification save its own report.
			deep: stepSeries() === VERIFY_REPORT_AUTO_SAVE_PREFIX,
			// The run's own verdict, read off its own final message. A later run's boundary may be the one
			// that speaks, and the version an unfinished run left must not be announced as finished
			// (design Decision 17).
			kind,
			// The run's own save is taken with its answer: the suppression of the answer's auto-save ends
			// where the run does, so an earlier run's save never stops this one's report
			// (fix-deep-verify-report-window C-2). The flag is dropped at the run's settle, not here: an
			// auto-retry's `agent_end` is still this run's answer and must stay suppressed
			// (fix-deep-verify-report-window d-verify3 C-2).
			modelSaved: window.modelSavedThisRun,
		};
		// The report is written here rather than at the settle boundary (design Decision 16). `agent_end`
		// is the last point at which the run's answer exists *and* the process is known to be running: a
		// session killed just after it lost the report and said nothing while only the boundary wrote. The
		// host awaits this handler, and the compat runner's kill probe measures the death landing here.
		await writeRunReport();
		// The failure-pattern record files what this run saved under the verdict its own final message
		// carries; the boundary that ends a finished run is what reflects those holds into the store
		// (design Decision 4 of `add-failure-patterns`). An unfinished run's batch freezes unsettled here,
		// and a stopped run that never reaches a settle boundary is dropped where it is stopped.
		if (window.pendingRecords.length > 0) {
			const bodies = window.pendingRecords;
			window.pendingRecords = [];
			window.recordedRuns.push({ bodies, settled: kind === "settled" });
		}
	});

	pi.on("agent_settled", async (event, ctx) => {
		if (!wired) return;
		// The run's own save suppressed its own answer's auto-save. That suppression belongs to this run
		// only: it is dropped here, after the run's last `agent_end` — an auto-retry ends with its own
		// `agent_end` before this settle — so the next run's answer is not stopped by it
		// (fix-deep-verify-report-window d-verify3 C-2).
		if (saveWindow !== undefined) saveWindow.modelSavedThisRun = false;
		// The run is over. Whatever its boundary did with the save slot — displayed it, was never reached
		// because the user stopped the run, or found nothing to display — it is not the next run's to spend.
		if (saveWindow !== undefined) saveWindow.pendingDisplay = undefined;
		// A run the user stopped never reaches the settle boundary, so this is where its report is announced:
		// a deep verification that got part-way still leaves its report on disk, and the verification stays
		// open so a later run can save the completed report as the next number (spec 中断した run のレポートも
		// 残す, design Decisions 15 and 16). The write normally already happened at `agent_end`; asking again
		// costs nothing there and covers a host that ends a run without that event. The host awaits this
		// handler, so the notice belongs to the run it describes.
		if (event.aborted === true) {
			await writeRunReport();
			// A stop rewrites the run's own verdict. Whatever its final message claimed, the user stopped the
			// run, so what it left is a version and not the finished report: the notice says the stop, the
			// once-per-verification credit is taken back, and the mark goes up (design Decision 17).
			if (saveWindow !== undefined) {
				treatRunAsStopped(saveWindow);
				// A stop is an unfinished end whatever it saved: a save that landed in this run is a version,
				// so the run owes its finished successor, and the finished-report flag never closes a stopped
				// run's verification (fix-deep-verify-report-window C-1). It is dropped here because it
				// describes this run only.
				saveWindow.completedReportWritten = false;
				// A stopped run leaves nothing for the failure-pattern record, frozen or not: its saves are
				// dropped here whether or not it ever reached a settle boundary (design Decision 4).
				dropSavedReportRecords(saveWindow);
			}
			announceRunReport(ctx, true);
			// A stopped run always raises the waiting mark — whether or not it left an answer and whether or
			// not its own save landed: its report is owed by the next run that ends in this window, and only
			// a verification that already closed has no window left to mark (design Decision 16,
			// fix-deep-verify-report-window C-1).
			if (saveWindow !== undefined) setMark(saveWindow, true);
		} else if (saveWindow !== undefined) {
			const closing = saveWindow;
			// The run is over and the host did not say it was stopped: this is where the failure-pattern record
			// writes, once for what the run saved (design Decision 4 of `add-failure-patterns`). A stop above
			// dropped the window's holds, an error verdict filed by `agent_end` brings no body, and a body no
			// `agent_end` filed stays out unless this window's own boundary settled it.
			// The boundary's verdict, read before the record drops it: a run whose provider retries were
			// exhausted did not finish either, so like a stop it does not end the verification — its finished
			// save leaves the mark waiting instead (fix-deep-verify-report-window C-1).
			const unfinishedRun = closing.pendingRecordKind === "incomplete";
			await recordSavedFailurePatterns(closing, ctx);
			// A finished report reached the disk in this run and the host called the run completed: the run-end
			// display, the destination notices, and the failure-pattern record are done, so the verification
			// closes — the same close an input that starts another workflow performs, which takes the save
			// tool back out below and records the mark down (spec シナリオ「完成したレポートが保存されると閉じる」).
			if (closing.completedReportWritten && !unfinishedRun) closeWindow();
			// The flag spoke for this run only; the next run's settle weighs its own writes. `closeWindow`
			// already dropped the window when it closed, so the write-back needs the captured window.
			closing.completedReportWritten = false;
		}
		// The routing's handler for the same event ran first, so a step that does not continue is
		// already closed — the abort path included. The step's end ends the *step*: an un-pinned close
		// is told once, and the obligation is consumed. The verification context is not closed here,
		// so the save tool stays visible and callable, the frozen target still decides the
		// destination, and the failed bodies are still refused (spec 検証のコンテキストのあいだ).
		if (saveWindow !== undefined && stepSeries() === undefined) announceUnpinnedClose(ctx, event.aborted === true);
		syncActive();
	});

	pi.on("session_start", (_event, ctx) => {
		if (!wired) return;
		// The obligation and the pin are this runtime's facts about a run it watched. A reload keeps the
		// step (the command surface restores it on this same event, before this layer's start handler
		// runs) but never the nudge — a restored session was not asked to save anything, and it has no
		// answer candidate either, so the first run it ends is the first one its window can file
		// (design Decision 13). A session start closes the verification context itself, and a step the
		// session came back into reopens one: that verification is running here, so its save means stay
		// visible and its own reports are saved.
		//
		// A mark that was standing is not written off here: the record would land in the conversation on the
		// other side of the start, and the runtime that comes back takes the mark from the branch's record
		// instead, whatever the start reason was (design Decision 17).
		closeWindow(false);
		adoptRestoredStep();
		adoptContinuationRecord(ctx);
		syncActive();
	});

	pi.on("session_tree", () => {
		if (!wired) return;
		// A tree move can swap the step the phase runs. Whatever it swapped to, the window, the pin,
		// and the obligation belonged to the branch the user left.
		closeWindow();
		adoptRestoredStep();
		syncActive();
	});

	pi.on("agent_before_settle", async (event, ctx) => {
		if (!wired) return undefined;
		if (saveWindow === undefined) return undefined;
		// The deep verification's report is announced first, from the body its failed save refused or, with
		// no such body, from the run's own answer (spec 深い検証のレポートは spirits が自動で保存する). The write
		// is `agent_end`'s and this asks again only for a host that ran no such event (design Decision 16).
		// The gate is the window and the run the answer came from, never the obligation: a verification this
		// runtime only adopted — a reload, a tree move, which is never nudged — saves just the same, and an
		// obligation that outlived its run files nothing (design Decisions 13, 14).
		await writeRunReport();
		// The failure-pattern record only holds this boundary's verdict here (design Decision 4 of
		// `add-failure-patterns`): the host takes an interruption while this handler is awaited and says so at
		// `agent_settled` afterwards, and a settled boundary can continue the run — the nudge below does exactly
		// that. A store written here would keep a row of a run the user stopped, so `agent_settled` spends the
		// batch instead.
		const boundaryKind = boundaryRunKind(event.outcome);
		saveWindow.pendingRecordKind = boundaryKind;
		// The boundary's own verdict on the run. It is the host's reading of the final assistant message, and
		// it is what raises the mark for a run that ended on an error the `agent_end` handler could not see —
		// a run that left no message at all, or a host that ends a run without that event (design Decision 17,
		// d-verify3 W-2). What earlier saves left on the window never weighs it
		// (fix-deep-verify-report-window C-1).
		const unfinished = boundaryKind !== "settled";
		if (unfinished) setMark(saveWindow, true);
		if (announceRunReport(ctx, event.outcome === RUN_OUTCOME_ABORTED)) {
			// The report reached a file, or the user has just been told it is missing. Either way this
			// verification's obligation is settled, and a boundary that comes again in the same window
			// neither continues nor notices twice (design Decision 6).
			obligation = undefined;
			return undefined;
		}
		// A run that did not finish is not asked to save what it never completed: the mark is the promise that
		// the next run files it, which is the rule a stopped run already followed (design Decision 17).
		if (saveWindow !== undefined && saveWindow.awaitingContinuation) {
			obligation = undefined;
			return undefined;
		}
		const waiting = obligation;
		if (waiting === undefined || waiting.saved) return undefined;
		if (pin.pinned() === undefined) {
			// Pending: the run ended waiting for the user to say which change. A save cannot be
			// demanded before a target exists, and this settle must not spend the one-time nudge
			// (design Decision 7).
			return undefined;
		}
		// Reached only when there was nothing for the auto-save to file: no candidate, an empty answer, a
		// run of another series, a report the model already saved, or a verification with no run of its own
		// yet. Those are the runs the model's own save still has to carry (design Decision 7).
		if (!isInteractive(ctx)) {
			obligation = undefined;
			writeStderr(VERIFY_REPORT_UNSAVED_STDERR_NOTICE);
			return undefined;
		}
		if (!waiting.nudged) {
			waiting.nudged = true;
			// `event.context.canContinue` describes the context **before** boundary drafts, so on a
			// normally completed run it is false by construction (its final message is the assistant's).
			// The nudge supplies the message that makes continuation runnable, so the decision belongs to
			// the host's own check after committing the drafts (measured on pi 1.6.0: the event-side flag
			// is false on every quiet settle). One attempt, always; a host that still refuses reports it
			// and the slot stays spent.
			return {
				entries: [
					{
						type: "custom_message" as const,
						customType: VERIFY_NUDGE_CUSTOM_TYPE,
						content: VERIFY_REPORT_NUDGE_MESSAGE,
						display: true,
					},
				],
				continue: true,
			};
		}
		// Either the nudge already came and went unsaved, or the host cannot continue this run. One
		// notice, then the fact is stated and never repeated.
		obligation = undefined;
		ctx.ui.notify(VERIFY_REPORT_UNSAVED_NOTICE, "warning");
		return undefined;
	});

	/**
	 * The save as the **tool** reaches it: the same writer, plus the run's display slot.
	 *
	 * Only this route fills the slot. `writeDeepReport` calls the bare saver, so an auto-save and the
	 * fallback that files a body the save refused never appear as a run that saved, which is what keeps the
	 * block off the three runs whose body the screen already shows (design Decision 3).
	 */
	const saveThroughTool: ReportSaver = async (body, changeName, prefix, storeId) => {
		const result = await save(body, changeName, prefix, storeId);
		if (result.kind === "ok" && saveWindow !== undefined) {
			saveWindow.pendingDisplay = { path: result.path, deep: prefix === VERIFY_REPORT_AUTO_SAVE_PREFIX };
			// The body joins this run's failure-pattern record candidates; the run's own verdict at its end
			// decides whether it is ever read (design Decision 4 of `add-failure-patterns`).
			saveWindow.pendingRecords.push(body);
			// A finished report the model saved itself closes the verification at this run's un-aborted
			// settle, exactly like the auto-save's finished write (fix-deep-verify-report-window task 2.1).
			if (prefix === VERIFY_REPORT_AUTO_SAVE_PREFIX && completedReport(body)) {
				saveWindow.completedReportWritten = true;
			}
		}
		return result;
	};

	pi.registerTool(
		createVerifyReportSaveTool({
			activePrefix: windowSeries,
			pinned: pin.pinned,
			storeId: pin.storeId,
			save: saveThroughTool,
			onSaved: () => {
				// The suppression belongs to the run going on, and `agent_end` takes it into that run's
				// answer: the run's own save stops only its own answer, never a later run's report
				// (fix-deep-verify-report-window C-2, design Decisions 5 and 13).
				if (saveWindow) saveWindow.modelSavedThisRun = true;
				if (obligation) obligation.saved = true;
			},
			onSaveFailed: () => {
				// An explicit save failure spends the obligation: the tool result already displayed
				// the reason and the prepared body, and no nudge or retry follows (design Decision 4
				// of the auto-select change). It does not end the report: the body this call refused is
				// filed by the auto-save at the run's boundary (design Decision 15), so the verification is
				// never left with nothing on disk because a write failed.
				obligation = undefined;
			},
			alreadyFailed: (body) => saveWindow?.failedBodies.has(body) === true,
			noteFailedBody: (body) => {
				if (saveWindow === undefined) return;
				saveWindow.failedBodies.add(body);
				// The same body is what the run's fallback files: a model that wrote a report and lost it to
				// an I/O failure has its report saved, not its prose answer (design Decision 15). The
				// refusal above is the model's route only; the fallback never consults it.
				saveWindow.failedBody = body;
			},
			writeStderr,
		}),
	);

	/**
	 * The target as the verification's own prompt sees it: the fixed name, or the candidates or the
	 * reason the target is not fixed. Reads no CLI and moves nothing (design Decision 6).
	 */
	const targetState = (): VerifyTargetState => {
		const name = pin.pinned();
		if (name !== undefined) return { kind: "pinned", name };
		if (unchosen?.kind === "candidates") return { kind: "candidates", names: unchosen.names };
		if (unchosen !== undefined) return { kind: "unresolved", reason: unchosen.reason };
		return { kind: "unsettled" };
	};

	// The same target, told to the verification itself: the section is raised only while a verifying
	// step is open, and reads the pin and the auto-select outcome this registration holds.
	registerVerifyTargetPrompt(pi, { phase: deps.phase, target: targetState });

	// The report's run-end block, last: it reads the window above it and must not decide anything the save
	// has not decided. Its failure is caught because a display is the one part of this layer a host can
	// refuse without costing a report: a runtime without `registerEntryRenderer` keeps its tool, its
	// auto-save, and its nudge, and simply shows the tool result's preview as it did before.
	try {
		registerVerifyReportTranscript(pi, {
			// Reading the slot spends it: the boundary that asks is the end of the run that filled it, so the
			// next run cannot display this one's report — and a report whose file has gone by the boundary is
			// spent too, rather than surfacing one run late.
			takeSavedSlot: () => {
				const slot = saveWindow?.pendingDisplay;
				if (saveWindow !== undefined) saveWindow.pendingDisplay = undefined;
				return slot;
			},
		});
	} catch {
		// No block, and nothing else changes.
	}

	// Everything the layer owns is in place: from here the handlers may act.
	wired = true;
	// The initial active-set sync belongs to the `session_start` handler, not to this registration: the
	// host refuses the set during the load window, and the command surface's handler restores a reload's
	// step before this layer's start handler runs, so the first session start converges the set (design
	// Decision D1).
}

/** Whether a person can answer this session: the terminal and the RPC client, not stdout modes. */
function isInteractive(ctx: ExtensionContext): boolean {
	return isInteractiveMode(ctx.mode);
}

/**
 * The failure-pattern store's save-day default: the local calendar day in its `YYYY-MM-DD` form, which
 * sorts lexicographically like time (the same form {@link mergeFailurePatterns} requires).
 */
function currentFailurePatternSaveDate(): string {
	const now = new Date();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${String(now.getFullYear())}-${month}-${day}`;
}
