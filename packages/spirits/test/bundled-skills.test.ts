import { expect, test } from "bun:test";
import { asExtensionApi } from "./host/fake-pi.ts";
import { chmod, mkdir, mkdtemp, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExtensionAPI, ResourcesDiscoverResult } from "@earendil-works/pi-coding-agent";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { APPLY_BLOCKED_DEPENDENCY, APPLY_BLOCKED_REASON, APPLY_SKILL_NAME, APPLY_SUMMARY_HEADINGS } from "../src/constants.ts";
import { createBundledSkills } from "../src/harness/bundled-skills/definition.ts";
import { registerBundledSkills, resolveBundledSkillsVersion, type BundledSkill, validateBundledSkills, writeBundledSkills } from "../src/harness/bundled-skills/index.ts";
import { bundledSkillsDir, bundledSkillsVersionDir, skillsDir } from "../src/harness/paths.ts";
import { formatSkillsForPrompt, loadSkills } from "./pi-runtime/load-skills.ts";

const FIXTURE_SKILL: BundledSkill = {
	name: "fixture-skill",
	files: [
		{
			path: "SKILL.md",
			content: "---\nname: fixture-skill\ndescription: fixture description\n---\n\nfixture body\n",
		},
		{ path: "references/extra.md", content: "extra reference\n" },
	],
};

type ResourcesHandler = () => Promise<ResourcesDiscoverResult | void> | ResourcesDiscoverResult | void;

async function makeAgentDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "spirits-bundled-skills-"));
}

async function exists(target: string): Promise<boolean> {
	try {
		await stat(target);
		return true;
	} catch {
		return false;
	}
}

function captureResourcesHandlers(
	agentDir: string,
	options: { env?: Readonly<Record<string, string | undefined>>; version?: string; skills?: readonly BundledSkill[] } = {},
): ResourcesHandler[] {
	const handlers: ResourcesHandler[] = [];
	const pi = {
		on(event: string, handler: unknown): () => void {
			if (event === "resources_discover") {
				handlers.push(handler as ResourcesHandler);
			}
			return () => {};
		},
	} as unknown as ExtensionAPI;
	registerBundledSkills(asExtensionApi(pi), { agentDir, ...options });
	return handlers;
}

/** The text above the frontmatter of one compiled skill. */
function skillBody(name: string): string {
	const skill = createBundledSkills().find((candidate) => candidate.name === name);
	expect(skill).toBeDefined();
	const content = skill?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	return parseFrontmatter(content).body;
}

const LINE_LIMIT_SENTENCE =
	"数え方は、`## 依頼の原文` 以外の 4 項目の見出し行と空行を除いた本文の行数の合計とし、上限は 60 行とする。";

// spec `sprt-opsx-review-change` and `sprt-opsx-verify-deep` / 範囲の基準と判定に数えない指摘.
const SCOPE_BASELINE_SENTENCE =
	"対象 change に `intent.md` があればそれ、無ければ proposal の Why と What Changes である";
/** The column that keeps findings out of the verdict, named the same way in both skills. */
const NON_COUNTING_HEADING = "判定に数えない指摘";
/** The four severities both skills may pick for a finding that needs a judgement. */
const SEVERITY_SENTENCE =
	"通常の使い方、または変更が specs・design・tasks に述べたシナリオで起きる破綻。archive 時に spec が欠落または破損する記述。テストまたは規約検査の弱体化。セキュリティ上の問題。";
/** The shape of every recommendation and option list. */
const RECOMMENDATION_SENTENCE =
	"欠陥を取り除く最小の修正を最初に示し、「対象外にする」を必ず選択肢に含め、それを採った場合に挙動・スコープ・残る重複として何が残るかを 1 文で書く。";

/** The body between `start` (inclusive) and the next `end` marker, to scope assertions to one section. */
function section(body: string, start: string, end: string): string {
	const from = body.indexOf(start);
	expect(from).toBeGreaterThanOrEqual(0);
	const rest = body.slice(from + start.length);
	const to = rest.indexOf(end);
	return to < 0 ? rest : rest.slice(0, to);
}

/** Return the compiled definition files keyed by their skill-relative path. */
function definitionFiles(): Map<string, string> {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-architecture-guards");
	expect(skill).toBeDefined();
	return new Map((skill?.files ?? []).map((file) => [file.path, file.content]));
}

test("bundled skill frontmatter is valid", () => {
	expect(() => validateBundledSkills([FIXTURE_SKILL])).not.toThrow();
	expect(() => validateBundledSkills(createBundledSkills())).not.toThrow();
	expect(createBundledSkills().map((skill) => skill.name)).toEqual([
		"sprt-architecture-guards",
		"sprt-opsx-intent",
		APPLY_SKILL_NAME,
		"sprt-opsx-review-change",
		"sprt-opsx-verify-deep",
	]);

	expect(() => validateBundledSkills([{ name: "no-file", files: [] }])).toThrow();
	expect(() =>
		validateBundledSkills([
			{ name: "no-name", files: [{ path: "SKILL.md", content: "---\ndescription: x\n---\n\nbody\n" }] },
		]),
	).toThrow();
	expect(() =>
		validateBundledSkills([
			{ name: "no-description", files: [{ path: "SKILL.md", content: "---\nname: no-description\n---\n\nbody\n" }] },
		]),
	).toThrow();
	expect(() =>
		validateBundledSkills([
			{
				name: "directory-name",
				files: [
					{ path: "SKILL.md", content: "---\nname: other-name\ndescription: x\n---\n\nbody\n" },
				],
			},
		]),
	).toThrow();
});

test("writes bundled skill files under the version directory", async () => {
	const agentDir = await makeAgentDir();
	const versionDir = await writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] });
	expect(versionDir).toBe(bundledSkillsVersionDir(agentDir, "1.2.3"));
	expect(await readFile(path.join(versionDir, "fixture-skill", "SKILL.md"), "utf8")).toBe(
		FIXTURE_SKILL.files[0]?.content,
	);
	expect(await readFile(path.join(versionDir, "fixture-skill", "references", "extra.md"), "utf8")).toBe(
		"extra reference\n",
	);
	// The bundled tree must stay out of the user skills directory (verify2 W-3).
	expect(await exists(path.join(skillsDir(agentDir), "fixture-skill"))).toBe(false);
});

