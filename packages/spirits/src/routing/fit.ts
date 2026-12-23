/**
 * The shared fit measurement behind the context fit gate.
 *
 * Two pure readings live here and nothing else: how full a conversation is, and whether a measured
 * amount passes pi's own reserve-inclusive threshold for a window (design Decisions D2 and D5 of the
 * fit-gate change). The fullness reading is usage-based — the newest valid assistant response's
 * reported context tokens, with later messages and the not-yet-sent input line estimated at
 * chars/4 and corrected by the usage-over-estimate ratio the same response calibrates (design
 * Decision D1 of choose-clear-or-compact-on-role-switch). The gate's input control stays in
 * `register.ts` and the summary resolution in `router.ts`; both read through this module so neither
 * re-derives a threshold the other could disagree with.
 *
 * The threshold call is the host's exported `shouldCompact` with `enabled` pinned true: the gate's
 * rejection must read exactly like pi's compaction decision minus the switch that only decides
 * whether pi compacts on its own (design Decision D8). Spirits adds no numeric default of its own —
 * the fallback is the host's exported `DEFAULT_COMPACTION_SETTINGS`.
 */

import {
	calculateContextTokens,
	DEFAULT_COMPACTION_SETTINGS,
	estimateTokens,
	shouldCompact,
	type SessionProjection,
} from "@earendil-works/pi-coding-agent";
import type { AgentMessage, PiModel, SessionEntry } from "../types/host.ts";
import {
	SETTINGS_KEY_COMPACTION,
	SETTINGS_KEY_COMPACTION_KEEP_RECENT_TOKENS,
	SETTINGS_KEY_COMPACTION_MODEL_OVERRIDES,
	SETTINGS_KEY_COMPACTION_RESERVE_TOKENS,
} from "../constants.ts";
import { modelKey } from "./resolve.ts";

/** pi's compaction numbers as resolved for one model: the three values the fit check reads. */
export interface FitCompactionSettings {
	/** pi's `compaction.enabled`: whether pi compacts on its own, which decides if the gate may. */
	enabled: boolean;
	/** Tokens pi keeps free below the window, which is what makes the threshold bite early. */
	reserveTokens: number;
	/** Tokens pi keeps recent in a compaction, which bounds how short the result can get. */
	keepRecentTokens: number;
}

