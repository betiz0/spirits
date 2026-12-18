/**
 * The review run's digest block (spec `opsx-review-digest`).
 *
 * Two subjects share this file. The builder cases measure the composition against a fixture of record —
 * {@link REVIEW_REPORT_SAMPLE}, the real add-openspec-bootstrap review report as its page carries it,
 * eighteen findings and one question — and against synthetic reports that vary exactly one thing, so the
 * three budget stages differ in one number. The renderer cases need no run at all, only the component the
 * host would draw; the settle wiring that decides which run gets a block is
 * `test/harness-review-html.test.ts`.
 */

import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { initTheme } from "@earendil-works/pi-coding-agent";
import type { EntryRenderOptions, ExtensionContext, SessionEntry, Theme } from "@earendil-works/pi-coding-agent";
import {
	DIGEST_CHAR_BUDGET,
	REVIEW_DIGEST_HEADING,
	REVIEW_DIGEST_MERGED_GROUP,
	REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
	REVIEW_STEP_NAME,
	digestMergedLine,
} from "../src/constants.ts";
import { registerReviewHtml } from "../src/harness/review/html.ts";
import { buildReviewDigest } from "../src/harness/review/digest.ts";
import { sessionEntryToContextMessages, SessionManager } from "./pi-runtime/session-manager.ts";
import { asExtensionApi, assistantMessage, customEntry, fakeContext, fakeSessionManager, fakeUi, nextEntryId } from "./host/fake-pi.ts";
import { FakePi, makeInputEvent } from "./routing/fake-pi.ts";
import { LEGACY_JAPANESE_FIXTURE, NESTED_FENCE_FIXTURE, REVIEW_REPORT_IDS, REVIEW_REPORT_SAMPLE } from "./review-fixtures.ts";

// ---------------------------------------------------------------------------
// 3.1 the composition
// ---------------------------------------------------------------------------

/** The digest of the fixture of record, asserted to exist once at the top. */
const sampleDigest = buildReviewDigest(REVIEW_REPORT_SAMPLE);

// 完了条件: the summary that replaces this report's on-screen wall of text fits the budget whole and
// names every finding — no group merged away, none dropped.
test("the add-openspec-bootstrap review digest lists all eighteen findings, its question and its overview under the budget", () => {
	expect(sampleDigest).toBeString();
	const digest = sampleDigest ?? "";
	// The budget is measured on the composed summary alone: no heading text of the block is inside it.
	expect(digest.length).toBeLessThanOrEqual(DIGEST_CHAR_BUDGET);
	for (const id of REVIEW_REPORT_IDS) {
		expect(digest, `missing ${id}`).toMatch(new RegExp(`^- ${id} \\(`, "mu"));
	}
	// The question is quoted with its ask and its full option list (spec 省略しない), and a merged line has
	// no business in a budget-fit digest at all.
	expect(digest).toContain("- Question:");
	expect(digest).toContain("1. 予約を受け入れる:");
	expect(digest).toContain("2. 対象外にする:");
	expect(digest).not.toContain(`- ${REVIEW_DIGEST_MERGED_GROUP}:`);
});

// The overview goes in whole, and what the digest never quotes stays out: the question's rationale and
// recommendation are fields of the page, not lines of the summary.
test("the overview is quoted and the unquoted fields stay out", () => {
	const digest = sampleDigest ?? "";
	for (const line of REVIEW_REPORT_SAMPLE.split("\n").slice(2, 6)) {
		expect(digest, `missing overview line: ${line}`).toContain(line);
	}
	expect(digest).not.toContain("現行ランチャーは");
	expect(digest).not.toContain("- 推奨: **予約を受け入れる**");
});

// spec シナリオ「総評と Q と 1 行の指摘が順番に出る」.
test("the parts come in the fixed order: overview, question, then the one-line findings", () => {
	const digest = sampleDigest ?? "";
	const at = (needle: string): number => digest.indexOf(needle);
	expect(at("## Summary")).toBeGreaterThanOrEqual(0);
	expect(at("### [Q-1] R-2")).toBeGreaterThan(at("## Summary"));
	expect(at("- Question:")).toBeGreaterThan(at("### [Q-1] R-2"));
	expect(at("- R-1 (Blocker)")).toBeGreaterThan(at("- Options:"));
	// The findings keep the report's own order, severities mixed as written.
	expect(at("- R-15 (Major)")).toBeGreaterThan(at("- R-14 (Blocker)"));
	expect(at("- R-18 (Minor)")).toBeGreaterThan(at("- R-17 (Major)"));
});

