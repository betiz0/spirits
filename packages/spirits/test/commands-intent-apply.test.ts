/**
 * `/spirits-intent-apply`: the payload it accepts and what a write does.
 *
 * The two halves are kept apart on purpose. {@link parseIntentApplyPayload} is a pure reader of the
 * string the host hands a command handler — change name on the first line, revision marker on the
 * second, the whole intent inside one fence — and its cases never touch a filesystem.
 * {@link applyIntentRevision} is the one with side effects, so its cases run the registered command
 * against a real change directory in a temporary root and read the files back.
 *
 * Both halves are driven with text built by `paste.js` itself, cut the way the host cuts a command line
 * (`agent-session.js:1791-1795`): a hand-written payload would prove the parser agrees with itself, which
 * is worth nothing when the page and the command are the two ends of the wire.
 */

import { expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	COMMAND_SPIRITS_INTENT_APPLY,
	INTENT_APPLY_EDIT_DIRECTLY_REASON,
	INTENT_APPLY_FENCE_REASON,
	INTENT_APPLY_HTML_FAILED_NOTICE,
	INTENT_APPLY_HEADINGS_REASON,
	INTENT_APPLY_NEXT_STEP,
	INTENT_APPLY_NO_CHANGE_REASON,
	INTENT_APPLY_NOTICE,
	INTENT_APPLY_SHAPE_REASON,
	INTENT_APPLY_SHA_PREFIX,
	INTENT_APPLY_SHA_REASON,
	INTENT_FENCE_MIN,
	INTENT_EXTRA_REQUEST_LABEL,
	INTENT_HTML_FILE_NAME,
	INTENT_HTML_LISTEN_FAILED_NOTICE,
	INTENT_HTML_STALE_NOTICE,
	ENV_INTENT_HTML_ADDRESS,
	ENV_INTENT_HTML_PORT,
	INTENT_LINE_LIMIT,
	INTENT_SECTION_HEADINGS,
} from "../src/constants.ts";
import { applyIntentRevision, parseIntentApplyPayload } from "../src/commands/intent-apply.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import { renderIntentHtml } from "../src/harness/intent/html.ts";
import { createIntentHtmlServer } from "../src/harness/intent/serve.ts";
import type { ServeIntentHtml } from "../src/shared/intent-html-serving.ts";
import { parseIntentSections, sha256Of } from "../src/shared/intent-document.ts";
import { buildPasteText, fenceFor, type IntentPasteSection } from "../src/harness/intent/paste.js";
import { createRoutingPhase } from "../src/routing/phase.ts";
import { asExtensionApi, fakeCommandContext, fakeSessionManager, fakeUi } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";

