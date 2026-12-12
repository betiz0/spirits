/**
 * The browser side of an intent edit page: the pure functions that turn what the person edited into the
 * text `/spirits-intent-apply` reads back.
 *
 * This file is the product, not a copy of it. The page embeds it as a source string (Bun's text loader,
 * `html.ts`) and `bun test` imports it as a module, so the shape of a paste text has exactly one
 * implementation and the case that pins it runs the code the browser runs (design Decision 5). That is
 * why it is plain JavaScript: it has to survive being pasted into a module script element with no build
 * step, and it has to stay importable where `node:` specifiers do not exist. Nothing in it may spell an
 * HTML script tag either, opening or closing: this file's own text is what goes inside one.
 *
 * Nothing here touches the DOM or a browser API. The page hands over strings and gets strings and
 * numbers back, which is what keeps the whole form of the wire readable from a test.
 *
 * The words and numbers of the wire form — the command's own name, the revision marker's prefix, the line
 * ceiling, the shortest fence, and the label of the extra-request field — belong to `src/constants.ts`. This
 * file holds none of them: the page carries them in its embedded data and hands them in, so a rename on the
 * product side cannot leave a page calling a command nobody registers or writing a marker its command would
 * not read (d-verify2 W-3). A call that names none of them is a wiring mistake, and it fails here rather
 * than as a payload nobody can parse.
 */

/** The caller's wiring, read once: the four words and numbers the payload's form is made of. */
function wireForm(input) {
	const command = input.command;
	const shaPrefix = input.shaPrefix;
	const fenceMin = input.fenceMin;
	const extraLabel = input.extraLabel;
	const missing =
		typeof command !== "string" || command === "" || typeof shaPrefix !== "string" || shaPrefix === "" || !Number.isFinite(fenceMin) ||
		typeof extraLabel !== "string" || extraLabel === "";
	if (missing) {
		// A page built without them would write `/undefined …` into the terminal, so say which wiring is
		// missing instead of leaving a payload that no command reads.
		throw new TypeError("buildPasteText needs the command name, the marker prefix, the fence floor, and the extra-request label from the caller");
	}
	return { command, shaPrefix, fenceMin, extraLabel };
}

/**
 * The body of one section, out of whatever the caller holds.
 *
 * A section arrives either as its text or as an entry of the page's `{ initial, value }` list, which is
 * the pair the "has anything changed at all" reading needs. Both readers want the text, and both call
 * sites read the same shape, so a plain string is accepted too.
 */
function bodyOf(section) {
	if (typeof section === "string") return section;
	if (section === null || section === undefined) return "";
	const value = section.value;
	return typeof value === "string" ? value : "";
}

/** The text a field holds, with the whitespace around it cut off. */
function trimmed(value) {
	return String(value === null || value === undefined ? "" : value).replace(/^\s+/u, "").replace(/\s+$/u, "");
}

/**
 * What a browser hands back for text it was given: the same characters, with every line ending turned into LF.
 *
 * A textarea normalises its value the moment one is set, so the field of a page made from a CRLF file
 * holds LF where the file holds CRLF. `initial` keeps the file's own bytes, and this is what the field
 * can hold without anyone typing anything (d-verify2 C-3).
 */
function fieldForm(value) {
	return String(value).replace(/\r\n?/gu, "\n");
}

/**
 * Count the intent body's lines, the way the intent skill and the review count them.
 *
 * A blank line is spacing rather than content, and the request section is not one of the four, so the
 * caller hands over the four fields only. The ceiling arrives as an argument so the page reads the
 * product's `INTENT_LINE_LIMIT` rather than a number of its own (design Decision 10).
 *
 * Everything else in a field is counted, whatever the line starts with. A field never holds the heading its
 * section was cut under, so there is no structure left inside a field to leave out — and that is what keeps
 * this the same count as the intent skill's own ceiling rather than a second rule: the heading that ceiling
 * excludes is exactly the one a field does not contain. A line that starts with a hash is body: `#123` is an issue reference
 * somebody wrote, and a shell comment inside a quoted command block is body too, wherever the fence around
 * it starts and stops. Treating a leading `#` as structure counted a 61-line intent as 60 and then stayed
 * quiet at the ceiling (d-verify1 C-2, d-verify2 C-2).
 *
 * @param {readonly unknown[]} sections the four sections, as text or as `{ value }`
 * @param {number} limit the ceiling counted against
 * @returns {{ lines: number, over: boolean }} the total and whether it is over the ceiling
 */
export function intentLineCount(sections, limit) {
	let lines = 0;
	for (const section of sections ?? []) {
		for (const line of bodyOf(section).split("\n")) {
			if (line.trim() === "") continue;
			lines += 1;
		}
	}
	return { lines, over: lines > limit };
}

/**
 * A fence long enough to hold `content`, at least `min` backticks.
 *
 * An intent can carry a code fence of its own — a command block, or this file's own form quoted in an
 * example — and a fence of the same length closes on the line it was meant to protect. So the fence is
 * one longer than the longest backtick run inside it and never shorter than the floor.
 *
 * @param {string} content the text to be enclosed
 * @param {number} min the shortest fence allowed — the product's `INTENT_FENCE_MIN`, handed in
 * @returns {string} the backticks of one fence line
 */
