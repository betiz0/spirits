import { expect, test } from "bun:test";
import { asExtensionApi, fakeBeforeAgentStartEvent, fakeContextWithSystemEvent, fakeSystemPromptOptions, systemMessage, userMessage } from "./host/fake-pi.ts";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AgentSettledEvent, BeforeAgentStartEvent, BeforeAgentStartEventResult, ContextEventResult, ContextWithSystemEvent, ExtensionAPI, ExtensionHandler, InputEvent, InputEventResult, ResourcesDiscoverEvent, ResourcesDiscoverResult, SessionStartEvent, SessionTreeEvent, SlashCommandInfo, ToolDefinition } from "@earendil-works/pi-coding-agent";
import type { AgentMessage, ThinkingLevel } from "../src/types/host.ts";
import type { TSchema } from "typebox";
import { SETTINGS_FILE_NAME } from "../src/constants.ts";
import { registerContinualHarness } from "../src/harness/install.ts";
import { memoryDir, notesPath, promptOverridePath } from "../src/harness/paths.ts";
import { makeScope, makeToolContext, type RecordedShortcut } from "./support.ts";

class FakePi {
	readonly tools: ToolDefinition[] = [];
	readonly entries: Array<{ customType: string; data: unknown }> = [];
	/** Shortcuts registered through `registerShortcut()`, keyed by the key id as registered. */
	readonly shortcuts = new Map<string, RecordedShortcut>();
	readonly handlers: Array<ExtensionHandler<BeforeAgentStartEvent, BeforeAgentStartEventResult>> = [];
	readonly sessionHandlers: Array<ExtensionHandler<SessionStartEvent>> = [];
	readonly treeHandlers: Array<ExtensionHandler<SessionTreeEvent>> = [];
	readonly contextHandlers: Array<ExtensionHandler<ContextWithSystemEvent, ContextEventResult>> = [];

	registerTool<TParams extends TSchema = TSchema, TDetails = unknown, TState = unknown>(
		tool: ToolDefinition<TParams, TDetails, TState>,
	): void {
		this.tools.push(tool as ToolDefinition);
	}

	appendEntry<T = unknown>(customType: string, data?: T): void {
		this.entries.push({ customType, data });
	}

	getSettings(): Record<string, never> {
		return {};
	}

	registerVirtualModel(): void {}

	unregisterVirtualModel(): void {}

	registerModelRoles(): void {}

	registerCommand(): void {}

	getCommands(): SlashCommandInfo[] {
		return [];
	}

	registerShortcut(shortcut: string, options: RecordedShortcut): void {
		this.shortcuts.set(shortcut, options);
	}

	async setModel(): Promise<boolean> {
		return true;
	}

	getThinkingLevel(): ThinkingLevel {
		return "off";
	}

	setThinkingLevel(): void {}

	on(
		event: "before_agent_start",
		handler: ExtensionHandler<BeforeAgentStartEvent, BeforeAgentStartEventResult>,
	): () => void;
	on(event: "session_start", handler: ExtensionHandler<SessionStartEvent>): () => void;
	on(event: "context_with_system", handler: ExtensionHandler<ContextWithSystemEvent, ContextEventResult>): () => void;
	on(event: "session_tree", handler: ExtensionHandler<SessionTreeEvent>): () => void;
	on(
		event: "resources_discover",
		handler: ExtensionHandler<ResourcesDiscoverEvent, ResourcesDiscoverResult>,
	): () => void;
	on(event: "input", handler: ExtensionHandler<InputEvent, InputEventResult>): () => void;
	on(event: "agent_settled", handler: ExtensionHandler<AgentSettledEvent>): () => void;
	on(event: string, handler: unknown): () => void;
	on(event: string, handler: unknown): () => void {
		if (event === "session_start") {
			this.sessionHandlers.push(handler as ExtensionHandler<SessionStartEvent>);
		} else if (event === "context_with_system") {
			this.contextHandlers.push(handler as ExtensionHandler<ContextWithSystemEvent, ContextEventResult>);
		} else if (event === "session_tree") {
			this.treeHandlers.push(handler as ExtensionHandler<SessionTreeEvent>);
		} else if (event === "before_agent_start") {
			this.handlers.push(handler as ExtensionHandler<BeforeAgentStartEvent, BeforeAgentStartEventResult>);
		}
		return () => {};
	}
}

