/**
 * The section structure of a Markdown report, owned once for every layer that reads one.
 *
 * Two readers meet on this reading and they may not look at each other: `harness/review/html.ts` cuts a
 * review report into the questions and mechanical findings of `review.html`, and the run-end digests cut
 * a review report and a deep verification report into their summary blocks (spec `opsx-review-digest` /
 * レビュー要点の内容と順序, `verification-report-saving` / 深い検証の run 終端ブロックは要点を描く).
 * `harness` and `verify` are sibling layers (`docs/architecture/convention-registry.md` /
 * `registry:layers`), so while the scan lived in one of them the other had to copy it, and two scans
 * disagreeing about what a section is would let one digest drop an item the other shows (design Decision 1,
 * the precedent being `shared/intent-document.ts`).
 *
 * The scan gives the two readings each reader needs:
 *
 * - `contentLines` / `sectionLines` / `blocks` drop fenced blocks entirely, which is what the review's Q
 *   and R parsing requires — a `### [Q-9]` quoted inside an example is content, not a question (spec
 *   判断事項の質問形式);
 * - `sections` keeps the document itself: every heading outside a fence carries the range of its body in
 *   the original string, so a section's text can be quoted verbatim, fences included. The `~~~text` block
 *   under `### 修正指示` is paste material, and the line-dropping scan would delete exactly it.
 */

/** Opens a fenced block: up to three spaces, then three or more backticks or tildes (an info string may follow). */
const FENCE_START = /^[ \t]{0,3}(`{3,}|~{3,})/u;

/** Closes a fenced block: the same character, at least as long, with nothing but spaces on the line. */
const FENCE_END = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/u;

/** Whether `line` ends the fence `opened` opened: the same character, at least as long, nothing else on it. */
function closesFence(line: string, opened: string): boolean {
	const marker = FENCE_END.exec(line)?.[1];
	if (marker === undefined) return false;
	return (marker[0] ?? "") === (opened[0] ?? "") && marker.length >= opened.length;
}

/** One line of a document that is outside a fenced block. */
export interface MarkdownLine {
	/** The line as written, without a trailing `\r`. */
	readonly line: string;
	/** The heading depth for a `#`..`######` line, 0 otherwise. */
	readonly rank: number;
	/** Where the line starts in the document. */
	readonly start: number;
	/** Where the next line starts, or the end of the document for the last one. */
	readonly end: number;
}

/**
 * The lines of a document that are outside a fenced block, each with its heading rank and its range.
 *
 * A `### [Q-9]` quoted inside a fenced example is content, not a question (spec 判断事項の質問形式), and so
 * is a `## 指摘` written in a quoted report. Both fence markers count — backticks and tildes — because the
 * reports quote Markdown that uses either, and an unrecognized opener would read its contents as headings.
 * A line of the same character, at least as long, with up to three leading spaces and trailing ones ends the
 * run of content, so the headings after a quoted block are read again.
 *
 * Lines are cut at LF and CRLF alike. A `\r` left behind by an LF-only split keeps every end-anchored pattern —
 * the closing fence above all — from matching, and an unclosed fence then swallows the real items that follow
 * a quote, which is how a CRLF report loses the Q and R blocks after its quoted examples.
 */
export function contentLines(markdown: string): MarkdownLine[] {
	const out: MarkdownLine[] = [];
	let fence: string | undefined;
	let start = 0;
	for (const raw of markdown.split("\n")) {
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const next = start + raw.length + 1;
		if (fence !== undefined) {
			if (closesFence(line, fence)) fence = undefined;
			start = next;
			continue;
		}
		const opened = FENCE_START.exec(line)?.[1];
		if (opened !== undefined) {
			fence = opened;
			start = next;
			continue;
		}
		const rank = /^#{1,6}/u.exec(line)?.[0].length ?? 0;
		out.push({ line, rank, start, end: Math.min(next, markdown.length) });
		start = next;
	}
	return out;
}

/** One heading of a document and the range its body occupies in the original string. */
export interface MarkdownSection {
	/** The whole heading line, trimmed, e.g. `### 修正指示` or `#### CRITICAL`. */
	readonly heading: string;
	/** The heading depth, 1..6. */
	readonly rank: number;
	/** Where the body starts: the first line after the heading. */
	readonly bodyStart: number;
	/** Where the body ends: the next heading of the same or a shallower rank, or the end of the document. */
	readonly bodyEnd: number;
}

