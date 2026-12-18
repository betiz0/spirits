/**
 * `/spirits-intent-apply`: writing a browser-edited intent back to `intent.md` without an LLM in the way.
 *
 * The page cannot write. It builds a text, the person pastes it into the TUI, and the host hands this
 * command the text after cutting the command name off its first space (`agent-session.js:1791-1795`), so
 * **the string the handler receives starts with the change name**, not with `/spirits-intent-apply`, and
 * keeps every newline after it. The parser and its cases are written against that shape.
 *
 * What it accepts is narrow on purpose. The intent is the scope's ground truth and the request inside it
 * is the person's own words, so a write needs: the payload's own form, a change the `openspec` CLI can
 * resolve, a revision marker that still matches the file on disk, the five headings in the order the
 * intent skill writes them, and a request section whose existing part is the disk's — compared with
 * nothing normalised — with at most one fence appended after it (design Decision 8). What the file itself
 * holds is never a reason of its own: a request written with a tab or a CR applies when the payload brings
 * those characters back, and is refused when the terminal turned them into spaces and LFs, because then the
 * existing part is no longer the disk's (spec 改訂の判定, d-verify3 C-1). Anything else writes nothing and
 * says why, and a request that no longer matches sends the person to the file itself rather than rewriting
 * their words.
 *
 * Two readers arrive as injections, because their owners are sibling layers this one may not import: the
 * change directory (`verify`) and the page builder (`harness`) — design Decision 11. The intent's own shape
 * is not injected: the section cut, the fence rule, and the marker's digest come from
 * `shared/intent-document.ts`, which the page reads too, so "one section of an `intent.md`" has a single
 * definition rather than two that can drift (d-verify2 W-3, S-1, S-2).
 */

import { readFile as readTextFile, writeFile as writeTextFile } from "node:fs/promises";
import path from "node:path";
import {
	INTENT_APPLY_EDIT_DIRECTLY_REASON,
	INTENT_APPLY_FENCE_REASON,
	INTENT_APPLY_HTML_FAILED_NOTICE,
	INTENT_APPLY_HEADINGS_REASON,
	INTENT_APPLY_NEXT_STEP,
	INTENT_APPLY_NO_CHANGE_REASON,
	INTENT_APPLY_NOTICE,
	INTENT_APPLY_READ_REASON,
	INTENT_APPLY_SHAPE_REASON,
	INTENT_APPLY_SHA_PREFIX,
	INTENT_APPLY_SHA_REASON,
	INTENT_APPLY_WRITE_REASON,
	INTENT_EXTRA_REQUEST_LABEL,
	INTENT_FILE_NAME,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_STALE_NOTICE,
	INTENT_REQUEST_HEADING,
	INTENT_SECTION_HEADINGS,
} from "../constants.ts";
import type { ChangeRootAnswer } from "../shared/change-root-answer.ts";
import {
	closesFence,
	fenceOpening,
	longestBacktickRun,
	parseIntentSections,
	sha256Of,
	type IntentSection,
} from "../shared/intent-document.ts";

/** Why a payload was refused, in the words the command tells the person. */
export interface IntentApplyRejection {
	kind: "rejected";
	reason: string;
}

/** A payload this command can read: the change, the marker the page was made from, and the whole intent. */
export interface IntentApplyPayload {
	kind: "ok";
	changeName: string;
	sha256: string;
	/** The five sections as the page rebuilt them, newline form included. */
	content: string;
}

/** What `/spirits-intent-apply` answers with: what it wrote, or why it wrote nothing. */
export type IntentApplyResult =
	| { kind: "applied"; notice: string; nextStep: string; changeName: string }
	/** `intent.md` is saved and only the page would not rebuild; the intent stays written (Decision 12). */
	| { kind: "intent-saved-page-stale"; notice: string }
	| IntentApplyRejection;


/**
 * The line layout of the payload the intent page assembles: 0 the change name, 1 the revision marker,
 * 2 the fence opening, 3 the first body line (and the first line a closer can appear on).
 *
 * Defined on this reader, not in `harness/intent/html.ts`: `commands` may not import the sibling
 * `harness` layer (design Decision 11), so the writer assembles the shape from its own pieces and this
 * file names what it reads.
 */
const PAYLOAD_CHANGE_NAME_LINE = 0;
const PAYLOAD_MARKER_LINE = 1;
const PAYLOAD_FENCE_LINE = 2;
const PAYLOAD_BODY_FIRST_LINE = 3;

