/**
 * `review.html`: what the generated page holds, and when writing it is allowed.
 *
 * Three subjects share this file because they are the parts of one page and one write. The first group
 * builds a page from a review report and reads the result as text — the elements, the escapes, and what the
 * intent above the questions shows — and runs the page's own script against stub elements for the answers a
 * reader gives. The second group drives the layer through the host boundaries that decide whether a settle
 * writes anything at all, on a real change directory in a temporary root.
 *
 * `paste.js` is deliberately **not** imported here: the page embeds it as text, and the same file that
 * embeds it must not also import it as a module (intent 12.5). Its own behaviour is pinned in
 * `test/harness-review-paste.test.ts`.
 */

import { expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExecResult, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
	REVIEW_OWN_IDEA_LABEL,
	REVIEW_SUPPLEMENT_LABEL,
	REVIEW_STEP_NAME,
	REVIEW_TARGET_UNRESOLVED_NOTICE,
	REVIEW_TEMPLATE_NOTHING,
	REVIEW_UPDATE_COMMAND,
} from "../src/constants.ts";
import { registerReviewHtml, renderReviewHtml } from "../src/harness/review/html.ts";
import { parseMechanicalFindings, parseReviewQuestions } from "../src/shared/markdown-sections.ts";
import type { IntentStepPhase } from "../src/harness/intent/target.ts";
import { createIntentHtmlServer } from "../src/harness/intent/serve.ts";
import { parseChangeRoot } from "../src/verify/change-root.ts";
import { asExtensionApi, assistantMessage, fakeContext, fakeSessionManager, fakeUi } from "./host/fake-pi.ts";
import { FakePi, makeInputEvent } from "./routing/fake-pi.ts";
import {
	FIXTURE_MECHANICAL,
	FIXTURE_OPTIONED,
	FIXTURE_OVERVIEW_LINES,
	INTENT_FIXTURE,
	LEGACY_JAPANESE_FIXTURE,
	NESTED_FENCE_FIXTURE,
	REVIEW_FIXTURE,
} from "./review-fixtures.ts";

const page = (): string => renderReviewHtml({ changeName: "add-review-html", reviewText: REVIEW_FIXTURE, intentContent: INTENT_FIXTURE });

/** The page's own markup, with the script elements cut out: what a reader of the file sees. */
const bodyOf = (html: string): string => html.split("<script")[0] ?? "";

/** The embedded data of a page, read back the way the browser reads it: out of the one JSON element. */
function embedded(html: string): {
	changeName: string;
	command: string;
	fenceMin: number;
	questions: Array<{ id: string; options: unknown[] }>;
	mechanicalRs: Array<{ id: string }>;
	nothingText: string;
} {
	const element = /<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/u.exec(html);
	if (element?.[1] === undefined) throw new Error("the page carries no data element");
	return JSON.parse(element[1]);
}

// ---------------------------------------------------------------------------
// 4.2 what the generated page holds
// ---------------------------------------------------------------------------

test("a page is generated from a review fixture", () => {
	const html = page();

	expect(html.startsWith("<!doctype html>")).toBe(true);
	expect(html).toContain("add-review-html");
	expect(html.match(/<style>/gu)?.length).toBe(1);
});

