/**
 * The types of `paste.js`, which is a plain JavaScript file and so carries none of its own.
 *
 * Two readers meet at this one declaration. The page imports the file as *text*
 * (`import pasteSource from "./paste.js" with { type: "text" }`) to embed it in the page, which is the
 * default export below; `test/harness-review-paste.test.ts` imports the same specifier as a *module* and
 * calls the named functions. Both spellings have to typecheck from one file, because mixing a text import
 * and a module import of one specifier inside a single file makes `bun build` fail (intent's 12.5).
 */

/** One option of one question, with the description the review wrote beside it. */
export interface ReviewQuestionOption {
	/** The option's name, as the review wrote it. */
	readonly name: string;
	/** What choosing it changes, which is what the update step reads instead of opening the review. */
	readonly description?: string;
}

/** One question of a review, as the page holds it: what was asked and how it was answered. */
export interface ReviewQuestionAnswer {
	/** The question's own number, e.g. `Q-1`. */
	readonly id: string;
	/** The finding this question was raised for, e.g. `R-3`. Absent when the review named none. */
	readonly related?: string;
	/** The question as the review asked it. */
	readonly ask?: string;
	/** The options the page drew, so a position names the option it belongs to. Empty when there were none. */
	readonly options?: readonly ReviewQuestionOption[];
	/** The radio's current value: an option's position, `"own"`, or nothing when nobody chose. */
	readonly selected?: number | string | null;
	/** Free input under "自分の案", which counts only while that radio is the chosen one. */
	readonly ownIdea?: string;
	/** Free input under "補足". */
	readonly supplement?: string;
}

/** One mechanical finding, which needs no decision of its own but does need its target and its fix. */
export interface ReviewMechanicalFinding {
	/** The finding's own number, e.g. `R-5`. */
	readonly id: string;
	/** Its severity, written beside the number. */
	readonly severity?: string;
	/** The file or heading it touches. */
	readonly target?: string;
	/** What to do about it, in one line. */
	readonly direction?: string;
}

/** The words and numbers a page was generated with, handed in rather than spelled out here. */
export interface ReviewTextTemplate {
	/** The label of the free-input field that stands for an option of its own. */
	readonly ownIdeaLabel: string;
	/** The label of the per-question supplement field. */
	readonly supplementLabel: string;
	/** The heading of the one section that speaks to the whole change. */
	readonly globalInstructionLabel: string;
	/** The heading the mechanical findings are listed under. */
	readonly mechanicalHeading: string;
	/** The sentences every review text ends with, in order. */
	readonly constraints: readonly string[];
}

/** Everything the page knows: its generated data plus what its fields hold now. */
export interface ReviewTextInput {
	/** The change this review is about, which the first line names after the command. */
	readonly changeName: string;
	/** The command the text opens with (`REVIEW_UPDATE_COMMAND`), required for the same reason as intent's. */
	readonly command: string;
	/** The shortest fence to write around free input (`REVIEW_FENCE_MIN`). */
	readonly fenceMin: number;
	/** The answered questions, in the order the page shows them. */
	readonly questions?: readonly ReviewQuestionAnswer[];
	/** The findings whose fix needs no decision. */
	readonly mechanicalRs?: readonly ReviewMechanicalFinding[];
	/** The one field that is not about a single question. */
	readonly globalInstruction?: string;
	/** The product's own words, carried in by the page (d-verify2 W-3). */
	readonly template: ReviewTextTemplate;
}

/** The text an update step can act on, or the fact that there is nothing to send. */
export type ReviewTextResult = { kind: "nothing" } | { kind: "text"; text: string };

/** A fence longer than any backtick run in `content`, and at least `min` backticks. */
export function reviewFenceFor(content: string, min: number): string;

/** Build the text `/skill:openspec-update-change` reads, or report that there is nothing to reflect. */
export function buildReviewText(input: ReviewTextInput): ReviewTextResult;

declare const pasteSource: string;
export default pasteSource;
