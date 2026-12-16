/**
 * The `before_agent_start` section that names the model a routed run answers on.
 *
 * Pi 1.9.1 added a `model` section to the system prompt, and 1.10.0 derives it from the model the next
 * request goes to (`core/system-prompt.js`: `renderModel`). Under `spirits/auto` that selection is the
 * virtual model, so the section reads `You are powered by the model Auto (id: auto, provider: spirits).`
 * while a physical model answers: every routed run starts by being told the wrong thing about itself.
 * This handler writes that one key with the physical model's own sentence, in the host's two forms.
 *
 * The write goes to `event.systemPromptOptions.sections`, never to `systemPromptOptions.model`. The host
 * re-assigns `options.model = this._promptModel()` after every handler has run
 * (`core/agent-session.js`: `_preparePromptAndToolLoadout`), so a handler that changed the model would be
 * undone, while `buildSystemPromptSections()` applies the extension's sections after the automatic ones
 * and a second write to `model` replaces it (design D2).
 *
 * The sentence comes out of the same resolution the route makes for the run — the running step, the role
 * settings, the phase's current role — so the section and the request cannot name different models. The
 * conversation the last-successful-model scan reads is the run's own projection rather than the fit gate's
 * branch: `resolveModel()` hands `findLatestResponse` the messages of `buildSessionProjection()`, which
 * holds neither what the latest compaction left out nor what a `context_edit` removes with
 * `replacement: null`. The compaction-aware entry list alone still keeps an answer a history edit dropped,
 * so its model name would reach a run that never asks it (design D4).
 */

import { type ExtensionAPI, type ExtensionContext, type SessionEntry } from "@earendil-works/pi-coding-agent";
import type { RoutingSettings } from "../config.ts";
import { isRoutingModel } from "../constants.ts";
import type { RoutingPhase } from "./phase.ts";
import { resolveRequestPlan } from "./plan.ts";
import { latestSuccessfulModel } from "./resolve.ts";

/** The key of pi's own model section, which is the one this handler replaces (`promptSections.model`). */
const MODEL_SECTION_NAME = "model";

/** Pi's sentence for a model whose display name differs from its id. */
const MODEL_SECTION_WITH_ID = (name: string, id: string, provider: string): string =>
	`You are powered by the model ${name} (id: ${id}, provider: ${provider}).`;

/** ... and the shortened one for a model whose display name is its id. */
const MODEL_SECTION_PROVIDER_ONLY = (name: string, provider: string): string =>
	`You are powered by the model ${name} (provider: ${provider}).`;

/**
 * Register the model section for this runtime.
 *
 * The handler writes nothing outside that key, and it writes nothing at all in the three cases where the
 * host's own value is the right one (design D5): a session on a physical model, which already gets its
 * section from that model; a session whose routing cannot resolve a target, which is a request the route
 * ends with an error rather than one that answers on some other model; and — because the whole thing is
 * one optional registration in the entry — a runtime where the routing did not register at all, where no
 * handler exists to run.
 */
export function registerRoutingModelSection(
	pi: ExtensionAPI,
	options: {
		/** Role phase of the session: the step a run is in and the role that step settled on. */
		phase: Pick<RoutingPhase, "current" | "step">;
		/** Effective role settings, read per request and never cached, as every other reader here does. */
		readSettings: () => RoutingSettings;
	},
): void {
	pi.on("before_agent_start", (event, ctx) => {
		if (!isRoutingModel(ctx.model)) return;
		const step = options.phase.step();
		// The same composition the fit gate writes down, with `previous` from the answers this run carries.
		const previous = latestSuccessfulModel(answeredEntries(ctx), ctx.modelRegistry).model;
		const plan = resolveRequestPlan({
			...(step ? { step } : {}),
			settings: options.readSettings(),
			phaseRole: options.phase.current(),
			lookup: ctx.modelRegistry,
			...(previous ? { previous: { model: previous } } : {}),
		});
		const model = plan.model;
		if (model === undefined) return;
		event.systemPromptOptions.sections[MODEL_SECTION_NAME] =
			model.name === model.id
				? MODEL_SECTION_PROVIDER_ONLY(model.name, model.provider)
				: MODEL_SECTION_WITH_ID(model.name, model.id, model.provider);
	});
}

/**
 * The answers the run's own request carries.
 *
 * The route reads `buildSessionProjection()` (`_installAgentRequestProjection()` → `resolveModel()` →
 * `findLatestResponse`), so an entry projects here only when the run sees it: outside the latest
 * compaction's kept range, inside an omission a `context_edit` with `replacement: null` made, or state-only,
 * and its answer is absent. Entries whose projection holds an assistant message are the ones that can be
 * that response, and their sources go back in the order `latestSuccessfulModel()` walks them.
 *
 * A host with no session to project yields nothing, so the scan reports no previous model rather than
 * throwing: a `before_agent_start` that throws takes the run down with it.
 */
function answeredEntries(ctx: ExtensionContext): readonly SessionEntry[] {
	try {
		return ctx.sessionManager
			.buildSessionProjection()
			.entries.filter((entry) => entry.messages.some((message) => message.role === "assistant"))
			.map((entry) => entry.sourceEntry);
	} catch {
		return [];
	}
}
