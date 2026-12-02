import { expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BeforeAgentStartEvent, SlashCommandInfo } from "@earendil-works/pi-coding-agent";
import { asExtensionApi, fakeBeforeAgentStartEvent, fakeSourceInfo, fakeSystemPromptOptions } from "./host/fake-pi.ts";
import { registerIntentPrompt } from "../src/harness/intent/prompt.ts";
import { FakePi } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";

const SECTION = "spirits_intent";
const BODY = "# Intent\n\n本文です。\n";

function skillContent(body: string = BODY): string {
	return `---\nname: sprt-opsx-intent\ndescription: 意図\ndisable-model-invocation: true\n---\n\n${body}`;
}

async function makeSkillFile(content: string = skillContent()): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), "spirits-intent-prompt-"));
	const file = path.join(dir, "SKILL.md");
	await writeFile(file, content, "utf8");
	return file;
}

function intentCommand(file: string, source: SlashCommandInfo["source"] = "skill"): SlashCommandInfo {
	return { name: "skill:sprt-opsx-intent", source, sourceInfo: fakeSourceInfo(file) };
}

function phaseWithStep(read: () => string | undefined): { step: () => { name: string; continuing: boolean; starters: string[] } | undefined } {
	return {
		step: () => {
			const name = read();
			return name === undefined ? undefined : { name, continuing: true, starters: [] };
		},
	};
}

async function fireIntent(
	pi: FakePi,
	stepName: string | undefined,
	options: { sections?: Record<string, string>; forceSystemPrompt?: string } = {},
): Promise<BeforeAgentStartEvent> {
	registerIntentPrompt(asExtensionApi(pi), { phase: phaseWithStep(() => stepName), env: {} });
	const sections = options.sections ?? {};
	const event = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({
			sections,
			cwd: "/work",
			...(options.forceSystemPrompt === undefined ? {} : { forceSystemPrompt: options.forceSystemPrompt }),
		}),
	});
	await pi.fire("before_agent_start", event, makeToolContext());
	return event;
}

test("adds the three rules, the loaded body and its path", async () => {
	const file = await makeSkillFile();
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];

	const event = await fireIntent(pi, "opsx-propose");
	const section = event.systemPromptOptions.sections[SECTION];

	expect(pi.errors).toEqual([]);
	expect(section).toContain("proposal を書く前に");
	expect(section).toContain("範囲の基準");
	expect(section).toContain("`intent.md` があるときだけ proposal の変更項目ごとに該当箇所を示す");
	expect(section).toContain("`intent.md` の無い既存 change を続けるときは、後付けを求めず");
	expect(section).toContain("既にある `intent.md` は読んで使い、書き換えない");
	expect(section).toContain(BODY.trimEnd());
	expect(section).toContain(file);
	expect(section).not.toContain("disable-model-invocation");
});

test("leaves the other sections and the forced prompt untouched", async () => {
	const file = await makeSkillFile();
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];

	const event = await fireIntent(pi, "opsx-propose", {
		sections: { spirits: "code mode" },
		forceSystemPrompt: "fixed prompt",
	});

	expect(event.systemPromptOptions.sections.spirits).toBe("code mode");
	expect(event.systemPromptOptions.forceSystemPrompt).toBe("fixed prompt");
	expect(event.systemPromptOptions.sections[SECTION]).toBeDefined();
	expect(pi.errors).toEqual([]);
});

test("uses the path and body the command list reports, which is the user skill when it wins", async () => {
	const bundledLike = await makeSkillFile(skillContent("# Bundled\n"));
	const userFile = await makeSkillFile(skillContent("# User\n"));
	const pi = new FakePi();
	// pi keeps one entry per name; the surviving entry is the one whose path this section must use.
	pi.slashCommands = [intentCommand(userFile)];

	const event = await fireIntent(pi, "opsx-propose");
	const section = event.systemPromptOptions.sections[SECTION];

	expect(section).toContain("# User");
	expect(section).not.toContain("# Bundled");
	expect(section).toContain(userFile);
	expect(section).not.toContain(bundledLike);
});

test("keeps the rules and the path when the loaded user skill has an empty body", async () => {
	const empty = await makeSkillFile("---\nname: sprt-opsx-intent\ndescription: 意図\n---\n");
	const full = await makeSkillFile(skillContent("# User\n"));
	const cases = [
		{ file: empty, body: undefined },
		{ file: full, body: "# User" },
	];
	for (const item of cases) {
		const pi = new FakePi();
		pi.slashCommands = [intentCommand(item.file)];

		const event = await fireIntent(pi, "opsx-propose");
		const section = event.systemPromptOptions.sections[SECTION];

		expect(section).toContain("proposal を書く前に");
		expect(section).toContain(`手順のファイル: ${item.file}`);
		if (item.body === undefined) {
			expect(section).not.toContain("# User");
		} else {
			expect(section).toContain(item.body);
		}
		expect(pi.errors).toEqual([]);
	}
});

