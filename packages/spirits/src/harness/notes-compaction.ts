/**
 * The `notes.md` line grammar and the file layer of the automatic compaction.
 *
 * A note line is `- <ISO 8601>[ <name>][ (×n)] <body>` (design D3). `note()` and the compaction
 * both build lines through {@link formatNoteLine}, so the `(×n)` marker and the bracketed name
 * have exactly one written form. The marker counts the original lines one compacted line stands
 * for; a line without a marker stands for one (spec 統合行の位置と形).
 *
 * Interpretation strips a single trailing `\r` so LF and CRLF files parse identically (design D3);
 * written bodies carry no newline of their own and are joined with LF.
 *
 * This module covers everything between a session start and a rewritten `notes.md`: the startup
 * trigger (lines 2N-over, with the last compaction restored from the archive file names, design D4),
 * the archive of the original text (design D5), the model request that answers the operations
 * (design D6), the validation of what it answered (design D7 order), and the re-read-guarded atomic
 * commit. Every `notes.md` mutation — the `note()` append in `memory.ts`, the archive creation, and the
 * commit — runs inside the host's `withFileMutationQueue(notesPath, …)`, so an append that arrives
 * mid-compaction lands after the replace instead of being overwritten (design D7).
 * {@link runNotesCompaction} composes them in the order the specification states, and
 * {@link notesCompactionNotice} turns its outcome into the single line the user sees (design D8).
 */

import { mkdir, readdir } from "node:fs/promises";
import {
	createAgentSession,
	DefaultResourceLoader,
	SessionManager,
	withFileMutationQueue,
	type AgentSession,
	type CreateAgentSessionOptions,
} from "@earendil-works/pi-coding-agent";
import {
	escapeTerminalControlChars,
	MEMORY_ARCHIVE_DIR_NAME,
	MEMORY_ARCHIVE_FILE_EXTENSION,
	MEMORY_ARCHIVE_FILE_PREFIX,
	MEMORY_ARCHIVE_TIME_PATTERN,
	MEMORY_NOTES_FILE_NAME,
	MEMORY_NOTES_MERGE_MARKER_PREFIX,
	MEMORY_NOTES_MERGE_MARKER_SUFFIX,
} from "../constants.ts";
import type { ChildModelContext, PiModel, ThinkingLevel } from "../types/host.ts";
import {
	createRegularFileAtomically,
	readRegularTextFileForUpdate,
	replaceRegularFileAtomically,
	type AtomicRewriteFailpoint,
} from "../shared/regular-file.ts";
import { memoryArchiveDir, notesArchivePath, notesPath } from "./paths.ts";

/** Prefix every note line starts with. */
const NOTE_LINE_PREFIX = "- ";

/**
 * The timestamp part: the `Date#toISOString()` shape `note()` writes, with milliseconds and `Z`.
 * A line whose first field is not this shape is not a note line and parses as nothing.
 */
const NOTE_LINE_TIMESTAMP = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z";

/** `- <ISO 8601> ` plus the rest of the line. */
const NOTE_LINE_PATTERN = new RegExp(`^- (${NOTE_LINE_TIMESTAMP}) ([\\s\\S]*)$`);

/** `[<name>] ` at the head of the rest. A `]` inside the name is impossible by construction. */
const NOTE_NAME_PATTERN = /^\[([^\]]+)\] ([\s\S]*)$/;

/** `(×<n>) ` at the head of the rest, composed from the marker constants so the marker has one form. */
const NOTE_COUNT_PATTERN = new RegExp(
	`^\\${MEMORY_NOTES_MERGE_MARKER_PREFIX}(\\d+)\\${MEMORY_NOTES_MERGE_MARKER_SUFFIX} ([\\s\\S]*)$`,
);

/** One parsed note line. */
export interface NoteLine {
	/** The timestamp exactly as written, an ISO 8601 instant with milliseconds. */
	timestamp: string;
	/** The bracketed name, or `undefined` for a line written without one. */
	name: string | undefined;
	/** The `(×n)` marker value; a line written without the marker counts as 1. */
	count: number;
	/** The note text after the timestamp, name, and marker. */
	body: string;
}

/**
 * Parse one raw line, or `undefined` when it is not a note line.
 *
 * A trailing `\r` (a CRLF file viewed after splitting on `\n`) is dropped before matching, so the
 * two line endings parse to the same fields. A leading `[name] ` is always read as a name — the
 * user's decision Q-1=3 — so a legacy line whose body happened to start with `[acme] ` parses as
 * the name `acme` and becomes deletable like any named line (design D2).
 */
