/**
 * Reading a `tasks.md` as groups, and picking the next one.
 *
 * Every case here works on a Markdown string and an openspec answer written in the test — no change
 * directory, no CLI process. The two things under test are where a task sits (which group's heading is
 * above it) and what counts as unfinished, because those two decide the chunk and nothing else does.
 */

import { expect, test } from "bun:test";
import {
	checkedSince,
	findGroup,
	readProjectRoot,
	readTaskLayout,
	readTaskState,
	readTrackedTasks,
	selectChunk,
	tasksOfSource,
} from "../src/commands/apply-chunk.ts";

/** The change's own tasks file: three numbered groups, the first two already worked through. */
const TASKS = [
	"# Tasks",
	"",
	"## 1. 定数",
	"",
	"- [x] 1.1 値を置く",
	"- [x] 1.2 ステップ表を直す",
	"",
	"## 2. 塊の組み立て",
	"",
	"- [ ] 2.1 グループを読む",
	"- [ ] 2.2 読み直しを書く",
	"",
	"## 3. 進行ログ",
	"",
	"- [ ] 3.1 追記を書く",
	"",
].join("\n");

/** The shape `instructions apply` reports for this file: every labelled line with the line it sits on. */
function tracked(tasks: { label: string; line: number; done?: boolean; sourcePath?: string }[]): string {
	return JSON.stringify({
		tasks: tasks.map((entry) => ({
			description: `${entry.label} 説明`,
			done: entry.done === true,
			line: entry.line,
			sourcePath: entry.sourcePath ?? CHANGE_TASKS,
		})),
	});
}

const CHANGE_TASKS = "/change/tasks.md";

test("groups come from the numbered headings, and every task lands under its own", () => {
	const layout = readTaskLayout(TASKS);
	expect(layout.groups.map((group) => [group.number, group.heading, group.tasks.map((task) => task.label)])).toEqual([
		["1", "1. 定数", ["1.1", "1.2"]],
		["2", "2. 塊の組み立て", ["2.1", "2.2"]],
		["3", "3. 進行ログ", ["3.1"]],
	]);
	// A task line above every heading belongs to no group, so it is not a task of any chunk.
	expect(layout.groups[0]?.tasks).toHaveLength(2);
});

test("the first group with an unfinished task is the chunk, and skipping moves with the boxes", () => {
	const layout = readTaskLayout(TASKS);
	// `## 1.` is finished on the file, so the second group is the chunk — not the first, not the whole file.
	const choice = selectChunk(layout, [
		{ label: "1.1", done: true, line: 5, sourcePath: CHANGE_TASKS },
		{ label: "1.2", done: true, line: 6, sourcePath: CHANGE_TASKS },
		{ label: "2.1", done: false, line: 10, sourcePath: CHANGE_TASKS },
		{ label: "2.2", done: false, line: 11, sourcePath: CHANGE_TASKS },
		{ label: "3.1", done: false, line: 15, sourcePath: CHANGE_TASKS },
	]);
	expect(choice.kind === "chunk" && choice.group.number).toBe("2");

	// The same file with `## 2.` checked between two reads starts at `## 3.`.
	const after = selectChunk(layout, [
		{ label: "1.1", done: true, line: 5, sourcePath: CHANGE_TASKS },
		{ label: "1.2", done: true, line: 6, sourcePath: CHANGE_TASKS },
		{ label: "2.1", done: true, line: 10, sourcePath: CHANGE_TASKS },
		{ label: "2.2", done: true, line: 11, sourcePath: CHANGE_TASKS },
		{ label: "3.1", done: false, line: 15, sourcePath: CHANGE_TASKS },
	]);
	expect(after.kind === "chunk" && after.group.number).toBe("3");
});

test("a file with no numbered group is its own reason, not a completion", () => {
	const choice = selectChunk(readTaskLayout("# Tasks\n\n- [ ] 1.1 何か\n"), [{ label: "1.1", done: false, line: 3, sourcePath: CHANGE_TASKS }]);
	expect(choice).toEqual({ kind: "no-groups" });
});

