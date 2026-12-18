/**
 * `intent.html`: what the generated page holds, and when writing it is allowed.
 *
 * Two subjects share this file because they are the two halves of one file on disk. The first half
 * builds a page from an `intent.md` fixture and reads the result as text — the elements, the escapes,
 * and the data the fields are filled from. The second half drives the layer through the host boundaries
 * that decide whether a settle writes anything at all, on a real change directory in a temporary root.
 *
 * `paste.js` is deliberately **not** imported here: the page embeds it as text, and the same file that
 * embeds it must not also import it as a module (design Decision 5). Its own behaviour is pinned in
 * `test/harness-intent-paste.test.ts`.
 */

import { expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExecResult, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	COMMAND_SPIRITS_INTENT_APPLY,
	INTENT_APPLY_SHA_PREFIX,
	INTENT_EXTRA_REQUEST_LABEL,
	INTENT_FENCE_MIN,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_LISTEN_FAILED_NOTICE,
	ENV_INTENT_HTML_ADDRESS,
	ENV_INTENT_HTML_PORT,
	INTENT_LINE_LIMIT,
	INTENT_SECTION_HEADINGS,
	STEP_NAME_OPSX_PROPOSE,
} from "../src/constants.ts";
import { registerIntentHtml, renderIntentHtml } from "../src/harness/intent/html.ts";
import type { ServeIntentHtml } from "../src/shared/intent-html-serving.ts";
import { createIntentHtmlServer } from "../src/harness/intent/serve.ts";
import { parseIntentSections, sha256Of } from "../src/shared/intent-document.ts";
import { registerIntentTranscript } from "../src/harness/intent/transcript.ts";
import { createIntentTargetTracker, type IntentStepPhase } from "../src/harness/intent/target.ts";
import { parseChangeRoot } from "../src/verify/change-root.ts";
import { asExtensionApi, fakeContext, fakeSessionManager, fakeUi } from "./host/fake-pi.ts";
import { FakePi, makeInputEvent } from "./routing/fake-pi.ts";

/** The five sections of a propose's own output, in the order the intent skill writes them. */
const INTENT_FIXTURE = [
	"## Anchor",
	"",
	"- A1: 意図をブラウザで読めるようにする",
	"- A2: 編集した結果を LLM を経ずに戻す",
	"",
	"## In and Out of Scope",
	"",
	"- In scope: intent.html を書く",
	"- Out of scope: localhost 配信は作らない",
	"",
	"## Completion Criteria",
	"",
	"- 生成した intent.html が開ける",
	"- 編集欄が 4 つある",
	"",
	"## Open Questions",
	"",
	"- git に置くか",
	"",
	"## Original Request",
	"",
	"```text",
	"依頼: 範囲の基準をレビュー前に直せるようにして",
	"```",
	"",
].join("\n");

/** The page built from an `intent.md`, named for the change the cases call theirs. */
function page(content = INTENT_FIXTURE): string {
	return renderIntentHtml({ changeName: "add-intent-edit-html", content, sha256: sha256Of(content) });
}

/** The embedded data of a page, read back the way the browser reads it: out of the one JSON element. */
function embedded(html: string): {
	changeName: string;
	command: string;
	shaPrefix: string;
	sha256: string;
	headings: string[];
	limit: number;
	fenceMin: number;
	extraLabel: string;
	sections: Array<{ heading: string; initial: string }>;
	originalRequest: string;
} {
	const element = /<script type="application\/json" id="intent-data">([\s\S]*?)<\/script>/u.exec(html);
	if (element?.[1] === undefined) throw new Error("the page carries no data element");
	return JSON.parse(element[1]);
}

// ---------------------------------------------------------------------------
// 4.2 what the generated page holds
// ---------------------------------------------------------------------------

test("a page is generated from an intent.md fixture", () => {
	const html = page();

	expect(html.startsWith("<!doctype html>")).toBe(true);
	expect(html).toContain("add-intent-edit-html");
	// One inline stylesheet, so the page reads the same with no network and no theme of its own.
	expect(html.match(/<style>/gu)?.length).toBe(1);
});