async function makeAgentDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "spirits-install-"));
}

async function writeMemoryFile(agentDir: string, name: string, content: string): Promise<void> {
	const dir = memoryDir(agentDir);
	await mkdir(dir, { recursive: true });
	await writeFile(path.join(dir, name), content);
}

function makeEvent(): BeforeAgentStartEvent {
	return fakeBeforeAgentStartEvent({
		prompt: "hello",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {} }),
	});
}

async function fire(pi: FakePi, event: BeforeAgentStartEvent): Promise<void> {
	for (const handler of pi.handlers) {
		await handler(event, makeToolContext());
	}
}

/** The first `context_with_system` result, or undefined when no handler answered. */
async function fireContextWithSystem(
	pi: FakePi,
	messages: AgentMessage[],
): Promise<ContextEventResult | undefined> {
	const event = fakeContextWithSystemEvent(messages);
	for (const handler of pi.contextHandlers) {
		const result = await handler(event, makeToolContext());
		if (result !== undefined) return result;
	}
	return undefined;
}

/** The body of a message, or undefined when the message carries none. */
function contentOf(message: AgentMessage): unknown {
	return "content" in message ? message.content : undefined;
}

const OUTPUT_LANGUAGE_SECTION_KEY = "spirits_output_language";

// spec `output-language / 出力言語の節を足す条件` and `出力言語の節の中身`: a resolved language gets
// exactly one section, and that section is the five lines of design D3 and nothing else.
test("before_agent_start adds one output language section for a resolved language", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {}, outputLanguage: "ja_JP" });
	const event = makeEvent();
	await fire(pi, event);

	const section = event.systemPromptOptions.sections[OUTPUT_LANGUAGE_SECTION_KEY];
	expect(section).toBeDefined();
	expect((section ?? "").split("\n")).toEqual([
		"Output language: Japanese (Japan) / 日本語 (日本)",
		"Write the run's final answer and the body of `intent.md` in the output language above, including bullet points and table cells.",
		"Follow the structure of the skills' instructions, templates, and examples even when they are in English, and write your own text in the output language.",
		"Keep headings, field names, IDs, paths, commands, and code exactly as the skills write them.",
		"Do not rewrite the Original Request.",
	]);

	// One section, not one per layer: with no memory files the harness adds its own section and this one.
	expect(Object.keys(event.systemPromptOptions.sections).sort()).toEqual([
		"spirits",
		OUTPUT_LANGUAGE_SECTION_KEY,
	]);
	// A second request on the same registration rewrites the same text, so nothing accumulates.
	const next = makeEvent();
	await fire(pi, next);
	expect(next.systemPromptOptions.sections[OUTPUT_LANGUAGE_SECTION_KEY]).toBe(section);
});

// spec `output-language / 出力言語の節の中身`: the first line names the language through
// resolveOutputLanguageName — a locale through Intl, anything else as written (design D2・D3).
for (const [language, name] of [
	["en_GB", "British English"],
	["en_US", "American English"],
	["en", "English"],
	["yue-Hant-HK", "Cantonese (Traditional, Hong Kong SAR China) / 粵語 (繁體，中國香港特別行政區)"],
	["Written Cantonese（書面粵語）", "Written Cantonese（書面粵語）"],
	["ryu_JP", "ryu_JP"],
] as const) {
	test(`before_agent_start names ${language} as ${name}`, async () => {
		const agentDir = await makeAgentDir();
		const pi = new FakePi();
		registerContinualHarness(asExtensionApi(pi), { agentDir, env: {}, outputLanguage: language });
		const event = makeEvent();
		await fire(pi, event);
		const section = event.systemPromptOptions.sections[OUTPUT_LANGUAGE_SECTION_KEY] ?? "";
		expect(section.split("\n")[0]).toBe(`Output language: ${name}`);
		expect(section.split("\n")).toHaveLength(5);
	});
}