/** A propose's `intent.md`, with the request inside a fence as the intent skill writes it. */
const DISK_INTENT = [
	"## Anchor",
	"",
	"- A1: 意図をブラウザで編集できるようにする",
	"",
	"## In and Out of Scope",
	"",
	"- In scope: intent.html を書く",
	"- Out of scope: localhost 配信は作らない",
	"",
	"## Completion Criteria",
	"",
	"- 生成した intent.html が開ける",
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

/**
 * The same intent with a tab, and then a CR, inside the request section.
 *
 * The terminal turns a tab into spaces and a CR into an LF on the way in (design Decision 8), so these two
 * files hold both directions of one comparison: a payload that still carries the character is the disk's own
 * request and applies, and a payload the terminal has converted is not, and is sent to the file itself. What
 * the file holds is not a reason of its own to refuse (spec 改訂の判定, d-verify3 C-1). They are separate
 * fixtures rather than one line of {@link DISK_INTENT}, because every other case here runs on a file that
 * holds neither character.
 */
const TAB_REQUEST_INTENT = DISK_INTENT.replace("依頼: 範囲の基準をレビュー前に直せるようにして", "\t依頼: 範囲の基準をレビュー前に直せるようにして");
const CR_REQUEST_INTENT = DISK_INTENT.replace(
	"依頼: 範囲の基準をレビュー前に直せるようにして\n",
	"依頼: 範囲の基準をレビュー前に直せるようにして\r\n",
);

/** Cut a paste text the way the host cuts a command line: name off the front, newlines kept. */
function asHandlerArgs(text: string): string {
	const withoutName = text.slice(1);
	const space = withoutName.indexOf(" ");
	if (withoutName.slice(0, space) !== COMMAND_SPIRITS_INTENT_APPLY) throw new Error("the paste text does not open with the command");
	return withoutName.slice(space + 1);
}

/**
 * The payload the page would build for one `intent.md`, with one field edited.
 *
 * `edit` receives the four editable sections as the page holds them and returns the same list with the
 * one field the case changed. `extra` is the extra-request field.
 */
function payload(
	content: string,
	options: { change?: string; edit?: (sections: IntentPasteSection[]) => IntentPasteSection[]; extra?: string } = {},
): string {
	const sections = parseIntentSections(content, INTENT_SECTION_HEADINGS);
	const request = sections.at(-1);
	if (request === undefined) throw new Error("the fixture has no request section");
	const editable: IntentPasteSection[] = sections.slice(0, -1).map((section) => ({ initial: section.body, value: section.body }));
	const built = buildPasteText({
		// The same wiring a generated page carries: this file builds payloads with the product's own words.
		command: COMMAND_SPIRITS_INTENT_APPLY,
		shaPrefix: INTENT_APPLY_SHA_PREFIX,
		fenceMin: INTENT_FENCE_MIN,
		extraLabel: INTENT_EXTRA_REQUEST_LABEL,
		changeName: options.change ?? "add-intent-edit-html",
		sha256: sha256Of(content),
		sections: options.edit === undefined ? editable : options.edit(editable),
		originalRequest: request.body,
		extraRequest: options.extra ?? "",
		headings: INTENT_SECTION_HEADINGS,
		limit: INTENT_LINE_LIMIT,
	});
	if (built.kind === "unchanged") throw new Error("the case built no payload");
	return asHandlerArgs(built.text);
}

/**
 * A payload carrying `content` under the disk's own revision marker.
 *
 * The page cannot build a document whose headings it did not show, so the shapes that only a hand-edit
 * produces — a renamed heading, a reordered pair — are written here rather than hacked into a page's
 * text with string surgery.
 */
function rawPayload(disk: string, content: string, change = "add-intent-edit-html"): string {
	const body = content.replace(/\n+$/u, "");
	const fence = fenceFor(body, INTENT_FENCE_MIN);
	return `${change}\n${INTENT_APPLY_SHA_PREFIX}${sha256Of(disk)}\n${fence}\n${body}\n${fence}\n`;
}

// ---------------------------------------------------------------------------
// 7.1 the payload's shape
// ---------------------------------------------------------------------------

test("a payload the page built parses into a change, a marker, and the whole intent", () => {
	const parsed = parseIntentApplyPayload(
		payload(DISK_INTENT, {
			edit: (sections) => sections.map((section, index) => (index === 2 ? { ...section, value: `${section.value}- 編集で足した条件\n` } : section)),
		}),
	);

	expect(parsed.kind).toBe("ok");
	if (parsed.kind !== "ok") return;
	expect(parsed.changeName).toBe("add-intent-edit-html");
	expect(parsed.sha256).toBe(sha256Of(DISK_INTENT));
	// The whole intent comes back, all five sections, in the file's own newline form.
	expect(parseIntentSections(parsed.content, INTENT_SECTION_HEADINGS).map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
	expect(parsed.content).toContain("- 編集で足した条件");
	expect(parsed.content.endsWith("\n")).toBe(true);
});

test("a fence of three and a fence of five both hold the same content", () => {
	for (const fenceMin of [3, 5]) {
		const sections = parseIntentSections(DISK_INTENT, INTENT_SECTION_HEADINGS).slice(0, -1).map((section) => ({ initial: section.body, value: section.body }));
		const request = parseIntentSections(DISK_INTENT, INTENT_SECTION_HEADINGS).at(-1);
		const built = buildPasteText({
			command: COMMAND_SPIRITS_INTENT_APPLY,
			shaPrefix: INTENT_APPLY_SHA_PREFIX,
			extraLabel: INTENT_EXTRA_REQUEST_LABEL,
			changeName: "add-intent-edit-html",
			sha256: sha256Of(DISK_INTENT),
			sections,
			originalRequest: request?.body ?? "",
			extraRequest: "足し文",
			headings: INTENT_SECTION_HEADINGS,
			limit: INTENT_LINE_LIMIT,
			fenceMin,
		});
		expect(built.kind, `fence ${fenceMin}`).toBe("text");
		if (built.kind !== "text") continue;
		// One longer than the block the extra request arrived in, which is the longest run inside: the outer
		// fence can never be the one a reader of the payload would close on.
		expect(asHandlerArgs(built.text).split("\n")[2]).toBe("`".repeat(fenceMin + 1));

		const parsed = parseIntentApplyPayload(asHandlerArgs(built.text));
		expect(parsed.kind, `fence ${fenceMin}`).toBe("ok");
		if (parsed.kind !== "ok") continue;
		expect(parsed.content).toContain(`${INTENT_EXTRA_REQUEST_LABEL}`);
	}
});

test("a payload whose intent carries its own fences parses whole", () => {
	const tricky = DISK_INTENT.replace("- 生成した intent.html が開ける", "- 生成した intent.html が開ける\n\n```md\n## Anchor\n\n- 引用の中の見出し\n```\n- ```code``` も");
	const parsed = parseIntentApplyPayload(payload(tricky, { extra: "引用を含む意図もそのまま戻る" }));

	expect(parsed.kind).toBe("ok");
	if (parsed.kind !== "ok") return;
	// The inner fences survived, and the outer one — longer than any run inside it — is what closed.
	expect(parsed.content).toContain("```md\n## Anchor");
	expect(parsed.content).toContain("- ```code``` も");
	const sections = parseIntentSections(parsed.content, INTENT_SECTION_HEADINGS);
	expect(sections.map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
	// The quoted `## Anchor` is content, so it did not split the section it sits in.
	expect(sections[2]?.body).toContain("引用の中の見出し");
});

test("a payload missing its change name is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });
	const args = good.slice(good.indexOf("\n") + 1);

	expect(parseIntentApplyPayload(args)).toEqual({ kind: "rejected", reason: INTENT_APPLY_NO_CHANGE_REASON });
	expect(parseIntentApplyPayload("")).toEqual({ kind: "rejected", reason: INTENT_APPLY_NO_CHANGE_REASON });
});

test("a payload with no revision marker line is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });
	const lines = good.split("\n");
	// The marker line gone entirely: the fence moved up into its place.
	expect(parseIntentApplyPayload([lines[0], ...lines.slice(2)].join("\n"))).toEqual({ kind: "rejected", reason: INTENT_APPLY_SHAPE_REASON });
});

test("a revision marker that is not 64 hex digits is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });
	const lines = good.split("\n");
	const bad = [lines[0], "sha256: zzz", ...lines.slice(2)].join("\n");

	expect(parseIntentApplyPayload(bad)).toEqual({ kind: "rejected", reason: INTENT_APPLY_SHA_REASON });

	// One digit short is the same refusal: the marker is compared byte for byte further down.
	const short = [lines[0], `sha256: ${"a".repeat(63)}`, ...lines.slice(2)].join("\n");
	expect(parseIntentApplyPayload(short)).toEqual({ kind: "rejected", reason: INTENT_APPLY_SHA_REASON });
});

