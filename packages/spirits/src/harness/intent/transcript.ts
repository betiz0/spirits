/**
 * The intent transcript: what an `opsx-propose` run leaves on the screen when it settles.
 *
 * A propose run fixes its scope in a change's `intent.md`; this layer puts that file back on the
 * transcript once the run ends, so the person can read what the run settled on without opening the
 * file. Three host events carry it:
 *
 * - `input` says which step the input just opened and which change name it carried, the second of
 *   which is the fallback target when nothing was observed;
 * - `tool_call` watches the top-level reads and writes of the step, which is the primary target;
 * - `agent_before_settle` is the boundary the entry is appended at, and only in a terminal.
 *
 * The entry is a custom session entry, which pi keeps out of the LLM context, and its renderer is
 * registered before any subscription so a runtime that cannot draw it never appends it. Every failure
 * ends in no entry and no failed run: the file is missing, the CLI is absent, the answer is unusable,
 * or the step is not the one that shows (spec `opsx-intent` / 意図表示の best-effort).
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
	getMarkdownTheme,
	type CustomEntry,
	type EntryRenderOptions,
	type ExecResult,
	type ExtensionAPI,
	type Theme,
	type ToolCallEvent,
} from "@earendil-works/pi-coding-agent";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";
import {
	EXTENSION_MODE_TUI,
	INTENT_TRANSCRIPT_ENTRY_TYPE,
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
	STEP_NAME_OPSX_PROPOSE,
} from "../../constants.ts";
import type { Component, SessionEntry } from "../../types/host.ts";

/** The file the intent lives in, named once for the path match and for the fallback's join. */
const INTENT_FILE_NAME = "intent.md";

/** The marker pi's editor puts in front of an attached path, which its built-in tools strip. */
const AT_PREFIX = "@";

/** The home shorthand the host expands, alone and as the root of a path under it. */
const HOME_SHORTHAND = "~";
const HOME_ROOT = "~/";

/**
 * The one read this layer makes of the phase: the running step, the run that opened it, and whether an
 * input just opened it.
 *
 * `runId` is the identity of one accepted step instance, and it is the only form of that identity this
 * layer can use. The phase object was the first attempt and it does not survive a `/reload`: the
 * restored step is a new object in a new runtime while the run it belongs to is the same one, so the
 * routing phase mints an identifier at a true start and adopts the recorded one on every restore
 * (design Decision 2, d-verify2 C-1).
 */
interface StepPhase {
	step(): { name: string } | undefined;
	runId(): string | undefined;
	stepStartedByInput(): boolean;
}

/**
 * What one propose run collected, and whether it has already shown.
 *
 * Keyed by the run identifier, one entry per propose run this runtime has read, each two short strings
 * and a flag. The flag is not the answer to "has this propose shown": the session record is, because a
 * reload leaves this table empty. What the record cannot see is a tree move that landed back inside the
 * same run after the display was cut off the branch, which is the one case this flag still answers.
 */
interface StepRun {
	/** The last top-level `intent.md` this run touched — the primary target. */
	observed: string | undefined;
	/** The change name this run's opening input carried — the fallback's only input. */
	namedChange: string | undefined;
	/** Whether this runtime appended this run's intent, whatever the branch still carries. */
	shown: boolean;
}

/** The first argument of one command line, as the routing layer's single split reports it. */
interface CommandArgument {
	firstArgument: string;
}

/** Where a named change lives, or why this does not know — the verify layer's answer, structurally. */
type ChangeRootAnswer = { kind: "ok"; changeRoot: string } | { kind: "error"; reason: string };

interface IntentTranscriptOptions {
	/** The routing phase, read-only: the display follows the running step. */
	phase: StepPhase;
	/** Cuts the first argument out of one line of input. Injected: routing is a sibling layer. */
	parseCommandInput: (text: string) => CommandArgument | undefined;
	/** Reads `changeRoot` out of one `openspec status` answer. Injected: verify is a sibling layer. */
	parseChangeRoot: (stdout: string) => ChangeRootAnswer;
}

/**
 * One displayed intent: the file it came from, its whole text as it stood at display time, and the run
 * it was displayed for.
 *
 * The `runId` is a match key for the "already shown" reading and never drawn: the screen gets the path
 * and the text (design Decision 4).
 */
export interface IntentTranscriptData {
	path: string;
	content: string;
	runId: string;
}

/**
 * Register the intent transcript for this runtime.
 *
 * The renderer goes first on purpose: an entry this runtime cannot draw must never be appended, so a
 * host that refuses the renderer costs this layer its subscriptions rather than an undrawable record.
 */