// 未設定では節を作らない (design D3)。
test("before_agent_start keeps the prompt alone for an unset language", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {}, outputLanguage: undefined });
	const event = makeEvent();
	await fire(pi, event);
	expect(OUTPUT_LANGUAGE_SECTION_KEY in event.systemPromptOptions.sections).toBe(false);
	// The harness's own sections still arrive, so a kept-alone section is not a handler that stopped.
	expect(event.systemPromptOptions.sections["spirits"]).toBeDefined();
});

/** The reminder design D4 writes, named through `resolveOutputLanguageName` like the section. */
function reminderFor(name: string): string {
	return `Reminder: write the final answer and the body of \`intent.md\` in ${name}. Keep headings, field names, IDs, paths, commands, and code as the skills write them.`;
}

// spec `output-language / 出力言語の再掲をリクエストの末尾に足す`: a resolved language appends the
// reminder to the last message's body, and the kind of that message does not matter (design D4).
test("context_with_system appends the reminder to the last message's body", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {}, outputLanguage: "ja_JP" });
	const reminder = reminderFor("Japanese (Japan) / 日本語 (日本)");

	// A string body is joined with a blank line, and the messages before it are untouched.
	const stringResult = await fireContextWithSystem(pi, [userMessage("first"), userMessage("second")]);
	expect(stringResult?.messages?.map(contentOf)).toEqual(["first", `second\n\n${reminder}`]);

	// A content-part list gets a text part appended instead, so the parts keep their shape.
	const arrayResult = await fireContextWithSystem(pi, [userMessage("hi", { content: [{ type: "text", text: "hi" }] })]);
	expect(contentOf(arrayResult!.messages![0])).toEqual([{ type: "text", text: "hi" }, { type: "text", text: reminder }]);

	// The last message may be a system relay patch: it is extended the same way.
	const systemResult = await fireContextWithSystem(pi, [systemMessage("head", { sections: { rules: "keep" } })]);
	expect(contentOf(systemResult!.messages![0])).toBe(`head\n\n${reminder}`);
});

// 未設定ではリクエストを変えない (design D4)。

test("context_with_system leaves the request alone for an unset language", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {}, outputLanguage: undefined });
	expect(await fireContextWithSystem(pi, [userMessage("hi")])).toBeUndefined();
});

// spec `output-language / 変更は /reload で反映する`: the section is the value the registration was handed.
// The harness has no route to a settings file, so a file written under the agent dir — the global one and
// the project one alike — changes nothing until the extension factory runs again.
test("the output language section comes from registration, not from a settings read", async () => {
	const agentDir = await makeAgentDir();
	await writeFile(
		path.join(agentDir, SETTINGS_FILE_NAME),
		JSON.stringify({ output: { language: "ja_JP" } }),
		"utf-8",
	);

	const unloaded = new FakePi();
	registerContinualHarness(asExtensionApi(unloaded), { agentDir, env: {} });
	const first = makeEvent();
	await fire(unloaded, first);
	expect(OUTPUT_LANGUAGE_SECTION_KEY in first.systemPromptOptions.sections).toBe(false);

	// The registration a re-run of the extension factory makes, reading the same file once.
	const reloaded = new FakePi();
	registerContinualHarness(asExtensionApi(reloaded), { agentDir, env: {}, outputLanguage: "ja_JP" });
	const second = makeEvent();
	await fire(reloaded, second);
	expect(second.systemPromptOptions.sections[OUTPUT_LANGUAGE_SECTION_KEY]).toContain("Japanese (Japan)");
});

test("registers four codemode tools", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	expect(pi.tools.map((tool) => tool.name)).toEqual([
		"spirits_skill_save",
		"spirits_skill_list",
		"spirits_skill_delete",
		"spirits_prompt_set",
	]);
	expect(pi.tools.every((tool) => tool.exposure === "codemode")).toBe(true);
});

