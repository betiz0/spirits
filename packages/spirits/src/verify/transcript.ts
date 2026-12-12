/**
 * The verification report's run-end block: what a saved report leaves on the screen.
 *
 * The save tool's result already carries the saved body, but a terminal draws a tool result as its
 * first ten lines (the host's own fallback preview) and the rest waits behind an expand operation. The
 * report is the one thing a verification run exists to produce, so this layer puts the whole file on the
 * transcript at the run's end, drawn from the file itself rather than from memory: what the screen shows
 * is then what the disk holds (design Decision 2).
 *
 * One host event carries it — `agent_before_settle` — and only in a terminal. The body of a run that
 * never reached the save tool is already on the screen as that run's answer (the auto-save), as a
 * partial answer the user stopped (an interrupted run), or as the failure text the tool displayed, so
 * this layer appends for none of them (design Decision 3): a second copy of a body the person has just
 * read is the failure this display would introduce.
 *
 * The entry is a custom session entry, which pi keeps out of the LLM context, and its renderer is
 * registered before any subscription so a runtime that cannot draw it never appends it. Every failure
 * ends in no entry and no failed run: the file is gone, the tree moved, the read refused.
 *
 * The save itself, its numbering, its notices and its nudges belong to `register.ts`, which hands this
 * layer the one fact it needs: where the model's own save last landed for the run now running.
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
import {
	escapeTerminalControlChars,
	EXTENSION_MODE_TUI,
	RUN_OUTCOME_ABORTED,
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_HEADING,
} from "../constants.ts";
import type { Component } from "../types/host.ts";

/** One displayed report: the file it came from and its whole text as it stood at display time. */
export interface VerifyReportTranscriptData {
	path: string;
	content: string;
}

export interface VerifyReportTranscriptOptions {
	/**
	 * The window's save slot, **taken** — read and emptied in one move — or undefined when the run going on
	 * saved nothing through the save tool.
	 *
	 * Taking it is what makes the display a run's own: this boundary is the end of the run that filled the
	 * slot, so nothing here has to know which run that was, and the next run starts empty. It works for a
	 * run the routing phase cannot name too — the deep verification's step is closed by its own settle, and
	 * the save route outlives it — which no run identifier read off that phase could promise.
	 *
	 * An auto-save, a run's fallback for a body the save refused, and a run that never called the tool all
	 * leave the slot empty (design Decision 3).
	 */
	takeSavedPath(): string | undefined;
}

/**
 * Register the verification report's run-end block for this runtime.
 *
 * The renderer goes first on purpose: an entry this runtime cannot draw must never be appended, so a
 * host that refuses the renderer costs this layer its subscription rather than an undrawable record.
 */
export function registerVerifyReportTranscript(pi: ExtensionAPI, options: VerifyReportTranscriptOptions): void {
	pi.registerEntryRenderer<VerifyReportTranscriptData>(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, renderVerifyReportTranscript);

	pi.on("agent_before_settle", async (event, ctx) => {
		// Only a terminal shows a transcript. RPC forwards every session event to its client, and a print or
		// json run has no screen to draw on, so neither appends. The tool result still carries the whole body
		// to those modes, which is where their display guarantee stays.
		if (ctx.mode !== EXTENSION_MODE_TUI) return undefined;
		// The slot is taken before anything else is decided: this boundary ends the run that filled it, so
		// from here on that report belongs to the past — a run whose file cannot be read back included.
		const path = options.takeSavedPath();
		// A run the host calls stopped has its answer on the screen already, whatever it saved on the way.
		if (path === undefined || boundaryWasAborted(event)) return undefined;
		let content: string;
		try {
			content = await readFile(path, "utf8");
		} catch {
			// A report that cannot be read back is no report: a display never takes a run down (design
			// Decision 2), and the save's own notice has already named the destination.
			return undefined;
		}
		pi.appendEntry<VerifyReportTranscriptData>(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, { path, content });
		return undefined;
	});
}

/**
 * Whether the boundary reports the run as one the user stopped.
 *
 * A stopped run normally never reaches this boundary, so the reading is insurance for a host that ends a
 * run here anyway: its answer is on the screen either way, and the spec keeps the block out of it.
 */
function boundaryWasAborted(event: unknown): boolean {
	if (typeof event !== "object" || event === null) return false;
	return (event as { outcome?: unknown }).outcome === RUN_OUTCOME_ABORTED;
}

/**
 * Draw one report entry: the destination over the whole body, always in full.
 *
 * `expanded` is ignored — what was asked for is the whole file — and nothing here throws. The host draws
 * an error box for a renderer that does, and a report that cannot be drawn is no reason to take the
 * conversation down with it.
 *
 * The body was escaped at the display rather than in the file: a control character in a report (a stray
 * escape from CLI output the model copied) would otherwise reach the terminal, while the file on disk
 * keeps exactly what was saved (design Decision 2's screen/disk split).
 */
function renderVerifyReportTranscript(
	entry: CustomEntry<VerifyReportTranscriptData>,
	_options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const path = typeof data?.path === "string" ? data.path : "";
		const content = typeof data?.content === "string" ? data.content : "";
		const box = new Box(1, 0);
		box.addChild(new Text(theme.fg("accent", `${VERIFY_REPORT_TRANSCRIPT_HEADING} ${path}`), 0, 0));
		box.addChild(new Markdown(escapeTerminalControlChars(content, { keepNewlines: true }), 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}
