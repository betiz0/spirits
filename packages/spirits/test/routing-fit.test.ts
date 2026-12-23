/**
 * The shared fit measurement (fit-gate change, tasks 2.1 and 2.2).
 *
 * The drift guard of design Decision D2 lives here: the gate's rejection must read exactly like pi's
 * own `shouldCompact` with `enabled` pinned true, and a conversation inside the nominal window but
 * past the reserve-inclusive threshold must still read as over.
 */

import { expect, test } from "bun:test";
import { shouldCompact, type SessionEntry, type SessionProjection } from "@earendil-works/pi-coding-agent";
import { estimateConversationTokens, measureFit, overFitThreshold, readFitCompaction, spanFits } from "../src/routing/fit.ts";
import { CLEAR_ENTRY_TYPE } from "../src/constants.ts";
import type { AgentMessage, AssistantMessage } from "../src/types/host.ts";
import { assistantMessage, customEntry, fakeModel, fakeProjection, messageEntry, systemMessage, userMessage } from "./host/fake-pi.ts";

const SMALL = fakeModel("fake", "small", { contextWindow: 32000 });

/** A user message whose body is `tokens` tokens by pi's chars/4 estimate. */
function messageOfTokens(tokens: number) {
	return userMessage("x".repeat(tokens * 4));
}

/**
 * A measureFit fixture: branch entries whose message entries project their whole message, plus a
 * projection over the same entries. The scope `measureFit` locates usage positions on the branch
 * and measures the projection, so a test builds the pair at once.
 */
function fitScope(entries: readonly SessionEntry[], projectionEntries?: Array<readonly [SessionEntry, AgentMessage[]]>) {
	const projected = projectionEntries ??
		entries.map((entry): [SessionEntry, AgentMessage[]] =>
			entry.type === "message" ? [entry, [entry.message]] : [entry, []]);
	const projection: SessionProjection = fakeProjection({
		entries: projected.map(([sourceEntry, messages]) => ({ sourceEntry, messages })),
		messages: projected.flatMap(([, messages]) => messages),
	});
	return { projection, branchEntries: entries };
}

/** A message and its branch entry under one id, projected whole. */
function msg(id: string, message: AgentMessage): SessionEntry {
	return messageEntry(message, id);
}

/** A provider usage reporting the context of one answer, split the way the test says. */
function usageWith(partial: Partial<NonNullable<AssistantMessage["usage"]>>): NonNullable<AssistantMessage["usage"]> {
	return {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		...partial,
	};
}

/** pi's compaction entry, with only the ids a branch position reads. */
function compactionEntry(id: string, parentId: string | null, firstKeptEntryId: string): SessionEntry {
	return {
		type: "compaction",
		id,
		parentId,
		timestamp: new Date(0).toISOString(),
		summary: "the earlier part of the conversation, summarized",
		firstKeptEntryId,
		tokensBefore: 1000,
	};
}

/** A `context_edit` that drops an earlier entry's content from the conversation. */
function contextEditEntry(id: string, parentId: string, targetId: string): SessionEntry {
	return { type: "context_edit", id, parentId, timestamp: new Date(0).toISOString(), targetId, replacement: null };
}

test("over the target threshold is over", () => {
	// window 32000, reserve 16384 → threshold 15616; one token past it is over.
	expect(overFitThreshold(15617, 32000, 16384)).toBe(true);
});

test("under the target threshold is not", () => {
	expect(overFitThreshold(15616, 32000, 16384)).toBe(false);
	expect(overFitThreshold(1, 32000, 16384)).toBe(false);
});

test("the comparison agrees with the exported shouldCompact when compaction is enabled", () => {
	const estimates = [0, 1, 15615, 15616, 15617, 31999, 32000, 40000];
	const reserve = 16384;
	for (const estimate of estimates) {
		expect(overFitThreshold(estimate, 32000, reserve)).toBe(
			shouldCompact(estimate, 32000, { enabled: true, reserveTokens: reserve, keepRecentTokens: 20000 }),
		);
	}
});