test("uses the parent directory name when the frontmatter omits the name", async () => {
	const skillDir = path.join(await mkdtemp(path.join(tmpdir(), "spirits-intent-user-")), "sprt-opsx-intent");
	await mkdir(skillDir, { recursive: true });
	const file = path.join(skillDir, "SKILL.md");
	await writeFile(file, "---\ndescription: 利用者の意図スキル\n---\n\n# User intent\n", "utf8");
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];

	const event = await fireIntent(pi, "opsx-propose");
	const section = event.systemPromptOptions.sections[SECTION];

	expect(section).toContain("# User intent");
	expect(section).toContain(file);
	expect(pi.errors).toEqual([]);
});

test("skips a same-name command that is not a skill and uses the skill entry behind it", async () => {
	const extensionFile = await makeSkillFile(skillContent("# Extension\n"));
	const skillFile = await makeSkillFile(skillContent("# Skill\n"));
	const pi = new FakePi();
	// An extension command of the same name sorts before the skill; it must not be taken for the skill.
	pi.slashCommands = [
		intentCommand(extensionFile, "extension"),
		intentCommand(skillFile, "skill"),
	];

	const event = await fireIntent(pi, "opsx-propose");
	const section = event.systemPromptOptions.sections[SECTION];

	expect(section).toContain("# Skill");
	expect(section).not.toContain("# Extension");
	expect(section).toContain(skillFile);
	expect(section).not.toContain(extensionFile);
	expect(pi.errors).toEqual([]);
});

test("no section when the frontmatter name is another skill", async () => {
	const renamed = await makeSkillFile("---\nname: other-skill\ndescription: other\n---\n\n# Other\n");
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(renamed)];

	const event = await fireIntent(pi, "opsx-propose");

	expect(event.systemPromptOptions.sections[SECTION]).toBeUndefined();
	expect(pi.errors).toEqual([]);
});

test("no section when the frontmatter has no closing delimiter", async () => {
	const file = await makeSkillFile("---\nname: sprt-opsx-intent\ndescription: 意図\n\n# Intent\n");
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];

	const event = await fireIntent(pi, "opsx-propose");

	expect(event.systemPromptOptions.sections[SECTION]).toBeUndefined();
	expect(pi.errors).toEqual([]);
});

test("adds the section only in the opsx-propose step", async () => {
	const file = await makeSkillFile();

	for (const name of ["opsx-apply", "opsx-new", undefined]) {
		const pi = new FakePi();
		pi.slashCommands = [intentCommand(file)];
		const event = await fireIntent(pi, name);
		expect(event.systemPromptOptions.sections[SECTION]).toBeUndefined();
		expect(pi.errors).toEqual([]);
	}
});

test("the section follows the step without any role resolution, as on a physical model", async () => {
	const file = await makeSkillFile();
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];
	// The phase below resolves no role at all: only the step name is read.
	const event = await fireIntent(pi, "opsx-propose");
	expect(event.systemPromptOptions.sections[SECTION]).toContain("intent.md");
	expect(pi.errors).toEqual([]);
});

test("a step that closes before the next run takes the section away", async () => {
	const file = await makeSkillFile();
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];
	let step: string | undefined = "opsx-propose";
	registerIntentPrompt(asExtensionApi(pi), { phase: phaseWithStep(() => step), env: {} });

	const open = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", open, makeToolContext());
	expect(open.systemPromptOptions.sections[SECTION]).toBeDefined();

	step = undefined;
	const closed = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", closed, makeToolContext());
	expect(closed.systemPromptOptions.sections[SECTION]).toBeUndefined();
	expect(pi.errors).toEqual([]);
});

test("no section when the bundled skills are disabled, even with a user skill of the same name", async () => {
	const file = await makeSkillFile();
	const pi = new FakePi();
	pi.slashCommands = [intentCommand(file)];
	registerIntentPrompt(asExtensionApi(pi), {
		phase: phaseWithStep(() => "opsx-propose"),
		env: { SPIRITS_BUNDLED_SKILLS: "0" },
	});
	const event = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, makeToolContext());

	expect(pi.handlersFor("before_agent_start")).toBe(0);
	expect(event.systemPromptOptions.sections[SECTION]).toBeUndefined();
	expect(pi.errors).toEqual([]);
});

test("no section and no failed run without a skill, a skill source, a readable file or parsable frontmatter", async () => {
	const unreadable = path.join(await mkdtemp(path.join(tmpdir(), "spirits-intent-missing-")), "SKILL.md");
	const malformed = await makeSkillFile("---\nname: [\n---\n\nbody\n");

	const cases: Array<{ file?: string; source?: SlashCommandInfo["source"] }> = [
		{},
		{ file: await makeSkillFile(), source: "prompt" },
		{ file: unreadable },
		{ file: malformed },
	];
	for (const item of cases) {
		const pi = new FakePi();
		if (item.file !== undefined) pi.slashCommands = [intentCommand(item.file, item.source ?? "skill")];
		const event = await fireIntent(pi, "opsx-propose");
		expect(event.systemPromptOptions.sections[SECTION]).toBeUndefined();
		expect(pi.errors).toEqual([]);
	}
});
