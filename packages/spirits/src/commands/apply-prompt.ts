/**
 * The system prompt section an `/spirits-apply` chunk runs with.
 *
 * A chunk is one group of `tasks.md`, and the skill it runs on is told nothing but its change name and
 * that group. Everything else it needs has to arrive some other way, and the way chosen here is this
 * section: the project context, the failure patterns the project has stored, the change's own documents
 * (the intent, the proposal, the design, the specs), the summaries of the chunks already run, and the extra
 * instructions the person typed with the command (`add-spirits-apply` design Decision 3). The skill text
 * says the same thing back — *the body is handed to you, read only the code you need* — so that a chunk does
 * not spend its budget rediscovering files it was already given.
 *
 * The failure patterns come in here rather than as a section of their own because they are another project
 * file, like the config's context, and a run this brief covers must not also carry the step section
 * `harness/openspec/failure-patterns.ts` puts up for a plain `/opsx-apply`: one supply per entry point
 * (design Decision 3 of `add-failure-patterns`).
 *
 * The gate is a state, not a step name. The step an openspec-apply skill opens, `opsx-apply`, is opened by
 * the plain `/opsx-apply` and by the OpenSpec apply skill too, and both of those must keep the prompt they
 * had before this command existed. So the handler asks the orchestrator instead: is there an orchestration
 * on this session, is it running or waiting, and is it about the same change (design Decision 3). The
 * answer is one object reference read per request.
 *
 * Every failure ends in no section: a document that cannot be read drops out, and the handler never throws
 * — a `before_agent_start` that throws takes the run down with it (`harness/intent/prompt.ts` makes the
 * same call for the same reason).
 */

import { readdir, realpath } from "node:fs/promises";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { APPLY_FAIL_PATTERNS_CAUTIONS, APPLY_FAIL_PATTERNS_HEADING, APPLY_PROMPT_SECTION, INTENT_FILE_NAME } from "../constants.ts";
import {
	readFailurePatterns,
	selectFailurePatterns,
	type StoredFailurePattern,
} from "../shared/failure-patterns.ts";
import { readRegularTextFile } from "../shared/regular-file.ts";

/** The documents handed over as the fixed part of the section, in the order they are placed. */
const FIXED_DOCUMENTS = ["proposal.md", "design.md"] as const;

/** The specs directory of a change, whose `.md` files join the fixed part after the two documents. */
const SPECS_DIRECTORY = "specs";

/** What the section needs from a running or waiting orchestration. */
export interface ApplyPromptState {
	/** The change being worked through, and where it lives. */
	changeName: string;
	changeRoot: string;
	/** The group now running or waiting, `4` for `## 4. …`. */
	groupNumber: string;
	groupHeading: string;
	/** The task lines of that group, as they stand in `tasks.md`. */
	taskLines: readonly string[];
	/** What the chunks before this one said about themselves. */
	summaries: readonly ChunkSummaryEntry[];
	/** The instructions the person typed with the command. */
	extraInstructions?: string;
	/** `context` of the project's `openspec/config.yaml`, as the openspec CLI answered it. */
	projectContext?: string;
}

/** One earlier chunk's summary, as the log holds it. */
export interface ChunkSummaryEntry {
	groupNumber: string;
	groupHeading?: string;
	text?: string;
}

interface ApplyPromptOptions {
	/** The orchestrator's state, read per request. Absent means this layer has nothing to gate on. */
	state: () => ApplyPromptState | undefined;
	/**
	 * Where the project's failure-pattern store sits, from the OpenSpec CLI's own resolution.
	 *
	 * A chunk is briefed on its project as well as on its change, so the store of that project joins the
	 * fixed part (spec `spirits-apply` / 失敗の型が固定分に入る). The location is the CLI's answer rather than
	 * a walk up from `changeRoot`, which a declared store would put in the wrong tree (design Decision 3).
	 */
	projectRoot?: () => Promise<string | undefined>;
}

/**
 * Register the section for this runtime.
 *
 * It adds no subscription of its own beyond one `before_agent_start`, and it reads no file that is not a
 * document of the change named by the state it was given.
 */
