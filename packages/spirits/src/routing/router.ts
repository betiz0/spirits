/**
 * The `route()` body of `spirits/auto`: read the step phase, resolve the target and the thinking
 * level, and report the role.
 *
 * The route neither enters nor leaves a step (design Decision 2); it reads what the event handlers
 * decided. Settings are read per request so an edit takes effect on the next request (Decision 1), and
 * notices are deduplicated per run because `route()` runs for every continuation (Decision 8).
 */

import type { ExtensionContext, ModelRoute, ModelRouteRequest } from "@earendil-works/pi-coding-agent";
import {
	MODEL_ROLE_NORMAL,
	MODEL_ROLE_STRONG,
	NOTIFY_KEY_NORMAL_UNUSABLE,
	NOTIFY_KEY_PREVIOUS_FALLBACK,
	NOTIFY_KEY_STRONG_UNUSABLE,
	ROUTING_MODEL_ID,
	ROUTING_PROVIDER_ID,
} from "../constants.ts";
import type { RoutingSettings } from "../config.ts";
import type { PiModel, ThinkingLevel } from "../types/host.ts";
import type { FitCompactionSettings } from "./fit.ts";
import { estimateConversationTokens, overFitThreshold, spanFits } from "./fit.ts";
import type { ActiveStep } from "./phase.ts";
import { resolveRequestPlan } from "./plan.ts";
import { findPhysicalModel, type ModelLookup, modelKey, latestSuccessfulModel } from "./resolve.ts";

/** Notification reasons, deduplicated within one agent run (design Decision 8). */
export interface NotificationGuard {
	/** True the first time `key` is seen since the last settle. */
	shouldSend(key: string): boolean;
	/** Let every reason notify again: the run that produced them is over. */
	settle(): void;
}

/** Build a guard whose seen reasons clear on settle, so a kill or crash cannot strand a key. */
export function createNotificationGuard(): NotificationGuard {
	const seen = new Set<string>();
	return {
		shouldSend(key) {
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		},
		settle() {
			seen.clear();
		},
	};
}

/**
 * The phase view the route reads. `createRoutingPhase()` satisfies it in full.
 *
 * `step` is optional because a caller that has no step machine — a degraded routing layer, or a test of
 * one route branch — reports nothing, which reads as "the session runs on the lock alone".
 */
export interface RoutePhase {
	/** Role the phase settled on: the running step's default role, or the session lock. */
	current(): string;
	/** The running step, or undefined when the session runs on the lock alone. */
	step?(): ActiveStep | undefined;
}

/**
 * What one request resolved to, as the route reports it.
 *
 * The host's route result names the model and the thinking level and holds nothing else: the role is
 * spirits' own decision and does not travel through the host (spec `dual-model-routing` / ModelRoute の
 * role は使わない). It leaves the route through this report, which is what keeps the footer badge and
 * `/spirits-role status` on the role that answered.
 */
export interface RouteDecision {
	/** Role the route settled on, which is not always the session lock. */
	role: string;
	/** Physical model that answers the request. */
	model: PiModel;
	/** Thinking level the request asked for, before pi rounds it to the model. */
	thinkingLevel?: ThinkingLevel;
}

/**
 * What the fit gate reports about itself: whether it holds the conversation, and the ratio the
 * measurement made before its compaction calibrated.
 *
 * `summaryRatio` is a number only while the ahead compaction actually runs. The confirmation wait
 * holds the conversation with no ratio, and a summary that arrives then resolves the way it did
 * before the ratio existed.
 */
export interface GateState {
	/** Whether the gate holds the conversation, from the over-threshold judgment to its end. */
	inFlight: boolean;
	/** The pre-compaction usage over its chars/4 estimate, only during the ahead compaction. */
	summaryRatio: number | undefined;
}

/**
 * Inputs the route reads per request. Injectable so a test drives every branch without pi.
 */
