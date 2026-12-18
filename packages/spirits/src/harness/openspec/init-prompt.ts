/**
 * The one-time offer to set OpenSpec up in a project that has no `openspec/` root.
 *
 * A directory with no root is where the `/opsx-*` steps have nothing to work on, and the fix is one
 * command — but that command writes into two shared places: it puts skills under `~/.agents/skills`,
 * which other agent products read, and OpenSpec's own reconcile removes generated files it recognizes
 * (design Context F-2 and F-12). So the offer is asked once per directory, only in a conversation a
 * person can answer, and only where the CLI itself says there is no root. Running it is refused whenever
 * the existing files cannot be confirmed untouched.
 *
 * A refusal and an unanswered dialog are recorded in `<agentDir>/openspec-bootstrap.json` so the question
 * does not come back on the next start. Nothing here can hold a session open or fail one: every path ends
 * in a notice or in silence.
 */

import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExtensionAPI, ExtensionContext, SessionStartEvent } from "@earendil-works/pi-coding-agent";
import { openspecChildEnv } from "./detect.ts";
import {
	escapeTerminalControlChars,
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
	OPENSPEC_INIT_PROFILE_LINE,
	OPENSPEC_INIT_QUESTION,
	OPENSPEC_INIT_RELOAD_LINE,
	OPENSPEC_MANUAL_SETUP_GUIDANCE,
	OPENSPEC_ROOT_DIRECTORY_NAME,
} from "../../constants.ts";

/** The record of the directories this machine stopped asking about, kept in the agent directory. */
const BOOTSTRAP_RECORD_FILE = "openspec-bootstrap.json";

/** The key of the refusal list inside that record. */
const REFUSED_KEY = "refused";

/** The `session_start` reason that opens a conversation a person can answer (design Decision 6). */
const START_REASON_STARTUP = "startup";

/** The run mode with a dialog to show; RPC, print, and json have nobody to ask (F-15). */
const MODE_TUI = "tui";

/** How long the confirmation waits before it reads as no answer. Unit: milliseconds. */
const CONFIRM_TIMEOUT_MS = 30_000;

/** The project prompt directory OpenSpec's reconcile writes into and prunes (F-2). */
const PROJECT_PROMPT_DIR = path.join(".pi", "prompts");

/** The project skill directory the same reconcile prunes (F-2). */
const PROJECT_SKILL_DIR = path.join(".pi", "skills");

/** Name prefix of the generated prompt files an existing project may hold (`opsx-*`). */
const GENERATED_PROMPT_PREFIX = "opsx-";

/** Name prefix of the generated skill directories an existing project may hold. */
const GENERATED_SKILL_PREFIX = "openspec-";

/** The shared skill location `--scope global` writes, under the home and inside a project (F-12). */
const SHARED_SKILLS_DIR = path.join(".agents", "skills");

/** Another agent product's skill directory, which the same install step rewrites links in (F-12). */
const CLAUDE_SKILLS_DIR = path.join(".claude", "skills");

/** Command files the migrate step prunes under the same generated-prompt names (`opsx-*.md`). */
const PROJECT_COMMAND_DIR = path.join(".claude", "commands");

/** Another agent product's machine-wide skill folder, which the global install also writes into (F-12). */
const GEMINI_SKILLS_DIR = path.join(".gemini", "config", "skills");

/**
 * The directories OpenSpec's own install and migrate step writes into, each with the name prefix of the
 * entries it treats as its own. `undefined` means every entry of a directory that source owns outright.
 */
const MIGRATED_ENTRY_DIRS: readonly [string, string | undefined][] = [
	[PROJECT_PROMPT_DIR, GENERATED_PROMPT_PREFIX],
	[PROJECT_SKILL_DIR, GENERATED_SKILL_PREFIX],
	[SHARED_SKILLS_DIR, undefined],
	[CLAUDE_SKILLS_DIR, undefined],
	[PROJECT_COMMAND_DIR, GENERATED_PROMPT_PREFIX],
];

