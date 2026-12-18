/**
 * The deep verification report's digest: what the run-end block shows while it is folded.
 *
 * A saved report can run to hundreds of lines, and the full body pushed the conversation aside (spec
 * `verification-report-saving` / 深い検証の run 終端ブロックは要点を描く). The block keeps two renderings:
 * this summary while folded, and the whole file again under the expand operation. The summary is a fixed
 * extraction, never a model's retelling — the report already exists in full on disk, and anything a model
 * wrote about it could name items the report does not (intent 決めたこと 1).
 *
 * The composition order is fixed by the spec: the verdict, then every SPEC entry whose `Ruling:` is
 * `needs user decision` quoted whole (a person answers those before anything else, so no shortening), then one
 * line per CRITICAL, SPEC, WARNING and unverified item, then the counts of SUGGESTION and of the items not
 * counted in the verdict, then Next Steps as it stands — and finally `### Fix Instructions`, whole with its
 * fence, which is paste material and therefore outside the character budget (design Decision 6).
 *
 * The reading is the shared one (`shared/markdown-sections.ts`): headings are found outside fences only,
 * and ranges are over the original string, which is what lets the `~~~text` under `### Fix Instructions` be
 * quoted verbatim while a `#### CRITICAL` written inside a quote stays content (design Decision 1).
 *
 * Nothing here invents structure the skill does not write: a report without `### Verdict` or `### Findings` gets no
 * digest at all — the caller then shows the full text as it did before this file existed (spec
 * 節が見つからなければ全文) — and an item whose summary cannot be read still appears, by its ID alone, so a
 * format deviation never silently deletes a finding.
 */

import { contentLines, sections, type MarkdownLine, type MarkdownSection } from "../shared/markdown-sections.ts";
import {
	DIGEST_CHAR_BUDGET,
	SPEC_VERDICT_USER_DECISION,
	VERIFY_REPORT_HEADING_FINDINGS,
	VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS,
	VERIFY_REPORT_HEADING_NEXT_STEPS,
	VERIFY_REPORT_HEADING_NOT_COUNTED,
	VERIFY_REPORT_HEADING_UNVERIFIED,
	VERIFY_REPORT_HEADING_VERDICT,
	VERIFY_REPORT_NOT_COUNTED_NAME,
	VERIFY_REPORT_SEVERITY_CRITICAL,
	VERIFY_REPORT_SEVERITY_SPEC,
	VERIFY_REPORT_SEVERITY_SUGGESTION,
	VERIFY_REPORT_SEVERITY_WARNING,
	digestMergedLine,
} from "../constants.ts";

/**
 * One item of a severity group or of Unverified Items, in the document's own offsets.
 *
 * `summary` is the bold heading text after the ID; it is empty for an item whose summary cannot be read,
 * which still earns its line, with the ID alone (spec 要約を取れない指摘は ID だけ). `entryEnd` is where the
 * next item starts (or the group ends), so {@link asksUser} can read this item's own body lines.
 */
interface ReportItem {
	readonly id: string;
	readonly summary: string;
	readonly start: number;
	readonly end: number;
}

/** The two characters a bold heading opens and closes with. */
const BOLD = "**";

/**
 * An item line: `- **[C-1] …` — the ID is the bracket, and the summary runs to the bold's own close.
 *
 * Only a flush-left bullet is an item: a `  - [既存](x)` field inside one entry is that entry's content, not
 * the next finding (d-verify1 C-1), which is what lets the whole SPEC entry be quoted below. The summary is
 * cut at the entry's own close — the first `**` after the ID, not the last one on the line — so a code span
 * holding an asterisk (`path/*`) keeps its text (d-verify1 C-2), a second emphasis pair further along the
 * line stays out of the summary (d-verify2 C-1), and only an entry with no closing `**` reads as ID-only.
 */
const ITEM_HEAD = /^-\s*\*\*\[([^\]]+)\]/u;

/** The fallback for an item that is not written bold: enough to read the ID, so it is never dropped. */
const ITEM_ID = /^-\s*\[([^\]]+)\]/u;

