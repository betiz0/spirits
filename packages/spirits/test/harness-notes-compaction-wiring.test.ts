/**
 * The `session_start` wiring of the automatic `notes.md` compaction (tasks 3.2 and 3.3).
 *
 * `registerContinualHarness` is driven through the fake host with the resolution the entry point
 * injects, and the model behind it is the local fake provider: a request the session never meant to
 * make is visible here as a request the endpoint never received. What the compaction does with an
 * answer is the subject of `harness-notes-compaction-run.test.ts`, so the answers here are the trivial
 * `[]` unless a test needs a failure.
 */

import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext, SessionStartEvent } from "@earendil-works/pi-coding-agent";
import type { FakeReply } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import { startFakeProvider } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import type { RoutingSettings } from "../src/config.ts";
import { registerContinualHarness } from "../src/harness/install.ts";
import type { NotesCompactionModelResolver } from "../src/harness/notes-compaction.ts";
import { memoryArchiveDir, memoryDir, notesPath } from "../src/harness/paths.ts";
import { createChildModelResolver } from "../src/routing/child.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import type { ExtensionMode, PiModel, SessionStartReason, ThinkingLevel } from "../src/types/host.ts";
import { asExtensionApi, fakeModel } from "./host/fake-pi.ts";
import { AUTO_SELECTION, fakeCatalog } from "./routing/fake-pi.ts";

const PROVIDER = "compat-fake";
const MODEL_ID = "fake-model";
const PREVIEW_LINES = 20;

/** The settings the injected resolution reads: the fake provider is the default model. */
const SETTINGS: RoutingSettings = {
	defaultProvider: PROVIDER,
	defaultModelId: MODEL_ID,
};

function physicalModel(baseUrl: string): PiModel {
	return fakeModel(PROVIDER, MODEL_ID, { api: "openai-completions", baseUrl: `${baseUrl}/v1` });
}

/** A `notes.md` over the line count that starts a compaction. */
function notesFixture(count = PREVIEW_LINES * 2 + 1): string {
	const lines = Array.from({ length: count }, (_unused, index) => {
		const time = new Date(Date.UTC(2026, 11, 18, 11, 40, 43, 123) + index * 1000).toISOString();
		return `- ${time} [acme] note ${index + 1}`;
	});
	return `${lines.join("\n")}\n`;
}

const dirs: string[] = [];

/** Every endpoint this file started. An endpoint left running holds the run's process open. */
const endpoints: Array<{ stop(): void }> = [];

async function tempDir(prefix: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	dirs.push(dir);
	return dir;
}

/** One fake endpoint, registered so `afterEach` always closes it. */
function endpoint(reply: () => FakeReply): ReturnType<typeof startFakeProvider> {
	const provider = startFakeProvider({ name: "unused", arguments: {} }, { reply });
	endpoints.push(provider);
	return provider;
}