test("a payload whose fence never closes is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });
	const lines = good.split("\n");
	const closing = lines.length - 2;
	expect(lines[closing]).toMatch(/^`{3,}$/u);

	// The closing line gone: what remains is a fence opened and never shut.
	expect(parseIntentApplyPayload([...lines.slice(0, closing), "## 完了条件"].join("\n"))).toEqual({
		kind: "rejected",
		reason: INTENT_APPLY_FENCE_REASON,
	});
});

// The page sizes its outer fence one longer than the longest backtick run inside the intent, so a payload
// that arrives with a shorter one is not a fence around that content: where it closes is a guess, and the
// task pins the rule as 内容より短いフェンスは不一致 (tasks 7.1, d-verify1 C-4).
test("an outer fence no longer than a run inside its own content is refused", () => {
	const body = "## Anchor\n\n- 引用は `````この前````` です\n";
	const wrapped = (fence: string): string =>
		`add-intent-edit-html\n${INTENT_APPLY_SHA_PREFIX}${sha256Of(DISK_INTENT)}\n${fence}\n${body}\n${fence}\n`;

	// Shorter than the run inside it, and the same length as that run: neither is longer.
	expect(parseIntentApplyPayload(wrapped("```"))).toEqual({ kind: "rejected", reason: INTENT_APPLY_FENCE_REASON });
	expect(parseIntentApplyPayload(wrapped("`````"))).toEqual({ kind: "rejected", reason: INTENT_APPLY_FENCE_REASON });

	// The size the page would have chosen reads the intent whole, five backticks and all.
	const sized = parseIntentApplyPayload(wrapped("``````"));
	expect(sized.kind).toBe("ok");
	if (sized.kind !== "ok") return;
	expect(sized.content).toBe(body);
});

