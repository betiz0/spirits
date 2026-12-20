/**
 * The task groups of one `tasks.md`, and which group is the next chunk.
 *
 * A chunk is one `## 番号.` group (spec `spirits-apply` / 塊は tasks.md のグループ 1 つ) and nothing else: no
 * merging, no splitting, no size argument. The group to run is the first one that still holds an
 * unfinished task, where "unfinished" is read from the **openspec CLI's** tracked tasks — not from this
 * file's own scan of the boxes, and never from what a model said it finished. So a group checked by hand
 * while the loop was running is skipped on the next round, and the one place the loop cannot see is a CLI
 * that will not answer, which is a stop rather than a "nothing left" (design Decision 5).
 *
 * Two shapes can break the mapping and both end in a stop, because a wrong chunk runs work nobody asked
 * for: a task the CLI reports at a line that sits under no heading, and a `tasks.md` whose heading layout
 * does not contain the reported lines at all.
 */

import { APPLY_GROUP_HEADING, APPLY_TASK_LINE } from "../constants.ts";

/** The `## ` that opens a group heading; the number and the title follow it in the line {@link APPLY_GROUP_HEADING} matched. */
const GROUP_HEADING_PREFIX_LENGTH = 3;

/** One `## 番号.` group of a `tasks.md`, with the tasks that sit under it. */
export interface TaskGroup {
	/** The group number as written, `1` for `## 1.`. Two groups with one number is a broken file. */
	number: string;
	/** The heading line itself, shown to the skill so it can point at what it was asked to do. */
	heading: string;
	/** The tasks of this group, in file order. */
	tasks: readonly ChunkTask[];
}

/** One task line of a `tasks.md`: `- [ ] 5.5 …`. */
export interface ChunkTask {
	/** `5.5`, the label that identifies the task in a report and in the log. */
	label: string;
	/** The whole `- [ ] 5.5 …` line, which is what a chunk's text is built from. */
	line: string;
	/** The line of the file it sits on, 1-based, which is how {@link readTracked} matches the CLI's answer. */
	lineNumber: number;
	checked: boolean;
}

/** A task the openspec CLI tracks, in the reading of design Decision 5. */
export interface TrackedTask {
	/** The label that opens its description — `5.5` — which is how a report names the task. */
	label: string;
	/** Whether the box is checked, read off a value that really said so. */
	done: boolean;
	/** The line of the file it was read from, 1-based. */
	line: number;
	/** The file the CLI read it from, which is what keeps another source's checks out of the counts. */
	sourcePath: string;
}

/** What a `tasks.md` reads as: its groups, with the task lines each one holds. */
export interface TaskLayout {
	/** The `## 番号.` groups, in file order. Empty for a file with no numbered heading. */
	groups: readonly TaskGroup[];
}

/** The next chunk to run, or why there is none. */
export type ChunkSelection =
	| { kind: "chunk"; group: TaskGroup; tasks: readonly ChunkTask[] }
	/** Every tracked task of this change is checked. */
	| { kind: "done" }
	/** `tasks.md` has no numbered group, so no chunk can be built (design Decision 9). */
	| { kind: "no-groups" }
	/** The CLI or the file could not be read, so nothing counts as finished. */
	| { kind: "unreadable" }
	/** The answer cannot be placed on this file's lines, so the boundaries cannot be trusted. */
	| { kind: "unmatched" };

/** The checked state of a `tasks.md`, keyed by label, for the diff a chunk's log line carries. */
export interface TaskState {
	/** Every labelled task of the file, with its box. */
	tasks: ReadonlyMap<string, boolean>;
	/** Which group each label sits under. */
	groupOf: ReadonlyMap<string, string>;
}

/**
 * Read a `tasks.md` as groups and lines.
 *
 * A heading at any level other than `##`, or one without a leading number, opens nothing; the lines under
 * it belong to whatever group was opened last (spec 塊は tasks.md のグループ 1 つ: the group is the unit and
 * a file with no numbered heading has none). A task line with no label is not a task at all — prose and a
 * task's own sub-bullets read the same way, which is the rule that keeps them out of the counts.
 */