/** One settings token value: a non-negative safe integer is the only form pi accepts. */
function tokenSetting(value: unknown): number | undefined {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** Read one object member without assuming the parent is an object. */
function member(value: unknown, key: string): unknown {
	if (typeof value !== "object" || value === null) return undefined;
	return (value as Record<string, unknown>)[key];
}

/**
 * Resolve pi's compaction numbers for one model.
 *
 * The walk is pi's own: the model's `compaction.modelOverrides["provider/id"]` entry, then the
 * ordinary `compaction` key, then the host's built-in default. A value pi would reject (a negative
 * number, a decimal, a non-number) reads as unset here too, so the gate cannot invent a threshold
 * from a value the host ignores.
 */
export function readFitCompaction(settings: unknown, model: PiModel): FitCompactionSettings {
	const compaction = member(settings, SETTINGS_KEY_COMPACTION);
	const override = member(member(compaction, SETTINGS_KEY_COMPACTION_MODEL_OVERRIDES), modelKey(model));
	return {
		enabled: member(compaction, "enabled") === false ? false : DEFAULT_COMPACTION_SETTINGS.enabled,
		reserveTokens:
			tokenSetting(member(override, SETTINGS_KEY_COMPACTION_RESERVE_TOKENS)) ??
			tokenSetting(member(compaction, SETTINGS_KEY_COMPACTION_RESERVE_TOKENS)) ??
			DEFAULT_COMPACTION_SETTINGS.reserveTokens,
		keepRecentTokens:
			tokenSetting(member(override, SETTINGS_KEY_COMPACTION_KEEP_RECENT_TOKENS)) ??
			tokenSetting(member(compaction, SETTINGS_KEY_COMPACTION_KEEP_RECENT_TOKENS)) ??
			DEFAULT_COMPACTION_SETTINGS.keepRecentTokens,
	};
}

/**
 * Estimate the input line the projection does not carry yet.
 *
 * The text is measured before any skill or template expansion, as a plain user message in the
 * shape pi's own estimator reads; the timestamp is not part of the count, and no message reaches a
 * session from here.
 */
function estimateInputTokens(inputText: string): number {
	return estimateTokens({ role: "user", content: inputText, timestamp: 0 } as unknown as AgentMessage);
}

/**
 * Estimate one conversation: the prompt state a request carries, the conversation messages, and the
 * input line that is about to join them.
 *
 * The conversation is pi's chars/4 estimate summed per message; the prompt state enters once, as
 * {@link effectiveSystemTokens} replays it, because a `system` message is a delta on the prompt and
 * a request carries the folded result, not the history of every delta. Summing the history instead
 * counts superseded copies and reads a span larger than the one that goes out (design Decision D1
 * of choose-clear-or-compact-on-role-switch). That estimate is *under* real usage for Japanese text
 * (roughly by half), which is why the gate measures through {@link measureFit} and keeps this sum
 * only as its fallback and as the span the summary resolution judges. The input text is measured
 * before any skill or template expansion, the same content the projection does not carry yet.
 */
export function estimateConversationTokens(messages: readonly AgentMessage[], inputText?: string): number {
	let tokens = effectiveSystemTokens(messages);
	for (const message of messages) {
		if (message.role !== "system") tokens += estimateTokens(message);
	}
	if (inputText !== undefined && inputText !== "") tokens += estimateInputTokens(inputText);
	return tokens;
}

/** One usage-based reading of a conversation: how full it is, and the correction it calibrated. */
export interface FitMeasurement {
	/** Tokens the conversation reads as, never rounded down. */
	tokens: number;
	/** Usage over the chars/4 estimate, never below 1; 1 when nothing calibrated it. */
	ratio: number;
}

/** What one {@link measureFit} reading looks at. */
export interface FitMeasureScope {
	/** The live projection, `system` messages included. */
	projection: SessionProjection;
	/** The branch the measurement locates usage positions on, from `getBranch()`. */
	branchEntries: readonly SessionEntry[];
	/** Conversation messages the clear boundary removed, counted the way `clearedMessageCount` counts. */
	dropCount: number;
	/** The input line about to join the conversation, before any expansion. */
	inputText?: string;
	/** The ratio carried from the pre-compaction measurement; absent on a first measurement. */
	carriedRatio?: number;
}

/**
 * One projected message and the raw branch entry it came from.
 *
 * Flattened messages cannot say whether their usage predates the newest compaction or context
 * edit — position on the branch can — so the reading keeps the source entry per message the way
 * pi's `estimateProjectedContextTokens` re-attaches its usage index to one.
 */
interface ScopedMessage {
	readonly message: AgentMessage;
	readonly entryId: string;
}

/**
 * The scoped conversation: the projection minus the first `dropCount` conversation messages.
 *
 * The clear boundary drops conversation, and `clearedMessageCount` counts those drops with the
 * `system` role skipped because a system message is prompt state, not conversation; the drop here
 * skips the same role so the count means the same thing, and walking entries rather than the flat
 * message list is what keeps each surviving message tied to its source entry.
 */
function scopedMessages(projection: SessionProjection, dropCount: number): ScopedMessage[] {
	const scoped: ScopedMessage[] = [];
	let dropped = 0;
	for (const projected of projection.entries) {
		for (const message of projected.messages) {
			if (message.role !== "system" && dropped < dropCount) {
				dropped += 1;
				continue;
			}
			scoped.push({ message, entryId: projected.sourceEntry.id });
		}
	}
	return scoped;
}

/**
 * The context tokens of a response the measurement may reference, in pi's own reading.
 *
 * An aborted answer, an errored answer, and one reporting no context say nothing about how full
 * the conversation is — pi skips the same three — and the total is pi's own
 * `calculateContextTokens`, so a usage without `totalTokens` still counts its output instead of
 * measuring small and letting the request through.
 */
function referenceTokens(message: AgentMessage): number | undefined {
	if (message.role !== "assistant") return undefined;
	if (message.stopReason === "aborted" || message.stopReason === "error") return undefined;
	if (!message.usage) return undefined;
	const tokens = calculateContextTokens(message.usage);
	return tokens > 0 ? tokens : undefined;
}

/** Branch position of the newest entry that invalidates an earlier usage, or -1 when there is none. */
function lastInvalidatingPosition(branchEntries: readonly SessionEntry[]): number {
	for (let index = branchEntries.length - 1; index >= 0; index--) {
		const type = branchEntries[index].type;
		if (type === "context_edit" || type === "compaction") return index;
	}
	return -1;
}

/** The system-message member of the host's projected message union. */
type SystemPromptMessage = Extract<AgentMessage, { role: "system" }>;

/** One tool declaration as a system delta carries it. */
type SystemTool = NonNullable<SystemPromptMessage["toolsAdded"]>[number];

/** Instruction text of one system delta, flattened the way pi's own text reader flattens it. */
function systemContentText(content: SystemPromptMessage["content"]): string {
	if (typeof content === "string") return content;
	return content
		.flatMap((block) => (block.type === "text" ? [block.text] : []))
		.join("\n");
}

/**
 * The tokens of the prompt state a message list leaves behind, replayed the way pi replays it.
 *
 * A `system` message is a delta on the prompt, not conversation text: `content` adds instructions
 * from that point, `sections` replaces a named section (and `null` removes one), and
 * `toolsAdded` / `toolsRemoved` move the tool set. Pi folds the deltas into one leading system
 * message for every request, and pi's own projection estimate counts that folded message once
 * (Pi 1.10.0 observation). Summing the historical messages instead counts superseded copies — the
 * full text of a section re-set under the same name, or of a section a later delta removed — which
 * reads an over-threshold conversation that really fits, inflates the ratio's denominator, and
 * moves a gate summary off the model that holds it. Every reading of the prompt state comes through
 * here, so the gate's measurement and the summary resolution cannot disagree about one conversation.
 */
function effectiveSystemTokens(messages: readonly AgentMessage[]): number {
	const contents: string[] = [];
	const sections = new Map<string, string>();
	const tools = new Map<string, SystemTool>();
	let timestamp: number | undefined;
	for (const message of messages) {
		if (message.role !== "system") continue;
		timestamp ??= message.timestamp;
		const text = systemContentText(message.content);
		if (text.length > 0) contents.push(text);
		for (const [name, value] of Object.entries(message.sections ?? {})) {
			if (value === null) sections.delete(name);
			else sections.set(name, value);
		}
		for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name);
		for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
	}
	// The fold keeps a message whenever it carries a timestamp or a tool; no system delta at all
	// leaves no prompt state, exactly as in pi's replay.
	if (timestamp === undefined && tools.size === 0) return 0;
	const folded: SystemPromptMessage = {
		role: "system",
		content: contents.join("\n\n"),
		...(sections.size > 0 ? { sections: Object.fromEntries(sections) } : {}),
		...(tools.size > 0 ? { toolsAdded: [...tools.values()] } : {}),
		timestamp: timestamp ?? 0,
	};
	return estimateTokens(folded);
}

