/**
 * The section that names the model a routed run answers on.
 *
 * pi 1.10.0 writes the system prompt's `model` section from the session's own selection, so a session on
 * `spirits/auto` is told it runs on the virtual model while a physical model answers. The handler of
 * `routing/model-section.ts` replaces that one key with the model the routing picks for the same step,
 * the same role settings, and the same phase, and leaves every other section alone (design D2, D4, D5 of
 * `upgrade-pi-host-1-10-0`).
 *
 * The expected sentences are written out here from pi's own `renderModel`, quoted from the pinned host's
 * `dist/core/system-prompt.js` in task 2.1: the full form names the id and the provider, and a display
 * name equal to the model id takes the short form that names only the provider. Writing them independently
 * of the module is what makes a change to its template a failing test rather than a matching one.
 *
 * The branch cases read through pi's own `buildSessionProjection`, because that — not the entry list — is
 * the conversation whose last answer the run's route sees.
 */

import { expect, test } from "bun:test";
import type { BeforeAgentStartEvent, ExtensionContext, SessionEntry } from "@earendil-works/pi-coding-agent";
import type { PiModel } from "../src/types/host.ts";
import {
	asExtensionApi,
	assistantMessage,
	fakeBeforeAgentStartEvent,
	fakeModel,
	fakeSessionManager,
	fakeSystemPromptOptions,
	messageEntry,
	slashCommandInfo,
	userMessage,
} from "./host/fake-pi.ts";
import { buildSessionProjection } from "./pi-runtime/session-manager.ts";
import { readRoutingSettings } from "../src/config.ts";
import { SKILL_COMMAND_PREFIX } from "../src/constants.ts";
import { latestSuccessfulModel } from "../src/routing/resolve.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { registerRoutingModelSection } from "../src/routing/model-section.ts";
import {
	AUTO_SELECTION,
	fakeCatalog,
	FakePi,
	makeInputEvent,
	makeRequest,
} from "./routing/fake-pi.ts";

/** The key of pi's own section, which is the only key this handler writes. */
const MODEL_SECTION_NAME = "model";

const SONNET: PiModel = fakeModel("anthropic", "claude-sonnet-4-5", { name: "Sonnet 4.5" });
const OPUS: PiModel = fakeModel("anthropic", "claude-opus-4-7", { name: "Opus 4.7" });
/** The display name is the model id here, which is the case pi renders without `id:`. */
const HAIKU: PiModel = fakeModel("anthropic", "claude-haiku-4-5");

const SONNET_SECTION = "You are powered by the model Sonnet 4.5 (id: claude-sonnet-4-5, provider: anthropic).";
const OPUS_SECTION = "You are powered by the model Opus 4.7 (id: claude-opus-4-7, provider: anthropic).";
const HAIKU_SECTION = "You are powered by the model claude-haiku-4-5 (provider: anthropic).";

/**
 * The routing and the section, registered on one host over one catalog.
 *
 * Both read the same phase and the same settings reader, which is what makes the section a report of the
 * route rather than a second opinion (design D4).
 */
function harness(
	options: {
		settings?: Record<string, unknown>;
		available?: readonly PiModel[];
		branch?: readonly SessionEntry[];
		/** The session's selection. Defaults to `spirits/auto`, the routed case. */
		model?: PiModel;
	} = {},
): { pi: FakePi; ctx: ExtensionContext } {
	const pi = new FakePi();
	// The step this file opens, as pi reports a loaded skill.
	pi.slashCommands = [slashCommandInfo("skill:sprt-opsx-review-change", "skill")];
	pi.settings =
		options.settings ?? {
			defaultProvider: "anthropic",
			defaultModel: "claude-sonnet-4-5",
			models: { strong: "anthropic/claude-opus-4-7" },
		};
	const settings = () => readRoutingSettings(pi.settings);
	const routing = registerDualModelRouting(asExtensionApi(pi));
	registerRoutingModelSection(asExtensionApi(pi), { phase: routing.phase, readSettings: settings });
	const catalog = fakeCatalog({
		available: [...(options.available ?? [SONNET, OPUS])],
		authedProviders: ["anthropic"],
		model: options.model ?? AUTO_SELECTION,
	});
	// A branch is read as a projection here, not as the flat list `fakeCatalog` projects: what the run
	// carries is what this section may name (design D4).
	const ctx = options.branch === undefined ? catalog.ctx : projectedBranch(catalog.ctx, options.branch);
	return { pi, ctx };
}

/**
 * The context of a session whose conversation is pi's own projection over these entries.
 *
 * The plain fake contributes one message per entry, so it keeps every answer a run does not carry — one
 * outside the latest compaction's kept range, and one a `context_edit` omits with `replacement: null`. Both
 * decide which model this section names, so the branch cases read through the host function.
 */