test("does not rewrite identical files", async () => {
	const agentDir = await makeAgentDir();
	const versionDir = await writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] });
	const file = path.join(versionDir, "fixture-skill", "SKILL.md");
	const past = new Date(1_000_000_000_000);
	await utimes(file, past, past);

	await writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] });

	expect((await stat(file)).mtimeMs).toBe(past.getTime());
	expect(await readFile(file, "utf8")).toBe(FIXTURE_SKILL.files[0]?.content);
});

test("removes stale version directories", async () => {
	const agentDir = await makeAgentDir();
	const stale = bundledSkillsVersionDir(agentDir, "0.0.1");
	await mkdir(path.join(stale, "old-skill"), { recursive: true });
	await writeFile(path.join(stale, "old-skill", "SKILL.md"), "old\n");
	const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
	await utimes(stale, eightDaysAgo, eightDaysAgo);

	await writeBundledSkills({ agentDir, version: "0.0.2", skills: [FIXTURE_SKILL] });

	expect(await readdir(bundledSkillsDir(agentDir))).toEqual(["0.0.2"]);
	expect(await exists(stale)).toBe(false);
});

test("keeps recently used version directories", async () => {
	const agentDir = await makeAgentDir();
	const recent = bundledSkillsVersionDir(agentDir, "0.0.1");
	await mkdir(path.join(recent, "old-skill"), { recursive: true });
	await writeFile(path.join(recent, "old-skill", "SKILL.md"), "old\n");

	// The tree was just written, so a concurrent session of that version must survive.
	await writeBundledSkills({ agentDir, version: "0.0.2", skills: [FIXTURE_SKILL] });

	expect(await exists(path.join(recent, "old-skill", "SKILL.md"))).toBe(true);
});

test("two routes with different versions keep both trees in one agent dir", async () => {
	// The default route (managed) and `SPIRITS_ROUTE=fork` share `~/.spirits/agent`, so two version
	// directories sit next to each other whenever the routes come from different releases. The stale
	// cleanup must not eat the other route's tree, because a running session of that version reads it.
	const managedSkill: BundledSkill = {
		name: "fixture-skill",
		files: [
			{
				path: "SKILL.md",
				content: "---\nname: fixture-skill\ndescription: fixture description\n---\n\nmanaged body\n",
			},
		],
	};
	const agentDir = await makeAgentDir();
	const forkDir = await writeBundledSkills({ agentDir, version: "0.6.0", skills: [FIXTURE_SKILL] });
	const managedDir = await writeBundledSkills({ agentDir, version: "0.7.0", skills: [managedSkill] });
	expect(forkDir).not.toBe(managedDir);
	expect(await readFile(path.join(forkDir, "fixture-skill", "SKILL.md"), "utf8")).toContain("fixture body");
	expect(await readFile(path.join(managedDir, "fixture-skill", "SKILL.md"), "utf8")).toContain("managed body");
	expect((await readdir(bundledSkillsDir(agentDir))).sort()).toEqual(["0.6.0", "0.7.0"]);

	// Either route restarting keeps the other tree, and each still gets its own directory back.
	expect(await writeBundledSkills({ agentDir, version: "0.7.0", skills: [managedSkill] })).toBe(managedDir);
	expect(await exists(path.join(forkDir, "fixture-skill", "SKILL.md"))).toBe(true);
	expect(await writeBundledSkills({ agentDir, version: "0.6.0", skills: [FIXTURE_SKILL] })).toBe(forkDir);
	expect(await exists(path.join(managedDir, "fixture-skill", "SKILL.md"))).toBe(true);
});

test("touches the current version directory on every write", async () => {
	const agentDir = await makeAgentDir();
	const versionDir = await writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] });
	const past = new Date(1_000_000_000_000);
	await utimes(versionDir, past, past);

	// Identical content: no file is rewritten, but the directory mtime must advance.
	await writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] });

	expect((await stat(versionDir)).mtimeMs).toBeGreaterThan(past.getTime());
});

test("touches the current version directory before writing files", async () => {
	const agentDir = await makeAgentDir();
	const versionDir = bundledSkillsVersionDir(agentDir, "1.2.3");
	await mkdir(versionDir, { recursive: true });
	// A file where the skill directory must be created makes the write fail.
	await writeFile(path.join(versionDir, "fixture-skill"), "blocked\n");
	const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
	await utimes(versionDir, eightDaysAgo, eightDaysAgo);

	await expect(writeBundledSkills({ agentDir, version: "1.2.3", skills: [FIXTURE_SKILL] })).rejects.toThrow();

	expect((await stat(versionDir)).mtimeMs).toBeGreaterThan(eightDaysAgo.getTime());
});

test("sanitizes unsafe version strings", async () => {
	for (const version of ["0.1/0", "..", ".", "", "a b"]) {
		expect(resolveBundledSkillsVersion(version)).toBe("dev");
		const agentDir = await makeAgentDir();
		const versionDir = await writeBundledSkills({ agentDir, version, skills: [FIXTURE_SKILL] });
		expect(versionDir).toBe(bundledSkillsVersionDir(agentDir, "dev"));
		// Nothing may be created outside the version directory (e.g. via `..`).
		expect(await exists(path.join(agentDir, "fixture-skill"))).toBe(false);
		expect(await exists(path.join(bundledSkillsDir(agentDir), "fixture-skill"))).toBe(false);
		expect(await exists(path.join(versionDir, "fixture-skill", "SKILL.md"))).toBe(true);
	}
	expect(resolveBundledSkillsVersion("1.2.3")).toBe("1.2.3");
	expect(resolveBundledSkillsVersion("0.0.0-dev")).toBe("0.0.0-dev");
	expect(resolveBundledSkillsVersion("1.0.0+build.5")).toBe("1.0.0+build.5");
});

test("disabled by SPIRITS_BUNDLED_SKILLS=0 writes nothing and returns no paths", async () => {
	const agentDir = await makeAgentDir();
	const handlers = captureResourcesHandlers(agentDir, {
		env: { SPIRITS_BUNDLED_SKILLS: "0" },
		version: "9.9.9",
		skills: [FIXTURE_SKILL],
	});
	expect(handlers).toHaveLength(1);
	expect(await handlers[0]?.()).toEqual({});
	expect(await exists(bundledSkillsDir(agentDir))).toBe(false);
});