export interface RouterDeps {
	/** Current step phase, implemented by `createRoutingPhase()`. */
	phase: RoutePhase;
	/** Effective settings, read per request and never cached. */
	readSettings: () => RoutingSettings;
	guard: NotificationGuard;
	/** Reports that this request resolved a target, which is what keeps its step alive. */
	onResolved?: () => void;
	/**
	 * Reports the resolved role, model and level before the result goes back to pi.
	 *
	 * A reporter that throws is the caller's problem to contain: the route hands it the decision and
	 * nothing else, so a footer that will not take a write cannot reach the route through it.
	 */
	onRoute?: (decision: RouteDecision, ctx: ExtensionContext) => void;
	/**
	 * The fit gate's state, read per request.
	 *
	 * The one signal that separates a summary the gate is running from every other `direct` request
	 * (branch summaries, bug reports, extension calls), which the host does not tag (design Decision
	 * D4 of the fit-gate change). Absent means no gate is wired, and no `direct` request is moved.
	 *
	 * The ratio comes along in the same read because it belongs to the same fact: only a summary the
	 * ahead compaction is asking for has one, and the gate's confirmation wait is the same in-flight
	 * state without it (design Decision D2 of choose-clear-or-compact-on-role-switch).
	 */
	gateState?: () => GateState;
	/** Resolve pi's compaction numbers for one candidate model, for the fit comparison. */
	readCompaction?: (model: PiModel) => FitCompactionSettings;
}

/** The role and level rules live with the plan, so every caller composes them the same way. */
export { resolveRequestRole, resolveRequestThinkingLevel } from "./plan.ts";

/**
 * The summary model for a gated ahead-compaction, or undefined to answer on the role target.
 *
 * The three conditions of design Decision D4 are checked here and nowhere else: the caller has
 * already read the gate's state and come with a ratio, this sees `reason === "direct"`, and this
 * measures whether the ratio-corrected span passes the role target's own threshold. Only then do the
 * candidates walk — the request's
 * `previous` first, then the branch's latest successful model — and a candidate answers only when
 * the current catalog lists it physical, its provider has credentials, and its own threshold holds
 * the span. Nothing fitting is not a failure: the role target is returned as it was before the gate
 * existed, and the gate's own block path reports why the compaction did not shrink the conversation.
 */
function gateSummaryModel(
	request: ModelRouteRequest,
	ctx: ExtensionContext,
	target: PiModel,
	readCompaction: (model: PiModel) => FitCompactionSettings,
	summaryRatio: number,
): PiModel | undefined {
	// Pi 1.10.0 resolves the summary's physical model before it assembles the summary body: this
	// request is the message list handed to that resolution, and what is measurable here is its
	// chars/4 estimate — the text that goes out is serialized only after the model is decided.
	// `estimateConversationTokens` folds the prompt state the way the gate's own measurement does, so
	// a superseded system delta cannot read a larger span than the request carries, and the ratio the
	// pre-compaction measurement calibrated is what makes that estimate read like the conversation
	// the compaction is summarizing, instead of the under-read that let the request through (design
	// Decision D2 of choose-clear-or-compact-on-role-switch).
	const span = Math.ceil(estimateConversationTokens(request.messages) * summaryRatio);
	const targetSettings = readCompaction(target);
	if (!overFitThreshold(span, target.contextWindow, targetSettings.reserveTokens)) return undefined;
	const lookup: ModelLookup = ctx.modelRegistry;
	const available = lookup.getAvailable();
	const latest = latestSuccessfulModel(ctx.sessionManager.getBranch(), ctx.modelRegistry).model;
	const candidates: PiModel[] = [...(request.previous ? [request.previous.model] : []), ...(latest ? [latest] : [])];
	for (const candidate of candidates) {
		const model = findPhysicalModel(available, candidate.provider, candidate.id);
		if (!model || !lookup.hasConfiguredAuth(model)) continue;
		const candidateSettings = readCompaction(model);
		if (spanFits(span, model.contextWindow, candidateSettings.reserveTokens)) return model;
	}
	return undefined;
}