export function fenceFor(content, min) {
	if (!Number.isFinite(min)) throw new TypeError("fenceFor needs the shortest fence from the caller");
	let longest = 0;
	const runs = String(content ?? "").match(/`+/g);
	if (runs !== null) {
		for (const run of runs) longest = run.length > longest ? run.length : longest;
	}
	return "`".repeat(longest + 1 > min ? longest + 1 : min);
}

/**
 * One editable section as it stands in a file: the template's heading, then that section's own text.
 *
 * Nothing is trimmed. The whitespace around a body belongs to the Markdown it came from — an indented
 * block is a code block, the spaces at a line's end are part of the line — and a write is meant to change
 * the fields the person edited and nothing else (d-verify1 C-3). What the section still needs is the line
 * break under its heading, which {@link breakBefore} supplies for the heading that follows.
 */
function sectionText(heading, text) {
	return `${heading}\n${text}`;
}

/**
 * What one field of the page contributes: the text to write, and whether the person touched it.
 *
 * A field is untouched when it holds what the page put there, either byte for byte or as the browser
 * rewrites it on assignment (`{@link fieldForm}`): a page made from a CRLF intent had every field differ
 * from its own generated body and built a write-back of a file nobody edited, with its line endings
 * changed (d-verify2 C-3). An untouched field writes `initial`, the disk's bytes, so the normalisation a
 * browser does for display never reaches the file through a field nobody edited.
 */
function readField(section) {
	const initial = String(section === null || section === undefined ? "" : section.initial ?? "");
	const value = bodyOf(section);
	if (value === initial || value === fieldForm(initial)) return { text: initial, edited: false };
	return { text: value, edited: true };
}

/** The break a heading needs before it: the newline the text before it did not leave, and no other. */
function breakBefore(text) {
	return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

/**
 * The one block a wider scope arrives as: the label, then the extra request inside its own fence.
 *
 * The request itself is never edited in the page, so an addition is written *after* it, and the apply
 * side reads it as the only thing that may follow the section as it stands on disk (design Decision 8).
 * This fence is sized to the addition alone; the fence around the whole text is sized to everything and
 * comes out longer, which is what keeps an addition carrying a fence from closing the outer one.
 */
function extraRequestBlock(extraRequest, extraLabel, fenceMin) {
	const extra = String(extraRequest ?? "").replace(/\s+$/u, "");
	if (extra === "") return "";
	const fence = fenceFor(extra, fenceMin);
	return `\n${extraLabel}\n${fence}\n${extra}\n${fence}\n`;
}

/**
 * Build the text that carries an edited intent back to `intent.md`.
 *
 * With nothing edited there is nothing to write, and saying so is the answer: no text, no command, no
 * change. Otherwise the text is the command's own payload — the change name on the first line, because
 * the host cuts the command name off a command line and hands the rest over; the revision marker on the
 * second, so a page made from an older `intent.md` is refused; then the whole intent of all five
 * sections inside one fence.
 *
 * The headings come from the template the page was generated with, never from the edited values: what a
 * person edits is a section's body, and the shape of the file is not theirs to change. Everything before
 * the first heading — the `# Intent` title and whatever the person put under it — is not a field either,
 * so it comes back as {@link preamble} and is written as the page read it (d-verify1 C-3). A field nobody
 * touched is written the same way, from its own {@link IntentPasteSection.initial}: the only bytes that
 * reach the file are the ones a field actually holds after somebody typed in it (d-verify2 C-3).
 *
 * @param {{
 *   changeName: string,
 *   sha256: string,
 *   command: string,
 *   shaPrefix: string,
 *   sections: readonly { initial: string, value: string }[],
 *   originalRequest: string,
 *   extraRequest: string,
 *   headings: readonly string[],
 *   limit: number,
 *   fenceMin: number,
 *   extraLabel: string,
 *   preamble?: string,
 * }} input the page's data and what its fields hold now
 * @returns {{ kind: "unchanged" } | { kind: "text", text: string }} the payload, or the fact that there is nothing to send
 */
export function buildPasteText(input) {
	const { command, shaPrefix, fenceMin, extraLabel } = wireForm(input);
	const headings = input.headings ?? [];
	const extra = trimmed(input.extraRequest ?? "");
	const fields = (input.sections ?? []).map(readField);
	if (extra === "" && fields.every((field) => !field.edited)) return { kind: "unchanged" };

	// The document is rebuilt as preamble + (heading, body) × 5, so every byte that is not an edited field
	// or an addition is the byte the page was generated from. `breakBefore` supplies only the newline a
	// heading needs when the text before it stopped without one.
	let whole = typeof input.preamble === "string" ? input.preamble : "";
	for (let index = 0; index < fields.length; index += 1) {
		whole = breakBefore(whole) + sectionText(headings[index], fields[index].text);
	}
	// The request section keeps the disk's bytes: the heading is the template's, the body is what the page
	// was generated from, and an addition is appended after it rather than written into it.
	whole = breakBefore(whole) + `${headings[fields.length]}\n${String(input.originalRequest ?? "")}${extraRequestBlock(extra, extraLabel, fenceMin)}`;
	const fence = fenceFor(whole, fenceMin);
	return { kind: "text", text: `/${command} ${input.changeName}\n${shaPrefix}${input.sha256}\n${fence}\n${whole}\n${fence}\n` };
}