/**
 * Read the text the host handed the handler.
 *
 * Line 1 is the change name, line 2 the revision marker, and everything from line 3 is one fence holding
 * the whole intent. A fence word (`md`, `openspec`, nothing at all) is fine; a fence shorter than
 * three backticks is not ours, and a fence that never closes — including one whose only
 * candidate closer is a shorter run of backticks — would have its content cut in half.
 *
 * The closing line alone is not enough: a fence of three around a body that carries a run of five is not
 * a fence around that body, however tidily it ends. The page always writes one longer than the longest run
 * inside it, so a payload that arrives shorter is not one this page built (tasks 7.1, d-verify1 C-4).
 */
export function parseIntentApplyPayload(args: string): IntentApplyPayload | IntentApplyRejection {
	const lines = args.split("\n");
	const changeName = (lines[PAYLOAD_CHANGE_NAME_LINE] ?? "").trim();
	if (changeName === "" || /\s/u.test(changeName)) return { kind: "rejected", reason: INTENT_APPLY_NO_CHANGE_REASON };

	const marker = (lines[PAYLOAD_MARKER_LINE] ?? "").trim();
	if (!marker.startsWith(INTENT_APPLY_SHA_PREFIX)) return { kind: "rejected", reason: INTENT_APPLY_SHAPE_REASON };
	if (!/^[0-9a-f]{64}$/u.test(marker.slice(INTENT_APPLY_SHA_PREFIX.length))) {
		return { kind: "rejected", reason: INTENT_APPLY_SHA_REASON };
	}

	const open = fenceOpening(lines[PAYLOAD_FENCE_LINE] ?? "");
	if (open === undefined) return { kind: "rejected", reason: INTENT_APPLY_FENCE_REASON };

	for (let index = PAYLOAD_BODY_FIRST_LINE; index < lines.length; index += 1) {
		if (!closesFence(lines[index] ?? "", open)) continue;
		// Anything but a blank line after the closing fence is a payload this page did not build.
		if (lines.slice(index + 1).some((line) => line.trim() !== "")) {
			return { kind: "rejected", reason: INTENT_APPLY_SHAPE_REASON };
		}
		// The join puts back the separator `split` removed, so a body that ended with a newline keeps it and
		// the file written is the one the page assembled.
		const content = lines.slice(PAYLOAD_BODY_FIRST_LINE, index).join("\n");
		if (open.length <= longestBacktickRun(content)) {
			// The cut above is a guess, because a run of backticks this long could have closed the block
			// earlier. Nothing is written, and the reason is the fence's own.
			return { kind: "rejected", reason: INTENT_APPLY_FENCE_REASON };
		}
		return { kind: "ok", changeName, sha256: marker.slice(INTENT_APPLY_SHA_PREFIX.length), content };
	}
	// No line closed the fence, and every candidate that looked like one was shorter than the content needs.
	return { kind: "rejected", reason: INTENT_APPLY_FENCE_REASON };
}

/**
 * Whether `received` is the disk's request section with at most one fence appended after it.
 *
 * The page makes the request uneditable and adds a wider scope as one fenced block under it, so the
 * regular path can only ever produce these two shapes. Nothing is normalised on the way: a tab an editor
 * turned into spaces is a different request, and writing it would put words the person never typed into
 * the section the whole scope is judged against (design Decision 8).
 */
function appendedFenceOnly(received: string, disk: string): boolean {
	if (received === disk) return true;
	if (!received.startsWith(disk)) return false;
	const rest = received.slice(disk.length);
	// The label is the template's line, so it belongs to the form rather than to the content.
	const lead = `\n${INTENT_EXTRA_REQUEST_LABEL}\n`;
	if (!rest.startsWith(lead)) return false;

	const lines = rest.slice(lead.length).split("\n");
	// The remainder of an appended fence opens it on its very first line.
	const [remainderFenceLine = ""] = lines;
	const open = fenceOpening(remainderFenceLine);
	if (open === undefined) return false;
	for (let index = 1; index < lines.length; index += 1) {
		if (!closesFence(lines[index] ?? "", open)) continue;
		// One block and nothing after it: a second fence, or words outside the one the page wrote, is a
		// request this command cannot account for.
		return lines.slice(index + 1).every((line) => line === "");
	}
	return false;
}

/** The five headings, in the order a reading of `sections` found them, as one comparable string. */
function headingOrder(sections: readonly IntentSection[]): string {
	return sections.map((section) => section.heading).join("\n");
}

/** The order a well-formed `intent.md` reads as, which is the one a payload has to match. */
const TEMPLATE_ORDER = INTENT_SECTION_HEADINGS.join("\n");

