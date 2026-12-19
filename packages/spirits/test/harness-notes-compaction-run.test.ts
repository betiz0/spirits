/**
 * One compaction run, end to end over the local fake provider, and the line it reports (task 3.4).
 *
 * `harness-notes-compaction-child.test.ts` proves the model call itself; `harness-install` covers the
 * session-start wiring. This file is the middle: `runNotesCompaction` in the order the specification
 * states, the five failure stages it can stop at, and the single line each outcome turns into — with a
 * path or a reason that carries control characters, which is what keeps the line one line (design D8).
 */

import { afterEach, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FakeReply } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import { startFakeProvider } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import {
	notesCompactionNotice,
	runNotesCompaction,
	type NotesCompactionModelResolver,
	type NotesCompactionOutcome,
} from "../src/harness/notes-compaction.ts";
import { memoryArchiveDir, memoryDir, notesPath } from "../src/harness/paths.ts";
import type { ChildModelContext, PiModel } from "../src/types/host.ts";
import { fakeContext, fakeModel, fakeModelRegistry, fakeSessionManager } from "./host/fake-pi.ts";

const PROVIDER = "compat-fake";
const MODEL_ID = "fake-model";

/** The preview line count every fixture here uses — the configured default. */
const PREVIEW_LINES = 20;

/** One second after the fixture's base instant, as the `note()` timestamp form. */
function noteTime(index: number): string {
	return new Date(Date.UTC(2026, 11, 18, 11, 40, 43, 123) + index * 1000).toISOString();
}

/** A note line, unnamed when `name` is absent. */
function noteLine(index: number, body: string, name?: string): string {
	return `- ${noteTime(index)}${name === undefined ? "" : ` [${name}]`} ${body}`;
}

/**
 * A file over the line count that starts a compaction, with the two duplicate lines the answer merges
 * at its head.
 */
function notesFixture(count = PREVIEW_LINES * 2 + 1): string {
	const lines = [
		noteLine(0, "duplicate note", "acme"),
		noteLine(1, "duplicate note", "acme"),
		...Array.from({ length: count - 2 }, (_unused, index) => noteLine(index + 2, `note ${index + 2}`, "acme")),
	];
	return `${lines.join("\n")}\n`;
}

const dirs: string[] = [];

async function tempDir(prefix = "spirits-compaction-run-"): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	dirs.push(dir);
	return dir;
}

afterEach(async () => {
	for (const dir of dirs.splice(0)) {
		// The rename- and archive-failure fixtures leave a directory unwritable, and `rm` needs it writable.
		await chmod(memoryDir(dir), 0o700).catch(() => {});
		await chmod(memoryArchiveDir(dir), 0o700).catch(() => {});
		await rm(dir, { recursive: true, force: true });
	}
});

/** Write `text` to `<agentDir>/memory/notes.md`, returning the original text. */
async function seedNotes(agentDir: string, text: string): Promise<string> {
	await mkdir(memoryDir(agentDir), { recursive: true });
	await writeFile(notesPath(agentDir), text);
	return text;
}

/** An agent dir whose `models.json` / `auth.json` describe the fake provider's model. */
async function agentDirFor(baseUrl: string, prefix = "spirits-compaction-run-"): Promise<string> {
	const agentDir = await tempDir(prefix);
	await writeFile(
		join(agentDir, "models.json"),
		JSON.stringify({
			providers: {
				[PROVIDER]: {
					name: "Compaction fake provider",
					baseUrl: `${baseUrl}/v1`,
					api: "openai-completions",
					models: [
						{
							id: MODEL_ID,
							name: "Fake model",
							reasoning: true,
							input: ["text"],
							contextWindow: 128000,
							maxTokens: 4096,
							cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
						},
					],
				},
			},
		}),
	);
	await writeFile(join(agentDir, "auth.json"), JSON.stringify({ [PROVIDER]: { type: "api_key", key: "fake" } }));
	return agentDir;
}

function physicalModel(baseUrl: string): PiModel {
	return fakeModel(PROVIDER, MODEL_ID, { api: "openai-completions", baseUrl: `${baseUrl}/v1` });
}

/**
 * A context for a resolver that reads nothing from it: the catalog and the branch the real resolution
 * walks are empty here, which is what a stub resolver never touches anyway.
 */
function quietModelContext(): ChildModelContext {
	return fakeContext({
		modelRegistry: fakeModelRegistry({ find: () => undefined, getAvailable: () => [] }),
		sessionManager: fakeSessionManager({ getBranch: () => [] }),
	});
}

/** The resolver every run here gets, short of the routing the wiring file covers. */
function resolverFor(baseUrl: string): NotesCompactionModelResolver {
	return () => ({ model: physicalModel(baseUrl), thinkingLevel: "off" });
}

interface Fixture {
	agentDir: string;
	cwd: string;
	original: string;
	requests(): number;
	outcome: NotesCompactionOutcome;
	notice: ReturnType<typeof notesCompactionNotice>;
}

