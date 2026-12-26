/**
 * The `rlm` host function.
 *
 * `rlm(prompt, opts?)` runs a child agent session synchronously and returns its final answer as a
 * string. Depth and the child limit live in this closure (never in the REPL context), non-parallel
 * calls from one REPL are serialized through a single queue while `parallel: true` calls share a
 * fixed-size slot pool, and every call appends exactly one `rlm_usage`
 * custom entry to the root session's `pi`.
 *
 * The actual child session is injected as `spawn` (`rlm/spawn.ts` in production), so the depth,
 * validation, serialization, abort, and usage logic here runs without a provider.
 */

import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import type { PiModel, ThinkingLevel } from "../types/host.ts";
import { MODEL_SPEC_SEPARATOR } from "../constants.ts";
import { isRecord } from "../repl/guards.ts";
import { piToolContext, type HostFnCallable, type HostFnEntry, type HostFnScope } from "../repl/registry.ts";
import { createTsreplTool, type TsreplTool } from "../tools.ts";
import { depthLimitError, resolveChildMaxDepth, RLM_MAX_CHILD_DURATION_MS, RLM_MAX_PARALLEL_CHILDREN } from "./depth.ts";
import { buildRlmGuidance } from "./guidance.ts";
import { RLM_OUTCOME_ABORTED, RLM_OUTCOME_BUDGET, RLM_OUTCOME_COMPLETED, type RlmOutcome, type RlmRunResult, type RlmTokens, type SpawnParams } from "./spawn.ts";

/** Injected child-session runner. Production passes `spawnChildSession`. */
export type SpawnFn = (params: SpawnParams) => Promise<RlmRunResult>;

/** What the child session gets: the model, and the thinking level to run it with. */
export interface ChildTarget {
	model: PiModel;
	/**
	 * Thinking level for the child. Absent means the child keeps the session's own selection, which is
	 * what a physical parent selection always does: spirits changes nothing it does not route.
	 */
	thinkingLevel?: ThinkingLevel;
}

/**
 * Decide which model the child session gets, from the model the parent session selected.
 *
 * `rlm` never interprets the selection: it hands over the parent model plus the calling session's
 * catalog and branch, and uses whatever model comes back. The entry layer injects the routing
 * resolution, because `rlm` and `routing` are sibling layers. A resolver that finds no usable model
 * throws, and the call then creates no child session.
 */
export type ChildModelResolver = (parentModel: PiModel, ctx: ExtensionToolContext) => ChildTarget;

/** One `rlm_usage` write: the model handed to the child, with the usage it produced. */
interface UsageRecord {
	model: PiModel;
	tokens: RlmTokens;
	cost: number;
}

export interface CreateRlmHostFnOptions {
	/** Root session extension API. Nested host functions must receive the same instance. */
	pi: Pick<ExtensionAPI, "appendEntry">;
	/** Depth of the session that owns this host function (root is 0). */
	depth: number;
	/** Depth limit applied to this session. */
	maxDepth: number;
	spawn: SpawnFn;
	/**
	 * Child model selection. Unset means the child inherits the parent model, which is the whole
	 * contract for a parent on a physical model; the entry layer injects the routing resolution so a
	 * virtual selection reaches the child as a physical model.
	 */
	resolveChildModel?: ChildModelResolver;
	/**
	 * Wall-clock limit of one child run, in ms. Production passes the value resolved from the global
	 * settings file (`resolveRlmChildDurationMs` in `config.ts`); a nested instance inherits it, so a
	 * configured limit reaches children and grandchildren alike. Unset takes `RLM_MAX_CHILD_DURATION_MS`.
	 */
	maxChildDurationMs?: number;
}

/** Returned when a call is aborted while waiting or while the child runs. */
export const RLM_ABORTED_NOTICE = "rlm: 呼び出しは中断されました。";

const ZERO_TOKENS: RlmTokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

/** No resolver injected: the child inherits the parent selection, which is a physical model by contract. */
const inheritParentModel: ChildModelResolver = (parentModel) => ({ model: parentModel });

