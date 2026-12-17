/**
 * The failure-pattern sections a workflow step runs with.
 *
 * Two shapes and one gate: the propose, review, and apply steps take the selected patterns — name, one
 * sentence of avoidance, the three cautions — while the deep verification takes nothing but the names of
 * every readable row, because its report has to reuse an existing pattern name (spec `failure-patterns` /
 * 深い検証のステップには名前の一覧だけ). The store behind them is read per run through the project root the
 * OpenSpec CLI named, so a project without one keeps the prompt it had.
 *
 * The third gate belongs to `/spirits-apply`: a chunk is an `opsx-apply` run that carries a briefing, and its
 * patterns already stand inside that fixed part (`commands/apply-prompt.ts`, tested there). This handler must
 * stay silent for it — the same run never holds two copies of one store (spec 同じ run に別の独立節を入れない).
 */

import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BeforeAgentStartEvent } from "@earendil-works/pi-coding-agent";
import { FAIL_PATTERN_PROMPT_SECTION, FAIL_PATTERN_STEP_HEADING } from "../src/constants.ts";
import { registerFailurePatternPrompt } from "../src/harness/openspec/failure-patterns.ts";
import { asExtensionApi, fakeBeforeAgentStartEvent, fakeSystemPromptOptions } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/**
 * A project root holding `openspec/failure-patterns.md`, written with CRLF like a store somebody edited on
 * Windows. Two rows are readable for more than one stage and one only for review; a heading, a note, and a
 * row with too few fields are dropped without stopping their neighbours (spec 壊れた行は他の行を止めない).
 */
async function makeProject(): Promise<string> {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-failure-patterns-prompt-"));
	dirs.push(root);
	await mkdir(path.join(root, "openspec"), { recursive: true });
	await writeFile(
		path.join(root, "openspec", "failure-patterns.md"),
		[
			"# 失敗の型",
			"",
			"人間が置いたメモ",
			"壊れた行 | propose | 項目が少ない",
			"CRLF の改行 | propose, review, apply | 本文を行で扱う処理は LF と CRLF で同じ結果にする | change-a, change-b, change-c | 2026-12-10",
			"画面に出す外部由来の文字列 | propose, apply | CLI の出力・パス・名前は画面に出すすべての経路で escapeTerminalControlChars を通す | change-a | 2026-12-17",
			"ファイルの実体の確認 | review | 利用者のファイルを読み書きする処理はリンクと通常ファイルを区別する | change-a, change-b | 2026-12-15",
			"",
		].join("\r\n"),
		"utf8",
	);
	return root;
}

function phaseWithStep(name: string | undefined): { step: () => { name: string } | undefined } {
	return { step: () => (name === undefined ? undefined : { name }) };
}

/** The orchestrator stand-in of {@link registerFailurePatternPrompt}: a briefing present, or none. */
function holder(briefed: boolean): { briefing(): unknown } {
	return { briefing: () => (briefed ? { changeName: "change-a" } : undefined) };
}

async function fire(
	stepName: string | undefined,
	options: { projectRoot?: () => Promise<string | undefined>; apply?: { briefing(): unknown } } = {},
	sections: Record<string, string> = {},
): Promise<BeforeAgentStartEvent> {
	const pi = new FakePi();
	registerFailurePatternPrompt(asExtensionApi(pi), { phase: phaseWithStep(stepName), ...options });
	const event = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, makeToolContext());
	expect(pi.errors).toEqual([]);
	return event;
}

const sectionOf = (event: BeforeAgentStartEvent): string | undefined => event.systemPromptOptions.sections[FAIL_PATTERN_PROMPT_SECTION];

// spec / ワークフローのステップへの供給: name + avoidance, the three cautions, and nothing else of the row.
test("the propose step is supplied the patterns that bite proposing", async () => {
	const project = await makeProject();
	const section = sectionOf(await fire("opsx-propose", { projectRoot: async () => project }));
	expect(section).toBeDefined();
	expect(section).toContain(FAIL_PATTERN_STEP_HEADING);
	expect(section).toContain("この change が触る処理に当てはまる型だけを確かめる");
	expect(section).toContain("当てはまらない型のために、要件・タスク・テスト・指摘を足さない");
	expect(section).toContain("依頼の範囲とスキルの規則を優先する");
	// The two propose rows, in the selection's order (most cited first), each name plus its one sentence.
	const crlf = section?.indexOf("- CRLF の改行: ") ?? -1;
	const escape = section?.indexOf("- 画面に出す外部由来の文字列: ") ?? -1;
	expect(crlf).toBeGreaterThanOrEqual(0);
	expect(escape).toBeGreaterThan(crlf);
	// Not the rest of a row, and not the review-only row at all.
	expect(section).not.toContain("2026-12-10");
	expect(section).not.toContain("change-a");
	expect(section).not.toContain("propose");
	expect(section).not.toContain("ファイルの実体の確認");
});