export function registerIntentTranscript(pi: ExtensionAPI, options: IntentTranscriptOptions): void {
	pi.registerEntryRenderer<IntentTranscriptData>(INTENT_TRANSCRIPT_ENTRY_TYPE, renderIntentTranscript);

	// What each propose run collected, keyed by the identifier the routing phase gave that run.
	const runs = new Map<string, StepRun>();

	/**
	 * The run of the propose step now running, started empty the first time this runtime meets it, with its
	 * identifier. Undefined for a step that is not propose, which is this layer's whole gate on the phase.
	 */
	const proposeRun = (): { id: string; run: StepRun } | undefined => {
		if (options.phase.step()?.name !== STEP_NAME_OPSX_PROPOSE) return undefined;
		const id = options.phase.runId();
		// A propose the phase cannot name is one this layer cannot key its state on, and guessing a key is
		// how one propose ends up showing another's intent. Nothing is the answer there, as everywhere else.
		if (id === undefined) return undefined;
		const existing = runs.get(id);
		if (existing) return { id, run: existing };
		const started: StepRun = { observed: undefined, namedChange: undefined, shown: false };
		runs.set(id, started);
		return { id, run: started };
	};

	pi.on("input", (event) => {
		// A steer and a follow-up join the run in progress: they open no step and restart none.
		if (event.streamingBehavior !== undefined) return undefined;
		// The routing layer has already read this input, so "the input just opened the step" and "the
		// step is propose" together say the input was one of propose's own starters. No starter is
		// spelled out here: the step's name comes from the shared definitions the routing reads.
		if (!options.phase.stepStartedByInput()) return undefined;
		const current = proposeRun();
		if (!current) return undefined;
		current.run.observed = undefined;
		current.run.namedChange = options.parseCommandInput(event.text)?.firstArgument || undefined;
		return undefined;
	});

	pi.on("tool_call", (event, ctx) => {
		const current = proposeRun();
		if (!current) return undefined;
		const target = intentPathOf(event, ctx.cwd);
		if (target !== undefined) current.run.observed = target;
		return undefined;
	});

	pi.on("agent_before_settle", async (_event, ctx) => {
		// Only a terminal shows a transcript. RPC forwards every session event to its client, and a
		// print or json run has no screen to draw on, so neither appends (design Decision 4).
		if (ctx.mode !== EXTENSION_MODE_TUI) return undefined;
		const current = proposeRun();
		if (!current) return undefined;
		// Two records say this propose already showed. The session record is the answer for a runtime that
		// never saw the display, and an undo of a later input cannot fake it because the undo rewrites the
		// step record with the identifier of the run it went back to. This runtime's own flag is the answer
		// for a tree move that landed back inside the same run with the display cut off the branch.
		if (current.run.shown || alreadyShown(ctx.sessionManager.getBranch(), current.id)) return undefined;
		const target = await resolveTarget(pi, ctx.cwd, current.run.observed, current.run.namedChange, options.parseChangeRoot);
		if (target === undefined) return undefined;
		let content: string;
		try {
			content = await readFile(target, "utf8");
		} catch {
			// A target that cannot be read is no target: the run is not made to fail over a display.
			return undefined;
		}
		pi.appendEntry<IntentTranscriptData>(INTENT_TRANSCRIPT_ENTRY_TYPE, { path: target, content, runId: current.id });
		current.run.shown = true;
		return undefined;
	});
}

/**
 * A path argument spelled the way the host's own tools spell it.
 *
 * A model writes `@openspec/changes/<name>/intent.md` as often as the bare path, and pi's built-in
 * read, write, and edit accept both: they take one leading `@` off and expand a leading `~` before they
 * resolve anything. Matching the raw argument left `@openspec` a literal directory, so the file the run
 * had just read was recorded under a path that does not exist, the read at the settle boundary failed,
 * and nothing was shown (d-verify1 C-2). The host exports no normalizer, so the rule is mirrored here
 * rather than imported (host `docs/extensions.md`: built-in tools strip a leading `@` before resolving
 * paths, and a custom tool that accepts a path normalizes it as well).
 *
 * `home` is the directory the shorthand stands for, and only a test passes one: a running session has no
 * say over its own home, and `os.homedir()` does not follow `HOME`, so the two shorthand branches cannot
 * be reached from an end-to-end case without it (d-verify2 G-2). The function is exported for those cases
 * and stays pure.
 */
export function observedPath(raw: string, home = homedir()): string {
	const value = raw.startsWith(AT_PREFIX) ? raw.slice(AT_PREFIX.length) : raw;
	if (value === HOME_SHORTHAND) return home;
	if (value.startsWith(HOME_ROOT)) return path.join(home, value.slice(HOME_ROOT.length));
	return value;
}

