/**
 * Observations of the tsrepl cell child process.
 *
 * Cell execution left the Pi process: each tsrepl tool runs one dedicated child. What that buys is
 * only visible from outside a single cell — a cell whose failure escapes it must leave Pi alive, a
 * cell that cannot be stopped must be cut short with its state declared lost, and a Pi that dies must
 * not leave its child behind. These helpers hold the cells and the judgements; `run.ts` drives them
 * against a real managed Pi, because the host is the thing under test here.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** One observed tsrepl tool result, in call order. */
export interface ObservedCell {
	isError: boolean;
	text: string;
	/**
	 * The outcome the tool recorded for this cell, when the stream carried one.
	 *
	 * It is a detail of the tool result rather than of its text, so it is reported where it is readable and
	 * never required: the text is what the model sees and what these items judge.
	 */
	outcome?: string;
}

/** How long a killed host is given to take its cell child with it. */
export const ORPHAN_LIMIT_MS = 5_000;

/**
 * How long a cell session is given to answer the cells it asked for.
 *
 * Shorter than the general RPC timeout on purpose: the host under test starts a child and answers a cell in
 * tens of milliseconds, so a stage that runs this long is a host that is not running cells at all, and
 * letting it wait out the general timeout would cost the whole run for nothing.
 */
export const CELL_SESSION_TIMEOUT_MS = 20_000;

/** The timeout a cell is given when it is expected to ignore it, which is what makes it unstoppable. */
export const UNSTOPPABLE_CELL_TIMEOUT_MS = 1_500;

/**
 * A cell that triggers a `spawn` failure and waits only on `exit`.
 *
 * The thing handed to `spawn` has to be the part that cannot be found: starting a real interpreter with a
 * missing script succeeds, and that exit is not an escaped failure. A missing program reports itself on the
 * `error` event, which is exactly the event a cell that listens for `exit` never sees.
 */
export const SPAWN_ENOENT_CELL = `const cp = await use("node:child_process");
const child = cp.spawn("./no-such-script-for-compat-probe.sh");
await new Promise((resolve) => { child.on("exit", resolve); });
return "the exit event never arrives";
`;

/** A cell that reports the pid of the process running it, which is the cell child, not Pi. */
export const CHILD_PID_CELL = `const proc = await use("node:process");
return String(proc.pid);
`;

/** A cell that stops responding after its first `await`, which only a kill can end. */
export const UNSTOPPABLE_CELL = `await new Promise((resolve) => setTimeout(resolve, 40));
while (true) {}
`;

/** A cell that finishes normally, used to show a new child starts after a lost one. */
export const FOLLOW_UP_CELL = `const proc = await use("node:process");
return "alive:" + proc.pid;
`;

/** A cell that reports how much memory the process running it holds. */
export const CHILD_MEMORY_CELL = `const proc = await use("node:process");
return String(proc.memoryUsage.rss());
`;

/**
 * The text one tool result carries, as one string.
 *
 * A result holds a list of content parts, and every judgement here matches a cell's answer as one string. A
 * text-only filter joined by `""` and an all-parts join by `"\n"` read a multi-part result differently, so the
 * join is decided once: the text parts, in order, separated by a newline. The runner's own items read tool
 * results through this too, because a cell answer that reached one of them has to reach both the same way
 * (d-verify2 G-3).
 */
export function toolResultText(result: unknown): string {
	if (result === null || typeof result !== "object") return "";
	const content = (result as { content?: unknown }).content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) => {
			if (part === null || typeof part !== "object") return "";
			const entry = part as { type?: unknown; text?: unknown };
			return entry.type === "text" && typeof entry.text === "string" ? entry.text : "";
		})
		.filter((part) => part !== "")
		.join("\n");
}

/**
 * The text of a result whose failure escaped the cell that caused it.
 *
 * Both halves matter: that the process caught something outside the cell's own flow (`CapturedError`, the
 * token `formatCapturedFailure` writes) and the underlying error. Matching only `ENOENT` would also match
 * a cell that caught its own spawn error and reported it on purpose.
 */
export const ESCAPED_FAILURE_MARKERS = ["CapturedError", "ENOENT"] as const;

/**
 * The text of a result whose cell outlived its process, which is what a cut-off cell becomes.
 *
 * Both halves are the answer that was promised: the state went with the process (`REPLStateLostError`) and the
 * process was stopped rather than left running (`SIGKILL`, the signal the parent reaches for once a cell has
 * ignored the cut). A cell cut short by its own timer reads as `TimeoutError` with its child alive, which is a
 * different answer and a different child.
 */
export const CUT_OFF_MARKERS = ["REPLStateLostError", "SIGKILL"] as const;

function hasAll(text: string, markers: readonly string[]): boolean {
	return markers.every((marker) => text.includes(marker));
}