/**
 * The skill locations under the home that a `--scope global` run installs into and prunes: the shared tree
 * plus the folders of the agent products whose own name the profile install counts (F-12). Each is read
 * with the prefix OpenSpec treats as its own, so a skill of the person's own is not a reason to stop; the
 * shared tree, which that install owns outright, is.
 */
const MACHINE_SKILL_DIRS: readonly [string, string | undefined][] = [
	[SHARED_SKILLS_DIR, undefined],
	[CLAUDE_SKILLS_DIR, GENERATED_SKILL_PREFIX],
	[GEMINI_SKILLS_DIR, GENERATED_SKILL_PREFIX],
];

/** The phrase marking a skipped skill inside OpenSpec's own answer (F-11). */
const SKILL_SKIPPED_MARKER = "スキップしました";

/** The code the CLI answers with when it found no root, the only case worth asking about (F-9). */
const NO_ROOT_CODE = "no_openspec_root";

/** The title of the dialog and of every notice this layer sends. */
const DIALOG_TITLE = "OpenSpec";

/** The heading of the notice shown when the consent could not be acted on. */
const SKIPPED_TITLE = "spirits did not run openspec init here";

/** The heading of the success notice. */
const DONE_TITLE = "spirits: OpenSpec was initialized for this project";

/** The heading of the failure notice. */
const FAILED_TITLE = "spirits: OpenSpec initialization failed";

/** The reason text for a call that outlived its deadline. */
const TIMEOUT_DETAILS = "the openspec CLI did not answer before the timeout";

/** The reason text for a call that could not be started at all. */
const UNAVAILABLE_DETAILS = "the openspec CLI could not be executed";

/** What one openspec process answered: its text, a non-zero exit, a timeout, or no process at all. */
export type OpenspecProcess =
	| { kind: "output"; stdout: string; stderr: string }
	| { kind: "exit"; code: number; stdout: string; stderr: string }
	| { kind: "timeout" }
	| { kind: "unavailable" };

/** One openspec process started in `cwd` with the environment the caller hands over. Injectable by design. */
export type OpenspecProcessRunner = (
	args: readonly string[],
	options: { cwd: string; timeoutMs: number; env?: Record<string, string | undefined> },
) => Promise<OpenspecProcess>;

export interface OpenspecInitPromptOptions {
	agentDir: string;
	/** The OpenSpec detection this process shares with the prompt supply. */
	detected: () => Promise<boolean>;
	/** The session's directory: where `init` would run, and the key of the refusal record. */
	cwd: () => string;
	/** The home directory the shared skill location hangs under. */
	home: string;
	/** Process spawner. Defaults to {@link spawnOpenspecProcess}. */
	run?: OpenspecProcessRunner;
	/** How long each openspec process may run. Unit: milliseconds. */
	timeoutMs?: number;
	/** How long the confirmation waits before it counts as no answer. Unit: milliseconds. */
	confirmTimeoutMs?: number;
}

/**
 * Register the `session_start` handler that offers the initialization.
 *
 * One offer per registration: an answered dialog, a refused one, and an unanswered one all end the
 * conversation for this load, and the last two are recorded so later starts stay quiet too.
 */
export function registerOpenspecInitPrompt(pi: ExtensionAPI, options: OpenspecInitPromptOptions): void {
	// The layer's switch is read by the entry, which gates this registration and the prompt supply
	// together (design Decision 10).
	const run = options.run ?? spawnOpenspecProcess;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	const confirmTimeoutMs = options.confirmTimeoutMs ?? CONFIRM_TIMEOUT_MS;
	let settled = false;
	pi.on("session_start", async (event: SessionStartEvent, ctx: ExtensionContext): Promise<void> => {
		if (settled) return;
		settled = true;
		try {
			await offerOpenspecInit(options, { run, timeoutMs, confirmTimeoutMs }, event, ctx);
		} catch {
			// An offer that cannot be made is not a session failure, and it wrote nothing.
		}
	});
}