// The heading-inside-a-fence rule reaches the digest through the shared reading: a `## Summary` and findings
// quoted in a fence are content, not sections.
test("a quote holding headings gives no overview, and a report without one has no digest", () => {
	// NESTED_FENCE_FIXTURE has a `## Findings` whose only real finding is R-1 — but no overview section at all.
	expect(buildReviewDigest(NESTED_FENCE_FIXTURE)).toBeUndefined();
	const fenced = `## Summary\n\n- 実装開始: NO。\n\n~~~md\n## Summary\n\n### [R-8] Minor | B6\n- Problem: 引用の中なので指摘ではない。\n~~~\n\n## Findings\n\n### [R-1] Major | B6\n- Problem: 本物の指摘。\n`;
	const digest = buildReviewDigest(fenced) ?? "";
	expect(digest).toContain("- R-1 (Major) 本物の指摘。");
	// The quoted finding never becomes an item of its own; the fence itself survives inside the quoted
	// overview, exactly as the `~~~text` of the deep digest does.
	expect(digest).not.toContain("- R-8");
	expect(digest).toContain("~~~md");
});

// spec シナリオ「節が見つからなければブロックを出さない」: no overview or no findings, no summary.
test("a report without the overview or the findings section gets no digest", () => {
	// Findings with real blocks, but no Summary at all — that is NESTED_FENCE_FIXTURE above; this is its mirror.
	expect(buildReviewDigest("## Summary\n\n- 実装開始: YES。\n")).toBeUndefined();
	// The shape of a run whose answer was prose: neither anchor exists.
	expect(buildReviewDigest("レビューしました。問題はありません。")).toBeUndefined();
	expect(buildReviewDigest("")).toBeUndefined();
});

// spec `output-language` / 旧い日本語の見出しは読まない: the report the untranslated skill wrote holds the
// same content under headings no reader names any more, so it is prose and gets no digest at all.
test("a report under the old Japanese headings gets no digest", () => {
	expect(buildReviewDigest(LEGACY_JAPANESE_FIXTURE)).toBeUndefined();
});

// spec シナリオ「問題の文が取れない指摘は ID だけ」: no severity either on such a line, and the neighbour
// whose title carries none keeps `ID 問題` without parentheses.
test("a finding without a problem line is the ID alone, and one without a severity has no parentheses", () => {
	const report = [
		"## Summary",
		"",
		"- 実装開始: NO。",
		"",
		"## Findings",
		"",
		"### [R-1] Major | B6",
		"- Target: design.md Decision 2",
		"- Ruling: needs decision",
		"",
		"### [R-2] Minor | C1",
		"- Problem: 文のある指摘。",
		"",
	].join("\n");
	const digest = buildReviewDigest(report) ?? "";
	expect(digest).toContain("- R-1");
	// Not even the severity rides on a line without a problem.
	expect(digest).not.toContain("R-1 (Major)");
	expect(digest).toContain("- R-2 (Minor) 文のある指摘。");

	const noSeverity = "## Summary\n\n- ok。\n\n## Findings\n\n### [R-3]\n- Problem: 重大度を書かない報告。\n";
	expect(buildReviewDigest(noSeverity) ?? "").toContain("- R-3 重大度を書かない報告。");
});

/**
 * A synthetic report of `blockers`, `majors` and `minors` items padded to `pad` characters.
 *
 * The three budget cases vary only these numbers, so the merge stages differ in one thing each (spec
 * Major と Minor が統合される / 統合しても超える場合は切らない / 予算内の要点はそのまま).
 */
function reviewReport(blockers: number, majors: number, minors: number, pad: number): string {
	const filler = "x".repeat(pad);
	const items = (prefix: string, severity: string, count: number, first: number): string[] => {
		const out: string[] = [];
		for (let index = 0; index < count; index += 1) out.push(`### [R-${first + index}] ${severity} | B6`, `- Problem: ${filler}。`, "");
		return out;
	};
	return [
		"## Summary",
		"",
		"- **実装開始: NO。** synthetic.",
		"",
		"## User Decisions",
		"",
		"### [Q-1] R-1",
		"- Question: 予算の向こうの問い。",
		"- Options:",
		"  1. あい: 説明",
		"  2. いう: 説明",
		"",
		"## Findings",
		"",
		...items("b", "Blocker", blockers, 1),
		...items("m", "Major", majors, blockers + 1),
		...items("n", "Minor", minors, blockers + majors + 1),
	].join("\n");
}