/** The cells that reached the tool result stream, in order. */
export function observedCells(
	records: readonly { type?: string; toolName?: string; isError?: boolean; result?: unknown }[],
): ObservedCell[] {
	const cells: ObservedCell[] = [];
	for (const record of records) {
		if (record.type !== "tool_execution_end" || record.toolName !== "tsrepl") continue;
		const result = record.result as { details?: { outcome?: unknown } } | undefined;
		const outcome = typeof result?.details?.outcome === "string" ? result.details.outcome : undefined;
		cells.push({
			isError: record.isError === true,
			text: toolResultText(record.result),
			...(outcome === undefined ? {} : { outcome }),
		});
	}
	return cells;
}

/**
 * How long each cell took to answer, in call order.
 *
 * The host stamps no duration of its own, so the span is between the call starting and its result
 * reaching the stream, which is what a caller waits for. The first cell of a session also carries the
 * child's start-up, which is the number worth seeing.
 */
export function cellAnswerSpans(
	records: readonly { type?: string; toolName?: string; toolCallId?: string; at?: number }[],
): number[] {
	const startedAt = new Map<string, number>();
	const spans: number[] = [];
	for (const record of records) {
		if (record.toolName !== "tsrepl" || typeof record.toolCallId !== "string") continue;
		if (record.type === "tool_execution_start" && typeof record.at === "number") {
			startedAt.set(record.toolCallId, record.at);
		}
		if (record.type === "tool_execution_end" && typeof record.at === "number") {
			const start = startedAt.get(record.toolCallId);
			if (start !== undefined) spans.push(Math.max(0, record.at - start));
		}
	}
	return spans;
}

/**
 * An escaped spawn failure leaves the host alive and the next cell working.
 *
 * The first cell must report the escaped failure (not a load failure and not a success), the cell after
 * it must succeed, and the host must not have recorded a crash. A missing second cell means the session
 * ended with the failure, which is the bug this item exists to catch.
 */
export function classifyEscapedFailure(
	cells: readonly ObservedCell[],
	crashRecordsBefore: number,
	crashRecordsAfter: number,
): { holds: boolean; detail: string; data: Record<string, unknown> } {
	const [escaped, followUp] = cells;
	const data = {
		cells: cells.length,
		crashRecordsBefore,
		crashRecordsAfter,
		escapedText: escaped?.text.slice(0, 200) ?? "",
		followUpText: followUp?.text.slice(0, 120) ?? "",
	};
	if (!escaped) return { holds: false, detail: "the spawn-failure cell produced no tool result", data };
	if (!escaped.isError || !hasAll(escaped.text, ESCAPED_FAILURE_MARKERS)) {
		return {
			holds: false,
			detail: `the spawn failure was not reported as an escaped failure: ${escaped.text.slice(0, 160)}`,
			data,
		};
	}
	if (!followUp)
		return { holds: false, detail: "no cell ran after the escaped failure, so the session did not survive it", data };
	if (followUp.isError) {
		return {
			holds: false,
			detail: `the cell after the escaped failure failed too: ${followUp.text.slice(0, 160)}`,
			data,
		};
	}
	if (crashRecordsAfter > crashRecordsBefore) {
		return {
			holds: false,
			detail: `the host wrote ${crashRecordsAfter - crashRecordsBefore} crash record(s) for a failure it should have survived`,
			data,
		};
	}
	return {
		holds: true,
		detail: "an escaped spawn failure stayed inside the cell process and the next cell succeeded",
		data,
	};
}

/**
 * An unstoppable cell is cut short, and the next cell runs in a **new** child.
 *
 * The script is three cells: one that reports the child's pid, the one that cannot be stopped, and one that
 * reports a pid again. The lost cell must read as an error whose state is gone and whose process was killed, the
 * following cell must succeed, its pid must differ from the first one (a child that came back with the same pid
 * kept its state, which is the thing this item says cannot happen), and the lost cell must not have been run
 * again — a re-run would double the side effects of a cell whose result nobody received.
 *
 * The two pids come in as numbers because reading them is `numberFromCellText`'s job, and a null pid means a
 * cell answered with nothing readable rather than with the same child twice.
 */
