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
	"The count is the total number of body lines of the four items other than `## Original Request`, excluding heading lines and blank lines, and the limit is 60 lines.";

// spec `sprt-opsx-review-change` and `sprt-opsx-verify-deep` / 範囲の基準と判定に数えない指摘.
const SCOPE_BASELINE_SENTENCE =
	"The scope baseline for findings is the target change's `intent.md` when it has one, and otherwise the proposal's Why and What Changes";
/** The column that keeps findings out of the verdict, named the same way in both skills. */
const NON_COUNTING_HEADING = "Findings Not Counted";
/** The four kinds both skills may pick for a finding that needs a judgement. */
const SEVERITY_SENTENCE =
	"A breakage that happens in ordinary use, or in a scenario the change states in specs, design, and tasks. Wording that would lose or corrupt a spec at archive time. A weakened test or convention check. A security problem.";
/** spec `output-language` / 同梱スキルの本文の言語の規則: one sentence, in all five bundled skills. */
const BODY_LANGUAGE_SENTENCE =
	"Write the text under every heading you produce in the language named by the `spirits_output_language` section when the system prompt carries one, and in the language of the change's documents otherwise (`intent.md` in the language of the original request).";
/** The shape of every recommendation and option list. */
const RECOMMENDATION_SENTENCE =
	"show the smallest fix that removes the defect first, always include `Out of scope` among the options, and state in one sentence what would remain as behaviour, scope, and leftover duplication if it is taken";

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

// spec `opsx-intent` / 同梱スキルの配布, 意図ファイルの内容, 意図ファイルの行数上限,
// 完了基準から実行不能な確認を除外する.
test("sprt-opsx-intent is hidden from the model-facing skill list and keeps a short body", async () => {
	const content =
		createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-intent")?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.2"');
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
	for (const phrase of ["Original Request", "Anchor", "In scope", "Out of scope", "Completion Criteria", "Open Questions"]) {
		expect(body).toContain(phrase);
	}
	// The limit counts the four items, never the request text.
	expect(body).toContain(LINE_LIMIT_SENTENCE);
	expect(body.split("\n").length).toBeLessThanOrEqual(80);
	// Checks the apply run cannot execute stay out of `In scope` and `Completion Criteria`,
	// with the original request's explicit ask as the only exception.
	const scope = section(body, "### In and Out of Scope", "### Completion Criteria");
	const criteria = section(body, "### Completion Criteria", "### Open Questions");
	for (const text of [scope, criteria]) {
		expect(text).toContain("Do not put a check that the apply run cannot execute");
		expect(text).toContain("another host, a new container or VM, a real browser, a person's action, or the result of a later stage (review, deep verification, archive, release)");
		expect(text).toContain("The only exception is a check the original request explicitly asks for");
	}
	expect(scope).toContain("repository commands or scripts can set up inside the apply run");
	expect(scope).toContain("the artifacts say can be executed");
});

