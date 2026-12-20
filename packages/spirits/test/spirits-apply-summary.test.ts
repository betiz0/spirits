/**
 * Pure assembly of the completed apply summary.
 *
 * The fixtures use the same `tasks.md` line numbers and `instructions apply --json` shape as the
 * orchestrator, so the tests exercise the real `readTracked` join rather than a parallel task model.
 */

import { expect, test } from "bun:test";
import { initTheme } from "@earendil-works/pi-coding-agent";
import type { CustomEntry, EntryRenderOptions, Theme } from "@earendil-works/pi-coding-agent";
import {
	APPLY_LOG_KIND_CHUNK,
	APPLY_SUMMARY_BLOCK_HEADING,
	APPLY_SUMMARY_PARTS,
	APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE,
} from "../src/constants.ts";
import {
	buildApplySummary,
	renderApplySummaryTranscript,
	type ApplySummary,
	type ApplySummaryInput,
	type ApplySummaryTranscriptData,
} from "../src/commands/apply-summary.ts";
import type { ApplyLogLine } from "../src/commands/apply-log.ts";
import { sessionEntryToContextMessages, SessionManager } from "./pi-runtime/session-manager.ts";
import { customEntry, nextEntryId, userMessage } from "./host/fake-pi.ts";

const CHANGE_ROOT = "/change";
const TASKS_PATH = `${CHANGE_ROOT}/tasks.md`;
const TASKS = [
	"# Tasks",
	"",
	"## 1. First group",
	"",
	"- [ ] 1.1 one",
	"- [ ] 1.2 two",
	"",
	"## 2. Second group",
	"",
	"- [ ] 2.1 outside",
	"- [ ] 2.2 later",
	"",
].join("\n");

const TASK_LINES = [
	{ label: "1.1", line: 5 },
	{ label: "1.2", line: 6 },
	{ label: "2.1", line: 10 },
	{ label: "2.2", line: 11 },
] as const;

/** The CLI answer for the fixture, with only the named boxes checked. */
function instructions(done: readonly string[], root = "/work", sourcePath = TASKS_PATH): string {
	return JSON.stringify({
		root: { path: root },
		tasks: TASK_LINES.map((task) => ({
			description: `${task.label} fixture task`,
			done: done.includes(task.label),
			line: task.line,
			sourcePath,
		})),
	});
}

/** One chunk log row, with the fields the summary reader actually consumes. */
function chunk(overrides: Partial<ApplyLogLine> = {}): ApplyLogLine {
	return {
		kind: APPLY_LOG_KIND_CHUNK,
		change: "add-example",
		group: "1",
		groupHeading: "1. First group",
		tasks: ["1.1", "1.2"],
		doneInChunk: ["1.1", "1.2"],
		doneOutside: [],
		files: [],
		summary: { decisions: "", deviations: "", interfaces: "", leftovers: "" },
		ts: 1,
		...overrides,
	};
}

function malformed(overrides: Record<string, unknown>): ApplyLogLine {
	return { ...chunk(), ...overrides } as unknown as ApplyLogLine;
}

function input(log: readonly ApplyLogLine[], done: readonly string[], root = "/work", changeRoot = CHANGE_ROOT): ApplySummaryInput {
	return {
		changeName: "add-example",
		changeRoot,
		tasksMarkdown: TASKS,
		instructionsJson: instructions(done, root, `${changeRoot}/tasks.md`),
		log,
	};
}

function mustBuild(value: ApplySummaryInput): ApplySummary {
	const summary = buildApplySummary(value);
	if (summary === undefined) throw new Error("the fixture should produce a summary");
	return summary;
}

test("a task completed outside the group is listed once under its final group", () => {
	const summary = mustBuild(
		input([chunk({ doneInChunk: ["1.1", "1.2"], doneOutside: ["2.1"] })], ["1.1", "1.2", "2.1"]),
	);

	const secondGroup = summary.file.split("## 2. Second group")[1] ?? "";
	expect(secondGroup).toContain("Completed tasks: 2.1");
	expect(secondGroup.match(/2\.1/g)).toHaveLength(1);
	// There is deliberately no group-2 chunk row; the outside completion still opens its section.
	expect(summary.file).toContain("Progress: 3/4");
});

test("a final completion with no doneOutside row is listed once in its final group", () => {
	const summary = mustBuild(
		input([chunk({ doneInChunk: ["1.1", "1.2"], doneOutside: [] })], ["1.1", "1.2", "2.1"]),
	);

	const secondGroup = summary.file.split("## 2. Second group")[1] ?? "";
	expect(secondGroup).toContain("Completed tasks: 2.1");
	expect(secondGroup.match(/2\.1/g)).toHaveLength(1);
	expect(secondGroup).not.toContain("2.2");
});