export function readTaskLayout(markdown: string): TaskLayout {
	const groups: TaskGroup[] = [];
	let current: { number: string; heading: string; tasks: ChunkTask[] } | undefined;
	const lines = markdown.split("\n");
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? "";
		const heading = APPLY_GROUP_HEADING.exec(line);
		if (heading !== null) {
			current = { number: heading[1] ?? "", heading: line.slice(GROUP_HEADING_PREFIX_LENGTH).trim(), tasks: [] };
			groups.push(current);
		}
		const task = APPLY_TASK_LINE.exec(line);
		if (task === null || current === undefined) continue;
		current.tasks.push({ label: task[2] ?? "", line: line.trim(), lineNumber: index + 1, checked: (task[1] ?? "").toLowerCase() === "x" });
	}
	return { groups };
}

/**
 * The tasks the openspec CLI tracks for one change, or nothing when the answer cannot be read.
 *
 * `undefined` is the answer for output that is not JSON, is not an object, carries no task array, or holds
 * an element this layer cannot place — and "cannot place" is every part of the identification, not only the
 * line: a task without its label is a box that cannot be named in a report, one without its file is a box
 * whose owner is unknown, and one whose `done` never said is a box nobody checked. Dropping such entries,
 * or reading an absent `done` as "not checked", is how "everything is finished" becomes a guess rather than
 * a fact, which is the reading design Decision 5 refuses (d-verify4 C-3).
 */
export function readTrackedTasks(stdout: string): TrackedTask[] | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const tasks = (parsed as { tasks?: unknown }).tasks;
	if (!Array.isArray(tasks)) return undefined;
	const read: TrackedTask[] = [];
	for (const entry of tasks) {
		if (typeof entry !== "object" || entry === null) return undefined;
		const task = entry as { description?: unknown; done?: unknown; line?: unknown; sourcePath?: unknown };
		if (typeof task.line !== "number" || typeof task.done !== "boolean") return undefined;
		if (typeof task.sourcePath !== "string" || task.sourcePath === "") return undefined;
		const description = typeof task.description === "string" ? task.description : "";
		const label = APPLY_TASK_LINE.exec(`- [ ] ${description}`)?.[2];
		if (label === undefined) return undefined;
		read.push({ label, done: task.done, line: task.line, sourcePath: task.sourcePath });
	}
	return read;
}

/**
 * The project context an `openspec instructions apply --json` answer carries: `context` of the project's
 * `openspec/config.yaml`, which the OpenSpec apply workflow requires an implementer to apply.
 *
 * A project that sets none has no such field, and an answer that cannot be read has none to give. Neither
 * stops a chunk: completion is {@link readTrackedTasks}'s question, and this is only part of the brief.
 */
export function readProjectContext(stdout: string): string | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const context = (parsed as { context?: unknown }).context;
	return typeof context === "string" && context.trim() !== "" ? context : undefined;
}

/**
 * The project root an `openspec instructions apply --json` answer carries: `root.path`.
 *
 * The summary uses this root to make logged absolute paths relative. An answer without a usable path
 * has no root to give; completion is still read independently by {@link readTrackedTasks}.
 */
export function readProjectRoot(stdout: string): string | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const root = (parsed as { root?: unknown }).root;
	if (typeof root !== "object" || root === null) return undefined;
	const projectRoot = (root as { path?: unknown }).path;
	return typeof projectRoot === "string" && projectRoot !== "" ? projectRoot : undefined;
}

/**
 * The tracked tasks of one file, which is the change's own `tasks.md` and nothing else.
 *
 * An answer that mixes in a task from another source — another change, a file the CLI invented — would
 * move the boundary or fake a completion (spec 他の源のタスクは数えない). Only a name stated outright counts:
 * an entry that never said where it came from cannot be placed at all, and {@link readTrackedTasks}
 * already refused such an answer.
 */
export function tasksOfSource(tracked: readonly TrackedTask[], sourcePath: string): TrackedTask[] {
	return tracked.filter((task) => task.sourcePath === sourcePath);
}