/**
 * Write one edited intent back to `intent.md`, and rebuild the page from what it wrote.
 *
 * The order is the check: every step that fails stops the ones behind it, so nothing is written before
 * the last condition has held. `intent.md` goes first and the page after it, because the page is the copy
 * — losing it costs a stale file, while rolling the intent back would cost the person's editing.
 *
 * The intent's shape — its sections, its fences, the digest the marker carries — is not read twice with two
 * definitions: it comes from `shared/intent-document.ts`, which is the same reading the page cut its fields
 * with (d-verify2 W-3, S-1, S-2). What is still injected is the change directory (`verify` is a sibling
 * layer) and the page builder (`harness` is one too).
 */
export async function applyIntentRevision(input: {
	/** What the handler received: the change name on its first line, the intent inside a fence. */
	args: string;
	/** The session's working directory, which is where the CLI looks for a nearest root. */
	cwd: string;
	resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer>;
	/** The page's builder, from `harness/intent/html.ts` through the entry. */
	renderHtml: (html: { changeName: string; content: string; sha256: string }) => string;
	readFile?: (path: string) => Promise<string>;
	writeFile?: (path: string, content: string) => Promise<void>;
}): Promise<IntentApplyResult> {
	const readFile = input.readFile ?? ((target: string) => readTextFile(target, "utf8"));
	const writeFile = input.writeFile ?? ((target: string, content: string) => writeTextFile(target, content, "utf8"));

	const payload = parseIntentApplyPayload(input.args);
	if (payload.kind === "rejected") return payload;

	const resolved = await input.resolveChangeRoot(payload.changeName);
	if (resolved.kind !== "ok") return { kind: "rejected", reason: resolved.reason };
	// A CLI that answers with a relative `changeRoot` means relative to the directory it was asked in,
	// which is the session's, not the process's.
	const root = path.resolve(input.cwd, resolved.changeRoot);
	const intent = path.join(root, INTENT_FILE_NAME);

	let disk: string;
	try {
		disk = await readFile(intent);
	} catch {
		// No `intent.md` to revise: the change may have been archived or renamed since the page was made.
		return { kind: "rejected", reason: INTENT_APPLY_READ_REASON };
	}
	if (sha256Of(disk) !== payload.sha256) {
		// The page describes another moment of this file, and its four fields would drop whatever the person
		// changed here since it was generated.
		return { kind: "rejected", reason: INTENT_HTML_STALE_NOTICE };
	}

	const received = parseIntentSections(payload.content, INTENT_SECTION_HEADINGS);
	if (headingOrder(received) !== TEMPLATE_ORDER) {
		return { kind: "rejected", reason: INTENT_APPLY_HEADINGS_REASON };
	}
	const onDisk = parseIntentSections(disk, INTENT_SECTION_HEADINGS);
	const diskRequest = onDisk.find((section) => section.heading === INTENT_REQUEST_HEADING);
	// A file whose own sections do not read as the five is not a file to write into from a page.
	if (diskRequest === undefined || headingOrder(onDisk) !== TEMPLATE_ORDER) {
		return { kind: "rejected", reason: INTENT_APPLY_EDIT_DIRECTLY_REASON };
	}
	// The disk's own characters are not a reason to refuse. A request that holds a tab or a CR is applied
	// when the payload carries them back and refused when the terminal has already turned them into spaces
	// and LFs, and the comparison below is what tells those two apart (spec 改訂の判定, d-verify3 C-1).
	const receivedRequest = received.find((section) => section.heading === INTENT_REQUEST_HEADING)?.body ?? "";
	if (!appendedFenceOnly(receivedRequest, diskRequest.body)) {
		return { kind: "rejected", reason: INTENT_APPLY_EDIT_DIRECTLY_REASON };
	}

	// This is the one place the checks above and the write meet, and they are not one atomic step: another
	// session that read the same `intent.md` a moment ago has passed the same marker, and whoever writes last
	// wins without the other seeing a stale-page notice. Single use — one person editing one change — is the
	// precondition this command is written under (design Decision 8, d-verify2 X-1).
	try {
		await writeFile(intent, payload.content);
	} catch {
		return { kind: "rejected", reason: INTENT_APPLY_WRITE_REASON };
	}

	// The page is rebuilt from the bytes now on disk, so its marker describes the intent it shows.
	try {
		const html = input.renderHtml({
			changeName: payload.changeName,
			content: payload.content,
			sha256: sha256Of(payload.content),
		});
		await writeFile(path.join(root, INTENT_HTML_FILE_NAME), html);
	} catch {
		return { kind: "intent-saved-page-stale", notice: INTENT_APPLY_HTML_FAILED_NOTICE };
	}

	return {
		kind: "applied",
		notice: INTENT_APPLY_NOTICE,
		nextStep: INTENT_APPLY_NEXT_STEP.replace("{change}", payload.changeName),
		changeName: payload.changeName,
	};
}