interface ParsedArgs {
	prompt: string;
	requestedMaxDepth: number | undefined;
	parallel: boolean;
}

export function createRlmHostFn(options: CreateRlmHostFnOptions): HostFnEntry {
	const { pi, depth, maxDepth, spawn } = options;
	const resolveChildModel = options.resolveChildModel ?? inheritParentModel;
	const childDurationLimitMs = options.maxChildDurationMs ?? RLM_MAX_CHILD_DURATION_MS;
	// One queue per REPL (per `createRlmHostFn` instance, shared across cells). Different depths
	// create separate instances, so a parent waiting on a child never blocks the child's own calls.
	let tail: Promise<void> = Promise.resolve();
	// `parallel: true` calls use their own slot pool: they are capped at RLM_MAX_PARALLEL_CHILDREN
	// and neither wait on nor block the serial queue.
	let activeParallel = 0;
	const parallelWaiters: Array<(granted: boolean) => void> = [];
	const acquireParallelSlot = (signal: AbortSignal): Promise<boolean> => {
		if (signal.aborted) {
			return Promise.resolve(false);
		}
		if (activeParallel < RLM_MAX_PARALLEL_CHILDREN) {
			activeParallel += 1;
			return Promise.resolve(true);
		}
		return new Promise<boolean>((resolve) => {
			let settled = false;
			const finish = (granted: boolean): void => {
				if (settled) {
					return;
				}
				settled = true;
				signal.removeEventListener("abort", onAbort);
				if (granted) {
					activeParallel += 1;
				}
				resolve(granted);
			};
			const onAbort = (): void => {
				const index = parallelWaiters.indexOf(finish);
				if (index >= 0) {
					parallelWaiters.splice(index, 1);
				}
				finish(false);
			};
			parallelWaiters.push(finish);
			signal.addEventListener("abort", onAbort, { once: true });
		});
	};
	const releaseParallelSlot = (): void => {
		const next = parallelWaiters.shift();
		if (next !== undefined) {
			next(true);
		} else {
			activeParallel -= 1;
		}
	};

	return {
		name: "rlm",
		description: buildRlmGuidance({ depth, maxDepth, maxChildDurationMs: childDurationLimitMs }),
		create(scope: HostFnScope): HostFnCallable {
			return async (prompt: unknown, opts?: unknown): Promise<string> => {
				const started = Date.now();
				// `rlm` reads the session and the model of the run that asked for it, both of which live in the Pi
				// process. A cell in the child process reaches it as a proxy, never as this entry.
				const host = piToolContext(scope);
				const model = host.model;
				// The recorded model is the one the child actually got, and only when a child session was
				// created: a call that stopped before `spawn` records null for every model field.
				const appendUsage = (outcome: RlmOutcome, sessionId: string | null, record?: UsageRecord): void => {
					pi.appendEntry("rlm_usage", {
						depth: depth + 1,
						sessionId,
						provider: sessionId === null ? null : (record?.model.provider ?? null),
						modelId: sessionId === null ? null : (record?.model.id ?? null),
						tokens: record?.tokens ?? ZERO_TOKENS,
						cost: record?.cost ?? 0,
						durationMs: Date.now() - started,
						outcome,
					});
				};

				let parsed: ParsedArgs;
				try {
					parsed = parseArgs(prompt, opts);
				} catch (error) {
					appendUsage("error", null);
					throw error;
				}
				if (depth >= maxDepth) {
					appendUsage("error", null);
					throw depthLimitError(maxDepth);
				}
				if (model === undefined) {
					appendUsage("error", null);
					throw new Error("親セッションのモデルが設定されていないため、子エージェントを起動できません。");
				}

				const runChild = async (): Promise<string> => {
					// The duration limit starts here, after the queue/slot wait, and cuts the child through the
					// signal handed to `spawn`. A child that still reports `completed` after the timer fired is
					// a child that finished, so its answer wins over the limit.
					const limit = newChildDurationLimit(childDurationLimitMs, scope.signal);
					// Declared outside the region below because its `finally` is what stops the cell process this
					// tool owns, and a tool that was never created has nothing to stop.
					let childTool: TsreplTool | undefined;
					try {
						// The resolution belongs after the wait: the phase, the settings, and the latest
						// successful response are read at the moment the child starts, not when the cell asked.
						let child: ChildTarget;
						try {
							child = resolveChildModel(model, host);
						} catch (error) {
							appendUsage("error", null);
							throw error;
						}
						const childMax = resolveChildMaxDepth(maxDepth, parsed.requestedMaxDepth);
						childTool = createTsreplTool({
							// The same resolver and the same duration limit, so a child that delegates again keeps both.
							hostFns: [
								createRlmHostFn({
									pi,
									depth: depth + 1,
									maxDepth: childMax,
									spawn,
									resolveChildModel,
									maxChildDurationMs: childDurationLimitMs,
								}),
							],
							// A child has no bash, so the tool-selection rules do not apply to it.
							promptGuidelines: [],
						});
						const childModel = child.model;
						const params: SpawnParams = {
							prompt: parsed.prompt,
							cwd: scope.toolContext.cwd,
							model: childModel,
							signal: limit.signal,
							childTool,
						};
						// The level the routing resolved for the parent's run wins; without one the child runs at
						// the level the parent session selected, as it did before routing knew about levels.
						const childThinkingLevel = child.thinkingLevel ?? host.thinkingLevel;
						if (childThinkingLevel !== undefined) {
							params.thinkingLevel = childThinkingLevel;
						}

						let result: RlmRunResult;
						try {
							result = await spawn(params);
						} catch (error) {
							// `spawn` throwing is an unexpected path; still record exactly one entry.
							appendUsage("error", null);
							throw error;
						}
						const record: UsageRecord = { model: childModel, tokens: result.tokens, cost: result.cost };
						if (limit.fired && result.outcome !== RLM_OUTCOME_COMPLETED) {
							appendUsage("aborted", result.sessionId, record);
							throw childDurationLimitError(childDurationLimitMs);
						}
						appendUsage(result.outcome, result.sessionId, record);
						if (result.outcome === RLM_OUTCOME_COMPLETED || result.outcome === RLM_OUTCOME_BUDGET) {
							return result.text;
						}
						if (result.outcome === RLM_OUTCOME_ABORTED) {
							return RLM_ABORTED_NOTICE;
						}
						throw errorFromResult(result, childModel);
					} finally {
						// The child session is over, so its cell process is too. Leaving it would hold a process and a
						// temporary directory for the rest of the parent session, which is not a conversation this run
						// is part of.
						void childTool?.close();
						limit.stop();
					}
				};

				if (parsed.parallel) {
					const gotSlot = await acquireParallelSlot(scope.signal);
					if (!gotSlot || scope.signal.aborted) {
						appendUsage("aborted", null);
						return RLM_ABORTED_NOTICE;
					}
					try {
						return await runChild();
					} finally {
						releaseParallelSlot();
					}
				}

				const previous = tail;
				let release: () => void = () => {};
				tail = new Promise<void>((resolve) => {
					release = resolve;
				});
				let released = false;
				const releaseOnce = (): void => {
					if (!released) {
						released = true;
						release();
					}
				};

				const turn = await waitTurn(previous, scope.signal);
				if (turn === "aborted" || scope.signal.aborted) {
					// Keep FIFO order for later callers: release only after the running call finishes.
					void previous.finally(releaseOnce);
					appendUsage("aborted", null);
					return RLM_ABORTED_NOTICE;
				}

				try {
					return await runChild();
				} finally {
					releaseOnce();
				}
			};
		},
	};
}