test("a completed label is listed only under its final group", () => {
	const movedTasks = [
		"# Tasks",
		"",
		"## 1. First group",
		"",
		"- [ ] 1.2 two",
		"",
		"## 2. Second group",
		"",
		"- [x] 1.1 one",
		"",
		"- [ ] 2.1 outside",
		"",
	].join("\n");
	const movedInstructions = JSON.stringify({
		root: { path: "/work" },
		tasks: [
			{ description: "1.2 fixture task", done: false, line: 5, sourcePath: TASKS_PATH },
			{ description: "1.1 fixture task", done: true, line: 9, sourcePath: TASKS_PATH },
			{ description: "2.1 fixture task", done: false, line: 11, sourcePath: TASKS_PATH },
		],
	});
	const summary = mustBuild({
		changeName: "add-example",
		changeRoot: CHANGE_ROOT,
		tasksMarkdown: movedTasks,
		instructionsJson: movedInstructions,
		log: [chunk({ doneInChunk: ["1.1", "1.2"] })],
	});

	const firstGroup = summary.file.split("## 1. First group")[1]?.split("## 2. Second group")[0] ?? "";
	const secondGroup = summary.file.split("## 2. Second group")[1] ?? "";
	expect(firstGroup).not.toContain("Completed tasks: 1.1");
	expect(firstGroup).not.toContain("Completed tasks: 1.2");
	expect(secondGroup).toContain("Completed tasks: 1.1");
	expect(summary.file.match(/Completed tasks: 1\.1/g)).toHaveLength(1);
	expect(summary.file).toContain("Progress: 1/3");
});

test("root-relative paths are converted before de-duplication and the block count uses the result", () => {
	const summary = mustBuild(
		input(
			[
				chunk({
					files: ["/work/a.ts", "a.ts", "/work/a.ts", "/outside/b.ts", "../relative.ts"],
				}),
			],
			["1.1", "1.2", "2.1", "2.2"],
		),
	);

	expect(summary.changedFiles).toEqual(["a.ts", "/outside/b.ts", "../relative.ts"]);
	expect(summary.file.match(/^- a\.ts$/gmu)).toHaveLength(1);
	expect(summary.file).not.toContain("- /work/a.ts");
	expect(summary.block).toContain("Changed files: 3");
});

test("the file keeps full summary text while the block drops empty, None, and なし row texts", () => {
	const summary = mustBuild(
		input(
			[
				chunk({
					doneInChunk: [],
					summary: { decisions: "decision", deviations: "None", interfaces: "interface", leftovers: "なし" },
				}),
				chunk({
					doneInChunk: [],
					summary: {
						decisions: "",
						deviations: "- real deviation",
						interfaces: "",
						leftovers: "",
					},
				}),
			],
			["1.1", "1.2", "2.1", "2.2"],
		),
	);

	// The full file retains the model's words, including the two no-op markers.
	expect(summary.file).toContain("None");
	expect(summary.file).toContain("なし");
	expect(summary.file).toContain("decision");
	expect(summary.file).toContain("interface");
	expect(summary.file).toContain("None\n\n- real deviation");
	// The block filters whole row texts before joining rows and omits an empty issue section.
	expect(summary.block).not.toContain("None");
	expect(summary.block).not.toContain("なし");
	expect(summary.block).toContain("- real deviation");
	expect(summary.block).not.toContain("Remaining issues");
	expect(summary.block).not.toContain("Decisions");
	expect(summary.block).not.toContain("Interfaces for later chunks");
});

test("rows with invalid field types are skipped while valid rows remain", () => {
	const validSummary = { decisions: "valid row", deviations: "", interfaces: "", leftovers: "" };
	const summary = mustBuild(
		input(
			[
				malformed({ files: [42], summary: { ...validSummary, decisions: "invalid files" } }),
				malformed({ doneInChunk: [42], summary: { ...validSummary, decisions: "invalid doneInChunk" } }),
				malformed({ doneOutside: [42], summary: { ...validSummary, decisions: "invalid doneOutside" } }),
				malformed({ summary: { ...validSummary, leftovers: 42 } }),
				malformed({ group: 42, files: ["/work/invalid-group.ts"], summary: validSummary }),
				malformed({ kind: 42, files: ["/work/invalid-kind.ts"], summary: validSummary }),
				malformed({ ts: "1", files: ["/work/invalid-ts.ts"], summary: validSummary }),
				chunk({ files: ["/work/valid.ts"], summary: validSummary }),
			],
			["1.1", "1.2", "2.1", "2.2"],
		),
	);

	expect(summary.file).toContain("valid row");
	expect(summary.file).not.toContain("invalid");
	expect(summary.changedFiles).toEqual(["valid.ts"]);
});

