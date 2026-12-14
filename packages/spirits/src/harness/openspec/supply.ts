/**
 * Supply of the `/opsx-*` prompt templates, written per set and handed to pi one file at a time.
 *
 * OpenSpec ships no pi prompt template any more (design Context F-1), so spirits writes them: for every
 * workflow step whose skill this session actually loaded, the skill's own description and body are
 * copied into `<agentDir>/bundled-prompts/<set>/<name>.md` and that file is listed in `promptPaths`.
 * Nothing lands in `<agentDir>/prompts/` or in the project — pi reads those first, and OpenSpec's own
 * reconcile deletes generated files it finds there (design Decision 2).
 *
 * The directory name is the digest of the whole set, path plus final bytes, so two projects whose skill
 * sets differ only in a description cannot land on one tree and overwrite each other. Only the files this
 * session decided on are listed, which keeps a step whose skill is missing out of the list rather than
 * leaving a name that opens nothing.
 *
 * A failure costs the supply and nothing else: the handler returns no paths, the same rule the bundled
 * skills follow, so a session starts without the `/opsx-*` entry instead of with a half-written tree.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, utimes } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter, type ExtensionAPI, type ResourcesDiscoverResult } from "@earendil-works/pi-coding-agent";
import { SKILL_COMMAND_PREFIX, openspecPromptSources, type OpenspecPromptSource } from "../../constants.ts";
import { bundledPromptsDir, bundledPromptsSetDir, isPathWithin } from "../paths.ts";
import { removeStaleSubdirectories, writeFileIfChanged } from "../bundled-skills/index.ts";

/** The argument field appended after the copied body, in the shape the project templates use. */
const ARGUMENT_FIELD = "**入力された引数**: $@";

/** The line that opens and closes a template's frontmatter. */
const FRONTMATTER_DELIMITER = "---";

/** Suffix of every prompt template file name. */
const PROMPT_FILE_EXTENSION = ".md";

/**
 * The prefix pi puts on a skill's command name: `getCommands()` reports a skill as `skill:<name>` while a
 * step starter spells it with the leading slash, so the match strips that slash here.
 */
const SKILL_COMMAND_NAME_PREFIX = SKILL_COMMAND_PREFIX.slice(1);

/** One file of a written set: its name inside the directory, and the bytes written under it. */
export interface BundledPromptFile {
	/** Name inside the set directory, without the extension (`opsx-propose`). */
	name: string;
	/** The whole file, frontmatter included — what the set's digest covers. */
	content: string;
}

/** The written set: the directory written, its identifier, and the files to supply. */
export interface WrittenBundledPrompts {
	/** `<agentDir>/bundled-prompts/<setId>/`, the directory this write produced. */
	dir: string;
	/** The digest naming that directory, over every `<relative path>\0<bytes>` pair of the set. */
	setId: string;
	/** One entry per supplied file — a file each, never the directory (design Decision 2). */
	paths: readonly string[];
}

export interface WriteBundledPromptsOptions {
	agentDir: string;
	/** The files of this session's set. The digest and the write are both order-independent. */
	files: readonly BundledPromptFile[];
	/** Timestamp of this write, for the stale-set cleanup. Defaults to the wall clock. */
	now?: Date;
}

/**
 * The identifier of one set: the sha256 over every `<relative path>\0<content>` pair, sorted by path.
 *
 * Sorting first makes it a property of the set rather than of the order pi happened to report the skills
 * in, and hashing the final bytes (description included) is what moves a description change into its own
 * directory instead of over another project's file (design Decision 2).
 */
export function bundledPromptSetId(files: readonly BundledPromptFile[]): string {
	const hasher = createHash("sha256");
	for (const file of sortedFiles(files)) {
		hasher.update(`${file.name}\u0000`);
		hasher.update(file.content, "utf8");
	}
	return hasher.digest("hex");
}

