/**
 * The review run's digest block: what the terminal adds after a review report it would otherwise drown in.
 *
 * A review run's final answer is already on the screen, and a long one pushes the conversation aside just
 * like the deep verification's wall of text did. This layer does not touch that answer: it appends one
 * short block after it, extracted from the same text by the same section reading the review page uses
 * (`shared/markdown-sections.ts`), so a run that never wrote `review.html` still gets its digest (spec
 * `opsx-review-digest` / review.html を書かない run でも出る). The summary is a fixed extraction, never a
 * model's retelling — the answer already exists in full on the screen (intent 決めたこと 1).
 *
 * The composition order is fixed by the spec: the overview section whole, then every question of
 * `parseReviewQuestions` with its ask and its full option list (these are what the person answers, so they
 * are never shortened), then one line per finding of `## Findings` — ID, severity, problem sentence. Over the
 * character budget the Major and Minor lines collapse into the same merged line the deep verification uses,
 * which keeps every one of their IDs; Blocker lines, the questions, and the overview are never dropped, and
 * a summary still over budget after that one stage goes out uncut (design Decision 6).
 *
 * The block has no folded state: unlike the verification report there is no file behind it to expand to —
 * the full answer is what the screen already shows — so its renderer draws the same summary in every
 * expansion state, and `agent_settled` appends exactly one per clean run (design Decision 7).
 */

import {
	getMarkdownTheme,
	type CustomEntry,
	type EntryRenderOptions,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";
import {
	DIGEST_CHAR_BUDGET,
	escapeTerminalControlChars,
	REVIEW_DIGEST_HEADING,
	REVIEW_DIGEST_MERGED_GROUP,
	REVIEW_FINDING_PROBLEM_FIELD,
	REVIEW_SEVERITY_MAJOR,
	REVIEW_SEVERITY_MINOR,
	digestMergedLine,
} from "../../constants.ts";
import {
	blocks,
	FINDING_SECTION,
	fields,
	parseReviewQuestions,
	type MarkdownSection,
	REVIEW_OVERVIEW_SECTION,
	type ReviewBlock,
	type ReviewQuestion,
	sections,
} from "../../shared/markdown-sections.ts";
import type { Component } from "../../types/host.ts";

/** One displayed review summary: the block's text and the change name written in its heading. */
export interface ReviewDigestTranscriptData {
	/** The change the input named; empty for a run that named none, whose heading is the label alone. */
	changeName: string;
	/** The composed summary, drawn in every expansion state. */
	digest: string;
}

/** One finding of the digest's list: its line, and whether the over-budget merge may take it. */
interface DigestItem {
	readonly id: string;
	readonly line: string;
	readonly mergeable: boolean;
}

/** One finding's digest line: ID, severity, problem sentence — or the ID alone with no readable problem. */
function findingItem(block: ReviewBlock): DigestItem {
	const severity = (block.title.split("|")[0] ?? "").trim();
	// The two named severities are mergeable whatever their own lines hold (spec Major と Minor が統合される):
	// an ID-only finding of a merged severity goes into the merged line, so one finding never gets both an ID
	// line and a place in the count. The ID-only shape itself stays for the summaries that are not merged
	// (spec 問題の文が取れない指摘は ID だけ).
	const mergeable = severity === REVIEW_SEVERITY_MAJOR || severity === REVIEW_SEVERITY_MINOR;
	const problem = fields(block.lines).get(REVIEW_FINDING_PROBLEM_FIELD) ?? "";
	if (problem === "") return { id: block.id, line: `- ${block.id}`, mergeable };
	const line = severity === "" ? `- ${block.id} ${problem}` : `- ${block.id} (${severity}) ${problem}`;
	return { id: block.id, line, mergeable };
}

/** One question as the digest shows it: its own heading, its ask, and every option it parsed. */
function questionBlock(question: ReviewQuestion): string {
	const lines: string[] = [question.title === "" ? `### [${question.id}]` : `### [${question.id}] ${question.title}`];
	if (question.ask !== "") lines.push(`- Question: ${question.ask}`);
	if (question.options.length > 0) {
		lines.push("- Options:");
		question.options.forEach((option, index) => lines.push(`  ${index + 1}. ${option.name}: ${option.description}`));
	}
	return lines.join("\n");
}

/** One quoted section of the report: its own heading line over its own body, ends trimmed. */
function quoted(markdown: string, section: MarkdownSection): string {
	const body = markdown.slice(section.bodyStart, section.bodyEnd).trim();
	return body === "" ? section.heading : `${section.heading}\n${body}`;
}

/**
 * The digest of one review report, or undefined when it cannot be built.
 *
 * Undefined means "no block": a report without the overview section or without `## Findings` is not a review
 * this layer can summarize (spec 節が見つからなければブロックを出さない). Otherwise the composed summary
 * goes out with its over-budget stage applied: the Major and Minor lines replaced by one merged line in
 * {@link digestMergedLine}'s form, and — still over after that — the whole thing uncut.
 */
export function buildReviewDigest(answer: string): string | undefined {
	const doc = sections(answer);
	const overview = doc.find((section) => section.heading === REVIEW_OVERVIEW_SECTION);
	// Both anchors or nothing: an answer without the overview section or without `## Findings` outside a fence
	// is not a review this layer summarizes (spec 節が見つからなければブロックを出さない).
	if (overview === undefined || !doc.some((section) => section.heading === FINDING_SECTION)) return undefined;
	const items = blocks(answer, FINDING_SECTION).map(findingItem);

	const questions = parseReviewQuestions(answer).map(questionBlock);

	/** The summary with the finding list in the shape it is built with. */
	const compose = (itemsText: string): string => {
		const parts: string[] = [quoted(answer, overview)];
		if (questions.length > 0) parts.push(questions.join("\n\n"));
		if (itemsText !== "") parts.push(itemsText);
		return parts.join("\n\n");
	};

	let base = compose(items.map((item) => item.line).join("\n"));
	const merged = items.filter((item) => item.mergeable);
	if (base.length > DIGEST_CHAR_BUDGET && merged.length > 0) {
		const kept = items.filter((item) => !item.mergeable).map((item) => item.line);
		base = compose([...kept, digestMergedLine(REVIEW_DIGEST_MERGED_GROUP, merged.length, merged.map((item) => item.id))].join("\n"));
	}
	return base;
}

/**
 * Draw one review digest entry: the label over the summary.
 *
 * The heading names the change when the run was asked about one and stands alone otherwise; both it and
 * the body pass through the control-character neutralizing before they reach the terminal, because the
 * summary quotes the model's report and the change name is unresolved input (design Decision 8). Like
 * the intent display's renderer this one ignores the expansion state entirely — there is no second
 * rendering of a file behind this block to switch to.
 *
 * Nothing here throws. The host draws an error box for a renderer that does, and a summary that cannot be
 * drawn is no reason to take the conversation down with it.
 */
export function renderReviewDigestTranscript(
	entry: CustomEntry<ReviewDigestTranscriptData>,
	_options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const digest = typeof data?.digest === "string" ? data.digest : "";
		if (digest === "") return undefined;
		const changeName = typeof data?.changeName === "string" ? escapeTerminalControlChars(data.changeName, { keepNewlines: true }) : "";
		const box = new Box(1, 0);
		box.addChild(new Text(theme.fg("accent", changeName === "" ? REVIEW_DIGEST_HEADING : `${REVIEW_DIGEST_HEADING} ${changeName}`), 0, 0));
		box.addChild(new Markdown(escapeTerminalControlChars(digest, { keepNewlines: true }), 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}
