/**
 * The progress log of `/spirits-apply`: one JSON-lines file inside the change directory.
 *
 * One append-only file per change is what makes a restart cheap. A Markdown log would have to be parsed
 * back out of headings, and a JSON array rewritten on every chunk loses the whole history when a run dies
 * mid-write; a line appended per chunk loses at most the line being written, and everything before it is
 * still readable (design Decision 4). The read walks **all** lines and rebuilds the state from what each
 * one says, so a truncated tail costs one entry instead of the file: the newest instruction and the newest
 * summaries are found wherever they sit, not at the end.
 *
 * Every write goes through `shared/regular-file.ts`, which refuses a symlink at the path and puts the line
 * separator back when the file ends mid-line. A log path that is a link is refused, and the caller stops
 * sending chunks — the log is the loop's memory, and writing past it into whatever the link points at is
 * not an acceptable way to lose it (spec 進行ログ 1 ファイル / 置き場が通常ファイルでなければ更新しない).
 */

import path from "node:path";
import {
	APPLY_BLOCKED_DEPENDENCY,
	APPLY_BLOCKED_REASON,
	APPLY_LOG_KIND_CHUNK,
	APPLY_LOG_KIND_INSTRUCTIONS,
	APPLY_LOG_FILE_NAME,
	APPLY_SUMMARY_ITEM_MAX_CHARS,
	APPLY_SUMMARY_PARTS,
	type ApplySummaryPartKey,
} from "../constants.ts";
import { readRegularTextFile } from "../shared/regular-file.ts";

/** One task a chunk reported as unfinished. */
export interface BlockedTask {
	/** `5.5`, the task that stopped. */
	label: string;
	/** Which of the two forms reported it. */
	kind: "依存" | "理由";
	/** The task `5.5 BLOCKED ON 6.3` waits for. */
	ref?: string;
	/** The text of `5.5 BLOCKED <reason>`, cut at the item limit. */
	text?: string;
}

/** The judgement part of a chunk's final message, one entry per heading the skill writes. */
export interface ChunkSummary {
	decisions: string;
	deviations: string;
	interfaces: string;
	leftovers: string;
}

/** One line of the progress log: a chunk's result, or an accepted extra instruction. */
export interface ApplyLogLine {
	kind: typeof APPLY_LOG_KIND_CHUNK | typeof APPLY_LOG_KIND_INSTRUCTIONS;
	change: string;
	/** The group this line is about, `4` for `## 4. …`. */
	group?: string;
	/** The heading text of that group, shown in the next chunk's prompt beside the number. */
	groupHeading?: string;
	/** Every task label of the group. */
	tasks?: readonly string[];
	doneInChunk?: readonly string[];
	doneOutside?: readonly string[];
	files?: readonly string[];
	blocked?: readonly BlockedTask[];
	/** The labels of this group still unchecked when the line was written, which is what keeps the loop from moving past it. */
	open?: readonly string[];
	summary?: ChunkSummary;
	extraInstructions?: string;
	ts: number;
}

/** String fields that may be present on either kind of log row. */
const APPLY_LOG_STRING_FIELDS = ["change", "group", "groupHeading", "extraInstructions"] as const;
/** String-list fields that may be present on a chunk row. */
const APPLY_LOG_STRING_LIST_FIELDS = ["files", "doneInChunk", "doneOutside", "tasks", "open"] as const;

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isChunkSummary(value: unknown): value is ChunkSummary {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const summary = value as Record<string, unknown>;
	return APPLY_SUMMARY_PARTS.every((part) => typeof summary[part.key] === "string");
}

function isBlockedTask(value: unknown): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const task = value as Record<string, unknown>;
	return (
		typeof task.label === "string" &&
		(task.kind === "依存" || task.kind === "理由") &&
		(task.ref === undefined || typeof task.ref === "string") &&
		(task.text === undefined || typeof task.text === "string")
	);
}

/**
 * Whether the fields consumed by summary assembly have their declared JSON shapes.
 * Optional fields may be absent for older log rows; a present field with the wrong type invalidates
 * the whole row rather than letting one bad value corrupt the rest of the summary. Instruction rows
 * must carry their instruction text so that a valid instruction-only log remains distinguishable from
 * an absent log.
 */
export function hasValidApplyLogSummaryShape(value: unknown): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	if (record.kind !== undefined && record.kind !== APPLY_LOG_KIND_CHUNK && record.kind !== APPLY_LOG_KIND_INSTRUCTIONS) return false;
	if (record.ts !== undefined && typeof record.ts !== "number") return false;
	for (const field of APPLY_LOG_STRING_FIELDS) {
		const fieldValue = record[field];
		if (fieldValue !== undefined && typeof fieldValue !== "string") return false;
	}
	for (const field of APPLY_LOG_STRING_LIST_FIELDS) {
		const fieldValue = record[field];
		if (fieldValue !== undefined && !isStringArray(fieldValue)) return false;
	}
	if (record.blocked !== undefined && (!Array.isArray(record.blocked) || !record.blocked.every(isBlockedTask))) return false;
	if (record.kind === APPLY_LOG_KIND_INSTRUCTIONS && typeof record.extraInstructions !== "string") return false;
	return record.summary === undefined || isChunkSummary(record.summary);
}

/** What a whole log reads back as. */
export interface ApplyLogState {
	/** The last instruction line, which is what a re-run without an argument inherits. */
	extraInstructions?: string;
	/** The chunk lines, in the order they were written. */
	chunks: readonly ApplyLogLine[];
	/** Whether every line that could be read was readable; a broken tail sets this false. */
	tailBroken: boolean;
}

