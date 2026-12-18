/**
 * The shape of a paste text, run through the code the page runs.
 *
 * `paste.js` is both the product and the subject here: the page embeds it as a source string and this
 * file imports it as a module (design Decision 5), so it must **not** also import it as text — one file
 * that does both makes `bun build` fail with `No matching export ... for import "buildPasteText"`. The
 * bundle's copy of the body is pinned in `test/managed-pi-build-inputs.test.ts`, which imports no
 * `paste.js` at all.
 */

import { expect, test } from "bun:test";
import {
	buildPasteText,
	fenceFor,
	intentLineCount,
	type IntentPasteInput,
	type IntentPasteSection,
} from "../src/harness/intent/paste.js";
import {
	COMMAND_SPIRITS_INTENT_APPLY,
	INTENT_APPLY_SHA_PREFIX,
	INTENT_EXTRA_REQUEST_LABEL,
	INTENT_FENCE_MIN,
	INTENT_LINE_LIMIT,
	INTENT_SECTION_HEADINGS,
} from "../src/constants.ts";

/** The four editable sections of a generated page, with the bodies the page was built from. */
const ANCHOR = "\n- A1: 意図編集 HTML を作ること\n";
const SCOPE = "\n- In scope: HTML を書く\n- Out of scope: localhost 配信は作らない\n";
const DONE = "\n- intent.html が開ける\n";
const OPEN = "\n- git に置くか未決\n";
/** The request section as it stands on disk, fence and all. */
const ORIGINAL_REQUEST = "\n```text\n依頼: 意図をブラウザで編集できるようにして\n```\n";

function editable(overrides: Record<number, string> = {}): IntentPasteSection[] {
	const bodies = [ANCHOR, SCOPE, DONE, OPEN];
	return bodies.map((body, index) => ({ initial: body, value: index in overrides ? (overrides[index] ?? "") : body }));
}

// The four words and numbers of the wire form are the product's constants, and the page is what hands them
// to this file. Every call goes through here so a test cannot quietly leave one out: `buildPasteText` holds
// no default of its own (d-verify2 W-3).
function build(overrides: Partial<IntentPasteInput> = {}) {
	const wire: Pick<IntentPasteInput, "command" | "shaPrefix" | "fenceMin" | "extraLabel"> = {
		command: COMMAND_SPIRITS_INTENT_APPLY,
		shaPrefix: INTENT_APPLY_SHA_PREFIX,
		fenceMin: INTENT_FENCE_MIN,
		extraLabel: INTENT_EXTRA_REQUEST_LABEL,
	};
	return buildPasteText({
		changeName: "add-intent-edit-html",
		sha256: "a".repeat(64),
		sections: editable(),
		originalRequest: ORIGINAL_REQUEST,
		extraRequest: "",
		headings: INTENT_SECTION_HEADINGS,
		limit: INTENT_LINE_LIMIT,
		...wire,
		...overrides,
	});
}

test("nothing edited and nothing added builds no text", () => {
	expect(build()).toEqual({ kind: "unchanged" });
	// Nothing is normalised on the way to that verdict: a field whose value grew a trailing space is a
	// different value, even though the bytes it would write are the ones already in the file.
	expect(build({ sections: editable({ 3: `${OPEN}  ` }) }).kind).toBe("text");
});

test("an extra request alone is a change, appended under the request in its own fence", () => {
	const result = build({ extraRequest: "  ついでにスマートフォン幅でも読めるように  " });
	expect(result.kind).toBe("text");
	const text = (result as { text: string }).text;

	// The request section is the disk's, unchanged, with the label and one fence after it.
	expect(text).toContain(`${INTENT_SECTION_HEADINGS[4]}\n${ORIGINAL_REQUEST}`);
	expect(text).toContain(
		`${ORIGINAL_REQUEST}\n${INTENT_EXTRA_REQUEST_LABEL}\n\`\`\`\nついでにスマートフォン幅でも読めるように\n\`\`\`\n`,
	);
	// The four editable sections came through as they were, so the write is only the addition.
	expect(text).toContain("## Anchor\n\n- A1: 意図編集 HTML を作ること\n");
});

test("editing one field carries the whole five-section intent", () => {
	const text = (build({ sections: editable({ 2: "\n- intent.html が開ける\n- 編集欄が 4 つある\n" }) }) as { text: string }).text;

	// All five headings, in the template's order, once each.
	const found = INTENT_SECTION_HEADINGS.map((heading) => text.split(`\n${heading}\n`).length - 1);
	expect(found).toEqual([1, 1, 1, 1, 1]);
	expect(text.indexOf("## Anchor")).toBeLessThan(text.indexOf("## In and Out of Scope"));
	expect(text.indexOf("## Open Questions")).toBeLessThan(text.indexOf("## Original Request"));

	// The edited body is in, and the bodies nobody touched are in beside it.
	expect(text).toContain("- 編集欄が 4 つある");
	expect(text).toContain("- A1: 意図編集 HTML を作ること");
	expect(text).toContain("- git に置くか未決");
});