// The claim is the counting rule, written into the test's name on purpose: an external reference is a
// `src=`, `srcset=`, or `href=` carrying a URL, or an `@import`, an `@font-face`, or a `url(` in the
// style. Anything else on the page is content, not a reference.
test("the page references no external resource (src=, srcset=, href= with a URL, @import, @font-face, url()", () => {
	const html = page();

	const references = [
		...(html.match(/\b(?:src|srcset|href)\s*=\s*["']?(?:https?:|\/\/)/giu) ?? []),
		...(html.match(/@import|@font-face|url\(/giu) ?? []),
	];
	expect(references).toEqual([]);
});

test("the page holds two script elements and two closing tags", () => {
	const html = page();

	expect(html.match(/<script\b[^>]*>/gu)?.map((tag) => tag.replace(/\s+id="review-data"/u, ""))).toEqual([
		'<script type="application/json">',
		'<script type="module">',
	]);
	expect(html.match(/<\/script>/gu)?.length).toBe(2);
});

test("the two optioned questions come out as radio groups with their own and supplement fields", () => {
	const html = page();
	const data = embedded(html);

	for (const question of FIXTURE_OPTIONED) {
		expect(html).toContain(`<fieldset data-question="${question.id}">`);
		expect(html).toContain(question.ask);
		for (const option of question.options) {
			expect(html, option.name).toContain(`>${option.name}</label>`);
			expect(html, option.description).toContain(option.description);
		}
		// "自分の案" is the last radio of the group, and its field starts closed.
		expect(html, question.id).toContain(`value="own"`);
	}
	expect(data.questions.map((question) => question.id)).toEqual(["Q-1", "Q-2", "Q-3"]);
	// Every question carries a supplement field of its own.
	expect(html.match(/<textarea\b[^>]*-supplement/gu)?.length).toBe(3);
});

test("nothing is selected when the page opens, recommendation included", () => {
	const html = page();

	// The recommendation is shown as text; it never arrives as a pre-checked control (spec 推奨は表示するだけ).
	expect(bodyOf(html)).toContain("推奨: 既存の待ち受けを共用する");
	expect(bodyOf(html).match(/<input\b[^>]*\bchecked\b/gu)).toBeNull();
});

test("a question with no options gets its free field open and no radio", () => {
	const html = page();
	const block = /<fieldset data-question="Q-3">[\s\S]*?<\/fieldset>/u.exec(html)?.[0] ?? "";

	expect(block).not.toContain("<input");
	expect(block).toContain(`<label for="q-2-own">${REVIEW_OWN_IDEA_LABEL}</label>`);
	expect(block).toContain('<textarea id="q-2-own" spellcheck="false">');
	// The rest of the page is still there beside it: a question that failed to parse its options is not a
	// failed page (spec 選択肢が無い Q は自分の案だけ).
	expect(html).toContain('<fieldset data-question="Q-1">');
});

test("a heading quoted inside a fence is neither a question nor a finding", () => {
	const html = page();

	expect(html).not.toContain('data-question="Q-9"');
	// The quoted finding's number appears only as quoted text of the report, never in the list above.
	const list = /<ul class="findings">[\s\S]*?<\/ul>/u.exec(html)?.[0] ?? "";
	expect(list).not.toContain("R-9");
	expect(list).toContain(FIXTURE_MECHANICAL.id);

	expect(parseReviewQuestions(REVIEW_FIXTURE).map((question) => question.id)).toEqual(["Q-1", "Q-2", "Q-3"]);
	expect(parseMechanicalFindings(REVIEW_FIXTURE).map((finding) => finding.id)).toEqual(["R-1"]);
});

// The claim is the scope rule written into the name: a numbered line counts as an option only inside the
// question's `- Options:` field, so the two under `- Reference:` below it are not options of Q-1.
test("numbered lines outside the - Options: field are not options", () => {
	const questions = parseReviewQuestions(REVIEW_FIXTURE);

	expect(questions.find((question) => question.id === "Q-1")?.options).toEqual(FIXTURE_OPTIONED[0]?.options);
	// Those lines are still the report's own words, shown in the whole text at the bottom.
	expect(page()).toContain("新しいポートをもう 1 個立てる");
});

test("a hedged verdict is a decision, not a mechanical finding", () => {
	// 「要判断（機械的に決められない）」 names mechanicality without being the verdict (spec 機械的な R-n の一覧).
	expect(parseMechanicalFindings(REVIEW_FIXTURE).map((finding) => finding.id)).toEqual(["R-1"]);

	const list = /<ul class="findings">[\s\S]*?<\/ul>/u.exec(page())?.[0] ?? "";
	expect(list).not.toContain("R-3");
	// The finding is not lost either: the whole report at the bottom carries it.
	expect(page()).toContain("### [R-3] Minor | B6");
});

// spec `output-language` / 本文の言語と値の区切りによらず読む: the headings are the English ones the skill
// writes and the text under them is the language the run answered in — every field of {@link REVIEW_FIXTURE}
// holds Japanese — so the page has to show the ask, the options, the facts and the recommendation whole.
test("English headings over a Japanese body give the questions, their options and the mechanical list", () => {
	const first = parseReviewQuestions(REVIEW_FIXTURE)[0];
	if (first === undefined) throw new Error("the fixture holds no question");
	expect(first.ask).toBe("配信をレビューでも起こすか");
	expect(first.rationale).toBe("既定の待ち受けは 0.0.0.0 で、意図とは別の起動元になる");
	expect(first.recommendation).toBe("既存の待ち受けを共用する");
	expect(first.options.map((option) => option.name)).toEqual(["既存の待ち受けを共用する", "対象外にする"]);

	const html = page();
	expect(html).toContain('<fieldset data-question="Q-1">');
	expect(html).toContain(FIXTURE_MECHANICAL.target);
	expect(html).toContain(FIXTURE_MECHANICAL.direction);
});

// spec `output-language` / 全角と半角のどちらのコロンでも読む: a report written by hand mixes the two, and a
// field with a full-width colon is the same field rather than prose under the question.
test("a half-width and a full-width colon state the same field", () => {
	const report = [
		"## User Decisions",
		"",
		"### [Q-1] R-1",
		"- Question: 半角コロンでの問い",
		"",
		"### [Q-2] R-2",
		"- Question：全角コロンでの問い",
		"- Facts：全角のコロンの判断材料",
		"- Recommendation：全角のコロンの推奨",
		"- Options：",
		"  1. あい: 説明",
		"",
	].join("\n");

	const questions = parseReviewQuestions(report);
	expect(questions.map((question) => question.ask)).toEqual(["半角コロンでの問い", "全角コロンでの問い"]);
	expect(questions[1]?.rationale).toBe("全角のコロンの判断材料");
	expect(questions[1]?.recommendation).toBe("全角のコロンの推奨");
	expect(questions[1]?.options.map((option) => option.name)).toEqual(["あい"]);
});

// Both sentence ends close a value, so `- Ruling: mechanical.` keeps its finding in the list while a hedged
// ruling stays out (design Decision D3).
test("either sentence end closes a ruling value", () => {
	const report = [
		"## Findings",
		"",
		"### [R-1] Major | B6",
		"- Ruling: mechanical.",
		"- Target: a.md",
		"",
		"### [R-2] Major | B6",
		"- Ruling: needs decision。",
		"- Target: b.md",
		"",
		"### [R-3] Major | B6",
		"- Ruling: mechanical。 and the reason it was decided",
		"- Target: c.md",
		"",
	].join("\n");

	expect(parseMechanicalFindings(report).map((finding) => finding.id)).toEqual(["R-1", "R-3"]);
});

// spec `output-language` / 旧い日本語の見出しは読まない: the page is still written for such a report — a
// review that cannot be turned into a page is not a failed run — with no question and no mechanical finding.
test("the old Japanese headings give no question and no mechanical finding", () => {
	expect(parseReviewQuestions(LEGACY_JAPANESE_FIXTURE)).toEqual([]);
	expect(parseMechanicalFindings(LEGACY_JAPANESE_FIXTURE)).toEqual([]);

	const html = renderReviewHtml({ changeName: "add-one", reviewText: LEGACY_JAPANESE_FIXTURE });
	expect(html).not.toContain("data-question=");
	expect(html).not.toContain('<ul class="findings">');
	// Nothing is lost either: the whole report rides at the bottom of the page.
	expect(html).toContain("### [Q-1] R-1");
	expect(html).toContain("- 判断: 機械的");
});

test("a tilde fence inside a backtick fence hides its heading, and the heading after it is read", () => {
	const html = renderReviewHtml({ changeName: "add-one", reviewText: NESTED_FENCE_FIXTURE });

	// The inner `~~~` block is content, closed by its indented line; the finding written after the quoted
	// block is read again.
	// Both quoted headings are content, and the one written after the indented closing line is read.
	expect(parseMechanicalFindings(NESTED_FENCE_FIXTURE).map((finding) => finding.id)).toEqual(["R-1"]);
	const list = /<ul class="findings">[\s\S]*?<\/ul>/u.exec(html)?.[0] ?? "";
	expect(list).toContain("R-1");
	expect(list).not.toContain("R-8");
	expect(list).not.toContain("R-9");
});

test("a question without a recommendation is kept", () => {
	const data = embedded(page());

	expect(data.questions[1]?.id).toBe("Q-2");
	expect(htmlWithoutRecommendation()).toBe(false);
});

function htmlWithoutRecommendation(): boolean {
	return !page().includes(FIXTURE_OPTIONED[1]?.ask ?? "");
}

test("the mechanical list carries the target and the direction of the finding", () => {
	const html = page();

	expect(html).toContain(FIXTURE_MECHANICAL.target);
	expect(html).toContain(FIXTURE_MECHANICAL.direction);
	// A finding that needs a decision is not in the list; its question is.
	expect(html).not.toContain("R-2 (Major)");
});

test("the intent section shows the whole file and links to the intent page", () => {
	const html = page();

	expect(html).toContain('<pre id="intent">');
	expect(bodyOf(html)).toContain("- A1: レビュー結果をブラウザで読めるようにする");
	expect(html).toContain('href="intent.html"');
});

test("a page made beside no intent says so and links nowhere", () => {
	const html = renderReviewHtml({ changeName: "add-review-html", reviewText: REVIEW_FIXTURE });

	expect(html).toContain("intent.md なし");
	expect(html).not.toContain('href="intent.html"');
	// The rest of the page is unchanged: the questions are still there.
	expect(html).toContain('<fieldset data-question="Q-1">');
});

test("a report and an intent holding a closing script tag still round-trip", () => {
	const tricky = REVIEW_FIXTURE.replace(
		"### [Q-3] R-2",
		["### [Q-8] R-2", '- Question: 閉じタグ </script> と <img src=x onerror=alert(1)> を含む問い', "- Options:", "  1. <b>太字</b> の選択肢: 説明も <script>alert(1)</script> を含む"].join("\n"),
	) + "\n### [Q-9] 引用外に置いた見出し\n";
	const html = renderReviewHtml({ changeName: "add-review-html", reviewText: tricky, intentContent: `${INTENT_FIXTURE}\n</script>\n` });

	expect(html.match(/<\/script>/gu)?.length).toBe(2);
	const data = embedded(html);
	// The report body is what was handed in, escaped rather than parsed, and the data element still opens.
	expect(data.questions.map((question) => question.id)).toContain("Q-8");
	expect(bodyOf(html)).not.toContain("<img src=x onerror=alert(1)>");
	expect(bodyOf(html)).toContain("&lt;img src=x onerror=alert(1)&gt;");
	// A heading outside the two sections stays content: it is neither a question nor a finding.
	expect(data.questions.map((question) => question.id)).not.toContain("Q-9");
});

test("the page carries the product's own words and no send of any kind", () => {
	const data = embedded(page());

	expect(data.changeName).toBe("add-review-html");
	expect(data.command).toBe(REVIEW_UPDATE_COMMAND);
	expect(data.nothingText).toBe(REVIEW_TEMPLATE_NOTHING);

	// spec 書き戻しの手段が無い: no form, no submit, no request, and no editor for the intent.
	const html = page();
	expect(html.match(/<form\b|XMLHttpRequest|fetch\(|<input\b[^>]*type="(text|submit)"/giu)).toBeNull();
	expect(html).toContain(`<pre id="report">`);
});

// --- the page's own code, run against stub elements (the level markup alone cannot reach) ---------

/** One element of the page: what it holds, and the handlers the page put on it. */
class Control {
	readonly listeners: Array<() => void> = [];
	textContent = "";
	value = "";
	disabled = false;
	selected = false;
	checked = false;

	addEventListener(_type: string, handler: () => void): void {
		this.listeners.push(handler);
	}

	fire(): void {
		for (const handler of this.listeners) handler();
	}

	select(): void {
		this.selected = true;
	}
}

/** One question's block, cut to the four reads the page makes of it. */
class Fieldset {
	readonly id: string;
	readonly own: Control;
	readonly supplement: Control;
	readonly radios: readonly Control[];

	constructor(id: string, own: Control, supplement: Control, radios: readonly Control[]) {
		this.id = id;
		this.own = own;
		this.supplement = supplement;
		this.radios = radios;
	}

	querySelector(selector: string): Control | null {
		if (selector === "textarea[id$='-own']") return this.own;
		if (selector === "textarea[id$='-supplement']") return this.supplement;
		return this.radios.find((radio) => radio.checked) ?? null;
	}

	querySelectorAll(_selector: string): readonly Control[] {
		return this.radios;
	}
}

/**
 * The page's own code, run against stubs of the four things it touches.
 *
 * A browser is out of reach here, and the markup alone would pass while every control stayed dead: the
 * whole embedded script stops parsing on one stray backtick in a comment, which no other case here
 * notices. The stubs are `document.getElementById`, `document.querySelectorAll`, and
 * `navigator.clipboard`, plus the fieldsets the page reads its radios out of — and they are what lets the
 * two answers of one question be switched and read back (spec 修正用の文の形). What a browser adds, real
 * rendering and a real clipboard, stays in the tasks' follow-up.
 */
function openPage(html: string, options: { clipboard?: "available" | "refused"; choose?: Record<string, string> } = {}) {
	const source = /<script type="module">([\s\S]*?)<\/script>/u.exec(html)?.[1];
	const json = /<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/u.exec(html)?.[1];
	if (source === undefined || json === undefined) throw new Error("the page holds no module or no data");
	const data = JSON.parse(json) as { questions: readonly { id: string; options: readonly unknown[] }[] };

	const elements = new Map<string, Control>();
	function at(id: string): Control {
		const found = elements.get(id);
		if (found === undefined) throw new Error(`the page asked for an element it never rendered: #${id}`);
		return found;
	}

	for (const id of ["review-data", "global", "build", "copy", "status", "output"]) elements.set(id, new Control());
	at("review-data").textContent = json;

	// One block per question, the way the page drew them: a radio per option plus "自分の案", or none at all.
	const boxes: Fieldset[] = [];
	for (const question of data.questions) {
		const own = new Control();
		own.disabled = question.options.length > 0;
		const radios = question.options.map((_option, position) => {
			const radio = new Control();
			radio.value = String(position);
			return radio;
		});
		if (question.options.length > 0) {
			const ownRadio = new Control();
			ownRadio.value = "own";
			radios.push(ownRadio);
		}
		boxes.push(new Fieldset(question.id, own, new Control(), radios));
	}

	const written: string[] = [];
	const navigatorStub =
		options.clipboard === "refused"
			? {
					get clipboard(): never {
						throw new Error("a local file is not a secure context");
					},
				}
			: { clipboard: { writeText: async (text: string) => void written.push(text) } };
	const documentStub = {
		getElementById: (id: string): Control | null => elements.get(id) ?? null,
		querySelectorAll: (_selector: string): readonly Fieldset[] => boxes,
	};
	// The `export` keywords are all that stands between this module body and a function body (the same cut
	// intent's cases make). Parsing is the point as much as running: an embedded body that does not parse —
	// one stray backtick in a comment is enough — is a page whose controls are all dead.
	new Function("document", "navigator", source.replace(/^export function/gmu, "function"))(documentStub, navigatorStub);

	/** Move a question's answer to `value` ("0", "1", or "own") and let the page react to it. */
	function choose(questionId: string, value: string): void {
		const box = boxes.find((one) => one.id === questionId);
		if (box === undefined) throw new Error(`the page renders no block for ${questionId}`);
		for (const radio of box.radios) radio.checked = radio.value === value;
		const picked = box.radios.find((radio) => radio.checked);
		if (picked === undefined) throw new Error(`the page has no radio ${value} for ${questionId}`);
		picked.fire();
	}

	if (options.choose !== undefined) for (const [id, value] of Object.entries(options.choose)) choose(id, value);

	return { at, choose, box: (id: string): Fieldset | undefined => boxes.find((one) => one.id === id), written };
}

test("the page opens with nothing chosen and the build button shows a text without touching the clipboard", async () => {
	const opened = openPage(page());

	expect(opened.at("status").textContent).toBe("");
	expect(opened.at("output").value).toBe("");

	opened.at("build").fire();
	await Promise.resolve();

	// The mechanical finding alone is an answer, so a text appears (spec 機械的な R-n だけがあっても文を作る).
	expect(opened.at("output").value.split("\n")[0]).toBe(`${REVIEW_UPDATE_COMMAND} add-review-html`);
	expect(opened.at("output").value).toContain(FIXTURE_MECHANICAL.id);
	// Building is not copying: it stops at the field and its status line (d-verify1 C-4).
	expect(opened.written).toEqual([]);
	expect(opened.at("status").textContent).not.toBe("");

	opened.at("copy").fire();
	await Promise.resolve();
	expect(opened.written).toEqual([opened.at("output").value]);
});

test("the page's own field is the answer only while 「自分の案」 stands chosen", async () => {
	const opened = openPage(page());
	const own = opened.box("Q-1")?.own;
	if (own === undefined) throw new Error("Q-1 holds no free field");

	// An option question reaches its free field through the last radio, and the typed idea counts then.
	expect(own.disabled).toBe(true);
	opened.choose("Q-1", "own");
	expect(own.disabled).toBe(false);
	own.value = "どちらでもない案";
	opened.at("build").fire();
	await Promise.resolve();
	expect(opened.at("output").value).toContain("どちらでもない案");

	// Picking an option after typing it is the switch that must drop the idea (spec 修正用の文の形).
	const picked = openPage(page());
	const other = picked.box("Q-1")?.own;
	if (other === undefined) throw new Error("Q-1 holds no free field");
	picked.choose("Q-1", "own");
	other.value = "どちらでもない案";
	picked.choose("Q-1", "0");
	expect(other.disabled).toBe(true);
	picked.at("build").fire();
	await Promise.resolve();

	const text = picked.at("output").value;
	expect(text).toContain(`- Chosen option: ${String(FIXTURE_OPTIONED[0]?.options[0]?.name ?? "")}`);
	expect(text).not.toContain("どちらでもない案");
});

test("a clipboard a local file cannot reach falls back to selecting the whole text", async () => {
	const opened = openPage(page(), { clipboard: "refused" });

	opened.at("build").fire();
	await Promise.resolve();
	opened.at("copy").fire();
	await Promise.resolve();

	expect(opened.written).toEqual([]);
	expect(opened.at("output").selected).toBe(true);
	expect(opened.at("status").textContent).toContain("クリップボード");
});

test("with nothing answered and no mechanical finding the page says there is nothing to reflect", async () => {
	const opened = openPage(renderReviewHtml({ changeName: "add-one", reviewText: "## User Decisions\n\n### [Q-1] R-1\n- Question: 答えの無い問い\n" }));

	opened.at("build").fire();
	await Promise.resolve();

	expect(opened.at("output").value).toBe("");
	expect(opened.at("status").textContent).toBe(REVIEW_TEMPLATE_NOTHING);
});

// ---------------------------------------------------------------------------
// 5.2 when a settle may write the page
// ---------------------------------------------------------------------------

/** The three things the layer reads of the phase, faked the way the intent cases fake them. */
function phaseOf(step: string | undefined): IntentStepPhase & { start(): void } {
	let instance = step === undefined ? undefined : { name: step };
	let started = false;
	let starts = 0;
	return {
		step: () => instance,
		runId: () => (instance === undefined ? undefined : `run-${starts}`),
		stepStartedByInput: () => started,
		start() {
			starts += 1;
			started = true;
			if (step !== undefined) instance = { name: step };
		},
	};
}

/** A change directory on disk, with the intent the review was written against. */
async function makeChange(body: string | undefined, change = "add-one"): Promise<{ root: string; changeRoot: string }> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-review-html-"));
	const changeRoot = path.join(root, "openspec", "changes", change);
	await mkdir(changeRoot, { recursive: true });
	if (body !== undefined) await writeFile(path.join(changeRoot, "intent.md"), body, "utf8");
	return { root, changeRoot };
}

function execResult(partial: Partial<ExecResult> = {}): ExecResult {
	return { stdout: "", stderr: "", code: 0, killed: false, truncated: false, ...partial };
}

/** The resolver the entry wires for production, over the fake host's `exec`. */
function resolverThrough(pi: FakePi, cwd: string) {
	return async (changeName: string) => {
		try {
			const answer = await pi.exec("openspec", ["status", "--change", changeName, "--json"], { cwd });
			if (answer.killed || answer.code !== 0) return { kind: "error" as const, reason: `exit ${answer.code}` };
			return parseChangeRoot(answer.stdout);
		} catch {
			return { kind: "error" as const, reason: "the openspec CLI could not be executed" };
		}
	};
}

/** A review run wired the way the entry wires it. */
async function reviewHarness(
	options: {
		cwd?: string;
		mode?: ExtensionContext["mode"];
		step?: string | undefined;
		urls?: readonly string[];
		/** A host of the case's own, for a runtime that behaves differently on one call. */
		pi?: FakePi;
	} = {},
) {
	const root = options.cwd ?? (await mkdtemp(path.join(tmpdir(), "spirits-review-html-")));
	const pi = options.pi ?? new FakePi();
	const phase = phaseOf(options.step ?? REVIEW_STEP_NAME);
	registerReviewHtml(asExtensionApi(pi), {
		phase,
		parseCommandInput: (text) => {
			// The shape routing hands the entry: the whole argument string plus its first word.
			const space = text.indexOf(" ");
			if (space < 0) return undefined;
			const rest = text.slice(space + 1).trim();
			const end = rest.search(/\s/);
			return { firstArgument: end === -1 ? rest : rest.slice(0, end), rest };
		},
		resolveChangeRoot: resolverThrough(pi, root),
		servedReviewUrls: () => options.urls ?? [],
	});
	const notices: Array<{ message: string; type: string | undefined }> = [];
	const ctx = fakeContext({
		ui: fakeUi({ notify: (message: string, type?: "info" | "warning" | "error") => void notices.push({ message, type }) }),
		mode: options.mode ?? "tui",
		cwd: root,
		sessionManager: fakeSessionManager({ getBranch: () => [] }),
	});
	return { pi, ctx, phase, root, notices };
}

/** Run a review that answered with {@link REVIEW_FIXTURE}, through every boundary in order. */
async function reviewRun(
	harness: Awaited<ReturnType<typeof reviewHarness>>,
	options: { outcome?: "completed" | "aborted" | "error" | "none"; settled?: boolean; aborted?: boolean; input?: string } = {},
): Promise<void> {
	const { pi, ctx, phase } = harness;
	phase.start();
	await pi.fire("input", makeInputEvent(options.input ?? `/skill:${REVIEW_STEP_NAME} add-one`), ctx);
	await pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage(REVIEW_FIXTURE)] }, ctx);
	if (options.outcome !== "none") {
		await pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: options.outcome ?? "completed" }, ctx);
	}
	if (options.settled !== false) await pi.fire("agent_settled", { type: "agent_settled", aborted: options.aborted ?? false }, ctx);
}

