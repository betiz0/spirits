/**
 * The file layer of the `notes.md` compaction: the startup trigger, the archive of the original
 * text, the validation of answered operations, and the re-read-guarded commit.
 *
 * The trigger boundary follows spec notes.md 整理の起動条件 (N=20: 41 lines start, 40 do not; 20
 * lines after the last compaction start, 19 do not; a line timestamped `.100` is not after an
 * archive named `...43.123Z`). The commit follows 書き換えの失敗時の原文保持: appends survive, any
 * mismatch writes nothing, and the model's line numbers are validated per operation first so an
 * invalid delete cannot take down a valid merge of the same line.
 */
import { expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEFAULT_MEMORY_PREVIEW_LINES } from "../src/constants.ts";
import {
	applyCompactionOperations,
	commitNotesCompaction,
	createNotesCompactionArchive,
	parseNotesArchiveTime,
	readNotesCompactionTrigger,
	selectValidCompactionOperations,
	splitNoteLines,
	type NotesDeleteOperation,
	type NotesMergeOperation,
} from "../src/harness/notes-compaction.ts";
import { createNoteHostFn } from "../src/harness/memory.ts";
import {
	memoryArchiveDir,
	memoryDir,
	notesArchiveFileName,
	notesArchivePath,
	notesPath,
} from "../src/harness/paths.ts";
import type { HostFnEntry } from "../src/repl/registry.ts";
import type { AtomicRewriteFailpoint } from "../src/shared/regular-file.ts";
import { makeScope } from "./support.ts";

const N = DEFAULT_MEMORY_PREVIEW_LINES;

const BASE = Date.parse("2026-01-01T00:00:00.000Z");

/** A timestamp 1000·i milliseconds after the base, in the exact shape note() writes. */
function stamp(i: number): string {
	return new Date(BASE + i * 1000).toISOString();
}

function namedLine(i: number, body: string, name = "acme"): string {
	return `- ${stamp(i)} [${name}] ${body}`;
}

function plainLine(i: number, body = "note body"): string {
	return `- ${stamp(i)} ${body}`;
}

function mergeOp(lines: number[], body: string): NotesMergeOperation {
	return { op: "merge", lines, body };
}

function deleteOp(line: number, replacedBy: number): NotesDeleteOperation {
	return { op: "delete", line, replacedBy };
}

function linesText(lines: readonly string[]): string {
	return `${lines.join("\n")}\n`;
}

async function makeAgentDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "spirits-compaction-"));
}

async function writeNotes(agentDir: string, text: string): Promise<void> {
	await mkdir(memoryDir(agentDir), { recursive: true });
	await writeFile(notesPath(agentDir), text);
}

async function readNotes(agentDir: string): Promise<string> {
	return readFile(notesPath(agentDir), "utf8");
}

class FakePi {
	appendEntry(): void {}
}

/** Default cwd `/work/acme`: the name appended by note() is `acme`. */
async function callNote(agentDir: string, text: string): Promise<string> {
	const entry: HostFnEntry = createNoteHostFn({ pi: new FakePi(), agentDir });
	return (await entry.create(makeScope({ cwd: "/work/acme" }).scope)(text)) as string;
}

/** A failpoint that swaps the reserved temp file for a directory, so the body write fails. */
function swapTempForDirectory(captured: { tempPath: string }): AtomicRewriteFailpoint {
	return async (phase, tempPath) => {
		if (phase !== "temp-created") return;
		captured.tempPath = tempPath;
		await rm(tempPath);
		await mkdir(tempPath);
	};
}

/** The temp paths left behind in `dir` (none of them can be an archive name). */
async function tempLeftovers(dir: string): Promise<string[]> {
	return (await readdir(dir)).filter((name) => name.includes(".tmp-"));
}

// ---------------------------------------------------------------------------
// The startup trigger (task 2.1)
// ---------------------------------------------------------------------------

