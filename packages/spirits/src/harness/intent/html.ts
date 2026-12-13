/**
 * The intent edit page: `intent.html`, written next to the `intent.md` it was made from.
 *
 * `intent.md` is the intent and this file is its copy at one moment (spec 意図編集 HTML の作成). The page
 * lets a person read the scope before the artifacts are built on it, edit the four sections that are
 * theirs to edit, and hand the whole thing back through `/spirits-intent-apply` without an LLM reading
 * it in between. Nothing here writes back on its own: the page can be opened as a local `file://` file or
 * served read-only to another browser, and the only way back is the text the person pastes.
 *
 * Three things make up the file, and the tests are shaped around them:
 *
 * - one `<script type="application/json">` with the generated data — the four section bodies, the
 *   request as it stands on disk, the revision marker, the headings, the counting rules, and the two words
 *   of the wire form (`paste.js` holds no product string of its own). `JSON.stringify`
 *   with every `<` turned into `<` is what lets an intent containing `</script>` sit inside the
 *   element without closing it, and the page reads it back with `textContent`;
 * - one `<script type="module">` with `paste.js`'s own source and the page's UI, in the same element so
 *   the UI calls the same functions `bun test` calls (design Decision 5);
 * - one inline `<style>` and nothing else: no external CSS, JS, font, or image, because the file is read
 *   on a machine that may be offline and is opened straight from disk.
 *
 * Every failure ends as no file and no notice, and never fails the run: the intent is the person's own
 * file and a page that would not build is not a reason to disturb the run that wrote it.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	COMMAND_SPIRITS_INTENT_APPLY,
	EXTENSION_MODE_TUI,
	INTENT_APPLY_SHA_PREFIX,
	INTENT_EXTRA_REQUEST_LABEL,
	INTENT_FILE_NAME,
	INTENT_FENCE_MIN,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_NOTICE,
	INTENT_LINE_LIMIT,
	INTENT_SECTION_HEADINGS,
} from "../../constants.ts";
import type { ChangeRootAnswer } from "../../shared/change-root-answer.ts";
import { intentHtmlNoticeWithUrls, type ServeIntentHtml } from "../../shared/intent-html-serving.ts";
import { parseIntentSections, sha256Of } from "../../shared/intent-document.ts";
import pasteSource from "./paste.js" with { type: "text" };
import type { IntentTargetTracker } from "./target.ts";

/** The boundary outcome that says a run finished on its own terms rather than being stopped or failing. */
const AGENT_OUTCOME_COMPLETED = "completed";

/** What a generated page carries: the intent at one moment, and the rules its fields count by. */
interface IntentHtmlData {
	/** The change whose intent this is, which is what the payload's first line names. */
	changeName: string;
	/**
	 * The command the payload opens with, and the prefix of its marker line.
	 *
	 * A page assembles a command line, so these two strings belong to the wire form rather than to the
	 * browser. They come out of `constants.ts` here instead of being spelled again in `paste.js`, which is the
	 * file the browser runs and which can import nothing (d-verify2 W-3).
	 */
	command: string;
	shaPrefix: string;
	/** The revision marker: the SHA-256 of `intent.md` at the moment this page was generated. */
	sha256: string;
	/** The five headings, the template the page rebuilds the file from. */
	headings: readonly string[];
	/** The intent body's line ceiling, which the page warns about and never enforces. */
	limit: number;
	/** The shortest fence the page will write. */
	fenceMin: number;
	/** The label of the one field that adds to the request. */
	extraLabel: string;
	/** The four editable sections: the heading they came from and the body to start from. */
	sections: Array<{ heading: string; initial: string }>;
	/** The request section's body, byte for byte, which no field of this page edits. */
	originalRequest: string;
	/**
	 * What the file holds above its first heading, byte for byte.
	 *
	 * The `# Intent` title is not one of the five sections and not a field, so a page that did not carry it
	 * would write an intent that lost it (d-verify1 C-3).
	 */
	preamble: string;
}

/**
 * Build `intent.html` for one `intent.md`.
 *
 * The page is generated from the file rather than reading it at run time because a browser opening a
 * `file://` page may not read anything beside it, and because the point of embedding the revision marker
 * is that the page cannot quietly describe an intent that is no longer there.
 */