/** The whole exchange, in the order the decision is made (design Decision 6). */
async function offerOpenspecInit(
	options: OpenspecInitPromptOptions,
	settings: { run: OpenspecProcessRunner; timeoutMs: number; confirmTimeoutMs: number },
	event: SessionStartEvent,
	ctx: ExtensionContext,
): Promise<void> {
	// (a) Only a conversation a person can answer, and only a host that has the dialog at all: an RPC
	//     start would wait on nobody, and a host without `confirm` has nothing to answer with (F-15).
	if (ctx.mode !== MODE_TUI) return;
	if (typeof ctx.ui.confirm !== "function") return;
	if (event.reason !== START_REASON_STARTUP) return;
	const cwd = options.cwd();
	if (cwd === "") return;
	// (b) No OpenSpec to set up with, nothing to offer.
	if (!(await options.detected())) return;
	// (c) A root in this directory or above it, read before anything is asked. The listing below is what the
	//     question turns on, but a tree that already holds an `openspec/` must not be asked about even when
	//     the CLI's answer cannot see it, and a walk that cannot say is left alone too.
	if ((await openspecRootState(cwd)) !== false) return;
	// (d) Only where the CLI's own answer names the missing root. The CLI prints that answer and exits 1,
	//     so both shapes can carry it, while an unrelated failure carries none: an `init` started on an
	//     indeterminate answer is how an existing root gets touched.
	const listing = await settings.run(["list", "--json"], { cwd, timeoutMs: settings.timeoutMs, env: openspecChildEnv(process.env) });
	if (!answersNoRoot(listing)) return;
	// (e) This directory was already answered, or nobody answered it.
	if (await wasRefused(options.agentDir, cwd)) return;
	// (f) Ask, with a deadline. A dialog shown without one is held open until something closes it (F-15),
	//     so the deadline goes to the dialog itself and the wait is raced on top of it.
	const consent = await askForConsent(ctx, settings.confirmTimeoutMs);
	if (consent !== true) {
		await recordRefusal(options.agentDir, cwd);
		return;
	}
	// (g) Consent buys a run only where the existing files can be confirmed untouched. The tree may have
	//     moved since the read before the dialog, so the root is looked for again there.
	const unsafe = await unchangedCheck(options, cwd);
	if (unsafe !== undefined) {
		ctx.ui.notify(`${SKIPPED_TITLE} (${escapeTerminalControlChars(unsafe)}). ${OPENSPEC_MANUAL_SETUP_GUIDANCE}`, "warning");
		return;
	}
	await runInit(options, settings, cwd, ctx);
}

/**
 * The dialog's answer, or `undefined` once the deadline passes.
 *
 * The dialog is given the deadline as its own option: a host that shows a dialog without one holds it open
 * until something closes it (F-15), and an unanswered dialog must not sit there for the rest of the
 * session. A test hands in a dialog of its own, which may answer late or never, so the wait is raced as
 * well — the deadline answers for the person either way. No answer and no are the same decision.
 */