export function parseNoteLine(line: string): NoteLine | undefined {
	const withoutCr = line.endsWith("\r") ? line.slice(0, -1) : line;
	const match = NOTE_LINE_PATTERN.exec(withoutCr);
	if (match === null) {
		return undefined;
	}
	const timestamp = match[1] ?? "";
	let rest = match[2] ?? "";

	let name: string | undefined;
	const nameMatch = NOTE_NAME_PATTERN.exec(rest);
	if (nameMatch !== null) {
		name = nameMatch[1];
		rest = nameMatch[2] ?? "";
	}

	let count = 1;
	const countMatch = NOTE_COUNT_PATTERN.exec(rest);
	if (countMatch !== null) {
		count = Number(countMatch[1]);
		rest = countMatch[2] ?? "";
	}

	return { timestamp, name, count, body: rest };
}

/**
 * Assemble one note line (no line separator; callers join with LF).
 *
 * A name that is empty or contains `]` cannot survive {@link parseNoteLine}, so it is written
 * without the name instead — this is the "no name" branch for a cwd basename of `/` or `bad]dir`
 * (design D2). A count of 1 writes no marker.
 */
export function formatNoteLine(line: NoteLine): string {
	const name = line.name !== undefined && line.name !== "" && !line.name.includes("]");
	let out = `${NOTE_LINE_PREFIX}${line.timestamp}`;
	if (name) {
		out += ` [${line.name}]`;
	}
	if (line.count > 1) {
		out += ` ${MEMORY_NOTES_MERGE_MARKER_PREFIX}${line.count}${MEMORY_NOTES_MERGE_MARKER_SUFFIX}`;
	}
	return `${out} ${line.body}`;
}

// ---------------------------------------------------------------------------
// File-level line handling
// ---------------------------------------------------------------------------

/**
 * Split file text into lines: split on `\n`, dropping the single empty element a complete final
 * newline creates. A CRLF file keeps its `\r` at each line end; comparison points strip it (design D3).
 */
export function splitNoteLines(text: string): string[] {
	const lines = text.split("\n");
	if (lines.length > 0 && lines[lines.length - 1] === "") {
		lines.pop();
	}
	return lines;
}

/** Drop the trailing `\r` of one line so LF and CRLF files compare and write identically (design D3). */
function stripTrailingCr(line: string): string {
	return line.endsWith("\r") ? line.slice(0, -1) : line;
}

// ---------------------------------------------------------------------------
// The last compaction time, restored from the archive names (design D4)
// ---------------------------------------------------------------------------

/**
 * The instant embedded in an archive file name (`notes-<UTC basic form with milliseconds>.md`), or
 * `undefined` for a name that is not one. The fixed-width form sorts lexicographically by time.
 */
export function parseNotesArchiveTime(fileName: string): Date | undefined {
	if (!fileName.startsWith(MEMORY_ARCHIVE_FILE_PREFIX) || !fileName.endsWith(MEMORY_ARCHIVE_FILE_EXTENSION)) {
		return undefined;
	}
	const basic = fileName.slice(MEMORY_ARCHIVE_FILE_PREFIX.length, -MEMORY_ARCHIVE_FILE_EXTENSION.length);
	if (!MEMORY_ARCHIVE_TIME_PATTERN.test(basic)) {
		return undefined;
	}
	const iso =
		`${basic.slice(0, 4)}-${basic.slice(4, 6)}-${basic.slice(6, 8)}T` +
		`${basic.slice(9, 11)}:${basic.slice(11, 13)}:${basic.slice(13, 15)}.${basic.slice(16, 19)}Z`;
	const time = new Date(iso);
	return Number.isNaN(time.getTime()) ? undefined : time;
}

// ---------------------------------------------------------------------------
// The startup trigger (spec notes.md 整理の起動条件)
// ---------------------------------------------------------------------------

/** Unit: how many times the preview line count the file must exceed before compaction may start. */
const COMPACTION_LINE_MULTIPLIER = 2;

/** Why a start was not taken; a skipped start is not a failure and is never shown to the user. */
export type NotesCompactionSkipReason =
	| "notes-absent"
	| "notes-unreadable"
	| "archive-unreadable"
	| "line-count"
	| "new-line-count";

/** The trigger answer: the snapshot to compact, or the reason this start is skipped. */
export type NotesCompactionTrigger =
	| {
			start: true;
			/** The exact text of `notes.md` as read; this is what the archive must store. */
			snapshotText: string;
			/** {@link NotesCompactionTrigger.snapshotText} split into lines; the numbers in the prompt index this. */
			snapshotLines: string[];
			/** Lines whose head timestamp is after the last compaction (all lines when there was none). */
			newLineCount: number;
			lastCompactionTime: Date | undefined;
	  }
	| { start: false; reason: NotesCompactionSkipReason };