test("returns the current version directory as a skill path", async () => {
	const agentDir = await makeAgentDir();
	const handlers = captureResourcesHandlers(agentDir, { env: {}, version: "9.9.9", skills: [FIXTURE_SKILL] });
	expect(handlers).toHaveLength(1);
	const result = await handlers[0]?.();
	expect(result).toEqual({ skillPaths: [bundledSkillsVersionDir(agentDir, "9.9.9")] });
	expect(await exists(path.join(bundledSkillsVersionDir(agentDir, "9.9.9"), "fixture-skill", "SKILL.md"))).toBe(
		true,
	);
});

test("returns no skill paths when writing fails", async () => {
	const agentDir = await makeAgentDir();
	// A file where the bundled root directory must be created makes every write fail.
	await writeFile(path.join(agentDir, "bundled-skills"), "not a directory\n");
	const handlers = captureResourcesHandlers(agentDir, { env: {}, version: "9.9.9", skills: [FIXTURE_SKILL] });
	expect(handlers).toHaveLength(1);
	expect(await handlers[0]?.()).toEqual({});
});

test("keeps serving the current version when stale removal fails", async () => {
	const agentDir = await makeAgentDir();
	const stale = bundledSkillsVersionDir(agentDir, "0.0.1");
	await mkdir(path.join(stale, "old-skill"), { recursive: true });
	await writeFile(path.join(stale, "old-skill", "SKILL.md"), "old\n");
	const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
	await utimes(stale, eightDaysAgo, eightDaysAgo);
	// Read-only directory: removing its contents fails for a non-root user (verify2 W-3).
	await chmod(stale, 0o500);
	try {
		const handlers = captureResourcesHandlers(agentDir, { env: {}, version: "9.9.9", skills: [FIXTURE_SKILL] });
		expect(handlers).toHaveLength(1);
		const result = await handlers[0]?.();
		expect(result).toEqual({ skillPaths: [bundledSkillsVersionDir(agentDir, "9.9.9")] });
		expect(await exists(stale)).toBe(true);
	} finally {
		await chmod(stale, 0o700).catch(() => {});
	}
});

test("sprt-architecture-guards is hidden from the model-facing skill list", async () => {
	const agentDir = await makeAgentDir();
	await writeBundledSkills({ agentDir, version: "1.0.0", skills: createBundledSkills() });
	const result = loadSkills({
		cwd: agentDir,
		agentDir,
		skillPaths: [bundledSkillsVersionDir(agentDir, "1.0.0")],
		includeDefaults: false,
	});
	const skill = result.skills.find((candidate) => candidate.name === "sprt-architecture-guards");
	expect(skill).toBeDefined();
	expect(skill?.disableModelInvocation).toBe(true);
	expect(formatSkillsForPrompt(result.skills)).not.toContain("sprt-architecture-guards");
});

// spec `opsx-intent` / 同梱スキルの配布, 意図ファイルの内容, 意図ファイルの行数上限.
test("sprt-opsx-intent is hidden from the model-facing skill list and keeps a short body", async () => {
	const agentDir = await makeAgentDir();
	await writeBundledSkills({ agentDir, version: "1.0.0", skills: createBundledSkills() });
	const result = loadSkills({
		cwd: agentDir,
		agentDir,
		skillPaths: [bundledSkillsVersionDir(agentDir, "1.0.0")],
		includeDefaults: false,
	});
	const skill = result.skills.find((candidate) => candidate.name === "sprt-opsx-intent");
	expect(skill).toBeDefined();
	expect(skill?.disableModelInvocation).toBe(true);
	expect(formatSkillsForPrompt(result.skills)).not.toContain("sprt-opsx-intent");

	const body = skillBody("sprt-opsx-intent");
	for (const phrase of ["依頼の原文", "Anchor", "やること", "完了条件", "未決事項"]) {
		expect(body).toContain(phrase);
	}
	// The limit counts the four items, never the request text.
	expect(body).toContain(LINE_LIMIT_SENTENCE);
	expect(body.split("\n").length).toBeLessThanOrEqual(80);
});