test("41 lines with no earlier compaction start it", async () => {
	const dir = await makeAgentDir();
	const lines = Array.from({ length: 41 }, (_, i) => plainLine(i));
	await writeNotes(dir, linesText(lines));

	const trigger = await readNotesCompactionTrigger(dir, N);
	expect(trigger.start).toBe(true);
	if (trigger.start) {
		expect(trigger.snapshotText).toBe(linesText(lines));
		expect(trigger.snapshotLines).toEqual(lines);
		expect(trigger.newLineCount).toBe(41);
		expect(trigger.lastCompactionTime).toBeUndefined();
	}
});

test("40 lines exactly twice N do not start it", async () => {
	const dir = await makeAgentDir();
	await writeNotes(dir, linesText(Array.from({ length: 40 }, (_, i) => plainLine(i))));

	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "line-count" });
});

test("19 lines newer than the last compaction do not start it", async () => {
	const dir = await makeAgentDir();
	const lines = Array.from({ length: 100 }, (_, i) => plainLine(i));
	await writeNotes(dir, linesText(lines));
	await mkdir(memoryArchiveDir(dir), { recursive: true });
	// Between the stamps of line 80 and line 81: only lines 81..99 (19 lines) are strictly after.
	await writeFile(path.join(memoryArchiveDir(dir), notesArchiveFileName(new Date(BASE + 80_500))), "old\n");

	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "new-line-count" });
});

test("20 lines newer than the last compaction start it", async () => {
	const dir = await makeAgentDir();
	await writeNotes(dir, linesText(Array.from({ length: 100 }, (_, i) => plainLine(i))));
	await mkdir(memoryArchiveDir(dir), { recursive: true });
	const archiveTime = new Date(BASE + 79_500);
	await writeFile(path.join(memoryArchiveDir(dir), notesArchiveFileName(archiveTime)), "old\n");

	const trigger = await readNotesCompactionTrigger(dir, N);
	expect(trigger.start).toBe(true);
	if (trigger.start) {
		expect(trigger.newLineCount).toBe(20);
		expect(trigger.lastCompactionTime?.getTime()).toBe(archiveTime.getTime());
	}
});

test("a line at ...43.100Z is not newer than an archive named ...43.123Z", async () => {
	const dir = await makeAgentDir();
	const boundary = "2026-12-18T11:40:43.100Z";
	const older = "- 2026-12-18T11:40:42.000Z old body";
	const newerAt = (i: number): string =>
		`- ${new Date(Date.parse("2026-12-18T11:41:00.000Z") + i * 1000).toISOString()} new body`;
	// 79 older lines, the .100Z boundary line, and 20 strictly newer lines: the boundary line must
	// not count, so 20 new lines start; drop one and it is 19 and must not.
	const lines = [older, boundary, ...Array.from({ length: 20 }, (_, i) => newerAt(i))];
	while (lines.length < 100) lines.push(older);
	await writeNotes(dir, linesText(lines));
	await mkdir(memoryArchiveDir(dir), { recursive: true });
	await writeFile(path.join(memoryArchiveDir(dir), "notes-20261218T114043.123Z.md"), "old\n");

	const trigger = await readNotesCompactionTrigger(dir, N);
	expect(trigger.start).toBe(true);
	if (trigger.start) {
		expect(trigger.newLineCount).toBe(20);
		expect(trigger.lastCompactionTime?.toISOString()).toBe("2026-12-18T11:40:43.123Z");
	}

	// Without one strictly-newer line the boundary line alone would make 20 if it counted.
	const short = lines.filter((line) => line !== newerAt(19));
	await writeNotes(dir, linesText(short));
	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "new-line-count" });
});

test("lines without a readable timestamp never count as new", async () => {
	const dir = await makeAgentDir();
	// All timestamps precede the archive time; the only candidates for "new" are the 20 filler lines,
	// which carry no timestamp at all and must not be counted.
	const lines = [...Array.from({ length: 80 }, (_, i) => plainLine(i)), ...Array.from({ length: 20 }, () => "filler")];
	await writeNotes(dir, linesText(lines));
	await mkdir(memoryArchiveDir(dir), { recursive: true });
	await writeFile(path.join(memoryArchiveDir(dir), notesArchiveFileName(new Date(BASE + 90_000))), "old\n");

	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "new-line-count" });
});