const reviewPage = (changeRoot: string): string => path.join(changeRoot, "review.html");

/** The saved review reports of a change directory, whatever number they carry. */
async function savedReports(changeRoot: string): Promise<string[]> {
	return (await readdir(changeRoot)).filter((name) => /^review\d+\.md$/u.test(name)).sort();
}

test("a review that ends cleanly writes the page and says so once with its URL", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot, urls: [`http://192.0.2.10:4738/add-one/review.html`] });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	const written = await Bun.file(reviewPage(changeRoot)).text();
	expect(written).toContain("<!doctype html>");
	expect(written).toContain("レビュー結果をブラウザで読めるようにする");
	expect(harness.pi.errors).toEqual([]);
	// One notice, naming the file and where it is served.
	expect(harness.notices).toHaveLength(1);
	expect(harness.notices[0]?.message).toContain(reviewPage(changeRoot));
	expect(harness.notices[0]?.message).toContain(`http://192.0.2.10:4738/add-one/review.html`);
	// The supplement field of every question is there, so an answer has a place to go.
	expect(written).toContain(REVIEW_SUPPLEMENT_LABEL);
});

test("the write notice has no url when nothing serves the page", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(true);
	expect(harness.notices).toHaveLength(1);
	expect(harness.notices[0]?.message).not.toContain("http://");
});

