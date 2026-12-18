/**
 * The shape of a review text, run through the code the page runs.
 *
 * `review/paste.js` is both the product and the subject here: the page embeds it as a source string and
 * this file imports it as a module (design Decision 5), so it must **not** also import it as text — one
 * file that does both makes `bun build` fail. The bundle's copy of the body is pinned in
 * `test/managed-pi-build-inputs.test.ts`, which imports no `paste.js` at all.
 */

import { expect, test } from "bun:test";
import { buildReviewText, reviewFenceFor } from "../src/harness/review/paste.js";
import type { ReviewTextInput } from "../src/harness/review/paste.d.ts";
import {
	REVIEW_FENCE_MIN,
	REVIEW_OWN_IDEA_LABEL,
	REVIEW_SUPPLEMENT_LABEL,
	REVIEW_GLOBAL_INSTRUCTION_LABEL,
	REVIEW_TEMPLATE_CONSTRAINTS,
	REVIEW_TEMPLATE_MECHANICAL_HEADING,
	REVIEW_UPDATE_COMMAND,
} from "../src/constants.ts";

// The words and numbers of the wire form are the product's constants, and the page is what hands them to
// this file. Every call goes through here so a test cannot quietly leave one out: `paste.js` holds no
// default of its own (d-verify2 W-3).
function build(overrides: Partial<ReviewTextInput> = {}) {
	return buildReviewText({
		changeName: "add-sample",
		command: REVIEW_UPDATE_COMMAND,
		fenceMin: REVIEW_FENCE_MIN,
		template: {
			ownIdeaLabel: REVIEW_OWN_IDEA_LABEL,
			supplementLabel: REVIEW_SUPPLEMENT_LABEL,
			globalInstructionLabel: REVIEW_GLOBAL_INSTRUCTION_LABEL,
			mechanicalHeading: REVIEW_TEMPLATE_MECHANICAL_HEADING,
			constraints: REVIEW_TEMPLATE_CONSTRAINTS,
		},
		questions: [],
		mechanicalRs: [],
		globalInstruction: "",
		...overrides,
	});
}

/** One question with two options, the shape the page hands over (the radio's value included). */
const QUESTION = {
	id: "Q-1",
	related: "R-3",
	ask: "配信をレビューでも起こすか",
	options: [
		{ name: "既存の待ち受けを共用する", description: "新しいポートを増やさない" },
		{ name: "対象外にする", description: "レビューページを作らない" },
	],
};

/** The same question with its radio standing on {@link optionIndex}, the way the page reads it. */
const answered = (optionIndex: number | string) => ({ ...QUESTION, selected: optionIndex });

test("a chosen option makes a text whose first line is the command and the change", () => {
	const result = build({ questions: [answered(0)] });

	expect(result.kind).toBe("text");
	const lines = (result as { text: string }).text.split("\n");
	expect(lines[0]).toBe(`${REVIEW_UPDATE_COMMAND} add-sample`);
	const text = (result as { text: string }).text;
	expect(text).toContain("### Q-1");
	expect(text).toContain("- 対応: R-3");
	// The option's own description travels with its name, so the update step acts without opening the
	// review again (spec 修正用の文が伝える内容).
	expect(text).toContain("- Chosen option: 既存の待ち受けを共用する — 新しいポートを増やさない");
	// Nothing that was left empty became a section of its own.
	expect(text).not.toContain(`- ${REVIEW_SUPPLEMENT_LABEL}:`);
	expect(text).not.toContain(`${REVIEW_GLOBAL_INSTRUCTION_LABEL}\n`);
});

test("a supplement rides along with the chosen option", () => {
	const text = build({ questions: [{ ...answered(1), supplement: "まず Q-2 も同じ形で" }] }) as {
		text: string;
	};

	expect(text.text).toContain(`- ${REVIEW_SUPPLEMENT_LABEL}:`);
	expect(text.text).toContain("まず Q-2 も同じ形で");
	expect(text.text).toContain("- Chosen option: 対象外にする");
});