test("a value with no trailing newline does not leave the next heading on its line", () => {
	const text = (build({ sections: editable({ 3: "- 決まっていることは無い" }) }) as { text: string }).text;

	// Only the newline the heading needs is supplied — no blank line the file did not have (d-verify1 C-3).
	expect(text).toContain("- 決まっていることは無い\n## Original Request");
	expect(text).not.toContain("- 決まっていることは無い## ");
	// Every heading starts a line, whatever the value before it looked like.
	for (const line of text.split("\n")) {
		if (line.includes("## ")) expect(line.startsWith("## ")).toBe(true);
	}
});

test("a fence inside a value makes the outer fence longer", () => {
	const tricky = "\n- コマンド: ```openspec status``` と\n- ```\n## Anchor\n```\n";
	const text = (build({ sections: editable({ 1: tricky }) }) as { text: string }).text;

	// The outer fence is longer than the longest run inside it, so the block cannot close early.
	const opening = text.split("\n")[2] ?? "";
	expect(opening).toMatch(/^`{4,}$/u);
	expect(opening.length).toBe(3 + 1);

	// The value's own fence survived verbatim inside it, three backticks and all.
	expect(text).toContain("```openspec status```");
	expect(text).toContain("```\n## Anchor\n```");
	// …and neither of them is the block's edge: the only lines holding the outer fence are the opening
	// one and the last, so a reader that cuts on the first fence line gets the whole intent.
	const edges = text.split("\n").filter((row) => row === opening);
	expect(edges).toHaveLength(2);
	expect(text.split("\n").at(-2)).toBe(opening);
});

test("fenceFor returns three backticks when the content holds none", () => {
	expect(fenceFor("ただの本文です", INTENT_FENCE_MIN)).toBe("```");
	// The floor holds even for an empty body: a fence has to open a block at all.
	expect(fenceFor("", INTENT_FENCE_MIN)).toBe("```");
	// A caller that names a higher floor gets it.
	expect(fenceFor("", 5)).toBe("`````");
});

/** A field body of exactly `count` written lines, with a blank line between every pair of them. */
function bodyOfLines(count: number): string {
	return Array.from({ length: count }, (_unused, index) => `- 項目 ${index + 1}`).join("\n\n");
}

test("intentLineCount counts every non-blank line of the four fields, and splits the limit at 60", () => {
	const atLimit = [bodyOfLines(60)];
	const overLimit = [bodyOfLines(61)];

	// 119 written lines at the ceiling, 60 of them counted: the blank spacing between the lines is all this
	// leaves out.
	expect(intentLineCount(atLimit, INTENT_LINE_LIMIT)).toEqual({ lines: 60, over: false });
	expect(intentLineCount(overLimit, INTENT_LINE_LIMIT)).toEqual({ lines: 61, over: true });

	// The four fields add up, and the request section is not one of them — the caller hands over four
	// because 意図の行数上限 does not count it. The `# 見出し` line counts as well: a field never holds the
	// heading its section was cut under, so there is no structure left in one to leave out.
	expect(
		intentLineCount([{ value: "\n- a\n" }, { value: "\n- b\n\n- c\n" }, "# 見出し\n", ""], INTENT_LINE_LIMIT),
	).toEqual({ lines: 4, over: false });

	// An intent that quotes a command block carries shell comments, and the fence around them brings two
	// lines of its own: all four are body. Reading a leading `#` as a heading counted 61 written lines as 59
	// and stayed quiet at the ceiling (d-verify1 C-2), and the same mistake read `#123` — an issue reference
	// somebody wrote — as structure, so a 61-line intent showed `60 / 60` on a real page (d-verify2 C-2).
	const fenced = [
		...Array.from({ length: 57 }, (_unused, index) => `- 項目 ${index + 1}`),
		"",
		"```sh",
		"# 上書きしない",
		"# 先にバックアップする",
		"```",
	].join("\n");
	expect(intentLineCount([{ value: fenced }], INTENT_LINE_LIMIT)).toEqual({ lines: 61, over: true });
	// Take the fence away and the same lines still count 59: nothing inside a field is structure, so a fence
	// changes nothing here either.
	expect(intentLineCount([fenced.replace("```sh\n", "").replace("\n```", "")], INTENT_LINE_LIMIT)).toEqual({
		lines: 59,
		over: false,
	});

	// The counterexample itself: 57 body lines, a `#123` line, and one line in each of the three other
	// fields, which is 61 and has to warn.
	const issue = [...Array.from({ length: 57 }, (_unused, index) => `- 項目 ${index + 1}`), "#123"].join("\n");
	expect(intentLineCount([{ value: issue }, { value: "- b\n" }, "- c\n", "- d\n"], INTENT_LINE_LIMIT)).toEqual({
		lines: 61,
		over: true,
	});
	// A heading-shaped line a person typed into a field is body on the same rule.
	expect(intentLineCount(["## Completion Criteria\n- 1 つ\n#123\n"], INTENT_LINE_LIMIT)).toEqual({ lines: 3, over: false });

	// The ceiling is a warning on a screen, never a brake: the same 61 lines under somebody's fingers still
	// build a payload (spec 超過でも組み立てられる).
	const overlong = editable();
	overlong[0] = { initial: "\n- A1: 短かった\n", value: issue };
	expect(build({ sections: overlong }).kind).toBe("text");
});

test("a field that only lost its CRLF to the browser is no edit, and its own bytes are what a write carries", () => {
	// A textarea does not hand back the line endings it was given: CRLF becomes LF the moment the value is
	// set. A page made from a CRLF intent therefore had every field disagreeing with the body it was built
	// from, and offered a write-back of a file nobody had touched (d-verify2 C-3).
	const crlf = "\r\n- CRLF で書かれた本文\r\n";
	const held = (): IntentPasteSection[] => [crlf, SCOPE, DONE, OPEN].map((body) => ({ initial: body, value: body.replace(/\r\n?/gu, "\n") }));

	expect(build({ sections: held() })).toEqual({ kind: "unchanged" });

	// With one field genuinely edited, the fields nobody touched still contribute the file's own bytes, not
	// the browser's rendering of them.
	const moved = held();
	moved[2] = { initial: DONE, value: `${DONE}- 編集で足した\n` };
	const text = (build({ sections: moved }) as { text: string }).text;
	expect(text).toContain(`## Anchor\n${crlf}`);
	expect(text).toContain("- 編集で足した");
});

test("an extra request alone keeps the title and every body nobody edited byte for byte", () => {
	// A real intent's shape: a title above the sections, an indented command line with the spaces the
	// person left on it, and the request inside its own fence.
	const title = "# Intent\n\nこの change の意図です。\n\n";
	const bodies = [
		"\n- A1: 意図をブラウザで編集できるようにする\n\n    command --flag  \n",
		"\n- In scope: 行数をフェンスの中で数える\n",
		"\n- 61 行で警告が出る\n",
		"\n  インデントで空いた見出しの無い行も本文\n",
	];
	const disk = `${title}${bodies.map((body, index) => `${INTENT_SECTION_HEADINGS[index] ?? ""}\n${body}`).join("")}${INTENT_SECTION_HEADINGS[4]}\n${ORIGINAL_REQUEST}`;
	const built = build({
		sections: bodies.map((body) => ({ initial: body, value: body })),
		extraRequest: "フェンスの中のコメントも行数に数えて",
		preamble: title,
	});

	expect(built.kind).toBe("text");
	const text = (built as { text: string }).text;
	// The whole file as the page read it is inside the payload unchanged, and the addition is all that
	// follows it: the title is not dropped, and an indent or a trailing space is not trimmed off a section
	// nobody touched (d-verify1 C-3).
	expect(text).toContain(disk);
	// The title is the first line of the intent, where the file had it.
	expect(text.split("\n")[3]).toBe("# Intent");
});

test("the command name and the marker prefix are the caller's, never a copy of this file's own", () => {
	// `constants.ts` owns these words and the generated page hands them over, so a rename there cannot leave
	// a page calling a command nobody registers or stamping a marker its command would not read (d-verify2
	// W-3). The page's half of that wiring is pinned in `test/harness-intent-html.test.ts`.
	const text = (build({ extraRequest: "足し文", command: "other-command", shaPrefix: "digest: " }) as { text: string }).text;
	expect(text.split("\n")[0]).toBe("/other-command add-intent-edit-html");
	expect(text.split("\n")[1]).toBe(`digest: ${"a".repeat(64)}`);

	// Nothing is defaulted in its place: a page built without the wiring fails where the wiring is missing,
	// rather than as a payload no command can read.
	expect(() =>
		buildPasteText({
			changeName: "add-intent-edit-html",
			sha256: "a".repeat(64),
			sections: editable(),
			originalRequest: ORIGINAL_REQUEST,
			extraRequest: "足し文",
			headings: INTENT_SECTION_HEADINGS,
			limit: INTENT_LINE_LIMIT,
			// The four wire fields are exactly what the page forgot to hand over, so the call is a wiring
			// mistake on purpose and read as one.
		} as unknown as IntentPasteInput),
	).toThrow(TypeError);
});

test("the text cut the way the host cuts a command line is the payload the command parses", () => {
	const text = (build({ extraRequest: "足し文" }) as { text: string }).text;

	// The host splits on the first space only (`agent-session.js:1791-1795`): the command name goes, the
	// rest arrives with its newlines, which is the only reason this command exists at all.
	const line = text.slice(1);
	const space = line.indexOf(" ");
	const commandName = line.slice(0, space);
	const args = line.slice(space + 1);
	expect(commandName).toBe(COMMAND_SPIRITS_INTENT_APPLY);

	const lines = args.split("\n");
	expect(lines[0]).toBe("add-intent-edit-html");
	expect(lines[1]).toBe(`${INTENT_APPLY_SHA_PREFIX}${"a".repeat(64)}`);
	expect(lines[2]).toMatch(/^`{3,}$/u);
	expect(lines.at(-2)).toBe(lines[2]);
	// Every newline of the intent is still there, which a prompt template cannot carry.
	expect(args).toContain("\n## Completion Criteria\n");
	expect(args.split("\n").length).toBeGreaterThan(10);
});