test("a review served by the real listener answers the review page it just wrote", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const probe = (await import("node:http")).createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const address = probe.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	await new Promise<void>((resolve) => probe.close(() => resolve()));
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { SPIRITS_INTENT_HTML_ADDRESS: "127.0.0.1", SPIRITS_INTENT_HTML_PORT: String(port) },
		listAddresses: () => ["192.0.2.10"],
	});
	const harness = await reviewHarness({ cwd: changeRoot, urls: serving.servedUrls("add-one", "review") });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	try {
		// The listener is not bound yet, and a review never binds it: the intent page has to be the one that
		// started it (design Decision 2).
		expect(serving.servedUrls("add-one", "review")).toEqual([]);
		await serving.ensureStarted({ mode: "tui", changeName: "add-one", page: "intent", notify: () => {} });

		await reviewRun(harness);

		const response = await fetch(`http://127.0.0.1:${port}/add-one/review.html`);
		expect(response.status).toBe(200);
		expect(await response.text()).toContain("配信をレビューでも起こすか");
	} finally {
		await serving.close();
	}
});

test("a settle boundary alone writes nothing: the write waits for the run to be over", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness, { settled: false });

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await savedReports(changeRoot)).toEqual([]);
});

test("a run recorded as aborted or error writes nothing even when the settle says it was not aborted", async () => {
	for (const outcome of ["aborted", "error"] as const) {
		const { changeRoot } = await makeChange(INTENT_FIXTURE);
		const harness = await reviewHarness({ cwd: changeRoot });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

		await reviewRun(harness, { outcome });

		expect(await Bun.file(reviewPage(changeRoot)).exists(), outcome).toBe(false);
		expect(await savedReports(changeRoot), outcome).toEqual([]);
		expect(harness.notices, outcome).toEqual([]);
		expect(harness.pi.errors, outcome).toEqual([]);
	}
});