/**
 * One run against a fake endpoint answering `reply`, with the files and notices it left behind.
 * `reply` absent means the endpoint is never to be reached; `options.failpoint` reaches the commit.
 */
async function runOne(
	options: {
		reply?: FakeReply;
		lines?: number;
		agentDirPrefix?: string;
		resolveChildModel?: NotesCompactionModelResolver;
		/** Makes the commit's own rename fail, the way `shared/regular-file.ts`'s test seam does. */
		failRename?: boolean;
	} = {},
): Promise<Fixture> {
	const provider = startFakeProvider(
		{ name: "unused", arguments: {} },
		{ reply: () => options.reply ?? { kind: "text", text: "[]" } },
	);
	const agentDir = await agentDirFor(provider.baseUrl, options.agentDirPrefix ?? "spirits-compaction-run-");
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const original = await seedNotes(agentDir, notesFixture(options.lines));
		const outcome = await runNotesCompaction({
			agentDir,
			previewLines: PREVIEW_LINES,
			cwd,
			model: physicalModel(provider.baseUrl),
			modelContext: quietModelContext(),
			resolveChildModel: options.resolveChildModel ?? resolverFor(provider.baseUrl),
			...(options.failRename === true
				? {
						// Taking the write away from the rename leaves `notes.md` exactly as it was.
						rewriteFailpoint: async (phase: string) => {
							if (phase === "temp-written") await chmod(memoryDir(agentDir), 0o500);
						},
					}
				: {}),
		});
		return {
			agentDir,
			cwd,
			original,
			requests: () => provider.requests.length,
			outcome,
			notice: notesCompactionNotice(outcome),
		};
	} finally {
		provider.stop();
	}
}

const MERGE_ANSWER = 'Decided:\n[{"op":"merge","lines":[1,2],"body":"duplicate note"}]';

// ---------------------------------------------------------------------------
// The success line (spec 成功を 1 行で知らせる)
// ---------------------------------------------------------------------------

test("a successful compaction rewrites the file and reports the change and the archive", async () => {
	const run = await runOne({ reply: { kind: "text", text: MERGE_ANSWER } });
	expect(run.outcome).toMatchObject({ kind: "compacted", beforeLines: 41, afterLines: 40 });
	const notice = run.notice;
	if (notice === undefined) throw new Error("a compaction that ran has a notice");
	expect(notice.level).toBe("info");
	expect(notice.message).toContain("41 行 → 40 行");
	expect(notice.message).toContain("archive");
	// The original text is stored whole, and the rewritten file lost the merged duplicate only.
	const archives = await readdir(memoryArchiveDir(run.agentDir));
	expect(archives).toHaveLength(1);
	expect(await readFile(join(memoryArchiveDir(run.agentDir), archives[0] as string), "utf8")).toBe(run.original);
	const rewritten = await readFile(notesPath(run.agentDir), "utf8");
	expect(rewritten.split("\n")).toHaveLength(41); // 40 lines plus the trailing newline
	expect(rewritten).toContain("(×2) duplicate note");
	expect(rewritten.match(/duplicate note/gu)).toHaveLength(1);
});

test("an archive path with a control character still reports one line", async () => {
	// The agent directory itself carries the escape, so every path in the notice does.
	const run = await runOne({ reply: { kind: "text", text: MERGE_ANSWER }, agentDirPrefix: "spirits\x1b-run-" });
	const notice = run.notice;
	if (notice === undefined) throw new Error("a compaction that ran has a notice");
	expect(notice.message.split("\n")).toHaveLength(1);
	expect(notice.message).not.toContain("\x1b");
	expect(notice.message).toContain("\\x1b");
});

// ---------------------------------------------------------------------------
// The five failure stages (spec 失敗を 1 行で知らせる)
// ---------------------------------------------------------------------------

test("an archive that cannot be written fails before the model and keeps the file", async () => {
	const provider = startFakeProvider({ name: "unused", arguments: {} }, { reply: () => ({ kind: "text", text: "[]" }) });
	const agentDir = await tempDir();
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const original = await seedNotes(agentDir, notesFixture());
		// The archive directory exists but takes no file, so the original text cannot be stored.
		await mkdir(memoryArchiveDir(agentDir), { recursive: true });
		await chmod(memoryArchiveDir(agentDir), 0o500);
		const outcome = await runNotesCompaction({
			agentDir,
			previewLines: PREVIEW_LINES,
			cwd,
			model: physicalModel(provider.baseUrl),
			modelContext: quietModelContext(),
			resolveChildModel: resolverFor(provider.baseUrl),
		});
		expect(outcome).toMatchObject({ kind: "failed", stage: "archive" });
		expect(provider.requests).toHaveLength(0);
		expect(await readFile(notesPath(agentDir), "utf8")).toBe(original);
		const notice = notesCompactionNotice(outcome);
		if (notice === undefined) throw new Error("a failure is always shown");
		expect(notice.level).toBe("warning");
		expect(notice.message).toContain("archive");
		expect(notice.message.split("\n")).toHaveLength(1);
	} finally {
		provider.stop();
	}
});