test("an unreadable apply answer stops rather than counting as finished", () => {
	const layout = readTaskLayout(TASKS);
	// No answer at all, an answer that is not JSON, and one with no task array are the same stop.
	expect(selectChunk(layout, undefined)).toEqual({ kind: "unreadable" });
	expect(readTrackedTasks("<html>502</html>")).toBeUndefined();
	expect(readTrackedTasks(JSON.stringify({ status: "ok" }))).toBeUndefined();
	expect(selectChunk(layout, readTrackedTasks(JSON.stringify({ status: "ok" })))).toEqual({ kind: "unreadable" });
});

test("the apply instructions answer reads root.path, or nothing when it cannot", () => {
	expect(readProjectRoot(JSON.stringify({ root: { path: "/work", source: "nearest" } }))).toBe("/work");
	for (const answer of [
		"not json",
		JSON.stringify(null),
		JSON.stringify({}),
		JSON.stringify({ root: null }),
		JSON.stringify({ root: { path: "" } }),
		JSON.stringify({ root: { path: 42 } }),
	]) {
		expect(readProjectRoot(answer)).toBeUndefined();
	}
});

test("an unfinished task under no heading stops the loop", () => {
	// Line 40 is past every heading this file has: which group is next is not knowable.
	expect(selectChunk(readTaskLayout(TASKS), [{ label: "2.1", done: false, line: 40, sourcePath: CHANGE_TASKS }])).toEqual({ kind: "unmatched" });
});

test("a task line with no label is not a task", () => {
	const layout = readTaskLayout("## 1. 群\n\n- [ ] 説明の無い行\n- [ ] x.y 英数で始まらない\n- [ ] 1.1 本物のタスク\n");
	expect(layout.groups[0]?.tasks.map((task) => task.label)).toEqual(["1.1"]);
});

// An answer that leaves a task out or points at the wrong line is not a reading of the file either: it
// says nothing about the tasks it omits, and "nothing open" is the most dangerous thing to believe.
test("an answer that will not line up with the file is no reading", () => {
	const layout = readTaskLayout(TASKS);
	// One of five lines missing: which group is next is not knowable from four.
	expect(
		selectChunk(layout, [
			{ label: "1.1", done: true, line: 5, sourcePath: CHANGE_TASKS },
			{ label: "2.1", done: false, line: 10, sourcePath: CHANGE_TASKS },
			{ label: "2.2", done: false, line: 11, sourcePath: CHANGE_TASKS },
			{ label: "3.1", done: false, line: 15, sourcePath: CHANGE_TASKS },
		]),
	).toEqual({ kind: "unmatched" });

	// Every line present, but two of them name another task: the reading contradicts the file.
	expect(
		selectChunk(layout, [
			{ label: "1.2", done: true, line: 5, sourcePath: CHANGE_TASKS },
			{ label: "1.1", done: true, line: 6, sourcePath: CHANGE_TASKS },
			{ label: "2.1", done: false, line: 10, sourcePath: CHANGE_TASKS },
			{ label: "2.2", done: false, line: 11, sourcePath: CHANGE_TASKS },
			{ label: "3.1", done: false, line: 15, sourcePath: CHANGE_TASKS },
		]),
	).toEqual({ kind: "unmatched" });
});

test("only the change's own tasks.md is counted", () => {
	const layout = readTaskLayout(TASKS);
	// A checked box from another source cannot make a group complete, and an unchecked one from it cannot
	// open a group either: only the file the chunk is cut from speaks.
	const mixed = readTrackedTasks(
		JSON.stringify({
			tasks: [
				{ description: "9.9 他所の change のタスク", done: true, line: 99, sourcePath: "/elsewhere/tasks.md" },
				{ description: "1.1 値を置く", done: true, line: 5, sourcePath: CHANGE_TASKS },
				{ description: "1.2 ステップ表を直す", done: true, line: 6, sourcePath: CHANGE_TASKS },
				{ description: "2.1 グループを読む", done: false, line: 10, sourcePath: CHANGE_TASKS },
				{ description: "2.2 読み直しを書く", done: false, line: 11, sourcePath: CHANGE_TASKS },
				{ description: "3.1 追記を書く", done: false, line: 15, sourcePath: CHANGE_TASKS },
			],
		}),
	);
	// The foreign line is dropped before the file is consulted, and the reading holds without it.
	expect(tasksOfSource(mixed ?? [], CHANGE_TASKS).map((task) => task.line)).toEqual([5, 6, 10, 11, 15]);
	const choice = selectChunk(layout, tasksOfSource(mixed ?? [], CHANGE_TASKS));
	expect(choice.kind === "chunk" && choice.group.number).toBe("2");
});