test("a settle that reports an abort writes nothing", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness, { outcome: "completed", aborted: true });

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await savedReports(changeRoot)).toEqual([]);
});

test("an input with no change name writes nothing and says so once", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });

	await reviewRun(harness, { input: `/skill:${REVIEW_STEP_NAME}` });

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	// No CLI call was made either: there was no name to ask about.
	expect(harness.pi.execs).toEqual([]);
	expect(await savedReports(changeRoot)).toEqual([]);
	expect(harness.notices).toEqual([{ message: REVIEW_TARGET_UNRESOLVED_NOTICE, type: "info" }]);
});

test("an input whose name is followed by --store writes nothing and says so once", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	// A store the review was asked to read is not a directory this layer may write into, so no name is held
	// at all — the "other argument" of the spec's scenario is exactly this flag, and neither the page nor a
	// numbered report is written, and the notice stays the single one (spec 対象の一致).
	await reviewRun(harness, { input: `/skill:${REVIEW_STEP_NAME} add-one --store other-repo` });

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await readdir(changeRoot)).toEqual(["intent.md"]);
	expect(harness.pi.execs).toEqual([]);
	expect(harness.notices).toEqual([{ message: REVIEW_TARGET_UNRESOLVED_NOTICE, type: "info" }]);
});

// A second round names its previous report with `@<file>` and adds an instruction (spec `opsx-review-html` /
// @file と instruction が続く入力では書く, and `opsx-review-report` / 対象の一致): the extra arguments are the
// review's own and do not cancel the target, so both writes land — and the report writes without adding a
// notice of its own (R-7).
test("an input with @file and an instruction writes the page and the next report", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	await writeFile(path.join(changeRoot, "review1.md"), "first round\n", "utf8");
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness, {
		input: `/skill:${REVIEW_STEP_NAME} add-one @openspec/changes/add-one/review1.md 指摘解消の確認`,
	});

	expect(await Bun.file(reviewPage(changeRoot)).text()).toContain("<!doctype html>");
	expect(await savedReports(changeRoot)).toEqual(["review1.md", "review2.md"]);
	expect(await Bun.file(path.join(changeRoot, "review2.md")).text()).toBe(REVIEW_FIXTURE);
	// The previous report the input pointed at keeps its bytes: a review reads it back, never rewrites it.
	expect(await Bun.file(path.join(changeRoot, "review1.md")).text()).toBe("first round\n");
	expect(harness.notices).toHaveLength(1);
	expect(harness.notices[0]?.message).toContain(reviewPage(changeRoot));
	expect(harness.pi.errors).toEqual([]);
});