test("a line before the revision marker is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });
	const lines = good.split("\n");

	expect(parseIntentApplyPayload([lines[0], "", ...lines.slice(1)].join("\n"))).toEqual({ kind: "rejected", reason: INTENT_APPLY_SHAPE_REASON });
	expect(parseIntentApplyPayload([lines[0], "# おまけ", ...lines.slice(1)].join("\n"))).toEqual({
		kind: "rejected",
		reason: INTENT_APPLY_SHAPE_REASON,
	});
});

test("a payload with anything after its closing fence is refused", () => {
	const good = payload(DISK_INTENT, { extra: "足し文" });

	expect(parseIntentApplyPayload(`${good}\nついでに他のファイルもお願いします`)).toEqual({ kind: "rejected", reason: INTENT_APPLY_SHAPE_REASON });
});

// ---------------------------------------------------------------------------
// 8.2 what a write does
// ---------------------------------------------------------------------------

/** A host that records a `prompt()` the way pi sends one, so a test can see a command sent nothing. */
class RecordingHost extends FakePi {
	readonly prompts: string[] = [];
	prompt = (text: string): Promise<unknown> => {
		this.prompts.push(text);
		return Promise.resolve(false);
	};
}

/** A change on disk at `<root>/openspec/changes/<change>/`, as the propose run left it. */
async function freePort(): Promise<number> {
	const probe = createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const address = probe.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	await new Promise<void>((resolve) => probe.close(() => resolve()));
	return port;
}

async function makeChange(content: string, change = "add-intent-edit-html") {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-apply-"));
	const changeRoot = path.join(root, "openspec", "changes", change);
	const intent = path.join(changeRoot, "intent.md");
	await mkdir(changeRoot, { recursive: true });
	await writeFile(intent, content, "utf8");
	return { root, changeRoot, intent };
}

/**
 * The command surface wired the way the entry wires it, on a host that records notices and prompts.
 *
 * The two readers the command cannot reach itself are the production ones — the CLI answer is the case's
 * and the page builder is the real one — so a passing case pins the round trip from the page's text to the
 * bytes on disk, not a pair of stubs agreeing. What a section of an `intent.md` is needs no wiring here:
 * the command reads the same `shared/intent-document.ts` the page cut its fields with (d-verify2 S-1).
 */
function commandHarness(
	changeRoot: string | undefined,
	options: {
		renderHtml?: (html: { changeName: string; content: string; sha256: string }) => string;
		serveIntentHtml?: ServeIntentHtml;
		mode?: "tui" | "rpc" | "print" | "json";
	} = {},
) {
	const pi = new RecordingHost();
	const notices: Array<{ message: string; type: string | undefined }> = [];
	const editor: string[] = [];
	registerManagedCommands(asExtensionApi(pi), {
		phase: createRoutingPhase(),
		resolveChangeRoot: async () =>
			changeRoot === undefined ? { kind: "error" as const, reason: "the openspec CLI answered without a changeRoot." } : { kind: "ok" as const, changeRoot },
		renderIntentHtml: options.renderHtml ?? renderIntentHtml,
		serveIntentHtml: options.serveIntentHtml,
	});
	const ctx = fakeCommandContext({
		cwd: changeRoot ?? "/work",
		mode: options.mode ?? "tui",
		ui: fakeUi({
			notify: (message: string, type?: "info" | "warning" | "error") => void notices.push({ message, type }),
			setEditorText: (text: string) => void editor.push(text),
		}),
		sessionManager: fakeSessionManager({ getBranch: () => [] }),
	});
	return { pi, ctx, notices, editor, run: (args: string) => pi.commands.get(COMMAND_SPIRITS_INTENT_APPLY)!.handler(args, ctx) };
}