test("the three intent-aware skills share one line-count rule", () => {
	for (const name of ["sprt-opsx-intent", "sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		expect(skillBody(name)).toContain(LINE_LIMIT_SENTENCE);
	}
});

// spec `output-language` / 同梱スキルの本文の言語の規則: the output language section, when present, wins
// over the change's documents, and the apply skill's older single-clause sentence is gone.
test("the five bundled skills state one body language rule", () => {
	for (const name of [
		"sprt-architecture-guards",
		"sprt-opsx-intent",
		APPLY_SKILL_NAME,
		"sprt-opsx-review-change",
		"sprt-opsx-verify-deep",
	]) {
		expect(skillBody(name)).toContain(BODY_LANGUAGE_SENTENCE);
	}
	expect(skillBody(APPLY_SKILL_NAME)).not.toContain(
		"Write the text under them in the language of the change's documents.",
	);
});

test("the review skills separate out-of-scope requests from the candidates", () => {
	for (const name of ["sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		const body = skillBody(name);
		expect(body).toContain("intent.md");
		expect(body).toContain("a next candidate");
		expect(body).toContain("`Out of scope`");
		expect(body).toContain("out of scope");
	}
	expect(skillBody("sprt-opsx-review-change")).toContain("needs decision");
	expect(skillBody("sprt-opsx-verify-deep")).toContain("WARNING");
});

// spec `sprt-opsx-review-change` / 範囲の基準と判定に数えない指摘, Blocker の認定範囲, 推奨と選択肢の形,
// モデルへの指示で実現するシナリオに自動テストを求めない.
test("sprt-opsx-review-change body carries the scope baseline and the severity gate", () => {
	const body = skillBody("sprt-opsx-review-change");
	expect(body).toContain(SCOPE_BASELINE_SENTENCE);
	expect(body).toContain(SEVERITY_SENTENCE);
	// The fifth Blocker kind is the seam without a decision record.
	expect(body).toContain("A seam with no design Decision.");
	expect(body).toContain("F2's missing Decision");
	expect(body).toContain("C4 (limited to a question that could change the behaviour of a scenario the change states)");
	expect(body).toContain(NON_COUNTING_HEADING);
	expect(body).toContain("`Out of scope`");
	expect(body).toContain("Keep in-scope findings out of that column");
	expect(body).toContain("(the stop condition wins)");
	expect(body).toContain("reference");
	expect(body).toContain(RECOMMENDATION_SENTENCE);
	// D2: prompt-implemented scenarios are verified by the body's rule alone; live observation is optional.
	const d2 = section(body, "- **D2**", "\n- **D3**");
	expect(d2).toContain("do not raise a finding that asks for an added automated test");
	expect(d2).toContain("Accept the body's rule as the verification");
	expect(d2).toContain("a live observation may be added as evidence when present, but do not require it");
	// Executability inside the apply run is judged from the artifacts' wording alone, as Major / mechanical,
	// with one fixed replacement / Workflow follow-up fix direction.
	expect(d2).toContain("Judge executability from the wording of the artifacts alone");
	expect(d2).toContain("do not add a command that probes the environment");
	expect(d2).toContain("another host, a new container or VM, a real browser, a person's action, or the result of a later stage (review, deep verification, archive, release)");
	expect(d2).toContain("repository commands or scripts can set up inside the apply run");
	expect(d2).toContain("the artifacts say can be executed");
	expect(d2).toContain("as a `Major` finding with ruling `mechanical`, never as a Q");
	expect(d2).toContain("replace it with a verification of the same behaviour that the apply run can execute");
	expect(d2).toContain("without checkboxes under `## Workflow follow-up` at the end of `tasks.md` as unconfirmed facts");
	// The report template carries the column and its empty case, scoped to the output-format section
	// so deleting the heading there still fails (d-verify1 W-1).
	const template = section(body, "## 3. Output Format", "\n## 4. Constraints");
	expect(template).toContain(`\n## ${NON_COUNTING_HEADING}\n`);
	expect(template).toContain("When there are none, say so");
	// A proposal item the intent does not reach is decided out of scope, not asked (Deciding Rules 5), and
	// the way to keep it is to widen the intent first; the old wording is gone (d-verify1 C-1).
	const intent = section(body, "## Comparison with the Intent File", "\n## 0. Pre-collection");
	expect(intent).toContain("rule it out of scope (dropped from proposal, specs, design, and tasks) under rule 5 of the `Deciding Rules`, and make the ruling mechanical");
	expect(intent).toContain("fixes `intent.md` in intent.html and reviews again");
	expect(intent).not.toContain("the user adds to the original-request section and reviews again");
	expect(intent).toContain("scope baseline");
	expect(body).not.toContain("drop it from this round");
	// The verdict section itself refuses the column, so keeping the heading while flipping the count
	// back on still fails (d-verify2 W-1).
	const verdict = section(body, "### Implementation Start Decision", "\n## 3. Output Format");
	expect(verdict).toContain(`Do not count \`${NON_COUNTING_HEADING}\` in the Blocker count`);
	expect(verdict).toContain("do not count this column as an unanswered `needs decision`");
});

// spec `opsx-review-html` / 利用者の判断事項の選択肢の形: the page reads one option per numbered line,
// so the skill has to write them that way. The version bump rides with it — the frontmatter is the only
// place the shipped skill's revision is recorded.
test("sprt-opsx-review-change keeps the choice form to one numbered line each", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-review-change");
	expect(skill).toBeDefined();
	const content = skill!.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.12"');

	const template = section(skillBody("sprt-opsx-review-change"), "## User Decisions", "## Viewpoint Check");
	// The shape the parser splits on, named in full.
	expect(template).toContain("1. <option name>: <description>");
	// The two rules that were already there stay, and nothing else about the section moved.
	expect(template).toContain("Write the smallest fix that removes the defect first");
	expect(template).toContain("always include `Out of scope`");
	expect(template).toContain("- Facts:");
	expect(template).toContain("- Recommendation:");

	const fixInstructions = section(skillBody("sprt-opsx-review-change"), "## Fix Instructions", "\n```");
	expect(fixInstructions).toContain("\n/opsx-update <name>\n");
	expect(fixInstructions).toContain("Do not put a `needs decision` finding among the items to fix");
	expect(fixInstructions).toContain("leave an item with no answer unreflected");
	expect(fixInstructions).toContain("Do not run git operations, openspec archive, or openspec sync");
});

// spec `sprt-opsx-review-change` / タスクの順序の確認, 修正指示でのタスクの順序の制限: the review finds an
// order that cannot run top to bottom, and its own fix text must not create one.
test("sprt-opsx-review-change keeps tasks in dependency order", () => {
	const body = skillBody("sprt-opsx-review-change");
	const d6 = section(body, "- **D6**", "\n- **D7**");
	expect(d6).toContain("within each `## N.` group and across groups");
	expect(d6).toContain("something a later task creates");
	expect(d6).toContain("do not raise a dependency the wording does not show");
	expect(d6).toContain("task labels ascend in file order");
	expect(d6).toContain("name only earlier groups");
	expect(d6).toContain("`Major` finding");
	expect(d6).toContain("make the ruling mechanical, and do not make it a Q");

	// A fix is what usually breaks the order, so the later pass looks at the whole file again.
	expect(section(body, "## Review Phases", "\n## ")).toContain("run D6 over the whole file again");

	const fix = section(body, "## Fix Instructions", "\n```");
	expect(fix).toContain("except `## Task order`, which every text carries");
	expect(fix).toContain("write its place in the item");
	expect(fix).toContain("Do not default to the last group or the end of the file");
	const order = section(fix, "\n## Task order\n", "\n## Not Fixing");
	expect(order).toContain("behind the tasks it depends on and before the tasks that depend on it");
	expect(order).toContain("update every reference to it");
	expect(order).toContain("Keep every checkbox state");
	expect(order).toContain("Move or renumber only the tasks an item names and the ones this order requires");
});

// spec `sprt-opsx-verify-deep` / 範囲の基準と判定に数えない指摘, CRITICAL の認定範囲,
// 再検証モードで判定に数える範囲, モデルへの指示で実現するシナリオに自動テストを求めない.
test("sprt-opsx-verify-deep body carries the scope baseline, the severity gate, and the re-verification range", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	expect(body).toContain(SCOPE_BASELINE_SENTENCE);
	expect(body).toContain(SEVERITY_SENTENCE);
	// The mechanical stop conditions stay CRITICAL, so the four kinds only narrow judged findings.
	expect(body).toContain("mechanical stop conditions");
	expect(body).toContain("a failure of `openspec validate <change> --strict`");
	expect(body).toContain("an out-of-spec change that alters behaviour");
	expect(body).toContain("unfinished task");
	expect(body).toContain(NON_COUNTING_HEADING);
	expect(body).toContain("Keep in-scope findings out of this column");
	expect(body).toContain("(the stop condition wins)");
	expect(body).toContain("reference");
	expect(body).toContain(RECOMMENDATION_SENTENCE);
	// The stop conditions stay CRITICAL inside their own block (d-verify1 W-1).
	const stops = section(body, "**Mechanical stop conditions**", "**CRITICAL**");
	expect(stops).toContain("a failure of `openspec validate <change> --strict`");
	expect(stops).toContain("a test failure, a `must` convention check failure");
	expect(stops).toContain("CRITICAL");
	// Re-verification counts the listed range and recomputes the verdict from this run.
	expect(body).toContain("this run's totals");
	expect(body).toContain("the diff's base cannot be taken");
	expect(body).toContain("the previous report's verification target carries no HEAD");
	expect(body).toContain("Do not raise a finding that asks for an added automated test");
	expect(body).toContain("Accept the body's rule as the verification");
	expect(body).toContain("a live observation on the real system may be added as evidence when present, but do not require it");
	expect(body).toContain("Out of reverification scope");
	// Model-instruction scenarios are accepted on the body's rule alone in B-2, B-3, and the report totals.
	const b2 = section(body, "### B-2", "### B-3");
	expect(b2).toContain("accept the body's rule as the behavior evidence");
	expect(b2).toContain("but do not require it, an implementation code path, or a test result");
	const b3 = section(body, "### B-3", "### B-4");
	expect(b3).toContain("Accept the body's rule as the verification");
	expect(b3).toContain("a live observation on the real system may be added as evidence when present, but do not require it");
	const totals = section(body, "## Output Format", "\n## Saving the Report");
	expect(totals).toContain("count the body's rule into the behaviour confirmation");
	expect(totals).toContain("a live observation on the real system is optional");
	// The report template carries the column heading, scoped to the output-format section.
	const template = section(body, "## Output Format", "\n## Saving the Report");
	expect(template).toContain(`\n### ${NON_COUNTING_HEADING}\n`);
	expect(template).toContain("When there are none, say so");
	// Cross-cutting views keep the failure path, not a severity (d-verify1 W-2, task 2.3).
	expect(section(body, "### B-5", "### B-6")).not.toContain("CRITICAL");
	expect(section(body, "4. **Measure duplication**", "5. **Compare with the conventions**")).not.toContain("CRITICAL");
	// No view fixes or raises a severity on its own either (d-verify2 C-1, task 2.3).
	expect(section(body, "### B-2", "### B-3")).not.toContain("stays WARNING");
	expect(section(body, "4. **Measure duplication**", "5. **Compare with the conventions**")).not.toContain("raise the severity");
	// The verdict counts only CRITICAL, SPEC, and WARNING, never the column (d-verify2 W-1).
	const verdict = section(body, "## Verdict", "\n## Output Format");
	expect(verdict).toContain(`Do not count the \`${NON_COUNTING_HEADING}\` items in the CRITICAL, SPEC, and WARNING totals`);
	// Re-verification keeps a mechanical stop condition in the verdict, in the preamble and in step 6
	// (d-verify2 S-1).
	const reverify = section(body, "## Reverification Mode", "\n## Severity");
	expect(reverify).toContain('Apply the same a〜c severity judgement of "Unrunnable remaining checks"');
	expect(reverify).toContain("mechanical stop condition");
	expect(reverify.split("in the verdict as CRITICAL").length - 1).toBeGreaterThanOrEqual(2);
	// A design follow-up is the recommendation for structure added to answer an earlier finding.
	const grew = section(body, "An indirection layer, condition, or exception added in answer to a previous", "\n\n**WARNING**");
	expect(grew).toContain("design addition");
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
		section(skillBody(name), "## Deciding Rules", "\n## "),
	);
	expect(review).toBe(deep ?? "");
	const shared = review ?? "";
	expect(shared).toContain("without adding a mechanism");
	expect(shared).toContain("Do not narrow the promise for a security problem or for a problem that loses a file the user wrote");
	expect(shared).toContain("adds no new layer, seam, check, test, or setting");
	expect(shared).toContain("remove it when the scope baseline can be met without it");
	expect(shared).toContain("Leave the direction undecided and ask the user only when one of the following holds");
	expect(shared).toContain("It cannot be fixed without changing a `must` convention of the convention registry or its allowlist");
	expect(shared).toContain("write only the one smallest fix that was decided");
	expect(shared).toContain(RECOMMENDATION_SENTENCE);
	// The review's decision column points at the rules instead of listing every number, scope, or seam.
	const body = skillBody("sprt-opsx-review-change");
	const classes = section(body, "### Ruling Classes", "### Implementation Start Decision");
	expect(classes).toContain("from the `Deciding Rules`");
	expect(classes).not.toContain("decide the baseless numbers");
	expect(body).not.toContain("human design judgment");
});