test("over the threshold within the nominal window is over", () => {
	// 20000 tokens fit the 32000 window itself; the reserve still puts them past the threshold.
	expect(overFitThreshold(20000, 32000, 16384)).toBe(true);
});

test("a span that exceeds the window does not fit", () => {
	expect(spanFits(40000, 32000, 16384)).toBe(false);
	// Past the threshold is not fitting, even inside the nominal window.
	expect(spanFits(20000, 32000, 16384)).toBe(false);
});

test("a span within the window fits", () => {
	expect(spanFits(15616, 32000, 16384)).toBe(true);
	expect(spanFits(0, 32000, 16384)).toBe(true);
});

test("the estimate counts projection messages and the received text", () => {
	const messages = [messageOfTokens(100), messageOfTokens(50)];
	expect(estimateConversationTokens(messages)).toBe(150);
	// The text is the input line pi has not put on the branch yet, measured by the same chars/4 rule.
	expect(estimateConversationTokens(messages, "x".repeat(40))).toBe(160);
	expect(estimateConversationTokens(messages, "")).toBe(150);
});

test("the reserve reads from the model override, then the ordinary key, then the host default", () => {
	const settings = {
		compaction: {
			reserveTokens: 8000,
			keepRecentTokens: 6000,
			modelOverrides: { "fake/small": { reserveTokens: 1000, keepRecentTokens: 2000 } },
		},
	};
	expect(readFitCompaction(settings, SMALL)).toEqual({ enabled: true, reserveTokens: 1000, keepRecentTokens: 2000 });

	const ordinary = { compaction: { reserveTokens: 8000, keepRecentTokens: 6000 } };
	expect(readFitCompaction(ordinary, SMALL)).toEqual({ enabled: true, reserveTokens: 8000, keepRecentTokens: 6000 });

	// No numbers anywhere: the host's exported default, not a spirits-side one.
	expect(readFitCompaction({}, SMALL).reserveTokens).toBe(16384);
	// A value pi would reject reads as unset, so the gate cannot invent a threshold from it.
	expect(readFitCompaction({ compaction: { reserveTokens: -1 } }, SMALL).reserveTokens).toBe(16384);
	expect(readFitCompaction({ compaction: { reserveTokens: 1.5 } }, SMALL).reserveTokens).toBe(16384);
});

test("the enabled reading only reads the boolean false as off", () => {
	expect(readFitCompaction({ compaction: { enabled: false } }, SMALL).enabled).toBe(false);
	expect(readFitCompaction({ compaction: { enabled: true } }, SMALL).enabled).toBe(true);
	expect(readFitCompaction({ compaction: {} }, SMALL).enabled).toBe(true);
});

// The estimate uses the host's over-counting heuristic, so a model's fit reads against the same
// numbers the gate's threshold check produces.
test("a conversation measured past a small window's threshold is over it", () => {
	const estimate = estimateConversationTokens([messageOfTokens(12000)], "x".repeat(4 * 5000));
	expect(estimate).toBe(17000);
	expect(overFitThreshold(estimate, SMALL.contextWindow, 16384)).toBe(true);
});

// ---------------------------------------------------------------------------
// measureFit: the usage-based reading (choose-clear-or-compact-on-role-switch, task 1.1)
// ---------------------------------------------------------------------------

test("measureFit with no usage anywhere is the chars/4 sum at ratio 1", () => {
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(400))),
		msg("a1", assistantMessage("y".repeat(400))), // the fake's default usage is all zero
	]);
	const reading = measureFit({ ...scope, dropCount: 0, inputText: "w".repeat(40) });
	expect(reading).toEqual({ tokens: 210, ratio: 1 });
});

test("measureFit bases on the newest valid usage and rides its ratio over later text", () => {
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(400))), // estimate 100
		msg("a1", assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 600 }) })), // estimate 100
		msg("u2", userMessage("z".repeat(80))), // estimate 20, after the reference
	]);
	// ratio = 600 / (100 + 100) = 3; tokens = 600 + (20 + 10 input) * 3.
	const reading = measureFit({ ...scope, dropCount: 0, inputText: "w".repeat(40) });
	expect(reading).toEqual({ tokens: 690, ratio: 3 });
});