test("the three intent-aware skills share one line-count rule", () => {
	for (const name of ["sprt-opsx-intent", "sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		expect(skillBody(name)).toContain(LINE_LIMIT_SENTENCE);
	}
});

test("the review skills separate out-of-scope requests from the candidates", () => {
	for (const name of ["sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		const body = skillBody(name);
		expect(body).toContain("intent.md");
		expect(body).toContain("次の候補");
		expect(body).toContain("範囲外");
		expect(body).toContain("やらないこと");
	}
	expect(skillBody("sprt-opsx-review-change")).toContain("要判断");
	expect(skillBody("sprt-opsx-verify-deep")).toContain("WARNING");
});

// spec `sprt-opsx-review-change` / 範囲の基準と判定に数えない指摘, Blocker の認定範囲, 推奨と選択肢の形,
// モデルへの指示で実現するシナリオに自動テストを求めない.
test("sprt-opsx-review-change body carries the scope baseline and the severity gate", () => {
	const body = skillBody("sprt-opsx-review-change");
	expect(body).toContain(SCOPE_BASELINE_SENTENCE);
	expect(body).toContain(SEVERITY_SENTENCE);
	// The fifth Blocker kind is the seam without a decision record.
	expect(body).toContain("design の Decision の無い継ぎ目。");
	expect(body).toContain("F2 の Decision の不在");
	expect(body).toContain("C4（変更が述べたシナリオの挙動を変えうる問いに限定）");
	expect(body).toContain(NON_COUNTING_HEADING);
	expect(body).toContain("対象外にする");
	expect(body).toContain("範囲内の指摘はこの欄に載せず");
	expect(body).toContain("停止条件が優先");
	expect(body).toContain("参考");
	expect(body).toContain(RECOMMENDATION_SENTENCE);
	// D2: a prompt-implemented scenario is verified by its body text and a live observation.
	expect(body).toContain("自動テストの追加を求める指摘をしない");
	expect(body).toContain("実機での観測");
	// The report template carries the column and its empty case, scoped to the output-format section
	// so deleting the heading there still fails (d-verify1 W-1).
	const template = section(body, "## 3. 出力形式", "\n## 4. 制約");
	expect(template).toContain(`\n## ${NON_COUNTING_HEADING}\n`);
	expect(template).toContain("該当が無い場合はその旨を書く");
	// A proposal item the intent does not reach is decided out of scope, not asked (決め方の規則 5), and the
	// way to keep it is to widen the intent first; the old wording is gone (d-verify1 C-1).
	const intent = section(body, "## 意図ファイルとの照合", "\n## 0. 事前収集");
	expect(intent).toContain("「決め方の規則」の 5 で対象外（proposal・specs・design・tasks から外す）に決め、判断を機械的とする");
	expect(intent).toContain("intent.html で `intent.md` を直してから再レビューする");
	expect(intent).not.toContain("利用者が依頼の原文の節に追記してから再レビューする");
	expect(intent).toContain("範囲の基準");
	expect(body).not.toContain("今回から外す");
	// The verdict section itself refuses the column, so keeping the heading while flipping the count
	// back on still fails (d-verify2 W-1).
	const verdict = section(body, "### 実装開始の判定", "\n## 3. 出力形式");
	expect(verdict).toContain(`Blocker の件数に「${NON_COUNTING_HEADING}」は含めない`);
	expect(verdict).toContain("未回答の要判断として数えない");
});

// spec `opsx-review-html` / 利用者の判断事項の選択肢の形: the page reads one option per numbered line,
// so the skill has to write them that way. The version bump rides with it — the frontmatter is the only
// place the shipped skill's revision is recorded.
test("sprt-opsx-review-change keeps the choice form to one numbered line each", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-review-change");
	expect(skill).toBeDefined();
	const content = skill!.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.6"');

	const template = section(skillBody("sprt-opsx-review-change"), "## 利用者の判断事項", "## 観点チェック");
	// The shape the parser splits on, named in full.
	expect(template).toContain("1. <選択肢名>: <説明>");
	// The two rules that were already there stay, and nothing else about the section moved.
	expect(template).toContain("欠陥を取り除く最小の修正を最初に");
	expect(template).toContain("「対象外にする」を必ず含める");
	expect(template).toContain("- 判断材料:");
	expect(template).toContain("- 推奨:");
});

// spec `sprt-opsx-verify-deep` / 範囲の基準と判定に数えない指摘, CRITICAL の認定範囲,
// 再検証モードで判定に数える範囲, モデルへの指示で実現するシナリオに自動テストを求めない.
test("sprt-opsx-verify-deep body carries the scope baseline, the severity gate, and the re-verification range", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	expect(body).toContain(SCOPE_BASELINE_SENTENCE);
	expect(body).toContain(SEVERITY_SENTENCE);
	// The mechanical stop conditions stay CRITICAL, so the four kinds only narrow judged findings.
	expect(body).toContain("機械的な停止条件");
	expect(body).toContain("`openspec validate <change> --strict` の失敗");
	expect(body).toContain("挙動を変える spec 外の変更");
	expect(body).toContain("未完了のタスク");
	expect(body).toContain(NON_COUNTING_HEADING);
	expect(body).toContain("範囲内の指摘はこの欄に載せず");
	expect(body).toContain("停止条件が優先");
	expect(body).toContain("参考");
	expect(body).toContain(RECOMMENDATION_SENTENCE);
	// The stop conditions stay CRITICAL inside their own block (d-verify1 W-1).
	const stops = section(body, "**機械的な停止条件**", "**CRITICAL**");
	expect(stops).toContain("`openspec validate <change> --strict` の失敗");
	expect(stops).toContain("テストの失敗、`must` 規約の検査の失敗");
	expect(stops).toContain("CRITICAL");
	// Re-verification counts the listed range and recomputes the verdict from this run.
	expect(body).toContain("総合判定は今回の集計で");
	expect(body).toContain("差分の基点が取れない場合");
	expect(body).toContain("前回レポートの検証対象に HEAD の記載が無い");
	expect(body).toContain("自動テストの追加を求める指摘をしない");
	expect(body).toContain("実機での観測");
	expect(body).toContain("再検証の対象外");
	// The report template carries the column heading, scoped to the output-format section.
	const template = section(body, "## 出力形式", "\n## レポートの保存");
	expect(template).toContain(`\n### ${NON_COUNTING_HEADING}\n`);
	expect(template).toContain("該当が無い場合はその旨を書く");
	// Cross-cutting views keep the failure path, not a severity (d-verify1 W-2, task 2.3).
	expect(section(body, "### B-5", "### B-6")).not.toContain("CRITICAL");
	expect(section(body, "4. **重複の実測**", "5. **規約との照合**")).not.toContain("CRITICAL");
	// No view fixes or raises a severity on its own either (d-verify2 C-1, task 2.3).
	expect(section(body, "### B-2", "### B-3")).not.toContain("WARNING にとどめる");
	expect(section(body, "4. **重複の実測**", "5. **規約との照合**")).not.toContain("重大度を上げる");
	// The verdict counts only CRITICAL, SPEC, and WARNING, never the column (d-verify2 W-1).
	const verdict = section(body, "## 判定", "\n## 出力形式");
	expect(verdict).toContain(`${NON_COUNTING_HEADING}」の項目は CRITICAL・SPEC・WARNING の件数に数えない`);
	// Re-verification keeps a mechanical stop condition in the verdict, in the preamble and in step 6
	// (d-verify2 S-1).
	const reverify = section(body, "## 再検証モード", "\n## 重大度");
	expect(reverify).toContain("機械的な停止条件");
	expect(reverify.split("CRITICAL として判定に数える").length - 1).toBeGreaterThanOrEqual(2);
	// A design follow-up is the recommendation for structure added to answer an earlier finding.
	const grew = section(body, "前回または前段の指摘への対応", "\n\n**WARNING**");
	expect(grew).toContain("design への追記");
});

