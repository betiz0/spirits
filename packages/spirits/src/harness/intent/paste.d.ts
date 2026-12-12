/**
 * The types of `paste.js`, which is a plain JavaScript file and so carries none of its own.
 *
 * Two readers meet at this one declaration. The extension imports the file as *text*
 * (`import pasteSource from "./paste.js" with { type: "text" }`) to embed it in the page, which is the
 * default export below; `test/harness-intent-paste.test.ts` imports the same specifier as a *module*
 * and calls the named functions. Both spellings have to typecheck from one file, because mixing a text
 * import and a module import of one specifier inside a single file makes `bun build` fail with
 * `No matching export ... for import "buildPasteText"` (design Decision 5).
 */

/**
 * One editable section of the page: what it was generated with, and what its field holds now.
 *
 * The two are compared with the browser's own line-ending normalisation in mind: a field that holds
 * {@link initial} with CRLF turned into LF is a field nobody touched, because that is exactly what a
 * `textarea` hands back for the value it was given (d-verify2 C-3). An untouched section is rebuilt from
 * `initial`, so the disk's bytes are what a write carries.
 */
export interface IntentPasteSection {
	/** The section body as `intent.md` held it when the page was generated. */
	readonly initial: string;
	/** The section body as the field holds it now. */
	value: string;
}

/** Everything the page knows: its generated data plus what the person has put in its fields. */
export interface IntentPasteInput {
	/** The change whose intent this page was made from. */
	readonly changeName: string;
	/** The SHA-256 of that `intent.md` at generation time — the revision marker. */
	readonly sha256: string;
	/**
	 * The command the payload opens with (`COMMAND_SPIRITS_INTENT_APPLY`) and the prefix of its marker line
	 * (`INTENT_APPLY_SHA_PREFIX`).
	 *
	 * Required, not defaulted: this file is what the browser runs and it holds no copy of a product constant,
	 * so the page has to hand these over (d-verify2 W-3).
	 */
	readonly command: string;
	readonly shaPrefix: string;
	/** The four editable sections, in the template's order. */
	readonly sections: readonly IntentPasteSection[];
	/** The request section's body as `intent.md` holds it, byte for byte. */
	readonly originalRequest: string;
	/** The extra-request field, appended under the request rather than written into it. */
	readonly extraRequest: string;
	/** The five headings of the template, the last being the request's. */
	readonly headings: readonly string[];
	/**
	 * What `intent.md` holds before its first heading, byte for byte.
	 *
	 * A title above the sections is no field, so the page cannot rebuild it from what it was given; it is
	 * written back as the file had it (d-verify1 C-3). Absent, the rebuild starts at the first heading.
	 */
	readonly preamble?: string;
	/** The intent body's line ceiling, which the page shows but never enforces. */
	readonly limit: number;
	/** The shortest fence to write (`INTENT_FENCE_MIN`), and the label above an appended request. */
	readonly fenceMin: number;
	readonly extraLabel: string;
}

/** The payload, or the fact that there is nothing to send. */
export type IntentPasteResult = { kind: "unchanged" } | { kind: "text"; text: string };

/** A section's text, either as a plain string or as the `{ value }` entry of {@link IntentPasteSection}. */
export type IntentCountable = string | { value?: string } | null | undefined;

/**
 * Count the four fields' lines, leaving the blank ones out.
 *
 * A field never holds the heading its section was cut under, so a line that starts with `#` — a shell
 * comment in a quoted command block, an issue reference like `#123` — is body and counts (d-verify2 C-2).
 */
export function intentLineCount(sections: readonly IntentCountable[], limit: number): { lines: number; over: boolean };

/** A fence longer than any backtick run in `content`, and at least `min` backticks. */
export function fenceFor(content: string, min: number): string;

/** Build the text `/spirits-intent-apply` reads, or report that nothing changed. */
export function buildPasteText(input: IntentPasteInput): IntentPasteResult;

declare const pasteSource: string;
export default pasteSource;