test("an archive listing that fails with ENOTDIR stops the start", async () => {
	const dir = await makeAgentDir();
	await writeNotes(dir, linesText(Array.from({ length: 41 }, (_, i) => plainLine(i))));
	await writeFile(memoryArchiveDir(dir), "not a directory\n");

	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "archive-unreadable" });
});

test("an absent or unreadable notes.md stops the start", async () => {
	const dir = await makeAgentDir();
	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "notes-absent" });

	const elsewhere = await makeAgentDir();
	await writeFile(path.join(elsewhere, "target.md"), linesText(Array.from({ length: 41 }, (_, i) => plainLine(i))));
	await mkdir(memoryDir(dir), { recursive: true });
	await symlink(path.join(elsewhere, "target.md"), notesPath(dir));
	expect(await readNotesCompactionTrigger(dir, N)).toEqual({ start: false, reason: "notes-unreadable" });
});

test("parseNotesArchiveTime reads only archive names", async () => {
	expect(parseNotesArchiveTime("notes-20261218T114043.123Z.md")?.toISOString()).toBe("2026-12-18T11:40:43.123Z");
	expect(parseNotesArchiveTime("notes-20261218T114043.123.md")).toBeUndefined();
	expect(parseNotesArchiveTime("notes-20261218T114043Z.md")).toBeUndefined();
	expect(parseNotesArchiveTime("notes-junk.md")).toBeUndefined();
	expect(parseNotesArchiveTime("other-20261218T114043.123Z.md")).toBeUndefined();
	// A syntactically shaped but impossible month is not a compaction time either.
	expect(parseNotesArchiveTime("notes-20261318T114043.123Z.md")).toBeUndefined();
});

// ---------------------------------------------------------------------------
// The archive of the original text (task 2.4)
// ---------------------------------------------------------------------------

test("the archive stores the snapshot text and becomes the last compaction time", async () => {
	const dir = await makeAgentDir();
	const time = new Date("2026-12-18T11:40:43.123Z");
	const result = await createNotesCompactionArchive(dir, "full original\n", time);
	expect(result.ok).toBe(true);
	expect(result.archivePath).toBe(notesArchivePath(dir, time));
	await expect(readFile(result.archivePath, "utf8")).resolves.toBe("full original\n");

	const after = Date.parse("2026-12-18T12:00:00.000Z");
	const lines = Array.from({ length: 100 }, (_, i) => `- ${new Date(after + i * 1000).toISOString()} body ${i}`);
	await writeNotes(dir, linesText(lines));
	const trigger = await readNotesCompactionTrigger(dir, N);
	expect(trigger.start).toBe(true);
	if (trigger.start) {
		expect(trigger.lastCompactionTime?.toISOString()).toBe(time.toISOString());
		expect(trigger.newLineCount).toBe(100);
	}
});

test("an existing archive name is refused and keeps its content", async () => {
	const dir = await makeAgentDir();
	const time = new Date("2026-12-18T11:40:43.123Z");
	await mkdir(memoryArchiveDir(dir), { recursive: true });
	await writeFile(notesArchivePath(dir, time), "keep\n");

	const result = await createNotesCompactionArchive(dir, "text\n", time);
	expect(result.ok).toBe(false);
	await expect(readFile(notesArchivePath(dir, time), "utf8")).resolves.toBe("keep\n");
});

test("a failed archive creation leaves nothing the name scan could adopt", async () => {
	const dir = await makeAgentDir();
	const time = new Date("2026-12-18T11:40:43.123Z");

	const swapped: { tempPath: string } = { tempPath: "" };
	const writeFail = await createNotesCompactionArchive(dir, "text\n", time, swapTempForDirectory(swapped));
	expect(writeFail.ok).toBe(false);
	await rm(swapped.tempPath, { recursive: true, force: true });

	let locked = false;
	let renameFail = { ok: true, archivePath: "" };
	try {
		renameFail = await createNotesCompactionArchive(dir, "text\n", new Date(time.getTime() + 1), async (phase) => {
			if (phase !== "temp-written") return;
			locked = true;
			await chmod(memoryArchiveDir(dir), 0o500);
		});
	} finally {
		if (locked) await chmod(memoryArchiveDir(dir), 0o700);
	}
	expect(renameFail.ok).toBe(false);

	// No intermediate state stands under an archive name, so the next start has no last-compaction
	// time and counts every line (condition b falls back to the whole file).
	const names = await readdir(memoryArchiveDir(dir));
	expect(names.filter((name) => parseNotesArchiveTime(name) !== undefined)).toEqual([]);
	for (const name of await tempLeftovers(memoryArchiveDir(dir))) {
		await rm(path.join(memoryArchiveDir(dir), name), { force: true });
	}
	expect(await tempLeftovers(memoryArchiveDir(dir))).toEqual([]);

	await writeNotes(dir, linesText(Array.from({ length: 41 }, (_, i) => plainLine(i))));
	const trigger = await readNotesCompactionTrigger(dir, N);
	expect(trigger.start).toBe(true);
	if (trigger.start) {
		expect(trigger.lastCompactionTime).toBeUndefined();
		expect(trigger.newLineCount).toBe(41);
	}
});

