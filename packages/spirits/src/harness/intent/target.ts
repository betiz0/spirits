/**
 * Which `intent.md` a propose run is about, and nothing else.
 *
 * Two readers need the same answer: the transcript, which shows the intent once per run, and the edit
 * HTML, which writes a page next to it (`html.ts`). Neither of them may hold its own copy of the
 * candidate, because then the screen and the page could name different changes (design Decision 2). So
 * the observation lives here, written by the subscriptions `transcript.ts` already owns, and read back
 * through {@link IntentTargetTracker.resolve}.
 *
 * The answer is two-step, in the order the specification fixes: what the run touched through a
 * top-level `read` / `write` / `edit` wins, and only a run that touched nothing asks the `openspec` CLI
 * where the change its opening input named lives. The CLI is asked on every `resolve()` and never
 * remembered across runs: a `changeRoot` carried into the next run is a write into a directory the
 * change may have left (design Decision 3).
 *
 * Every failure is "no target", and no more: the step is not propose, the run has no identifier, the
 * file is no `intent.md`, the CLI is absent, exits non-zero, times out, or answers without a
 * `changeRoot`.
 */

import path from "node:path";
import { homedir } from "node:os";
import type { ExecOptions, ExecResult, InputEvent, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { INTENT_FILE_NAME, OPENSPEC_CLI_NAME, OPENSPEC_CLI_TIMEOUT_MS, STEP_NAME_OPSX_PROPOSE } from "../../constants.ts";
import type { ChangeRootAnswer } from "../../shared/change-root-answer.ts";

/** The marker pi's editor puts in front of an attached path, which its built-in tools strip. */
const AT_PREFIX = "@";

/** The home shorthand the host expands, alone and as the root of a path under it. */
const HOME_SHORTHAND = "~";
const HOME_ROOT = "~/";

/**
 * The one read this tracker makes of the phase: the running step, the run that opened it, and whether an
 * input just opened it.
 *
 * `runId` is the identity of one accepted step instance, and it is the only form of that identity this
 * layer can use. The phase object was the first attempt and it does not survive a `/reload`: the
 * restored step is a new object in a new runtime while the run it belongs to is the same one, so the
 * routing phase mints an identifier at a true start and adopts the recorded one on every restore
 * (design Decision 2, d-verify2 C-1).
 */
export interface IntentStepPhase {
	step(): { name: string } | undefined;
	runId(): string | undefined;
	stepStartedByInput(): boolean;
}

/**
 * The host's `exec`, cut to the one call this makes.
 *
 * Injected rather than reached for: the HTML layer needs the same resolution and gets it from the entry,
 * which is also the only place that knows both `pi.exec` and the sibling layer that reads the answer.
 */
export type IntentExec = (command: string, args: string[], options?: ExecOptions) => Promise<ExecResult>;

export interface IntentTargetTrackerOptions {
	/** The routing phase, read-only: a propose's observation belongs to the run that made it. */
	phase: IntentStepPhase;
	/** Cuts the first argument out of one line of input. Injected: routing is a sibling layer. */
	parseCommandInput: (text: string) => { firstArgument: string } | undefined;
	/** Reads `changeRoot` out of one `openspec status` answer. Injected: verify is a sibling layer. */
	parseChangeRoot: (stdout: string) => ChangeRootAnswer;
	/** Runs the CLI. Injected for the same reason as {@link IntentExec}. */
	exec: IntentExec;
}

/** What one propose run collected. */
interface StepRun {
	/** The last top-level `intent.md` this run touched — the primary target. */
	observed: string | undefined;
	/** The change name this run's opening input carried — the fallback's only input. */
	namedChange: string | undefined;
}

/**
 * What each propose run touched, and where its intent lives.
 *
 * Both intent readers read this one object, and only the subscriptions of `transcript.ts` write it, so
 * the screen and the edit page cannot end up pointing at different files (design Decision 2).
 */
export interface IntentTargetTracker {
	/**
	 * The propose run the phase is on, or undefined when nothing here can be keyed.
	 *
	 * A caller that has to name a run — the display, which writes the identifier on its entry — asks
	 * this, because "is a propose running" and "which run" are the one gate this tracker owns.
	 */
	currentRunId(): string | undefined;
	/** Fold one input into the run it belongs to: a starter clears and names, a steer leaves alone. */
	noteInput(event: InputEvent): void;
	/** Fold one tool call into the run that made it. */
	observe(event: ToolCallEvent, cwd: string): void;
	/**
	 * Where one run's intent lives, or undefined when nothing names it. Asked of the CLI every time.
	 */
	resolve(cwd: string, runId: string): Promise<string | undefined>;
}

/**
 * Build the tracker one runtime shares between the intent display and the intent edit page.
 *
 * The state is a map of two short strings per propose run, keyed by the identifier the routing phase
 * gave that run. It answers "which file" only — whether a run has already shown is the display's own
 * fact and stays in `transcript.ts`.
 */
export function createIntentTargetTracker(options: IntentTargetTrackerOptions): IntentTargetTracker {
	const runs = new Map<string, StepRun>();

	/**
	 * The run of the propose step now running, started empty the first time this runtime meets it.
	 * Undefined for a step that is not propose, which is this tracker's whole gate on the phase.
	 */
	function runningRun(): { id: string; run: StepRun } | undefined {
		const id = currentRunId();
		// A propose the phase cannot name is one this tracker cannot key its state on, and guessing a key is
		// how one propose ends up showing another's intent. Nothing is the answer there, as everywhere else.
		if (id === undefined) return undefined;
		const existing = runs.get(id);
		if (existing) return { id, run: existing };
		const started: StepRun = { observed: undefined, namedChange: undefined };
		runs.set(id, started);
		return { id, run: started };
	}

	function currentRunId(): string | undefined {
		if (options.phase.step()?.name !== STEP_NAME_OPSX_PROPOSE) return undefined;
		return options.phase.runId();
	}

	return {
		currentRunId,

		noteInput(event) {
			// A steer and a follow-up join the run in progress: they open no step and restart none.
			if (event.streamingBehavior !== undefined) return;
			// The routing layer has already read this input, so "the input just opened the step" and "the
			// step is propose" together say the input was one of propose's own starters. No starter is
			// spelled out here: the step's name comes from the shared definitions the routing reads.
			if (!options.phase.stepStartedByInput()) return;
			const current = runningRun();
			if (current === undefined) return;
			current.run.observed = undefined;
			current.run.namedChange = options.parseCommandInput(event.text)?.firstArgument || undefined;
		},

		observe(event, cwd) {
			const current = runningRun();
			if (current === undefined) return;
			const target = intentPathOf(event, cwd);
			if (target !== undefined) current.run.observed = target;
		},

		async resolve(cwd, runId) {
			const run = runs.get(runId);
			if (run?.observed !== undefined) return run.observed;
			const namedChange = run?.namedChange;
			if (namedChange === undefined) return undefined;
			let answer: ExecResult;
			try {
				answer = await options.exec(OPENSPEC_CLI_NAME, ["status", "--change", namedChange, "--json"], {
					cwd,
					timeout: OPENSPEC_CLI_TIMEOUT_MS,
				});
			} catch {
				return undefined;
			}
			// `killed` is how the host reports a timeout and an abort alike; either way there is no answer.
			if (answer.killed || answer.code !== 0) return undefined;
			const parsed = options.parseChangeRoot(answer.stdout);
			if (parsed.kind !== "ok") return undefined;
			const root = path.isAbsolute(parsed.changeRoot) ? parsed.changeRoot : path.resolve(cwd, parsed.changeRoot);
			return path.join(root, INTENT_FILE_NAME);
		},
	};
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