// spec `sprt-opsx-review-change` / 前回レビュー結果の受け取り, 前回指摘の確認, 前回結果の有無でレビューを
// 2 相に分ける (add-numbered-review-reports, design D5・D7・D8・D9): the @file argument and its change-dir
// regular-file limit, the Phase 2 range, and the Previous Findings table with the three confirmation values.
test("sprt-opsx-review-change carries the previous-report argument, the two phases, and Previous Findings", () => {
	const body = skillBody("sprt-opsx-review-change");
	// The argument form names @file and the instruction next to the change name.
	expect(body).toContain("<change> [@<file>] [<instruction>]");
	// 前回レビュー結果の受け取り / D5: only a readable regular file inside the target change's directory,
	// an expanded body only with the original path identified, and every failed check means no previous result.
	const previous = section(body, "## Previous Review Result", "\n## ");
	expect(previous).toContain("readable regular file inside the target change's directory");
	expect(previous).toContain("expand");
	expect(previous).toContain("cannot be identified");
	expect(previous).toContain("treat the previous review result as absent");
	// 2 相 / D9: Phase 2 is the three items, the changed artifacts are the planning artifacts newer than the
	// previous report with an all-planning-artifacts fallback, and Phase 1 keeps the full-file reading.
	const phases = section(body, "## Review Phases", "\n## ");
	expect(phases).toContain('openspec validate "<name>" --strict');
	expect(phases).toContain("newer than the previous `reviewN.md`");
	expect(phases).toContain("never changed artifacts");
	expect(phases).toContain("take every planning artifact instead");
	expect(phases).toContain('every file under the change" reading is Phase 1\'s');
	expect(phases).toContain("never move a found defect into that column");
	// 前回指摘の確認 / D7・D8: the table, the three confirmation values, the no-previous-result refusal,
	// and the carry-over of an unresolved finding with its previous ruling and Q.
	const template = section(body, "## 3. Output Format", "\n## 4. Constraints");
	const findings = section(template, "## Previous Findings", "## Seams");
	expect(findings).toContain("解消");
	expect(findings).toContain("一部解消");
	expect(findings).toContain("未解消");
	expect(findings).toContain("| ID | One-line summary | Confirmation |");
	expect(findings).toContain("Never place it when there is none");
	expect(findings).toContain("do not open a new R-n");
	expect(findings).toContain("`- Ruling:`");
});