// Stage one of the budget, the fit case: inside the budget nothing is merged (the fixture-of-record case
// above holds the real-report shape; this one varies only the counts).
test("inside the budget nothing is merged", () => {
	const digest = buildReviewDigest(reviewReport(1, 3, 1, 20)) ?? "";
	expect(digest).not.toContain(`- ${REVIEW_DIGEST_MERGED_GROUP}:`);
	expect(digest).toContain("- R-2 (Major)");
	expect(digest).toContain("- R-5 (Minor)");
});

// spec シナリオ「Major と Minor が統合される」: over budget, every Major and Minor line collapses into the
// one merged line naming all their IDs, and the Blocker lines, the question, and the overview survive.
test("over the budget the Major and Minor lines collapse into one merged line", () => {
	const majors: string[] = [];
	for (let index = 3; index <= 22; index += 1) majors.push(`R-${index}`);
	const minors: string[] = [];
	for (let index = 23; index <= 37; index += 1) minors.push(`R-${index}`);
	const digest = buildReviewDigest(reviewReport(2, 20, 15, 60)) ?? "";
	expect(digest).toContain(digestMergedLine(REVIEW_DIGEST_MERGED_GROUP, 35, [...majors, ...minors]));
	for (const id of [...majors, ...minors]) {
		expect(digest, `still listed: ${id}`).not.toMatch(new RegExp(`^- ${id} \\(`, "mu"));
	}
	// The kept parts: overview line, the question with its options, and both Blocker lines.
	expect(digest).toContain("**実装開始: NO。** synthetic.");
	expect(digest).toContain("- Question: 予算の向こうの問い。");
	expect(digest).toContain("- R-1 (Blocker)");
	expect(digest).toContain("- R-2 (Blocker)");
	// And the merged result is where the budget applies.
	expect(digest.length).toBeLessThanOrEqual(DIGEST_CHAR_BUDGET);
});

// spec opsx-review-digest / レビュー要点の内容と順序 + Major と Minor が統合される (d-verify1 S-1): the
// ID-only shape belongs to the unmerged summary, so a Major whose `- Problem:` line cannot be read still goes
// into the merged line rather than keeping a second line beside it.
test("over the budget even an ID-only Major joins the merged line", () => {
	const pad = "x".repeat(90);
	const report = [
		"## Summary",
		"",
		"- **実装開始: NO。** synthetic.",
		"",
		"## Findings",
		"",
		"### [R-1] Blocker | B6",
		`- Problem: ${pad}。`,
		"",
		"### [R-2] Major | B6",
		"- Target: 同じ段落の別の行",
		"",
		...Array.from({ length: 33 }, (_, index) => [`### [R-${index + 3}] Major | B6`, `- Problem: ${pad}。`, ""]).flat(),
	].join("\n");

	const digest = buildReviewDigest(report) ?? "";

	const ids = [`R-2`, ...Array.from({ length: 33 }, (_, index) => `R-${index + 3}`)];
	expect(digest).toContain(digestMergedLine(REVIEW_DIGEST_MERGED_GROUP, 34, ids));
	for (const id of ids) {
		expect(digest, `still listed: ${id}`).not.toMatch(new RegExp(`^- ${id}`, "mu"));
	}
	// The Blocker keeps its own line.
	expect(digest).toContain("- R-1 (Blocker)");
});

// spec シナリオ「統合しても超える場合は切らない」: the Blocker lines alone are over budget, merging the
// Minor group cannot save it — and nothing is cut to make it fit.
test("still over after merging, the digest goes out uncut", () => {
	const digest = buildReviewDigest(reviewReport(60, 0, 5, 60)) ?? "";
	expect(digest).toContain(digestMergedLine(REVIEW_DIGEST_MERGED_GROUP, 5, ["R-61", "R-62", "R-63", "R-64", "R-65"]));
	expect(digest.length).toBeGreaterThan(DIGEST_CHAR_BUDGET);
	// Not cut: the last Blocker of the report is still in the summary, with its whole problem sentence.
	expect(digest).toContain(`- R-60 (Blocker) ${"x".repeat(60)}。`);
});

// ---------------------------------------------------------------------------
// 3.2 the renderer
// ---------------------------------------------------------------------------

/** The theme a renderer is handed. A stub is enough: the component is built here, never drawn. */
const stubTheme = { fg: (_color: string, text: string) => text } as unknown as Theme;

