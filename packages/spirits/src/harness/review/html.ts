/**
 * The review page: `review.html`, written next to the change it reviewed.
 *
 * A review run ends with a long Markdown report in the terminal. The person reading it has questions to
 * answer (the `### [Q-n]` items) and findings nobody has to decide on (the mechanical `### [R-n]` ones),
 * and the answer has to reach `/skill:openspec-update-change` as one text. This file turns that report into
 * a single page: the intent it was reviewed against at the top, the questions as radio buttons with a free
 * input of their own and a supplement field each, the mechanical findings as a list, the whole report below,
 * and a button that builds the update text (spec `opsx-review-html` / 判断事項の質問形式).
 *
 * The page makes no write-back call of any kind. There is no form, no submit, no `fetch`: the only way back
 * into spirits is the text the person copies out of it, which is what keeps the review read-only and lets
 * the same file be opened from disk (spec 書き戻しの手段が無い). The intent page owns the edit path for
 * `intent.md`; this page shows that file and links to it.
 *
 * Three things make up the file, and the tests are shaped around them:
 *
 * - one `<script type="application/json">` with the generated data — the parsed questions and mechanical
 *   findings, the labels, the command word, and the fence floor (`paste.js` holds no product string of its
 *   own). `JSON.stringify` with every `<` turned into `\u003c` is what lets a report containing
 *   `</script>` sit inside the element without closing it;
 * - one `<script type="module">` with `paste.js`'s source and the page's UI, in the same element so the UI
 *   calls the same function `bun test` calls (design Decision 5);
 * - one inline `<style>` and nothing else: no external CSS, JS, font, or image.
 *
 * Every failure ends as no file and no notice, and never fails the run: a review is the run's own answer,
 * and a page that would not build is no reason to disturb the run that wrote it.
 */

import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	EXTENSION_MODE_TUI,
	INTENT_FILE_NAME,
	REVIEW_FENCE_MIN,
	REVIEW_HTML_FILE_NAME,
	REVIEW_HTML_NOTICE,
	REVIEW_GLOBAL_INSTRUCTION_LABEL,
	REVIEW_OWN_IDEA_LABEL,
	REVIEW_TEMPLATE_NOTHING,
	REVIEW_STEP_NAME,
	REVIEW_SUPPLEMENT_LABEL,
	REVIEW_TARGET_UNRESOLVED_NOTICE,
	REVIEW_TEMPLATE_CONSTRAINTS,
	REVIEW_TEMPLATE_MECHANICAL_HEADING,
	REVIEW_UPDATE_COMMAND,
} from "../../constants.ts";
import { intentHtmlNoticeWithUrls } from "../../shared/intent-html-serving.ts";
import { readRegularTextFile, writeRegularFile } from "../../shared/regular-file.ts";
import { lastAssistantText } from "../../shared/run-answer.ts";
import type { ChangeRootAnswer } from "../../shared/change-root-answer.ts";
import type { IntentStepPhase } from "../intent/target.ts";
import pasteSource from "./paste.js" with { type: "text" };

/** The boundary outcome that says a run finished on its own terms rather than being stopped or failing. */
const AGENT_OUTCOME_COMPLETED = "completed";

/** The section the questions live in, as the review skill writes it. */
const QUESTION_SECTION = "## 利用者の判断事項";

/** The section the findings live in, as the review skill writes it. */
const FINDING_SECTION = "## 指摘";

/** A question or finding heading: `### [Q-3] …` / `### [R-1] …`, and nothing shallower or deeper. */
const ITEM_HEADING = /^### \[([QR]-\d+)\]\s*(.*)$/u;

/** One option line of a question, as SKILL.md 1.3 fixes the form: `1. <name>: <description>`. */
const OPTION_LINE = /^[ \t]*\d+[.)]\s+(.*)$/u;

/** The `- 選択肢:` heading, which is the only field whose lines are read as options. */
const OPTION_FIELD_HEAD = /^[ \t]*-\s*選択肢\s*[:：]/u;

/** The verdict that puts a finding in the mechanical list, matched whole so that 「要判断（機械的に決められない）」 stays a decision. */
const MECHANICAL_VERDICT = "機械的";