export function classifyCutOffCell(
	cells: readonly ObservedCell[],
	tsreplToolStarts: number,
	pids: { before: number | null; after: number | null },
): { holds: boolean; detail: string; data: Record<string, unknown> } {
	const [baseline, cut, followUp] = cells;
	const data = {
		cells: cells.length,
		tsreplToolStarts,
		childPidBefore: pids.before,
		childPidAfter: pids.after,
		baselineText: baseline?.text.slice(0, 80) ?? "",
		cutText: cut?.text.slice(0, 200) ?? "",
		followUpText: followUp?.text.slice(0, 120) ?? "",
	};
	if (cells.length < 3) {
		return { holds: false, detail: `the 3-cell script produced ${cells.length} tool results`, data };
	}
	if (!cut) return { holds: false, detail: "the unstoppable cell produced no tool result", data };
	if (!cut.isError || !hasAll(cut.text, CUT_OFF_MARKERS)) {
		return {
			holds: false,
			detail: `the unstoppable cell was not reported as cut off with a killed child: ${cut.text.slice(0, 160)}`,
			data,
		};
	}
	if (!followUp) return { holds: false, detail: "no cell ran after the cut-off cell", data };
	if (followUp.isError) {
		return { holds: false, detail: `the cell after the cut-off cell failed: ${followUp.text.slice(0, 160)}`, data };
	}
	if (pids.before === null || pids.after === null) {
		return { holds: false, detail: "a cell did not report the child pid on both sides of the cut-off", data };
	}
	if (pids.before === pids.after) {
		return {
			holds: false,
			detail: `the cell after the cut-off ran in the same child (${pids.before}), so the state was not lost with it`,
			data,
		};
	}
	if (tsreplToolStarts !== cells.length) {
		return {
			holds: false,
			detail: `${tsreplToolStarts} tsrepl calls started but ${cells.length} results came back: a cell ran more than once`,
			data,
		};
	}
	return {
		holds: true,
		detail: `the unstoppable cell was cut short with its state lost, and the next cell ran in a new child (${pids.before} then ${pids.after})`,
		data,
	};
}

/**
 * A killed host leaves no cell child behind.
 *
 * `vanishedAfterMs` is how long after the host died the child stopped answering `kill(pid, 0)`, or
 * `null` when it never did within the limit. The limit is a ceiling, not a measurement target.
 */
export function classifyOrphan(
	childPid: number,
	vanishedAfterMs: number | null,
	limitMs: number,
): { holds: boolean; detail: string; data: Record<string, unknown> } {
	const data = { childPid, vanishedAfterMs, limitMs };
	if (!Number.isInteger(childPid) || childPid <= 0) {
		return { holds: false, detail: `the cell reported an unusable pid: ${String(childPid)}`, data };
	}
	if (vanishedAfterMs === null) {
		return {
			holds: false,
			detail: `the cell child ${childPid} was still alive ${limitMs}ms after the host was killed`,
			data,
		};
	}
	if (vanishedAfterMs > limitMs) {
		return {
			holds: false,
			detail: `the cell child ${childPid} took ${vanishedAfterMs}ms to disappear (limit ${limitMs}ms)`,
			data,
		};
	}
	return { holds: true, detail: `the cell child ${childPid} was gone ${vanishedAfterMs}ms after the host died`, data };
}

/**
 * A project's `.env` and preload do not reach the cell.
 *
 * The variable has to read as unset and the preload's marker file must be absent. Either one present
 * means the child inherited the project, which is what the neutral start directory exists to prevent.
 */
export function classifyProjectFiles(
	envValue: string,
	ownPreloadMarker: boolean,
): { holds: boolean; detail: string; data: Record<string, unknown> } {
	const data = { envValue, ownPreloadMarker };
	if (envValue !== "unset") {
		return { holds: false, detail: `the cell read the project .env value: ${envValue}`, data };
	}
	if (ownPreloadMarker) {
		return { holds: false, detail: "a project preload ran inside the cell child", data };
	}
	return { holds: true, detail: "the cell read neither the project .env nor its preload", data };
}

/**
 * The three child-process numbers, recorded without a threshold.
 *
 * A slow first answer or a fat body is a fact to look at in the report, not something the runner fails
 * the build over — the values move with the host's Bun and with the size of the repl layer. Only a value
 * that could not be read at all is a failure.
 */
export function classifyChildObservations(values: {
	firstAnswerMs: number | null;
	warmAnswerMs: number | null;
	rssBytes: number | null;
	childBodyBytes: number | null;
}): { holds: boolean; detail: string; data: Record<string, unknown> } {
	const missing = Object.entries(values)
		.filter(([, value]) => typeof value !== "number" || !Number.isFinite(value))
		.map(([name]) => name);
	if (missing.length > 0) {
		return { holds: false, detail: `could not read: ${missing.join(", ")}`, data: { ...values } };
	}
	return {
		holds: true,
		detail: "recorded the child's first answer time, RSS, and embedded body size",
		data: { ...values },
	};
}

/**
 * A project directory whose `.env` and preload must not reach the cell.
 *
 * The preload writes a marker named with the pid of the process that ran it, so a marker left by some
 * other process (the host itself) cannot be mistaken for the cell's, and a cell that reads the project
 * cannot hide it. A top-level `preload` is the form Bun honours for `bun run`; the `[run]` and `[test]`
 * sections do nothing here (measured).
 */
