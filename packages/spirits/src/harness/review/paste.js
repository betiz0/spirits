/**
 * The browser side of a review page: the pure function that turns what the person answered into the text
 * `/skill:openspec-update-change` reads back.
 *
 * This file is the product, not a copy of it. The page embeds it as a source string (Bun's text loader,
 * `html.ts`) and `bun test` imports it as a module, so the shape of a review text has exactly one
 * implementation and the case that pins it runs the code the browser runs (design Decision 5). That is
 * why it is plain JavaScript: it has to survive being pasted into a module script element with no build
 * step, and it has to stay importable where `node:` specifiers do not exist. Nothing in it may spell an
 * HTML script tag either, opening or closing: this file's own text is what goes inside one.
 *
 * Nothing here touches the DOM or a browser API. The page hands over the parsed questions, the mechanical
 * findings, and the global instruction, and gets a string back.
 *
 * The words of the wire form — the command the text opens with, the labels of its parts, the shortest
 * fence, and the sentences that close it — belong to `src/constants.ts`. This file holds none of them: the
 * page carries them in its embedded data and hands them in, so a rename on the product side cannot leave a
 * page building a text for a command nobody registers (d-verify2 W-3). A call that names none of them is a
 * wiring mistake, and it fails here rather than as a text nobody can act on.
 *
 * The whole point of the shape is that the update step reads this text and acts without opening the review
 * again: every choice therefore carries its option's own description, and every mechanical finding its
 * target and its direction (spec `opsx-review-html` / 修正用の文が伝える内容).
 */

/** The caller's wiring, read once: the words and numbers the text is made of. */
function reviewForm(input) {
	const command = input.command;
	const fenceMin = input.fenceMin;
	const template = input.template;
	const missing =
		typeof command !== "string" ||
		command === "" ||
		!Number.isFinite(fenceMin) ||
		template === null ||
		template === undefined ||
		typeof template.ownIdeaLabel !== "string" ||
		typeof template.supplementLabel !== "string" ||
		typeof template.globalInstructionLabel !== "string" ||
		typeof template.mechanicalHeading !== "string" ||
		!Array.isArray(template.constraints);
	if (missing) {
		// A page built without them would write `/undefined …` into the terminal and a text with no rules at
		// its end, so say which wiring is missing rather than hand out a text no update step can read.
		throw new TypeError(
			"buildReviewText needs the command name, the fence floor, and the template (labels and constraints) from the caller",
		);
	}
	return { command, fenceMin, template };
}

/**
 * The value the page's "自分の案" radio carries: the answer that is not an option's position.
 *
 * `html.ts` writes it into the same attribute as an option's position, and the fork between an option and
 * the free input is decided here rather than there. One rule for "which of the two did this question get
 * answered with", in the one file both readers exercise: a page that decided it itself would put the rule on
 * the side no test reaches.
 */
const OWN_IDEA = "own";

/** The text of a field, with the whitespace around it cut off. */
function trimmed(value) {
	return String(value === null || value === undefined ? "" : value).replace(/^\s+/u, "").replace(/\s+$/u, "");
}

/**
 * A fence longer than any backtick run in `content`, and at least `min` backticks.
 *
 * A quote that is not longer than the content's own run would end early and let the rest of the input be
 * read as structure — which is how a pasted answer could open a heading of its own.
 */