// R-2: the page holds its data and its behaviour in exactly two elements, so a check of the closing tags
// is a check of those two and not of a third the generator forgot about.
test("the page holds two script elements and two closing tags", () => {
	const html = page();

	expect(html.match(/<script\b[^>]*>/gu)?.map((tag) => tag.replace(/\s+id="intent-data"/u, ""))).toEqual([
		'<script type="application/json">',
		'<script type="module">',
	]);
	expect(html.match(/<\/script>/gu)?.length).toBe(2);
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

test("the four edit fields start from the fixture's four section bodies", () => {
	const html = page();
	const data = embedded(html);
	const bodies = parseIntentSections(INTENT_FIXTURE);

	// The fields the page builds are the four editable sections, in the template's order, and the request
	// is not one of them.
	expect(html.match(/<textarea\b[^>]*data-heading=/gu)?.length).toBe(4);
	for (const [index, heading] of INTENT_SECTION_HEADINGS.slice(0, -1).entries()) {
		expect(html).toContain(`<textarea id="field-${index}" data-heading="${heading}"`);
	}
	expect(data.sections.map((section) => section.heading)).toEqual(INTENT_SECTION_HEADINGS.slice(0, -1));
	for (const [index, section] of data.sections.entries()) {
		expect(section.initial, section.heading).toBe(bodies[index]?.body);
	}
	// The bodies are the fixture's own lines, not a re-typed summary of them.
	expect(data.sections[0]?.initial).toContain("- A1: 意図をブラウザで読めるようにする");
	expect(data.sections[3]?.initial).toContain("- git に置くか");
});

test("the request is displayed and only the extra request is a field", () => {
	const html = page();
	const data = embedded(html);

	// The request never reaches a `<textarea>` or an `<input>`: it is handed to one element the browser
	// fills as text, and the only addition is a field of its own.
	expect(html).toContain('<pre id="request"></pre>');
	expect(html).toContain(`for="extra">${INTENT_EXTRA_REQUEST_LABEL}`);
	expect(html.match(/<textarea\b/gu)?.length).toBe(6);
	expect(html.match(/<input\b/gu)).toBeNull();
	expect(data.originalRequest).toContain("依頼: 範囲の基準をレビュー前に直せるようにして");
	expect(data.sections.some((section) => section.initial.includes("範囲の基準をレビュー前に"))).toBe(false);
	// Which means the request section's text is nowhere in the markup that a field could edit.
	expect(html.slice(0, html.indexOf('<script type="application/json"'))).not.toContain(
		"依頼: 範囲の基準をレビュー前に直せるようにして",
	);
});

test("the page carries the SHA-256 of the intent.md it was generated from", () => {
	const data = embedded(page());

	expect(data.sha256).toBe(sha256Of(INTENT_FIXTURE));
	expect(data.sha256).toMatch(/^[0-9a-f]{64}$/u);
});

test("a body holding a closing script tag and backticks still round-trips through the data element", () => {
	const tricky = [
		"## Anchor",
		"",
		"- 閉じタグ </script> を含む見出し",
		"",
		"## In and Out of Scope",
		"",
		"```",
		"</script>",
		"````",
		"- バッククォート 4 連 ``` と 5 連 ````` 混在",
		"",
		"## Completion Criteria",
		"",
		"- 要素が閉じない",
		"",
		"## Open Questions",
		"",
		"## Original Request",
		"",
		"```text",
		"依頼: </script> を含む本文です",
		"```",
		"",
	].join("\n");
	const html = page(tricky);

	// The two elements are still the only ones the parser can close, and the JSON element is still open
	// at its own closing tag: every `<` of the content went in as <.
	expect(html.match(/<\/script>/gu)?.length).toBe(2);
	const data = embedded(html);
	expect(data.sections[0]?.initial).toContain("</script>");
	expect(data.sections[1]?.initial).toBe(parseIntentSections(tricky)[1]?.body);
	expect(data.originalRequest).toContain("依頼: </script> を含む本文です");
	// The section split ignored the `</script>` lines and kept the five sections.
	expect(parseIntentSections(tricky).map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
});

// design Decision 6: an intent that quotes this file's own form, or any command block, carries a heading
// line inside a fence. Reading it as structure would split sections nobody wrote.
test("a ## Anchor line inside a fence does not break the five sections", () => {
	const withFence = [
		"## Anchor",
		"",
		"- A1: 唯一の Anchor",
		"",
		"## In and Out of Scope",
		"",
		"```md",
		"## Anchor",
		"",
		"- これは引用の中の見出し",
		"```",
		"",
		"## Completion Criteria",
		"",
		"- 切り出しが壊れない",
		"",
		"## Open Questions",
		"",
		"## Original Request",
		"",
		"```text",
		"依頼",
		"```",
		"",
	].join("\n");

	const sections = parseIntentSections(withFence);
	expect(sections.map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
	expect(sections[0]?.body).toBe("\n- A1: 唯一の Anchor\n\n");
	// The quoted heading stayed where it was written: inside the second section's body.
	expect(sections[1]?.body).toContain("## Anchor");

	const data = embedded(page(withFence));
	expect(data.sections[1]?.initial).toContain("これは引用の中の見出し");
	// The fenced `## Anchor` is content, so the second section is still the one that speaks of doing.
	expect(data.sections[2]?.initial).toContain("- 切り出しが壊れない");
});

/**
 * The page's code, run against a hand-made DOM.
 *
 * A browser is not in reach here, and the page is only worth what its fields actually hold: reading the
 * generated markup alone would have passed while every field stayed empty, because the bodies sit in the
 * data element and the code is what moves them into the fields. So the module's own source is run against
 * stubs of the three things it touches — `document.getElementById`, `addEventListener`, and
 * `navigator.clipboard` — with the `export` keywords taken off, which is all that stands between a module
 * body and `new Function`. What a browser adds — real rendering, a real clipboard, real pasting — stays a
 * manual follow-up (tasks Workflow follow-up).
 */
function runPage(html: string, options: { clipboard?: "available" | "refused" } = {}) {
	const source = /<script type="module">([\s\S]*?)<\/script>/u.exec(html)?.[1];
	const json = /<script type="application\/json" id="intent-data">([\s\S]*?)<\/script>/u.exec(html)?.[1];
	if (source === undefined || json === undefined) throw new Error("the page holds no module or no data");

	class Stub {
		readonly listeners: Array<() => void> = [];
		textContent = "";
		className = "";
		selected = false;
		copied: string[] = [];
		#raw = "";

		/**
		 * The field's text, normalised the way a real `textarea` normalises it: every line ending the page
		 * hands over comes back as LF. A stub that kept the bytes it was given could not show the CRLF
		 * failure, which is why an earlier version of these cases passed over it (d-verify2 C-3).
		 */
		get value(): string {
			return this.#raw;
		}

		set value(text: string) {
			this.#raw = String(text).replace(/\r\n?/gu, "\n");
		}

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

	const elements = new Map<string, Stub>();
	function at(id: string): Stub {
		const found = elements.get(id);
		if (found === undefined) throw new Error(`the page asked for an element it never rendered: #${id}`);
		return found;
	};
	for (const id of ["intent-data", "field-0", "field-1", "field-2", "field-3", "extra", "counter", "request", "build", "copy", "status", "output"]) {
		elements.set(id, new Stub());
	}
	// The browser hands a script element's text to whoever asks for it, which is how the page reads its data.
	at("intent-data").textContent = json;
	const clipboard =
		options.clipboard === "refused"
			? {
					get clipboard(): never {
						throw new Error("a local file is not a secure context");
					},
				}
			: {
					clipboard: {
						writeText: async (text: string) => void at("output").copied.push(text),
					},
				};
		new Function("document", "navigator", source.replace(/^export function/gmu, "function"))(
			{ getElementById: (id: string) => elements.get(id) ?? null },
			clipboard,
		);

	return { at, data: JSON.parse(json) as { sections: Array<{ initial: string }>; limit: number } };
}

test("opened, the page puts the intent into its fields and counts what it put there", () => {
	const opened = runPage(page());

	// The four fields hold the four bodies, and nothing else is filled.
	for (const [index, section] of opened.data.sections.entries()) {
		expect(opened.at(`field-${index}`).value, `field ${index}`).toBe(section.initial);
	}
	expect(opened.at("extra").value).toBe("");
	expect(opened.at("request").textContent).toContain("範囲の基準をレビュー前に直せるようにして");
	// The count line reads the four fields the way the intent skill counts: 2 + 2 + 2 + 1 non-blank lines.
	// The blank spacing is what this leaves out — a field holds no heading of its own to leave out (spec
	// 行数の警告, d-verify2 C-2).
	expect(opened.at("counter").textContent).toBe(`7 / ${opened.data.limit} 行`);
	expect(opened.at("counter").className).toBe("");
});

test("editing a field moves the count, and past the ceiling it only warns", () => {
	const opened = runPage(page());

	const lines = Array.from({ length: 61 }, (_unused, index) => `- 項目 ${index + 1}`).join("\n");
	opened.at("field-1").value = `\n${lines}\n`;
	opened.at("field-1").fire();

	// 61 lines in the second field replace its own 2, over the 2 + 2 + 1 the other three hold.
	expect(opened.at("counter").textContent).toBe(`66 / ${opened.data.limit} 行（上限を超えています）`);
	expect(opened.at("counter").className).toBe("warn");
	// A warning that stopped the build would leave no way out of an over-long intent.
	opened.at("build").fire();
	expect(opened.at("output").value).toContain("/spirits-intent-apply add-intent-edit-html");
	expect(opened.at("output").value).toContain("- 項目 61");
});

test("the built text is shown for copying, and a clipboard that refuses selects the field", async () => {
	const filled = runPage(page());
	filled.at("field-0").value = "\n- A1: 直した\n";
	filled.at("build").fire();
	await Promise.resolve();

	expect(filled.at("output").value.split("\n")[0]).toBe("/spirits-intent-apply add-intent-edit-html");
	expect(filled.at("output").copied).toEqual([filled.at("output").value]);
	expect(filled.at("output").selected).toBe(false);

	// `file://` is no secure context, so the same button has to fall back to selecting the text.
	const refused = runPage(page(), { clipboard: "refused" });
	refused.at("field-0").value = "\n- A1: 直した\n";
	refused.at("build").fire();
	await Promise.resolve();

	expect(refused.at("output").selected).toBe(true);
	expect(refused.at("status").textContent).toContain("クリップボード");
});

test("opening the page and pressing the button says there is no change", () => {
	const opened = runPage(page());

	opened.at("build").fire();

	expect(opened.at("output").value).toBe("");
	expect(opened.at("status").textContent).toBe("変更はありません。");
	expect(opened.at("output").copied).toEqual([]);
});

test("a page made from a CRLF intent.md still says there is no change", () => {
	// The second section of the fixture, with the line endings the file really carried. The browser hands the
	// page LF for them, and the page used to read that difference as four edited fields: it built a payload,
	// and applying it rewrote a file nobody had edited (d-verify2 C-3).
	const crlf = INTENT_FIXTURE.replace(
		"- In scope: intent.html を書く\n- Out of scope: localhost 配信は作らない",
		"- In scope: intent.html を書く\r\n- Out of scope: localhost 配信は作らない",
	);
	const opened = runPage(page(crlf));

	// The field holds LF, the body the page was generated from still holds CRLF, and that is not an edit.
	expect(opened.at("field-1").value).not.toContain("\r");
	expect(opened.data.sections[1]?.initial).toContain("\r\n");

	opened.at("build").fire();
	expect(opened.at("output").value).toBe("");
	expect(opened.at("status").textContent).toBe("変更はありません。");
	expect(opened.at("output").copied).toEqual([]);
});

test("the page is built with the counting rules and the wire form it shows", () => {
	const data = embedded(page());

	expect(data.limit).toBe(INTENT_LINE_LIMIT);
	expect(data.fenceMin).toBe(INTENT_FENCE_MIN);
	expect(data.headings).toEqual([...INTENT_SECTION_HEADINGS]);
	expect(data.changeName).toBe("add-intent-edit-html");
	// The command name and the marker's prefix are the product's, carried to `paste.js` rather than written
	// again in the file the browser runs (d-verify2 W-3).
	expect(data.command).toBe(COMMAND_SPIRITS_INTENT_APPLY);
	expect(data.shaPrefix).toBe(INTENT_APPLY_SHA_PREFIX);
});

// ---------------------------------------------------------------------------
// 5.2 when a settle may write the page
// ---------------------------------------------------------------------------

/** The three things the tracker reads of the phase, faked the way the transcript's cases fake them. */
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

/** A change on disk at `<root>/openspec/changes/<change>/`, with the intent the run just wrote. */
async function makeChange(body: string, change = "add-one"): Promise<{ root: string; changeRoot: string; intent: string }> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-html-"));
	const changeRoot = path.join(root, "openspec", "changes", change);
	const intent = path.join(changeRoot, "intent.md");
	await mkdir(changeRoot, { recursive: true });
	await writeFile(intent, body, "utf8");
	return { root, changeRoot, intent };
}

function execResult(partial: Partial<ExecResult> = {}): ExecResult {
	return { stdout: "", stderr: "", code: 0, killed: false, truncated: false, ...partial };
}

/**
 * The resolver the entry wires for production, over the fake host's `exec`.
 *
 * The HTML layer is handed a resolver and knows nothing about the CLI, so a test that wants a CLI that
 * fails queues a failing answer here rather than a hand-written stub: `pi.exec` is one queue with the
 * tracker's own fallback read.
 */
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

/**
 * A propose run wired the way the entry wires it: one tracker, fed by nothing but what this test fires,
 * and the HTML layer reading it.
 */
async function htmlHarness(options: {
cwd?: string;
	mode?: ExtensionContext["mode"];
	step?: string | undefined;
	/**
	 * Register the display layer beside the page layer, which is what feeds the tracker.
	 *
	 * The entry registers the transcript first and the page second, and the page subscribes to no
	 * observation of its own (design Decision 2), so a harness that wants a run to have touched anything
	 * has to register the layer that watches the run. Turning it off is the degraded host of the last case.
	 */
	transcript?: boolean;
	serveIntentHtml?: ServeIntentHtml;
} = {}) {
	const root = options.cwd ?? (await mkdtemp(path.join(tmpdir(), "spirits-intent-html-")));
	const pi = new FakePi();
	const phase = phaseOf(options.step ?? STEP_NAME_OPSX_PROPOSE);
	const tracker = createIntentTargetTracker({
		phase,
		parseCommandInput: (text) => {
			const space = text.indexOf(" ");
			return space < 0 ? undefined : { firstArgument: text.slice(space + 1) };
		},
		parseChangeRoot,
		exec: (command, args, execOptions) => pi.exec(command, args, execOptions),
	});
	if (options.transcript !== false) registerIntentTranscript(asExtensionApi(pi), { tracker });
	registerIntentHtml(asExtensionApi(pi), {
		tracker,
		resolveChangeRoot: resolverThrough(pi, root),
		serveIntentHtml: options.serveIntentHtml,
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

/** The `agent_before_settle` payload as pi fires it, naming how the run is ending. */
function beforeSettle(outcome: "completed" | "aborted" | "error"): unknown {
	return { type: "agent_before_settle", outcome };
}

/** A top-level `write` of one `intent.md`, which is the observation the tracker keys on. */
function writeIntent(intent: string): unknown {
	return { type: "tool_call", toolCallId: "call-1", toolName: "write", input: { path: intent } };
}

/** Run a propose that wrote `intent` and ended the way the case says, through every boundary in order. */
async function proposeRun(
	harness: Awaited<ReturnType<typeof htmlHarness>>,
	intent: string,
	options: { outcome?: "completed" | "aborted" | "error" | "none"; settled?: boolean; aborted?: boolean; input?: string } = {},
): Promise<void> {
	const { pi, ctx, phase } = harness;
	phase.start();
	await pi.fire("input", makeInputEvent(options.input ?? "/opsx-propose add-one"), ctx);
	await pi.fire("tool_call", writeIntent(intent), ctx);
	// `"none"` is the Escape stop: the run ends without ever reaching the boundary that names its outcome.
	if (options.outcome !== "none") await pi.fire("agent_before_settle", beforeSettle(options.outcome ?? "completed"), ctx);
	if (options.settled !== false) await pi.fire("agent_settled", { type: "agent_settled", aborted: options.aborted ?? false }, ctx);
}

const pageText = (changeRoot: string): string => path.join(changeRoot, INTENT_HTML_FILE_NAME);

test("a propose that ends cleanly writes the page and says so once", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent);

	const written = await Bun.file(pageText(changeRoot)).text();
	expect(written).toContain("<!doctype html>");
	// The page is the intent that was on disk at the settle, not a re-reading of it later.
	expect(embedded(written).sha256).toBe(sha256Of(INTENT_FIXTURE));
	expect(embedded(written).changeName).toBe("add-one");
	expect(harness.pi.errors).toEqual([]);
	// One notice, naming the file that was written, and the intent itself untouched.
	expect(harness.notices).toEqual([{ message: expect.stringContaining(pageText(changeRoot)), type: "info" }]);
	expect((await Bun.file(intent).text())).toBe(INTENT_FIXTURE);
});

test("the write notice includes the machine ip when serving", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const calls: string[] = [];
	const harness = await htmlHarness({
		cwd: root,
		serveIntentHtml: async (request) => {
			calls.push(`${request.mode}:${request.changeName}`);
			return ["http://192.0.2.10:4738/add-one/intent.html"];
		},
	});
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent);

	expect(calls).toEqual(["tui:add-one"]);
	expect(harness.notices).toEqual([
		{
			message: expect.stringContaining("http://192.0.2.10:4738/add-one/intent.html"),
			type: "info",
		},
	]);
	expect(harness.notices[0]?.message).toContain(pageText(changeRoot));
});

test("a propose writes a page served by the real listener and lists each URL in the notice", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const probe = createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const address = probe.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	await new Promise<void>((resolve) => probe.close(() => resolve()));
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { [ENV_INTENT_HTML_ADDRESS]: "0.0.0.0", [ENV_INTENT_HTML_PORT]: String(port) },
		listAddresses: () => ["192.0.2.10", "198.51.100.7"],
	});
	const harness = await htmlHarness({ cwd: root, serveIntentHtml: serving.ensureStarted });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	try {
		await proposeRun(harness, intent);

		const response = await fetch(`http://127.0.0.1:${port}/add-one/intent.html`);
		expect(response.status).toBe(200);
		expect(await response.text()).toContain("意図をブラウザで読めるようにする");
		expect(await Bun.file(pageText(changeRoot)).exists()).toBe(true);
		expect(harness.notices).toHaveLength(1);
		expect(harness.notices[0]?.message).toContain(pageText(changeRoot));
		expect(harness.notices[0]?.message).toContain(`http://192.0.2.10:${port}/add-one/intent.html`);
		expect(harness.notices[0]?.message).toContain(`http://198.51.100.7:${port}/add-one/intent.html`);
	} finally {
		await serving.close();
	}
});