test("a selection that resolves to no model fails before the model and keeps the file", async () => {
	const run = await runOne({
		resolveChildModel: () => {
			throw new Error(`spirits/auto has no child model:\nno usable target\x1b`);
		},
	});
	expect(run.outcome).toMatchObject({ kind: "failed", stage: "model-resolution" });
	expect(run.requests()).toBe(0);
	expect(await readFile(notesPath(run.agentDir), "utf8")).toBe(run.original);
	const notice = run.notice;
	if (notice === undefined) throw new Error("a failure is always shown");
	// The reason itself holds a newline and an escape: the notice stays one line and shows them escaped.
	expect(notice.message.split("\n")).toHaveLength(1);
	expect(notice.message).toContain("\\x0a");
	expect(notice.message).toContain("\\x1b");
});

test("a provider that refuses the call fails and keeps the file", async () => {
	const refusing = Bun.serve({
		port: 0,
		fetch() {
			return new Response(JSON.stringify({ error: { message: "provider refused" } }), {
				status: 400,
				headers: { "content-type": "application/json" },
			});
		},
	});
	const endpointUrl = `http://127.0.0.1:${refusing.port}`;
	const agentDir = await tempDir();
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const original = await seedNotes(agentDir, notesFixture());
		const outcome = await runNotesCompaction({
			agentDir,
			previewLines: PREVIEW_LINES,
			cwd,
			model: physicalModel(endpointUrl),
			modelContext: quietModelContext(),
			resolveChildModel: () => ({ model: physicalModel(endpointUrl) }),
		});
		expect(outcome).toMatchObject({ kind: "failed", stage: "model-call" });
		expect(await readFile(notesPath(agentDir), "utf8")).toBe(original);
		const notice = notesCompactionNotice(outcome);
		if (notice === undefined) throw new Error("a failure is always shown");
		expect(notice.level).toBe("warning");
		expect(notice.message.split("\n")).toHaveLength(1);
	} finally {
		refusing.stop();
	}
});

test("an answer that is not the operation array fails, keeps the file, and is not retried next start", async () => {
	const provider = startFakeProvider(
		{ name: "unused", arguments: {} },
		{ reply: () => ({ kind: "text", text: "I see nothing worth changing here." }) },
	);
	const agentDir = await agentDirFor(provider.baseUrl);
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const original = await seedNotes(agentDir, notesFixture());
		const model = physicalModel(provider.baseUrl);
		const options = {
			agentDir,
			previewLines: PREVIEW_LINES,
			cwd,
			model,
			modelContext: quietModelContext(),
			resolveChildModel: () => ({ model }),
		};
		const first = await runNotesCompaction(options);
		expect(first).toMatchObject({ kind: "failed", stage: "answer" });
		expect(await readFile(notesPath(agentDir), "utf8")).toBe(original);
		expect(notesCompactionNotice(first)?.message).toContain("operation array");

		// The archive of the failed attempt is now the last compaction time, so the next start holds no
		// new-enough lines and the model is not called again (spec 失敗しても直ちに再試行しない).
		const second = await runNotesCompaction(options);
		expect(second).toEqual({ kind: "skipped" });
		expect(provider.requests).toHaveLength(1);
	} finally {
		provider.stop();
	}
});

test("a rewrite that cannot rename keeps the file byte-identical and fails", async () => {
	const run = await runOne({ reply: { kind: "text", text: MERGE_ANSWER }, failRename: true });
	expect(run.outcome).toMatchObject({ kind: "failed", stage: "rewrite" });
	expect(await readFile(notesPath(run.agentDir), "utf8")).toBe(run.original);
	expect(notesCompactionNotice(run.outcome)?.level).toBe("warning");
});

// ---------------------------------------------------------------------------
// A start that never began is not a failure (spec 条件を満たさない開始)
// ---------------------------------------------------------------------------

test("a file under the trigger is skipped and shown as nothing", async () => {
	const provider = startFakeProvider({ name: "unused", arguments: {} }, { reply: () => ({ kind: "text", text: "[]" }) });
	const agentDir = await tempDir();
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const original = await seedNotes(agentDir, notesFixture(PREVIEW_LINES * 2));
		const outcome = await runNotesCompaction({
			agentDir,
			previewLines: PREVIEW_LINES,
			cwd,
			model: physicalModel(provider.baseUrl),
			modelContext: quietModelContext(),
			resolveChildModel: resolverFor(provider.baseUrl),
		});
		expect(outcome).toEqual({ kind: "skipped" });
		expect(notesCompactionNotice(outcome)).toBeUndefined();
		expect(provider.requests).toHaveLength(0);
		expect(await readFile(notesPath(agentDir), "utf8")).toBe(original);
		expect(await stat(memoryArchiveDir(agentDir)).then(() => true).catch(() => false)).toBe(false);
	} finally {
		provider.stop();
	}
});