const renderOptions: EntryRenderOptions = {
	expanded: false,
	keyText: () => "",
	keyHint: (_key, description) => description,
};
const expandedRenderOptions: EntryRenderOptions = { ...renderOptions, expanded: true };

/** A review layer registered on an untouched host, for a case that needs no run. */
function bareLayer(pi: FakePi = new FakePi()): FakePi {
	registerReviewHtml(asExtensionApi(pi), {
		phase: { step: () => undefined, runId: () => undefined, stepStartedByInput: () => false },
		parseCommandInput: () => undefined,
		resolveChangeRoot: async () => ({ kind: "error", reason: "no target" }),
		servedReviewUrls: () => [],
	});
	return pi;
}

/** The registration's renderer for this session's digest entries. */
function rendererOf(pi: FakePi): ReturnType<FakePi["entryRenderers"]["get"]> {
	return pi.entryRenderers.get(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE);
}

const DIGEST_TAIL = "要点の行です（要点専用）。";
const SAMPLE_DIGEST = `## Summary\n\n- **実装開始: NO。** synthetic.\n\n- R-1 (Blocker) 壊れている。\n\n${DIGEST_TAIL}`;

test("the digest entry draws its heading and body, and expansion changes nothing", () => {
	// `getMarkdownTheme()` is a proxy over the theme a running session initializes, so a test that draws
	// one has to initialize it the way the host does before it can be rendered.
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE, { changeName: "add-one", digest: SAMPLE_DIGEST }, nextEntryId());

	const folded = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";
	expect(folded).toContain(REVIEW_DIGEST_HEADING);
	// The change name rides the heading so two reviews of different changes read apart.
	expect(folded).toContain("add-one");
	expect(folded).toContain(DIGEST_TAIL);

	// The block has no second rendering to expand to: the answer it follows is already on the screen
	// (design Decision 8), so the expanded state draws the very same component text.
	const expanded = renderer?.(entry, expandedRenderOptions, stubTheme)?.render(120).join("\n") ?? "";
	expect(expanded).toBe(folded);
});

// A run that named no change still shows its block, under the label alone (spec review.html を書かない
// run でも出る — and there is then no name to write beside it).
test("a nameless run's block carries only the label", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE, { changeName: "", digest: SAMPLE_DIGEST }, nextEntryId());

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120) ?? [];
	const head = lines.find((line) => line.includes(REVIEW_DIGEST_HEADING))?.trim() ?? "";
	expect(head).toBe(REVIEW_DIGEST_HEADING);
});

// Both the change name and the body are external text: the name is unresolved input and the digest quotes
// the model's report. Neither may carry a control sequence to the terminal (design Decision 8).
test("the renderer neutralizes control characters in the change name and the body", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	const entry = customEntry(
		REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
		{ changeName: "add\u001b[31m-one", digest: `## Summary\n\n- R-1 (Blocker) \u001b[31mred\u001b[0m。\n` },
		nextEntryId(),
	);

	const lines = renderer?.(entry, renderOptions, stubTheme)?.render(120).join("\n") ?? "";
	// The host's own markdown theme paints with escape sequences; what must not survive is the input's.
	expect(lines).not.toContain("\u001b[31m");
	expect(lines).toContain("add\\x1b[31m-one");
	const rows = lines.split("\n");
	expect(rows.filter((row) => row.includes("\\x1b[31mred")).length).toBe(1);
});

test("a renderer that cannot read its data returns undefined", () => {
	initTheme(undefined, false);
	const renderer = rendererOf(bareLayer());
	// A stored entry whose data reads like a trap: the host draws an error box for a renderer that throws,
	// and a summary that cannot be drawn is no reason to take the conversation down.
	const hostile = customEntry(
		REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE,
		{
			get digest(): string {
				throw new Error("unreadable record");
			},
		},
		nextEntryId(),
	);

	expect(renderer?.(hostile, renderOptions, stubTheme)).toBeUndefined();
});

// ---------------------------------------------------------------------------
// 3.4 the entry stays out of the model's context and survives a resume's redraw
// ---------------------------------------------------------------------------

// The same parts `harness-intent-transcript.test.ts` puts together for the intent display: pi's own
// in-memory session under the fake host, so "no context message" is said by the session's projector
// rather than repeated back by a double.
class HostWithRealSession extends FakePi {
	readonly session: SessionManager;

	constructor(cwd: string) {
		super();
		this.session = SessionManager.inMemory(cwd);
	}

	override appendEntry(customType: string, data?: unknown): void {
		super.appendEntry(customType, data);
		this.session.appendCustomEntry(customType, data);
	}
}

