/**
 * The system prompt section a chunk runs on.
 *
 * The gate is one object reference and the body is read from the change's own directory, so these cases
 * build a real change directory in a temporary root and hand {@link registerApplyPrompt} a state holder it
 * can move between `running`, `waiting`, and nothing at all. The gate itself — which run gets the section
 * and which one ends the orchestration — is the orchestrator's decision and is exercised in
 * `spirits-apply-run.test.ts`; what is checked here is what the section says once it has been granted.
 */

import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BeforeAgentStartEvent } from "@earendil-works/pi-coding-agent";
import { APPLY_PROMPT_SECTION, FAIL_PATTERN_PROMPT_SECTION, FAIL_PATTERN_STEP_HEADING } from "../src/constants.ts";
import { registerApplyPrompt } from "../src/commands/apply-prompt.ts";
import type { ApplyPromptState } from "../src/commands/apply-prompt.ts";
import { registerFailurePatternPrompt } from "../src/harness/openspec/failure-patterns.ts";
import { asExtensionApi, fakeBeforeAgentStartEvent, fakeSystemPromptOptions } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** A change directory with the four documents a chunk is briefed on. */
async function makeChange(): Promise<string> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-apply-prompt-"));
	dirs.push(root);
	await writeFile(path.join(root, "intent.md"), "## Anchor\n\n- A1: 塊ごとに文脈を切る\n", "utf8");
	await writeFile(path.join(root, "proposal.md"), "## Why\n\n大きい change は一気に見えない。\n", "utf8");
	await writeFile(path.join(root, "design.md"), "## Decisions\n\n### 1. 配置\n", "utf8");
	await mkdir(path.join(root, "specs", "spirits-apply"), { recursive: true });
	await writeFile(path.join(root, "specs", "spirits-apply", "spec.md"), "## ADDED Requirements\n", "utf8");
	return root;
}

/** A state about `## 2.`, the shape the orchestrator hands the section. */
function stateFor(changeRoot: string, extra: Partial<ApplyPromptState> = {}): ApplyPromptState {
	return {
		changeName: "add-example",
		changeRoot,
		groupNumber: "2",
		groupHeading: "2. 塊の組み立て",
		taskLines: ["- [ ] 2.1 グループを読む", "- [ ] 2.2 読み直しを書く"],
		summaries: [{ groupNumber: "1", groupHeading: "1. 定数", text: "### 1. 定数\n#### Decisions\n- 定数は constants に置く" }],
		...extra,
	};
}

async function sectionWith(state: ApplyPromptState | undefined, projectRoot?: () => Promise<string | undefined>): Promise<string | undefined> {
	const pi = new FakePi();
	registerApplyPrompt(asExtensionApi(pi), { state: () => state, ...(projectRoot ? { projectRoot } : {}) });
	const event = fakeBeforeAgentStartEvent({
		prompt: "/skill:sprt-opsx-apply add-example",
		messageType: "user",
		systemPromptOptions: { sections: {} },
	});
	await pi.fire("before_agent_start", event, makeToolContext());
	return event.systemPromptOptions.sections[APPLY_PROMPT_SECTION];
}

/**
 * A project root whose `openspec/failure-patterns.md` holds three rows — two bite apply, one only propose.
 *
 * The store is the five-field form a re-verification record writes (shared/failure-patterns.ts), and nothing
 * in the chunk's brief is asked to be inside its own change directory: the project root is a separate place,
 * resolved by the OpenSpec CLI rather than walked up from `changeRoot`.
 */
async function makeProjectWithStore(): Promise<string> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-apply-prompt-store-"));
	dirs.push(root);
	await mkdir(path.join(root, "openspec"), { recursive: true });
	await writeFile(
		path.join(root, "openspec", "failure-patterns.md"),
		[
			"# 失敗の型",
			"",
			"CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html | 2026-12-17",
			"画面に出す外部由来の文字列 | apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display | 2026-12-16",
			"spec に書けない実装の意図 | propose | 実装の理由をコードのコメントに置いてから proposal に書く | add-x | 2026-12-15",
		].join("\n"),
		"utf8",
	);
	return root;
}