afterEach(async () => {
	for (const server of endpoints.splice(0)) server.stop();
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** An agent dir with the compaction's `notes.md` and the credentials of the fake provider. */
async function agentDirWithNotes(baseUrl: string, text: string): Promise<string> {
	const agentDir = await tempDir("spirits-compaction-wiring-");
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
	await mkdir(memoryDir(agentDir), { recursive: true });
	await writeFile(notesPath(agentDir), text);
	return agentDir;
}

/** The fake host: it keeps the `session_start` handlers and nothing else that matters here. */
class StartPi {
	readonly handlers: Array<(event: SessionStartEvent, ctx: ExtensionContext) => unknown> = [];
	registerTool(_tool: unknown): void {}
	appendEntry(_type: string, _data?: unknown): void {}
	registerVirtualModel(): void {}
	registerModelRoles(): void {}
	registerCommand(): void {}
	registerShortcut(_key: string, _options: unknown): void {}
	getCommands(): never[] {
		return [];
	}
	getSettings(): Record<string, never> {
		return {};
	}
	async setModel(): Promise<boolean> {
		return true;
	}
	getThinkingLevel(): ThinkingLevel {
		return "off";
	}
	setThinkingLevel(): void {}
	on(event: string, handler: unknown): () => void {
		if (event === "session_start") {
			this.handlers.push(handler as (event: SessionStartEvent, ctx: ExtensionContext) => unknown);
		}
		return () => {};
	}
}

type Notifications = Array<{ message: string; type: "info" | "warning" | "error" | undefined }>;

/** A context on a session that selected `model`, with the notices the test reads. */
function sessionContext(options: {
	baseUrl: string;
	cwd: string;
	model?: PiModel;
	mode?: ExtensionMode;
	available?: readonly PiModel[];
}): { ctx: ExtensionContext; notifications: Notifications } {
	const built = fakeCatalog({
		model: options.model ?? physicalModel(options.baseUrl),
		available: options.available ?? [physicalModel(options.baseUrl)],
		authedProviders: [PROVIDER],
		branch: [],
		...(options.mode === undefined ? {} : { mode: options.mode }),
	});
	return { ctx: { ...built.ctx, cwd: options.cwd } as ExtensionContext, notifications: built.notifications };
}

interface Harness {
	pi: StartPi;
	agentDir: string;
	cwd: string;
	original: string;
	notifications: Notifications;
	ctx: ExtensionContext;
	requestCount(): number;
	requestedModels(): string[];
	/** Run every registered start handler, and return how long the host's `await` took. */
	fire(reason: SessionStartReason, ctx?: ExtensionContext): Promise<number>;
}

/**
 * One wired harness: a fake provider answering `reply`, a `notes.md` of `lines` lines, and the
 * routing resolution the entry point injects.
 */
async function wired(
	options: {
		reply?: FakeReply;
		lines?: number;
		model?: PiModel;
		mode?: ExtensionMode;
		available?: readonly PiModel[];
		resolveChildModel?: NotesCompactionModelResolver;
	} = {},
): Promise<Harness> {
	const provider = endpoint(() => options.reply ?? { kind: "text", text: "[]" });
	const cwd = await tempDir("spirits-compaction-cwd-");
	const text = notesFixture(options.lines);
	const agentDir = await agentDirWithNotes(provider.baseUrl, text);
	const { ctx, notifications } = sessionContext({
		baseUrl: provider.baseUrl,
		cwd,
		...(options.model === undefined ? {} : { model: options.model }),
		...(options.mode === undefined ? {} : { mode: options.mode }),
		...(options.available === undefined ? {} : { available: options.available }),
	});
	const pi = new StartPi();
	registerContinualHarness(asExtensionApi(pi), {
		agentDir,
		env: {},
		resolveChildModel:
			options.resolveChildModel ??
			createChildModelResolver({ phase: createRoutingPhase({ listCommands: () => [] }), readSettings: () => SETTINGS }),
	});
	return {
		pi,
		agentDir,
		cwd,
		original: text,
		notifications,
		ctx,
		requestCount: () => provider.requests.length,
		requestedModels: () =>
			provider.requests.map((request) => (request.body as { model?: string }).model ?? ""),
		fire: async (reason, fireCtx) => {
			const started = Date.now();
			for (const handler of pi.handlers) {
				await handler({ type: "session_start", reason }, fireCtx ?? ctx);
			}
			return Date.now() - started;
		},
	};
}

/** Wait for the background compaction to report something, which is how these tests end. */
async function waitNotified(harness: Harness, timeoutMs = 8000): Promise<boolean> {
	const until = Date.now() + timeoutMs;
	while (Date.now() < until) {
		if (harness.notifications.length > 0) return true;
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	return harness.notifications.length > 0;
}

// ---------------------------------------------------------------------------
// Which starts compact (spec 起動条件, design D5)
// ---------------------------------------------------------------------------

const NON_COMPACTING_STARTS: Array<[ExtensionMode, SessionStartReason]> = [
	["print", "startup"],
	["json", "startup"],
	["rpc", "startup"],
	["tui", "reload"],
	["tui", "resume"],
	["tui", "fork"],
];

for (const [mode, reason] of NON_COMPACTING_STARTS) {
	test(`a ${mode} ${reason} start calls no model and leaves the file alone`, async () => {
		const harness = await wired({ mode });
		await harness.fire(reason);
		expect(harness.requestCount()).toBe(0);
		expect(await readFile(notesPath(harness.agentDir), "utf8")).toBe(harness.original);
		expect(harness.notifications).toHaveLength(0);
	});
}

test("a session with no model calls no model and leaves the file alone", async () => {
	const harness = await wired({});
	const ctx = { ...harness.ctx, model: undefined } as ExtensionContext;
	await harness.fire("startup", ctx);
	expect(harness.requestCount()).toBe(0);
	expect(await readFile(notesPath(harness.agentDir), "utf8")).toBe(harness.original);
});

test("a notes.md at twice the preview lines calls no model", async () => {
	const harness = await wired({ lines: PREVIEW_LINES * 2 });
	await harness.fire("startup");
	expect(harness.requestCount()).toBe(0);
	expect(await readFile(notesPath(harness.agentDir), "utf8")).toBe(harness.original);
});

for (const reason of ["startup", "new"] as const) {
	test(`a tui ${reason} start over the line count compacts`, async () => {
		const harness = await wired({ reply: { kind: "text", text: "[]" } });
		await harness.fire(reason);
		expect(await waitNotified(harness)).toBe(true);
		expect(harness.requestCount()).toBe(1);
		expect(harness.notifications[0]?.type).toBe("info");
		expect(harness.notifications[0]?.message).toContain("41 行 → 41 行");
		// The original text is archived, and the rewritten file holds the same 41 lines: the answer asked
		// for no operation.
		expect(await readdir(memoryArchiveDir(harness.agentDir))).toHaveLength(1);
		expect(await readFile(notesPath(harness.agentDir), "utf8")).toBe(harness.original);
	});
}

test("the start handler returns before the compaction it began has finished", async () => {
	// The endpoint holds its answer for 400ms, so a handler that waited would take at least that long.
	const harness = await wired({ reply: { kind: "text", text: "[]", delayMs: 400 } });
	const elapsed = await harness.fire("startup");
	expect(elapsed).toBeLessThan(300);
	// The handler is back before the background job has even stored the original text, and nothing has
	// been reported yet.
	expect(await readdir(memoryArchiveDir(harness.agentDir)).catch(() => undefined)).toBeUndefined();
	expect(harness.notifications).toHaveLength(0);
	expect(await waitNotified(harness)).toBe(true);
	expect(await readdir(memoryArchiveDir(harness.agentDir))).toHaveLength(1);
});

test("a second start while a compaction runs does not begin another one", async () => {
	const harness = await wired({ reply: { kind: "text", text: "[]", delayMs: 300 } });
	await harness.fire("startup");
	await harness.fire("new");
	expect(await waitNotified(harness)).toBe(true);
	// Let a second child get as far as a request if one were ever started.
	await new Promise((resolve) => setTimeout(resolve, 400));
	expect(harness.requestCount()).toBe(1);
});

// ---------------------------------------------------------------------------
// The model the compaction child gets (spec 物理モデルのセッション / 仮想モデルのセッション)
// ---------------------------------------------------------------------------

test("a physical selection reaches the child unchanged", async () => {
	const harness = await wired({ reply: { kind: "text", text: "[]" } });
	await harness.fire("startup");
	expect(await waitNotified(harness)).toBe(true);
	expect(harness.requestedModels()).toEqual([MODEL_ID]);
});

test("a spirits/auto session compacts on the model the injected resolution picks", async () => {
	const resolveChildModel = createChildModelResolver({
		phase: createRoutingPhase({ listCommands: () => [] }),
		readSettings: () => SETTINGS,
	});
	const harness = await wired({ reply: { kind: "text", text: "[]" }, model: AUTO_SELECTION, resolveChildModel });
	// The same resolver, called the way the rlm host function calls it, is the expectation.
	const expected = resolveChildModel(AUTO_SELECTION, harness.ctx);
	expect(expected.model.id).toBe(MODEL_ID);

	await harness.fire("startup");
	expect(await waitNotified(harness)).toBe(true);
	// The request names the physical model, never the virtual selection.
	expect(harness.requestedModels()).toEqual([expected.model.id]);
});

test("a selection that resolves to nothing calls no model and leaves the file alone", async () => {
	const harness = await wired({
		resolveChildModel: () => {
			throw new Error("spirits/auto has no child model");
		},
	});
	await harness.fire("startup");
	expect(await waitNotified(harness)).toBe(true);
	expect(harness.requestCount()).toBe(0);
	expect(await readFile(notesPath(harness.agentDir), "utf8")).toBe(harness.original);
	expect(harness.notifications[0]?.type).toBe("warning");
});
