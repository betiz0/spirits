/**
 * The `before_agent_start` section that makes an `opsx-propose` run write its intent first.
 *
 * The section is added only while the routing phase holds the `opsx-propose` step, so every other
 * step and every run outside a step keeps the prompt it had. It names the rules (create the
 * intent before the proposal, use it as the scope, no retrofit when it is missing, never rewrite
 * an existing one) and then places
 * the effective `sprt-opsx-intent` skill: the `SKILL.md` pi actually loaded, read through
 * `getCommands()` so a user skill of the same name wins, with the file's own path as the base for
 * the relative references in its body.
 *
 * Every failure ends in no section and no failed run: the bundled skills are disabled, pi has no
 * such skill, its `source` is not `skill`, the file cannot be read, or its frontmatter cannot be
 * parsed. The handler therefore never throws.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter, type ExtensionAPI, type SlashCommandInfo } from "@earendil-works/pi-coding-agent";
import { loadConfig, type EnvLike } from "../../config.ts";
import { STEP_NAME_OPSX_PROPOSE } from "../../constants.ts";
import { INTENT_SKILL_NAME } from "../bundled-skills/definition.ts";

/** System prompt section carrying the intent rules and the loaded skill body. */
const SECTION_INTENT = "spirits_intent";

/** The command name pi gives the intent skill, and the one the command list is searched for. */
const INTENT_COMMAND_NAME = `skill:${INTENT_SKILL_NAME}`;

/** The rules placed before the skill body. */
const INTENT_RULES = [
	`- change を作成したら、proposal を書く前に \`${INTENT_SKILL_NAME}\` の手順で \`intent.md\` を作る。`,
	"- `intent.md` を範囲の基準にし、`intent.md` があるときだけ proposal の変更項目ごとに該当箇所を示す。",
	"- `intent.md` の無い既存 change を続けるときは、後付けを求めず、従来の propose の手順で進む。",
	"- 既にある `intent.md` は読んで使い、書き換えない。",
].join("\n");

/** The one read this layer makes of the phase: the running step, by name. */
interface StepPhase {
	step(): { name: string } | undefined;
}

interface IntentPromptOptions {
	/** The routing phase, read-only: the section follows the running step. */
	phase: StepPhase;
	/** Environment snapshot resolved once at registration. Defaults to `process.env`. */
	env?: EnvLike;
}

/**
 * Register the intent section for this runtime.
 *
 * A no-op when the bundled skills are disabled: the section must not appear even if a user skill of
 * the same name is loaded, which is what makes `SPIRITS_BUNDLED_SKILLS=0` behave like the run before
 * this change.
 */
export function registerIntentPrompt(pi: ExtensionAPI, options: IntentPromptOptions): void {
	const config = loadConfig(options.env ?? process.env);
	if (!config.bundledSkills.enabled) {
		return;
	}
	pi.on("before_agent_start", async (event) => {
		if (options.phase.step()?.name !== STEP_NAME_OPSX_PROPOSE) {
			return;
		}
		const skill = await resolveIntentSkill(pi);
		if (skill === undefined) {
			return;
		}
		const lines = ["## 意図（proposal の前）", INTENT_RULES, `手順のファイル: ${skill.path}`];
		// pi treats an empty body as a valid skill. The rules and the path stay: only the body is absent.
		if (skill.body.trim() !== "") {
			lines.push("", skill.body);
		}
		event.systemPromptOptions.sections[SECTION_INTENT] = lines.join("\n");
	});
}

/** The loaded skill, or undefined when the section must be skipped. Never throws. */
async function resolveIntentSkill(
	pi: ExtensionAPI,
): Promise<{ path: string; body: string } | undefined> {
	let command: SlashCommandInfo | undefined;
	try {
		command = pi
			.getCommands()
			.find((candidate) => candidate.name === INTENT_COMMAND_NAME && candidate.source === "skill");
	} catch {
		return undefined;
	}
	if (command === undefined) {
		return undefined;
	}
	const skillPath = command.sourceInfo.path;
	try {
		const content = await readFile(skillPath, "utf8");
		const parsed = parseFrontmatter<{ name?: unknown; description?: unknown }>(content);
		// The loader requires a non-empty description and falls back to the parent directory for the name.
		const description = parsed.frontmatter.description;
		if (typeof description !== "string" || description.trim() === "") {
			return undefined;
		}
		const frontmatterName =
			typeof parsed.frontmatter.name === "string" ? parsed.frontmatter.name : undefined;
		const name = frontmatterName || path.basename(path.dirname(skillPath));
		if (name !== INTENT_SKILL_NAME) {
			return undefined;
		}
		return { path: skillPath, body: parsed.body };
	} catch {
		return undefined;
	}
}
