/**
 * Wiring for the continual harness.
 *
 * `registerContinualHarness` resolves the configuration once, registers the four codemode
 * tools, subscribes to `before_agent_start` to fill the `spirits` / `spirits_memory` prompt
 * sections — plus the output language section, when the load resolved one — and returns the
 * `goal` / `note` host functions for the root `tsrepl`.
 *
 * The handler only adds its own sections: other sections and `forceSystemPrompt` are left
 * untouched so pi's default prompt survives. Memory read failures inside
 * `buildMemorySummary` skip the file instead of failing the agent start.
 *
 * The second subscription, `session_start`, is the automatic `notes.md` compaction. It checks four
 * things synchronously — the mode, the reason, the session's model, and whether a compaction already
 * runs — and hands everything else to a background promise, because the host awaits an event handler
 * and a session start must not pay for a file read, an archive write, and a model call (design D5).
 */

import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { EXTENSION_MODE_TUI } from "../constants.ts";
import { loadConfig, resolveOutputLanguageName } from "../config.ts";
import type { HostFnEntry } from "../repl/registry.ts";
import type { AgentMessage } from "../types/host.ts";
import { createGoalHostFn } from "./goal.ts";
import { buildMemorySummary, createNoteHostFn } from "./memory.ts";
import {
	notesCompactionNotice,
	runNotesCompaction,
	type NotesCompactionModelResolver,
} from "./notes-compaction.ts";
import { resolveCodeModePrompt } from "./prompt.ts";
import { createHarnessTools } from "./tools.ts";

/** System prompt section carrying the code-mode prompt. */
const SECTION_SPIRITS = "spirits";

/** System prompt section carrying the memory summary. */
const SECTION_MEMORY = "spirits_memory";

/** System prompt section carrying the output language rule. */
const SECTION_OUTPUT_LANGUAGE = "spirits_output_language";

export interface ContinualHarnessOptions {
	agentDir: string;
	/** Environment snapshot resolved once at registration. Defaults to `process.env`. */
	env?: Readonly<Record<string, string | undefined>>;
	/**
	 * The output language this load resolved from the global settings file (`output.language`).
	 *
	 * The entry point reads that file once per load, so the harness holds the resolved tag and never
	 * reads a settings file: an edit lands on the next registration, not on the next request
	 * (design Decision 4). Undefined means unset and the handler adds no section.
	 */
	outputLanguage?: string;
	/**
	 * Resolve the compaction's child model from the session's selection (design D1 N-4).
	 *
	 * The entry layer injects the resolution an `rlm` child gets, because the harness layer cannot import
	 * the routing layer. Without it the compaction has no way to reach a physical model and never runs;
	 * everything else in the harness works the same.
	 */
	resolveChildModel?: NotesCompactionModelResolver;
}

/** The two session-start reasons that compact: a fresh process and `/new`. */
const COMPACTION_START_REASONS = new Set<string>(["startup", "new"]);

/**
 * The five lines of the output language section, naming the language through
 * `resolveOutputLanguageName` (design D3). The section key is unchanged because the bundled skills
 * point at it by name.
 */
function outputLanguageSection(language: string): string {
	return [
		`Output language: ${resolveOutputLanguageName(language)}`,
		"Write the run's final answer and the body of `intent.md` in the output language above, including bullet points and table cells.",
		"Follow the structure of the skills' instructions, templates, and examples even when they are in English, and write your own text in the output language.",
		"Keep headings, field names, IDs, paths, commands, and code exactly as the skills write them.",
		"Do not rewrite the Original Request.",
	].join("\n");
}

/**
 * The reminder repeated at the end of the last message of every request while a language is resolved
 * (design D4). It names the language through the same `resolveOutputLanguageName` the section does, so
 * the name is decided in one place.
 */
function outputLanguageReminder(language: string): string {
	return `Reminder: write the final answer and the body of \`intent.md\` in ${resolveOutputLanguageName(language)}. Keep headings, field names, IDs, paths, commands, and code as the skills write them.`;
}