// spec `sprt-opsx-review-change` and `sprt-opsx-verify-deep` / 範囲の基準と判定に数えない指摘, 推奨の形.
test("the two review skills share the scope, severity, and recommendation sentences", () => {
	for (const name of ["sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		const body = skillBody(name);
		expect(body).toContain(NON_COUNTING_HEADING);
		expect(body).toContain(SEVERITY_SENTENCE);
		expect(body).toContain(RECOMMENDATION_SENTENCE);
	}
});

// spec `sprt-opsx-review-change` / 決め方の規則, 利用者に聞く場合 and `sprt-opsx-verify-deep` / 決め方の規則,
// 利用者の判断が要る SPEC: one rule list, word for word in both skills, so neither drifts on its own.
test("the two review skills decide with one shared rule list and ask only in its four cases", () => {
	const [review, deep] = ["sprt-opsx-review-change", "sprt-opsx-verify-deep"].map((name) =>
		section(skillBody(name), "## 決め方の規則", "\n## "),
	);
	expect(review).toBe(deep ?? "");
	const shared = review ?? "";
	expect(shared).toContain("仕組みを足さずにその約束を絞る");
	expect(shared).toContain("利用者が書いたファイルが失われる問題は約束を絞らず");
	expect(shared).toContain("新しい層・継ぎ目・検査・テスト・設定を足さない方を採る");
	expect(shared).toContain("無くても範囲の基準を満たせるなら取り除き");
	expect(shared).toContain("次のどれかに当たるときだけ、方向を決めずに利用者に聞く");
	expect(shared).toContain("規約正本の `must` の規約か許可表を変えないと直せない");
	expect(shared).toContain("決めた最小の修正を 1 つだけ書き");
	expect(shared).toContain(RECOMMENDATION_SENTENCE);
	// The review's decision column points at the rules instead of listing every number, scope, or seam.
	const body = skillBody("sprt-opsx-review-change");
	const classes = section(body, "### 判断の区分", "### 実装開始の判定");
	expect(classes).toContain("「決め方の規則」から 1 つに決まるもの");
	expect(classes).not.toContain("根拠の無い数値(目標値、閾値、上限値)を決める");
	expect(body).not.toContain("人間の設計判断");
});

// spec `sprt-opsx-verify-deep` / 検証レポートの出力, 検証レポートを証拠の読み取りに含めない.
test("sprt-opsx-verify-deep body carries the save route and the report exclusion", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-verify-deep");
	expect(skill).toBeDefined();
	const body = skill!.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	// The save route, named.
	expect(body).toContain("spirits_verify_report_save");
	// The fallback for targets without the tool.
	expect(body).toContain("保存手段が有効でない環境");
	expect(body).toContain("従来どおり本文の出力で終わる");
	// The read-only exception is the new report only, and the Phase A exclusion names both series.
	expect(body).toContain("読み取り専用の例外は新規レポートの作成のみ");
	expect(body).toContain("verify<N>.md");
	expect(body).toContain("d-verify<N>.md");
	// spec / 検証レポートの出力, シナリオ「対象未固定で拒否されたら開き直しを案内する」: the skill cannot
	// pin its target from an answer, so a refusal ends by naming the reopening (d-verify3 W-2).
	expect(body).toContain("開き直す");
	expect(body).toContain("/skill:sprt-opsx-verify-deep <change>");
	// The model-invocation gate is unchanged.
	expect(body).toContain("disable-model-invocation: true");
});