export function renderIntentHtml(input: {
	/** The change this intent belongs to, which the paste text has to name. */
	changeName: string;
	/** The whole `intent.md`. */
	content: string;
	/** Its SHA-256, which is normally {@link sha256Of} of `content`. */
	sha256: string;
	/** The heading template. Defaults to {@link INTENT_SECTION_HEADINGS}. */
	headings?: readonly string[];
	/** The line ceiling shown by the page. Defaults to {@link INTENT_LINE_LIMIT}. */
	limit?: number;
}): string {
	const headings = input.headings ?? INTENT_SECTION_HEADINGS;
	const requestHeading = headings.at(-1) ?? "";
	const sections = parseIntentSections(input.content, headings);
	const body = (heading: string): string => sections.find((section) => section.heading === heading)?.body ?? "";
	// Everything before the first heading, which is structure the page neither shows nor edits and has to
	// hand back unchanged.
	const preamble = sections[0] === undefined ? "" : input.content.slice(0, sections[0].start);

	const data: IntentHtmlData = {
		changeName: input.changeName,
		command: COMMAND_SPIRITS_INTENT_APPLY,
		shaPrefix: INTENT_APPLY_SHA_PREFIX,
		sha256: input.sha256,
		headings,
		limit: input.limit ?? INTENT_LINE_LIMIT,
		fenceMin: INTENT_FENCE_MIN,
		extraLabel: INTENT_EXTRA_REQUEST_LABEL,
		sections: headings.slice(0, -1).map((heading) => ({ heading, initial: body(heading) })),
		originalRequest: body(requestHeading),
		preamble,
	};

	// `<` is the only character that has to go: it is what could open `</script>` inside the element. The
	// escape is JSON's own (`\u003c`), so the value that comes back out of `JSON.parse` is the one that went in.
	const embedded = JSON.stringify(data).replace(/</gu, "\\u003c");
	// Each field carries its own heading as the label the page was generated with, and as a `data-heading`
	// a reader can check the four fields against the template without running the page.
	const fields = data.sections
		.map(
			(section, index) =>
				`      <label for="field-${index}" data-heading="${escapeAttribute(section.heading)}">${escapeHtml(section.heading)}</label>
      <textarea id="field-${index}" data-heading="${escapeAttribute(section.heading)}" spellcheck="false"></textarea>`,
		)
		.join("\n");

	return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>intent — ${escapeHtml(input.changeName)}</title>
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
      p { margin: .25rem 0 1rem; color: graytext; }
      #counter { font-variant-numeric: tabular-nums; }
      label { display: block; margin: 1.25rem 0 .25rem; font-weight: 600; overflow-wrap: anywhere; }
      textarea {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: 7rem;
        padding: .5rem;
        font: 13px/1.5 ui-monospace, monospace;
      }
      #output { min-height: 12rem; }
      pre {
        margin: .25rem 0;
        padding: .5rem;
        border-inline-start: 3px solid graytext;
        overflow-x: auto;
        font: 13px/1.5 ui-monospace, monospace;
        white-space: pre-wrap;
      }
      .row { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin: 1rem 0; }
      button { padding: .5rem .9rem; font: inherit; }
      #counter.warn { color: #b00020; font-weight: 600; }
      #status { min-height: 1.5rem; }
    </style>
  </head>
  <body>
    <h1>intent.md — ${escapeHtml(input.changeName)}</h1>
    <p>このページは <code>intent.md</code> の写しです。直しているのは正本の方ではなく、出来上がった文をターミナルに貼り付けて書き戻します。</p>
    <div id="fields">
${fields}
    </div>
    <p id="counter"></p>
    <h2>${escapeHtml(requestHeading)}</h2>
    <pre id="request"></pre>
    <label for="extra">${escapeHtml(data.extraLabel)}</label>
    <textarea id="extra" spellcheck="false"></textarea>
    <div class="row">
      <button id="build" type="button">貼り付け用の文を作る</button>
      <button id="copy" type="button">コピー</button>
    </div>
    <p id="status"></p>
    <textarea id="output" spellcheck="false" readonly></textarea>
    <script type="application/json" id="intent-data">${embedded}</script>
    <script type="module">
${pasteSource}
${UI_SOURCE}
    </script>
  </body>
</html>
`;
}

/** The page's own code, beside `paste.js`'s source in the one module element. */
const UI_SOURCE = `
const data = JSON.parse(document.getElementById("intent-data").textContent);
const sections = data.sections.map((_section, index) => document.getElementById("field-" + index));
const extra = document.getElementById("extra");
const output = document.getElementById("output");

document.getElementById("request").textContent = data.originalRequest;

// The fields start from the intent the page was made from, so what a person sees is the file they are
// about to replace, and the "nothing changed" reading has something to compare against (spec
// 意図編集 HTML の編集欄). The two are not the same text as soon as the intent was written with CRLF:
// a textarea hands back LF for whatever line ending it is given, so the generated body is kept beside the
// field and buildPasteText treats the browser's own normalisation as no edit at all (d-verify2 C-3).
data.sections.forEach((section, index) => {
	sections[index].value = section.initial;
});

/** The four editable sections as they stand in the fields now, beside the bodies this page was built from. */
function current() {
	return data.sections.map((section, index) => ({ initial: section.initial, value: sections[index].value }));
}

/** The count line, refreshed on every keystroke: a warning, never a brake (spec 行数の警告). */
function refresh() {
	const count = intentLineCount(current(), data.limit);
	const counter = document.getElementById("counter");
	counter.textContent = count.lines + " / " + data.limit + " 行" + (count.over ? "（上限を超えています）" : "");
	counter.className = count.over ? "warn" : "";
}

for (const field of sections.concat(extra)) field.addEventListener("input", refresh);
refresh();

/** Copy the text, or select it when this browser will not hand a clipboard to a local file. */
async function copy() {
	if (output.value === "") return;
	try {
		await navigator.clipboard.writeText(output.value);
		document.getElementById("status").textContent = "コピーしました。ターミナルの入力欄に貼って送信してください。";
	} catch {
		output.select();
		document.getElementById("status").textContent = "クリップボードが使えないため全文を選択しました。コピーしてターミナルの入力欄に貼ってください。";
	}
}

document.getElementById("build").addEventListener("click", () => {
	const result = buildPasteText({
		changeName: data.changeName,
		command: data.command,
		shaPrefix: data.shaPrefix,
		sha256: data.sha256,
		sections: current(),
		originalRequest: data.originalRequest,
		extraRequest: extra.value,
		headings: data.headings,
		preamble: data.preamble,
		limit: data.limit,
		fenceMin: data.fenceMin,
		extraLabel: data.extraLabel,
	});
	if (result.kind === "unchanged") {
		output.value = "";
		document.getElementById("status").textContent = "変更はありません。";
		return;
	}
	output.value = result.text;
	void copy();
});

document.getElementById("copy").addEventListener("click", () => {
	void copy();
});`;

/** The one escape a text node needs, applied to the change name and the headings the page repeats. */
function escapeHtml(text: string): string {
	return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

/** The escape an attribute value needs, on top of {@link escapeHtml}. */
function escapeAttribute(text: string): string {
	return escapeHtml(text).replace(/"/gu, "&quot;");
}

/**
 * Write `intent.html` when a propose run has finished on its terms.
 *
 * Two host boundaries make the write, and neither alone is enough (design Decision 1):
 * `agent_before_settle` is the only boundary that distinguishes an error from a clean end but runs
 * before the settle, with compaction and queued continuations still ahead of it, while `agent_settled`
 * runs after those are known not to follow and carries only `aborted`. So the first records the outcome
 * and nothing else, and the second writes when both halves agree. A run stopped with Escape never
 * reaches the first boundary at all, which is why nothing is written for it either.
 */
export function registerIntentHtml(
	pi: ExtensionAPI,
	options: {
		/**
		 * The tracker the display writes to: the page is made for the `intent.md` the run touched.
		 *
		 * Undefined is the display having no tracker to hand over. The entry publishes it only once every
		 * subscription the display owns has been taken, and a host that refuses one of them leaves the
		 * `input` / `tool_call` readers fed while the display itself is gone: writing a page from that
		 * half-registered observation is the extra write and notice the specification refuses (spec
		 * 意図編集 HTML の best-effort, design Decision 2, d-verify1 C-1).
		 */
		tracker: IntentTargetTracker | undefined;
		/** Where the `openspec` CLI says a change lives. Injected: verify is a sibling layer. */
		resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer>;
		/** The listener the entry shares with `/spirits-intent-apply`. Optional for a read/write-only harness. */
		serveIntentHtml?: ServeIntentHtml;
	},
): void {
	// The one slot this layer holds: the run whose last settle boundary ended clean, and so is the run a
	// settle may write a page for. Nothing else outlives a boundary here — not a path, not a CLI answer.
	let settledRun: string | undefined;

	pi.on("agent_before_settle", (event) => {
		// Recording only. `"aborted"` and `"error"` clear the slot rather than fill it, and an outcome of a
		// step that is no propose leaves nothing to key either.
		settledRun = event.outcome === AGENT_OUTCOME_COMPLETED ? options.tracker?.currentRunId() : undefined;
		return undefined;
	});

	pi.on("agent_settled", async (event, ctx) => {
		const runId = settledRun;
		// The record is spent either way: one settle boundary buys at most one page.
		settledRun = undefined;
		const tracker = options.tracker;
		if (runId === undefined || tracker === undefined || event.aborted) return undefined;
		// A page on disk is only worth having to someone sitting at a terminal, and only they can open it.
		if (ctx.mode !== EXTENSION_MODE_TUI) return undefined;
		try {
			const target = await writeIntentHtml(ctx.cwd, runId, { tracker, resolveChangeRoot: options.resolveChangeRoot });
			if (target !== undefined) {
				const changeName = path.basename(path.dirname(target));
				const urls = (await options.serveIntentHtml?.({
					mode: ctx.mode,
					changeName,
					page: "intent",
					notify: (message, type) => ctx.ui.notify(message, type),
				})) ?? [];
				ctx.ui.notify(
					intentHtmlNoticeWithUrls(INTENT_HTML_NOTICE.replace("{path}", target), urls),
					"info",
				);
			}
		} catch {
			// Best-effort from end to end: no file, no notice, and the run that wrote the intent finishes
			// as though this layer had not been registered.
		}
		return undefined;
	});
}

/**
 * The one page this settle may write, if everything about it holds.
 *
 * The candidate comes from the shared tracker and is then held to the CLI's answer: the file has to be
 * an `intent.md`, and the directory above it has to be the directory `openspec` names for that change
 * name. A change that moved — a store declaration, a config pointer, an archive — fails the match, and
 * writing into an archived change is a generated file nobody will ever read again (design Decision 3).
 * The CLI is asked on every settle and never remembered: an answer carried into the next run is a write
 * into a directory the change may have left.
 */
async function writeIntentHtml(
	cwd: string,
	runId: string,
	options: { tracker: IntentTargetTracker; resolveChangeRoot: (changeName: string) => Promise<ChangeRootAnswer> },
): Promise<string | undefined> {
	const intent = await options.tracker.resolve(cwd, runId);
	if (intent === undefined || path.basename(intent) !== INTENT_FILE_NAME) return undefined;

	const changeRoot = path.dirname(intent);
	const answer = await options.resolveChangeRoot(path.basename(changeRoot));
	if (answer.kind !== "ok") return undefined;
	if (path.resolve(answer.changeRoot) !== path.resolve(changeRoot)) return undefined;

	const content = await readFile(intent, "utf8");
	const html = renderIntentHtml({ changeName: path.basename(changeRoot), content, sha256: sha256Of(content) });
	const target = path.join(changeRoot, INTENT_HTML_FILE_NAME);
	// One write, overwritten every time. The bundled skills' idempotent writer is deliberately not
	// reused: it exists to avoid a write, this one exists to make one (design Decision 9).
	await writeFile(target, html, "utf8");
	return target;
}