test("the block removes no-op lines before joining, including several in one row", () => {
	const summary = mustBuild(
		input(
			[
				chunk({
					doneInChunk: [],
					summary: { decisions: "", deviations: "None\nなし", interfaces: "", leftovers: "None\n- real issue\nなし" },
				}),
				chunk({
					doneInChunk: [],
					summary: { decisions: "", deviations: "なし\nNone", interfaces: "", leftovers: "なし\nNone" },
				}),
			],
			["1.1", "1.2", "2.1", "2.2"],
		),
	);

	expect(summary.block).not.toContain("Deviations from design");
	expect(summary.block).toContain("Remaining issues\n- real issue");
	expect(summary.block).not.toContain("None");
	expect(summary.block).not.toContain("なし");
	expect(summary.file).toContain("None\n- real issue\nなし");
});

test("two rows in one group keep all four headings joined by blank lines", () => {
	const first = { decisions: "decision one", deviations: "deviation one", interfaces: "interface one", leftovers: "issue one" };
	const second = { decisions: "decision two", deviations: "deviation two", interfaces: "interface two", leftovers: "issue two" };
	const summary = mustBuild(
		input(
			[chunk({ doneInChunk: [], summary: first }), chunk({ doneInChunk: [], summary: second })],
			["1.1", "1.2", "2.1", "2.2"],
		),
	);

	for (const { key, heading } of APPLY_SUMMARY_PARTS) {
		expect(summary.file).toContain(`### ${heading}\n${first[key]}\n\n${second[key]}`);
	}
});

test("no chunk log means no summary to write", () => {
	expect(buildApplySummary(input([], ["1.1", "1.2", "2.1", "2.2"]))).toBeUndefined();
});

// ---------------------------------------------------------------------------
// Terminal rendering and the host's context boundary
// ---------------------------------------------------------------------------

const stubTheme = { fg: (_color: string, text: string) => text } as unknown as Theme;
const renderOptions: EntryRenderOptions = {
	expanded: false,
	keyText: () => "",
	keyHint: (_key, description) => description,
};

test("the renderer neutralizes control characters in the change, log text, and paths", () => {
	initTheme(undefined, false);
	const control = "\u001b[31m";
	const base = input(
		[
			chunk({
				files: [`/work/a${control}red${control}0.ts`],
				summary: { decisions: "", deviations: `bad ${control}red${control}0`, interfaces: "", leftovers: "" },
			}),
		],
		["1.1", "1.2", "2.1", "2.2"],
		"/work",
		`/change${control}root`,
	);
	const summary = mustBuild({ ...base, changeName: `add${control}example` });
	expect(summary.block).toContain(control);
	const entry = customEntry(
		APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE,
		{ changeName: summary.changeName, block: summary.block },
		nextEntryId(),
	) as CustomEntry<ApplySummaryTranscriptData>;

	const lines = renderApplySummaryTranscript(entry, renderOptions, stubTheme)?.render(200).join("\n") ?? "";
	expect(lines).toContain(APPLY_SUMMARY_BLOCK_HEADING);
	expect(lines).not.toContain(`${control}red`);
	expect(lines).toContain("add\\x1b[31mexample");
	expect(lines).toContain("bad \\x1b[31mred");
	expect(lines).toContain("\\x1b[31mroot");
});

test("a stored summary entry stays out of the next request's projected conversation", () => {
	const marker = "apply-summary-only-body";
	const sm = SessionManager.inMemory("/work");
	sm.appendMessage(userMessage("before the summary"));
	sm.appendCustomEntry(APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE, { changeName: "add-example", block: marker });
	sm.appendMessage(userMessage("next request"));

	const projection = sm.buildSessionProjection();
	const messages = JSON.stringify(projection.messages);
	expect(messages).toContain("next request");
	expect(messages).not.toContain(marker);
	const stored = sm.getBranch().find((entry) => entry.type === "custom" && entry.customType === APPLY_SUMMARY_TRANSCRIPT_ENTRY_TYPE);
	if (stored === undefined) throw new Error("the session kept no summary entry");
	expect(sessionEntryToContextMessages(stored)).toEqual([]);
});