// ---------------------------------------------------------------------------
// Validating the answered operations (task 2.5)
// ---------------------------------------------------------------------------

const SNAP = [
	plainLine(1, "dup a"), // 1: unnamed
	plainLine(2, "dup b"), // 2: unnamed
	namedLine(3, "build command"), // 3: acme (the legacy-shaped body is read as the name acme)
	namedLine(4, "test command"), // 4: acme
	namedLine(5, "z", "beta"), // 5: beta
	"prior note", // 6: not a note line
	namedLine(7, "deploy"), // 7: acme
];

test("operations naming missing or malformed line numbers fall out; valid ones stay", () => {
	const accepted = selectValidCompactionOperations(
		[
			mergeOp([3, 99], "m"),
			mergeOp([3, 4.5], "m"),
			mergeOp([0, 3], "m"),
			{ op: "merge", lines: ["3", 4], body: "m" },
			{ op: "delete", line: 8, replacedBy: 9 },
			mergeOp([3, 4], "ok"),
		],
		SNAP,
	);
	expect(accepted).toEqual([mergeOp([3, 4], "ok")]);
});

test("non-note lines cannot be operated on", () => {
	expect(selectValidCompactionOperations([mergeOp([1, 6], "m")], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(6, 3)], SNAP)).toEqual([]);
});

test("an invalid delete does not take down a valid merge of the same line, in either order", () => {
	const invalidDelete = deleteOp(1, 7);
	const validMerge = mergeOp([1, 2], "M");
	expect(selectValidCompactionOperations([invalidDelete, validMerge], SNAP)).toEqual([validMerge]);
	expect(selectValidCompactionOperations([validMerge, invalidDelete], SNAP)).toEqual([validMerge]);
});

test("a delete whose replacement is not strictly newer falls out", () => {
	expect(selectValidCompactionOperations([deleteOp(4, 3)], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(3, 3)], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(3, 4)], SNAP)).toEqual([deleteOp(3, 4)]);
});

test("operations crossing names fall out; unnamed lines merge but never delete", () => {
	expect(selectValidCompactionOperations([mergeOp([3, 5], "m")], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([mergeOp([2, 3], "m")], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(3, 5)], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(2, 1)], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([mergeOp([1, 2], "M")], SNAP)).toEqual([mergeOp([1, 2], "M")]);
});

