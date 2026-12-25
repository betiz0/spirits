/**
 * The review page: `review.html`, written next to the change it reviewed, beside the run's own Markdown
 * saved as `reviewN.md`. A review run ends with a long Markdown report in the terminal. The person
 * reading it has questions to answer (the `### [Q-n]` items) and findings nobody has to decide on (the
 * mechanical `### [R-n]` ones), and the answer has to reach `/skill:openspec-update-change` as one text.
 * This file turns that report into a single page: the intent it was reviewed against at the top, the
 * questions as radio buttons with a free input of their own and a supplement field each, the mechanical
 * findings as a list, the whole report below, and a button that builds the update text (spec
 * `opsx-review-html` / 判断事項の質問形式).
 *
 * The Markdown itself is saved too, as the next `reviewN.md` of the change, before the page is built: the
 * numbered report is what the next review round reads back as its previous findings (spec
 * `opsx-review-report` / レビュー結果 Markdown は連番で残る). The page stays one file overwritten in place.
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
import { readdir } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	EXTENSION_MODE_TUI,
	INTENT_FILE_NAME,
	REVIEW_FENCE_MIN,
	REVIEW_HTML_FILE_NAME,
	REVIEW_HTML_NOTICE,
	REVIEW_GLOBAL_INSTRUCTION_LABEL,
	REVIEW_OWN_IDEA_LABEL,
	REVIEW_REPORT_FILE_EXTENSION,
	REVIEW_REPORT_FILE_PREFIX,
	REVIEW_TEMPLATE_NOTHING,
	REVIEW_STEP_NAME,
	REVIEW_SUPPLEMENT_LABEL,
	REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
	REVIEW_TARGET_UNRESOLVED_NOTICE,
	REVIEW_TEMPLATE_CONSTRAINTS,
	REVIEW_TEMPLATE_MECHANICAL_HEADING,
	REVIEW_UPDATE_COMMAND,
} from "../../constants.ts";
import { intentHtmlNoticeWithUrls } from "../../shared/intent-html-serving.ts";
import {
	parseMechanicalFindings,
	parseReviewQuestions,
	type ReviewFinding,
	type ReviewQuestion,
} from "../../shared/markdown-sections.ts";
import { buildReviewDigest, renderReviewDigestTranscript, type ReviewDigestTranscriptData } from "./digest.ts";
import { createRegularFileExclusive, readRegularTextFile, writeRegularFile } from "../../shared/regular-file.ts";
import { lastAssistantText } from "../../shared/run-answer.ts";
import type { ChangeRootAnswer } from "../../shared/change-root-answer.ts";
import type { IntentStepPhase } from "../intent/target.ts";
import pasteSource from "./paste.js" with { type: "text" };

/** The boundary outcome that says a run finished on its own terms rather than being stopped or failing. */
const AGENT_OUTCOME_COMPLETED = "completed";

/**
 * A `--store` option in a review's argument text, with or without its id, in either spelling.
 *
 * It is the one thing behind the change name that cancels the target: the review would read another
 * repository and this layer would write into it. An `@<file>` of a previous report and the round's
 * instruction are the review's own arguments and keep it (spec `opsx-review-html` / 対象の一致).
 */
const REVIEW_STORE_FLAG = /(?:^|\s)--store(?:$|[=\s])/u;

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
 * Write `review.html` when a review run has finished on its terms, and put its digest block on the screen.
 *
 * Four boundaries make the write and none of them alone is enough (design Decision 3): `input` names the
 * change the run was asked about, `agent_end` is the only boundary that carries the answer,
 * `agent_before_settle` is the only one that tells a clean end from an error, and `agent_settled` is the
 * first point after which nothing more of this run follows. The record is spent by every settle — the ones
 * that write nothing included — so one run buys at most one page, no run spends another's, and an aborted
 * review does not leave its answer behind until the session ends.
 *
 * The digest block shares these slots for the same reason (design Decision 7): "this run ended clean with
 * an answer, in a terminal" is exactly the condition the page waits for, and a second set of listeners
 * counting runs would break the one-block-per-run rule by doubling the count. The block goes up before the
 * change name is resolved — a review that never located its target still shows its summary — and it lives
 * in its own try, so a refused append costs the page nothing and a failed page write costs the block
 * nothing either.
 */