test("a payload that holds writes intent.md, rebuilds the page, and offers the next step", async () => {
	const { root, changeRoot, intent } = await makeChange(DISK_INTENT);
	const harness = commandHarness(changeRoot);

	const args = payload(DISK_INTENT, {
		edit: (sections) => sections.map((section, index) => (index === 2 ? { ...section, value: "\n- 編集で足した完了条件\n" } : section)),
	});
	await harness.run(args);

	const written = await Bun.file(intent).text();
	expect(written).toContain("- 編集で足した完了条件");
	expect(written).not.toContain("- git に置くか\n\n\n");
	// The five sections survived the round trip, in the template's order.
	expect(parseIntentSections(written, INTENT_SECTION_HEADINGS).map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
	// The request is the disk's, word for word and tab for tab.
	expect(parseIntentSections(written, INTENT_SECTION_HEADINGS).at(-1)?.body).toBe(
		parseIntentSections(DISK_INTENT, INTENT_SECTION_HEADINGS).at(-1)?.body,
	);

	// The page is rebuilt, and its marker is the new file's.
	const page = await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).text();
	expect(page).toContain("<!doctype html>");
	expect(JSON.parse(/<script type="application\/json" id="intent-data">([\s\S]*?)<\/script>/u.exec(page)![1]!).sha256).toBe(sha256Of(written));

	// One notice, one line in the input field, and nothing sent.
	expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
	expect(harness.editor).toEqual([INTENT_APPLY_NEXT_STEP.replace("{change}", "add-intent-edit-html")]);
	expect(harness.editor[0]).toBe("/opsx-update add-intent-edit-html intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す");
	expect(harness.pi.prompts).toEqual([]);
	expect(harness.pi.entries).toEqual([]);
	expect(root).toBeDefined();
});

test("the success notice includes the url when serving", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const calls: string[] = [];
	const harness = commandHarness(changeRoot, {
		serveIntentHtml: async (request) => {
			calls.push(`${request.mode}:${request.changeName}`);
			return ["http://192.0.2.10:4738/add-intent-edit-html/intent.html"];
		},
	});

	await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

	expect(calls).toEqual(["tui:add-intent-edit-html"]);
	expect(harness.notices).toEqual([
		{
			message: expect.stringContaining("http://192.0.2.10:4738/add-intent-edit-html/intent.html"),
			type: "info",
		},
	]);
});

test("the first apply starts the real listener and serves the rebuilt page", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const port = await freePort();
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { [ENV_INTENT_HTML_ADDRESS]: "127.0.0.1", [ENV_INTENT_HTML_PORT]: String(port) },
		listAddresses: () => [],
	});
	const harness = commandHarness(changeRoot, { serveIntentHtml: serving.ensureStarted });

	try {
		await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

		const response = await fetch(`http://127.0.0.1:${port}/add-intent-edit-html/intent.html`);
		expect(response.status).toBe(200);
		const served = await response.text();
		const rewritten = await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).text();
		expect(served).toBe(rewritten);
		expect(harness.notices[0]?.message).toContain(`http://127.0.0.1:${port}/add-intent-edit-html/intent.html`);
	} finally {
		await serving.close();
	}
});

test("a serving listener without a URL host keeps the apply notice URL-free", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const port = await freePort();
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { [ENV_INTENT_HTML_ADDRESS]: "0.0.0.0", [ENV_INTENT_HTML_PORT]: String(port) },
		listAddresses: () => [],
	});
	const harness = commandHarness(changeRoot, { serveIntentHtml: serving.ensureStarted });

	try {
		await harness.run(payload(DISK_INTENT, { extra: "足し文" }));
		expect((await fetch(`http://127.0.0.1:${port}/add-intent-edit-html/intent.html`)).status).toBe(200);
		expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
	} finally {
		await serving.close();
	}
});