// spec `sprt-opsx-verify-deep` / 検証レポートの出力, 検証レポートを証拠の読み取りに含めない.
test("sprt-opsx-verify-deep body carries the save route and the report exclusion", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-verify-deep");
	expect(skill).toBeDefined();
	const body = skill!.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	// The save route, named.
	expect(body).toContain("spirits_verify_report_save");
	// The fallback for targets without the tool.
	expect(body).toContain("the save route is not enabled");
	expect(body).toContain("end by outputting the body as before");
	// The read-only exception is the new report only, and the Phase A exclusion names both series.
	expect(body).toContain("the read-only exception is creating the new report only");
	expect(body).toContain("verify<N>.md");
	expect(body).toContain("d-verify<N>.md");
	// spec / 検証レポートの出力, シナリオ「対象未固定で拒否されたら開き直しを案内する」: the skill cannot
	// pin its target from an answer, so a refusal ends by naming the reopening (d-verify3 W-2).
	expect(body).toContain("reopen with the change name as the first argument");
	expect(body).toContain("/skill:sprt-opsx-verify-deep <change>");
	// The model-invocation gate is unchanged.
	expect(body).toContain("disable-model-invocation: true");
});

// spec `sprt-opsx-verify-deep` / 判定と未検証にかかわらずレポートを保存する, 保存手段がある環境では検証を
// 開いた行から変更名を取る, 基点からある不一致を判定に数えない, テストの実行と失敗の記録, 判定と archive 可否.
test("sprt-opsx-verify-deep body carries the save-always rule, the unverified verdict, the existing-mismatch column, and the opening check", () => {
	const skill = createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-verify-deep");
	const content = skill?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.22"');
	const body = skillBody("sprt-opsx-verify-deep");
	// No stray Chinese wording.
	expect(body).not.toContain("归档");
	expect(body).not.toContain("新的");
	// Every report with a verdict is saved; only a refusal or spirits' own auto-save skips it, and a
	// refusal is not retried.
	const save = section(body, "## Saving the Report", "\n## ");
	expect(save).toContain("a completed verification's report");
	expect(save).toContain("only when spirits auto-saved it at that run's end");
	expect(save).toContain("do not retry");
	// spec `sprt-opsx-verify-deep` / 判定と未検証にかかわらずレポートを保存する (added by
	// always-save-deep-verify-report): the obligation is stated unconditionally, and the auto-save is
	// explained with the rule not to write it twice.
	expect(save).toContain("Saving is part of verification; the verdict does not decide whether to save");
	expect(save).toContain("auto-saves a report this skill did not save at the run's end (`agent_end`)");
	expect(save).toContain("not so in the default `/opsx-verify`");
	expect(save).toContain("do not hand the same body to `spirits_verify_report_save` again");
	expect(save).toContain("next number");
	expect(save).toContain("Do not report an auto-saved verification as unsaved or unfinished");
	// The branch that replaced "output the body whenever the tool refused": a body reaches the screen
	// only when a save was refused or failed, and an interrupted or empty run saves on in the window
	// that stayed open.
	expect(save).toContain("only when the save was refused, or when it failed");
	expect(save).toContain("When the auto-save succeeded, show nothing");
	// design Decision 15 and 17: a run that did not finish has its answer filed too, with how it ended carried
	// by the notice alone, and only an empty run writes nothing. The window stays open, so a later run can add
	// a report, and the host's verdict (not the abort flag) is what says "did not finish".
	expect(save).toContain("The answer of a run that did not finish is auto-saved too");
	expect(save).toContain("this version is not completed");
	expect(save).toContain("An empty answer writes nothing");
	expect(save).toContain("The verification window has not closed");
	// The change directory is not the last word: the state directory takes the report and the notice
	// names that path, and only a double failure is reported as unsaved.
	expect(save).toContain("~/.spirits/agent/verify-reports/<change name>/");
	expect(save).toContain("outside the change");
	// d-verify2 W-1 / W-3 (design Decision 16): a stopped run marks its verification as waiting for the
	// continuation, so the completed report of a "続けて" reaches the disk, and the write's only loss is a
	// process that dies inside it.
	expect(save).toContain("waiting for the continuation");
	expect(save).toContain("auto-saved as the next number");
	expect(save).toContain("When that run also did not finish, the mark stays");
	// d-verify3 W-2: the mark hangs on "the run did not finish", told by the host's verdict, and the
	// Ctrl-C path whose automatic retries were exhausted is named in it.
	expect(save).toContain("\"Did not finish\" is decided by the host's verdict");
	expect(save).toContain("`agent_settled` does not read as interrupted");
	expect(save).toContain("a later run's failure does not raise the mark");
	// fix-deep-verify-report-window: the continuation auto-save carries the completed-report condition
	// (a `### Verdict` heading outside code fences), a completed save closes the deep verification, and
	// the mark is taken over by any start whose branch's newest record is waiting, not `/reload` only.
	expect(save).toContain("only when it is a **completed report**");
	expect(save).toContain("`### Verdict` heading outside code fences");
	expect(save).toContain("the deep verification closes");
	expect(save).toContain("Saving again means reopening the verification");
	expect(save).toContain("The mark is not tied to `/reload`");
	expect(save).toContain("whatever started the session");
	expect(save).toContain("only a completed report will be saved");
	// The announcement of a restored mark rides the input that continues: a notify spoken while the TUI
	// rebuilds its chat at session start is never drawn (`evidence/tmux/ctrlc3.json` s2).
	expect(save).toContain("comes out at the continuation input");
	// C-1: the mark is lowered and recorded by another workflow and a tree move only. What a session start
	// discards is the window's memory, and the branch's record carries the waiting across it.
	expect(save).toContain("The mark is lowered and recorded on an input that starts another workflow and on a tree move");
	expect(save).toContain("Only when the process dies in the middle of the write does no report remain");
	expect(save).toContain("Only when neither destination cannot be written");
	// A failed save is not retried by the model, because spirits files that body at the run's end.
	expect(save).toContain("spirits saves that body at the run's end");
	expect(save).toContain("end by outputting the body as before");
	// spec `sprt-opsx-verify-deep` / レポートを先に保存し保存済み本文をモード分担で表示する: the save
	// comes first, the screen report is the saved body shown by the mode split, and the full text is
	// not re-output; a failure reports the reason unsaved, and the un-pinned refusal leaves the body.
	expect(save).toContain("save first");
	expect(save).toContain("mode split");
	expect(save).toContain("not re-output");
	expect(save).toContain("report the saved path the tool returned and the verdict");
	expect(save).toContain("do not report saved or verification complete");
	expect(save).toContain("output the report body to keep it");
	// spec / 保存手段がある環境では検証を開いた行から変更名を取る: the omitted name auto-selects a
	// single change, asks among several, is never inferred from the conversation, a flag-only first
	// argument is a name omission, and an unresolvable target stops without another candidate.
	const phaseA = section(body, "## Phase A", "\n## Phase B");
	expect(phaseA).toContain("first argument");
	expect(phaseA).toContain("exact match");
	expect(phaseA).toContain("does not decide the verification target");
	expect(phaseA).toContain("automatic selection");
	expect(phaseA).toContain("show the candidates and ask which one to verify");
	expect(phaseA).toContain("Do not infer the target from the conversation");
	expect(phaseA).toContain("treated as a name omission");
	expect(phaseA).toContain("do not switch to another candidate");
	// The input section carries the same rules for the omitted name and the fallback environments.
	expect(body).toContain("with one active change select it automatically and start verifying without asking");
	expect(body).toContain("In environments where the save route is not enabled, estimate from the conversation when omitted, as before");
	// Unrunnable checks are unverified; a log counts only with a matching fingerprint.
	const testRun = section(body, "### B-1", "### B-2");
	expect(testRun).toContain("unverified");
	expect(testRun).toContain("suite-run.log");
	expect(testRun).toContain("git rev-parse HEAD");
	expect(testRun).toContain("do not use past run results");
	// The target change's tasks.md leaves the fingerprint on both sides, so a record written there after
	// the run does not expire the log; other changes' tasks.md still count.
	expect(testRun).toContain('change=<change>; { git rev-parse HEAD; git diff HEAD --binary -- ":(exclude)openspec/changes/$change/tasks.md";');
	expect(testRun).toContain('| grep -zvxF "openspec/changes/$change/tasks.md" |');
	expect(testRun).toContain("write the change name decided in Phase A step 1 as it is");
	expect(testRun).toContain("writing a record or a check into `tasks.md` after the test run would expire the fingerprint");
	expect(testRun).toContain("Other changes' `tasks.md` and other files are included as before");
	const verdict = section(body, "## Verdict", "\n## Output Format");
	expect(verdict).toContain("**UNVERIFIED**");
	expect(verdict).toContain("no CRITICAL, SPEC, or unverified");
	expect(verdict).toContain("While an unverified item remains, use neither");
	const template = section(body, "## Output Format", "\n## Saving the Report");
	expect(template).toContain("\n### Unverified Items\n");
	expect(template).toContain("UNVERIFIED");
	expect(template).toContain("Pre-existing mismatch");
	// The existing mismatch is its own reason, and only a mechanical stop condition overrides it.
	const severity = section(body, "## Severity", "\n## Verdict");
	expect(severity).toContain("**Pre-existing mismatch**");
	expect(severity).toContain("Count it as CRITICAL only when it hits a mechanical stop condition");
	expect(severity).toContain("cannot confirm even one of them");
});