/**
 * Measure how full the conversation after the clear boundary is, against its newest valid usage.
 *
 * The reading is pi's shape for context size, scoped to what the gate would really send: drop the
 * cleared conversation, take the newest valid assistant response that sits after the newest
 * compaction or context edit on the branch, and hold its reported context as the measured part.
 * A usage captured at or before that invalidating entry says nothing about the current context,
 * and no earlier usage can sit after it either, so an invalidated newest usage leaves the reading
 * without a reference entirely — pi draws the same line. Later messages and the input line are
 * estimated at chars/4 and corrected by `ratio` = reference tokens over the same estimate of the
 * messages up to and including the reference (floor 1, so the correction never measures small).
 *
 * The prompt state enters that reading once, as {@link effectiveSystemTokens} replays it: the
 * denominator holds the state as of the reference (the state the reference request actually
 * carried), and later system deltas count only as the growth they left on it. With no reference at
 * all the reading is the chars/4 sum of the conversation plus the current prompt state — of the
 * carried ratio when a re-measurement after a compaction brings one, because the compaction is
 * exactly what invalidated the usage (design Decision D1 of
 * choose-clear-or-compact-on-role-switch). A fresh reference calibrates its own ratio. No fixed
 * language factor exists anywhere here.
 */
export function measureFit(scope: FitMeasureScope): FitMeasurement {
	const scoped = scopedMessages(scope.projection, scope.dropCount);
	// The prompt state reads the message list alone; the entry provenance is what the usage
	// reference below needs, so the two views are walked separately.
	const texts = scoped.map((entry) => entry.message);
	const carried = scope.carriedRatio !== undefined && scope.carriedRatio > 1 ? scope.carriedRatio : 1;
	const input = scope.inputText === undefined || scope.inputText === "" ? 0 : estimateInputTokens(scope.inputText);

	const invalidated = lastInvalidatingPosition(scope.branchEntries);
	let reference = -1;
	let tokens = 0;
	for (let index = scoped.length - 1; index >= 0; index--) {
		const measured = referenceTokens(scoped[index].message);
		if (measured === undefined) continue;
		const entryId = scoped[index].entryId;
		const at = entryId ? scope.branchEntries.findIndex((entry) => entry.id === entryId) : -1;
		if (at <= invalidated) break;
		reference = index;
		tokens = measured;
		break;
	}

	if (reference === -1) {
		let estimate = input + effectiveSystemTokens(texts);
		for (const { message } of scoped) {
			if (message.role !== "system") estimate += estimateTokens(message);
		}
		return { tokens: Math.ceil(estimate * carried), ratio: carried };
	}

	// The reference request carried the prompt state folded to its own point, not every delta that
	// came before it, so the denominator replays that state; later deltas count only as the growth
	// they left on it — a shrunken state cannot take back the usage the reference already reported.
	const stateAtReference = effectiveSystemTokens(texts.slice(0, reference + 1));
	let upTo = stateAtReference;
	for (let index = 0; index <= reference; index++) {
		if (scoped[index].message.role !== "system") upTo += estimateTokens(scoped[index].message);
	}
	let after = input + Math.max(0, effectiveSystemTokens(texts) - stateAtReference);
	for (let index = reference + 1; index < scoped.length; index++) {
		if (scoped[index].message.role !== "system") after += estimateTokens(scoped[index].message);
	}

	const ratio = upTo > 0 ? Math.max(1, tokens / upTo) : 1;
	return { tokens: Math.ceil(tokens + after * ratio), ratio };
}

/**
 * Whether a measured amount passes pi's threshold for a window.
 *
 * The call is the host's exported `shouldCompact` with `enabled` pinned true: same comparison,
 * `estimate > contextWindow - reserveTokens`, so the gate rejects exactly where pi would compact and
 * nowhere else. `keepRecentTokens` takes the default because the comparison never reads it.
 */
export function overFitThreshold(estimate: number, contextWindow: number, reserveTokens: number): boolean {
	return shouldCompact(estimate, contextWindow, {
		enabled: true,
		reserveTokens,
		keepRecentTokens: DEFAULT_COMPACTION_SETTINGS.keepRecentTokens,
	});
}

/**
 * Whether a measured span fits a window under the same threshold.
 *
 * This is the predicate the route uses to pick a summary model: a candidate holds the span exactly
 * when it is not over that candidate's own threshold (design Decision D4 of the fit-gate change).
 * The estimate and the capacity are arguments, so no model, role, or input control reaches in.
 */
export function spanFits(estimate: number, contextWindow: number, reserveTokens: number): boolean {
	return !overFitThreshold(estimate, contextWindow, reserveTokens);
}