// spec `sprt-opsx-verify-deep` / 判定と未検証にかかわらずレポートを保存する, 保存手段がある環境では検証を
// 開いた行から変更名を取る, 基点からある不一致を判定に数えない, テストの実行と失敗の記録, 判定と archive 可否.
test("sprt-opsx-verify-deep body carries the save-always rule, the unverified verdict, the existing-mismatch column, and the opening check", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-verify-deep");
	const content = skill?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.18"');
	const body = skillBody("sprt-opsx-verify-deep");
	// No stray Chinese wording.
	expect(body).not.toContain("归档");
	expect(body).not.toContain("新的");
	// Every report with a verdict is saved; only a refusal or spirits' own auto-save skips it, and a
	// refusal is not retried.
	const save = section(body, "## レポートの保存", "\n## ");
	expect(save).toContain("完了した検証のレポート");
	expect(save).toContain("自動保存した場合だけ");
	expect(save).toContain("再試行しない");
	// spec `sprt-opsx-verify-deep` / 判定と未検証にかかわらずレポートを保存する (added by
	// always-save-deep-verify-report): the obligation is stated unconditionally, and the auto-save is
	// explained with the rule not to write it twice.
	expect(save).toContain("保存は検証の一部であり、判定が保存するかどうかを決めない");
	expect(save).toContain("run の終端（`agent_end`）で自動保存する");
	expect(save).toContain("既定の `/opsx-verify` ではしない");
	expect(save).toContain("もう渡さない");
	expect(save).toContain("次の番号");
	expect(save).toContain("未保存・未完了として報告しない");
	// The branch that replaced "output the body whenever the tool refused": a body reaches the screen
	// only when a save was refused or failed, and an interrupted or empty run saves on in the window
	// that stayed open.
	expect(save).toContain("保存が拒否されたとき、または保存が失敗したときだけ");
	expect(save).toContain("自動保存が成功したときは何も出さない");
	// design Decision 15 and 17: a run that did not finish has its answer filed too, with how it ended carried
	// by the notice alone, and only an empty run writes nothing. The window stays open, so a later run can add
	// a report, and the host's verdict (not the abort flag) is what says "did not finish".
	expect(save).toContain("終わらなかった run の応答も自動保存される");
	expect(save).toContain("完了していない版である");
	expect(save).toContain("空応答では何も書かれない");
	expect(save).toContain("検証の窓は閉じていない");
	// The change directory is not the last word: the state directory takes the report and the notice
	// names that path, and only a double failure is reported as unsaved.
	expect(save).toContain("~/.spirits/agent/verify-reports/<変更名>/");
	expect(save).toContain("変更の外");
	// d-verify2 W-1 / W-3 (design Decision 16): a stopped run marks its verification as waiting for the
	// continuation, so the completed report of a "続けて" reaches the disk, and the write's only loss is a
	// process that dies inside it.
	expect(save).toContain("続きを待っている");
	expect(save).toContain("次の番号として自動保存される");
	expect(save).toContain("その run も終わらなかったら印は残る");
	// d-verify3 W-2: the mark hangs on "the run did not finish", told by the host's verdict, and the
	// Ctrl-C path whose automatic retries were exhausted is named in it.
	expect(save).toContain("「終わらなかった」は host の判定で決まる");
	expect(save).toContain("agent_settled` が中断でないと読む run も入る");
	expect(save).toContain("完成版が既に disk にある検証で後の run が失敗しても印は立たない");
	// d-verify3 S-1 / S-2: the accepted cost and `/reload` are said in the skill in the same words the
	// spec, the design, and the README use, so the model reading the skill cannot conclude otherwise.
	expect(save).toContain("代償として、印の立ったあとの無関係な入力の応答も保存される");
	expect(save).toContain("印は `/reload` をまたぐ");
	// The announcement of a restored mark rides the input that continues: a notify spoken while the TUI
	// rebuilds its chat at session start is never drawn (`evidence/tmux/ctrlc3.json` s2).
	expect(save).toContain("続きの入力のときに出る");
	expect(save).toContain("セッションの開始・ツリー移動");
	expect(save).toContain("プロセスが書き込みの最中に死んだときだけレポートは残らない");
	expect(save).toContain("両方の書き先が書けないときだけ");
	// A failed save is not retried by the model, because spirits files that body at the run's end.
	expect(save).toContain("run の終わりで spirits がその本文を保存する");
	expect(save).toContain("従来どおり本文の出力で終わる");
	// spec `sprt-opsx-verify-deep` / レポートを先に保存し保存済み本文をモード分担で表示する: the save
	// comes first, the screen report is the saved body shown by the mode split, and the full text is
	// not re-output; a failure reports the reason unsaved, and the un-pinned refusal leaves the body.
	expect(save).toContain("保存を先に行う");
	expect(save).toContain("モード分担");
	expect(save).toContain("再出力しない");
	expect(save).toContain("保存先パスと判定を報告する");
	expect(save).toContain("保存済み・検証完了と報告しない");
	expect(save).toContain("レポート本文を出力して残す");
	// spec / 保存手段がある環境では検証を開いた行から変更名を取る: the omitted name auto-selects a
	// single change, asks among several, is never inferred from the conversation, a flag-only first
	// argument is a name omission, and an unresolvable target stops without another candidate.
	const phaseA = section(body, "## Phase A", "\n## Phase B");
	expect(phaseA).toContain("第 1 引数");
	expect(phaseA).toContain("完全一致");
	expect(phaseA).toContain("検証対象を決めない");
	expect(phaseA).toContain("自動選択");
	expect(phaseA).toContain("候補を表示してどれを対象にするか問い合わせ");
	expect(phaseA).toContain("対象は会話から推定しない");
	expect(phaseA).toContain("名前省略として扱う");
	expect(phaseA).toContain("別の候補へ切り替えず");
	// The input section carries the same rules for the omitted name and the fallback environments.
	expect(body).toContain("アクティブな変更が1件なら自動選択して確認なしで検証を始め");
	expect(body).toContain("保存手段が有効でない環境では、従来どおり省略時に会話から推定する");
	// Unrunnable checks are unverified; a log counts only with a matching fingerprint.
	const testRun = section(body, "### B-1", "### B-2");
	expect(testRun).toContain("未検証");
	expect(testRun).toContain("suite-run.log");
	expect(testRun).toContain("git rev-parse HEAD");
	expect(testRun).toContain("過去の実行結果は使わない");
	// The target change's tasks.md leaves the fingerprint on both sides, so a record written there after
	// the run does not expire the log; other changes' tasks.md still count.
	expect(testRun).toContain('change=<change>; { git rev-parse HEAD; git diff HEAD --binary -- ":(exclude)openspec/changes/$change/tasks.md";');
	expect(testRun).toContain('| grep -zvxF "openspec/changes/$change/tasks.md" |');
	expect(testRun).toContain("`<change>` には、Phase A の 1 で決めた変更名をそのまま書き");
	expect(testRun).toContain("テストの実行後に `tasks.md` へ記録やチェックを書くと、指紋が失効するためである");
	expect(testRun).toContain("ほかの change の `tasks.md` とほかのファイルは今までどおり含める");
	const verdict = section(body, "## 判定", "\n## 出力形式");
	expect(verdict).toContain("**UNVERIFIED**");
	expect(verdict).toContain("CRITICAL と SPEC と未検証がなく");
	expect(verdict).toContain("未検証が残るあいだは、どちらにもしない");
	const template = section(body, "## 出力形式", "\n## レポートの保存");
	expect(template).toContain("\n### 未検証の項目\n");
	expect(template).toContain("UNVERIFIED");
	expect(template).toContain("既存の不一致");
	// The existing mismatch is its own reason, and only a mechanical stop condition overrides it.
	const severity = section(body, "## 重大度", "\n## 判定");
	expect(severity).toContain("**既存の不一致**");
	expect(severity).toContain("機械的な停止条件に当たる場合だけ CRITICAL として数える");
	expect(severity).toContain("1 つでも確かめられない指摘");
});