// spec `sprt-opsx-verify-deep` / タスクの完了確認, 機械的な停止条件, SPEC の認定範囲,
// CRITICAL の満たされていない条件, 修正指示と次の手順.
test("sprt-opsx-verify-deep body narrows the stop conditions and carries the fix instructions", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	// A workflow task leaves the stop condition only when its text names the skill or the workflow step.
	expect(section(body, "### B-6", "### B-7")).toContain('matching "Workflow work"');
	expect(section(body, "### B-6", "### B-7")).toContain('The a〜c judgement applies to both `[ ]` and `[x]` checks');
	expect(section(body, "**Mechanical stop conditions**", "**CRITICAL**")).toContain('excepting the tasks matching "Workflow work" below');
	expect(section(body, "**Mechanical stop conditions**", "**CRITICAL**")).toContain('and the remaining checks matching "Unrunnable remaining checks" below');
	const severity = section(body, "## Severity", "\n## Verdict");
	const workflow = section(severity, "**Workflow work**", "**`[needs confirmation]`**");
	expect(workflow).toContain("running this deep verification itself");
	expect(workflow).toContain("archive, sync, or syncing into this specification");
	expect(workflow).toContain("names this skill (`sprt-opsx-verify-deep`), deep verify, archive, or sync");
	expect(workflow).toContain("stays CRITICAL as before");
	expect(section(severity, "**Findings Not Counted**", "**Pre-existing mismatch**")).toContain(
		"Next candidates, Rare composition, Pre-existing mismatch, Workflow work",
	);
	// SPEC keeps only what needs a human; a stale document is a WARNING fixed in the document alone.
	const spec = section(severity, "**SPEC**", "**Findings Not Counted**");
	expect(spec).toContain("Make only the following SPEC");
	expect(spec).toContain("under `openspec/changes/<change>/specs/`");
	expect(spec).not.toContain("contradictions across spec, design, and tasks");
	const warning = section(severity, "**WARNING**", "**SUGGESTION**");
	expect(warning).toContain("A stale statement in design, tasks, proposal, or `intent.md`, a reference to a name that does not exist, a contradiction (write the fix target as `Documents only`)");
	expect(warning).toContain("Documents only");
	// A CRITICAL names the unmet condition, and its recommendation starts from that condition.
	const template = section(body, "## Output Format", "\n## Saving the Report");
	const critical = section(template, "#### CRITICAL", "#### WARNING");
	expect(critical).toContain("Unmet condition: <which comparison, state, or premise is missing, in one sentence>");
	expect(critical).toContain("the one smallest fix that meets the unmet condition");
	expect(body).toContain('The smallest fix written in a CRITICAL\'s recommendation is the one that meets the "Unmet condition"');
	expect(template).toContain("Workflow work, Out of reverification scope");
	// A SPEC the rules settle is decided and fixed; only a SPEC in the four asking cases blocks.
	expect(spec).toContain("A SPEC a rule decided is `decided` and goes into the fix instructions");
	const verdict = section(body, "## Verdict", "\n## Output Format");
	expect(verdict).toContain("**FAIL**: at least one CRITICAL, or at least one `decided` SPEC");
	expect(verdict).toContain("**BLOCKED**: at least one `needs user decision` SPEC");
	// The fix instructions follow the next steps and are one text the apply input takes as it is.
	const nextSteps = section(template, "### Next Steps", "### Fix Instructions");
	expect(nextSteps).toContain("FAIL: fix only the fix-instruction items with apply, and run it in reverification mode");
	expect(nextSteps).toContain("PASS WITH WARNINGS: may go to archive. After fixing the `Documents only` WARNINGs, you may go to archive without reverification");
	const fixes = section(template, "### Fix Instructions", "```");
	expect(fixes).toContain("The items to fix are CRITICAL, the `decided` SPEC, and the WARNING whose fix target is `Documents only`");
	expect(fixes).toContain("Do not fix the WARNINGs that change behaviour, SUGGESTION, and `Findings Not Counted`; list only their IDs under `Not Fixing`");
	expect(fixes).toContain("\n/skill:openspec-apply-change <change>\n");
	expect(fixes).toContain("leave an item with no answer unfixed");
	expect(fixes).toContain("Do not run git operations, openspec archive, or openspec sync");
	expect(fixes).toContain("write the move to `## Workflow follow-up` with what was confirmed and what remains unconfirmed, and include the correction of the stale statement in `design.md` in the same WARNING when it states the same check; never instruct executing that check in `Fix Instructions` and never change `intent.md`");
	expect(fixes).toContain("never instruct executing that check in `Fix Instructions`");
	expect(fixes).not.toContain("a SPEC the user already decided");
	// A task whose only remaining checks cannot run in this environment is a `Documents only` WARNING,
	// with Workflow follow-up as the one fix direction and no request to execute the check.
	const unrunnable = section(severity, "**Unrunnable remaining checks**", "\n## Verdict");
	expect(unrunnable).toContain("neither CRITICAL nor unverified");
	expect(unrunnable).toContain("whatever its checkbox is (`[ ]` or `[x]`)");
	expect(unrunnable).toContain("The implementation is found, and the behaviour of the related delta specs' requirements and scenarios is confirmed in B-2 and B-3");
	expect(unrunnable).toContain("shown by this run's commands and their results, or by the task's wording that it waits for a later stage");
	expect(unrunnable).toContain("Merely being unexecuted, or saying another environment is needed, does not satisfy b");
	expect(unrunnable).toContain("It is not a check of `openspec validate <change> --strict`, the whole test suite, or a `must` convention");
	expect(unrunnable).toContain("keep the task CRITICAL as before and do not prefer the WARNING");
	expect(unrunnable).toContain("move that check without checkboxes under `## Workflow follow-up` at the end of `tasks.md`");
	expect(unrunnable).toContain("writing both what was confirmed and what remains unconfirmed");
	expect(unrunnable).toContain("when the whole task is only that check, move the line itself");
	expect(unrunnable).toContain("Never instruct executing that check in `Fix Instructions`");
	expect(unrunnable).toContain("Apply the same a〜c severity judgement when re-judging previous findings in reverification mode");
	expect(unrunnable).toContain("do not change `intent.md` and do not ask the user");
	expect(unrunnable).toContain("a stale statement in design is corrected by the same `Documents only` WARNING");
	expect(unrunnable).toContain("task 3.1's five live observations");
	expect(unrunnable).toContain("task 2.2's new rootless Podman measurement");
});