test("a change the CLI cannot resolve writes nothing and says so once", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	// No answer queued is a CLI that is not installed, the same "no target" as a non-zero exit.

	await reviewRun(harness);

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await savedReports(changeRoot)).toEqual([]);
	expect(harness.notices).toEqual([{ message: REVIEW_TARGET_UNRESOLVED_NOTICE, type: "info" }]);
	expect(harness.pi.errors).toEqual([]);
});

test("a session that is not a terminal writes nothing", async () => {
	for (const mode of ["rpc", "print", "json"] as const) {
		const { changeRoot } = await makeChange(INTENT_FIXTURE);
		const harness = await reviewHarness({ cwd: changeRoot, mode });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

		await reviewRun(harness);

		expect(await Bun.file(reviewPage(changeRoot)).exists(), mode).toBe(false);
		expect(await savedReports(changeRoot), mode).toEqual([]);
		expect(harness.notices, mode).toEqual([]);
		expect(harness.pi.errors, mode).toEqual([]);
	}
});

test("a directory that will not take the page leaves nothing behind", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	await chmod(changeRoot, 0o500);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	try {
		await reviewRun(harness);
	} finally {
		await chmod(changeRoot, 0o700);
	}

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await savedReports(changeRoot)).toEqual([]);
	expect(harness.notices).toEqual([]);
	expect(harness.pi.errors).toEqual([]);
});