/**
 * Read the two file conditions of a compaction start (spec notes.md 整理の起動条件).
 *
 * (a) the file has more than `previewLines * 2` lines, and (b) at least `previewLines` lines carry a
 * head timestamp strictly after the last compaction — lines whose timestamp cannot be read are never
 * new, and with no earlier compaction every line counts. A `memory/archive/` listing that fails with
 * anything but ENOENT stops the start: with an untrustworthy store, nothing is rewritten (design D4).
 * `notes.md` being absent or not a regular file also stops the start; neither is a failure to report.
 */
export async function readNotesCompactionTrigger(
	agentDir: string,
	previewLines: number,
): Promise<NotesCompactionTrigger> {
	const read = await readRegularTextFileForUpdate(notesPath(agentDir));
	if (read.kind === "absent") {
		return { start: false, reason: "notes-absent" };
	}
	if (read.kind === "unreadable") {
		return { start: false, reason: "notes-unreadable" };
	}

	let lastCompactionTime: Date | undefined;
	try {
		const names = await readdir(memoryArchiveDir(agentDir));
		names.sort();
		for (const name of names) {
			const time = parseNotesArchiveTime(name);
			if (time !== undefined) {
				lastCompactionTime = time;
			}
		}
	} catch (error) {
		if ((error as NodeJS.ErrnoException | undefined)?.code !== "ENOENT") {
			return { start: false, reason: "archive-unreadable" };
		}
	}

	const snapshotLines = splitNoteLines(read.text);
	if (snapshotLines.length <= previewLines * COMPACTION_LINE_MULTIPLIER) {
		return { start: false, reason: "line-count" };
	}
	const newLineCount = countLinesAfter(snapshotLines, lastCompactionTime);
	if (newLineCount < previewLines) {
		return { start: false, reason: "new-line-count" };
	}
	return { start: true, snapshotText: read.text, snapshotLines, newLineCount, lastCompactionTime };
}

/** Lines whose head timestamp is strictly after `after` (every line when `after` is undefined). */
function countLinesAfter(lines: readonly string[], after: Date | undefined): number {
	if (after === undefined) {
		return lines.length;
	}
	let count = 0;
	for (const line of lines) {
		const parsed = parseNoteLine(line);
		if (parsed === undefined) {
			continue;
		}
		const time = Date.parse(parsed.timestamp);
		if (!Number.isNaN(time) && time > after.getTime()) {
			count += 1;
		}
	}
	return count;
}

// ---------------------------------------------------------------------------
// The archive of the original text (spec 整理の archive と前回の整理の時刻)
// ---------------------------------------------------------------------------

/** Where the original text was (or would have been) stored. */
export interface NotesCompactionArchive {
	ok: boolean;
	archivePath: string;
}

/**
 * Store the snapshot text as `memory/archive/notes-<time>.md`, inside the `notes.md` mutation queue.
 *
 * The file is created through {@link createRegularFileAtomically}: the content is complete in a temp
 * file before the archive name appears, and an existing name is refused, so a failed creation leaves
 * nothing that the name-based last-compaction scan could adopt (design D5). The archive time is set by
 * the write itself — success or failure of the compaction that follows does not move it. A directory
 * that cannot be created, and a name collision, answer `ok: false` with nothing written; the caller
 * must not call the model then.
 */
export async function createNotesCompactionArchive(
	agentDir: string,
	snapshotText: string,
	time: Date,
	failpoint?: AtomicRewriteFailpoint,
): Promise<NotesCompactionArchive> {
	const archivePath = notesArchivePath(agentDir, time);
	const ok = await withFileMutationQueue(notesPath(agentDir), async () => {
		try {
			await mkdir(memoryArchiveDir(agentDir), { recursive: true });
		} catch {
			return false;
		}
		return createRegularFileAtomically(archivePath, snapshotText, failpoint);
	});
	return { ok, archivePath };
}

// ---------------------------------------------------------------------------
// Validating the operations the model answered (spec 操作の検証順, design D7)
// ---------------------------------------------------------------------------

/** Merge several same-content lines into one line whose body the model wrote. 1-based line numbers. */
export interface NotesMergeOperation {
	op: "merge";
	lines: number[];
	body: string;
}

/** Delete one line the model says a newer line replaced. Both numbers are 1-based and distinct. */
export interface NotesDeleteOperation {
	op: "delete";
	line: number;
	replacedBy: number;
}

/** One accepted compaction operation. */
export type NotesCompactionOperation = NotesMergeOperation | NotesDeleteOperation;

/** Every line an operation consumes: the merge sources, or a delete's target and its replacement. */
function operationInputLines(op: NotesCompactionOperation): number[] {
	return op.op === "merge" ? op.lines : [op.line, op.replacedBy];
}