test("a bind failure keeps the page and path notice without failing the propose", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const probe = createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const address = probe.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	await new Promise<void>((resolve) => probe.close(() => resolve()));
	const holder = createServer();
	await new Promise<void>((resolve) => holder.listen(port, "127.0.0.1", resolve));
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { [ENV_INTENT_HTML_ADDRESS]: "127.0.0.1", [ENV_INTENT_HTML_PORT]: String(port) },
		listAddresses: () => ["192.0.2.10"],
	});
	const harness = await htmlHarness({ cwd: root, serveIntentHtml: serving.ensureStarted });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	try {
		await proposeRun(harness, intent);

		expect(await Bun.file(pageText(changeRoot)).exists()).toBe(true);
		expect(harness.pi.errors).toEqual([]);
		expect(harness.notices).toHaveLength(2);
		expect(harness.notices).toContainEqual({
			message: expect.stringContaining(pageText(changeRoot)),
			type: "info",
		});
		const pageNotice = harness.notices.find(({ message }) => message.includes(pageText(changeRoot)));
		expect(pageNotice?.message).not.toContain("http://");
		expect(harness.notices).toContainEqual({
			message: INTENT_HTML_LISTEN_FAILED_NOTICE.replace("{address}", "127.0.0.1").replace("{port}", String(port)),
			type: "warning",
		});
	} finally {
		await serving.close();
		await new Promise<void>((resolve) => holder.close(() => resolve()));
	}
});

