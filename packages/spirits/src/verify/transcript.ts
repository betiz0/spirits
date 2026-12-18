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
import { buildVerifyDigest } from "./digest.ts";
import {
	escapeTerminalControlChars,
	EXTENSION_MODE_TUI,
	RUN_OUTCOME_ABORTED,
	VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX,
	VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE,
	VERIFY_REPORT_TRANSCRIPT_HEADING,
} from "../constants.ts";
import type { Component } from "../types/host.ts";

/**
 * One displayed report: the file it came from and its whole text as it stood at display time.
 *
 * The deep series adds {@link VerifyReportTranscriptData.digest}: the extracted summary drawn while the
 * block is folded, with the whole `content` behind the expand operation (spec
 * 深い検証の run 終端ブロックは要点を描く). The default series never carries one, and entries stored before
 * digests existed have none either — both draw the full text in every expansion state.
 */
export interface VerifyReportTranscriptData {
	path: string;
	content: string;
	digest?: string;
}

/** Where the run's own save landed, and which report series wrote it. */
export interface SavedReportSlot {
	readonly path: string;
	/** Whether the save came from the deep verification's series — only that series gets a digest. */
	readonly deep: boolean;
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
	 *
	 * The slot carries its series because the display decides per series: only the deep verification swaps
	 * between digest and full text, while the default `verify<N>.md` block stays whole in every expansion
	 * state (design Decision 2).
	 */
	takeSavedSlot(): SavedReportSlot | undefined;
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
		const slot = options.takeSavedSlot();
		// A run the host calls stopped has its answer on the screen already, whatever it saved on the way.
		if (slot === undefined || boundaryWasAborted(event)) return undefined;
		let content: string;
		try {
			content = await readFile(slot.path, "utf8");
		} catch {
			// A report that cannot be read back is no report: a display never takes a run down (design
			// Decision 2), and the save's own notice has already named the destination.
			return undefined;
		}
		// The digest is built here, at display, from the body just read back — not at the save, which does
		// not know what will be displayed (design Decision 4). A report whose sections cannot be read gets
		// no digest key at all, so its block stays the plain full text it always was.
		const digest = slot.deep ? buildVerifyDigest(content) : undefined;
		pi.appendEntry<VerifyReportTranscriptData>(VERIFY_REPORT_TRANSCRIPT_ENTRY_TYPE, {
			path: slot.path,
			content,
			...(digest === undefined ? {} : { digest }),
		});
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
 * Draw one report entry: the destination over its body.
 *
 * A deep-series entry that carries a digest draws it while folded, and its whole file under the expand
 * operation; the heading names that operation only in the folded state. Everything else — the default
 * series, an entry whose report held no readable sections, and a record stored before digests existed —
 * keeps the plain heading and draws the whole file in every expansion state (spec
 * 既定の検証も同じ表示規則を使う). Because the host hands a freshly added component its current expansion
 * state, a block created while already expanded shows the full text from the first draw.
 *
 * Nothing here throws. The host draws an error box for a renderer that does, and a report that cannot be
 * drawn is no reason to take the conversation down with it.
 *
 * Both bodies are escaped at the display rather than in the file: a control character in a report (a
 * stray escape from CLI output the model copied) would otherwise reach the terminal, while the file on
 * disk keeps exactly what was saved (design Decision 2's screen/disk split, and Decision 8 for the
 * digest).
 */
function renderVerifyReportTranscript(
	entry: CustomEntry<VerifyReportTranscriptData>,
	options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const path = typeof data?.path === "string" ? data.path : "";
		const content = typeof data?.content === "string" ? data.content : "";
		const digest = typeof data?.digest === "string" ? data.digest : "";
		const box = new Box(1, 0);
		// The destination is the openspec CLI's answer for a change directory, so it goes through the same
		// neutralizing as every other external value here — once, shared by the folded and expanded headings
		// (d-verify1 C-3, design Decision 8). Only the heading text is escaped; the entry keeps the path.
		const title = `${VERIFY_REPORT_TRANSCRIPT_HEADING} ${escapeTerminalControlChars(path)}`;
		if (digest !== "" && !options.expanded) {
			box.addChild(new Text(theme.fg("accent", `${title}${VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX}`), 0, 0));
			// A report written with CRLF line endings keeps its sections in the digest; escaping them as-is
			// would print a visible `\x0d` at the end of every line, including inside the paste material of
			// `### Fix Instructions` (d-verify1 C-4). The file and the entry keep what they hold.
			box.addChild(new Markdown(escapeTerminalControlChars(digest.replace(/\r\n/gu, "\n"), { keepNewlines: true }), 0, 0, getMarkdownTheme()));
			return box;
		}
		box.addChild(new Text(theme.fg("accent", title), 0, 0));
		box.addChild(new Markdown(escapeTerminalControlChars(content, { keepNewlines: true }), 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}