export async function makeCellProject(): Promise<{ dir: string; markerDir: string; dispose: () => Promise<void> }> {
	const base = await mkdtemp(join(tmpdir(), "spirits-compat-cell-"));
	const dir = join(base, "project");
	const markerDir = join(base, "markers");
	await mkdir(dir, { recursive: true });
	await mkdir(markerDir, { recursive: true });
	await writeFile(join(dir, ".env"), "SPIRITS_PROBE=from-dotenv\n");
	await writeFile(
		join(dir, "preload-marker.mjs"),
		`import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(markerDir)} + "/preload-ran-" + process.pid, "ran");
`,
	);
	await writeFile(join(dir, "bunfig.toml"), 'preload = ["./preload-marker.mjs"]\n');
	return { dir, markerDir, dispose: () => rm(base, { recursive: true, force: true }).then(() => {}) };
}

/**
 * A cell that reports what the project leaked into it.
 *
 * It names its own pid so a marker the host left is told from one the cell process left, and it confirms
 * the project directory really is the session directory: a cell that never got there would pass the two
 * checks below without proving anything.
 */
export function projectProbeCell(markerDir: string): string {
	return `const proc = await use("node:process");
const fs = await use("node:fs");
const own = fs.existsSync(${JSON.stringify(markerDir)} + "/preload-ran-" + proc.pid);
let seen = [];
try {
  seen = fs.readdirSync(${JSON.stringify(markerDir)});
} catch {
  seen = [];
}
return JSON.stringify({
  env: proc.env.SPIRITS_PROBE ?? "unset",
  ownPreloadMarker: own,
  markers: seen,
  ownPid: proc.pid,
  cwd: proc.cwd(),
  sawProjectEnvFile: fs.existsSync(proc.cwd() + "/.env"),
});
`;
}

/**
 * How long a pid takes to disappear, or `null` when it is still there after the limit.
 *
 * The clock starts now: the caller passes a pid it has just been told should already be gone.
 */
export async function waitForPidExit(pid: number, limitMs: number): Promise<number | null> {
	const started = Date.now();
	for (;;) {
		if (alivePids([pid]).length === 0) return Date.now() - started;
		if (Date.now() - started >= limitMs) return null;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
}

/**
 * The value a cell returned, without the result formatter's `[value]` heading.
 *
 * A cell's text is what the model reads, and the formatter puts a heading on it and writes a returned
 * string as JSON. Both are the shape of the transport, not of the answer, so a probe that wants the answer
 * takes them off here rather than in every cell.
 */
export function cellValueText(text: string): string {
	const breakIndex = text.indexOf("\n");
	if (breakIndex === -1) return text;
	return text.slice(0, breakIndex) === "[value]" ? text.slice(breakIndex + 1) : text;
}

/** The first integer in a cell's answer, or `null` when it holds none. */
export function numberFromCellText(text: string): number | null {
	const found = /-?\d+/.exec(cellValueText(text));
	return found === null ? null : Number.parseInt(found[0], 10);
}

/** What the project probe cell reported, or `null` when it did not answer with one. */
export interface ProjectProbe {
	env: string;
	ownPreloadMarker: boolean;
	markers: string[];
	ownPid: number;
	cwd: string;
	sawProjectEnvFile: boolean;
}

/** Read the project probe cell's answer. */
export function parseProjectProbe(text: string): ProjectProbe | null {
	let body = cellValueText(text);
	// The cell answered with a string, so the formatter carried it as a JSON string inside the result.
	if (body.startsWith('"')) {
		try {
			body = JSON.parse(body) as string;
		} catch {
			return null;
		}
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return null;
	}
	if (parsed === null || typeof parsed !== "object") return null;
	const record = parsed as Record<string, unknown>;
	if (typeof record.env !== "string" || typeof record.cwd !== "string") return null;
	return {
		env: record.env,
		ownPreloadMarker: record.ownPreloadMarker === true,
		markers: Array.isArray(record.markers)
			? record.markers.filter((name): name is string => typeof name === "string")
			: [],
		ownPid: typeof record.ownPid === "number" ? record.ownPid : -1,
		cwd: record.cwd,
		sawProjectEnvFile: record.sawProjectEnvFile === true,
	};
}

/** The child processes that are still alive, by pid. */
export function alivePids(pids: readonly number[]): number[] {
	return pids.filter((pid) => {
		try {
			process.kill(pid, 0);
			return true;
		} catch {
			return false;
		}
	});
}

/** The crash records the host wrote into its agent directory, or `null` when there is no file yet. */
export async function countCrashRecords(crashFilePath: string): Promise<number | null> {
	try {
		const text = await Bun.file(crashFilePath).text();
		const parsed = JSON.parse(text) as unknown;
		if (Array.isArray(parsed)) return parsed.length;
		// A host that keeps one record per line still counts lines, and a shape we do not know is its own answer.
		return text.split("\n").filter((line) => line.trim().length > 0).length;
	} catch {
		return null;
	}
}