interface OpenSection extends MarkdownSection {
	bodyEnd: number;
}

/**
 * Every heading outside a fence, each with the range of its body in `markdown`.
 *
 * The ranges are over the original string, so `markdown.slice(bodyStart, bodyEnd)` holds what the document
 * holds — fenced blocks included, unlike `sectionLines`, which drops them. A section ends at the next
 * heading of its own rank or shallower, so `### 指摘` spans its `#### CRITICAL` and friends, each of which
 * is in the list too with its own range.
 */
export function sections(markdown: string): MarkdownSection[] {
	const found: OpenSection[] = [];
	const enclosing: OpenSection[] = [];
	for (const entry of contentLines(markdown)) {
		if (entry.rank === 0) continue;
		while (enclosing.length > 0 && (enclosing[enclosing.length - 1]?.rank ?? 0) >= entry.rank) {
			const closed = enclosing.pop();
			if (closed !== undefined) closed.bodyEnd = entry.start;
		}
		const section: OpenSection = {
			heading: entry.line.trim(),
			rank: entry.rank,
			bodyStart: Math.min(entry.end, markdown.length),
			bodyEnd: markdown.length,
		};
		found.push(section);
		enclosing.push(section);
	}
	return found;
}

/** The lines of one `##` section of a review report, its heading excluded, fenced content dropped. */
export function sectionLines(markdown: string, heading: string): string[] {
	const out: string[] = [];
	let inside = false;
	for (const entry of contentLines(markdown)) {
		if (entry.rank === 2) {
			inside = entry.line.trim() === heading;
			continue;
		}
		if (inside) out.push(entry.line);
	}
	return out;
}

/** Where one line of a block's field goes: the key is the text before the first colon. */
const FIELD_HEAD = /^\s*-\s*([^:：]+)[:：]\s*(.*)$/u;

/** The `- <key>: value` fields of one block, in the order they appear. */
export function fields(lines: readonly string[]): Map<string, string> {
	const found = new Map<string, string>();
	for (const line of lines) {
		const head = FIELD_HEAD.exec(line);
		if (head?.[1] !== undefined && !found.has(head[1])) found.set(head[1], (head[2] ?? "").trim());
	}
	return found;
}

/** A question or finding heading: `### [Q-3] …` / `### [R-1] …`, and nothing shallower or deeper. */
const ITEM_HEADING = /^### \[([QR]-\d+)\]\s*(.*)$/u;

/** One block of a review report's section: its number, the rest of its heading, and its body lines. */
export interface ReviewBlock {
	readonly id: string;
	readonly title: string;
	readonly lines: string[];
}

/** The blocks of a section, keyed by their `### [X-n]` heading. */
export function blocks(markdown: string, heading: string): ReviewBlock[] {
	const found: ReviewBlock[] = [];
	let current: ReviewBlock | undefined;
	for (const line of sectionLines(markdown, heading)) {
		const named = ITEM_HEADING.exec(line);
		if (named?.[1] !== undefined) {
			current = { id: named[1], title: (named[2] ?? "").trim(), lines: [] };
			found.push(current);
			continue;
		}
		current?.lines.push(line);
	}
	return found;
}

/** One option line of a question, as SKILL.md 1.3 fixes the form: `1. <name>: <description>`. */
const OPTION_LINE = /^[ \t]*\d+[.)]\s+(.*)$/u;

/** The `- 選択肢:` heading, which is the only field whose lines are read as options. */
const OPTION_FIELD_HEAD = /^[ \t]*-\s*選択肢\s*[:：]/u;

/**
 * The numbered lines inside one question's `- 選択肢:` field, which is the only place options are read from.
 */
export function optionTexts(lines: readonly string[]): string[] {
	const start = lines.findIndex((line) => OPTION_FIELD_HEAD.test(line));
	if (start < 0) return [];
	const found: string[] = [];
	for (const line of lines.slice(start + 1)) {
		// The next field or the next question closes the list: a numbered line under `- 判断材料:` is a piece
		// of evidence, not an option to choose (design Decision 5).
		if (ITEM_HEADING.test(line) || FIELD_HEAD.test(line)) break;
		const text = OPTION_LINE.exec(line)?.[1];
		if (text !== undefined) found.push(text);
	}
	return found;
}