test("an existing review.html that is a symlink is left alone", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const outside = path.join(path.dirname(path.dirname(changeRoot)), "outside.html");
	await writeFile(outside, "<!doctype html><p>outside</p>", "utf8");
	await symlink(outside, reviewPage(changeRoot));
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(outside).text()).toBe("<!doctype html><p>outside</p>");
	expect(harness.notices).toEqual([]);
	expect(harness.pi.errors).toEqual([]);
});

test("an intent.md that is a symlink reads as no intent", async () => {
	const { changeRoot } = await makeChange(undefined);
	const outside = path.join(path.dirname(path.dirname(changeRoot)), "outside.md");
	await writeFile(outside, "# 意図のふり\n", "utf8");
	await symlink(outside, path.join(changeRoot, "intent.md"));
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	const written = await Bun.file(reviewPage(changeRoot)).text();
	expect(written).toContain("intent.md なし");
	expect(written).not.toContain("意図のふり");
});

test("a run of another step is none of this layer's business", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot, step: "opsx-propose" });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(false);
	expect(await savedReports(changeRoot)).toEqual([]);
	expect(harness.notices).toEqual([]);
});

test("a second settle for the same run writes a second page not at all", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);
	// The same settle again, with the slot already spent.
	await harness.pi.fire("agent_settled", { type: "agent_settled", aborted: false }, harness.ctx);

	expect(harness.notices).toHaveLength(1);
});

test("the page is overwritten on the next review of the same change", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	await reviewRun(harness);
	const first = await Bun.file(reviewPage(changeRoot)).text();

	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	await reviewRun(harness);

	expect(await Bun.file(reviewPage(changeRoot)).text()).toBe(first);
	// The page stays the one file overwritten in place; the runs stack up beside it as numbered reports,
	// one per run, and the first page's twin report keeps its bytes (spec `opsx-review-report`).
	expect(await Bun.file(path.join(changeRoot, "review1.md")).text()).toBe(REVIEW_FIXTURE);
	expect(await Bun.file(path.join(changeRoot, "review2.md")).text()).toBe(REVIEW_FIXTURE);
	const names = await readdir(changeRoot);
	expect(names.sort()).toEqual(["intent.md", "review.html", "review1.md", "review2.md"]);
});

// spec `opsx-review-report` / レビュー結果 Markdown の作成: the report is the run's answer verbatim, saved
// at the same settle as the page, and its one write buys no notice of its own — the page's notice stays
// the single line the terminal sees.
test("a clean review saves its answer verbatim as review1.md beside the page", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(path.join(changeRoot, "review1.md")).text()).toBe(REVIEW_FIXTURE);
	expect(await savedReports(changeRoot)).toEqual(["review1.md"]);
	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(true);
	// One notice, and it is the page's — the report adds none.
	expect(harness.notices).toHaveLength(1);
	expect(harness.notices[0]?.message).toContain(reviewPage(changeRoot));
	expect(harness.pi.errors).toEqual([]);
});

// spec `opsx-review-report` / レビュー結果 Markdown は連番で残る: the number is one past the highest,
// a gap is never repaired, and the earlier reports keep the bytes they had.
test("a gap in the series is skipped and the earlier reports keep their bytes", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	await writeFile(path.join(changeRoot, "review1.md"), "first round\n", "utf8");
	await writeFile(path.join(changeRoot, "review3.md"), "third round\n", "utf8");
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await savedReports(changeRoot)).toEqual(["review1.md", "review3.md", "review4.md"]);
	expect(await Bun.file(path.join(changeRoot, "review4.md")).text()).toBe(REVIEW_FIXTURE);
	expect(await Bun.file(path.join(changeRoot, "review1.md")).text()).toBe("first round\n");
	expect(await Bun.file(path.join(changeRoot, "review3.md")).text()).toBe("third round\n");
	expect(harness.notices).toHaveLength(1);
});

// spec `opsx-review-report` / 対象の一致, 書き込み先がシンボリックリンクなら書かない: the series number
// walks past the link, so the exclusive create lands the report at the next number — and the link itself
// is never opened for writing (`O_NOFOLLOW`), which is what keeps its target's bytes untouched.
test("an existing reviewN.md that is a symlink is never written through", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const outside = path.join(path.dirname(path.dirname(changeRoot)), "outside.md");
	await writeFile(outside, "not a review\n", "utf8");
	await symlink(outside, path.join(changeRoot, "review1.md"));
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(outside).text()).toBe("not a review\n");
	expect((await lstat(path.join(changeRoot, "review1.md"))).isSymbolicLink()).toBe(true);
	// The scan counts the link as the highest number and lands the answer at the next one, untouched names aside.
	expect(await savedReports(changeRoot)).toEqual(["review1.md", "review2.md"]);
	expect(await Bun.file(path.join(changeRoot, "review2.md")).text()).toBe(REVIEW_FIXTURE);
	expect(harness.notices).toHaveLength(1);
	expect(harness.pi.errors).toEqual([]);
});

