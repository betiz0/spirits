/**
 * The gate's summary resolution inside the route (fit-gate change, tasks 3.1–3.4).
 *
 * Only a `direct` request that arrives while the gate's ahead compaction is in flight, and whose
 * span passes the role target's own threshold, may move to a model that held the conversation.
 * Every other request resolves and reports exactly as before, and every resolution of the running
 * compaction reports nothing, moved or role target alike: a summary is neither the step's
 * resolution nor the last request `status` names, and reporting the role target here would rewrite
 * that report with a conversation request that never happens.
 */

import { expect, test } from "bun:test";
import type { ExtensionContext, ModelRouteRequest, SessionEntry } from "@earendil-works/pi-coding-agent";
import type { PiModel } from "../src/types/host.ts";
import { fakeModel, slashCommandInfo, systemMessage, userMessage } from "./host/fake-pi.ts";
import {
	createNotificationGuard,
	createRoutingRoute,
	type GateState,
	type RouteDecision,
	type RoutePhase,
} from "../src/routing/router.ts";
import { createRoutingPhase } from "../src/routing/phase.ts";
import type { RoutingSettings } from "../src/config.ts";
import { makeAssistantEntry } from "./routing/fake-pi.ts";

const SMALL: PiModel = fakeModel("fake", "small", { contextWindow: 32000 });
const BIG: PiModel = fakeModel("fake", "big", { contextWindow: 128000 });

const SETTINGS: RoutingSettings = { defaultProvider: "fake", defaultModelId: "small" };
const RESERVE = 16384;
/** SMALL's threshold is 15616 and BIG's is 111616; 100000 sits between them. */
function bigSpan() {
	return [userMessage("x".repeat(100000 * 4))];
}

/** A conversation of exactly `tokens` by the chars/4 estimate the route makes without a ratio. */
function spanOfTokens(tokens: number) {
	return [userMessage("x".repeat(tokens * 4))];
}

/** The gate's ahead compaction is running, calibrated at `summaryRatio`. */
function compacting(summaryRatio = 1): () => GateState {
	return () => ({ inFlight: true, summaryRatio });
}

/** The gate waits on its confirmation: the conversation is held, but nothing is compacting. */
function confirming(): () => GateState {
	return () => ({ inFlight: true, summaryRatio: undefined });
}

function harness(options: {
	available: PiModel[];
	authed?: string[];
	branch?: readonly SessionEntry[];
	/** The gate's state the route reads. Absent means no gate is wired at all. */
	gateState?: () => GateState;
	phase?: RoutePhase;
}) {
	const authed = new Set(options.authed ?? ["fake"]);
	const ctx = {
		ui: { notify: () => {} },
		modelRegistry: {
			getAvailable: () => [...options.available],
			find: (provider: string, modelId: string) =>
				options.available.find((model) => model.provider === provider && model.id === modelId),
			hasConfiguredAuth: (model: PiModel) => authed.has(model.provider),
		},
		sessionManager: {
			getBranch: () => [...(options.branch ?? [])],
		},
	} as unknown as ExtensionContext;

	let resolved = 0;
	const decisions: RouteDecision[] = [];
	const route = createRoutingRoute({
		phase: options.phase ?? { current: () => "normal" },
		readSettings: () => SETTINGS,
		guard: createNotificationGuard(),
		onResolved: () => {
			resolved += 1;
		},
		onRoute: (decision) => decisions.push(decision),
		...(options.gateState ? { gateState: options.gateState } : {}),
		readCompaction: () => ({ enabled: true, reserveTokens: RESERVE, keepRecentTokens: 20000 }),
	});
	const request = (overrides: Partial<ModelRouteRequest> = {}): ModelRouteRequest => ({
		model: fakeModel("spirits", "auto"),
		thinkingLevel: "medium",
		reason: "user",
		messages: [],
		...overrides,
	});
	return {
		route: (overrides: Partial<ModelRouteRequest> = {}) => route(request(overrides), ctx),
		decisions,
		resolvedCount: () => resolved,
	};
}

// spec "dual-model-routing / 先行圧縮の要約先の解決": 判別できないリクエストは従来どおり
test("no gate summary resolution when the gate is not running", () => {
	// A route wired without the gate reads at all: the rule cannot fire.
	const plain = harness({ available: [SMALL, BIG] });
	expect(plain.route({ reason: "direct", messages: bigSpan() }).model).toEqual(SMALL);
	expect(plain.decisions.length).toBe(1);

	// A route wired with the gate, flag down: the same answer through the same code path.
	let inFlight = false;
	const wired = harness({
		available: [SMALL, BIG],
		gateState: () => ({ inFlight, summaryRatio: 1 }),
	});
	expect(wired.route({ reason: "direct", messages: bigSpan() }).model).toEqual(SMALL);
	expect(wired.decisions.length).toBe(1);
	inFlight = true;
	// In flight with a ratio: a span that fits the role target resolves there, and the running
	// compaction's resolution reports nothing — no new decision, no new resolution.
	expect(wired.route({ reason: "direct", messages: [userMessage("short")] }).model).toEqual(SMALL);
	expect(wired.decisions.length).toBe(1);
	expect(wired.resolvedCount()).toBe(1);
});