export function registerApplyPrompt(pi: ExtensionAPI, options: ApplyPromptOptions): void {
	pi.on("before_agent_start", async (event) => {
		const state = options.state();
		if (state === undefined) return;
		const lines = [
			"## /spirits-apply: the change",
			"",
			`This run is the chunk "${state.groupHeading}" of \`${state.changeName}\`. The text below comes from the project's OpenSpec config and from the change's own files, so there is no need to read them again.`,
			"Read only the code you need.",
		];
		const failurePatterns = await failurePatternBlock(options);
		for (const block of await fixedPart(state, failurePatterns)) lines.push("", block);
		const variable = variablePart(state);
		if (variable.length > 0) {
			lines.push("", "## This chunk", "");
			for (const block of variable) lines.push(block, "");
		}
		event.systemPromptOptions.sections[APPLY_PROMPT_SECTION] = lines.join("\n");
	});
}

/**
 * The project context, then the failure patterns of that project, then the change's own documents: intent,
 * proposal, design, and the specs. A file that cannot be read drops out, and so does a context the project
 * never set and a store with nothing to say.
 *
 * Every document is reached through {@link routeInsideChange}, so a directory on the way that is a link
 * somewhere else takes its files out of the brief rather than putting somebody else's into it (d-verify4
 * C-11, spec change の外へ出る経路は節に入れない).
 */
async function fixedPart(state: ApplyPromptState, failurePatterns?: string): Promise<string[]> {
	const blocks: string[] = [];
	if (state.projectContext !== undefined) blocks.push("### Project context", "", state.projectContext);
	// The project's own contribution, so it goes where the project's other contribution went: after the
	// config's context and before the change's first document (spec 変わらないものが先で可変なものが後ろ).
	if (failurePatterns !== undefined) blocks.push(failurePatterns);
	const root = await changeDirectory(state.changeRoot);
	if (root === undefined) return blocks;
	for (const name of [INTENT_FILE_NAME, ...FIXED_DOCUMENTS]) {
		const body = await readDocument(root, [], name);
		if (body !== undefined) blocks.push(`### ${name}`, "", body);
	}
	const specs = await readSpecs(root);
	for (const spec of specs) blocks.push(`### ${spec.name}`, "", spec.body);
	return blocks;
}

/**
 * The change directory itself, with the links on its own path followed, or nothing when it is not there.
 *
 * The root is taken as given — it is the directory the run was started on — while everything *below* it has
 * to stay inside it, which is what {@link documentPath} asks of each step of a route.
 */
async function changeDirectory(changeRoot: string): Promise<string | undefined> {
	try {
		return await realpath(changeRoot);
	} catch {
		return undefined;
	}
}

/**
 * The file the change's own directories lead to, or nothing when any directory on the way leaves them.
 *
 * The directories are checked one at a time rather than as one finished path: `realpath` of the whole path
 * would follow a linked directory above the file and land outside without saying so, and `O_NOFOLLOW` —
 * which {@link readRegularTextFile} does use — refuses only the **last** element. So `specs -> /elsewhere`,
 * or a capability directory that is a link, drops out here instead of handing the model a document from a
 * directory nobody chose (d-verify4 C-11). The last element is left alone on purpose: a symlink standing as
 * a document is refused by the open itself, not here.
 */
async function documentPath(root: string, directories: readonly string[], fileName: string): Promise<string | undefined> {
	const boundary = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
	if (fileName === "" || fileName === "." || fileName === ".." || path.isAbsolute(fileName)) return undefined;
	let here = root;
	for (const segment of directories) {
		if (segment === "" || segment === "." || segment === ".." || path.isAbsolute(segment)) return undefined;
		const next = path.join(here, segment);
		let resolved: string;
		try {
			resolved = await realpath(next);
		} catch {
			return undefined;
		}
		if (resolved !== root && !resolved.startsWith(boundary)) return undefined;
		here = resolved;
	}
	return path.join(here, fileName);
}

/** The file a capability directory holds its delta in — the layout the openspec CLI writes. */
const SPEC_FILE_NAME = "spec.md";