test("the write notice has no url when not serving", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root, serveIntentHtml: async () => [] });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent);

	expect(harness.notices).toEqual([{ message: expect.stringContaining(pageText(changeRoot)), type: "info" }]);
	expect(harness.notices[0]?.message).not.toContain("http://");
});

test("a settle boundary alone writes nothing: the write waits for the run to be over", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent, { settled: false });

	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(false);
	expect(harness.notices).toEqual([]);
	expect(harness.pi.errors).toEqual([]);
});

test("a run recorded as aborted or error writes nothing even when the settle says it was not aborted", async () => {
	for (const outcome of ["aborted", "error"] as const) {
		const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
		const harness = await htmlHarness({ cwd: root });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

		await proposeRun(harness, intent, { outcome });

		expect(await Bun.file(pageText(changeRoot)).exists(), outcome).toBe(false);
		expect(harness.notices, outcome).toEqual([]);
		expect(harness.pi.errors, outcome).toEqual([]);
	}
});

test("a settle that reports an abort writes nothing", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent, { outcome: "completed", aborted: true });

	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(false);
});

test("a run interrupted before its settle boundary writes nothing", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	// An Escape stop fires no settle boundary at all, so the page layer never learned the run ended cleanly.
	await proposeRun(harness, intent, { outcome: "none", aborted: true });

	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(false);
});