/** Where the log of one change lives. */
export function applyLogPath(changeRoot: string): string {
	return path.join(changeRoot, APPLY_LOG_FILE_NAME);
}

/**
 * The whole log read back, line by line.
 *
 * An unreadable file reads as an empty state: there is no history to inherit and nothing to refuse over.
 * A single unparseable line inside the file is skipped; one at the end is reported as a broken tail, which
 * is what tells "no log" from "the last write died mid-line".
 */
export async function readApplyLog(changeRoot: string): Promise<ApplyLogState> {
	const text = await readRegularTextFile(applyLogPath(changeRoot));
	if (text === undefined || text === "") return { chunks: [], tailBroken: false };
	const lines = text.split("\n");
	// The trailing empty element of a file that ends with its separator is not a line.
	if (lines.length > 0 && (lines[lines.length - 1] ?? "") === "") lines.pop();
	let tailBroken = false;
	const chunks: ApplyLogLine[] = [];
	let extraInstructions: string | undefined;
	for (let index = 0; index < lines.length; index += 1) {
		const parsed = parseLogLine(lines[index] ?? "");
		if (parsed === undefined) {
			if (index === lines.length - 1) tailBroken = true;
			continue;
		}
		if (parsed.kind === APPLY_LOG_KIND_INSTRUCTIONS) extraInstructions = parsed.extraInstructions;
		else chunks.push(parsed);
	}
	return { extraInstructions, chunks, tailBroken };
}

/** One log line as an entry, or nothing when it is not one this layer wrote. */
function parseLogLine(line: string): ApplyLogLine | undefined {
	if (line.trim() === "") return undefined;
	let parsed: unknown;
	try {
		parsed = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const record = parsed as Record<string, unknown>;
	if (!hasValidApplyLogSummaryShape(record)) return undefined;
	const kind = record.kind === APPLY_LOG_KIND_INSTRUCTIONS ? APPLY_LOG_KIND_INSTRUCTIONS : APPLY_LOG_KIND_CHUNK;
	return { ...record, kind, ts: typeof record.ts === "number" ? record.ts : 0 } as unknown as ApplyLogLine;
}

/** The line the loop writes before the first chunk, so an instruction survives a run that never started. */
export function instructionsLine(change: string, extraInstructions: string, ts: number): ApplyLogLine {
	return { kind: APPLY_LOG_KIND_INSTRUCTIONS, change, extraInstructions, ts };
}

/**
 * Cut one item when it is handed to the next chunk's prompt, or a stopped-task reason for the log.
 *
 * Summary headings themselves stay full in the log; `summaryText` applies this limit only while building
 * the next chunk's brief (spec 塊の終わりの要約 / 見出しの文は全文残り節では切られる).
 */
export function capItem(text: string): string {
	return text.length <= APPLY_SUMMARY_ITEM_MAX_CHARS ? text : text.slice(0, APPLY_SUMMARY_ITEM_MAX_CHARS);
}

/**
 * What a chunk's final message says about itself: its summary blocks and its stopped-task reports.
 *
 * The headings are the four {@link APPLY_SUMMARY_PARTS} display names the skill is asked for, matched exactly; a
 * heading none of them names opens nothing, and so does text before the first one. A report line is one of
 * the two forms and nothing else — a line that starts with a label and the stop word but carries neither a
 * dependency nor a reason, and a line whose label is not a task label, are prose (design Decision 6).
 */
export function readChunkReport(message: string | undefined): { summary: ChunkSummary; blocked: BlockedTask[] } {
	const blocks = new Map<ApplySummaryPartKey, string[]>();
	const blocked: BlockedTask[] = [];
	if (message === undefined) return { summary: emptySummary(), blocked };
	let current: ApplySummaryPartKey | undefined;
	for (const raw of message.split("\n")) {
		const line = raw.trim();
		const heading = /^##+(?:\s*#+)?[ \t]*(.+?)[ \t]*$/u.exec(line);
		if (heading !== null) {
			const part = APPLY_SUMMARY_PARTS.find((candidate) => candidate.heading === heading[1]);
			current = part?.key;
			if (part !== undefined) blocks.set(part.key, []);
			continue;
		}
		const stop = parseBlockedLine(line);
		if (stop !== undefined) blocked.push(stop);
		if (current !== undefined) blocks.get(current)?.push(raw);
	}
	return { summary: toSummary(blocks), blocked };
}

/** The heading names, in the frontmatter order of the skill's own template. */
function emptySummary(): ChunkSummary {
	return { decisions: "", deviations: "", interfaces: "", leftovers: "" };
}

function toSummary(blocks: Map<ApplySummaryPartKey, string[]>): ChunkSummary {
	const text = (key: ApplySummaryPartKey): string => (blocks.get(key) ?? []).join("\n").trim();
	return {
		decisions: text("decisions"),
		deviations: text("deviations"),
		interfaces: text("interfaces"),
		leftovers: text("leftovers"),
	};
}

/** One stopped-task report line, or nothing when the line is not one. */
function parseBlockedLine(line: string): BlockedTask | undefined {
	const dependency = APPLY_BLOCKED_DEPENDENCY.exec(line);
	if (dependency !== null) return { label: dependency[1] ?? "", kind: "依存", ref: dependency[2] };
	const reason = APPLY_BLOCKED_REASON.exec(line);
	if (reason === null) return undefined;
	return { label: reason[1] ?? "", kind: "理由", text: capItem(reason[2] ?? "") };
}