test("a port conflict keeps the applied intent and omits the url", async () => {
	const { changeRoot, intent } = await makeChange(DISK_INTENT);
	const port = await freePort();
	const holder = createServer();
	await new Promise<void>((resolve) => holder.listen(port, "127.0.0.1", resolve));
	const serving = createIntentHtmlServer({
		resolveChangeRoot: async () => ({ kind: "ok", changeRoot }),
		env: { [ENV_INTENT_HTML_ADDRESS]: "127.0.0.1", [ENV_INTENT_HTML_PORT]: String(port) },
		listAddresses: () => [],
	});
	const harness = commandHarness(changeRoot, { serveIntentHtml: serving.ensureStarted });

	try {
		await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

		const written = await Bun.file(intent).text();
		expect(written).toContain("足し文");
		expect(harness.notices.some(({ message }) => message === INTENT_APPLY_NOTICE)).toBe(true);
		expect(harness.notices.some(({ message }) => message.includes(INTENT_HTML_LISTEN_FAILED_NOTICE.replace("{address}", "127.0.0.1").replace("{port}", String(port))))).toBe(true);
		expect(harness.notices.some(({ message }) => message.includes("http://"))).toBe(false);
	} finally {
		await serving.close();
		await new Promise<void>((resolve) => holder.close(() => resolve()));
	}
});

test("the success notice has no url when not serving", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const harness = commandHarness(changeRoot, { serveIntentHtml: async () => [] });

	await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

	expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
});

test("a non-tui apply does not request a served url", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const calls: string[] = [];
	const harness = commandHarness(changeRoot, {
		mode: "rpc",
		serveIntentHtml: async (request) => {
			calls.push(request.mode);
			return [];
		},
	});

	await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

	expect(calls).toEqual([]);
	expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
});

test("an extra request alone is a change, and it lands under the request", async () => {
	const { changeRoot, intent } = await makeChange(DISK_INTENT);
	const harness = commandHarness(changeRoot);

	await harness.run(payload(DISK_INTENT, { extra: "ついでにスマートフォン幅でも読めるようにして" }));

	const written = await Bun.file(intent).text();
	const diskRequest = parseIntentSections(DISK_INTENT, INTENT_SECTION_HEADINGS).at(-1)?.body ?? "";
	const writtenRequest = parseIntentSections(written, INTENT_SECTION_HEADINGS).at(-1)?.body ?? "";
	expect(writtenRequest.startsWith(diskRequest)).toBe(true);
	expect(writtenRequest).toContain("ついでにスマートフォン幅でも読めるようにして");
	expect(writtenRequest).toContain(INTENT_EXTRA_REQUEST_LABEL);
	await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).text();
	expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
});

// The extra request arrives inside a fence, and a heading written in it must not be read as the file's
// structure — that is the same rule the page reads by (design Decision 6).
test("a ## Anchor line inside the extra request still writes", async () => {
	const { changeRoot, intent } = await makeChange(DISK_INTENT);
	const harness = commandHarness(changeRoot);

	await harness.run(payload(DISK_INTENT, { extra: "## Anchor\n\n- この見出しは追加の依頼の中身です" }));

	const written = await Bun.file(intent).text();
	expect(parseIntentSections(written, INTENT_SECTION_HEADINGS).map((section) => section.heading)).toEqual([...INTENT_SECTION_HEADINGS]);
	expect(parseIntentSections(written, INTENT_SECTION_HEADINGS).at(-1)?.body).toContain("この見出しは追加の依頼の中身です");
	expect(harness.notices).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
	await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).text();
});

/** Every way a payload can fail, with the reason the person is told and what must not have moved. */
async function rejected(options: {
	args: string;
	reason: string;
	resolvable?: boolean;
	/** The `intent.md` on disk. Defaults to {@link DISK_INTENT}. */
	disk?: string;
	/** Names the case inside a loop, so a failure says which file it was about. */
	label?: string;
}): Promise<void> {
	const disk = options.disk ?? DISK_INTENT;
	const { changeRoot, intent } = await makeChange(disk);
	const harness = commandHarness(options.resolvable === false ? undefined : changeRoot);
	await harness.run(options.args);

	expect(harness.notices, options.label).toHaveLength(1);
	expect(harness.notices[0]?.message, options.label).toContain(options.reason);
	expect(harness.editor, options.label).toEqual([]);
	expect(harness.pi.prompts, options.label).toEqual([]);
	// Neither file moved, and no page appeared beside an intent that did not change.
	expect(await Bun.file(intent).text(), options.label).toBe(disk);
	expect(await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).exists(), options.label).toBe(false);
}