/** The review layer wired on a host that stores its appends in a real session. */
function storedReviewLayer(cwd: string): { pi: HostWithRealSession; ctx: ExtensionContext } {
	const pi = new HostWithRealSession(cwd);
	registerReviewHtml(asExtensionApi(pi), {
		phase: { step: () => ({ name: REVIEW_STEP_NAME }), runId: () => "run-1", stepStartedByInput: () => true },
		parseCommandInput: (text) => {
			// The shape routing hands the entry, as `harness-review-html.test.ts` spells it: the whole
			// argument string plus its first word.
			const space = text.indexOf(" ");
			if (space < 0) return undefined;
			const rest = text.slice(space + 1).trim();
			const end = rest.search(/\s/);
			return { firstArgument: end === -1 ? rest : rest.slice(0, end), rest };
		},
		resolveChangeRoot: async () => ({ kind: "error", reason: "no target" }),
		servedReviewUrls: () => [],
	});
	return {
		pi,
		ctx: fakeContext({ mode: "tui", cwd, ui: fakeUi({ notify: () => {} }), sessionManager: fakeSessionManager({ getBranch: () => [] }) }),
	};
}

/** The branch entries of the digest type a real session now carries. */
function storedOn(session: SessionManager): Array<Extract<SessionEntry, { type: "custom" }>> {
	return session
		.getBranch()
		.filter((entry): entry is Extract<SessionEntry, { type: "custom" }> => entry.type === "custom" && entry.customType === REVIEW_DIGEST_TRANSCRIPT_ENTRY_TYPE);
}

// spec シナリオ「要点はモデルのコンテキストに入らない」: a nameless clean run settles, the block lands on
// the session, and the session's own projection gives the model nothing from it. The resolve failing is
// part of the shape: with no change name the run writes no page either (review.html を書かない run).
test("the stored digest entry projects to no context message", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "spirits-review-digest-"));
	const { pi, ctx } = storedReviewLayer(root);
	await pi.fire("input", makeInputEvent(`/skill:${REVIEW_STEP_NAME}`), ctx);
	await pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage(REVIEW_REPORT_SAMPLE)] }, ctx);
	await pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: "completed" }, ctx);
	await pi.fire("agent_settled", { type: "agent_settled", aborted: false }, ctx);

	const stored = storedOn(pi.session);
	expect(stored).toHaveLength(1);
	const first = stored[0];
	if (first === undefined) throw new Error("the session kept no digest entry");
	expect(sessionEntryToContextMessages(first)).toEqual([]);
	// The nameless run is a nameless record: the heading has nothing to carry, and no page was attempted.
	expect((first.data as { changeName?: string } | undefined)?.changeName).toBe("");
	expect(pi.entries).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// spec シナリオ「会話を再開すると記録から描画される」: the entry a resumed session still draws is the one
// its record carries, and drawing it from the store produces exactly what the live append produced.
test("the restored record redraws the same block", async () => {
	initTheme(undefined, false);
	const root = await mkdtemp(path.join(tmpdir(), "spirits-review-digest-"));
	const { pi, ctx } = storedReviewLayer(root);
	await pi.fire("input", makeInputEvent(`/skill:${REVIEW_STEP_NAME} add-one`), ctx);
	await pi.fire("agent_end", { type: "agent_end", messages: [assistantMessage(REVIEW_REPORT_SAMPLE)] }, ctx);
	await pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: "completed" }, ctx);
	await pi.fire("agent_settled", { type: "agent_settled", aborted: false }, ctx);

	const stored = storedOn(pi.session);
	expect(stored).toHaveLength(1);
	// The named run carries its name, and a later runtime that renders the record shows the same text.
	const restored = stored[0];
	if (restored === undefined) throw new Error("the session kept no digest entry");
	expect((restored.data as { changeName?: string } | undefined)?.changeName).toBe("add-one");
	const lines = rendererOf(bareLayer())?.(restored, renderOptions, stubTheme)?.render(120).join("\n") ?? "";
	expect(lines).toContain(`${REVIEW_DIGEST_HEADING} add-one`);
	// A report over budget in the store would have been stored merged: not applicable to this fixture, and
	// either way the redraw shows the stored summary itself. (The markdown theme paints between the list
	// marker and the ID, so the finding lines are matched without their dash.)
	expect(lines).toContain("R-1 (Blocker)");
	// The heading of the quoted overview loses its `##` to the markdown theme but keeps its text.
	expect(lines).toContain("Summary");
});
