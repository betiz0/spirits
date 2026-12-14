/**
 * Supply of the bundled OpenSpec prompt templates (spec `bundled-skills` / 同梱プロンプトの書き出しと供給,
 * spec `openspec-integration` / `/opsx-*` の供給 and 供給する名前の判定).
 *
 * The skill set is what the fake host reports through `getCommands()`, exactly as the pinned host builds
 * it: skills as `skill:<name>` entries whose `sourceInfo.path` is the loaded `SKILL.md`. No real OpenSpec
 * and no real host is involved.
 */

import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExtensionAPI, ResourcesDiscoverResult, SlashCommandInfo } from "@earendil-works/pi-coding-agent";
import { asExtensionApi, fakeSourceInfo } from "./host/fake-pi.ts";
import { createOpenspecDetector } from "../src/harness/openspec/detect.ts";
import {
	bundledPromptSetId,
	registerOpenspecPromptSupply,
	writeBundledPrompts,
	type BundledPromptFile,
} from "../src/harness/openspec/supply.ts";
import { bundledPromptsDir, bundledPromptsSetDir, promptOverridePath, skillsDir } from "../src/harness/paths.ts";

type ResourcesHandler = () => Promise<ResourcesDiscoverResult | void> | ResourcesDiscoverResult | void;

async function makeAgentDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "spirits-openspec-supply-"));
}

async function exists(target: string): Promise<boolean> {
	try {
		await stat(target);
		return true;
	} catch {
		return false;
	}
}