/** The `spirits/auto` route. */
export function createRoutingRoute(deps: RouterDeps): (request: ModelRouteRequest, ctx: ExtensionContext) => ModelRoute {
	return (request, ctx) => {
		const settings = deps.readSettings();
		const lookup: ModelLookup = ctx.modelRegistry;
		const step = deps.phase.step?.();
		// The resolution is one function so the list and the child cannot compose a different answer
		// (design Decision 15). Notices, the missing-target error, and `onResolved` stay here: they belong
		// to the request rather than to the resolution.
		const plan = resolveRequestPlan({
			...(step ? { step } : {}),
			settings,
			phaseRole: deps.phase.current(),
			lookup,
			...(request.thinkingLevel ? { sessionThinkingLevel: request.thinkingLevel } : {}),
			...(request.previous ? { previous: request.previous } : {}),
		});
		// Both answers are the same shape: a route always names a level, and pi hands us the session's own
		// selection when the plan leaves it out (design Decision 15). The role goes to the reporter, not
		// into the result the host reads.
		const answer = (role: string, model: PiModel): ModelRoute => {
			deps.onResolved?.();
			deps.onRoute?.({
				role,
				model,
				...(plan.thinkingLevel ? { thinkingLevel: plan.thinkingLevel } : {}),
			}, ctx);
			return {
				model,
				thinkingLevel: plan.thinkingLevel ?? request.thinkingLevel,
			};
		};

		// A summary for the gate's ahead compaction runs where the conversation already fit, not on the
		// role target that is about to receive it. Reporting stays off: the request is neither the run's
		// resolution nor the last request the user asked for (design Decision D4 of the fit-gate change).
		if (plan.model && request.reason === "direct" && deps.readCompaction) {
			const gate = deps.gateState?.();
			// Only the summary a running ahead compaction asks for moves. While the gate merely waits on
			// its confirmation there is no ratio, and a `direct` request that reaches the route then — a
			// branch summary, an extension call — answers on the role target as it always has (design
			// Decision D2 of choose-clear-or-compact-on-role-switch).
			if (gate?.inFlight && gate.summaryRatio !== undefined) {
				// Every resolution of the running compaction stays silent, the moved one and the role
				// target alike: a summary that needs no alternative is still not the run's resolution
				// and still not the request `status` names, and reporting it would rewrite the last
				// report with a conversation request that never happens.
				const summary = gateSummaryModel(request, ctx, plan.model, deps.readCompaction, gate.summaryRatio);
				return {
					model: summary ?? plan.model,
					thinkingLevel: plan.thinkingLevel ?? request.thinkingLevel,
				};
			}
		}

		if (plan.source === "strong" && plan.model) {
			return answer(MODEL_ROLE_STRONG, plan.model);
		}

		// A strong request with no configured target falls back in silence; only a configured target that
		// cannot be used is worth a notice.
		if (plan.strongUnavailable && settings.strong && deps.guard.shouldSend(NOTIFY_KEY_STRONG_UNUSABLE)) {
			ctx.ui.notify(
				`strong model ${modelKey(settings.strong)} is unavailable; running ${MODEL_ROLE_NORMAL}`,
				"warning",
			);
		}

		if (!plan.model) {
			throw new Error(
				`${ROUTING_PROVIDER_ID}/${ROUTING_MODEL_ID} has no normal model: set models.normal, or defaultProvider and defaultModel in settings`,
			);
		}
		// A configured normal that could not be used is the user's own setting failing, so it is named
		// even when pi's default model caught the request. Nothing configured and pi's default answering
		// is the ordinary case, and stays quiet.
		if (plan.normalUnusable && settings.normal && deps.guard.shouldSend(NOTIFY_KEY_NORMAL_UNUSABLE)) {
			ctx.ui.notify(
				`normal model ${modelKey(settings.normal)} is unavailable; running ${modelKey(plan.model)}`,
				"warning",
			);
		}
		if (plan.normal?.source === "previous" && deps.guard.shouldSend(NOTIFY_KEY_PREVIOUS_FALLBACK)) {
			ctx.ui.notify(`default model is unavailable; continuing with ${modelKey(plan.model)}`, "warning");
		}
		return answer(MODEL_ROLE_NORMAL, plan.model);
	};
}