// spec / 失敗の型が固定分に入る — the block is project material, so it sits with the config's context, and a
// chunk that gets it here is an `opsx-apply` run: the step section stays away (supply once per entry).
test("the failure patterns of the project come after the context and before intent.md", async () => {
	const store = await makeProjectWithStore();
	const section = await sectionWith(stateFor(await makeChange(), { projectContext: "Tech stack: Bun" }), async () => store);
	expect(section).toBeDefined();
	const order = [
		"### Project context",
		"### Failure patterns",
		"Check only the patterns that apply to what this change touches.",
		"- CRLF の改行: 本文を行で扱う処理は、LF と CRLF で同じ結果にする",
		"- 画面に出す外部由来の文字列: CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す",
		"### intent.md",
		"### proposal.md",
		"## This chunk",
	];
	let last = -1;
	for (const marker of order) {
		const at = (section ?? "").indexOf(marker);
		expect(at).toBeGreaterThanOrEqual(0);
		expect(at).toBeGreaterThan(last);
		last = at;
	}
	// Only the two rows that bite apply, and none of the rest of a row.
	expect(section).not.toContain("spec に書けない実装の意図");
	expect(section).not.toContain("2026-12-17");
	expect(section).not.toContain("add-intent-edit-html");
});

// spec / 型が無ければブロックを出すない — a project without a store, and one whose rows bite no other stage
// than apply's selection of nothing, leave the brief exactly as it was.
test("a project with no store is briefed exactly as before", async () => {
	const change = await makeChange();
	const withoutProvider = await sectionWith(stateFor(change, { projectContext: "Tech stack: Bun" }));
	const empty = await mkdtemp(path.join(tmpdir(), "spirits-apply-prompt-nostore-"));
	dirs.push(empty);
	expect(await sectionWith(stateFor(change, { projectContext: "Tech stack: Bun" }), async () => empty)).toBe(withoutProvider);
	// A store that cannot be read for the location it sits at is the same answer.
	await mkdir(path.join(empty, "openspec"), { recursive: true });
	await mkdir(path.join(empty, "openspec", "failure-patterns.md"), { recursive: true });
	expect(await sectionWith(stateFor(change, { projectContext: "Tech stack: Bun" }), async () => empty)).toBe(withoutProvider);
});