/**
 * Keep only the operations that pass their own validity, then accept them in answer order, dropping a
 * valid operation whose input lines an already-accepted one touches (design D7).
 *
 * Per-operation validity first is what keeps an invalid delete from taking down a valid merge of the
 * same line: validity never consults the other operations. An operation is invalid when
 * - a number is missing, not an integer, or out of range, or the line it names is not a note line,
 * - the lines do not all carry the same name (an absent name matching an absent name counts as the
 *   same, so unnamed lines may merge among themselves but never with a named line),
 * - a delete names an unnamed target (削除は名前付きの行どうしだけ), or its replacement is not
 *   **strictly newer** than the target,
 * - a merge names fewer than two lines, repeats one, or its body is not a single non-blank line.
 *
 * A delete consumes its replacement line too, so no later accepted operation moves or removes the
 * line the deletion points at. The input is `unknown` because the operations come off a JSON answer;
 * shape violations are simply invalid operations, never thrown.
 */
export function selectValidCompactionOperations(
	answer: readonly unknown[],
	snapshotLines: readonly string[],
): NotesCompactionOperation[] {
	const parsed = snapshotLines.map((line) => parseNoteLine(line));
	const accepted: NotesCompactionOperation[] = [];
	const claimed = new Set<number>();
	for (const candidate of answer) {
		const op = inspectOperation(candidate, parsed);
		if (op === undefined) {
			continue;
		}
		const inputs = operationInputLines(op);
		if (inputs.some((n) => claimed.has(n))) {
			continue;
		}
		for (const n of inputs) {
			claimed.add(n);
		}
		accepted.push(op);
	}
	return accepted;
}

/** One answer item as an operation, or `undefined` when it breaks any single-operation rule. */
function inspectOperation(
	value: unknown,
	parsed: readonly (NoteLine | undefined)[],
): NotesCompactionOperation | undefined {
	if (typeof value !== "object" || value === null) {
		return undefined;
	}
	const record = value as { op?: unknown; lines?: unknown; body?: unknown; line?: unknown; replacedBy?: unknown };
	if (record.op === "merge") {
		return inspectMerge(record.lines, record.body, parsed);
	}
	if (record.op === "delete") {
		return inspectDelete(record.line, record.replacedBy, parsed);
	}
	return undefined;
}

function inspectMerge(
	linesValue: unknown,
	bodyValue: unknown,
	parsed: readonly (NoteLine | undefined)[],
): NotesMergeOperation | undefined {
	if (!Array.isArray(linesValue) || linesValue.length < 2 || !linesValue.every((n) => Number.isInteger(n))) {
		return undefined;
	}
	const lines = linesValue as number[];
	if (new Set(lines).size !== lines.length) {
		return undefined;
	}
	const sources = lines.map((n) => (n >= 1 && n <= parsed.length ? parsed[n - 1] : undefined));
	if (sources.some((line) => line === undefined)) {
		return undefined;
	}
	const name = (sources[0] as NoteLine).name;
	if (!sources.every((line) => (line as NoteLine).name === name)) {
		return undefined;
	}
	if (sources.some((line) => Number.isNaN(Date.parse((line as NoteLine).timestamp)))) {
		return undefined;
	}
	if (
		typeof bodyValue !== "string" ||
		bodyValue.includes("\n") ||
		bodyValue.includes("\r") ||
		bodyValue.trim() === ""
	) {
		return undefined;
	}
	return { op: "merge", lines: [...lines], body: bodyValue };
}

function inspectDelete(
	lineValue: unknown,
	replacedByValue: unknown,
	parsed: readonly (NoteLine | undefined)[],
): NotesDeleteOperation | undefined {
	if (!Number.isInteger(lineValue) || !Number.isInteger(replacedByValue)) {
		return undefined;
	}
	const line = lineValue as number;
	const replacedBy = replacedByValue as number;
	if (line < 1 || line > parsed.length || replacedBy < 1 || replacedBy > parsed.length) {
		return undefined;
	}
	const target = parsed[line - 1];
	const replacement = parsed[replacedBy - 1];
	if (target === undefined || replacement === undefined) {
		return undefined;
	}
	if (target.name === undefined || replacement.name !== target.name) {
		return undefined;
	}
	const targetTime = Date.parse(target.timestamp);
	const replacementTime = Date.parse(replacement.timestamp);
	if (Number.isNaN(targetTime) || Number.isNaN(replacementTime) || replacementTime <= targetTime) {
		return undefined;
	}
	return { op: "delete", line, replacedBy };
}

// ---------------------------------------------------------------------------
// Applying the accepted operations (spec 統合行の位置と形)
// ---------------------------------------------------------------------------