async function askForConsent(ctx: ExtensionContext, timeoutMs: number): Promise<boolean | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), timeoutMs);
	});
	try {
		return await Promise.race([ctx.ui.confirm(DIALOG_TITLE, OPENSPEC_INIT_QUESTION, { timeout: timeoutMs }), deadline]);
	} catch {
		// A host whose dialog throws did not answer either.
		return undefined;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/** Whether one `openspec list --json` answer names the missing root as its reason (F-9). */
export function answersNoRoot(answer: OpenspecProcess): boolean {
	// A timeout and a process that would not start carry no answer at all; the exit code of one that did
	// answer is not the test, because the CLI exits non-zero on the missing root it reports here.
	if (answer.kind !== "output" && answer.kind !== "exit") return false;
	let parsed: unknown;
	try {
		parsed = JSON.parse(answer.stdout);
	} catch {
		return false;
	}
	if (typeof parsed !== "object" || parsed === null) return false;
	const record = parsed as Record<string, unknown>;
	if (record.root !== null) return false;
	const statuses = record.status;
	if (!Array.isArray(statuses)) return false;
	return statuses.some((entry) => typeof entry === "object" && entry !== null && (entry as Record<string, unknown>).code === NO_ROOT_CODE);
}

/**
 * Why running `init` here is not safe, or undefined when every existing file is confirmed untouched.
 *
 * A directory this check cannot read is not an empty one: "nothing would change" is unproven there, so it
 * answers like the files it holds rather than like their absence (F-2, F-12).
 */
async function unchangedCheck(options: OpenspecInitPromptOptions, cwd: string): Promise<string | undefined> {
	// The root check again, in case the tree moved while the dialog was open.
	if ((await openspecRootState(cwd)) !== false) return "this tree holds, or cannot be shown to be free of, an openspec/ directory";
	// The reconcile prunes generated files it recognizes, and this project holds some (F-2, F-3).
	for (const [directory, prefix] of MIGRATED_ENTRY_DIRS) {
		const target = path.join(cwd, directory);
		const names = await readNames(target);
		if (names === undefined) return `${target} could not be read`;
		if (names.length > 0 && (prefix === undefined || names.some((name) => name.startsWith(prefix)))) {
			return `${target} holds files OpenSpec may treat as generated`;
		}
	}
	// Each skill location the global install writes into can lose what is already there (F-12). A dedicated
	// folder is only in the way when it holds the names that install recognises; the shared tree is its own.
	for (const [directory, prefix] of MACHINE_SKILL_DIRS) {
		const underHome = path.join(options.home, directory);
		const names = await readNames(underHome);
		if (names === undefined) return `${underHome} could not be read`;
		if (names.some((name) => prefix === undefined || name.startsWith(prefix))) {
			return `${underHome} already holds skills`;
		}
	}
	return undefined;
}

/**
 * Whether `cwd` or an ancestor holds an `openspec/` directory: `true`, `false`, or `undefined` when a step
 * of the walk could not be read. A root that cannot be ruled out is a project that may already be set up,
 * which is the one tree the question must never appear in.
 */
async function openspecRootState(cwd: string): Promise<boolean | undefined> {
	let directory = path.resolve(cwd);
	for (;;) {
		const state = await probeDirectory(path.join(directory, OPENSPEC_ROOT_DIRECTORY_NAME));
		if (state !== false) return state;
		const parent = path.dirname(directory);
		if (parent === directory) return false;
		directory = parent;
	}
}

/** The names of one directory, undefined when it cannot be read, and none only when it is absent. */
async function readNames(directory: string): Promise<string[] | undefined> {
	try {
		return await readdir(directory);
	} catch (error) {
		return isAbsent(error) ? [] : undefined;
	}
}

/** The code of a path that is not there, as opposed to one this process may not read. */
function isAbsent(error: unknown): boolean {
	return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

/** Whether a path is a directory, or `undefined` when the filesystem would not say. */
async function probeDirectory(target: string): Promise<boolean | undefined> {
	try {
		return (await stat(target)).isDirectory();
	} catch (error) {
		return isAbsent(error) ? false : undefined;
	}
}

/**
 * Length of a refusal-record key: the first 16 hex digits of the resolved path's SHA-256.
 *
 * Changing this orphans every refusal already recorded — an answered directory would key differently
 * and the prompt would ask it again — so the value is frozen by the record file, not by this reader.
 */
const REFUSAL_KEY_LENGTH = 16;

/** The key of one cwd in the refusal record: its resolved path, hashed so the key holds no separator. */
function refusalKey(cwd: string): string {
	return createHash("sha256").update(path.resolve(cwd)).digest("hex").slice(0, REFUSAL_KEY_LENGTH);
}

/** Read the recorded refusals, or none when the record is missing or unreadable. */
async function readRefusals(agentDir: string): Promise<string[]> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(await readFile(path.join(agentDir, BOOTSTRAP_RECORD_FILE), "utf8"));
	} catch {
		return [];
	}
	if (typeof parsed !== "object" || parsed === null) return [];
	const value = (parsed as Record<string, unknown>)[REFUSED_KEY];
	if (!Array.isArray(value)) return [];
	return value.filter((entry): entry is string => typeof entry === "string");
}

/** Whether this directory was answered with no before. */
async function wasRefused(agentDir: string, cwd: string): Promise<boolean> {
	return (await readRefusals(agentDir)).includes(refusalKey(cwd));
}