/** The verdict a SPEC entry states after its recommendation: `… Ruling: decided.` / `Ruling: needs user decision`. */
const DECISION_FIELD = /Ruling\s*[:：]\s*([^。.\r\n]+)/u;

/** The heading of one severity group, as the report writes it. */
function severityHeading(name: string): string {
	return `#### ${name}`;
}

/** The first section written with this exact heading line. */
function sectionNamed(all: readonly MarkdownSection[], heading: string): MarkdownSection | undefined {
	return all.find((section) => section.heading === heading);
}

/** The items between two offsets of the document, in order, each ending where the next begins. */
function itemsInRange(lines: readonly MarkdownLine[], from: number, to: number): ReportItem[] {
	const found: { id: string; summary: string; start: number }[] = [];
	for (const line of lines) {
		if (line.start >= to) break;
		if (line.start < from) continue;
		const bold = ITEM_HEAD.exec(line.line);
		if (bold?.[1] !== undefined) {
			const openedAt = (bold.index ?? 0) + bold[0].length;
			// The entry's own closing `**`: the first one after the ID. Scanning from the end would run past
			// a second emphasis pair later in the line and pull the entry's body into its summary.
			const closedAt = line.line.indexOf(BOLD, openedAt);
			found.push({
				id: bold[1],
				summary: closedAt >= openedAt ? line.line.slice(openedAt, closedAt).trim() : "",
				start: line.start,
			});
			continue;
		}
		const plain = ITEM_ID.exec(line.line);
		if (plain?.[1] !== undefined) found.push({ id: plain[1], summary: "", start: line.start });
	}
	return found.map((item, index): ReportItem => ({ ...item, end: found[index + 1]?.start ?? to }));
}

/** Whether this SPEC entry asks a person: its own lines state `Ruling: needs user decision` whole, emphasis aside. */
function asksUser(markdown: string, lines: readonly MarkdownLine[], item: ReportItem): boolean {
	for (const line of lines) {
		if (line.start >= item.end) break;
		if (line.start < item.start) continue;
		const value = DECISION_FIELD.exec(line.line)?.[1];
		// The verdict is compared with its Markdown emphasis removed, so a report that writes
		// `Ruling: **needs user decision**` asks exactly like one that writes it bare (d-verify1 C-1).
		if (value !== undefined && value.replace(/[*_]/gu, "").trim() === SPEC_VERDICT_USER_DECISION) return true;
	}
	return false;
}

/** One listed item's digest line: its ID, then its summary when there is one. */
function itemLine(item: ReportItem): string {
	return item.summary === "" ? `- ${item.id}` : `- ${item.id} ${item.summary}`;
}

/** The count-only digest line of a group nobody lists item by item. */
function countLine(name: string, count: number): string {
	return `- ${name}: ${count} 件`;
}

/** One quoted section of the report: its own heading line over its own body, ends trimmed. */
function quoted(markdown: string, section: MarkdownSection): string {
	const body = markdown.slice(section.bodyStart, section.bodyEnd).trim();
	return body === "" ? section.heading : `${section.heading}\n${body}`;
}

/**
 * The digest of one deep verification report, or undefined when it cannot be built.
 *
 * Undefined means "no digest": the block stays what it was before this file — the whole text in every
 * expansion state (spec 節が見つからなければ全文). Otherwise the composed summary is returned, its length
 * measured with `String.length` against {@link DIGEST_CHAR_BUDGET} without the `### Fix Instructions` body; over the
 * budget, the WARNING item lines collapse into one merged line naming every ID and the result goes out as
 * it then stands, cut or not (design Decision 6: merging is the single collapsing stage).
 */