// spec `sprt-opsx-verify-deep` / タスクの完了確認, 機械的な停止条件, SPEC の認定範囲,
// CRITICAL の満たされていない条件, 修正指示と次の手順.
test("sprt-opsx-verify-deep body narrows the stop conditions and carries the fix instructions", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	// A workflow task leaves the stop condition only when its text names the skill or the workflow step.
	expect(section(body, "### B-6", "### B-7")).toContain("「ワークフロー作業」に当たるタスクは除き");
	expect(section(body, "**機械的な停止条件**", "**CRITICAL**")).toContain("「ワークフロー作業」に当たるタスクを除く");
	const severity = section(body, "## 重大度", "\n## 判定");
	const workflow = section(severity, "**ワークフロー作業**", "**`[要確認]`**");
	expect(workflow).toContain("この深い検証そのものの実行");
	expect(workflow).toContain("archive・sync・本仕様への同期");
	expect(workflow).toContain("`sprt-opsx-verify-deep`）・deep verify・archive・sync のいずれかが明記されている場合だけ");
	expect(workflow).toContain("従来どおり CRITICAL とする");
	expect(section(severity, "**判定に数えない指摘**", "**既存の不一致**")).toContain(
		"既存の不一致・ワークフロー作業のいずれか",
	);
	// SPEC keeps only what needs a human; a stale document is a WARNING fixed in the document alone.
	const spec = section(severity, "**SPEC**", "**判定に数えない指摘**");
	expect(spec).toContain("次に当たるものだけを SPEC にする");
	expect(spec).toContain("`openspec/changes/<change>/specs/` 配下");
	expect(spec).not.toContain("spec・design・tasks の矛盾");
	const warning = section(severity, "**WARNING**", "**SUGGESTION**");
	expect(warning).toContain("design・tasks・proposal・`intent.md` の古い記述、実在しない名前への言及、矛盾（修正先は「文書のみ」と書く）");
	expect(warning).toContain("文書のみ");
	// A CRITICAL names the unmet condition, and its recommendation starts from that condition.
	const template = section(body, "## 出力形式", "\n## レポートの保存");
	const critical = section(template, "#### CRITICAL", "#### WARNING");
	expect(critical).toContain("満たされていない条件: <どの比較・状態・前提が欠けているかを 1 文で>");
	expect(critical).toContain("満たされていない条件を満たす最小の修正を 1 つ");
	expect(body).toContain("CRITICAL の推奨に書く最小の修正は、「満たされていない条件」を満たす修正とする");
	expect(template).toContain("ワークフロー作業・再検証の対象外");
	// A SPEC the rules settle is decided and fixed; only a SPEC in the four asking cases blocks.
	expect(spec).toContain("規則で決めた SPEC は「決定」とし、修正指示に載せる");
	const verdict = section(body, "## 判定", "\n## 出力形式");
	expect(verdict).toContain("**FAIL**：CRITICAL、または「決定」の SPEC が1件以上ある");
	expect(verdict).toContain("**BLOCKED**：「利用者の判断が要る」SPEC が1件以上ある");
	// The fix instructions follow the next steps and are one text the apply input takes as it is.
	const nextSteps = section(template, "### 次の手順", "### 修正指示");
	expect(nextSteps).toContain("FAIL：修正指示の項目だけを apply で修正し、再検証モードで実行する");
	expect(nextSteps).toContain("PASS WITH WARNINGS：archive に進める。文書だけの WARNING を直した後は、再検証せずに archive に進めてよい");
	const fixes = section(template, "### 修正指示", "```");
	expect(fixes).toContain("直す項目は、CRITICAL、「決定」の SPEC、修正先が文書のみの WARNING である");
	expect(fixes).toContain("挙動を変える WARNING・SUGGESTION・判定に数えない指摘は直さず、ID だけを「直さないもの」に並べる");
	expect(fixes).toContain("\n/skill:openspec-apply-change <change>\n");
	expect(fixes).toContain("回答の無い項目は直さずに残す");
	expect(fixes).toContain("git 操作・openspec archive・openspec sync はしない");
	expect(fixes).not.toContain("利用者が判断済みの SPEC");
});

// spec `sprt-opsx-verify-deep` / 再検証モードの失敗の型の節 (add-failure-patterns): a re-verification report
// always carries `### 失敗の型`, one ` | `-separated four-field line per confirmed CRITICAL of the previous
// report, and the names list handed to a run is only for picking pattern names.
test("sprt-opsx-verify-deep carries the failure-pattern section in re-verification reports", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	// The template holds the section between the verify1 comparison and the next steps (deleting it or
	// moving it outside that pair fails the scoped lookups).
	const template = section(body, "## 出力形式", "\n## レポートの保存");
	expect(section(template, "### verify1 との突き合わせ", "### 次の手順")).toContain("\n### 失敗の型\n");
	const reported = section(template, "### 失敗の型", "### 次の手順");
	// Only confirmed CRITICALs: a wrong earlier finding and a change-specific one stay out, and「なし」
	// is written when nothing applies.
	expect(reported).toContain("前回の CRITICAL");
	expect(reported).toContain("誤りだったもの");
	expect(reported).toContain("起こり得ないもの");
	expect(reported).toContain("なし");
	// The four-field ` | ` line ending with the previous report ID; the store's change-name list and date
	// are filled in by the recording, so the report line never writes them.
	expect(reported).toContain("` | `");
	expect(reported).toContain("前回レポートの ID");
	expect(reported).toContain("change 名一覧と日付は書かない");
	// Normal-mode reports never carry the section, in both places that say it.
	expect(reported).toContain("通常モードのレポートにはこの節を入れない");
	// The re-verification paragraph states the same rules, and the handed names list bounds only the
	// naming: an existing name is reused as-is, a new one only when nothing matches, and the list is
	// never evidence for a finding or a verdict (task 4.2).
	const reverify = section(body, "## 再検証モード", "\n## 重大度");
	expect(reverify).toContain("「### 失敗の型」の節を常備する");
	expect(reverify).toContain("解消・未解消・悪化");
	expect(reverify).toContain("` | `");
	expect(reverify).toContain("前回レポートの ID");
	expect(reverify).toContain("change 名一覧と日付は書かず");
	expect(reverify).toContain("その名前をそのまま使い");
	expect(reverify).toContain("新しい名前を付ける");
	expect(reverify).toContain("この節の名前選びにだけ使い、指摘や判定の根拠にはしない");
	expect(reverify).toContain("「なし」");
	expect(reverify).toContain("通常モードのレポートにはこの節を入れない");
});

test("sprt-opsx-verify-deep is hidden from the model-facing skill list", async () => {
	const agentDir = await makeAgentDir();
	await writeBundledSkills({ agentDir, version: "1.0.0", skills: createBundledSkills() });
	const result = loadSkills({
		cwd: agentDir,
		agentDir,
		skillPaths: [bundledSkillsVersionDir(agentDir, "1.0.0")],
		includeDefaults: false,
	});
	const skill = result.skills.find((candidate) => candidate.name === "sprt-opsx-verify-deep");
	expect(skill).toBeDefined();
	expect(skill?.disableModelInvocation).toBe(true);
	expect(formatSkillsForPrompt(result.skills)).not.toContain("sprt-opsx-verify-deep");
});