// spec `parallelize-review-viewpoints` / 2 つのスキル: the shared rules for parallel read-only children.
const PARALLEL_COMMON_PHRASES = [
	"Use this route only when the `tsrepl` tool description includes guidance for `parallel` (`parallel: true`)",
	"When that guidance is absent, one reviewer reads every viewpoint as before",
	"in a single `tsrepl` cell with `Promise.allSettled` and `rlm(prompt, { parallel: true, maxDepth: 1 })`",
	"the absolute path of this `SKILL.md`",
	"the names of the sections it reads",
	"the change's location",
	"the scope-baseline files",
	"Do not copy the viewpoint's body text into the prompt",
	"Forbid each child from creating or changing files, running tests, or reporting on viewpoints outside its assignment",
	"the location, a one-sentence problem, the evidence, and the confidence level",
	'for a viewpoint with no problem it returns "no problem"',
	"Do not ask children for severity, finding IDs, or fix instructions",
	"The parent opens the evidence for every child finding itself before adopting it",
	"The parent alone deduplicates, assigns severity, decides the verdict, and writes the report",
	"the parent reads that viewpoint itself and does not relaunch the child",
];

test("the two review skills share the parallel read-only child rules", () => {
	for (const name of ["sprt-opsx-review-change", "sprt-opsx-verify-deep"]) {
		const parallel = section(skillBody(name), "\n## Parallel Read-Only Viewpoints\n", "\n## ");
		for (const phrase of PARALLEL_COMMON_PHRASES) {
			expect(parallel).toContain(phrase);
		}
	}
});