/** The set's files in the order the digest and the supplied paths are built in. */
function sortedFiles(files: readonly BundledPromptFile[]): BundledPromptFile[] {
	return [...files].sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

/**
 * Write one set and return the paths to supply.
 *
 * An empty set creates nothing. Otherwise the directory is made, its mtime is refreshed before any file
 * is written — so a write that fails midway still marks this set as in use for a concurrent session of
 * another set — the files are written when they differ, and untouched sets past the grace period are
 * removed best-effort.
 */
export async function writeBundledPrompts(options: WriteBundledPromptsOptions): Promise<WrittenBundledPrompts> {
	if (options.files.length === 0) {
		return { dir: bundledPromptsDir(options.agentDir), setId: "", paths: [] };
	}
	const setId = bundledPromptSetId(options.files);
	const directory = bundledPromptsSetDir(options.agentDir, setId);
	await mkdir(directory, { recursive: true });
	const now = options.now ?? new Date();
	await utimes(directory, now, now);
	for (const file of sortedFiles(options.files)) {
		await writeFileIfChanged(path.join(directory, `${file.name}${PROMPT_FILE_EXTENSION}`), file.content);
	}
	await removeStaleSubdirectories(bundledPromptsDir(options.agentDir), setId, now);
	return { dir: directory, setId, paths: sortedFiles(options.files).map((file) => path.join(directory, `${file.name}${PROMPT_FILE_EXTENSION}`)) };
}

export interface RegisterOpenspecPromptSupplyOptions {
	agentDir: string;
	/** Whether OpenSpec is available to this process, evaluated at most once by the detector itself. */
	detected: () => Promise<boolean>;
	/** The step-to-skill pairing. Defaults to the derivation from `STEP_DEFINITIONS`. */
	sources?: readonly OpenspecPromptSource[];
	/** Timestamp of each write, for the stale-set cleanup. Defaults to the wall clock. */
	now?: () => Date;
}

/**
 * Register the `resources_discover` handler that supplies the prompt templates.
 *
 * The handler reads what pi loaded for this session: a step whose skill is absent gets no template, and a
 * name another source already holds as a prompt is dropped instead of losing the precedence race and
 * adding a collision diagnostic (design Decision 3). `/reload` runs it again, which is how a project that
 * gained skills picks its steps up without a restart.
 */
export function registerOpenspecPromptSupply(pi: ExtensionAPI, options: RegisterOpenspecPromptSupplyOptions): void {
	// The layer's switch is read by the entry, which gates this registration and the setup offer together
	// (design Decision 10).
	pi.on("resources_discover", async (): Promise<ResourcesDiscoverResult> => {
		if (!(await options.detected())) return {};
		try {
			const files = await collectPromptFiles(pi, options.sources ?? openspecPromptSources(), options.agentDir);
			if (files.length === 0) return {};
			const written = await writeBundledPrompts({
				agentDir: options.agentDir,
				files,
				...(options.now ? { now: options.now() } : {}),
			});
			return { promptPaths: [...written.paths] };
		} catch {
			// No paths beats a half-written tree, and the session start is never the victim.
			return {};
		}
	});
}

/**
 * The files of this session's set, read off the commands pi loaded.
 *
 * One pass over the list gives both halves of the decision: which skills exist, and which prompt names a
 * different source already holds. A skill whose file cannot be read or parsed leaves its step out, so the
 * supplied set is only what this session can actually show.
 */
async function collectPromptFiles(
	pi: ExtensionAPI,
	sources: readonly OpenspecPromptSource[],
	agentDir: string,
): Promise<BundledPromptFile[]> {
	const skillPaths = new Map<string, string>();
	const foreignPrompts = new Set<string>();
	for (const command of pi.getCommands()) {
		if (command.source === "skill" && command.name.startsWith(SKILL_COMMAND_NAME_PREFIX)) {
			skillPaths.set(command.name.slice(SKILL_COMMAND_NAME_PREFIX.length), command.sourceInfo.path);
			continue;
		}
		// A prompt written outside this layer wins the read order, so supplying the same name again would
		// only add a collision diagnostic (design Decision 3).
		if (command.source === "prompt" && !isPathWithin(bundledPromptsDir(agentDir), command.sourceInfo.path)) {
			foreignPrompts.add(command.name);
		}
	}
	const files: BundledPromptFile[] = [];
	for (const source of sources) {
		if (foreignPrompts.has(source.name)) continue;
		const skillPath = skillPaths.get(source.skill);
		if (skillPath === undefined) continue;
		const content = await readSkillTemplate(skillPath);
		if (content === undefined) continue;
		files.push({ name: source.name, content });
	}
	return files;
}

/** Read one loaded skill's description and body into a prompt template, or undefined when it cannot be read. */
async function readSkillTemplate(skillPath: string): Promise<string | undefined> {
	let raw: string;
	try {
		raw = await readFile(skillPath, "utf8");
	} catch {
		return undefined;
	}
	let description: string;
	let body: string;
	try {
		const parsed = parseFrontmatter<{ description?: unknown }>(raw);
		const value = parsed.frontmatter.description;
		if (typeof value !== "string" || value.trim() === "") return undefined;
		description = value;
		body = parsed.body;
	} catch {
		return undefined;
	}
	return [FRONTMATTER_DELIMITER, `description: ${JSON.stringify(description)}`, FRONTMATTER_DELIMITER, "", body.trim(), "", ARGUMENT_FIELD, ""].join("\n");
}