// R-7: the candidate comes from the tracker the display feeds, so a propose whose input named no change
// still gets its page — from what the run wrote, not from a name.
test("a propose that names no change still gets a page from what the run wrote", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	// One CLI answer only: the tracker's fallback stays unused because the run observed the file.
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	await proposeRun(harness, intent, { input: "/opsx-propose" });

	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(true);
	expect(harness.pi.execs.map((call) => call.args)).toEqual([["status", "--change", "add-one", "--json"]]);
});

test("an intent.md the CLI cannot resolve writes nothing", async () => {
	// An archived change: the run touched its intent, and the CLI answers that change as gone.
	const archived = await makeChange(INTENT_FIXTURE, path.join("archive", "2026-11-11-add-one"));
	const harness = await htmlHarness({ cwd: archived.root });
	// No answer queued is a CLI that is not installed, which is the same "no target" as a non-zero exit.

	await proposeRun(harness, archived.intent);

	expect(await Bun.file(path.join(archived.changeRoot, INTENT_HTML_FILE_NAME)).exists()).toBe(false);
	expect(harness.pi.errors).toEqual([]);
});

// R-13: the CLI can answer for a change name and still name a different directory than the one the run
// touched — a store declaration or a config pointer moved it. Neither place gets a page.
test("a change the CLI resolves somewhere else writes nothing", async () => {
	const one = await makeChange(INTENT_FIXTURE, "add-one");
	const other = await makeChange(INTENT_FIXTURE, "add-one-other");
	const harness = await htmlHarness({ cwd: one.root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot: other.changeRoot }) }));

	await proposeRun(harness, one.intent);

	expect(await Bun.file(pageText(one.changeRoot)).exists()).toBe(false);
	expect(await Bun.file(pageText(other.changeRoot)).exists()).toBe(false);
});