// spec / 同じ run に別の独立節を入れない, seen from the briefed side: with a chunk brief and the apply step
// gate both open, only the fixed part carries the patterns.
test("a chunk with both gates open is supplied once, in its fixed part", async () => {
	const store = await makeProjectWithStore();
	const change = await makeChange();
	const root = async () => store;
	const pi = new FakePi();
	const state = stateFor(change, { projectContext: "Tech stack: Bun" });
	registerApplyPrompt(asExtensionApi(pi), { state: () => state, projectRoot: root });
	// The step section's own gate: a briefing exists, so the apply step gets nothing of its own.
	const phase = { step: () => ({ name: "opsx-apply" }) };
	registerFailurePatternPrompt(asExtensionApi(pi), { phase, projectRoot: root, apply: { briefing: () => state } });

	const event: BeforeAgentStartEvent = fakeBeforeAgentStartEvent({
		prompt: "/skill:sprt-opsx-apply add-example",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, makeToolContext());
	expect(pi.errors).toEqual([]);
	const brief = event.systemPromptOptions.sections[APPLY_PROMPT_SECTION];
	expect(brief).toContain("### Failure patterns");
	// The block is the brief's own English heading, not the step section's Japanese one.
	expect(brief).not.toContain(FAIL_PATTERN_STEP_HEADING);
	expect(brief).toContain("- CRLF の改行: ");
	expect(event.systemPromptOptions.sections[FAIL_PATTERN_PROMPT_SECTION]).toBeUndefined();
	expect(Object.keys(event.systemPromptOptions.sections)).toEqual([APPLY_PROMPT_SECTION]);
});

test("the fixed documents come before the variable part", async () => {
	const section = await sectionWith(stateFor(await makeChange(), { projectContext: "Tech stack: Bun" }));
	expect(section).toBeDefined();
	// The headings, not their names: the group's heading also sits in the section's own first sentence.
	const order = ["### Project context", "### intent.md", "### proposal.md", "### design.md", "### specs/spirits-apply/spec.md", "## This chunk", "- [ ] 2.1 グループを読む"];
	let last = -1;
	for (const marker of order) {
		const at = (section ?? "").indexOf(marker);
		expect(at).toBeGreaterThanOrEqual(0);
		expect(at).toBeGreaterThan(last);
		last = at;
	}
});

test("the variable part carries the group, the earlier summaries, and the instructions", async () => {
	const section = await sectionWith(stateFor(await makeChange(), { extraInstructions: "テストは最後にまとめて走らせる" }));
	expect(section).toContain("- [ ] 2.1 グループを読む");
	expect(section).toContain("Earlier chunk 1");
	expect(section).toContain("定数は constants に置く");
	expect(section).toContain("テストは最後にまとめて走らせる");
});

// spec /spirits-apply の入力文法 + design Decision 3: a waiting orchestration still briefs the run, which
// is what lets a conversation finish a chunk and have the next one pick the instruction up.
test("a waiting orchestration gets the same section", async () => {
	const section = await sectionWith(stateFor(await makeChange(), { extraInstructions: "#1 を先に" }));
	expect(section).toContain("### Extra instructions");
	expect(section).toContain("#1 を先に");
});

test("a project that sets no context gets no heading for one", async () => {
	expect(await sectionWith(stateFor(await makeChange()))).not.toContain("### Project context");
});

test("no state means no section, for every run that is not a chunk", async () => {
	expect(await sectionWith(undefined)).toBeUndefined();
});

test("a document that cannot be read drops out and the run is left alone", async () => {
	const root = await makeChange();
	await rm(path.join(root, "design.md"));
	const section = await sectionWith(stateFor(root));
	// The one missing file is gone; the rest of the brief is intact.
	expect(section).not.toContain("### design.md");
	expect(section).toContain("### intent.md");
	expect(section).toContain("### proposal.md");
	// A directory that is not a change at all is the same answer: a heading and nothing read.
	const empty = await mkdtemp(path.join(tmpdir(), "spirits-apply-prompt-empty-"));
	dirs.push(empty);
	expect(await sectionWith(stateFor(empty))).toBeDefined();
});

// The section is read through `shared/regular-file.ts`: a document that is a link is not part of this
// change's brief, and the rest of the brief still stands.
test("a document that is a symbolic link drops out", async () => {
	const root = await makeChange();
	await rm(path.join(root, "design.md"));
	await symlink(path.join(root, "proposal.md"), path.join(root, "design.md"));
	const section = await sectionWith(stateFor(root));
	expect(section).not.toContain("### design.md");
	expect(section).toContain("### intent.md");
});

// d-verify4 C-11: a document reached through a linked directory is outside this change even though the
// file itself is a plain one. `O_NOFOLLOW` refuses only the last element, so the route is what gets checked:
// the linked directory's documents drop out and the rest of the brief stands.
test("a document reached through a linked directory drops out", async () => {
	const base = await mkdtemp(path.join(tmpdir(), "spirits-apply-prompt-route-"));
	dirs.push(base);
	// The change and a directory beside it that nothing here chose.
	const changeRoot = path.join(base, "change");
	await mkdir(changeRoot, { recursive: true });
	await writeFile(path.join(changeRoot, "intent.md"), "## Anchor\n", "utf8");
	await writeFile(path.join(changeRoot, "proposal.md"), "## Why\n", "utf8");
	const outside = path.join(base, "elsewhere", "spirits-apply");
	await mkdir(outside, { recursive: true });
	await writeFile(path.join(outside, "spec.md"), "## 他所の要求\n", "utf8");

	// The whole specs tree reached through a link…
	await symlink(path.join(base, "elsewhere"), path.join(changeRoot, "specs"));
	let section = await sectionWith(stateFor(changeRoot));
	expect(section).toContain("### intent.md");
	expect(section).not.toContain("他所の要求");

	// …and the same with only one capability linked out while the other stays inside.
	await rm(path.join(changeRoot, "specs"));
	await mkdir(path.join(changeRoot, "specs", "kept"), { recursive: true });
	await writeFile(path.join(changeRoot, "specs", "kept", "spec.md"), "## この change の要求\n", "utf8");
	await symlink(outside, path.join(changeRoot, "specs", "linked"));
	section = await sectionWith(stateFor(changeRoot));
	expect(section).toContain("### specs/kept/spec.md");
	expect(section).not.toContain("他所の要求");
});

test("a handler that cannot read the directory still does not throw", async () => {
	// A change root that does not exist is the shape of a moved or deleted directory.
	expect(await sectionWith(stateFor(path.join(tmpdir(), "spirits-apply-prompt-absent")))).toBeDefined();
});