export function buildVerifyDigest(markdown: string): string | undefined {
	const doc = sections(markdown);
	const verdict = sectionNamed(doc, VERIFY_REPORT_HEADING_VERDICT);
	const findings = sectionNamed(doc, VERIFY_REPORT_HEADING_FINDINGS);
	if (verdict === undefined || findings === undefined) return undefined;

	const outsideFence = contentLines(markdown);

	/** The severity group the findings section actually holds, if any. */
	const group = (name: string): MarkdownSection | undefined => {
		const found = sectionNamed(doc, severityHeading(name));
		if (found === undefined) return undefined;
		return found.bodyStart >= findings.bodyStart && found.bodyEnd <= findings.bodyEnd ? found : undefined;
	};

	const criticalSection = group(VERIFY_REPORT_SEVERITY_CRITICAL);
	const critical =
		criticalSection === undefined ? [] : itemsInRange(outsideFence, criticalSection.bodyStart, criticalSection.bodyEnd);
	const warningSection = group(VERIFY_REPORT_SEVERITY_WARNING);
	const warning =
		warningSection === undefined ? [] : itemsInRange(outsideFence, warningSection.bodyStart, warningSection.bodyEnd);
	const unverified = sectionNamed(doc, VERIFY_REPORT_HEADING_UNVERIFIED);
	const unverifiedItems =
		unverified === undefined ? [] : itemsInRange(outsideFence, unverified.bodyStart, unverified.bodyEnd);

	// The SPEC entries split in two: a `needs user decision` one is quoted whole — its own question and option
	// lines as written, not the review report's `- Options:` shape (spec 判断が要る SPEC は省略しない) — and the
	// rest join the plain list.
	const specSection = group(VERIFY_REPORT_SEVERITY_SPEC);
	const specItems = specSection === undefined ? [] : itemsInRange(outsideFence, specSection.bodyStart, specSection.bodyEnd);
	const askedSpecs = specItems.filter((item) => asksUser(markdown, outsideFence, item));
	const askedRanges = new Set(askedSpecs.map((item) => item.start));
	const plainSpecs = specItems.filter((item) => !askedRanges.has(item.start));

	// The groups the digest only counts. A group the report does not write contributes no line at all:
	// saying `0 件` about a section that was never there would report a fact the report does not hold.
	const suggestion = group(VERIFY_REPORT_SEVERITY_SUGGESTION);
	const suggestionCount =
		suggestion === undefined ? undefined : itemsInRange(outsideFence, suggestion.bodyStart, suggestion.bodyEnd).length;
	const notCounted = sectionNamed(doc, VERIFY_REPORT_HEADING_NOT_COUNTED);
	const notCountedTotal =
		notCounted === undefined ? undefined : itemsInRange(outsideFence, notCounted.bodyStart, notCounted.bodyEnd).length;
	const nextSteps = sectionNamed(doc, VERIFY_REPORT_HEADING_NEXT_STEPS);

	/** The summary without the fix instructions, with the WARNING group in the shape it is built with. */
	const compose = (warningLines: string): string => {
		const blocks: string[] = [quoted(markdown, verdict)];
		for (const item of askedSpecs) {
			const block = markdown.slice(item.start, item.end).trim();
			if (block !== "") blocks.push(block);
		}
		const listed = [
			critical.map(itemLine).join("\n"),
			plainSpecs.map(itemLine).join("\n"),
			warningLines,
			unverifiedItems.map(itemLine).join("\n"),
		].filter((part) => part !== "");
		if (listed.length > 0) blocks.push(listed.join("\n"));
		const counts: string[] = [];
		if (suggestionCount !== undefined) counts.push(countLine(VERIFY_REPORT_SEVERITY_SUGGESTION, suggestionCount));
		if (notCountedTotal !== undefined) counts.push(countLine(VERIFY_REPORT_NOT_COUNTED_NAME, notCountedTotal));
		if (counts.length > 0) blocks.push(counts.join("\n"));
		if (nextSteps !== undefined) blocks.push(quoted(markdown, nextSteps));
		return blocks.join("\n\n");
	};

	let base = compose(warning.map(itemLine).join("\n"));
	if (base.length > DIGEST_CHAR_BUDGET && warning.length > 0) {
		base = compose(digestMergedLine(VERIFY_REPORT_SEVERITY_WARNING, warning.length, warning.map((item) => item.id)));
	}

	const fix = sectionNamed(doc, VERIFY_REPORT_HEADING_FIX_INSTRUCTIONS);
	if (fix === undefined) return base;
	return `${base}\n\n${quoted(markdown, fix)}`;
}