test("everything checked is done, whatever an old report said", () => {
	// The spec's own case: a `5.5 BLOCKED ON 6.3` left in the previous message moves nothing (design Decision 5).
	expect(
		selectChunk(
			readTaskLayout(TASKS),
			readTrackedTasks(tracked([{ label: "1.1", line: 5, done: true }, { label: "1.2", line: 6, done: true }, { label: "2.1", line: 10, done: true }, { label: "2.2", line: 11, done: true }, { label: "3.1", line: 15, done: true }])),
		),
	).toEqual({ kind: "done" });
});

// d-verify4 C-3: an entry that does not name its task, its file, or whether the box is checked is not a
// task this layer may count, and one of them poisons the whole answer — "everything is finished" has to be
// a fact about every line, never a default read off the entries that happen to be complete.
test("a tracked task with one identifying part missing is refused as an answer, not skipped", () => {
	const complete = [
		{ label: "1.1", line: 5, done: true },
		{ label: "2.1", line: 10, done: false },
	];
	expect(readTrackedTasks(tracked(complete))).toHaveLength(2);
	const answers = [
		// No line: which group it sits in is unknowable.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", done: true, sourcePath: CHANGE_TASKS }] }),
		// No file at all: it cannot be said to belong to this change's tasks.md.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", done: true, line: 5 }] }),
		// No `done`: an absent value is not a box anybody checked, and treating it as unchecked would let
		// an answer that never says decide whether the chunk is over.
		JSON.stringify({ tasks: [{ description: "1.1 値を置く", line: 5, sourcePath: CHANGE_TASKS }] }),
		// No label in front of its description: nothing names it in a report or a log line.
		JSON.stringify({ tasks: [{ description: "説明だけ", done: true, line: 5, sourcePath: CHANGE_TASKS }] }),
	];
	for (const answer of answers) {
		expect(readTrackedTasks(answer)).toBeUndefined();
		expect(selectChunk(readTaskLayout(TASKS), readTrackedTasks(answer))).toEqual({ kind: "unreadable" });
	}
});

// The two states one chunk's log line is a diff of: everything open when it started, and the same file with
// its own group checked plus a box in an earlier group that the person ticked by hand.
const BEFORE = "# Tasks\n\n## 1. 定数\n\n- [ ] 1.1 値を置く\n\n## 2. 塊\n\n- [ ] 2.1 グループを読む\n";
const AFTER = "# Tasks\n\n## 1. 定数\n\n- [x] 1.1 値を置く\n\n## 2. 塊\n\n- [x] 2.1 グループを読む\n";

test("a diff splits what the chunk finished from what got checked somewhere else", () => {
	const split = checkedSince(readTaskState(BEFORE), readTaskState(AFTER), "2");
	expect(split).toEqual({ doneInChunk: ["2.1"], doneOutside: ["1.1"] });
});

test("a diff against nothing known counts every checked box", () => {
	// Nothing is known about where the chunk was, so every checked box is outside it.
	expect(checkedSince(undefined, readTaskState(AFTER), "3")).toEqual({ doneInChunk: [], doneOutside: ["1.1", "2.1"] });
});

test("finding a group by number answers from the same layout", () => {
	const layout = readTaskLayout(TASKS);
	expect(findGroup(layout, "3")?.heading).toBe("3. 進行ログ");
	expect(findGroup(layout, "9")).toBeUndefined();
});