// spec scenario "振り分け先より大きい会話の要約"
test("a gate summary takes the previous model when the role target cannot hold the span", () => {
	const route = harness({ available: [SMALL, BIG], gateState: compacting() });

	const result = route.route({ reason: "direct", messages: bigSpan(), previous: { model: BIG, thinkingLevel: "medium" } });

	expect(result.model).toEqual(BIG);
	// The moved request reports nothing: no resolution for the phase, no request for `status`.
	expect(route.decisions).toEqual([]);
	expect(route.resolvedCount()).toBe(0);
});

// spec scenario "収容できるモデルが無い"
test("a gate summary keeps the role target when nothing else can hold it", () => {
	// The branch has no successful response, and a `previous` from an unauthenticated provider is
	// re-checked against the catalog: nothing can hold the span, so the role target answers as before.
	const routeNoAuth = harness({ available: [SMALL, BIG], authed: [], gateState: compacting() });
	const routeNoBranch = harness({ available: [SMALL, BIG], gateState: compacting() });

	expect(routeNoAuth.route({ reason: "direct", messages: bigSpan(), previous: { model: BIG } }).model).toEqual(SMALL);
	expect(routeNoBranch.route({ reason: "direct", messages: bigSpan() }).model).toEqual(SMALL);
	// Both resolutions belong to the running compaction: no candidate is still not a conversation
	// request, so neither the phase resolution nor the `status` report fires.
	expect(routeNoAuth.decisions).toEqual([]);
	expect(routeNoAuth.resolvedCount()).toBe(0);
	expect(routeNoBranch.decisions).toEqual([]);
	expect(routeNoBranch.resolvedCount()).toBe(0);
});

test("other direct requests resolve as before", () => {
	// The gate waits on its confirmation — no ratio — and this `direct` request's span fits the
	// role target: a branch summary or an extension call, not the gate's, and it reports like one.
	const route = harness({ available: [SMALL, BIG], gateState: confirming() });

	const result = route.route({ reason: "direct", messages: [userMessage("summarize the branch")] });

	expect(result.model).toEqual(SMALL);
	expect(route.decisions.length).toBe(1);
});

// spec "dual-model-routing / 先行圧縮の要約先の解決": only the gate's summary moves; a conversation
// request the user asked for keeps its role target even while the flag is up.
test("a conversation request keeps its role target while the gate is in flight", () => {
	const route = harness({ available: [SMALL, BIG], gateState: compacting() });

	expect(route.route({ reason: "user", messages: bigSpan() }).model).toEqual(SMALL);
	expect(route.decisions.length).toBe(1);
});

// task 3.4: the summary runs on the model that held the conversation — here the branch's latest
// successful response, which is the candidate pi itself would have named as `previous`.
test("the summary request runs on the model that held the conversation", () => {
	const route = harness({
		available: [SMALL, BIG],
		gateState: compacting(),
		// The last successful answer came from BIG: it demonstrably held this conversation.
		branch: [makeAssistantEntry("fake", "big")],
	});

	const result = route.route({ reason: "direct", messages: bigSpan() });

	expect(result.model.id).toBe("big");
	expect(result.model.contextWindow).toBe(128000);
});

// A `previous` the catalog no longer lists is not a candidate; the walk continues to the branch.
test("a previous model off the catalog falls to the branch's latest successful model", () => {
	const gone = fakeModel("fake", "retired", { contextWindow: 128000 });
	const route = harness({
		available: [SMALL, BIG],
		gateState: compacting(),
		branch: [makeAssistantEntry("fake", "big")],
	});

	expect(route.route({ reason: "direct", messages: bigSpan(), previous: { model: gone } }).model).toEqual(BIG);
});

// The step's role is untouched by the moved request: the route never reports it and never resolves it.
test("a gate summary leaves the step phase alone", () => {
	const phase = createRoutingPhase({ listCommands: () => [slashCommandInfo("opsx-propose", "prompt")] });
	phase.handleInput("/opsx-propose fit-gate");
	const step = phase.step();
	expect(step?.name).toBe("opsx-propose");
	const route = harness({ available: [SMALL, BIG], gateState: compacting(), phase });

	route.route({ reason: "direct", messages: bigSpan(), previous: { model: BIG } });

	// `requestResolved` never fired, so the step still reads as a step whose run has not happened.
	expect(phase.step()).toEqual(step);
	// A later idle input drops a step that never resolved, exactly as an input whose run never started does.
	phase.handleInput("anything");
	expect(phase.step()).toBeUndefined();
});