/**
 * Apply accepted operations to the snapshot lines and return the new file lines.
 *
 * A merged line stands at the position and timestamp of the newest of its sources, with `(×n)` after
 * the name (after the timestamp when there is no name) where n is the summed counts of the sources —
 * a source already carrying `(×2)` contributes 2, one without a marker contributes 1. The body is the
 * model's. Lines no operation touches are kept verbatim, minus a trailing `\r`: the output is LF text
 * whichever ending the file used (design D3). `operations` must be the output of
 * {@link selectValidCompactionOperations} for these very lines; unvalidated input is out of contract.
 */
export function applyCompactionOperations(
	snapshotLines: readonly string[],
	operations: readonly NotesCompactionOperation[],
): string[] {
	const parsed = snapshotLines.map((line) => parseNoteLine(line));
	const replacement = new Map<number, NoteLine>();
	const dropped = new Set<number>();
	for (const op of operations) {
		if (op.op === "delete") {
			dropped.add(op.line - 1);
			continue;
		}
		const sources = op.lines.map((n) => n - 1);
		let newest = sources[0] as number;
		let newestTime = Date.parse((parsed[newest] as NoteLine).timestamp);
		let count = 0;
		for (const i of sources) {
			const time = Date.parse((parsed[i] as NoteLine).timestamp);
			if (time >= newestTime) {
				newest = i;
				newestTime = time;
			}
			count += (parsed[i] as NoteLine).count;
		}
		const newestLine = parsed[newest] as NoteLine;
		replacement.set(newest, { timestamp: newestLine.timestamp, name: newestLine.name, count, body: op.body });
		for (const i of sources) {
			if (i !== newest) {
				dropped.add(i);
			}
		}
	}
	const out: string[] = [];
	for (let i = 0; i < snapshotLines.length; i++) {
		const merged = replacement.get(i);
		if (merged !== undefined) {
			out.push(formatNoteLine(merged));
		} else if (!dropped.has(i)) {
			out.push(stripTrailingCr(snapshotLines[i] as string));
		}
	}
	return out;
}

// ---------------------------------------------------------------------------
// The model request (spec 整理の操作をモデルに求める)
// ---------------------------------------------------------------------------

/** How the prompt names one line to the model: `<number>. <raw line>`. */
const PROMPT_LINE_NUMBER_SEPARATOR = ". ";

/** The description of one note line, as the prompt states it. */
const PROMPT_LINE_FORM = "- <ISO 8601> [<name>][ (\u00d7n)] <body>";

/**
 * The whole instruction, in English (spec: the request is written in English). The answer form and the
 * rules restate what {@link selectValidCompactionOperations} enforces, so a model that breaks one of
 * them loses that operation rather than the file.
 */
const PROMPT_INSTRUCTIONS = [
	"You are compacting a memory notes file. Each line below is one note in the form",
	"",
	`  ${PROMPT_LINE_FORM}`,
	"",
	"where `[<name>]` is the directory the note was written in and `(\u00d7n)` marks a line that already",
	"stands for n earlier notes. Decide only two things: which lines say the same thing as each other,",
	"and which lines a newer line has replaced.",
	"",
	"Answer with one JSON array of operation objects:",
	`  {"op":"merge","lines":[3,7],"body":"<the combined body>"}`,
	`  {"op":"delete","line":4,"replacedBy":9}`,
	"",
	"Rules:",
	"- `merge` needs at least two lines that carry the same `[<name>]`, and its body is one line that says",
	"  only what those lines say combined.",
	"- `delete` removes one line a strictly newer line replaced; both lines carry the same `[<name>]`.",
	"- A line without `[<name>]` may only ever be merged with other lines without a name, never deleted.",
	"- One line number appears in at most one operation.",
	"- Write every `body` in the same language as the lines it combines, with no newline inside it.",
	"- Reply with the JSON array and nothing else that matters. Reply `[]` when nothing is worth changing.",
].join("\n");

/** Where an answer's operation array starts, and the characters that open and close nesting in it. */
const ANSWER_ARRAY_OPEN = "[";
const ANSWER_NESTED_OPENS = "[{";
const ANSWER_NESTED_CLOSES = "]}";
const ANSWER_STRING_QUOTE = '"';
const ANSWER_STRING_ESCAPE = "\\";

/**
 * The numbered prompt for one snapshot (design D6).
 *
 * The numbers index {@link NotesCompactionTrigger.snapshotLines}, which is the same text the archive
 * stored and the commit compares against, so an answer never refers to a line the rewrite will not find.
 */
export function buildNotesCompactionPrompt(snapshotLines: readonly string[]): string {
	const numbered = snapshotLines.map(
		(line, index) => `${index + 1}${PROMPT_LINE_NUMBER_SEPARATOR}${stripTrailingCr(line)}`,
	);
	return [PROMPT_INSTRUCTIONS, "", "Lines:", ...numbered].join("\n");
}

