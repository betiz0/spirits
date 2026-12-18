/**
 * Per-cell measurement, kept out of `cell.ts` so the evaluation pipeline stays about execution.
 *
 * The values feed the `tsrepl_cell` session entry, which is the base for measuring how tsrepl is
 * actually used. Nothing a cell ran into is here: only character counts, classifications, and the
 * outcome of each `tool()` call.
 */

/** How one cell ended. */
export type CellOutcome = "ok" | "error" | "timeout_cell" | "timeout_sync" | "aborted";

/**
 * The `CellOutcome` words compared against a reported cell outcome. The union stays the
 * definition; these name the comparisons (docs/architecture/fixed-value-constants.md).
 */
export const CELL_OUTCOME_OK: CellOutcome = "ok";
export const CELL_OUTCOME_TIMEOUT_CELL: CellOutcome = "timeout_cell";
export const CELL_OUTCOME_ABORTED: CellOutcome = "aborted";

/**
 * A failure the cell child caught after it left the cell that started it.
 *
 * `uncaught` is `process.on("uncaughtException")`, `rejection` is `process.on("unhandledRejection")`. The two
 * differ in what they may do to a cell: an `uncaught` failure whose source the async context names fails that
 * cell, a `rejection` never changes a cell's outcome (design D5).
 */
export type CaptureKind = "uncaught" | "rejection";

/**
 * When one capture was observed, from the point of view of the result it is recorded on.
 *
 * `late` is a failure whose source is a cell that already finished, and a failure observed while no cell was
 * running: for both, only the notice reaches the result that carries the record. Anything else is read off the
 * cell whose result carries it — `running` while that cell runs, `assembling` between its value and its result
 * (spec: セル実行ログの子実行のフィールド). A rejection names no context, so a rejection seen during a cell takes
 * that cell's phase with `attributed: false`, which is what keeps an unproved failure from being recorded as
 * another cell's.
 */
export type CapturePhase = "running" | "assembling" | "late";

/** One capture item, as the `tsrepl_cell` entry records it. No message text, no value. */
export interface CaptureRecord {
	kind: CaptureKind;
	phase: CapturePhase;
	/** Whether the async context named the cell that started the failure. */
	attributed: boolean;
	/**
	 * How many failures this item stands for, 1 or more: failures sharing kind, phase, and attribution share
	 * one item (spec: 後着の注記の集約).
	 */
	count: number;
}

/** Result of one `tool()` call inside a cell. No arguments and no tool output are recorded. */
export interface ToolCallRecord {
	name: string;
	/** The tool reported its result as an error (`isError`). */
	isError: boolean;
	/** The result carried `structuredContent`. */
	structured: boolean;
	/** `exit_code` of a structured result, when it holds an integer. */
	exitCode: number | null;
	/** `tool()` threw: the cell saw an exception instead of a value. */
	threw: boolean;
}

/** How the cell child process ended, as the parent saw it. */
export interface ChildExitRecord {
	/** Exit code, or null when a signal ended the process. */
	code: number | null;
	/** Signal name, or null when the process exited on its own. */
	signal: string | null;
}

/** One host call the child had asked for when its process ended. */
export interface PendingHostFnRecord {
	/** Host function name, as the cell called it. */
	name: string;
	/** The tool that call reached, or null when it reached none. */
	tool: string | null;
}

/** Measurement of one cell run. */
export interface CellMetrics {
	outcome: CellOutcome;
	/** Cell start to result, in ms. */
	durationMs: number;
	/** Clamped cell-wide timeout, or null when none was specified. */
	timeoutMs: number | null;
	reset: boolean;
	codeChars: number;
	valueChars: number;
	printedChars: number;
	/** Length of the whole formatted result text, before the output limit. */
	outputChars: number;
	truncated: boolean;
	/** Where the whole text went after a truncation. */
	spill: "saved" | "failed" | null;
	underscoreSet: boolean;
	toolCalls: ToolCallRecord[];
	/**
	 * Capture items recorded on this cell's result. The late notices the child was holding come first (one
	 * item per kind/phase/attribution group, in first-arrival order, covering other cells' failures and
	 * failures with no proved source too); the failure that ended this cell is its own separate item.
	 *
	 * Each item stands for `count` failures and carries only kind, phase, attribution, and count: no message
	 * text, no value, no stack. A cell that ran in the Pi process itself has none, because nothing was caught.
	 */
	captures: CaptureRecord[];
	/** Whether the cell's REPL state was lost with the child process. */
	stateLost: boolean;
	/** How the child ended, when this cell ended it. */
	childExit: ChildExitRecord | null;
	/** Host calls still running when the child ended, in the order the child asked for them. */
	pendingHostFns: PendingHostFnRecord[];
}

/**
 * A cell measurement with nothing observed, so each place that builds one writes only what it saw.
 *
 * Three places build a measurement — a cell the Pi process ran itself, a cell the child could not start, and a
 * cell that outlived its child. Each of them spelling the whole shape out is three places to update when a field
 * is added, and the one that gets forgotten logs nothing (d-verify3 W-4).
 */
export function emptyCellMetrics(code: string, durationMs: number): CellMetrics {
	return {
		outcome: "error",
		durationMs,
		timeoutMs: null,
		reset: false,
		codeChars: code.length,
		valueChars: 0,
		printedChars: 0,
		outputChars: 0,
		truncated: false,
		spill: null,
		underscoreSet: false,
		toolCalls: [],
		captures: [],
		stateLost: false,
		childExit: null,
		pendingHostFns: [],
	};
}

/** Read an integer `exit_code` off a structured result. */
export function readExitCode(structured: unknown): number | null {
	if (typeof structured !== "object" || structured === null) {
		return null;
	}
	const value = (structured as Record<string, unknown>).exit_code;
	return typeof value === "number" && Number.isInteger(value) ? value : null;
}
