/**
 * Assembly and terminal rendering of the completed `/spirits-apply` summary.
 *
 * The progress log supplies what each chunk did and said; the openspec answer supplies the final
 * checked state and the project root used to make logged paths relative. Building the text does not
 * write a file or touch a host object: the caller decides when a summary may be saved or displayed.
 */

import path from "node:path";
import {
	getMarkdownTheme,
	type CustomEntry,
	type EntryRenderOptions,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";
import {
	APPLY_LOG_KIND_CHUNK,
	APPLY_SUMMARY_BLOCK_HEADING,
	APPLY_SUMMARY_CHANGED_FILES_HEADING,
	APPLY_SUMMARY_FILE_HEADING,
	APPLY_SUMMARY_FILE_NAME,
	APPLY_SUMMARY_PARTS,
	APPLY_TASKS_FILE_NAME,
	escapeTerminalControlChars,
} from "../constants.ts";
import type { Component } from "../types/host.ts";
import {
	readProjectRoot,
	readTaskLayout,
	readTracked,
	readTrackedTasks,
	tasksOfSource,
	type TaskGroup,
} from "./apply-chunk.ts";
import { hasValidApplyLogSummaryShape, type ApplyLogLine, type ChunkSummary } from "./apply-log.ts";

/** The block quotes only the two deviation/issue fields, not the full implementation narrative. */
const BLOCK_PART_KEYS: readonly (keyof ChunkSummary)[] = [APPLY_SUMMARY_PARTS[1].key, APPLY_SUMMARY_PARTS[3].key];

/** Lines that say nothing in a block; the file keeps them as part of its full record. */
const EMPTY_BLOCK_TEXTS: ReadonlySet<string> = new Set(["None", "なし"]);

/** File-local labels for the metadata lines; the four report headings come from constants.ts. */
const CHANGE_LABEL = "Change";
const PROGRESS_LABEL = "Progress";
const COMPLETED_TASKS_LABEL = "Completed tasks";
const CHANGED_FILES_LABEL = "Changed files";
const SUMMARY_FILE_LABEL = "Summary file";

/** Everything needed to assemble both representations without another CLI or filesystem round. */
export interface ApplySummaryInput {
	readonly changeName: string;
	readonly changeRoot: string;
	/** The change's own `tasks.md`, used to place the CLI's tracked tasks on its groups. */
	readonly tasksMarkdown: string;
	/** The stdout of `openspec instructions apply --json` for the same reading. */
	readonly instructionsJson: string;
	/** Valid rows from `readApplyLog`; only chunk rows contribute group text and files. */
	readonly log: readonly ApplyLogLine[];
}

/** The two text representations and the normalized facts shared by them. */
export interface ApplySummary {
	readonly changeName: string;
	readonly summaryPath: string;
	/** The complete Markdown document for `apply-summary.md`. */
	readonly file: string;
	/** The display body; the renderer supplies the terminal heading and escaping. */
	readonly block: string;
	/** Changed paths after root-relative conversion and de-duplication, in first-seen order. */
	readonly changedFiles: readonly string[];
	readonly completed: number;
	readonly total: number;
}

/** The display-only payload stored in the summary's custom session entry. */
export interface ApplySummaryTranscriptData {
	readonly changeName: string;
	readonly block: string;
}

interface SummaryGroup {
	readonly group: TaskGroup;
	readonly rows: readonly ApplyLogLine[];
	readonly completed: readonly string[];
}

/**
 * Build the summary file and its display body from one final CLI reading.
 *
 * An absent progress log, an unreadable answer, or an answer that cannot be matched to `tasks.md`
 * returns `undefined`: there is no trustworthy summary to save in those cases.
 */
export function buildApplySummary(input: ApplySummaryInput): ApplySummary | undefined {
	const rows = input.log.filter(hasValidApplyLogSummaryShape);
	if (rows.length === 0) return undefined;
	const chunks = rows.filter((line) => line.kind === APPLY_LOG_KIND_CHUNK);

	const layout = readTaskLayout(input.tasksMarkdown);
	if (layout.groups.length === 0) return undefined;
	const tracked = readTrackedTasks(input.instructionsJson);
	if (tracked === undefined) return undefined;
	const tasksPath = path.join(input.changeRoot, APPLY_TASKS_FILE_NAME);
	const state = readTracked(layout, tasksOfSource(tracked, tasksPath));
	if (state === undefined) return undefined;

	const total = layout.groups.reduce((count, group) => count + group.tasks.length, 0);
	const completed = layout.groups.reduce(
		(count, group) => count + group.tasks.filter((task) => state.tasks.get(task.label) === true).length,
		0,
	);

	const rowsByGroup = new Map<string, ApplyLogLine[]>();
	for (const row of chunks) {
		if (row.group === undefined) continue;
		const rows = rowsByGroup.get(row.group);
		if (rows === undefined) rowsByGroup.set(row.group, [row]);
		else rows.push(row);
	}

	const groups: SummaryGroup[] = [];
	for (const group of layout.groups) {
		const rows = rowsByGroup.get(group.number) ?? [];
		const doneInChunk = rows.flatMap((row) => row.doneInChunk ?? []);
		const completed = new Set(
			doneInChunk.filter((label) => state.tasks.get(label) === true && state.groupOf.get(label) === group.number),
		);
		// The final CLI state is authoritative for every completed label. This includes doneOutside
		// rows and manual checks made after the last log row, even when the group has no row of its own.
		// Filtering doneInChunk as well keeps a label that moved to another group out of its old group.
		// Set insertion keeps the logged order and removes duplicate labels.
		for (const task of group.tasks) {
			if (state.tasks.get(task.label) === true) completed.add(task.label);
		}
		// A group with neither a chunk row nor a completed task has no summary to show.
		if (rows.length === 0 && completed.size === 0) continue;
		groups.push({ group, rows, completed: [...completed] });
	}

	const root = readProjectRoot(input.instructionsJson);
	const changedFiles: string[] = [];
	const seenFiles = new Set<string>();
	for (const row of chunks) {
		for (const file of row.files ?? []) {
			if (file === "") continue;
			// Convert first, then de-duplicate: `/work/a.ts` and `a.ts` are the same logged file.
			const normalized = root === undefined ? file : relativeToRoot(root, file);
			if (seenFiles.has(normalized)) continue;
			seenFiles.add(normalized);
			changedFiles.push(normalized);
		}
	}

	const summaryPath = path.join(input.changeRoot, APPLY_SUMMARY_FILE_NAME);
	const fileGroups = groups.map(fileGroup);
	const blockGroups = groups.map(blockGroup).filter((text) => text !== "");
	const metadata = [
		`- ${CHANGE_LABEL}: ${input.changeName}`,
		`- ${PROGRESS_LABEL}: ${completed}/${total}`,
	].join("\n");
	const changedFilesSection =
		changedFiles.length === 0
			? APPLY_SUMMARY_CHANGED_FILES_HEADING
			: `${APPLY_SUMMARY_CHANGED_FILES_HEADING}\n\n${changedFiles.map((file) => `- ${file}`).join("\n")}`;
	const file = `${[APPLY_SUMMARY_FILE_HEADING, metadata, ...fileGroups, changedFilesSection].join("\n\n")}\n`;

	const blockHeader = [
		`- ${CHANGE_LABEL}: ${input.changeName}`,
		`- ${PROGRESS_LABEL}: ${completed}/${total}`,
		`- ${CHANGED_FILES_LABEL}: ${changedFiles.length}`,
	].join("\n");
	const block = `${[blockHeader, ...blockGroups, `- ${SUMMARY_FILE_LABEL}: ${summaryPath}`].join("\n\n")}\n`;

	return { changeName: input.changeName, summaryPath, file, block, changedFiles, completed, total };
}

/**
 * Draw the completed summary as one custom entry. The entry is not a context message; the renderer
 * only gives the terminal its heading and Markdown body.
 */
export function renderApplySummaryTranscript(
	entry: CustomEntry<ApplySummaryTranscriptData>,
	_options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const block = typeof data?.block === "string" ? data.block : "";
		if (block === "") return undefined;
		const changeName =
			typeof data?.changeName === "string" ? escapeTerminalControlChars(data.changeName, { keepNewlines: true }) : "";
		const heading = changeName === "" ? APPLY_SUMMARY_BLOCK_HEADING : `${APPLY_SUMMARY_BLOCK_HEADING} ${changeName}`;
		const box = new Box(1, 0);
		box.addChild(new Text(theme.fg("accent", heading), 0, 0));
		box.addChild(new Markdown(escapeTerminalControlChars(block, { keepNewlines: true }), 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}

/** Make an absolute logged path relative only when it is inside `root`; leave every other path alone. */
function relativeToRoot(root: string, file: string): string {
	if (!path.isAbsolute(file)) return file;
	const relative = path.relative(root, file);
	if (relative === "") return file;
	const outside = relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
	return outside ? file : relative;
}

/** Normalize CRLF before line-oriented filtering, and trim only the outer summary whitespace. */
function normalizedSummary(text: string | undefined): string {
	return (text ?? "").replaceAll("\r\n", "\n").trim();
}

/** The full-file form: retain `None`/`なし`, omit only empty texts, and join rows by a blank line. */
function fileSummary(rows: readonly ApplyLogLine[], key: keyof ChunkSummary): string {
	return rows
		.map((row) => normalizedSummary(row.summary?.[key]))
		.filter((text) => text !== "")
		.join("\n\n");
}

/** The block form: remove empty/None/なし lines before joining the rows of one group. */
function blockSummary(rows: readonly ApplyLogLine[], key: keyof ChunkSummary): string {
	return rows
		.map((row) => normalizedSummary(row.summary?.[key]))
		.map((text) =>
			text
				.split("\n")
				.filter((line) => {
					const trimmed = line.trim();
					return trimmed !== "" && !EMPTY_BLOCK_TEXTS.has(trimmed);
				})
				.join("\n")
				.trim(),
		)
		.filter((text) => text !== "")
		.join("\n\n");
}

/** One group in the complete file, including all four report headings even when a body is empty. */
function fileGroup(summary: SummaryGroup): string {
	const sections = [`## ${summary.group.heading}`];
	if (summary.completed.length > 0) {
		sections.push(`- ${COMPLETED_TASKS_LABEL}: ${summary.completed.join(", ")}`);
	}
	for (const part of APPLY_SUMMARY_PARTS) {
		const body = fileSummary(summary.rows, part.key);
		sections.push(body === "" ? `### ${part.heading}` : `### ${part.heading}\n${body}`);
	}
	return sections.join("\n\n");
}

/** One group in the short block; a group with no displayable deviation/issue is omitted. */
function blockGroup(summary: SummaryGroup): string {
	const sections = [`## ${summary.group.heading}`];
	for (const part of APPLY_SUMMARY_PARTS) {
		if (!BLOCK_PART_KEYS.includes(part.key)) continue;
		const body = blockSummary(summary.rows, part.key);
		if (body === "") continue;
		sections.push(`### ${part.heading}\n${body}`);
	}
	return sections.length === 1 ? "" : sections.join("\n\n");
}