/**
 * The fixed part's failure-pattern block: heading, the three cautions, then name and avoidance per pattern.
 *
 * Nothing when the project has no store, when it holds no readable row of this stage, or when this layer was
 * wired without a resolved project root — a chunk of a project that never recorded a failure is briefed
 * exactly as before (spec 型が無ければブロックを出すない). The stored wording is kept verbatim: only the
 * heading and the cautions are English, per the change's own language rule.
 */
async function failurePatternBlock(options: ApplyPromptOptions): Promise<string | undefined> {
	const projectRoot = await options.projectRoot?.();
	if (projectRoot === undefined) return undefined;
	const selected = selectFailurePatterns(await readFailurePatterns(projectRoot), "apply");
	if (selected.length === 0) return undefined;
	const lines = [APPLY_FAIL_PATTERNS_HEADING, "", ...APPLY_FAIL_PATTERNS_CAUTIONS];
	for (const pattern of selected) lines.push(`- ${pattern.name}: ${pattern.avoidance}`);
	return lines.join("\n");
}



/**
 * The change's spec deltas, by capability.
 *
 * A delta is `<capability>/spec.md`, not a flat file, so the capability directories are walked one level and
 * named by the path they sit at — the name a chunk reads as the location of a requirement. A directory that
 * cannot be listed contributes nothing, and neither does one whose file cannot be read.
 */
async function readSpecs(root: string): Promise<{ name: string; body: string }[]> {
	const specsRoot = await documentPath(root, [], SPECS_DIRECTORY);
	if (specsRoot === undefined) return [];
	let entries: { name: string; directory: boolean }[];
	try {
		entries = (await readdir(specsRoot, { withFileTypes: true })).map((entry) => ({ name: entry.name, directory: entry.isDirectory() }));
	} catch {
		return [];
	}
	const blocks: { name: string; body: string }[] = [];
	for (const entry of entries.sort((left, right) => (left.name < right.name ? -1 : 1))) {
		// A capability is its own step of the route, which is what catches one that is a link to elsewhere.
		const directories = entry.directory ? [SPECS_DIRECTORY, entry.name] : [SPECS_DIRECTORY];
		const fileName = entry.directory ? SPEC_FILE_NAME : entry.name;
		if (!fileName.endsWith(".md")) continue;
		const filePath = await documentPath(root, directories, fileName);
		if (filePath === undefined) continue;
		const body = await readRegularTextFile(filePath);
		if (body !== undefined && body.trim() !== "") blocks.push({ name: path.relative(root, filePath), body });
	}
	return blocks;
}

/** The part that changes per chunk: the group's own tasks, the earlier summaries, the extra instructions. */
function variablePart(state: ApplyPromptState): string[] {
	const blocks: string[] = [];
	blocks.push(`### ${state.groupHeading}`, "", state.taskLines.join("\n"));
	for (const entry of state.summaries) {
		if (entry.text === undefined || entry.text.trim() === "") continue;
		blocks.push(`### Earlier chunk ${entry.groupNumber}${entry.groupHeading === undefined ? "" : ` ${entry.groupHeading}`}`, "", entry.text);
	}
	if (state.extraInstructions !== undefined && state.extraInstructions.trim() !== "") {
		blocks.push("### Extra instructions", "", state.extraInstructions);
	}
	return blocks;
}

/**
 * One document's text, or nothing when it is missing, unreadable, empty, or reached past the change.
 *
 * The route is checked segment by segment before the file is opened, and the open itself
 * ({@link readRegularTextFile}) refuses a link at the last element: a section is a brief on one change, and
 * reading past its directory hands the model a file nobody chose. An unreadable file is not an error — the
 * handler never throws, because a `before_agent_start` that throws takes the run down with it.
 */
async function readDocument(root: string, directories: readonly string[], fileName: string): Promise<string | undefined> {
	const filePath = await documentPath(root, directories, fileName);
	if (filePath === undefined) return undefined;
	const body = await readRegularTextFile(filePath);
	return body === undefined || body.trim() === "" ? undefined : body;
}