test("returns goal and note host fns", async () => {
	const agentDir = await makeAgentDir();
	const hostFns = registerContinualHarness(asExtensionApi(new FakePi()), { agentDir, env: {} });
	expect(hostFns.map((entry) => entry.name)).toEqual(["goal", "note"]);
});

test("before_agent_start adds spirits section", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	await fire(pi, event);
	const section = event.systemPromptOptions.sections["spirits"] ?? "";
	// spec "continual-harness / ルートセッションへの適用": pi 既定の実行面である bash を並べて示す。
	expect(section).toContain("tsrepl");
	expect(section).toContain("bash");
});

test("before_agent_start adds memory section", async () => {
	const agentDir = await makeAgentDir();
	await writeMemoryFile(agentDir, "notes.md", "- memory-marker\n");
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	await fire(pi, event);
	expect(event.systemPromptOptions.sections["spirits_memory"]).toContain("memory-marker");
});

test("before_agent_start keeps other sections", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	event.systemPromptOptions.sections["rules"] = "keep me";
	event.systemPromptOptions.forceSystemPrompt = "fixed prompt";
	await fire(pi, event);
	expect(event.systemPromptOptions.sections["rules"]).toBe("keep me");
	expect(event.systemPromptOptions.forceSystemPrompt).toBe("fixed prompt");
});

test("omits memory section without files", async () => {
	const agentDir = await makeAgentDir();
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	await fire(pi, event);
	expect("spirits_memory" in event.systemPromptOptions.sections).toBe(false);
});

test("uses override in section", async () => {
	const agentDir = await makeAgentDir();
	const override = promptOverridePath(agentDir);
	await mkdir(path.dirname(override), { recursive: true });
	await writeFile(override, "custom prompt");
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	await fire(pi, event);
	expect(event.systemPromptOptions.sections["spirits"]).toBe("custom prompt");
});

test("memory limits from env", async () => {
	const agentDir = await makeAgentDir();
	await writeMemoryFile(agentDir, "a.md", `${"x".repeat(5000)}\n`);
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: { SPIRITS_MEMORY_CHAR_LIMIT: "300" } });
	const event = makeEvent();
	await fire(pi, event);
	expect(event.systemPromptOptions.sections["spirits_memory"]?.length).toBeLessThanOrEqual(300);
});

test("handler survives unreadable memory", async () => {
	const agentDir = await makeAgentDir();
	await writeMemoryFile(agentDir, "ok.md", "readable-line\n");
	await symlink(path.join(agentDir, "missing-target"), path.join(memoryDir(agentDir), "x.md"));
	const pi = new FakePi();
	registerContinualHarness(asExtensionApi(pi), { agentDir, env: {} });
	const event = makeEvent();
	await fire(pi, event);
	const memory = event.systemPromptOptions.sections["spirits_memory"] ?? "";
	expect(memory).toContain("readable-line");
	expect(memory).not.toContain("x.md");
});

test("relative agent dir yields absolute paths", async () => {
	const base = await makeAgentDir();
	const previousCwd = process.cwd();
	try {
		process.chdir(base);
		const relative = path.join("sub", "agent");
		await writeMemoryFile(relative, "notes.md", "- relative-marker\n");
		const pi = new FakePi();
		const hostFns = registerContinualHarness(asExtensionApi(pi), { agentDir: relative, env: {} });
		const event = makeEvent();
		await fire(pi, event);
		const memory = event.systemPromptOptions.sections["spirits_memory"] ?? "";
		const expectedNotes = notesPath(path.resolve(relative));
		expect(path.isAbsolute(expectedNotes)).toBe(true);
		const heading = memory
			.split("\n")
			.find((line) => line.startsWith("### ") && line.includes("notes.md"));
		expect(heading).toBeDefined();
		expect(heading).toContain(expectedNotes);

		const note = hostFns.find((entry) => entry.name === "note");
		expect(note).toBeDefined();
		const fn = note?.create(makeScope().scope);
		const result = (await fn?.("relative path check")) as string;
		expect(result).toContain(expectedNotes);
	} finally {
		process.chdir(previousCwd);
	}
});
