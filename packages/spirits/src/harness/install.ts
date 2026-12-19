/**
 * Wiring for the continual harness.
 *
 * `registerContinualHarness` resolves the configuration once, registers the four codemode
 * tools, subscribes to `before_agent_start` to fill the `spirits` / `spirits_memory` prompt
 * sections — plus the output language section, when the load resolved a non-English one — and
 * returns the `goal` / `note` host functions for the root `tsrepl`.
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
import { loadConfig } from "../config.ts";
import type { HostFnEntry } from "../repl/registry.ts";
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

/**
 * The only base language that needs no rule: the bundled skills and every heading the product reads
 * are already English, so an English reader is asked for nothing.
 */
const BASE_LANGUAGE_ENGLISH = "en";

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
 * The three lines of the output language section, naming the tag exactly as the settings file spells it
 * (design Decision 5). The tag rather than a language name: no table could cover every locale, and a
 * table would need maintaining.
 */
function outputLanguageSection(language: string): string {
	return [
		`Write the run's final answer and the body of \`intent.md\` in ${language}.`,
		"Keep headings, field names, IDs, paths, commands, and code in English as the skills write them.",
		"Do not rewrite the Original Request.",
	].join("\n");
}

/** Whether a locale tag's base language is English, read before the first `-` or `_`, ignoring casing. */
function isEnglishLanguage(language: string): boolean {
	const separator = language.search(/[-_]/u);
	const base = (separator === -1 ? language : language.slice(0, separator)).toLowerCase();
	return base === BASE_LANGUAGE_ENGLISH;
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
		// One section, and only for a language that is not English: an unset language and an English
		// locale leave the prompt exactly as it was, including any section another extension added.
		if (outputLanguage !== undefined && !isEnglishLanguage(outputLanguage)) {
			event.systemPromptOptions.sections[SECTION_OUTPUT_LANGUAGE] = outputLanguageSection(outputLanguage);
		}
	});

	return [goal, note];
}