test("a payload of the wrong shape writes nothing", async () => {
	// A line the person typed by hand, holding neither a marker nor a fence.
	await rejected({ args: "add-intent-edit-html\nこの前開いた intent.html から貼り直しました\n", reason: INTENT_APPLY_SHAPE_REASON });
});

test("a change the CLI cannot resolve writes nothing", async () => {
	await rejected({ args: payload(DISK_INTENT, { extra: "足し文" }), reason: "the openspec CLI answered without a changeRoot.", resolvable: false });
});

test("a page made from an older intent.md writes nothing", async () => {
	const stale = payload(DISK_INTENT, { extra: "足し文" });
	// The person edited the file directly after opening the page, so the page describes an older intent.
	const { changeRoot, intent } = await makeChange(`${DISK_INTENT}\n- 直接編集で足した行\n`);
	const harness = commandHarness(changeRoot);

	await harness.run(stale);

	expect(harness.notices).toEqual([{ message: INTENT_HTML_STALE_NOTICE, type: "warning" }]);
	expect(await Bun.file(intent).text()).toContain("- 直接編集で足した行");
	expect(await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).exists()).toBe(false);
});

test("a payload with a heading missing or out of order writes nothing", async () => {
	// A section whose heading was renamed is a section that is not there: four headings do not make an
	// `intent.md`, and writing three of them from a page that showed five would drop the fifth.
	const missing = payload(DISK_INTENT, { extra: "足し文" }).replace("## Open Questions", "## その他");
	await rejected({ args: missing, reason: INTENT_APPLY_HEADINGS_REASON });

	// A reordered pair, which the page cannot build: a hand-edited payload is the only way to arrive here,
	// and it is refused the same way.
	const sections = parseIntentSections(DISK_INTENT, INTENT_SECTION_HEADINGS);
	const swappedContent = [sections[0], sections[1], sections[3], sections[2], sections[4]]
		.map((section) => `${section?.heading}\n${section?.body ?? ""}`)
		.join("");
	expect(swappedContent).not.toBe(DISK_INTENT);
	await rejected({ args: rawPayload(DISK_INTENT, swappedContent), reason: INTENT_APPLY_HEADINGS_REASON });
});

// The request section is the scope's ground truth, so it is compared byte for byte: nothing is normalised,
// not even a space (design Decision 8, spec /spirits-intent-apply の改訂の判定).
test("a request section with one extra space writes nothing", async () => {
	const args = payload(DISK_INTENT, { extra: "足し文" }).replace(
		"依頼: 範囲の基準をレビュー前に直せるようにして",
		"依頼:  範囲の基準をレビュー前に直せるようにして",
	);

	await rejected({ args, reason: INTENT_APPLY_EDIT_DIRECTLY_REASON });
});

// What decides a write is the comparison, not the file: a tab or a CR on disk applies when the payload
// carries it back (spec 改訂の判定, design Decision 8, d-verify3 C-1).
test("a request whose tab or CR the payload carried back writes both files", async () => {
	for (const [disk, label] of [
		[TAB_REQUEST_INTENT, "tab"],
		[CR_REQUEST_INTENT, "CR"],
	] as const) {
		expect(disk).not.toBe(DISK_INTENT);
		const { changeRoot, intent } = await makeChange(disk);
		const harness = commandHarness(changeRoot);

		await harness.run(payload(disk, { extra: "足し文" }));

		// The two writes it makes: the intent, whose request is still the disk's own bytes, and the page.
		const written = await Bun.file(intent).text();
		expect(written, label).not.toBe(disk);
		const diskRequest = parseIntentSections(disk, INTENT_SECTION_HEADINGS).at(-1)?.body ?? "<no request>";
		const writtenRequest = parseIntentSections(written, INTENT_SECTION_HEADINGS).at(-1)?.body ?? "";
		expect(writtenRequest.startsWith(diskRequest), label).toBe(true);
		expect(writtenRequest, label).toContain("足し文");
		expect(await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).exists(), label).toBe(true);
		expect(harness.notices, label).toEqual([{ message: INTENT_APPLY_NOTICE, type: "info" }]);
		expect(harness.editor, label).toEqual([INTENT_APPLY_NEXT_STEP.replace("{change}", "add-intent-edit-html")]);
	}
});