/**
 * The wall-clock limit of one child run, and the signal `spawn` receives: the caller's signal plus a
 * timer signal. `fired` says the timer (not the caller) cut the run.
 */
interface ChildDurationLimit {
	signal: AbortSignal;
	readonly fired: boolean;
	stop(): void;
}

function newChildDurationLimit(limitMs: number, caller: AbortSignal): ChildDurationLimit {
	const timer = new AbortController();
	let fired = false;
	const handle = setTimeout(() => {
		fired = true;
		timer.abort();
	}, limitMs);
	return {
		signal: AbortSignal.any([caller, timer.signal]),
		get fired(): boolean {
			return fired;
		},
		stop(): void {
			clearTimeout(handle);
		},
	};
}

/** Error for a child cut by the run-duration limit. Catchable in the cell. */
function childDurationLimitError(limitMs: number): Error {
	return new Error(
		`rlm: 子セッションの実行時間が上限（${limitMs}ms）を超えたため打ち切りました。委譲を分割するか、子に結果をファイルへ書かせてパスだけを返してください。`,
	);
}

/** Wait for this call's turn. Returns `aborted` if the scope signal aborts while waiting. */
function waitTurn(previous: Promise<void>, signal: AbortSignal): Promise<"ready" | "aborted"> {
	if (signal.aborted) {
		return Promise.resolve("aborted");
	}
	return new Promise<"ready" | "aborted">((resolve) => {
		let settled = false;
		const finish = (value: "ready" | "aborted"): void => {
			if (settled) {
				return;
			}
			settled = true;
			signal.removeEventListener("abort", onAbort);
			resolve(value);
		};
		const onAbort = (): void => finish("aborted");
		signal.addEventListener("abort", onAbort, { once: true });
		previous.then(
			() => finish("ready"),
			() => finish("ready"),
		);
	});
}