/** Opens a fenced block: up to three spaces, then three or more backticks or tildes (an info string may follow). */
const FENCE_START = /^[ \t]{0,3}(`{3,}|~{3,})/u;

/** Closes a fenced block: the same character, at least as long, with nothing but spaces on the line. */
const FENCE_END = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/u;

/**
 * What a question holds, as the page shows it and as `paste.js` reads it back.
 *
 * Deliberately not exported: nothing outside this file names these two shapes (design Decision 1), so the
 * page's structure stays one module's business instead of a surface a second reader could branch on.
 */
interface ReviewQuestion {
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
interface ReviewFinding {
	/** The heading's own number, e.g. `R-2`. */
	readonly id: string;
	/** The severity from its heading line, before the viewpoint code. */
	readonly severity: string;
	/** The `- 対象:` line. */
	readonly target: string;
	/** The `- 修正の方向性:` line. */
	readonly direction: string;
}

/** Where one line of a block's field goes: the key is the text before the first colon. */
const FIELD_HEAD = /^\s*-\s*([^:：]+)[:：]\s*(.*)$/u;

/** Whether `line` ends the fence `opened` opened: the same character, at least as long, nothing else on it. */
function closesFence(line: string, opened: string): boolean {
	const marker = FENCE_END.exec(line)?.[1];
	if (marker === undefined) return false;
	return (marker[0] ?? "") === (opened[0] ?? "") && marker.length >= opened.length;
}

/**
 * The lines of a document that are outside a fenced block, each with its heading rank.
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
function contentLines(markdown: string): { line: string; rank: number }[] {
	const out: { line: string; rank: number }[] = [];
	let fence: string | undefined;
	for (const line of markdown.split(/\r?\n/u)) {
		if (fence !== undefined) {
			if (closesFence(line, fence)) fence = undefined;
			continue;
		}
		const opened = FENCE_START.exec(line)?.[1];
		if (opened !== undefined) {
			fence = opened;
			continue;
		}
		const rank = /^#{1,6}/u.exec(line)?.[0].length ?? 0;
		out.push({ line, rank });
	}
	return out;
}

/** The lines of one `##` section of a review report, its heading excluded. */
function sectionLines(markdown: string, heading: string): string[] {
	const out: string[] = [];
	let inside = false;
	for (const { line, rank } of contentLines(markdown)) {
		if (rank === 2) {
			inside = line.trim() === heading;
			continue;
		}
		if (inside) out.push(line);
	}
	return out;
}

/** The `- <key>: value` fields of one block, in the order they appear. */
function fields(lines: readonly string[]): Map<string, string> {
	const found = new Map<string, string>();
	for (const line of lines) {
		const head = FIELD_HEAD.exec(line);
		if (head?.[1] !== undefined && !found.has(head[1])) found.set(head[1], (head[2] ?? "").trim());
	}
	return found;
}

/** The blocks of a section, keyed by their `### [X-n]` heading. */
function blocks(markdown: string, heading: string): { id: string; title: string; lines: string[] }[] {
	const found: { id: string; title: string; lines: string[] }[] = [];
	let current: { id: string; title: string; lines: string[] } | undefined;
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

/** The numbered lines inside one question's `- 選択肢:` field, which is the only place options are read from. */
function optionTexts(lines: readonly string[]): string[] {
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

/** The one escape a text node needs. */
function escapeHtml(text: string): string {
	return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

/** The escape an attribute value needs, on top of {@link escapeHtml}. */
function escapeAttribute(text: string): string {
	return escapeHtml(text).replace(/"/gu, "&quot;");
}

/** The data the page reads back: everything a field's label and a build call's argument need. */
interface ReviewPageData {
	changeName: string;
	command: string;
	fenceMin: number;
	ownIdeaLabel: string;
	supplementLabel: string;
	globalInstructionLabel: string;
	mechanicalHeading: string;
	constraints: readonly string[];
	questions: readonly ReviewQuestion[];
	mechanicalRs: readonly ReviewFinding[];
	/** The words the page shows when nothing has been answered, read rather than held by it. */
	nothingText: string;
}

/**
 * Build `review.html` for one review report.
 *
 * The report and the intent are written into escaped `<pre>` blocks rather than into elements a script
 * builds, so what a reader sees is what the run said, and the data element holds only the structure the
 * fields need. The page is generated from text it was handed, never read at run time: a browser opening a
 * `file://` page reads nothing beside it.
 */
export function renderReviewHtml(input: {
	/** The change this review is about, which the update text names on its first line. */
	changeName: string;
	/** The review report itself — the run's final answer. */
	reviewText: string;
	/** The `intent.md` the report was written against, or undefined when there is none to read. */
	intentContent?: string | undefined;
}): string {
	const questions = parseReviewQuestions(input.reviewText);
	const mechanicalRs = parseMechanicalFindings(input.reviewText);
	const intent = input.intentContent;

	const data: ReviewPageData = {
		changeName: input.changeName,
		command: REVIEW_UPDATE_COMMAND,
		fenceMin: REVIEW_FENCE_MIN,
		ownIdeaLabel: REVIEW_OWN_IDEA_LABEL,
		supplementLabel: REVIEW_SUPPLEMENT_LABEL,
		globalInstructionLabel: REVIEW_GLOBAL_INSTRUCTION_LABEL,
		mechanicalHeading: REVIEW_TEMPLATE_MECHANICAL_HEADING,
		constraints: REVIEW_TEMPLATE_CONSTRAINTS,
		questions,
		mechanicalRs,
		nothingText: REVIEW_TEMPLATE_NOTHING,
	};

	const questionBlocks = questions.map((question, index) => questionMarkup(question, index)).join("\n");
	const findings = mechanicalRs.map((finding) => `<li><code>${escapeHtml(finding.id)}</code>${finding.severity === "" ? "" : ` — ${escapeHtml(finding.severity)}`}${finding.target === "" ? "" : `<div class="where">${escapeHtml(finding.target)}</div>`}${finding.direction === "" ? "" : `<div class="fix">${escapeHtml(finding.direction)}</div>`}</li>`);
	const mechanicalList = findings.length === 0 ? "" : `<h2>${escapeHtml(REVIEW_TEMPLATE_MECHANICAL_HEADING)}</h2>\n    <ul class="findings">\n      ${findings.join("\n      ")}\n    </ul>`;

	// `<` is the only character that has to go: it is what could open `</script>` inside the element. The
	// escape is JSON's own, so the value that comes back out of `JSON.parse` is the one that went in.
	const embedded = JSON.stringify(data).replace(/</gu, "\\u003c");

	return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>review — ${escapeHtml(input.changeName)}</title>
    <style>
      :root { color-scheme: light dark; }
      body {
        margin: 0 auto;
        padding: 1rem;
        max-width: 46rem;
        font: 15px/1.6 system-ui, sans-serif;
        word-break: break-word;
      }
      h1 { font-size: 1.15rem; margin: 0 0 .25rem; overflow-wrap: anywhere; }
      h2 { font-size: 1rem; margin: 1.25rem 0 .25rem; overflow-wrap: anywhere; }
      h3 { font-size: .95rem; margin: 1rem 0 .25rem; overflow-wrap: anywhere; }
      p { margin: .25rem 0 .75rem; }
      .muted { color: graytext; }
      nav { margin: 0 0 1rem; }
      pre {
        margin: .25rem 0;
        padding: .5rem;
        border-inline-start: 3px solid graytext;
        overflow-x: auto;
        font: 13px/1.5 ui-monospace, monospace;
        white-space: pre-wrap;
      }
      fieldset { border: 1px solid graytext; margin: 0 0 1rem; padding: .5rem .75rem; }
      legend { font-weight: 600; overflow-wrap: anywhere; }
      label { display: block; margin: .5rem 0 .25rem; overflow-wrap: anywhere; }
      .option { display: flex; gap: .4rem; align-items: baseline; }
      .option span { font-weight: 600; }
      .option p { margin: 0 0 0 1.4rem; color: graytext; }
      textarea {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: 4rem;
        padding: .5rem;
        font: 13px/1.5 ui-monospace, monospace;
      }
      .row { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin: 1rem 0; }
      button { padding: .5rem .9rem; font: inherit; }
      #status { min-height: 1.5rem; }
      ul.findings { padding-inline-start: 1.25rem; }
      ul.findings li { margin-bottom: .5rem; }
      .where, .fix { color: graytext; font-size: .9rem; }
    </style>
  </head>
  <body>
    <h1>review — ${escapeHtml(input.changeName)}</h1>
    <p class="muted">このページはレビューの run が書いた写しです。正本ではなく、出来上がった文をターミナルに貼り付けて渡します。</p>
    <h2>intent.md</h2>
${intent === undefined ? "    <p class=\"muted\">intent.md なし</p>" : `    <nav><a href="intent.html">意図の編集ページ</a></nav>\n    <pre id="intent">${escapeHtml(intent)}</pre>`}
    ${mechanicalList}
    <h2>判断事項</h2>
${questionBlocks === "" ? "    <p class=\"muted\">判断事項はありません。</p>" : questionBlocks}
    <label for="global">${escapeHtml(REVIEW_GLOBAL_INSTRUCTION_LABEL)}</label>
    <textarea id="global" spellcheck="false"></textarea>
    <div class="row">
      <button id="build" type="button">修正用の文を作る</button>
      <button id="copy" type="button">コピー</button>
    </div>
    <p id="status"></p>
    <textarea id="output" spellcheck="false" readonly></textarea>
    <h2>レビュー結果の全文</h2>
    <pre id="report">${escapeHtml(input.reviewText)}</pre>
    <script type="application/json" id="review-data">${embedded}</script>
    <script type="module">
${pasteSource}
${REVIEW_UI_SOURCE}
    </script>
  </body>
</html>
`;
}

/** One question: its question line, its options with "自分の案" last, and its supplement field. */
function questionMarkup(question: ReviewQuestion, index: number): string {
	const ask = question.ask === "" ? "" : `    <p>${escapeHtml(question.ask)}</p>`;
	const rationale = question.rationale === "" ? "" : `    <p class="muted">${escapeHtml(question.rationale)}</p>`;
	const recommendation =
		question.recommendation === ""
			? ""
			: `    <p class="muted">推奨: ${escapeHtml(question.recommendation)}</p>`;
	const parts: string[] = [];
	for (const [position, option] of question.options.entries()) {
		const description = option.description === "" ? "" : `\n      <p>${escapeHtml(option.description)}</p>`;
		parts.push(`    <div class="option">
      <input type="radio" id="q-${index}-o-${position}" name="question-${index}" value="${position}">
      <label for="q-${index}-o-${position}">${escapeHtml(option.name)}</label>
    </div>${description}`);
	}
	// A question with options needs the free input to be reachable only by choice; a question whose option
	// list never parsed has nothing to choose, so its field starts open (spec 選択肢が無い Q).
	const own =
		question.options.length === 0
			? `    <label for="q-${index}-own">${escapeHtml(REVIEW_OWN_IDEA_LABEL)}</label>\n    <textarea id="q-${index}-own" spellcheck="false"></textarea>`
			: `    <div class="option">
      <input type="radio" id="q-${index}-own-radio" name="question-${index}" value="own">
      <label for="q-${index}-own-radio">${escapeHtml(REVIEW_OWN_IDEA_LABEL)}</label>
    </div>
    <textarea id="q-${index}-own" spellcheck="false" disabled></textarea>`;
	const supplement = `    <label for="q-${index}-supplement">${escapeHtml(REVIEW_SUPPLEMENT_LABEL)}</label>\n    <textarea id="q-${index}-supplement" spellcheck="false"></textarea>`;
	const heading = question.title === "" ? question.id : `${escapeHtml(question.id)} — ${escapeHtml(question.title)}`;
	return `    <fieldset data-question="${escapeAttribute(question.id)}">
      <legend>${heading}</legend>
${[ask, rationale, recommendation, ...parts].filter((part) => part !== "").join("\n")}
${own}
${supplement}
    </fieldset>`;
}

/** The page's own code, beside `paste.js`'s source in the one module element. */
const REVIEW_UI_SOURCE = `
const data = JSON.parse(document.getElementById("review-data").textContent);
const output = document.getElementById("output");
const status = document.getElementById("status");

// With options to choose from, the free field belongs to "自分の案" alone: an answer typed beside a chosen
// option would be two answers to one question, so it starts disabled and opens only for that radio. A
// question without options has no such fork (spec 選択肢が無い Q).
for (const box of document.querySelectorAll("fieldset[data-question]")) {
	const own = box.querySelector("textarea[id$='-own']");
	// A question whose field is already open had no options to fork the answer on, so it has no radios and
	// needs no handler.
	if (own === null || !own.disabled) continue;
	for (const radio of box.querySelectorAll("input[type=radio]")) {
		radio.addEventListener("change", () => {
			own.disabled = !(radio.checked && radio.value === "own");
		});
	}
}

/** The answered questions, in the page's own order. */
function answers() {
	const list = [];
	for (const [index, box] of [...document.querySelectorAll("fieldset[data-question]")].entries()) {
		const question = data.questions[index];
		if (question === undefined) continue;
		const own = box.querySelector("textarea[id$='-own']");
		const supplement = box.querySelector("textarea[id$='-supplement']");
		const chosen = box.querySelector("input[type=radio]:checked");
		// The radio's own value goes over untouched. Which of an option and the free field that names it is
		// buildReviewText's rule, not this page's (spec 修正用の文の形).
		list.push({
			id: question.id,
			related: question.title,
			ask: question.ask,
			options: question.options,
			selected: chosen === null ? undefined : chosen.value,
			ownIdea: own === null ? "" : own.value,
			supplement: supplement === null ? "" : supplement.value,
		});
	}
	return list;
}

/** Copy the text, or select it when this browser will not hand a clipboard to a local file. */
async function copy() {
	if (output.value === "") return;
	try {
		await navigator.clipboard.writeText(output.value);
		status.textContent = "コピーしました。ターミナルの入力欄に貼って送信してください。";
	} catch {
		output.select();
		status.textContent = "クリップボードが使えないため全文を選択しました。コピーしてターミナルの入力欄に貼ってください。";
	}
}

document.getElementById("build").addEventListener("click", () => {
	const built = buildReviewText({
		changeName: data.changeName,
		command: data.command,
		fenceMin: data.fenceMin,
		template: {
			ownIdeaLabel: data.ownIdeaLabel,
			supplementLabel: data.supplementLabel,
			globalInstructionLabel: data.globalInstructionLabel,
			mechanicalHeading: data.mechanicalHeading,
			constraints: data.constraints,
		},
		questions: answers(),
		mechanicalRs: data.mechanicalRs,
		globalInstruction: document.getElementById("global").value,
	});
	if (built.kind === "nothing") {
		output.value = "";
		status.textContent = data.nothingText;
		return;
	}
// Building is not copying: the person reads the text before it goes anywhere, so only the copy button
// writes the clipboard or falls back to selecting it (spec 修正用の文を作るとコピー).
	output.value = built.text;
	status.textContent = "作りました。内容を確認してコピーボタンを押してください。";
});

document.getElementById("copy").addEventListener("click", () => {
	void copy();
});`;

/** Where the `openspec` CLI says a change lives, and the one listener that may already serve it. */
export interface ReviewHtmlOptions {
	/** The routing phase, read-only: a review's observation belongs to the run that made it. */
	phase: IntentStepPhase;
	/** Cuts a command name and its arguments out of one line of input. Injected: routing is a sibling layer. */
	parseCommandInput: (text: string) => { firstArgument: string; rest: string } | undefined;
	/** Where the `openspec` CLI says a change lives. Injected: verify is a sibling layer. */
	resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer>;
	/** The URLs of the review page on the listener the intent page started, without starting it. */
	servedReviewUrls: (changeName: string) => readonly string[];
}

/** What one review run left behind, until its settle boundary spends it. */
interface ReviewSlot {
	/** The change name the input that opened the step carried, which is the only name this reads. */
	changeName: string | undefined;
	/** The run's final answer, which is the report this page is made from. */
	answer: string | undefined;
}

/**
 * Write `review.html` when a review run has finished on its terms.
 *
 * Four boundaries make the write and none of them alone is enough (design Decision 3): `input` names the
 * change the run was asked about, `agent_end` is the only boundary that carries the answer,
 * `agent_before_settle` is the only one that tells a clean end from an error, and `agent_settled` is the
 * first point after which nothing more of this run follows. The record is spent by every settle — the ones
 * that write nothing included — so one run buys at most one page, no run spends another's, and an aborted
 * review does not leave its answer behind until the session ends.
 */
export function registerReviewHtml(pi: ExtensionAPI, options: ReviewHtmlOptions): void {
	/** The runs this layer is watching, keyed by the identifier the routing gave them. */
	const slots = new Map<string, ReviewSlot>();

	/** The review run the phase is on, or undefined when nothing here can be keyed on it. */
	function runningRun(): string | undefined {
		if (options.phase.step()?.name !== REVIEW_STEP_NAME) return undefined;
		return options.phase.runId();
	}
	/** The run whose settle boundary announced a clean end, and nothing else. */
	let settledRun: string | undefined;

	pi.on("input", (event) => {
		// The routing has already read this input, so "the input just opened the step" plus "the step is the
		// review" says the input was one of the review's own starters. A steer carries no name of its own and
		// is left out: the change a review is about is the one that opened it.
		if (!options.phase.stepStartedByInput()) return undefined;
		const runId = runningRun();
		if (runId === undefined) return undefined;
		// A name with something behind it (`--store <id>`) is not a target: the review would read one repository
		// and this layer would write another, so the run ends with the "no target" notice instead (spec 対象の一致).
		const line = options.parseCommandInput(event.text);
		const named = line !== undefined && line.firstArgument !== "" && line.rest === line.firstArgument;
		slots.set(runId, { changeName: named ? line.firstArgument : undefined, answer: undefined });
		return undefined;
	});

	pi.on("agent_end", (event) => {
		// A run of another step is not this layer's to record: keeping its answer would hand a later settle a
		// report for a change nobody reviewed.
		const runId = runningRun();
		if (runId === undefined) return undefined;
		const slot = slots.get(runId) ?? { changeName: undefined, answer: undefined };
		// Replaced rather than appended: the last run end is the run's answer (verify design Decision 3).
		slot.answer = lastAssistantText(event.messages);
		slots.set(runId, slot);
		return undefined;
	});

	pi.on("agent_before_settle", (event) => {
		// Recording only. `"aborted"` and `"error"` clear the mark rather than set it.
		settledRun = event.outcome === AGENT_OUTCOME_COMPLETED ? runningRun() : undefined;
		return undefined;
	});

	pi.on("agent_settled", async (event, ctx) => {
		const runId = settledRun;
		settledRun = undefined;
		// Every settle spends a record, the ones that write nothing included: an aborted run keeps no answer
		// here, and a mark naming another run is none of this settle's business.
		const current = runningRun();
		if (current !== undefined && current !== runId) slots.delete(current);
		const slot = runId === undefined ? undefined : slots.get(runId);
		if (runId !== undefined) slots.delete(runId);
		if (slot?.answer === undefined || event.aborted) return undefined;
		// A page on disk is only worth having to someone sitting at a terminal, and only they can open it.
		if (ctx.mode !== EXTENSION_MODE_TUI) return undefined;
		try {
			await writeReviewPage(slot, options, (message) => ctx.ui.notify(message, "info"));
		} catch {
			// Best-effort from end to end: no file, no notice, and the run that wrote the review finishes as
			// though this layer had not been registered (spec run を失敗にしない).
		}
		return undefined;
	});
}

/**
 * The one page this settle may write, if everything about it holds.
 *
 * The change name is the first argument of the input that opened the step and nothing else, and it is asked
 * of the CLI on every settle rather than remembered: an answer carried into the next run is a write into a
 * directory the change may have left. A name that does not resolve gets one notice, because there is then no
 * path to name; a read or a write that fails gets nothing at all.
 */
async function writeReviewPage(
	slot: ReviewSlot,
	options: ReviewHtmlOptions,
	notify: (message: string) => void,
): Promise<void> {
	const changeName = slot.changeName;
	if (changeName === undefined) {
		// The review skill chooses a change on its own when the input named none, and this layer has no say in
		// which one it picked — so nothing is written, and that is said once (spec 名前が無いときは書かず通知する).
		notify(REVIEW_TARGET_UNRESOLVED_NOTICE);
		return;
	}
	const answer = await options.resolveChangeRoot(changeName);
	if (answer.kind !== "ok") {
		notify(REVIEW_TARGET_UNRESOLVED_NOTICE);
		return;
	}

	const intentContent = await readRegularTextFile(path.join(answer.changeRoot, INTENT_FILE_NAME));
	const html = renderReviewHtml({ changeName, reviewText: slot.answer ?? "", intentContent });
	const target = path.join(answer.changeRoot, REVIEW_HTML_FILE_NAME);
	if (!(await writeRegularFile(target, html))) return;

	// The listener is read and never started here: a review page that no listener has taken does not make one
	// open for itself (design Decision 2), and the notice keeps its path-only form.
	const urls = options.servedReviewUrls(changeName);
	notify(intentHtmlNoticeWithUrls(REVIEW_HTML_NOTICE.replace("{path}", target), urls));
}
