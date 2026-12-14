/**
 * Whether an OpenSpec CLI this spirits can use is on `PATH`.
 *
 * The answer comes from running `openspec --version` and reading a bare version number, because the
 * ways OpenSpec reaches a machine differ too much for any single other place to be the test: the
 * standalone binary carries no `node_modules`, an npm install carries one, and `which` says nothing
 * about whether what it found runs or which release it is (design Decision 1). The package the
 * executable came from is never read — a fork and the upstream CLI are the same tool here.
 *
 * Everything the verdict rests on is injectable: `spawn` for the process, `timeoutMs` for how long to
 * wait, and `minVersion` for the boundary. {@link sharedOpenspecDetector} hands the whole process one
 * result, so a session that asks in several places starts one process; a run that times out is not
 * retried either.
 */

import {
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
	OPENSPEC_MIN_VERSION,
	OPENSPEC_TELEMETRY_ENV,
	OPENSPEC_TELEMETRY_OFF,
} from "../../constants.ts";

/** What one `openspec` run answers: its stdout, a non-zero exit, a timeout, or no process at all. */
export type OpenspecCliRun =
	| { kind: "output"; stdout: string }
	| { kind: "exit"; code: number; stderr: string }
	| { kind: "timeout" }
	| { kind: "unavailable" };

/** Runs one openspec command and waits at most the timeout for it. Injectable by design. */
export type OpenspecCliRunner = (args: readonly string[], timeoutMs: number) => Promise<OpenspecCliRun>;

/**
 * The environment one openspec child runs with: the given base plus the telemetry switch.
 *
 * Both spawners build their child's environment here, so no call site can start a process that reports
 * usage (design Decision 6, F-14). The base object itself is never written to: spirits' own environment
 * and OpenSpec's user settings stay as they were.
 */
export function openspecChildEnv(base: Record<string, string | undefined>): Record<string, string | undefined> {
	return { ...base, [OPENSPEC_TELEMETRY_ENV]: OPENSPEC_TELEMETRY_OFF };
}

/** A bare version, which is what `openspec --version` prints. Anything else cannot be read. */
const BARE_VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

/** Compare two dotted versions of the same segment count: negative below, 0 equal, positive above. */
function compareVersions(left: readonly number[], right: readonly number[]): number {
	for (let index = 0; index < right.length; index += 1) {
		const difference = (left[index] ?? 0) - (right[index] ?? 0);
		if (difference !== 0) return difference;
	}
	return 0;
}

/** The version segments of a bare `major.minor.patch`, or undefined when the text is anything else. */
function versionSegments(text: string): number[] | undefined {
	const match = BARE_VERSION_PATTERN.exec(text.trim());
	if (match === null) return undefined;
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Run `openspec --version` and say whether the answer is a version at or above {@link minVersion}.
 *
 * A command that will not start, one that exits non-zero, one that answers with anything but a bare
 * version, and one that outlives the timeout all answer "not installed" — the safe side, which leaves
 * the supply off and every other spirits feature alone (spec `openspec-integration` / OpenSpec CLI の検出).
 */
export async function isOpenspecInstalled(
	options: { spawn?: OpenspecCliRunner; timeoutMs?: number; minVersion?: string } = {},
): Promise<boolean> {
	const run = options.spawn ?? spawnOpenspec;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	const minimum = versionSegments(options.minVersion ?? OPENSPEC_MIN_VERSION) ?? [0, 0, 0];
	const result = await run(["--version"], timeoutMs);
	if (result.kind !== "output") return false;
	const version = versionSegments(result.stdout);
	if (version === undefined) return false;
	return compareVersions(version, minimum) >= 0;
}

/** The slot of the process's OpenSpec verdict, keyed so no other module can collide with it. */
export const OPENSPEC_DETECTION_SLOT = Symbol.for("spirits.openspec.detected");

/**
 * The detector every OpenSpec registration in this process shares.
 *
 * A reload evaluates the extension bundle again, and the host re-imports it rather than reusing the
 * instance, so a verdict held inside one evaluation is not shared with the next one: `/reload` would run
 * a second `openspec --version`. The verdict does not change during a session, so it lives on
 * `globalThis`, where a reloaded module finds the answer it already has (spec `openspec-integration` /
 * OpenSpec CLI の検出: 検出は 1 プロセスにつき 1 回まで).
 */
export function sharedOpenspecDetector(
	options: { spawn?: OpenspecCliRunner; timeoutMs?: number; minVersion?: string } = {},
): () => Promise<boolean> {
	const holder = globalThis as Record<PropertyKey, unknown>;
	const held = holder[OPENSPEC_DETECTION_SLOT];
	if (typeof held === "function") return held as () => Promise<boolean>;
	const detector = createOpenspecDetector(options);
	holder[OPENSPEC_DETECTION_SLOT] = detector;
	return detector;
}

/**
 * A detector that answers the same promise on every call: one process read for its own life.
 *
 * {@link sharedOpenspecDetector} is what the extension entry uses; this is the per-instance form the
 * shared one stores, and a timeout is not paid for twice either way.
 */
export function createOpenspecDetector(
	options: { spawn?: OpenspecCliRunner; timeoutMs?: number; minVersion?: string } = {},
): () => Promise<boolean> {
	let detected: Promise<boolean> | undefined;
	return () => {
		detected ??= isOpenspecInstalled(options);
		return detected;
	};
}

/**
 * Run one openspec command with the given arguments, killing it at the timeout.
 *
 * The process starts in this module's working directory, which is where the CLI walks up for its root —
 * the same rule the verify layer's own reader follows, so detection and resolution see one tree.
 */
export const spawnOpenspec: OpenspecCliRunner = async (args, timeoutMs) => {
	// Every background call carries the telemetry switch, so a probe and a listing send nothing (design
	// Decision 6, F-14). The parent's own environment is left as it was.
	const env = openspecChildEnv(process.env);
	let proc: ReturnType<typeof Bun.spawn>;
	try {
		proc = Bun.spawn({ cmd: [OPENSPEC_CLI_NAME, ...args], stdout: "pipe", stderr: "pipe", env });
	} catch {
		return { kind: "unavailable" };
	}
	const killer = setTimeout(() => proc.kill(), timeoutMs);
	// The spawn asked for pipes; the subprocess type widens `stdout` / `stderr` to the inherit forms
	// generically, so the pipe shape is named once here.
	const streams = proc as unknown as { stdout: ReadableStream<Uint8Array>; stderr: ReadableStream<Uint8Array> };
	try {
		const settled = await Promise.race([
			proc.exited.then(async (code) => ({
				done: true as const,
				code,
				stdout: await new Response(streams.stdout).text(),
				stderr: await new Response(streams.stderr).text(),
			})),
			new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false as const }), timeoutMs)),
		]);
		if (!settled.done) return { kind: "timeout" };
		if (settled.code !== 0) {
			return { kind: "exit", code: settled.code, stderr: settled.stderr.trim() };
		}
		return { kind: "output", stdout: settled.stdout };
	} catch {
		proc.kill();
		return { kind: "unavailable" };
	} finally {
		clearTimeout(killer);
	}
};