function parseArgs(prompt: unknown, opts: unknown): ParsedArgs {
	if (typeof prompt !== "string") {
		throw new Error(`rlm: prompt は文字列でなければなりません（受信: ${typeof prompt}）。`);
	}
	if (prompt.trim() === "") {
		throw new Error("rlm: prompt を空または空白のみにすることはできません。");
	}
	if (opts === undefined) {
		return { prompt, requestedMaxDepth: undefined, parallel: false };
	}
	if (!isRecord(opts) || Array.isArray(opts)) {
		throw new Error("rlm: opts はオブジェクトでなければなりません（null と配列は指定できません）。");
	}
	for (const key of Object.keys(opts)) {
		if (key !== "maxDepth" && key !== "parallel") {
			throw new Error(
				`rlm: 未知のオプション "${key}" が指定されました。opts は { maxDepth?: number, parallel?: boolean } だけを受け付けます。`,
			);
		}
	}
	const maxDepthValue = opts.maxDepth;
	if (maxDepthValue !== undefined) {
		if (
			typeof maxDepthValue !== "number" ||
			!Number.isFinite(maxDepthValue) ||
			!Number.isInteger(maxDepthValue) ||
			maxDepthValue < 0
		) {
			throw new Error("rlm: opts.maxDepth は有限の非負整数でなければなりません。");
		}
	}
	let parallel = false;
	if (Object.prototype.hasOwnProperty.call(opts, "parallel")) {
		if (typeof opts.parallel !== "boolean") {
			throw new Error("rlm: opts.parallel は真偽値でなければなりません。");
		}
		parallel = opts.parallel;
	}
	return { prompt, requestedMaxDepth: maxDepthValue, parallel };
}

/**
 * Error for a child run that ended in failure. A child session that was never created names the
 * model the call tried, because the cell has nothing else to look at (spec: 子セッションの失敗の伝達).
 */
function errorFromResult(result: RlmRunResult, attempted: PiModel): Error {
	const message = result.errorMessage ?? "子セッションがエラーで終了しました。";
	const tried =
		result.sessionId === null
		? `（試みたモデル: ${attempted.provider}${MODEL_SPEC_SEPARATOR}${attempted.id}）`
		: "";
	return new Error(`rlm: ${message}${tried}`, { cause: new Error(message) });
}