/** Write one `<name>/SKILL.md` under `root` and return the command entry pi would report for it. */
async function skill(root: string, name: string, description: string, body: string): Promise<SlashCommandInfo> {
	const directory = path.join(root, name);
	await mkdir(directory, { recursive: true });
	const file = path.join(directory, "SKILL.md");
	await writeFile(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`, "utf8");
	return { name: `skill:${name}`, description, source: "skill", sourceInfo: fakeSourceInfo(file) };
}

/** A prompt entry pi would report for a template it read from `location`. */
function promptCommand(name: string, location: string): SlashCommandInfo {
	return { name, description: "project template", source: "prompt", sourceInfo: fakeSourceInfo(location) };
}

/** The one handler the registration installs on a host holding `commands`. */
function captureHandler(
	agentDir: string,
	commands: readonly SlashCommandInfo[],
	options: { detected?: () => Promise<boolean> } = {},
): ResourcesHandler[] {
	const handlers: ResourcesHandler[] = [];
	const pi = {
		getCommands: () => [...commands],
		on(event: string, handler: unknown): () => void {
			if (event === "resources_discover") handlers.push(handler as ResourcesHandler);
			return () => {};
		},
	} as unknown as ExtensionAPI;
	registerOpenspecPromptSupply(asExtensionApi(pi), { agentDir, detected: options.detected ?? (async () => true) });
	return handlers;
}

/** The supplied names of a handler result, which are the file names pi reads. */
function suppliedNames(result: ResourcesDiscoverResult | void): string[] {
	return ((result?.promptPaths ?? []) as string[]).map((file) => path.basename(file, ".md")).sort();
}

const PROPOSE_BODY = "新しい変更を提案します。アーティファクトを作ります。";

// spec `/opsx-*` の供給: only the steps whose skill this session loaded are supplied.
test("supplies exactly the steps whose skill is loaded", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [
		await skill(root, "openspec-propose", "新しい変更を提案する", PROPOSE_BODY),
		await skill(root, "openspec-new-change", "新しい変更を開始する", "手順:new"),
	];

	const handlers = captureHandler(agentDir, commands);
	expect(handlers).toHaveLength(1);
	const result = await handlers[0]?.();
	expect(suppliedNames(result)).toEqual(["opsx-new", "opsx-propose"]);
});

// spec Decision 2: the supply is a list of files, never the set directory itself.
test("supplies files, not the set directory", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const handlers = captureHandler(agentDir, commands);
	const paths = (await handlers[0]?.())?.promptPaths ?? [];
	expect(paths).toHaveLength(1);
	expect(path.dirname(paths[0]!)).not.toBe(bundledPromptsDir(agentDir));
	expect((await stat(paths[0]!)).isFile()).toBe(true);
	expect(path.basename(paths[0]!)).toBe("opsx-propose.md");
});

// spec 同梱プロンプトの書き出しと供給 / 集合が変われば置き場も変わる: the second session writes and
// lists only its own set, in a directory of its own.
test("two different sets get two locations, each supplying only its own files", async () => {
	const agentDir = await makeAgentDir();
	const shared = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const extra = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const propose = await skill(shared, "openspec-propose", "提案の手順", PROPOSE_BODY);
	const explore = await skill(shared, "openspec-explore", "探索の手順", "手順:explore");
	const onboard = await skill(extra, "openspec-onboard", "案内の手順", "手順:onboard");

	const first = captureHandler(agentDir, [propose, explore]);
	const second = captureHandler(agentDir, [propose, explore, onboard]);

	const firstResult = await first[0]?.();
	const secondResult = await second[0]?.();
	const firstPaths = (firstResult?.promptPaths ?? []) as string[];
	const secondPaths = (secondResult?.promptPaths ?? []) as string[];

	const firstSet = path.dirname(firstPaths[0]!);
	const secondSet = path.dirname(secondPaths[0]!);
	expect(secondSet).not.toBe(firstSet);
	expect(secondPaths).not.toContain(path.join(firstSet, "opsx-propose.md"));
	expect(suppliedNames(secondResult)).toEqual(["opsx-explore", "opsx-onboard", "opsx-propose"]);

	// The set each session wrote keeps exactly its own files.
	expect((await readdir(firstSet)).sort()).toEqual(["opsx-explore.md", "opsx-propose.md"]);
	expect(await exists(path.join(firstSet, "opsx-onboard.md"))).toBe(false);
});

// spec 同梱プロンプトの書き出しと供給 / 説明だけ違っても置き場が変わる: the digest covers what pi reads.
test("a description-only difference is a different set", async () => {
	const agentDir = await makeAgentDir();
	const one = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const two = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const plain = await skill(one, "openspec-propose", "提案の手順 A", PROPOSE_BODY);
	const other = await skill(two, "openspec-propose", "提案の手順 B", PROPOSE_BODY);

	const firstPaths = ((await captureHandler(agentDir, [plain])[0]?.())?.promptPaths ?? []) as string[];
	const secondPaths = ((await captureHandler(agentDir, [other])[0]?.())?.promptPaths ?? []) as string[];

	expect(path.dirname(firstPaths[0]!)).not.toBe(path.dirname(secondPaths[0]!));
});

// spec `/opsx-*` の供給 / 利用者領域のプロンプトには書かない, and the agent dir's own prompt tree stays empty.
test("writes nothing into the user prompt directory or the project", async () => {
	const agentDir = await makeAgentDir();
	const project = await mkdtemp(path.join(tmpdir(), "spirits-openspec-project-"));
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const handlers = captureHandler(agentDir, commands);
	await handlers[0]?.();

	expect(await exists(path.join(agentDir, "prompts"))).toBe(false);
	expect(await exists(promptOverridePath(agentDir))).toBe(false);
	expect(await exists(path.join(project, ".pi"))).toBe(false);
	// The supply is its own tree, not the bundled-skills one.
	expect(await exists(path.join(agentDir, "bundled-skills"))).toBe(false);
});

// spec 供給する名前の判定 / プロジェクト自身の template が勝つ: a prompt from another source keeps
// the name and spirits does not add a losing duplicate of it.
test("drops a name another source already holds as a prompt", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [
		await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY),
		await skill(root, "openspec-new-change", "新規の変更", "手順:new"),
		promptCommand("opsx-propose", path.join(tmpdir(), "project", ".pi", "prompts", "opsx-propose.md")),
	];

	const handlers = captureHandler(agentDir, commands);
	const result = await handlers[0]?.();
	expect(suppliedNames(result)).toEqual(["opsx-new"]);
});

// spec 供給する名前の判定 / template の説明がスキルと揃う.
test("the supplied template carries the skill's own description", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順です", PROPOSE_BODY)];

	const paths = ((await captureHandler(agentDir, commands)[0]?.())?.promptPaths ?? []) as string[];
	const content = await readFile(paths[0]!, "utf8");
	expect(content).toContain('"提案の手順です"');
	// spec / 本文は読み込んだスキルから来る: the body is copied, not rewritten.
	expect(content).toContain(PROPOSE_BODY);
});

// spec プロンプト本文はスキルの本文から作る / 変更名付きの入力が展開後に残る. pi's `substituteArgs`
// (`core/prompt-templates.js`) replaces `$@` with the whole argument text, so a template that holds it
// keeps the change name after the copied body; without the field the name would vanish.
test("the written body ends with the argument field, keeping the typed name", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const paths = ((await captureHandler(agentDir, commands)[0]?.())?.promptPaths ?? []) as string[];
	const content = await readFile(paths[0]!, "utf8");
	expect(content.trimEnd().endsWith("**入力された引数**: $@")).toBe(true);

	const expanded = content.replace(/\$@/g, "add-example");
	const atBody = expanded.indexOf(PROPOSE_BODY);
	const atName = expanded.indexOf("add-example");
	expect(atBody).toBeGreaterThanOrEqual(0);
	expect(atName).toBeGreaterThan(atBody);
});

// spec 同梱プロンプトの置き場の掃除: only a set older than the grace period goes.
test("cleans stale sets and keeps recent ones and the current one", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const firstPaths = ((await captureHandler(agentDir, commands)[0]?.())?.promptPaths ?? []) as string[];
	const current = path.dirname(firstPaths[0]!);
	const stale = bundledPromptsSetDir(agentDir, "aaaa0000aaaa0000aaaa0000aaaa0000aaaa0000aaaa0000aaaa0000aaaa");
	const recent = bundledPromptsSetDir(agentDir, "bbbb0000bbbb0000bbbb0000bbbb0000bbbb0000bbbb0000bbbb0000bbbb");
	await mkdir(stale, { recursive: true });
	await mkdir(recent, { recursive: true });
	const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
	await utimes(stale, eightDaysAgo, eightDaysAgo);

	// Re-running the same session reuses its own set and touches it.
	const again = captureHandler(agentDir, commands);
	const againPaths = ((await again[0]?.())?.promptPaths ?? []) as string[];
	expect(path.dirname(againPaths[0]!)).toBe(current);

	expect(await exists(stale)).toBe(false);
	expect(await exists(recent)).toBe(true);
	expect(await exists(current)).toBe(true);
});

// spec 同梱プロンプトの置き場の掃除 / 書き出しに失敗しても起動する: a file where the root must be.
test("returns no paths when the prompt root cannot be created", async () => {
	const agentDir = await makeAgentDir();
	await writeFile(bundledPromptsDir(agentDir), "not a directory\n");
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const handlers = captureHandler(agentDir, commands);
	expect(await handlers[0]?.()).toEqual({});
});

// spec / 未導入環境では何も供給しない: the detection gate keeps the tree out of existence.
test("an undetected OpenSpec supplies nothing and creates no directory", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];

	const handlers = captureHandler(agentDir, commands, { detected: async () => false });
	expect(await handlers[0]?.()).toEqual({});
	expect(await exists(bundledPromptsDir(agentDir))).toBe(false);
});

// spec OpenSpec CLI の検出 through the same detector the registration holds: one process read, and the
// supply follows it.
test("the detector is consulted once for repeated discoveries", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];
	let probes = 0;
	const detector = createOpenspecDetector({ spawn: async () => { probes += 1; return { kind: "output" as const, stdout: "2.4.1\n" }; } });

	const handlers = captureHandler(agentDir, commands, { detected: detector });
	await handlers[0]?.();
	await handlers[0]?.();
	expect(probes).toBe(1);
});

// spec 同梱プロンプトの書き出しと供給: the identifier is a stable function of the set, so an identical
// set written from another call lands in the same place.
test("the set identifier depends on the set alone", () => {
	const files: BundledPromptFile[] = [
		{ name: "opsx-propose", content: "---\ndescription: \"x\"\n---\n\nbody\n" },
		{ name: "opsx-new", content: "---\ndescription: \"y\"\n---\n\nother\n" },
	];
	const reversed: BundledPromptFile[] = [...files].reverse();
	expect(bundledPromptSetId(files)).toBe(bundledPromptSetId(reversed));
	expect(bundledPromptSetId([...files, { name: "opsx-ff", content: "third\n" }])).not.toBe(bundledPromptSetId(files));
});

// The empty set is not written at all: the supply creates no directory for a session with nothing to show.
test("an empty set creates nothing", async () => {
	const agentDir = await makeAgentDir();
	const written = await writeBundledPrompts({ agentDir, files: [] });
	expect(written.paths).toEqual([]);
	expect(await exists(bundledPromptsDir(agentDir))).toBe(false);
});

// The skills tree the harness owns is untouched by the prompt supply.
test("leaves the user skill directory alone", async () => {
	const agentDir = await makeAgentDir();
	const root = await mkdtemp(path.join(tmpdir(), "spirits-openspec-skills-"));
	const commands = [await skill(root, "openspec-propose", "提案の手順", PROPOSE_BODY)];
	await captureHandler(agentDir, commands)[0]?.();
	expect(await exists(skillsDir(agentDir))).toBe(false);
});