// spec `parallelize-review-viewpoints` / Phase 1 の観点の並列分担: only Phase 1 is split into three children.
test("sprt-opsx-review-change splits only Phase 1 into three read-only children", () => {
	const content =
		createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-review-change")?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.12"');
	const body = skillBody("sprt-opsx-review-change");
	expect(section(body, "## Review Phases", "\n## ")).toContain("`## Parallel Read-Only Viewpoints`");
	const split = section(body, "### Phase 1 Split", "\n## ");
	for (const phrase of [
		"In Phase 1",
		'"A・B"',
		'"C・D"',
		'"F"',
		"Pre-collection",
		"E",
		"`Comparison with the Intent File`",
		"Phase 2 does not change",
	]) {
		expect(split).toContain(phrase);
	}
});

// spec `parallelize-review-viewpoints` / 通常モードの観点の並列分担: only normal mode is split into three children.
test("sprt-opsx-verify-deep splits only normal mode into three read-only children", () => {
	const content =
		createBundledSkills().find((candidate) => candidate.name === "sprt-opsx-verify-deep")?.files.find((file) => file.path === "SKILL.md")?.content ?? "";
	expect(content).toContain('version: "1.22"');
	const split = section(skillBody("sprt-opsx-verify-deep"), "### Normal-Mode Split", "\n## ");
	for (const phrase of [
		"In normal mode",
		'"B-2・B-3"',
		'"B-4・B-5"',
		'"B-7"',
		"Phase A, B-0, B-1, children, then the rest",
		"runs B-1's test suite once",
		"does not run tests while children are active",
		"`### Intent Comparison`",
		"B-6",
		"Phase C",
		"the verdict, and saving the report",
		"Do not let children read the verify1 or d-verify reports",
		'Pass the child for "B-7" the check results the parent obtained in B-1',
		"do not have it rerun tests or the duplication check",
		"Standalone execution without the parallel route and Reverification Mode are unchanged",
	]) {
		expect(split).toContain(phrase);
	}
});

// spec `sprt-opsx-verify-deep` / 再検証モードの失敗の型の節 (add-failure-patterns): a re-verification report
// always carries `### Failure Patterns`, one ` | `-separated four-field line per confirmed CRITICAL of the previous
// report, and the names list handed to a run is only for picking pattern names.
test("sprt-opsx-verify-deep carries the failure-pattern section in re-verification reports", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	// The template holds the section between the verify1 comparison and the next steps (deleting it or
	// moving it outside that pair fails the scoped lookups).
	const template = section(body, "## Output Format", "\n## Saving the Report");
	expect(section(template, "### Comparison with verify1", "### Next Steps")).toContain("\n### Failure Patterns\n");
	const reported = section(template, "### Failure Patterns", "### Next Steps");
	// Only confirmed CRITICALs: a wrong earlier finding and a change-specific one stay out, and `None`
	// is written when nothing applies.
	expect(reported).toContain("previous CRITICALs");
	expect(reported).toContain("was wrong");
	expect(reported).toContain("impossible in another change");
	expect(reported).toContain("None");
	// The four-field ` | ` line ending with the previous report ID; the store's change-name list and date
	// are filled in by the recording, so the report line never writes them.
	expect(reported).toContain("` | `");
	expect(reported).toContain("previous report ID");
	expect(reported).toContain("does not write the change-name list and the date");
	// Normal-mode reports never carry the section, in both places that say it.
	expect(reported).toContain("A normal-mode report does not carry this section");
	// The re-verification paragraph states the same rules, and the handed names list bounds only the
	// naming: an existing name is reused as-is, a new one only when nothing matches, and the list is
	// never evidence for a finding or a verdict (task 4.2).
	const reverify = section(body, "## Reverification Mode", "\n## Severity");
	expect(reverify).toContain("always carries the `### Failure Patterns` section");
	expect(reverify).toContain("resolved, unresolved, or worsened");
	expect(reverify).toContain("` | `");
	expect(reverify).toContain("the previous report's ID");
	expect(reverify).toContain("Do not write the change-name list and the date");
	expect(reverify).toContain("use that name as it is");
	expect(reverify).toContain("give a new name only when nothing matches");
	expect(reverify).toContain("Use that list only for picking this section's names, never as evidence for a finding or a verdict");
	expect(reverify).toContain("`None`");
	expect(reverify).toContain("A normal-mode report does not carry this section");
});