export function registerReviewHtml(pi: ExtensionAPI, options: ReviewHtmlOptions): void {
	// The renderer goes first, as in the verification report's layer: an entry this runtime cannot draw is
	// never appended. A renderer registration that throws takes the whole optional with it (design
	// Decision 7), which is how every other layer here behaves.
	pi.registerEntryRenderer<ReviewDigestTranscriptData>(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE, renderReviewDigestTranscript);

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
		// A name followed by a `--store` is not a target: the review would read one repository and this layer
		// would write another, so the run ends with the "no target" notice instead. The `@<file>` of a previous
		// report and the instruction that follows it are the review's own arguments — a second round names its
		// change and its previous findings on the same line — so they keep the target (spec 対象の一致).
		const line = options.parseCommandInput(event.text);
		const named = line !== undefined && line.firstArgument !== "" && !REVIEW_STORE_FLAG.test(line.rest);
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
		// The summary block first, before any change-name resolving: what the person at the terminal reads
		// at the run's end does not wait for the page, and a run whose target never resolved still gets it
		// (spec `opsx-review-digest` / review.html を書かない run でも出る). Its own try: a digest the
		// runtime refuses to store must not cancel the page below.
		try {
			const digest = buildReviewDigest(slot.answer);
			if (digest !== undefined) {
				pi.appendEntry<ReviewDigestTranscriptData>(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE, {
					changeName: slot.changeName ?? "",
					digest,
				});
			}
		} catch {
			// No block, and the page route continues untouched.
		}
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
 * The number the next `reviewN.md` of `dir` takes: one past the highest of the series, or 1.
 *
 * A gap is left alone — the number counts review rounds, not free names — and only the two name
 * constants decide what belongs to the series, so `review.html` and any note beside it never advance it.
 * The scan is harness-local on purpose: `verify/report-name.ts` holds the same duty, but the layer rule
 * keeps `harness` from importing `verify` for one numbering (design D2 of `add-numbered-review-reports`).
 * A `readdir` failure is thrown to the caller, which treats it as "no report this round".
 */
async function nextReviewReportNumber(dir: string): Promise<number> {
	let highest = 0;
	for (const name of await readdir(dir)) {
		if (!name.startsWith(REVIEW_REPORT_FILE_PREFIX) || !name.endsWith(REVIEW_REPORT_FILE_EXTENSION)) continue;
		const digits = name.slice(REVIEW_REPORT_FILE_PREFIX.length, name.length - REVIEW_REPORT_FILE_EXTENSION.length);
		if (!/^\d+$/u.test(digits)) continue;
		const number = Number.parseInt(digits, 10);
		if (number > highest) highest = number;
	}
	return highest + 1;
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

	// The run's answer saved verbatim as the next `reviewN.md` before the page: the page is regenerated
	// over and over from later answers, and this file is what outlives them — the next review round reads
	// it back as the previous findings (spec `opsx-review-report` / レビュー結果 Markdown の作成). Its own
	// try: a directory that will not take a new file loses the report only — no notice, no failed run,
	// and the page below is written as though the report had never been asked for.
	try {
		const report = path.join(
			answer.changeRoot,
			`${REVIEW_REPORT_FILE_PREFIX}${await nextReviewReportNumber(answer.changeRoot)}${REVIEW_REPORT_FILE_EXTENSION}`,
		);
		await createRegularFileExclusive(report, slot.answer ?? "");
	} catch {
		// The scan could not read the directory; no file, and the page route continues untouched.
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