test("the review step is supplied the patterns that bite a pre-implementation review", async () => {
	const project = await makeProject();
	const section = sectionOf(await fire("sprt-opsx-review-change", { projectRoot: async () => project }));
	expect(section).toContain("- CRLF の改行: ");
	expect(section).toContain("- ファイルの実体の確認: ");
	expect(section).not.toContain("画面に出す外部由来の文字列");
});

// The apply step's own supply: a plain `/opsx-apply` run holds no brief, so the section goes to it.
test("a plain /opsx-apply run with no briefing is supplied the apply patterns", async () => {
	const project = await makeProject();
	const section = sectionOf(await fire("opsx-apply", { projectRoot: async () => project, apply: holder(false) }));
	expect(section).toContain("- CRLF の改行: ");
	expect(section).toContain("- 画面に出す外部由来の文字列: ");
	expect(section).not.toContain("ファイルの実体の確認");
});

// spec / 同じ run に別の独立節を入れない — the chunk is supplied inside its brief instead, which is the case
// `test/spirits-apply-prompt.test.ts` checks from the other side.
test("a chunk that carries a briefing gets no second pattern section", async () => {
	const project = await makeProject();
	expect(sectionOf(await fire("opsx-apply", { projectRoot: async () => project, apply: holder(true) }))).toBeUndefined();
});

// spec / 有効な行をすべて載せる — no stage filter, no cap, and no avoidance sentence.
test("the deep verification gets every readable name and nothing beside it", async () => {
	const project = await makeProject();
	const section = sectionOf(await fire("sprt-opsx-verify-deep", { projectRoot: async () => project }));
	expect(section).toBeDefined();
	expect(section).toContain("- CRLF の改行");
	expect(section).toContain("- 画面に出す外部由来の文字列");
	expect(section).toContain("- ファイルの実体の確認");
	// The list says what it is for, and the supply's cautions do not ride along.
	expect(section).toContain("型の名前を選ぶときにだけ使い");
	expect(section).not.toContain("escapeTerminalControlChars を通す");
	expect(section).not.toContain(FAIL_PATTERN_STEP_HEADING);
	expect(section).not.toContain("壊れた行");
});

test("no other step and no step at all hear anything", async () => {
	const project = await makeProject();
	for (const name of ["opsx-verify", "opsx-archive", "opsx-new", "sprt-architecture-guards", undefined]) {
		expect(sectionOf(await fire(name, { projectRoot: async () => project }))).toBeUndefined();
	}
});

test("a project without a store keeps the prompt it had", async () => {
	const empty = await mkdtemp(path.join(tmpdir(), "spirits-failure-patterns-prompt-empty-"));
	dirs.push(empty);
	for (const name of ["opsx-propose", "sprt-opsx-review-change", "opsx-apply", "sprt-opsx-verify-deep"]) {
		expect(sectionOf(await fire(name, { projectRoot: async () => empty }))).toBeUndefined();
	}
});

// No resolved root at all, and a store that is a directory instead of a file, are the same answer as an empty
// one: the supply never creates the store and never fails a run over it (spec ファイルが無ければ空).
test("no resolved project root and an unreadable store both mean no section", async () => {
	expect(sectionOf(await fire("opsx-propose"))).toBeUndefined();
	const base = await mkdtemp(path.join(tmpdir(), "spirits-failure-patterns-prompt-broken-"));
	dirs.push(base);
	await mkdir(path.join(base, "openspec", "failure-patterns.md"), { recursive: true });
	expect(sectionOf(await fire("opsx-propose", { projectRoot: async () => base }))).toBeUndefined();
});

test("a step section leaves the other sections of the prompt alone", async () => {
	const project = await makeProject();
	const event = await fire("opsx-propose", { projectRoot: async () => project }, { spirits_intent: "意図" });
	expect(event.systemPromptOptions.sections["spirits_intent"]).toBe("意図");
	expect(Object.keys(event.systemPromptOptions.sections)).toEqual(["spirits_intent", FAIL_PATTERN_PROMPT_SECTION]);
});