/** Add this directory to the refusal record; a record that will not take the write keeps what it had. */
async function recordRefusal(agentDir: string, cwd: string): Promise<void> {
	const key = refusalKey(cwd);
	const current = await readRefusals(agentDir);
	if (current.includes(key)) return;
	try {
		await writeFile(path.join(agentDir, BOOTSTRAP_RECORD_FILE), `${JSON.stringify({ [REFUSED_KEY]: [...current, key] }, null, 2)}\n`, "utf8");
	} catch {
		// The next start asks again. That is the cost of a record that will not write, not a failure.
	}
}

/** Run `openspec init --scope global --tools pi <cwd>` and report the answer once (spec / 同意したときだけ初期化する). */
async function runInit(
	options: OpenspecInitPromptOptions,
	settings: { run: OpenspecProcessRunner; timeoutMs: number },
	cwd: string,
	ctx: ExtensionContext,
): Promise<void> {
	// The child copies the session's environment plus the telemetry switch; the parent and OpenSpec's own
	// user settings stay as they were (design Decision 6, F-14).
	const result = await settings.run(["init", "--scope", "global", "--tools", "pi", cwd], {
		cwd,
		timeoutMs: settings.timeoutMs,
		env: openspecChildEnv(process.env),
	});
	// The CLI's own words go to the notice either way, and they are external text: a path or a diagnostic
	// with a control sequence must not reach the terminal raw on the branch that succeeded (spec /
	// 通知は制御文字を防ぐ).
	const details = escapeTerminalControlChars(processDetails(result), { keepNewlines: true });
	if (result.kind === "output" && !details.includes(SKILL_SKIPPED_MARKER)) {
		ctx.ui.notify([DONE_TITLE, OPENSPEC_INIT_PROFILE_LINE, OPENSPEC_INIT_RELOAD_LINE, details].filter((line) => line !== "").join("\n"), "info");
		return;
	}
	// A non-zero exit, a skipped skill, a timeout, or an unstartable process: no retry, no `--force`, and
	// no overwrite of whatever the run may already have placed (F-11, F-13).
	ctx.ui.notify(`${FAILED_TITLE}. ${details}. spirits will not re-run it.`, "warning");
}

/** What the process said, or why there is nothing to read. */
function processDetails(result: OpenspecProcess): string {
	if (result.kind === "timeout") return TIMEOUT_DETAILS;
	if (result.kind === "unavailable") return UNAVAILABLE_DETAILS;
	return `${result.stdout}\n${result.stderr}`.trim();
}

/**
 * Run one openspec command through `Bun.spawn` in the given directory, killing it at the deadline.
 *
 * The environment is the caller's copy, which is how a child of spirits can be held to
 * the telemetry switch that {@link openspecChildEnv} adds, without touching the process's own
 * environment (design Decision 6).
 */
export const spawnOpenspecProcess: OpenspecProcessRunner = async (args, options) => {
	const env = options.env ?? openspecChildEnv(process.env);
	let proc: ReturnType<typeof Bun.spawn>;
	try {
		proc = Bun.spawn({ cmd: [OPENSPEC_CLI_NAME, ...args], cwd: options.cwd, stdout: "pipe", stderr: "pipe", env });
	} catch {
		return { kind: "unavailable" };
	}
	const killer = setTimeout(() => proc.kill(), options.timeoutMs);
	const streams = proc as unknown as { stdout: ReadableStream<Uint8Array>; stderr: ReadableStream<Uint8Array> };
	try {
		const settled = await Promise.race([
			proc.exited.then(async (code) => ({
				done: true as const,
				code,
				stdout: await new Response(streams.stdout).text(),
				stderr: await new Response(streams.stderr).text(),
			})),
			new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false as const }), options.timeoutMs)),
		]);
		if (!settled.done) return { kind: "timeout" };
		if (settled.code !== 0) return { kind: "exit", code: settled.code, stdout: settled.stdout, stderr: settled.stderr };
		return { kind: "output", stdout: settled.stdout, stderr: settled.stderr };
	} catch {
		proc.kill();
		return { kind: "unavailable" };
	} finally {
		clearTimeout(killer);
	}
};