test("sprt-opsx-review-change is visible in the model-facing skill list", async () => {
	const agentDir = await makeAgentDir();
	await writeBundledSkills({ agentDir, version: "1.0.0", skills: createBundledSkills() });
	const result = loadSkills({
		cwd: agentDir,
		agentDir,
		skillPaths: [bundledSkillsVersionDir(agentDir, "1.0.0")],
		includeDefaults: false,
	});
	const skill = result.skills.find((candidate) => candidate.name === "sprt-opsx-review-change");
	expect(skill).toBeDefined();
	expect(skill?.disableModelInvocation).toBe(false);
	expect(formatSkillsForPrompt(result.skills)).toContain("sprt-opsx-review-change");
});

test("references cover the four principles", () => {
	const principles = definitionFiles().get("references/principles.md") ?? "";
	for (const phrase of [
		"抽象化の追加",
		"重複の蓄積",
		"CI",
		"レビュー",
		"新しい継ぎ目",
		"正本",
		"成果指標",
		"導入前",
	]) {
		expect(principles).toContain(phrase);
	}
});

test("convention registry format lists required fields", () => {
	const registry = definitionFiles().get("references/convention-registry.md") ?? "";
	for (const field of ["規約 ID", "強度", "内容", "例外", "判定方法", "根拠"]) {
		expect(registry).toContain(field);
	}
	expect(registry).toContain("正本");
});

test("check generation reference covers required guidance", () => {
	const generation = definitionFiles().get("references/check-generation.md") ?? "";
	for (const phrase of [
		"依存方向",
		"重複",
		"継承",
		"型のみ",
		"AST",
		"scanImports",
		"OpenSpec",
		"テストランナー",
		"対象判定",
		"spirits",
	]) {
		expect(generation).toContain(phrase);
	}
});

test("dependency direction check includes type-only imports", () => {
	const generation = definitionFiles().get("references/check-generation.md") ?? "";
	const start = generation.indexOf("## 依存方向検査");
	expect(start).toBeGreaterThanOrEqual(0);
	const rest = generation.slice(start + 1);
	const nextSection = rest.indexOf("\n## ");
	const section = nextSection < 0 ? rest : rest.slice(0, nextSection);

	expect(section).toContain("型のみの import を含む");
	// No statement may limit the check target to value imports (verify2 W-2).
	expect(section).not.toContain("値の import が許可された向きだけ");
});

test("sprt-architecture-guards decides out-of-scope projects and asks when unsure", () => {
	const skill = definitionFiles().get("SKILL.md") ?? "";
	expect(skill).toContain("TypeScript");
	expect(skill).toContain("tsconfig.json");
	expect(skill).toContain("対象外");
	expect(skill).toContain("質問");
	expect(skill).toContain("作成・変更せずに終了");
	expect(skill).toContain("承認");
});

// spec `spirits-apply` / 塊は同梱スキル sprt-opsx-apply の起動で実行する.
// The chunk skill is written with the others and hidden from the model the way the intent skill is: it is
// started by `/spirits-apply`, never chosen, and a file of the same name in the user's own tree would be
// loaded ahead of it — which is the case the chunk launch refuses.
test("sprt-opsx-apply is written with the other skills and hidden from the model-facing list", async () => {
	const agentDir = await makeAgentDir();
	const handlers = captureResourcesHandlers(agentDir, { env: {}, version: "9.9.9" });
	expect(handlers).toHaveLength(1);
	const result = await handlers[0]?.();
	expect(result).toEqual({ skillPaths: [bundledSkillsVersionDir(agentDir, "9.9.9")] });
	expect(await exists(path.join(bundledSkillsVersionDir(agentDir, "9.9.9"), APPLY_SKILL_NAME, "SKILL.md"))).toBe(true);

	const loaded = loadSkills({
		cwd: agentDir,
		agentDir,
		skillPaths: [bundledSkillsVersionDir(agentDir, "9.9.9")],
		includeDefaults: false,
	});
	const skill = loaded.skills.find((candidate) => candidate.name === APPLY_SKILL_NAME);
	expect(skill).toBeDefined();
	expect(skill?.disableModelInvocation).toBe(true);
	expect(formatSkillsForPrompt(loaded.skills)).not.toContain(APPLY_SKILL_NAME);
});

// The switch is the whole disable path: with the tree never written, `getCommands()` holds no entry whose
// file sits under it, and `/spirits-apply` refuses rather than sending a chunk nobody can run.
test("SPIRITS_BUNDLED_SKILLS=0 leaves the chunk skill out of the written tree", async () => {
	const agentDir = await makeAgentDir();
	const handlers = captureResourcesHandlers(agentDir, { env: { SPIRITS_BUNDLED_SKILLS: "0" }, version: "9.9.9" });
	expect(handlers).toHaveLength(1);
	expect(await handlers[0]?.()).toEqual({});
	expect(await exists(bundledSkillsDir(agentDir))).toBe(false);
});

// The four headings, the two report forms, and the two readings the rest of the design rests on: the body
// arrives as a section, and a box is checked only for a task whose verification actually ran.
test("sprt-opsx-apply body carries the handed-over body, the verification gate, and both report forms", () => {
	const body = skillBody(APPLY_SKILL_NAME);
	expect(body).toContain("are already in the system prompt");
	expect(body).toContain("Read only the code you need");
	expect(body).toContain("only when its verification passed");
	for (const heading of APPLY_SUMMARY_HEADINGS) expect(body).toContain(`### ${heading}`);
	// The group, not the whole file, is the unit: no other group's box may be touched.
	expect(body).toContain("tasks of any other group");
	// The forms the skill shows are the ones the loop reads, whichever side is reworded next.
	expect(body.split("\n").some((line) => APPLY_BLOCKED_DEPENDENCY.test(line))).toBe(true);
	expect(body.split("\n").some((line) => !APPLY_BLOCKED_DEPENDENCY.test(line) && APPLY_BLOCKED_REASON.test(line))).toBe(true);
});

// spec `spirits-apply` / 仕様と範囲を変える作業では止まる.
test("sprt-opsx-apply body stops a task rather than widening the scope or narrowing the spec", () => {
	const stops = section(skillBody(APPLY_SKILL_NAME), "## When to stop a task", "## Final message");
	expect(stops).toContain("work beyond what the specs and tasks describe");
	expect(stops).toContain("drop, narrow, defer, or make an exception");
	expect(stops).toContain("the design does not work as written");
	// What the documents leave open is the model's own call, so a stop is not the answer to every choice.
	expect(stops).toContain("is yours to make");
});
