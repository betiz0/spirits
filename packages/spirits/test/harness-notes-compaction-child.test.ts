/**
 * The model layer of the `notes.md` compaction: the prompt it builds, the answer it reads, and the
 * child session that carries them (task 3.1, design D1 and D6).
 *
 * The child is the published SDK's `createAgentSession` with no seam under it, so these tests drive it
 * the way the product runs it: a model declared in the temp agent dir's `models.json` and keyed in its
 * `auth.json`, pointed at the local fake provider. The fake provider is the only "model" here; no real
 * credentials and no external endpoint are involved.
 */

import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FakeReply } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import { startFakeProvider } from "../../../scripts/managed-pi-compat/fake-provider.ts";
import {
	buildNotesCompactionPrompt,
	parseNotesCompactionAnswer,
	requestNotesCompactionChild,
	type NotesCompactionChildAnswer,
} from "../src/harness/notes-compaction.ts";
import type { PiModel } from "../src/types/host.ts";
import { fakeModel } from "./host/fake-pi.ts";

/** The provider id the temp agent dir declares, and the one model it holds. */
const PROVIDER = "compat-fake";
const MODEL_ID = "fake-model";

/** A model record for that provider, pointed at one running fake endpoint. */
function physicalModel(baseUrl: string): PiModel {
	return fakeModel(PROVIDER, MODEL_ID, { api: "openai-completions", baseUrl: `${baseUrl}/v1` });
}

const dirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	dirs.push(dir);
	return dir;
}