// spec `sprt-opsx-verify-deep` / 修正指示と次の手順, 修正指示の文の形, 再検証モードで判定に数える範囲
// (converge-deep-verify-fixes): the four rules live in the SKILL.md body — a CRITICAL item carries a
// regression test (with the fixed sentence kept and the exclusion), a CRITICAL unresolved or worsened
// twice gets the structural write-up with the input/path list as the regression-test target, a cause
// finding integrates into its CRITICAL, and an unverified check puts the suite-run.log creation with
// the Phase B-1 fingerprint command into `## When done`.
test("sprt-opsx-verify-deep body carries the converge-deep-verify-fixes rules", () => {
	const body = skillBody("sprt-opsx-verify-deep");
	// Rule 1 (修正指示と次の手順, 修正指示の文の形): the regression test rides the CRITICAL item, the
	// fixed sentence keeps the prohibition, the written test is a listed addition, and the exclusion
	// names the three cases with the reason only in the last one.
	const instructions = section(body, "### Fix Instructions", "\n```");
	expect(instructions).toContain("A CRITICAL item carries a regression test that fails before the fix and passes after it");
	expect(instructions).toContain("do not make any fix, refactor, or test addition not listed below");
	expect(instructions).toContain("a test written in an item is a listed addition, not covered by the prohibition");
	expect(instructions).toContain("skips a documents-only fix, a scenario realized by instructions to the model, and what an automated test cannot verify");
	expect(instructions).toContain("in the last case only, write the reason");
	// Rule 2 (再検証モードで判定に数える範囲): no per-counterexample fix for a CRITICAL unresolved or
	// worsened twice; the structure, the replacement, the behaviour to maintain, and the input/path list
	// are written, and the list is the regression-test target with the same exclusion.
	const reverify = section(body, "## Reverification Mode", "\n## Severity");
	expect(reverify).toContain("write no per-counterexample fix");
	expect(reverify).toContain("the structure of the cause, the replacement, the behaviour to maintain");
	expect(reverify).toContain("the list of the inputs and paths that can break the same condition");
	expect(reverify).toContain("make the list the target of regression tests");
	expect(reverify).toContain("The exclusion for test additions");
	// Rule 3 (再検証モードで判定に数える範囲): a new finding that is the cause of an unresolved CRITICAL
	// is integrated into that CRITICAL and counted in the verdict, never put out of reverification scope.
	expect(reverify).toContain("a new finding that is the cause of an unresolved CRITICAL");
	expect(reverify).toContain("do not put it out of reverification scope");
	expect(reverify).toContain("integrate it into that CRITICAL and count it in the verdict");
	// Rule 4 (修正指示の文の形): only an unverified check keeps the When done text, which runs the suite
	// after all other changes are finished, matches the fingerprint before and after, creates
	// suite-run.log with the fingerprint on its first line, then the command and its result.
	expect(instructions).toContain("when only an unverified check remains, make the text with the `## When done` part that creates `suite-run.log` and records the fingerprint");
	const whenDone = section(instructions, "## When done", "Do not run git operations, openspec archive, or openspec sync");
	expect(whenDone).toContain("run it after all other changes are finished");
	// The command's definition stays single-source at step B-1: the text expands the full command from there
	// at generation time, and only the reads inside that computation are exempt from the git prohibition.
	expect(whenDone).toContain("Expand the full fingerprint command from step B-1 at generation time");
	expect(whenDone).toContain("compute the Phase B-1 fingerprint before and after the run");
	expect(whenDone).toContain("change=<change>");
	expect(whenDone).toContain("Only the reads inside that computation are exempt from the git prohibition");
	expect(whenDone).toContain("every other git operation, openspec archive, and openspec sync stay prohibited");
	expect(whenDone).toContain("Only when both fingerprints match, create `suite-run.log` in the change's directory with the fingerprint on its first line, then the command and its result");
	// No duplicated command text (git rev-parse and the like stay in step B-1 only).
	expect(whenDone).not.toContain("git rev-parse");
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
		"Added abstraction",
		"Accumulated duplication",
		"CI",
		"review",
		"new seam",
		"registry",
		"outcome measures",
		"before adoption",
	]) {
		expect(principles).toContain(phrase);
	}
});

test("convention registry format lists required fields", () => {
	const registry = definitionFiles().get("references/convention-registry.md") ?? "";
	for (const field of ["Convention ID", "Strength", "Content", "Exceptions", "Check method", "Rationale"]) {
		expect(registry).toContain(field);
	}
	expect(registry).toContain("registry");
});

test("check generation reference covers required guidance", () => {
	const generation = definitionFiles().get("references/check-generation.md") ?? "";
	for (const phrase of [
		"Dependency direction",
		"Duplication",
		"Inheritance",
		"type-only",
		"AST",
		"scanImports",
		"OpenSpec",
		"test runner",
		"Target Decision",
		"spirits",
	]) {
		expect(generation).toContain(phrase);
	}
});

test("dependency direction check includes type-only imports", () => {
	const generation = definitionFiles().get("references/check-generation.md") ?? "";
	const start = generation.indexOf("## Dependency direction check");
	expect(start).toBeGreaterThanOrEqual(0);
	const rest = generation.slice(start + 1);
	const nextSection = rest.indexOf("\n## ");
	const section = nextSection < 0 ? rest : rest.slice(0, nextSection);

	expect(section).toContain("including type-only imports");
	// No statement may limit the check target to value imports (verify2 W-2).
	expect(section).not.toContain("only value imports are checked");
});

test("sprt-architecture-guards decides out-of-scope projects and asks when unsure", () => {
	const skill = definitionFiles().get("SKILL.md") ?? "";
	expect(skill).toContain("TypeScript");
	expect(skill).toContain("tsconfig.json");
	expect(skill).toContain("out of scope");
	expect(skill).toContain("ask the user");
	expect(skill).toContain("exit without creating or changing");
	expect(skill).toContain("approval");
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