// spec "dual-model-routing / 先行圧縮の要約先の解決": 判定に使う推算は、圧縮の前に得た比を文字数
// 推算に掛けた値。
// A Japanese conversation reads small by chars/4 and real by usage: without the ratio the summary
// looks like it fits the role target, and the route would keep it there — onto the model that is
// about to be told the conversation is too big.
test("the ratio reveals a summary the raw estimate reads as fitting", () => {
	// 15000 by chars/4 fits SMALL's 15616 threshold; the ratio of 2 the pre-compaction measurement
	// calibrated puts it at 30000, which only BIG (threshold 111616) holds.
	const calibrated = harness({ available: [SMALL, BIG], gateState: compacting(2) });
	const uncalibrated = harness({ available: [SMALL, BIG], gateState: compacting(1) });
	const request = { reason: "direct" as const, messages: spanOfTokens(15000), previous: { model: BIG } };

	expect(calibrated.route(request).model).toEqual(BIG);
	// The moved request still reports nothing.
	expect(calibrated.decisions).toEqual([]);
	// The same request with a ratio of 1 is still the running compaction's resolution: the role
	// target answers, and nothing is reported for it either.
	expect(uncalibrated.route(request).model).toEqual(SMALL);
	expect(uncalibrated.decisions).toEqual([]);
	expect(uncalibrated.resolvedCount()).toBe(0);
});

// C-3: the span the summary is judged by carries the prompt state folded, the way the request
// carries it. A section re-set under the same name counted twice read the same conversation past
// BIG's threshold and left the summary on SMALL, the model that cannot hold it.
test("a superseded system section does not move the gate summary off the model that holds it", () => {
	// The prompt state the request carries is `guide`'s second copy: 4000 characters, 1000 tokens, on
	// a 54000-token conversation. Folded the span is 55000, and the ratio of 2 the pre-compaction
	// measurement calibrated reads 110000 — inside BIG's 111616 threshold. Summing the superseded copy
	// too reads 56000, and 112000 no longer fits anywhere.
	const current = systemMessage("", { sections: { guide: "b".repeat(4000) } });
	const superseded = systemMessage("", { sections: { guide: "a".repeat(4000) } });
	const conversation = [current, ...spanOfTokens(54000)];
	const route = harness({ available: [SMALL, BIG], gateState: compacting(2) });

	expect(route.route({ reason: "direct", messages: conversation, previous: { model: BIG } }).model).toEqual(BIG);
	expect(route.route({ reason: "direct", messages: [superseded, ...conversation], previous: { model: BIG } }).model).toEqual(
		BIG,
	);
	// Both resolutions belong to the running compaction, so neither one is reported.
	expect(route.decisions).toEqual([]);
	expect(route.resolvedCount()).toBe(0);
});

// spec scenario "判別できないリクエストは従来どおり" (the confirmation's half): the gate holds the
// conversation while it asks the user, and a summary that arrives then has no ratio to be judged by.
test("a summary that arrives during the confirmation keeps the role target", () => {
	const route = harness({ available: [SMALL, BIG], gateState: confirming() });

	expect(route.route({ reason: "direct", messages: bigSpan() }).model).toEqual(SMALL);
	// It reports like the ordinary request it is: the gate's silent move did not happen.
	expect(route.decisions.length).toBe(1);
});

// spec "dual-model-routing / 先行圧縮の要約先の解決": the ratio marks the ahead compaction, so a
// conversation measured at ratio 1 and a conversation with no measurement at all are not the same
// state even though the in-flight flag reads the same in both.
test("a carried ratio of 1 moves the summary the confirmation wait leaves alone", () => {
	const compactingAtOne = harness({ available: [SMALL, BIG], gateState: compacting(1) });
	const waiting = harness({ available: [SMALL, BIG], gateState: confirming() });

	// The running compaction's summary goes to the model that held the conversation.
	expect(compactingAtOne.route({ reason: "direct", messages: bigSpan(), previous: { model: BIG } }).model).toEqual(BIG);
	expect(compactingAtOne.decisions).toEqual([]);
	// The same request during the confirmation stays on the role target, reported.
	expect(waiting.route({ reason: "direct", messages: bigSpan(), previous: { model: BIG } }).model).toEqual(SMALL);
	expect(waiting.decisions.length).toBe(1);
});