test("the legacy-shaped line carries the name constraints of its bracket", () => {
	// SNAP line 3 reads as name `acme`: a beta replacement cannot delete it, another acme can.
	expect(selectValidCompactionOperations([deleteOp(3, 5)], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([deleteOp(3, 4)], SNAP)).toEqual([deleteOp(3, 4)]);
});

test("a merge body that is blank, multiline, or not a string falls out; valid ones stay", () => {
	const accepted = selectValidCompactionOperations(
		[mergeOp([1, 2], "   "), mergeOp([1, 2], "a\nb"), mergeOp([1, 2], "a\rb"), { op: "merge", lines: [1, 2], body: 7 }, mergeOp([3, 4], "ok")],
		SNAP,
	);
	expect(accepted).toEqual([mergeOp([3, 4], "ok")]);
});

test("a merge needs at least two distinct lines", () => {
	expect(selectValidCompactionOperations([mergeOp([3], "m")], SNAP)).toEqual([]);
	expect(selectValidCompactionOperations([mergeOp([3, 3], "m")], SNAP)).toEqual([]);
});

test("overlapping valid merges: only the first answered one is accepted", () => {
	const accepted = selectValidCompactionOperations([mergeOp([3, 4], "first"), mergeOp([4, 7], "second")], SNAP);
	expect(accepted).toEqual([mergeOp([3, 4], "first")]);
	const reversed = selectValidCompactionOperations([mergeOp([4, 7], "first"), mergeOp([3, 4], "second")], SNAP);
	expect(reversed).toEqual([mergeOp([4, 7], "first")]);
});

test("a delete consumes its replacement line, so a later delete of that line is dropped", () => {
	const accepted = selectValidCompactionOperations([deleteOp(3, 4), deleteOp(4, 7)], SNAP);
	expect(accepted).toEqual([deleteOp(3, 4)]);
});

// ---------------------------------------------------------------------------
// Applying the accepted operations (task 2.6)
// ---------------------------------------------------------------------------

test("a merged line takes the newest source's position, timestamp, and summed count", () => {
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup"), namedLine(5, "dup")];
	const ops = selectValidCompactionOperations([mergeOp([1, 3, 4], "M")], snap);
	expect(applyCompactionOperations(snap, ops)).toEqual([
		plainLine(2, "keep"),
		`- ${stamp(5)} [acme] (×3) M`,
	]);
});

test("a source already carrying (×2) contributes 2 to the count", () => {
	const snap = [`- ${stamp(1)} [acme] (×2) dup`, namedLine(2, "dup")];
	const ops = selectValidCompactionOperations([mergeOp([1, 2], "M")], snap);
	expect(applyCompactionOperations(snap, ops)).toEqual([`- ${stamp(2)} [acme] (×3) M`]);
});

test("an unnamed merged line carries the marker right after the timestamp", () => {
	const snap = [plainLine(1, "dup"), plainLine(2, "dup")];
	const ops = selectValidCompactionOperations([mergeOp([1, 2], "M")], snap);
	expect(applyCompactionOperations(snap, ops)).toEqual([`- ${stamp(2)} (×2) M`]);
});

test("a delete removes only its target line", () => {
	const snap = [namedLine(1, "old"), plainLine(2, "keep"), namedLine(3, "new")];
	const ops = selectValidCompactionOperations([deleteOp(1, 3)], snap);
	expect(applyCompactionOperations(snap, ops)).toEqual([plainLine(2, "keep"), namedLine(3, "new")]);
});

test("carriage returns are gone from every output line", () => {
	const snap = [`- ${stamp(1)} [acme] dup\r`, `- ${stamp(2)} keep\r`, `- ${stamp(3)} [acme] dup\r`];
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);
	expect(applyCompactionOperations(snap, ops)).toEqual(["- 2026-01-01T00:00:02.000Z keep", `- ${stamp(3)} [acme] (×2) M`]);
});

// ---------------------------------------------------------------------------
// The guarded commit (tasks 2.3 and 2.6)
// ---------------------------------------------------------------------------

test("a commit replaces the file and reports the line counts", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), namedLine(2, "other"), namedLine(3, "dup"), plainLine(4, "keep"), namedLine(5, "x")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	const commit = await commitNotesCompaction(dir, snap, ops);
	expect(commit).toEqual({ ok: true, beforeLines: 5, afterLines: 4 });
	await expect(readNotes(dir)).resolves.toBe(
		linesText([namedLine(2, "other"), `- ${stamp(3)} [acme] (×2) M`, plainLine(4, "keep"), namedLine(5, "x")]),
	);
	expect(await readdir(memoryDir(dir))).toEqual(["notes.md"]);
});

test("an append completed before the final re-read survives as the tail surplus", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	await callNote(dir, "early note");
	const commit = await commitNotesCompaction(dir, snap, ops);
	expect(commit.ok).toBe(true);

	const lines = splitNoteLines(await readNotes(dir));
	expect(lines[lines.length - 1]).toContain("[acme] early note");
	expect(lines.slice(0, -1)).toEqual([plainLine(2, "keep"), `- ${stamp(3)} [acme] (×2) M`]);
});