export function reviewFenceFor(content, min) {
	let longest = 0;
	for (const run of String(content).match(/`+/gu) ?? []) longest = run.length > longest ? run.length : longest;
	return "`".repeat(longest + 1 > min ? longest + 1 : min);
}

/** One quoted free-input answer: the label, then the content inside a fence that cannot be closed early. */
function quote(label, content, min) {
	const body = trimmed(content);
	if (body === "") return "";
	const fence = reviewFenceFor(body, min);
	return `- ${label}:\n${fence}\n${body}\n${fence}`;
}

/**
 * The option a question was answered with, or undefined when its radio carries something else.
 *
 * A page hands over the radio's own value: an option's position, {@link OWN_IDEA}, or nothing at all. A
 * question whose list never parsed has no radios and no position to carry, so its free field stands on its
 * own and is answered by what it holds.
 */
function pickedOption(question) {
	const options = question.options ?? [];
	const value = question.selected;
	if (options.length === 0 || value === undefined || value === null) return undefined;
	if (String(value) === OWN_IDEA) return undefined;
	const position = Number(value);
	if (!Number.isInteger(position) || position < 0 || position >= options.length) return undefined;
	return options[position];
}

/** Whether the free field under "自分の案" belongs to this answer, which is a choice of the page's radio. */
function ownChosen(question) {
	const options = question.options ?? [];
	if (options.length === 0) return true;
	return question.selected !== undefined && question.selected !== null && String(question.selected) === OWN_IDEA;
}

/** The section of one answered question: what was asked, what was picked, and what was added. */
function questionSection(question, form) {
	const lines = [`### ${question.id}`];
	if (trimmed(question.related) !== "") lines.push(`- 対応: ${trimmed(question.related)}`);
	if (trimmed(question.ask) !== "") lines.push(`- Question: ${trimmed(question.ask)}`);
	const option = pickedOption(question);
	if (option !== undefined) {
		const description = trimmed(option.description);
		lines.push(description === "" ? `- Chosen option: ${trimmed(option.name)}` : `- Chosen option: ${trimmed(option.name)} — ${description}`);
	}
	// Re-picking an option drops the idea typed beside it earlier: two answers to one question would leave
	// the update step choosing between them (spec 修正用の文の形).
	const own = ownChosen(question) ? quote(form.template.ownIdeaLabel, question.ownIdea, form.fenceMin) : "";
	if (own !== "") lines.push(own);
	const supplement = quote(form.template.supplementLabel, question.supplement, form.fenceMin);
	if (supplement !== "") lines.push(supplement);
	return lines.join("\n");
}

/** The mechanical findings, as one list: each item names the file or heading it touches and the fix. */
function mechanicalSection(findings) {
	const lines = [];
	for (const finding of findings) {
		const head = trimmed(finding.severity) === "" ? `- ${finding.id}` : `- ${finding.id} (${trimmed(finding.severity)})`;
		const parts = [head];
		if (trimmed(finding.target) !== "") parts.push(`  - Target: ${trimmed(finding.target)}`);
		if (trimmed(finding.direction) !== "") parts.push(`  - Fix direction: ${trimmed(finding.direction)}`);
		lines.push(parts.join("\n"));
	}
	return lines.join("\n");
}

/**
 * Build the text `/skill:openspec-update-change` reads, or report that there is nothing to send.
 *
 * The first line is the command word and the change name and nothing else: the text goes into the same
 * input field a command is typed into, and that step reads the rest of the lines as its argument. An answer
 * arrives as `{ kind: "nothing" }` when no question was answered, no mechanical finding is on the page, and
 * the global instruction is empty — there is then no decision for the update to carry, and a text saying so
 * would be an instruction to change something (spec 修正用の文を作る).
 */
export function buildReviewText(input) {
	if (input === null || input === undefined) {
		throw new TypeError("buildReviewText needs an input");
	}
	const form = reviewForm(input);
	// A question is answered when its radio stands on something: an option, or the free input that stands
	// beside them. A question nobody touched is no section at all (spec 修正用の文の形).
	const answers = (input.questions ?? []).filter(
		(question) => pickedOption(question) !== undefined || (ownChosen(question) && trimmed(question.ownIdea) !== ""),
	);
	const findings = input.mechanicalRs ?? [];
	const globalInstruction = trimmed(input.globalInstruction);
	if (answers.length === 0 && findings.length === 0 && globalInstruction === "") return { kind: "nothing" };

	const blocks = [`${form.command} ${input.changeName}`];
	for (const answer of answers) blocks.push(questionSection(answer, form));
	if (findings.length > 0) blocks.push(`${form.template.mechanicalHeading}\n${mechanicalSection(findings)}`);
	if (globalInstruction !== "") {
		const fence = reviewFenceFor(globalInstruction, form.fenceMin);
		blocks.push(`${form.template.globalInstructionLabel}\n${fence}\n${globalInstruction}\n${fence}`);
	}

	// The rules close the text rather than open it: the first thing the update step reads is its own
	// argument, and the last thing is what it must not do on the way.
	blocks.push(`---\n${form.template.constraints.map((line) => `- ${line}`).join("\n")}`);
	return { kind: "text", text: blocks.join("\n\n") };
}