/**
 * The one trusted reading of a change's tasks: the file's groups and the CLI's boxes for them.
 *
 * A tracked task joins a group by its line, and it is the same line the group's own list holds — so an
 * answer whose line sits under no heading, whose label is not the label written on that line, or leaves a
 * labelled task of the file out, is no reading at all (`undefined`). An answer nobody can place must never
 * be read as "nothing left open" (spec 塊は tasks.md のグループ 1 つ / 見出しへ対応付けられないタスクでは止まる).
 */
export function readTracked(layout: TaskLayout, tracked: readonly TrackedTask[]): TaskState | undefined {
	const atLine = new Map<number, { label: string; group: string }>();
	for (const group of layout.groups) {
		for (const task of group.tasks) atLine.set(task.lineNumber, { label: task.label, group: group.number });
	}
	const tasks = new Map<string, boolean>();
	const groupOf = new Map<string, string>();
	for (const entry of tracked) {
		const here = atLine.get(entry.line);
		// A line the file holds no task on, or one that holds another task than this answer names.
		if (here === undefined || (entry.label !== undefined && entry.label !== here.label)) return undefined;
		tasks.set(here.label, entry.done);
		groupOf.set(here.label, here.group);
	}
	// A task of the file the answer says nothing about is a reading with a hole in it, and a hole reads as
	// unfinished to one question and as finished to another.
	for (const [line, here] of atLine) if (!tasks.has(here.label)) return undefined;
	return { tasks, groupOf };
}

/** The next chunk of a trusted reading: the first group with a task the CLI leaves open. */
export function chunkOfState(layout: TaskLayout, state: TaskState): ChunkSelection {
	if (layout.groups.length === 0) return { kind: "no-groups" };
	for (const group of layout.groups) {
		if (group.tasks.some((task) => state.tasks.get(task.label) === false)) return { kind: "chunk", group, tasks: group.tasks };
	}
	return { kind: "done" };
}

/** The checked state of every labelled task of a layout, for a before/after diff. */
export function stateOfLayout(layout: TaskLayout): TaskState {
	const tasks = new Map<string, boolean>();
	const groupOf = new Map<string, string>();
	for (const group of layout.groups) {
		for (const task of group.tasks) {
			tasks.set(task.label, task.checked);
			groupOf.set(task.label, group.number);
		}
	}
	return { tasks, groupOf };
}

/** The checked state of every labelled task in `markdown`. */
export function readTaskState(markdown: string): TaskState {
	return stateOfLayout(readTaskLayout(markdown));
}

/** The labels checked in `after` and not in `before`, split by whether they sit in `groupNumber`. */
export function checkedSince(
	before: TaskState | undefined,
	after: TaskState,
	groupNumber: string | undefined,
): { doneInChunk: readonly string[]; doneOutside: readonly string[] } {
	const doneInChunk: string[] = [];
	const doneOutside: string[] = [];
	for (const [label, checked] of after.tasks) {
		if (!checked || before?.tasks.get(label) === true) continue;
		if (groupNumber !== undefined && after.groupOf.get(label) === groupNumber) doneInChunk.push(label);
		else doneOutside.push(label);
	}
	return { doneInChunk, doneOutside };
}

/** The `## 番号.` group with that number, or undefined when the file has no such heading. */
export function findGroup(layout: TaskLayout, number: string): TaskGroup | undefined {
	return layout.groups.find((group) => group.number === number);
}

/**
 * The next chunk of one change: the first group that still holds an unfinished tracked task.
 *
 * `layout` comes from {@link readTaskLayout} on the change's own `tasks.md`, and `tracked` from
 * {@link readTrackedTasks} on `openspec instructions apply --json`, and the two are joined by
 * {@link readTracked} before anything is chosen.
 *
 * An answer that cannot be placed on this file's lines makes the whole reading unusable (`unmatched`):
 * the loop cannot say what it finished, so it says nothing and stops.
 */
export function selectChunk(layout: TaskLayout, tracked: readonly TrackedTask[] | undefined): ChunkSelection {
	if (tracked === undefined) return { kind: "unreadable" };
	const state = readTracked(layout, tracked);
	if (state === undefined) return layout.groups.length === 0 ? { kind: "no-groups" } : { kind: "unmatched" };
	return chunkOfState(layout, state);
}