test("a session that is not a terminal writes nothing", async () => {
	for (const mode of ["rpc", "print", "json"] as const) {
		const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
		const harness = await htmlHarness({ cwd: root, mode });
		harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

		await proposeRun(harness, intent);

		expect(await Bun.file(pageText(changeRoot)).exists(), mode).toBe(false);
		expect(harness.notices, mode).toEqual([]);
		expect(harness.pi.errors, mode).toEqual([]);
	}
});

test("an intent.md that cannot be read and a directory that cannot be written leave nothing behind", async () => {
	// (a) The observed path is a directory wearing the file's name: the settle's own read fails.
	const unreadable = await mkdtemp(path.join(tmpdir(), "spirits-intent-html-dir-"));
	const directory = path.join(unreadable, "openspec", "changes", "add-one", "intent.md");
	await mkdir(directory, { recursive: true });
	const first = await htmlHarness({ cwd: unreadable });
	first.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot: path.dirname(directory) }) }));
	await proposeRun(first, directory);
	expect(await Bun.file(path.join(path.dirname(directory), INTENT_HTML_FILE_NAME)).exists()).toBe(false);
	expect(first.notices).toEqual([]);
	expect(first.pi.errors).toEqual([]);

	// (b) The change directory will not take the page.
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const second = await htmlHarness({ cwd: root });
	second.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	await chmod(changeRoot, 0o500);
	try {
		await proposeRun(second, intent);
	} finally {
		await chmod(changeRoot, 0o700);
	}
	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(false);
	expect(second.notices).toEqual([]);
	expect(second.pi.errors).toEqual([]);
});