/**
 * The absolute path of an `intent.md` this call names, or undefined when it names none.
 *
 * Only a top-level read, write, or edit counts: a nested call carries `parentToolCallId`, and those
 * are the bash and tsrepl reads the specification leaves out (design Decision 2). The rule reads as a
 * glob — an `intent.md` under at least one directory component — so a bare `intent.md` in the session
 * directory is not a change's intent file. The argument is spelled the way the host's tools spell it
 * first, separators are read both ways, and a relative path is resolved against the session's working
 * directory, so what is recorded is the file the run wrote.
 */
function intentPathOf(event: ToolCallEvent, cwd: string): string | undefined {
	if (event.parentToolCallId !== undefined) return undefined;
	if (event.toolName !== "read" && event.toolName !== "write" && event.toolName !== "edit") return undefined;
	const raw = (event.input as { path?: unknown }).path;
	if (typeof raw !== "string" || raw === "") return undefined;
	const named = observedPath(raw);
	const segments = named.split(/[/\\]+/u).filter((segment) => segment !== "" && segment !== ".");
	if (segments.at(-1) !== INTENT_FILE_NAME || segments.length < 2) return undefined;
	return path.resolve(cwd, named);
}

/**
 * Whether this run already put its intent on the transcript, read off the session record.
 *
 * Matched on the run identifier rather than on a position, which is what the record has to be read by
 * (d-verify2 C-1). The position reading — "an entry after the newest step record" — failed twice over:
 * an undo of a later input rewrites the step record, so the display the propose now running already made
 * sits *before* it and looks like a step that has never shown; and a new step of the same name, undone
 * without a record of its own, leaves the newest record naming the run that stopped, which a continuing
 * run then displays over. A run identifier says neither: it is written by the routing layer on the step
 * record and by this layer on the display, and a new propose is a new one.
 */
function alreadyShown(branch: readonly SessionEntry[], runId: string): boolean {
	return branch.some(
		(entry) =>
			entry.type === "custom" && entry.customType === INTENT_TRANSCRIPT_ENTRY_TYPE && displayedRunId(entry.data) === runId,
	);
}

/** The run identifier a stored display carries, or undefined when it carries none. */
function displayedRunId(data: unknown): string | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const runId = (data as Record<string, unknown>).runId;
	return typeof runId === "string" ? runId : undefined;
}

/**
 * Where the intent to show lives, or undefined when nothing names it.
 *
 * The observed path wins. Only when the run touched no `intent.md` through a tool does the change name
 * the step's opening input carried get a look, through the CLI's own answer about where that change
 * lives — the same delegation the `%` completion makes, and for the same reason: the CLI decides what
 * a change name is, not this layer. Every way that read can fail ends as "no target": a CLI that is
 * not there, a non-zero exit, a timeout, an answer without a `changeRoot` (design Decision 3).
 */
async function resolveTarget(
	pi: ExtensionAPI,
	cwd: string,
	observed: string | undefined,
	namedChange: string | undefined,
	parseChangeRoot: (stdout: string) => ChangeRootAnswer,
): Promise<string | undefined> {
	if (observed !== undefined) return observed;
	if (namedChange === undefined) return undefined;
	let answer: ExecResult;
	try {
		answer = await pi.exec(OPENSPEC_CLI_NAME, ["status", "--change", namedChange, "--json"], {
			cwd,
			timeout: OPENSPEC_CLI_TIMEOUT_MS,
		});
	} catch {
		return undefined;
	}
	// `killed` is how the host reports a timeout and an abort alike; either way there is no answer.
	if (answer.killed || answer.code !== 0) return undefined;
	const parsed = parseChangeRoot(answer.stdout);
	if (parsed.kind !== "ok") return undefined;
	const root = path.isAbsolute(parsed.changeRoot) ? parsed.changeRoot : path.resolve(cwd, parsed.changeRoot);
	return path.join(root, INTENT_FILE_NAME);
}

/**
 * Draw one transcript entry: the path over the whole intent, always in full.
 *
 * `expanded` is ignored — what was asked for is the whole file — and nothing here throws. The host
 * draws an error box for a renderer that does, and a transcript that cannot be drawn is no reason to
 * take the conversation down with it (design Decision 4).
 */
function renderIntentTranscript(
	entry: CustomEntry<IntentTranscriptData>,
	_options: EntryRenderOptions,
	theme: Theme,
): Component | undefined {
	try {
		const data = entry.data;
		const target = typeof data?.path === "string" ? data.path : "";
		const content = typeof data?.content === "string" ? data.content : "";
		const box = new Box(1, 0);
		box.addChild(new Text(theme.fg("accent", target), 0, 0));
		box.addChild(new Markdown(content, 0, 0, getMarkdownTheme()));
		return box;
	} catch {
		return undefined;
	}
}