/** One option as the review wrote it: `1. <name>: <description>`, with both halves on the line. */
function parseOption(text: string): { name: string; description: string } | undefined {
	const split = text.indexOf(":");
	const colon = split < 0 ? text.indexOf("：") : split;
	if (colon <= 0) return undefined;
	const name = text.slice(0, colon).trim();
	const description = text.slice(colon + 1).trim();
	if (name === "" || description === "") return undefined;
	return { name, description };
}

/** The section the questions live in, as the review skill writes it. */
export const QUESTION_SECTION = "## 利用者の判断事項";

/** The section the findings live in, as the review skill writes it. */
export const FINDING_SECTION = "## 指摘";

/** The section the review opens with, quoted first into the run-end digest (spec レビュー要点の内容と順序). */
export const REVIEW_OVERVIEW_SECTION = "## 総評";

/** The verdict that puts a finding in the mechanical list, matched whole so that 「要判断（機械的に決められない）」 stays a decision. */
const MECHANICAL_VERDICT = "機械的";

/**
 * What a question holds, as the page shows it and as `paste.js` reads it back.
 *
 * The shapes moved out of `harness/review/html.ts` with their reader: the review digest is a second reader
 * of the same questions, and html.ts must not become its source (design Decision 1).
 */
export interface ReviewQuestion {
	/** The heading's own number, e.g. `Q-1`. */
	readonly id: string;
	/** The rest of its heading line, which names the finding it was raised for. */
	readonly title: string;
	/** The question itself, from `- 問い:`. */
	readonly ask: string;
	/** The facts to weigh, from `- 判断材料:`. May be empty. */
	readonly rationale: string;
	/** The reviewer's recommendation, from `- 推奨:`. Display only, never a pre-selected choice. */
	readonly recommendation: string;
	/** The numbered options, empty for a question whose options do not hold the fixed form. */
	readonly options: readonly { name: string; description: string }[];
}

/** One mechanical finding, listed so the update text can carry it without opening the review again. */
export interface ReviewFinding {
	/** The heading's own number, e.g. `R-2`. */
	readonly id: string;
	/** The severity from its heading line, before the viewpoint code. */
	readonly severity: string;
	/** The `- 対象:` line. */
	readonly target: string;
	/** The `- 修正の方向性:` line. */
	readonly direction: string;
}

/**
 * The questions of a review report, in the order it wrote them.
 *
 * A heading is the only thing that opens a block; everything else in the section belongs to the block above
 * it. A question whose `- 選択肢:` field carries no numbered line gets no options, and the page then shows
 * only its free input — an option list in some other shape is a missing list, not a broken page (spec
 * 選択肢が無い Q は自分の案だけ).
 */
export function parseReviewQuestions(markdown: string): ReviewQuestion[] {
	return blocks(markdown, QUESTION_SECTION).map((block) => {
		const held = fields(block.lines);
		const options: { name: string; description: string }[] = [];
		for (const text of optionTexts(block.lines)) {
			const option = parseOption(text);
			if (option !== undefined) options.push(option);
		}
		return {
			id: block.id,
			title: block.title,
			ask: held.get("問い") ?? "",
			rationale: held.get("判断材料") ?? "",
			recommendation: held.get("推奨") ?? "",
			options,
		};
	});
}

/**
 * The findings whose fix needs no decision.
 *
 * `- 判断:` is the gate and it is matched whole: `機械的` is listed, anything else is not — including a
 * hedged verdict such as `要判断（機械的に決められない）`, which says a human has to choose (spec 判断事項の
 * 質問形式 / 機械的な R-n の一覧).
 */
export function parseMechanicalFindings(markdown: string): ReviewFinding[] {
	return blocks(markdown, FINDING_SECTION)
		.filter((block) => (fields(block.lines).get("判断") ?? "") === MECHANICAL_VERDICT)
		.map((block) => {
			const held = fields(block.lines);
			return {
				id: block.id,
				severity: (block.title.split("|")[0] ?? "").trim(),
				target: held.get("対象") ?? "",
				direction: held.get("修正の方向性") ?? "",
			};
		});
}
