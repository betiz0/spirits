/**
 * The intent transcript: what an `opsx-propose` run leaves on the screen when it settles.
 *
 * A propose run fixes its scope in a change's `intent.md`; this layer puts that file back on the
 * transcript once the run ends, so the person can read what the run settled on without opening the
 * file. Three host events carry it:
 *
 * - `input` says which step the input just opened and which change name it carried, the second of
 *   which is the fallback target when nothing was observed;
 * - `tool_call` watches the top-level reads and writes of the step, which is the primary target;
 * - `agent_before_settle` is the boundary the entry is appended at, and only in a terminal.
 *
 * The entry is a custom session entry, which pi keeps out of the LLM context, and its renderer is
 * registered before any subscription so a runtime that cannot draw it never appends it. Every failure
 * ends in no entry and no failed run: the file is missing, the CLI is absent, the answer is unusable,
 * or the step is not the one that shows (spec `opsx-intent` / 意図表示の best-effort).
 *
 * What each run touched is not this layer's business: the three subscriptions forward to the shared
 * target tracker, which the edit page reads as well (design Decision 2). What is this layer's business
 * is the entry, its renderer, and the one flag that says this runtime already appended this run.
 */

import { readFile } from "node:fs/promises";
import {
	getMarkdownTheme,
	type CustomEntry,
	type EntryRenderOptions,
	type ExtensionAPI,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";
import { EXTENSION_MODE_TUI, INTENT_TRANSCRIPT_ENTRY_TYPE } from "../../constants.ts";
import type { IntentTargetTracker } from "./target.ts";
import type { Component, SessionEntry } from "../../types/host.ts";

interface IntentTranscriptOptions {
	/**
	 * The shared target tracker: what each propose run touched, and where its intent lives.
	 *
	 * The subscriptions stay here — one `input` and one `tool_call` for the whole intent feature — and
	 * write into this object, which the edit page reads without subscribing to anything of its own
	 * (design Decision 2). The runtime's own "already shown" flag deliberately does not move in: the
	 * page overwrites every time and must not read a display's flag.
	 */
	tracker: IntentTargetTracker;
}

/**
 * One displayed intent: the file it came from, its whole text as it stood at display time, and the run
 * it was displayed for.
 *
 * The `runId` is a match key for the "already shown" reading and never drawn: the screen gets the path
 * and the text (design Decision 4).
 */
export interface IntentTranscriptData {
	path: string;
	content: string;
	runId: string;
}

/**
 * Register the intent transcript for this runtime.
 *
 * The renderer goes first on purpose: an entry this runtime cannot draw must never be appended, so a
 * host that refuses the renderer costs this layer its subscriptions rather than an undrawable record.
 */
export function registerIntentTranscript(pi: ExtensionAPI, options: IntentTranscriptOptions): void {
	pi.registerEntryRenderer<IntentTranscriptData>(INTENT_TRANSCRIPT_ENTRY_TYPE, renderIntentTranscript);

	// Whether this runtime appended each propose run's intent, keyed by the identifier the routing phase
	// gave that run. The session record is the answer for a runtime that never saw the display; this flag
	// is the answer for a tree move that landed back inside the same run with the display cut off the
	// branch, which is the one case the record cannot see.
	const shown = new Set<string>();

	pi.on("input", (event) => {
		options.tracker.noteInput(event);
		return undefined;
	});

	pi.on("tool_call", (event, ctx) => {
		options.tracker.observe(event, ctx.cwd);
		return undefined;
	});

	pi.on("agent_before_settle", async (_event, ctx) => {
		// Only a terminal shows a transcript. RPC forwards every session event to its client, and a
		// print or json run has no screen to draw on, so neither appends (design Decision 4).
		if (ctx.mode !== EXTENSION_MODE_TUI) return undefined;
		const runId = options.tracker.currentRunId();
		if (runId === undefined) return undefined;
		// Two records say this propose already showed, the ones named on `shown` above.
		if (shown.has(runId) || alreadyShown(ctx.sessionManager.getBranch(), runId)) return undefined;
		const target = await options.tracker.resolve(ctx.cwd, runId);
		if (target === undefined) return undefined;
		let content: string;
		try {
			content = await readFile(target, "utf8");
		} catch {
			// A target that cannot be read is no target: the run is not made to fail over a display.
			return undefined;
		}
		pi.appendEntry<IntentTranscriptData>(INTENT_TRANSCRIPT_ENTRY_TYPE, { path: target, content, runId });
		shown.add(runId);
		return undefined;
	});
}

/**
 * Whether this run already put its intent on the transcript, read off the session record.
 *
 * Matched on the run identifier rather than on a position, which is what the record has to be read by
 * (d-verify2 C-1). The position reading — "an entry after the newest step record" — failed twice over:
 * an undo of a later input rewrites the step record, so the display the propose now running already made
 * sits *before* it and looks like a step that has never shown; and a new step of the same name, undone
 * without a record of its own, leaves the newest record naming the run that stopped, which a continuing
 * run then displays over. A run identifier says neither: it is written by the routing layer on the step
 * record and by this layer on the display, and a new propose is a new one.
 */
function alreadyShown(branch: readonly SessionEntry[], runId: string): boolean {
	return branch.some(
		(entry) =>
			entry.type === "custom" && entry.customType === INTENT_TRANSCRIPT_ENTRY_TYPE && displayedRunId(entry.data) === runId,
	);
}

/** The run identifier a stored display carries, or undefined when it carries none. */
function displayedRunId(data: unknown): string | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const runId = (data as Record<string, unknown>).runId;
	return typeof runId === "string" ? runId : undefined;
}

/**
 * Draw one transcript entry: the path over the whole intent, always in full.
 *
 * `expanded` is ignored — what was asked for is the whole file — and nothing here throws. The host
 * draws an error box for a renderer that does, and a transcript that cannot be drawn is no reason to
 * take the conversation down with it (design Decision 4).
 */
function renderIntentTranscript(
	entry: CustomEntry<IntentTranscriptData>,
	_options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const target = typeof data?.path === "string" ? data.path : "";
		const content = typeof data?.content === "string" ? data.content : "";
		const box = new Box(1, 0);
		box.addChild(new Text(theme.fg("accent", target), 0, 0));
		box.addChild(new Markdown(content, 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}