// The same two files with the terminal's own conversions applied instead: the request's existing part is no
// longer the disk's, so nothing moves and the guidance is the file itself (d-verify3 C-1).
test("a tab that became spaces or a CR that became an LF writes nothing", async () => {
	await rejected({
		disk: TAB_REQUEST_INTENT,
		label: "tab → spaces",
		args: payload(TAB_REQUEST_INTENT, { extra: "足し文" }).replace("\t依頼:", "    依頼:"),
		reason: INTENT_APPLY_EDIT_DIRECTLY_REASON,
	});
	await rejected({
		disk: CR_REQUEST_INTENT,
		label: "CR → LF",
		args: payload(CR_REQUEST_INTENT, { extra: "足し文" }).replace("ようにして\r\n", "ようにして\n"),
		reason: INTENT_APPLY_EDIT_DIRECTLY_REASON,
	});
});

test("a request section with a line deleted writes nothing", async () => {
	const args = payload(DISK_INTENT, { extra: "足し文" }).replace("依頼: 範囲の基準をレビュー前に直せるようにして", "依頼: 範囲の基準を直せるようにして");

	await rejected({ args, reason: INTENT_APPLY_EDIT_DIRECTLY_REASON });
});

test("two appended fences on the request write nothing", async () => {
	const args = payload(DISK_INTENT, { extra: "足し文" });
	const closing = args.lastIndexOf("\n```");
	// A second label-and-fence block after the one the page wrote.
	const doubled = `${args.slice(0, closing)}\n\n${INTENT_EXTRA_REQUEST_LABEL}\n\`\`\`\nもう一つ\n\`\`\`${args.slice(closing)}`;

	await rejected({ args: doubled, reason: INTENT_APPLY_EDIT_DIRECTLY_REASON });
});

test("an intent.md that cannot be read writes nothing and fails nothing", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-intent-apply-empty-"));
	const changeRoot = path.join(root, "openspec", "changes", "add-intent-edit-html");
	await mkdir(changeRoot, { recursive: true });
	const harness = commandHarness(changeRoot);

	await harness.run(payload(DISK_INTENT, { extra: "足し文" }));

	expect(harness.notices).toHaveLength(1);
	expect(harness.notices[0]?.message).toContain("no intent.md");
	expect(await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).exists()).toBe(false);
});

// The intent is the正本 and the page is its copy, so a page that would not rebuild leaves the intent
// written and says so in its own words (design Decision 12).
test("the html failure notice has no url", async () => {
	const { changeRoot } = await makeChange(DISK_INTENT);
	const calls: string[] = [];
	const harness = commandHarness(changeRoot, {
		renderHtml: () => {
			throw new Error("the page would not build");
		},
		serveIntentHtml: async (request) => {
			calls.push(request.changeName);
			return ["http://192.0.2.10:4738/add-intent-edit-html/intent.html"];
		},
	});

	await harness.run(payload(DISK_INTENT, { edit: (sections) => sections.map((s, i) => (i === 0 ? { ...s, value: "\\n- A1: 直した\\n" } : s)) }));

	expect(calls).toEqual([]);
	expect(harness.notices[0]?.message).toContain(INTENT_APPLY_HTML_FAILED_NOTICE);
	expect(harness.notices[0]?.message).not.toContain("http://");
});

test("a page that would not rebuild keeps the intent and says something else", async () => {
	const { changeRoot, intent } = await makeChange(DISK_INTENT);
	const harness = commandHarness(changeRoot, {
		renderHtml: () => {
			throw new Error("the page would not build");
		},
	});

	await harness.run(payload(DISK_INTENT, { edit: (sections) => sections.map((s, i) => (i === 0 ? { ...s, value: "\n- A1: 直した\n" } : s)) }));

	const written = await Bun.file(intent).text();
	expect(written).toContain("- A1: 直した");
	expect(harness.notices).toEqual([{ message: INTENT_APPLY_HTML_FAILED_NOTICE, type: "warning" }]);
	expect(harness.notices[0]?.message).not.toBe(INTENT_APPLY_NOTICE);
	expect(harness.editor).toEqual([]);
	expect(await Bun.file(path.join(changeRoot, INTENT_HTML_FILE_NAME)).exists()).toBe(false);
});
