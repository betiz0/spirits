/**
 * What one `/spirits-apply` line asks for, and which change it is about.
 *
 * The command reads `[change名] [追加の指示]`, and the two are told apart by one rule: the first word is a
 * name only when every character of it is one a `%` completion would put in a word
 * (`CHANGE_COMPLETION_WORD_CHARS`, spec `/spirits-apply` の入力文法). Any other first word — a `、`, a
 * `#`, a quote — makes the whole line instructions, because a line like
 * `/spirits-apply #1 のグループを先にやる` is a person talking about the work rather than naming a change.
 * A word that does qualify is still only a candidate: it names a change exactly when the list below holds
 * it verbatim.
 *
 * Existence is decided only by exact equality with the un-archived list the completion reads
 * (`commands/change-completion.ts`, same layer). A name typed on purpose that is not on the list starts
 * nothing and adopts nothing else: `Fix_v2` next to a single `add-example` is the case the spec names, and
 * guessing there would run the wrong change.
 *
 * Everything past the decision lives in the caller: this module reads a line and answers which change, and
 * never sends a message, opens an entry, or reads a file.
 *
 * The list itself is kept whole. What the vocabulary above decides is only whether the *first word of the
 * line* is a name at all; a candidate that reaches {@link chooseChange} is matched against every name the CLI
 * named, including the ones the `%` completion will not show. Dropping those here is how a real change stops
 * existing in one of the two screens (design Decision 8 of `add-spirits-apply`, d-verify4 C-7), and a name a
 * dialog has to show is made safe for the terminal instead ({@link ChangeEntry.label}).
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { CHANGE_COMPLETION_WORD_CHARS, escapeTerminalControlChars } from "../constants.ts";
import { readChangeList } from "./change-completion.ts";

/** A word that can be a change name: exactly the characters a `%` word may hold, and at least one. */
const CHANGE_NAME_WORD = new RegExp(`^${CHANGE_COMPLETION_WORD_CHARS}+$`, "u");

/**
 * One change on the list, in the two forms the two consumers need.
 *
 * `name` is the CLI's own string and the only thing a start, a log line, or a section may carry. `label` is
 * what a dialog or a list may *show*: the same name with every control character a terminal would act on
 * turned into text (`escapeTerminalControlChars`, d-verify2 C-6). A name that reads as `manual-例` or carries
 * an escape is still a change; it is only the label that has to be harmless.
 */
export interface ChangeEntry {
	/** The name as the CLI wrote it, which is what gets adopted. */
	name: string;
	/** The same name made safe to put on a screen. */
	label: string;
}

/** What the command handler's argument text reads as. */
export interface ApplyArguments {
	/** The first word, when it qualifies as a name. Undefined means the name was omitted. */
	changeName?: string;
	/** Everything else — the rest of the line, or the whole line when no name was cut. Newlines kept. */
	extraInstructions: string;
}

/** Where a change name came from, which is what a notice has to name. */
export type ChangeChoice =
	/** The typed word matched the list. */
	| { kind: "typed"; changeName: string }
	/** One un-archived change and no name typed, so it is taken. */
	| { kind: "sole"; changeName: string }
	/** Several un-archived changes; the chooser picked this one. */
	| { kind: "selected"; changeName: string }
	/** The list was offered and nothing was chosen — a cancellation, or a host with no dialog. */
	| { kind: "cancelled" }
	/** A name was typed and it is on no list. No other change is adopted in its place. */
	| { kind: "not-found"; candidate: string }
	/** There is no change to pick at all. */
	| { kind: "none" }
	/** The list could not be read, so nothing is known about any change. */
	| { kind: "unavailable" };

/**
 * The un-archived list one session reads, in the shape {@link chooseChange} asks for.
 *
 * It is the completion's own read ({@link readChangeList}) behind a signature that carries each name twice —
 * whole and screen-safe — because two places that ask `openspec list --json` is how a name stops being a
 * candidate in one of them while the other still starts it. Nothing here filters: a round that throws, times
 * out, or answers with garbage is `undefined`, which is "nothing is known" and never "nothing exists".
 */
export function changeListReader(pi: ExtensionAPI, cwd: string): () => Promise<ChangeEntry[] | undefined> {
	return async () => {
		try {
			const answer = await readChangeList(pi, cwd, new AbortController().signal);
			if (answer.kind !== "names") return undefined;
			// Every name the CLI named, in its own order. The completion narrows what it will *insert into a
			// line* (`CHANGE_COMPLETION_NAME`); this command shows and matches names as they are.
			return answer.names.map((name) => ({ name, label: escapeTerminalControlChars(name) }));
		} catch {
			return undefined;
		}
	};
}

/**
 * The one reading of a `/spirits-apply` argument line.
 *
 * pi hands a command handler the text after the command word and keeps every newline behind the first
 * space (`commands/intent-apply.ts` reads the same behaviour), so the two lines of
 * `/spirits-apply add-example 注記の行\n2 行目` arrive whole and both belong to the instructions.
 */
export function parseApplyArguments(args: string): ApplyArguments {
	const text = args.replace(/^\s+/, "");
	const end = text.search(/\s/u);
	if (end < 0) {
		return CHANGE_NAME_WORD.test(text) ? { changeName: text, extraInstructions: "" } : { extraInstructions: text };
	}
	const first = text.slice(0, end);
	if (!CHANGE_NAME_WORD.test(first)) return { extraInstructions: text };
	return { changeName: first, extraInstructions: text.slice(end + 1).replace(/^\s+/u, "") };
}

/**
 * Which change one command line is about, out of the un-archived list.
 *
 * `list()` answers with the entries, or with nothing when the round failed; a directory with no OpenSpec
 * root answers with an empty list rather than nothing, and the two are different endings here — one has
 * no target, the other knows nothing (`commands/change-completion.ts`, design Decision 2).
 *
 * `choose` is asked only when there is more than one candidate, and it may be absent: a wiring with no
 * dialog does not get a silent pick out of a list of several. It answers with the **entry** it settled on,
 * so what gets adopted is the entry's own name rather than whatever string happened to be shown beside it.
 */
export async function chooseChange(
	candidate: string | undefined,
	list: () => Promise<ChangeEntry[] | undefined>,
	choose?: (entries: readonly ChangeEntry[]) => Promise<ChangeEntry | undefined>,
): Promise<ChangeChoice> {
	const entries = await list();
	if (entries === undefined) return { kind: "unavailable" };
	if (candidate !== undefined) {
		return entries.some((entry) => entry.name === candidate) ? { kind: "typed", changeName: candidate } : { kind: "not-found", candidate };
	}
	if (entries.length === 0) return { kind: "none" };
	if (entries.length === 1) return { kind: "sole", changeName: entries[0]?.name ?? "" };
	if (choose === undefined) return { kind: "cancelled" };
	const picked = await choose(entries);
	return picked === undefined ? { kind: "cancelled" } : { kind: "selected", changeName: picked.name };
}