test("a run that the display layer never observed gets no page", async () => {
	const { root, changeRoot } = await makeChange(INTENT_FIXTURE);
	// The display layer's subscription was refused, so the tracker was never fed and the page has no
	// candidate to write beside: the page goes with the display (design Decision 2).
	const harness = await htmlHarness({ cwd: root, transcript: false });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));

	const phase = harness.phase;
	phase.start();
	await harness.pi.fire("agent_before_settle", beforeSettle("completed"), harness.ctx);
	await harness.pi.fire("agent_settled", { type: "agent_settled", aborted: false }, harness.ctx);

	expect(await Bun.file(pageText(changeRoot)).exists()).toBe(false);
	expect(harness.notices).toEqual([]);
	expect(harness.pi.errors).toEqual([]);
});

test("the page is overwritten on the next propose, and its marker moves with the file", async () => {
	const { root, changeRoot, intent } = await makeChange(INTENT_FIXTURE);
	const harness = await htmlHarness({ cwd: root });
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	await proposeRun(harness, intent);
	const first = embedded(await Bun.file(pageText(changeRoot)).text()).sha256;

	const revised = INTENT_FIXTURE.replace("- git に置くか", "- git に置くかは決めた");
	await writeFile(intent, revised, "utf8");
	harness.pi.execAnswers.push(execResult({ stdout: JSON.stringify({ changeRoot }) }));
	await proposeRun(harness, intent);

	const second = embedded(await Bun.file(pageText(changeRoot)).text()).sha256;
	expect(first).toBe(sha256Of(INTENT_FIXTURE));
	expect(second).toBe(sha256Of(revised));
	expect(second).not.toBe(first);
});