test("the chosen \"自分の案\" is quoted, fenced longer than any backtick run it holds", () => {
	const own = "`````\nopenspec status --change x\n`````\n`code` と ```` を含む";
	expect(reviewFenceFor(own, REVIEW_FENCE_MIN)).toHaveLength(6);
	const text = build({ questions: [{ ...answered("own"), ownIdea: own }] }) as { text: string };

	expect(text.text).toContain(`- ${REVIEW_OWN_IDEA_LABEL}:`);
	// The fence that opens the quote is longer than the longest run inside it, so nothing closes early.
	expect(text.text).toContain("``````\n`````");
	// An option of its own was not chosen, so none of them is named in the text.
	for (const option of QUESTION.options) expect(text.text).not.toContain(option.name);
});

test("picking an option after typing an idea drops the typed idea from the text", () => {
	// The page keeps the field's content when the radio moves, so the rule that only one answer counts has
	// to live in this file (spec 修正用の文の形: 選び直したあとの前の案を混ぜない).
	const text = build({
		questions: [{ ...answered(1), ownIdea: "前に書いた自分の案", supplement: "補足だけ" }],
	}) as { text: string };

	expect(text.text).toContain("- Chosen option: 対象外にする");
	expect(text.text).not.toContain("前に書いた自分の案");
	expect(text.text).not.toContain(`- ${REVIEW_OWN_IDEA_LABEL}:`);
	// The supplement still belongs to the answer, and a question nobody touched stays out of it.
	expect(text.text).toContain("補足だけ");
});

test("a question with no options is answered by its free field alone", () => {
	// No radio stands behind it, so the typed idea is the answer (spec 選択肢が無い Q は自分の案だけ).
	const text = build({ questions: [{ id: "Q-3", ask: "選択肢の無い問い", options: [], ownIdea: "どちらでもない" }] }) as {
		text: string;
	};

	expect(text.text).toContain("### Q-3");
	expect(text.text).toContain(`- ${REVIEW_OWN_IDEA_LABEL}:`);
	expect(text.text).toContain("どちらでもない");
});

test("a question nobody answered is not a section", () => {
	const text = build({
		questions: [answered(0), { id: "Q-2", ask: "未回答の問い" }],
		mechanicalRs: [{ id: "R-9", target: "tasks.md", direction: "検証を追記する" }],
	}) as { text: string };

	expect(text.text).toContain("### Q-1");
	expect(text.text).not.toContain("Q-2");
});

test("a mechanical finding carries its target and its direction", () => {
	const text = build({
		mechanicalRs: [
			{ id: "R-1", severity: "Major", target: "specs/opsx-review-html/spec.md", direction: "Scenario の見出しを #### にする" },
			{ id: "R-2", severity: "Minor", target: "design.md", direction: "対価を追記する" },
		],
	}) as { text: string };

	expect(text.text).toContain(REVIEW_TEMPLATE_MECHANICAL_HEADING);
	expect(text.text).toContain("- R-1 (Major)");
	expect(text.text).toContain("  - Target: specs/opsx-review-html/spec.md");
	expect(text.text).toContain("  - Fix direction: Scenario の見出しを #### にする");
	expect(text.text).toContain("- R-2 (Minor)");
});

test("the global instruction is its own section only when it holds something", () => {
	const withInstruction = build({ globalInstruction: "Q-3 は今回の対象外とする" }) as { text: string };
	expect(withInstruction.text).toContain(`${REVIEW_GLOBAL_INSTRUCTION_LABEL}`);
	expect(withInstruction.text).toContain("Q-3 は今回の対象外とする");

	// Whitespace only is nothing: no section, and with nothing else answered there is no text at all.
	const blank = build({ globalInstruction: "  \n " });
	expect(blank.kind).toBe("nothing");
});

test("nothing answered and nothing mechanical makes no text", () => {
	const result = build();

	expect(result).toEqual({ kind: "nothing" });
	// The page shows its own words for this case (`REVIEW_TEMPLATE_NOTHING`), which is why the function
	// returns no string here.
});

test("the fixed sentences come from the caller", () => {
	for (const line of REVIEW_TEMPLATE_CONSTRAINTS) {
		expect((build({ globalInstruction: "指示" }) as { text: string }).text).toContain(line);
	}
	// A call that drops them is a wiring mistake, and it fails loudly rather than as a text with no rules
	// (d-verify2 W-3).
	expect(() =>
		buildReviewText({ changeName: "x", command: REVIEW_UPDATE_COMMAND, fenceMin: REVIEW_FENCE_MIN } as ReviewTextInput),
	).toThrow(TypeError);
});