function projectedBranch(ctx: ExtensionContext, branch: readonly SessionEntry[]): ExtensionContext {
	const entries = [...branch];
	return {
		...ctx,
		sessionManager: fakeSessionManager({
			getBranch: () => entries,
			buildSessionProjection: () => buildSessionProjection(entries),
		}),
	};
}

/** One run start on this host, returning the sections the handlers left behind. */
async function startRun(
	pi: FakePi,
	ctx: ExtensionContext,
	sections: Record<string, string> = {},
): Promise<Record<string, string | undefined>> {
	const event: BeforeAgentStartEvent = fakeBeforeAgentStartEvent({
		prompt: "hello",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, ctx);
	expect(pi.errors).toEqual([]);
	return event.systemPromptOptions.sections as Record<string, string | undefined>;
}

// spec `dual-model-routing` / 振り分け先を model 節に出す: the normal answer, in pi's own sentence. The
// route of the same host, context, and request returns that model, which is the agreement the section has
// to keep — not a name the handler chose on its own.
test("a routed run is told the normal model that answers it", async () => {
	const { pi, ctx } = harness();

	const route = pi.route()(makeRequest(), ctx) as { model: PiModel };
	expect(route.model).toBe(SONNET);
	expect((await startRun(pi, ctx))[MODEL_SECTION_NAME]).toBe(SONNET_SECTION);
});

// spec scenario "strong を要求するステップでは strong の送信先が出る": the step the skill line opened is
// a strong step, so its run's section names the strong target.
test("a run inside the review step is told the strong model", async () => {
	const { pi, ctx } = harness();
	await pi.fire("input", makeInputEvent(`${SKILL_COMMAND_PREFIX}sprt-opsx-review-change upgrade-pi-host-1-10-0`), ctx);

	expect((await startRun(pi, ctx))[MODEL_SECTION_NAME]).toBe(OPUS_SECTION);
});

// spec scenario "表示名がモデル ID と同じときは短縮形になる": pi's `renderModel` drops the `id:` part when
// the display name is the id, and the section copies that form rather than always writing both.
test("a model whose display name is its id takes the short form", async () => {
	const { pi, ctx } = harness({
		available: [HAIKU, SONNET],
		settings: { defaultProvider: "anthropic", defaultModel: "claude-haiku-4-5" },
	});

	const section = (await startRun(pi, ctx))[MODEL_SECTION_NAME];
	expect(section).toBe(HAIKU_SECTION);
	expect(section).not.toContain("id:");
});

// spec scenario "物理モデルを直接選んだセッションでは上書きしない": the host's own section already names
// that model, so the handler writes nothing at all — it does not even touch the other keys it was handed.
test("a session on a physical model is left alone", async () => {
	const { pi, ctx } = harness({ model: SONNET });

	const sections = await startRun(pi, ctx, { spirits: "code mode", spirits_intent: "intent rules" });
	expect(sections[MODEL_SECTION_NAME]).toBeUndefined();
	expect(sections.spirits).toBe("code mode");
	expect(sections.spirits_intent).toBe("intent rules");
});

// spec scenario "送信先を解決できないときは上書きしない": no `models.normal`, no pi default model, and no
// earlier answer to fall back on, so the route itself would end this request with its error and the
// section stays out of the prompt (design D5).
test("an unresolvable normal target writes nothing", async () => {
	const { pi, ctx } = harness({ settings: {} });

	expect(await startRun(pi, ctx)).toEqual({});
});

/**
 * A branch whose only successful answer sits before the latest compaction's keep range.
 *
 * The parent ids chain the entries, because pi reads a branch as a path from its last entry, and the
 * compaction entry is what makes `buildContextEntries()` drop the two older ones.
 */
function compactedBranch(): readonly SessionEntry[] {
	const asked = messageEntry(userMessage("the first question"), "u-old");
	const answered = messageEntry(assistantMessage("the first answer", { provider: "anthropic", model: "claude-opus-4-7" }), "a-old", {
		parentId: "u-old",
	});
	const kept = messageEntry(userMessage("after the compaction"), "u-keep", { parentId: "a-old" });
	const boundary: SessionEntry = {
		type: "compaction",
		id: "c-1",
		parentId: "u-keep",
		timestamp: new Date(0).toISOString(),
		summary: "the earlier part of the conversation, summarized",
		firstKeptEntryId: "u-keep",
		tokensBefore: 1000,
	};
	const latest = messageEntry(userMessage("the question this run answers"), "u-new", { parentId: "c-1" });
	return [asked, answered, kept, boundary, latest];
}

// spec scenario "直近の成功応答が最新の compaction の keep 範囲より前に在るときは使わない": the whole branch
// still holds a successful answer on Opus, so reading the branch would put that name in the section for a
// run that can never ask it. The range the route reads is the compaction-aware one (design D4), and with
// nothing else to resolve normal on, this run gets no section at all.
test("an answer the latest compaction dropped is not `previous`", async () => {
	const branch = compactedBranch();
	const { pi, ctx } = harness({ branch, settings: {} });

	// The branch read raw would name Opus: the difference this case pins is the range, not an empty session.
	expect(latestSuccessfulModel(branch, ctx.modelRegistry).model).toBe(OPUS);
	expect(await startRun(pi, ctx)).toEqual({});
});

/** A `context_edit` that drops an earlier entry from the conversation, the way a recovery removes an attempt. */
function omitted(targetId: string, id: string, parentId: string): SessionEntry {
	return { type: "context_edit", id, parentId, timestamp: new Date(0).toISOString(), targetId, replacement: null };
}

/**
 * A branch with two answers inside the kept range, where the one closer to the leaf was removed.
 *
 * pi cuts a reply at the output limit and drops that attempt when it recovers on another model, which is a
 * `context_edit` carrying `replacement: null`. The entry list still holds it, and a truncated answer is not
 * an error or an abort, so a scan over entries reads it first.
 */
function editedBranch(): readonly SessionEntry[] {
	const asked = messageEntry(userMessage("the first question"), "u-1");
	const kept = messageEntry(assistantMessage("the answer that stays", { provider: "anthropic", model: "claude-sonnet-4-5" }), "a-1", {
		parentId: "u-1",
	});
	const askedAgain = messageEntry(userMessage("the question that ran long"), "u-2", { parentId: "a-1" });
	const truncated = messageEntry(
		assistantMessage("the answer that hit the output limit", {
			provider: "anthropic",
			model: "claude-opus-4-7",
			stopReason: "length",
		}),
		"a-2",
		{ parentId: "u-2" },
	);
	const dropped = omitted("a-2", "ce-1", "a-2");
	const next = messageEntry(userMessage("the question this run answers"), "u-3", { parentId: "ce-1" });
	return [asked, kept, askedAgain, truncated, dropped, next];
}

// spec scenario "会話から恒久的に除外された成功応答を previous に使わない": the conversation the request carries
// holds one answer of the two, and that is the model this run resolves normal on. The entry list would read
// the removed one first, so it would name a model this run never asks.
test("an answer a history edit removed is not `previous`", async () => {
	const branch = editedBranch();
	const { pi, ctx } = harness({ branch, settings: {} });

	// The raw entry read names Opus: the difference this case pins is the omission, not an empty session.
	expect(latestSuccessfulModel(branch, ctx.modelRegistry).model).toBe(OPUS);
	const section = (await startRun(pi, ctx))[MODEL_SECTION_NAME];
	expect(section).toBe(SONNET_SECTION);
	expect(section).not.toBe(OPUS_SECTION);
});

// the same omission where nothing else survives to resolve on: the only answer is out of the conversation,
// so there is no previous, and this run gets no section at all (design D5).
test("a branch whose only answer a history edit removed writes nothing", async () => {
	const asked = messageEntry(userMessage("the question"), "u-1");
	const answered = messageEntry(assistantMessage("the only answer", { provider: "anthropic", model: "claude-sonnet-4-5" }), "a-1", {
		parentId: "u-1",
	});
	const branch: readonly SessionEntry[] = [
		asked,
		answered,
		omitted("a-1", "ce-1", "a-1"),
		messageEntry(userMessage("the question this run answers"), "u-2", { parentId: "ce-1" }),
	];
	const { pi, ctx } = harness({ branch, settings: {} });

	expect(latestSuccessfulModel(branch, ctx.modelRegistry).model).toBe(SONNET);
	expect(await startRun(pi, ctx)).toEqual({});
});

// spec scenario "他の追加節と同時に現れる": the section replaces one key of a prompt that carries the other
// spirits sections, and none of them moves or goes missing. Their order against it is not a contract: a
// session continued from 1.8.0 gets `model` as a changed key appended after the sections it already had.
test("the other sections of the prompt are untouched", async () => {
	const { pi, ctx } = harness();

	const others = {
		spirits: "code mode",
		spirits_intent: "intent rules",
		spirits_verify_target: "verify target",
		spirits_apply: "chunk brief",
	};
	const sections = await startRun(pi, ctx, others);
	expect(sections[MODEL_SECTION_NAME]).toBe(SONNET_SECTION);
	expect(sections.spirits).toBe(others.spirits);
	expect(sections.spirits_intent).toBe(others.spirits_intent);
	expect(sections.spirits_verify_target).toBe(others.spirits_verify_target);
	expect(sections.spirits_apply).toBe(others.spirits_apply);
});