/**
 * The operation array of an answer: the text from the first `[` to its matching `]`, read as JSON, or
 * `undefined` when the text holds no such array or it does not parse (spec 決まった形として読めない答え).
 *
 * The scan tracks strings so a bracket inside a body does not end the array early, and it takes only the
 * first array, so a model that explains itself before the answer still works (design D6).
 */
export function parseNotesCompactionAnswer(text: string): unknown[] | undefined {
	const start = text.indexOf(ANSWER_ARRAY_OPEN);
	if (start === -1) {
		return undefined;
	}
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let index = start; index < text.length; index++) {
		const char = text[index] as string;
		if (inString) {
			if (escaped) {
				escaped = false;
			} else if (char === ANSWER_STRING_ESCAPE) {
				escaped = true;
			} else if (char === ANSWER_STRING_QUOTE) {
				inString = false;
			}
			continue;
		}
		if (char === ANSWER_STRING_QUOTE) {
			inString = true;
		} else if (ANSWER_NESTED_OPENS.includes(char)) {
			depth += 1;
		} else if (ANSWER_NESTED_CLOSES.includes(char)) {
			depth -= 1;
			if (depth === 0) {
				return readOperationArray(text.slice(start, index + 1));
			}
		}
	}
	return undefined;
}

/** One candidate slice as an array, or `undefined` when it is not readable JSON of that shape. */
function readOperationArray(slice: string): unknown[] | undefined {
	try {
		const parsed: unknown = JSON.parse(slice);
		return Array.isArray(parsed) ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** The child session's request: where it runs, and the model and level it runs on. */
export interface NotesCompactionChildRequest {
	prompt: string;
	/** The session's working directory, which the child shares (it has no tools to run anywhere). */
	cwd: string;
	/** The agent directory, which is where the child reads its model credentials from. */
	agentDir: string;
	model: PiModel;
	thinkingLevel?: ThinkingLevel;
}

/** What a child run answered: its final text, or why the call produced none. */
export type NotesCompactionChildAnswer = { ok: true; text: string } | { ok: false; error: string };

/** The message of a thrown value, the way `rlm/spawn.ts` reads one. */
function failureMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The last assistant message, with only the two fields that decide a run's outcome. */
function lastAssistantMessage(session: AgentSession): { stopReason?: string; errorMessage?: string } | undefined {
	return [...session.messages].reverse().find((message) => message.role === "assistant") as
		| { stopReason?: string; errorMessage?: string }
		| undefined;
}

const CHILD_CALL_FAILURE = "child session ended without an answer";

/**
 * Ask one model for the operations, through the published SDK directly (design D1).
 *
 * The child is an in-memory session with no tools, no extensions, no skills, and no prompt templates,
 * the same restricted shape an `rlm` child has — but the two layers cannot import each other, so the
 * published `createAgentSession` / `SessionManager.inMemory` / `DefaultResourceLoader` trio is called
 * here rather than a shared seam. A creation or prompt failure and an assistant message the host marked
 * as an error or an abort all answer `{ ok: false }`; nothing here throws at the caller, and nothing
 * touches `notes.md`.
 */
export async function requestNotesCompactionChild(
	request: NotesCompactionChildRequest,
): Promise<NotesCompactionChildAnswer> {
	let session: AgentSession | undefined;
	try {
		const resourceLoader = new DefaultResourceLoader({
			cwd: request.cwd,
			agentDir: request.agentDir,
			noExtensions: true,
			noSkills: true,
			noPromptTemplates: true,
		});
		await resourceLoader.reload();
		const options: CreateAgentSessionOptions = {
			cwd: request.cwd,
			agentDir: request.agentDir,
			model: request.model,
			noTools: "all",
			sessionManager: SessionManager.inMemory(request.cwd),
			resourceLoader,
		};
		if (request.thinkingLevel !== undefined) {
			options.thinkingLevel = request.thinkingLevel;
		}
		const created = await createAgentSession(options);
		session = created.session;
		await session.prompt(request.prompt);
		const last = lastAssistantMessage(session);
		if (last?.stopReason === "error") {
			return { ok: false, error: last.errorMessage ?? CHILD_CALL_FAILURE };
		}
		if (last?.stopReason === "aborted") {
			return { ok: false, error: CHILD_CALL_FAILURE };
		}
		return { ok: true, text: session.getLastAssistantText() ?? "" };
	} catch (error) {
		return { ok: false, error: failureMessage(error) };
	}
	finally {
		try {
			session?.dispose();
		} catch {
			// Disposal must not overwrite an answer that is already settled.
		}
	}
}

// ---------------------------------------------------------------------------
// One compaction, start to finish
// ---------------------------------------------------------------------------

/** The child the compaction runs on, resolved from the session's own selection. */
export interface NotesCompactionChildTarget {
	model: PiModel;
	thinkingLevel?: ThinkingLevel;
}

/**
 * Resolve the compaction child from the session's selection, or throw when there is none.
 *
 * The entry layer injects the same resolution an `rlm` child gets; the harness never imports the routing
 * layer, so it arrives as this function (design D1 N-4).
 */
export type NotesCompactionModelResolver = (parentModel: PiModel, ctx: ChildModelContext) => NotesCompactionChildTarget;

/** Where a compaction stopped after the archive was written or attempted. */
export type NotesCompactionFailureStage =
	/** The original text could not be stored, so nothing was rewritten. */
	| "archive"
	/** The session's selection resolved to no physical model. */
	| "model-resolution"
	/** The child call produced no answer. */
	| "model-call"
	/** The answer held no readable operation array. */
	| "answer"
	/** The rewrite was refused or failed. */
	| "rewrite";

/** What one compaction attempt did. A skip is not a failure and is never shown. */
export type NotesCompactionOutcome =
	| { kind: "skipped" }
	| { kind: "compacted"; beforeLines: number; afterLines: number; archivePath: string }
	| { kind: "failed"; stage: NotesCompactionFailureStage; message: string };

/** Reasons of the stages that carry no message of their own. */
const ARCHIVE_FAILURE_MESSAGE = `could not store the original text under ${MEMORY_ARCHIVE_DIR_NAME}/`;
const ANSWER_FAILURE_MESSAGE = "could not read the model's answer as the operation array";
const REWRITE_FAILURE_MESSAGE = "could not rewrite notes.md (it changed while the compaction ran, or the write failed)";

export interface RunNotesCompactionOptions {
	agentDir: string;
	/** The preview line count N, which is both file condition's measure (spec 起動条件). */
	previewLines: number;
	/** The working directory of the session that started the compaction. */
	cwd: string;
	/** The model the session selected, physical or virtual. */
	model: PiModel;
	/** The context the resolution reads: the catalog, the branch, and the thinking level. */
	modelContext: ChildModelContext;
	resolveChildModel: NotesCompactionModelResolver;
	/** Clock for the archive name. Injected by tests; defaults to the wall clock. */
	now?: () => Date;
	/** Test seam that makes the commit's own write or rename fail (see `AtomicRewriteFailpoint`). */
	rewriteFailpoint?: AtomicRewriteFailpoint;
}

/**
 * Run one compaction attempt: trigger, archive, model, validation, commit (spec 起動条件 through 知らせ).
 *
 * The order is the specification's. The archive is written before anything else so its name is the last
 * compaction time even when every later step fails, which is what keeps a failed compaction from being
 * retried at the next start (spec 失敗しても直ちに再試行しない). The model is resolved only after the
 * archive exists, so a session whose selection resolves to nothing still cannot rewrite the file, and a
 * resolver that throws is a failure line, not an exception. The caller runs this off the session start
 * (design D5) and shows {@link notesCompactionNotice}.
 */
export async function runNotesCompaction(options: RunNotesCompactionOptions): Promise<NotesCompactionOutcome> {
	const trigger = await readNotesCompactionTrigger(options.agentDir, options.previewLines);
	if (!trigger.start) {
		return { kind: "skipped" };
	}
	const time = (options.now ?? defaultNow)();
	const archive = await createNotesCompactionArchive(options.agentDir, trigger.snapshotText, time);
	if (!archive.ok) {
		return { kind: "failed", stage: "archive", message: ARCHIVE_FAILURE_MESSAGE };
	}

	let child: NotesCompactionChildTarget;
	try {
		child = options.resolveChildModel(options.model, options.modelContext);
	} catch (error) {
		return { kind: "failed", stage: "model-resolution", message: failureMessage(error) };
	}

	const answer = await requestNotesCompactionChild({
		prompt: buildNotesCompactionPrompt(trigger.snapshotLines),
		cwd: options.cwd,
		agentDir: options.agentDir,
		model: child.model,
		...(child.thinkingLevel !== undefined ? { thinkingLevel: child.thinkingLevel } : {}),
	});
	if (!answer.ok) {
		return { kind: "failed", stage: "model-call", message: answer.error };
	}
	const operations = parseNotesCompactionAnswer(answer.text);
	if (operations === undefined) {
		return { kind: "failed", stage: "answer", message: ANSWER_FAILURE_MESSAGE };
	}

	const commit = await commitNotesCompaction(
		options.agentDir,
		trigger.snapshotLines,
		selectValidCompactionOperations(operations, trigger.snapshotLines),
		options.rewriteFailpoint,
	);
	if (!commit.ok) {
		return { kind: "failed", stage: "rewrite", message: REWRITE_FAILURE_MESSAGE };
	}
	return {
		kind: "compacted",
		beforeLines: commit.beforeLines,
		afterLines: commit.afterLines,
		archivePath: archive.archivePath,
	};
}

/** The clock every production run uses. */
function defaultNow(): Date {
	return new Date();
}

// ---------------------------------------------------------------------------
// The one-line notice (spec 整理の結果の知らせ, design D8)
// ---------------------------------------------------------------------------

/** Prefix every spirits notice carries. */
const NOTICE_PREFIX = "spirits: ";

/** The two halves of a success line. */
const NOTICE_SUCCESS = "を整理しました: ";
const NOTICE_ORIGINAL_OPEN = "（原文: ";
const NOTICE_CLOSE = "）";

/** The head of a failure line; the reason follows it, escaped. */
const NOTICE_FAILURE = "の整理に失敗しました（notes.md は変更していません）: ";

/** How a notice reports a line count. */
const NOTICE_LINE_UNIT = " 行";

export interface NotesCompactionNotice {
	message: string;
	level: "info" | "warning";
}

/**
 * The single line one outcome is worth, or `undefined` for a start that never began.
 *
 * Every string that came from outside spirits — the archive path, the failure reason — goes through
 * {@link escapeTerminalControlChars}, so a reason that holds a newline or an escape sequence still shows
 * as one line (spec 制御文字を含む理由でも 1 行). The note bodies and the model's answer never appear here.
 */
export function notesCompactionNotice(outcome: NotesCompactionOutcome): NotesCompactionNotice | undefined {
	if (outcome.kind === "skipped") {
		return undefined;
	}
	if (outcome.kind === "compacted") {
		return {
			message:
				`${NOTICE_PREFIX}${MEMORY_NOTES_FILE_NAME}${NOTICE_SUCCESS}` +
				`${outcome.beforeLines}${NOTICE_LINE_UNIT} \u2192 ${outcome.afterLines}${NOTICE_LINE_UNIT}` +
				`${NOTICE_ORIGINAL_OPEN}${escapeTerminalControlChars(outcome.archivePath)}${NOTICE_CLOSE}`,
			level: "info",
		};
	}
	return {
		message:
			`${NOTICE_PREFIX}${MEMORY_NOTES_FILE_NAME}${NOTICE_FAILURE}` +
			escapeTerminalControlChars(outcome.message),
		level: "warning",
	};
}

// ---------------------------------------------------------------------------
// The guarded commit (spec 書き換えの失敗時の原文保持)
// ---------------------------------------------------------------------------

/** What a commit did: the line counts either side of a replacement that happened, or nothing. */
export type NotesCompactionCommit = { ok: true; beforeLines: number; afterLines: number } | { ok: false };

/**
 * Re-read `notes.md`, verify it still begins with the whole snapshot, and replace it — as one queued
 * step inside `withFileMutationQueue(notesPath, …)`.
 *
 * Appends only ever add to the end, so a file still beginning with every snapshot line in order leaves
 * whatever came after the snapshot identifiable as appends, and those lines are re-attached after the
 * applied ones — an append that arrived while the model thought survives the rewrite (spec 整理の間に
 * 追記された行は残る). The queue holds any append requested during the window from this re-read to the
 * rename, so such an append runs after the replacement and lands at the new end. A head that no longer
 * matches, an operation input line that is gone, a target that is not a regular file, and a failed
 * write or rename all answer `{ ok: false }` with the file byte-identical (design D7).
 */
export async function commitNotesCompaction(
	agentDir: string,
	snapshotLines: readonly string[],
	operations: readonly NotesCompactionOperation[],
	failpoint?: AtomicRewriteFailpoint,
): Promise<NotesCompactionCommit> {
	const file = notesPath(agentDir);
	return withFileMutationQueue(file, async (): Promise<NotesCompactionCommit> => {
		const read = await readRegularTextFileForUpdate(file);
		if (read.kind !== "text") {
			return { ok: false };
		}
		const current = splitNoteLines(read.text).map(stripTrailingCr);
		const snapshot = snapshotLines.map(stripTrailingCr);
		if (current.length < snapshot.length) {
			return { ok: false };
		}
		for (let i = 0; i < snapshot.length; i++) {
			if (current[i] !== snapshot[i]) {
				return { ok: false };
			}
		}
		// Every operation's input lines must still be in the file the rewrite will replace.
		const remaining = new Set(current);
		for (const op of operations) {
			for (const n of operationInputLines(op)) {
				if (!remaining.has(snapshot[n - 1] as string)) {
					return { ok: false };
				}
			}
		}
		const applied = [...applyCompactionOperations(snapshotLines, operations), ...current.slice(snapshot.length)];
		const written = await replaceRegularFileAtomically(file, `${applied.join("\n")}\n`, failpoint);
		if (!written) {
			return { ok: false };
		}
		return { ok: true, beforeLines: snapshot.length, afterLines: applied.length };
	});
}