// Markdown-specific failure (R-7): the page already exists and is writable, so its in-place rewrite can
// land while a *new* name cannot — a directory without write permission fails only the exclusive create.
// The run must lose the report and nothing else: page rewritten, its one notice, no error.
test("a directory that will not take new files loses only the report: the page is rewritten and said so once", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	await writeFile(reviewPage(changeRoot), "<!doctype html><p>stale</p>", "utf8");
	await chmod(changeRoot, 0o500);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	try {
		await reviewRun(harness);
	} finally {
		await chmod(changeRoot, 0o700);
	}

	const written = await Bun.file(reviewPage(changeRoot)).text();
	expect(written).toContain("レビュー結果をブラウザで読めるようにする");
	expect(written).not.toContain("stale");
	// No report was created, and the failure stayed silent: no notice beside the page's, no error.
	expect(await savedReports(changeRoot)).toEqual([]);
	expect(harness.notices).toHaveLength(1);
	expect(harness.pi.errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// 3.3 the review digest block, at the same boundaries as the page
// ---------------------------------------------------------------------------

/** The digest blocks this runtime appended, whatever else it wrote to the session. */
function digests(pi: FakePi): Array<{ customType: string; data: unknown }> {
	return pi.entries.filter((entry) => entry.customType === REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE);
}

// spec opsx-review-digest / 正常終了したレビュー run の終端に要点ブロックを出す. The fixture's answer now
// carries a `## Summary` section, so every clean named run below lands one summary block keyed to its change.
test("a clean review leaves one digest block named for its change", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	const blocks = digests(harness.pi);
	expect(blocks).toHaveLength(1);
	expect(blocks[0]?.data).toMatchObject({ changeName: "add-one" });
	const digest = (blocks[0]?.data as { digest?: string }).digest ?? "";
	// The composed summary, in the builder's own shape: overview, question with its options, findings lines.
	for (const line of FIXTURE_OVERVIEW_LINES.slice(2)) expect(digest, line).toContain(line);
	expect(digest).toContain("### [Q-1] R-2");
	expect(digest).toContain("  1. 既存の待ち受けを共用する: 新しいポートを増やさない");
	expect(digest).toContain("- R-1 (Blocker)");
	expect(digest).toContain("- R-3 (Minor)");
	expect(harness.pi.errors).toEqual([]);
});

// spec opsx-review-digest / review.html を書かない run でも出る: both name-less spellings of the input —
// no first argument at all, and a name followed by a store — end with only the "no target" notice, yet
// each leaves its digest block behind. Two runs, two blocks, zero pages.
test("the nameless input and the store-spelled input leave their blocks without a page", async () => {
	const inputs = [`/skill:${REVIEW_STEP_NAME}`, `/skill:${REVIEW_STEP_NAME} add-one --store other-repo`];
	let blocks = 0;
	for (const input of inputs) {
		const { changeRoot } = await makeChange(INTENT_FIXTURE);
		const harness = await reviewHarness({ cwd: changeRoot });
		await reviewRun(harness, { input });
		expect(await Bun.file(reviewPage(changeRoot)).exists(), input).toBe(false);
		expect(harness.notices, input).toEqual([{ message: REVIEW_TARGET_UNRESOLVED_NOTICE, type: "info" }]);
		const own = digests(harness.pi);
		expect(own, input).toHaveLength(1);
		// No name was held, so the record has none to carry either.
		expect((own[0]?.data as { changeName?: string }).changeName, input).toBe("");
		blocks += 1;
	}
	expect(blocks).toBe(2);
});

// One block per run, not per boundary: the settle that spent the slot leaves nothing for a second one.
test("the settle of the same run appends a second block not at all", async () => {
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);
	await harness.pi.fire("agent_settled", { type: "agent_settled", aborted: false }, harness.ctx);

	expect(digests(harness.pi)).toHaveLength(1);
});

// The block is a screen event beside the page: every non-terminal mode keeps its output exactly as it was,
// and an interrupted, errored, or not-yet-settled run lands nothing.
test("no mode that has no screen gains a block, and neither does any run that did not end clean", async () => {
	for (const mode of ["rpc", "print", "json"] as const) {
		const { changeRoot } = await makeChange(INTENT_FIXTURE);
		const harness = await reviewHarness({ cwd: changeRoot, mode });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
		await reviewRun(harness);
		expect(digests(harness.pi), mode).toEqual([]);
	}
	for (const options of [{ outcome: "aborted" as const }, { outcome: "error" as const }, { settled: false }]) {
		const { changeRoot } = await makeChange(INTENT_FIXTURE);
		const harness = await reviewHarness({ cwd: changeRoot });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
		await reviewRun(harness, options);
		expect(digests(harness.pi), JSON.stringify(options)).toEqual([]);
	}
});

// The block's own try: a runtime that refuses appends loses the summary and nothing else. The page is
// still written, its notice still goes out, and the run does not see an error (design Decision 7).
test("a host that refuses the append still writes the page and says so once", async () => {
	class AppendRefusingHost extends FakePi {
		override appendEntry(): void {
			throw new Error("the runtime refused the block");
		}
	}
	const { changeRoot } = await makeChange(INTENT_FIXTURE);
	const harness = await reviewHarness({ cwd: changeRoot, pi: new AppendRefusingHost() });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await reviewRun(harness);

	expect(await Bun.file(reviewPage(changeRoot)).exists()).toBe(true);
	expect(harness.notices).toHaveLength(1);
	expect(digests(harness.pi)).toEqual([]);
	expect(harness.pi.errors).toEqual([]);
});
