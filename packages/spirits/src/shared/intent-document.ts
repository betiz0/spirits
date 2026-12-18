/**
 * The shape of an `intent.md`, owned once for every layer that reads one.
 *
 * Two readers meet on this shape and they may not look at each other: `harness/intent` cuts a document to
 * fill an edit page, and `commands/intent-apply.ts` cuts the same document to decide whether a pasted text
 * may rewrite it. `harness` and `commands` are sibling layers
 * (`docs/architecture/convention-registry.md` / `registry:layers`), so while the rule lived in one of them
 * the other had a copy, and a change to one copy would have made the page and the command disagree about
 * what a section is — which is how a page ends up writing a document its own apply would refuse
 * (d-verify2 W-3). The entry used to hand the second reader over as an injection to work around the layer
 * rule; these exports are what replaces it (d-verify2 S-1, design Decision 11).
 *
 * `harness/intent/paste.js` keeps its own copy of the fence rule on purpose. It is embedded in a page as a
 * source string, where no import can follow it (design Decision 6), and that is the only copy this module
 * cannot own.
 */

import { createHash } from "node:crypto";
import { INTENT_FENCE_MIN, INTENT_SECTION_HEADINGS } from "../constants.ts";

/** One section of an `intent.md`, read out of the document it came from. */
export interface IntentSection {
	/** The template heading this section was recognised by, e.g. `## Anchor`. */
	readonly heading: string;
	/** Where the heading line starts in the source, so a caller can cut the document at it. */
	readonly start: number;
	/** Everything after the heading line up to the next one, or the end of the file. */
	readonly body: string;
}

/**
 * A line that opens a fence: at most three leading spaces, three backticks, and any word after them.
 *
 * The word is the info string a Markdown block carries (` ```sh `, ` ```md `), which is why it is not part
 * of the marker. This is the one definition the document readers share: a `#` line inside a fence is
 * content, and a `## Anchor` written in a quoted command block must not split a document nobody wrote
 * that way (design Decision 6).
 */
export function fenceOpening(line: string): string | undefined {
	const match = /^\s{0,3}(`{3,})/u.exec(line);
	const marker = match?.[1];
	return marker !== undefined && marker.length >= INTENT_FENCE_MIN ? marker : undefined;
}

/** Whether a line closes the fence `open` left, which an info string never does. */
export function closesFence(line: string, open: string): boolean {
	const text = line.trim();
	return text.length >= open.length && /^`+$/u.test(text);
}

/** The longest run of backticks one text holds, which is what a fence has to outlast. */
export function longestBacktickRun(content: string): number {
	let longest = 0;
	for (const run of content.match(/`+/gu) ?? []) longest = run.length > longest ? run.length : longest;
	return longest;
}

/**
 * The SHA-256 of one file's text, in the lower-case hex form the revision marker uses.
 *
 * The revision marker is this digest of the `intent.md` a page was generated from, so the page that stamps
 * it and the command that checks it have to compute the same thing. One owner is what makes a payload that
 * matches mean the same thing on both sides (d-verify2 W-3, S-2).
 */
export function sha256Of(content: string): string {
	return createHash("sha256").update(content, "utf8").digest("hex");
}

/**
 * The five sections of an `intent.md`, in document order.
 *
 * A heading counts only outside a code fence: an intent quotes commands and this product's own forms, and a
 * `## Anchor` written inside a fence is content, not structure. Without that rule an intent that carries a
 * fenced example would split into sections that its author never wrote (design Decision 6), and the order
 * check `/spirits-intent-apply` runs would refuse a good payload.
 *
 * A heading is recognised by its whole line matching the template, so a deeper heading (`### Completion Criteria`)
 * and a line that merely mentions one stay content too. Sections nobody wrote are simply absent: the
 * caller decides what a missing section costs.
 */
export function parseIntentSections(content: string, headings: readonly string[] = INTENT_SECTION_HEADINGS): IntentSection[] {
	const found: Array<{ heading: string; start: number; bodyStart: number }> = [];
	// The offset of the line being read, tracked as a number rather than re-derived from `split("\n")`, so
	// a body is cut out of the source with the bytes it has there — trailing spaces and line endings kept.
	let offset = 0;
	let fence: string | undefined;
	for (const line of content.split("\n")) {
		const lineStart = offset;
		offset += line.length + 1;
		const marker = fenceOpening(line);
		if (fence === undefined) {
			if (marker !== undefined) {
				fence = marker;
				continue;
			}
			const heading = headings.find((candidate) => line.trimEnd() === candidate);
			if (heading !== undefined) found.push({ heading, start: lineStart, bodyStart: offset });
			continue;
		}
		if (closesFence(line, fence)) fence = undefined;
	}

	return found.map((entry, index) => {
		const next = found[index + 1];
		return { heading: entry.heading, start: entry.start, body: content.slice(entry.bodyStart, next?.start ?? content.length) };
	});
}