test("an append requested after the final re-read completes after the replace and lands at the end", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	let notePromise: Promise<string> | undefined;
	const failpoint: AtomicRewriteFailpoint = (phase) => {
		if (phase !== "temp-written") return;
		// Inside the queue and after the re-read: this append must wait for the replace, and only
		// then land at the end — its presence after the applied lines proves the order.
		notePromise = callNote(dir, "late note");
	};
	const commit = await commitNotesCompaction(dir, snap, ops, failpoint);
	expect(commit.ok).toBe(true);
	const confirmation = await notePromise;
	expect(confirmation).toContain("notes.md");

	const lines = splitNoteLines(await readNotes(dir));
	expect(lines[lines.length - 1]).toContain("[acme] late note");
	expect(lines.slice(0, -1)).toEqual([plainLine(2, "keep"), `- ${stamp(3)} [acme] (×2) M`]);
});

test("a head that no longer matches the snapshot is not written", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	const edited = linesText([namedLine(1, "changed"), plainLine(2, "keep"), namedLine(3, "dup")]);
	await writeFile(notesPath(dir), edited);

	const commit = await commitNotesCompaction(dir, snap, ops);
	expect(commit.ok).toBe(false);
	await expect(readNotes(dir)).resolves.toBe(edited);
});

test("a vanished operation input line is not written", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	const reduced = linesText([plainLine(2, "keep"), namedLine(3, "dup")]);
	await writeFile(notesPath(dir), reduced);

	const commit = await commitNotesCompaction(dir, snap, ops);
	expect(commit.ok).toBe(false);
	await expect(readNotes(dir)).resolves.toBe(reduced);
});

test("a symlinked notes.md is not written through", async () => {
	const elsewhere = await makeAgentDir();
	const target = path.join(elsewhere, "target.md");
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeFile(target, linesText(snap));
	const dir = await makeAgentDir();
	await mkdir(memoryDir(dir), { recursive: true });
	await symlink(target, notesPath(dir));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	const commit = await commitNotesCompaction(dir, snap, ops);
	expect(commit.ok).toBe(false);
	await expect(readFile(target, "utf8")).resolves.toBe(linesText(snap));
	expect((await lstat(notesPath(dir))).isSymbolicLink()).toBe(true);
});

test("a rewrite whose write or rename fails keeps the original text", async () => {
	const dir = await makeAgentDir();
	const snap = [namedLine(1, "dup"), plainLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(dir, linesText(snap));
	const ops = selectValidCompactionOperations([mergeOp([1, 3], "M")], snap);

	const original = await readNotes(dir);
	const swapped: { tempPath: string } = { tempPath: "" };
	const commit = await commitNotesCompaction(dir, snap, ops, swapTempForDirectory(swapped));
	expect(commit.ok).toBe(false);
	await expect(readNotes(dir)).resolves.toBe(original);
	await rm(swapped.tempPath, { recursive: true, force: true });
});

test("LF and CRLF files compact to the same result", async () => {
	const lfDir = await makeAgentDir();
	const crlfDir = await makeAgentDir();
	const body = [namedLine(1, "dup"), namedLine(2, "keep"), namedLine(3, "dup")];
	await writeNotes(lfDir, linesText(body));
	await writeNotes(crlfDir, `${body.join("\r\n")}\r\n`);

	const snapL = splitNoteLines(await readNotes(lfDir));
	const snapC = splitNoteLines(await readNotes(crlfDir));
	const commitL = await commitNotesCompaction(lfDir, snapL, selectValidCompactionOperations([mergeOp([1, 3], "M")], snapL));
	const commitC = await commitNotesCompaction(crlfDir, snapC, selectValidCompactionOperations([mergeOp([1, 3], "M")], snapC));
	expect(commitL.ok).toBe(true);
	expect(commitC.ok).toBe(true);

	const expected = linesText([namedLine(2, "keep"), `- ${stamp(3)} [acme] (×2) M`]);
	await expect(readNotes(lfDir)).resolves.toBe(expected);
	expect(await readNotes(crlfDir)).toBe(expected);
});