test("measureFit floors a ratio under 1 to 1 instead of measuring small", () => {
	// The Japanese shape: the usage reads half of what chars/4 guesses, so the raw ratio is 0.5.
	const scope = fitScope([
		msg("u1", userMessage("あ".repeat(4000))), // estimate 1000
		msg("a1", assistantMessage("", { usage: usageWith({ totalTokens: 500 }) })),
	]);
	const reading = measureFit({ ...scope, dropCount: 0 });
	expect(reading).toEqual({ tokens: 500, ratio: 1 });
});

test("measureFit drops the cleared conversation before the boundary", () => {
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(4000))), // estimate 1000, before the boundary
		msg("a1", assistantMessage("y".repeat(40), { usage: usageWith({ totalTokens: 50000 }) })),
		customEntry(CLEAR_ENTRY_TYPE, null, "clear-1"),
		msg("u2", userMessage("z".repeat(40))), // estimate 10, after the boundary
	]);
	// clearedMessageCount counts the two conversation messages before the boundary; neither their
	// chars nor a1's usage may reach the reading.
	const reading = measureFit({ ...scope, dropCount: 2 });
	expect(reading).toEqual({ tokens: 10, ratio: 1 });
});

test("a system-carrying projection keeps no pre-boundary answer or usage in the reading", () => {
	// The projection shape the gate really hands over: system messages included, the clear
	// boundary's takeover compaction projected without messages, everything before the drop gone.
	const boundary = customEntry(CLEAR_ENTRY_TYPE, null, "clear-1");
	const scope = fitScope(
		[
			msg("sys", systemMessage("s".repeat(80))),
			msg("u1", userMessage("x".repeat(4000))),
			msg("a1", assistantMessage("y".repeat(40), { usage: usageWith({ totalTokens: 50000 }) })),
			boundary,
			msg("u2", userMessage("z".repeat(40))),
		],
	);
	// The system message is prompt state, never a dropped slot; the two conversation messages are.
	const reading = measureFit({ ...scope, dropCount: 2 });
	expect(reading).toEqual({ tokens: 30, ratio: 1 });
});

test("a usage before the newest compaction is expired and never the base", () => {
	const answer = assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 9000 }) });
	const boundary = compactionEntry("c1", "a1", "a1");
	// pi keeps the pre-compaction range from `firstKeptEntryId`, so the projection can still carry
	// an answer whose branch position sits before the compaction entry.
	const scope = fitScope(
		[msg("u1", userMessage("x".repeat(400))), msg("a1", answer), boundary, msg("u2", userMessage("z".repeat(80)))],
		[[boundary, []], [msg("a1", answer), [answer]], [msg("u2", userMessage("z".repeat(80))), [userMessage("z".repeat(80))]]],
	);
	// 9000 is not trusted; the reading falls to chars/4: 100 + 20.
	expect(measureFit({ ...scope, dropCount: 0 })).toEqual({ tokens: 120, ratio: 1 });
	// A re-measurement after this compaction keeps its pre-compaction ratio anyway.
	expect(measureFit({ ...scope, dropCount: 0, carriedRatio: 4 })).toEqual({ tokens: 480, ratio: 4 });
});

test("a usage before the newest context_edit is expired and never the base", () => {
	const answer = assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 9000 }) });
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(400))),
		msg("a1", answer),
		contextEditEntry("e1", "a1", "u1"),
	]);
	// The edit sits after the answer on the branch, so 9000 says nothing about the edited context:
	// the reading is the chars/4 sum, 100 + 100.
	expect(measureFit({ ...scope, dropCount: 0 })).toEqual({ tokens: 200, ratio: 1 });
});

test("aborted, errored, and all-zero answers after a valid one are base material only for estimates", () => {
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(400))), // estimate 100
		msg("a1", assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 600 }) })), // the reference
		msg("a2", assistantMessage("i".repeat(40), { stopReason: "aborted", usage: usageWith({ totalTokens: 99999 }) })), // est 10
		msg("a3", assistantMessage("r".repeat(40), { stopReason: "error", usage: usageWith({ totalTokens: 99999 }) })), // est 10
		msg("a4", assistantMessage("z".repeat(40), { usage: usageWith({ totalTokens: 0 }) })), // est 10
	]);
	// ratio = 600 / 200 = 3; the three later answers add their estimate through it, never a base.
	expect(measureFit({ ...scope, dropCount: 0 })).toEqual({ tokens: 690, ratio: 3 });
});