afterEach(async () => {
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/**
 * An agent dir whose `models.json` and `auth.json` describe one fake-provider model, so the
 * credential lookup the child session does on its own finds it.
 */
async function agentDirFor(baseUrl: string): Promise<string> {
	const agentDir = await tempDir("spirits-compaction-child-");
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

/** One child run against a fake endpoint that answers `reply`, with the request bodies it saw. */
async function ask(
	reply: FakeReply,
	extra: { thinkingLevel?: "high" } = {},
): Promise<{ answer: NotesCompactionChildAnswer; requests: unknown[] }> {
	const provider = startFakeProvider({ name: "unused", arguments: {} }, { reply: () => reply });
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const agentDir = await agentDirFor(provider.baseUrl);
		const result = await requestNotesCompactionChild({
			prompt: "Decide the operations.",
			cwd,
			agentDir,
			model: physicalModel(provider.baseUrl),
			...(extra.thinkingLevel !== undefined ? { thinkingLevel: extra.thinkingLevel } : {}),
		});
		return { answer: result, requests: provider.requests.map((request) => request.body) };
	} finally {
		provider.stop();
	}
}

/** An endpoint that answers every request the way a refusing provider does. */
function failingEndpoint(): { baseUrl: string; stop(): void } {
	const server = Bun.serve({
		port: 0,
		fetch() {
			return new Response(JSON.stringify({ error: { message: "provider refused" } }), {
				status: 400,
				headers: { "content-type": "application/json" },
			});
		},
	});
	return { baseUrl: `http://127.0.0.1:${server.port}`, stop: () => server.stop() };
}

// ---------------------------------------------------------------------------
// The prompt (spec 整理の操作をモデルに求める)
// ---------------------------------------------------------------------------

const SNAPSHOT = [
	"- 2026-12-18T11:40:43.100Z [acme] build requires bun 1.4.2",
	"- 2026-12-18T11:40:44.100Z [acme] build requires bun 1.4.2",
	"- 2026-12-18T11:40:45.100Z unnamed note",
];

test("the prompt numbers every snapshot line in order", () => {
	const prompt = buildNotesCompactionPrompt(SNAPSHOT);
	SNAPSHOT.forEach((line, index) => {
		expect(prompt).toContain(`${index + 1}. ${line}`);
	});
});

test("the prompt is English and names the two operations and their JSON form", () => {
	const prompt = buildNotesCompactionPrompt(SNAPSHOT);
	expect(prompt).toContain('{"op":"merge","lines":');
	expect(prompt).toContain('{"op":"delete","line":');
	expect(prompt).toContain("same language as the lines it combines");
	// The rules the validation enforces, stated where the model can read them.
	expect(prompt).toContain("at most one operation");
	expect(prompt).toContain("never deleted");
});

test("a CRLF snapshot reaches the prompt without its carriage return", () => {
	const prompt = buildNotesCompactionPrompt([`${SNAPSHOT[0] as string}\r`]);
	expect(prompt.endsWith(`1. ${SNAPSHOT[0] as string}`)).toBe(true);
	expect(prompt).not.toContain("\r");
});

// ---------------------------------------------------------------------------
// The answer (design D6: the first `[` to its matching `]`)
// ---------------------------------------------------------------------------

test("an array wrapped in prose reads", () => {
	const answer = parseNotesCompactionAnswer('Sure.\n[{"op":"delete","line":1,"replacedBy":2}]\nThat is all.');
	expect(answer).toEqual([{ op: "delete", line: 1, replacedBy: 2 }]);
});

test("a bracket inside a body does not end the array", () => {
	const answer = parseNotesCompactionAnswer('[{"op":"merge","lines":[1,2],"body":"see [docs] here"}]');
	expect(answer).toEqual([{ op: "merge", lines: [1, 2], body: "see [docs] here" }]);
});

test("an escaped quote inside a body does not end the string", () => {
	const answer = parseNotesCompactionAnswer('[{"op":"merge","lines":[1,2],"body":"a \\" quoted ] body"}] tail');
	expect(answer).toEqual([{ op: "merge", lines: [1, 2], body: 'a " quoted ] body' }]);
});

test("an empty array reads as no operations", () => {
	expect(parseNotesCompactionAnswer("[]")).toEqual([]);
});

test("text with no array, and an object alone, read as nothing", () => {
	expect(parseNotesCompactionAnswer("nothing is worth compacting")).toBeUndefined();
	expect(parseNotesCompactionAnswer('{"op":"delete","line":1,"replacedBy":2}')).toBeUndefined();
});

test("an unterminated or malformed array reads as nothing", () => {
	expect(parseNotesCompactionAnswer('[{"op":"delete","line":1,')).toBeUndefined();
	expect(parseNotesCompactionAnswer('[oops]')).toBeUndefined();
});

// ---------------------------------------------------------------------------
// The child session (design D1: the published SDK, no tools, restricted loader)
// ---------------------------------------------------------------------------

test("the child answers and its text reads as the operation array", async () => {
	const { answer, requests } = await ask({
		kind: "text",
		text: 'Here:\n[{"op":"merge","lines":[1,2],"body":"build requires bun 1.4.2"}]',
	});
	expect(answer.ok).toBe(true);
	if (!answer.ok) throw new Error(answer.error);
	expect(requests).toHaveLength(1);
	expect(parseNotesCompactionAnswer(answer.text)).toEqual([
		{ op: "merge", lines: [1, 2], body: "build requires bun 1.4.2" },
	]);
	// One request, on the model the session was handed.
	expect((requests[0] as { model?: string }).model).toBe(MODEL_ID);
});

test("the child runs with no tools", async () => {
	const { requests } = await ask({ kind: "text", text: "[]" });
	const body = requests[0] as { tools?: unknown };
	expect(body.tools).toBeUndefined();
});

test("the child runs at the thinking level it was given", async () => {
	const { requests } = await ask({ kind: "text", text: "[]" }, { thinkingLevel: "high" });
	const body = requests[0] as { reasoning_effort?: string };
	expect(body.reasoning_effort).toBe("high");
});

test("a provider that refuses the request is a failed answer, not a throw", async () => {
	const endpoint = failingEndpoint();
	const cwd = await tempDir("spirits-compaction-cwd-");
	try {
		const agentDir = await agentDirFor(endpoint.baseUrl);
		const result = await requestNotesCompactionChild({
			prompt: "Decide the operations.",
			cwd,
			agentDir,
			model: physicalModel(endpoint.baseUrl),
		});
		expect(result.ok).toBe(false);
		if (result.ok) throw new Error("expected a failure");
		expect(result.error).toContain("400");
	} finally {
		endpoint.stop();
	}
});

test("a model the runtime cannot reach is a failed answer, not a throw", async () => {
	// No endpoint here: nothing in this agent dir defines the provider, so the call has no credential to
	// make and no answer to read. The host retries a call it cannot make, so this one is slower than the
	// rest, which is why it is the only call-failure fixture of its kind.
	const cwd = await tempDir("spirits-compaction-cwd-");
	const agentDir = await tempDir("spirits-compaction-agent-");
	const result = await requestNotesCompactionChild({
		prompt: "Decide the operations.",
		cwd,
		agentDir,
		model: fakeModel("no-such-provider", "no-such-model"),
	});
	expect(result.ok).toBe(false);
}, 30000);