/**
 * Copy a request's transcript with `text` appended to its last message's body (design D4).
 *
 * The body is either a string or a content-part list; both are extended in the copy and the message's
 * role and every other field are carried over, so the kind of the last message does not matter. A
 * request with no message, or whose last message has no body, returns undefined, which is what keeps
 * pi's transcript unchanged.
 */
function appendToLastMessage(messages: AgentMessage[], text: string): AgentMessage[] | undefined {
	const last = messages.at(-1);
	if (last === undefined || !("content" in last)) return undefined;
	const body: unknown = last.content;
	const appendedBody =
		typeof body === "string"
			? `${body}\n\n${text}`
			: Array.isArray(body)
				? [...body, { type: "text", text }]
				: undefined;
	if (appendedBody === undefined) return undefined;
	return [...messages.slice(0, -1), { ...last, content: appendedBody } as AgentMessage];
}

/** Register the continual harness and return `[goal, note]` for the root tsrepl. */
export function registerContinualHarness(
	pi: ExtensionAPI,
	options: ContinualHarnessOptions,
): HostFnEntry[] {
	const config = loadConfig(options.env ?? process.env);
	// Resolve before any module builds paths: a relative SPIRITS_CODING_AGENT_DIR still
	// yields absolute heading paths, note return values, and entry `file` fields.
	const agentDir = path.resolve(options.agentDir);

	for (const tool of createHarnessTools(agentDir)) {
		pi.registerTool(tool);
	}

	const goal = createGoalHostFn({ pi });
	const note = createNoteHostFn({ pi, agentDir });

	// One compaction per process at a time: a `/new` that arrives while one runs must not start a second
	// writer of `notes.md` (spec 整理中に新しい開始が来ても 2 本目を走らせない).
	let compactionRunning = false;
	const resolveChildModel = options.resolveChildModel;
	pi.on("session_start", (event, ctx) => {
		// The synchronous half only — nothing here reads a file (design D5).
		if (ctx.mode !== EXTENSION_MODE_TUI || !COMPACTION_START_REASONS.has(event.reason)) return;
		if (ctx.model === undefined || resolveChildModel === undefined || compactionRunning) return;
		compactionRunning = true;
		const model = ctx.model;
		void runNotesCompaction({
			agentDir,
			previewLines: config.memory.previewLines,
			cwd: ctx.cwd,
			model,
			modelContext: ctx,
			resolveChildModel,
		})
			.then((outcome) => {
				// A session that already moved on may miss the line; that is the price of not waiting (D8).
				const notice = notesCompactionNotice(outcome);
				if (notice !== undefined) ctx.ui.notify(notice.message, notice.level);
			})
			.catch(() => {
				// The compaction reports its own failures; a rejection here has nobody left to tell.
			})
			.finally(() => {
				compactionRunning = false;
			});
	});

	// Resolved once, above: the request-time handler reads nothing but this value, which is what keeps a
	// settings edit off the current load (design Decision 4).
	const outputLanguage = options.outputLanguage;
	pi.on("before_agent_start", async (event) => {
		event.systemPromptOptions.sections[SECTION_SPIRITS] = await resolveCodeModePrompt(agentDir);
		const summary = await buildMemorySummary(agentDir, config.memory);
		if (summary !== undefined) {
			event.systemPromptOptions.sections[SECTION_MEMORY] = summary;
		}
		// One section whenever a language was resolved: English values get the section too, because the
		// English skill text is exactly what pushes the final answer back to English (design D3).
		if (outputLanguage !== undefined) {
			event.systemPromptOptions.sections[SECTION_OUTPUT_LANGUAGE] = outputLanguageSection(outputLanguage);
		}
	});

	// The reminder goes on the request, not the session: this hook runs after every `context` handler has
	// sliced the transcript, and pi sends what it returns as it is, so the `/spirits-clear` boundary
	// survives and the reminder never reaches the session file (design D4).
	if (outputLanguage !== undefined) {
		const reminder = outputLanguageReminder(outputLanguage);
		pi.on("context_with_system", (event) => {
			const messages = appendToLastMessage(event.messages, reminder);
			return messages === undefined ? undefined : { messages };
		});
	}

	return [goal, note];
}