// A `system` message is a delta on the prompt, not conversation text: a section re-set under the
// same name replaces the state instead of doubling it, so the conversation below reads inside the
// threshold after the clear. Summing the historical system messages measured 16001 here and asked
// the terminal over a conversation that fits.
test("a superseded system section is not counted twice after a clear", () => {
	const scope = fitScope([
		msg("sys1", systemMessage("", { sections: { guide: "a".repeat(4 * 8000) } })), // superseded below
		msg("sys2", systemMessage("", { sections: { guide: "b".repeat(4 * 8000) } })),
		msg("u1", userMessage("old")),
		customEntry(CLEAR_ENTRY_TYPE, null, "clear-1"),
	]);
	// The replayed prompt state is the second copy alone (8000); the one-token input keeps the
	// reading inside the 15616 threshold, so the gate lets the input through without a confirmation.
	const reading = measureFit({ ...scope, dropCount: 1, inputText: "ok" });
	expect(reading).toEqual({ tokens: 8001, ratio: 1 });
	expect(overFitThreshold(reading.tokens, 32000, 16384)).toBe(false);
});

// The ratio's denominator replays the prompt state as of the reference: a removed section and a
// removed tool left no state to count, and the superseded draft and tool JSON must not inflate the
// denominator and floor the correction to 1.
test("the ratio denominator replays the prompt state, not every system delta", () => {
	const tool = { name: "t", description: "a tool the reference never had", parameters: {} };
	const scope = fitScope([
		msg("sys1", systemMessage("", { sections: { draft: "a".repeat(4 * 1000) }, toolsAdded: [tool] })),
		msg("sys2", systemMessage("", { sections: { draft: null }, toolsRemoved: [{ name: "t" }] })),
		msg("u1", userMessage("x".repeat(400))), // estimate 100
		msg("a1", assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 800 }) })), // estimate 100
	]);
	// The replayed state at the reference is empty, so the ratio is 800 / 200 = 4.
	expect(measureFit({ ...scope, dropCount: 0 })).toEqual({ tokens: 800, ratio: 4 });
});

// A prompt state grown after the reference is part of what the next request carries: the reading
// takes the growth the replay leaves on the reference's state, corrected by the ratio.
test("a prompt state grown after the reference rides the correction", () => {
	const scope = fitScope([
		msg("u1", userMessage("x".repeat(400))), // estimate 100
		msg("a1", assistantMessage("y".repeat(400), { usage: usageWith({ totalTokens: 600 }) })), // estimate 100
		msg("sys2", systemMessage("", { sections: { rules: "r".repeat(4 * 40) } })), // grown 40 after
	]);
	// ratio = 600 / 200 = 3; tokens = 600 + 40 * 3.
	expect(measureFit({ ...scope, dropCount: 0 })).toEqual({ tokens: 720, ratio: 3 });
});

test("it is the answer's output that crosses the threshold, and the reading includes it", () => {
	// window 32000, reserve 16384 → threshold 15616. Input-only usage fits; the same answer with
	// its output included is over. A reading that dropped output would let this through.
	const conversation = (totalTokens: number) =>
		fitScope([
			msg("u1", userMessage("x".repeat(400))),
			msg("a1", assistantMessage("", { usage: usageWith({ input: 14000, output: totalTokens - 14000, totalTokens }) })),
		]);
	const withOutput = measureFit({ ...conversation(16000), dropCount: 0 });
	expect(withOutput.tokens).toBe(16000);
	expect(overFitThreshold(withOutput.tokens, 32000, 16384)).toBe(true);

	const withoutOutput = measureFit({ ...conversation(14000), dropCount: 0 });
	expect(withoutOutput.tokens).toBe(14000);
	expect(overFitThreshold(withoutOutput.tokens, 32000, 16384)).toBe(false);
});
