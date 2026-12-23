/**
 * The context fit gate on the idle `input` handler (fit-gate change, tasks 4.1–4.10).
 *
 * The harness registers only the routing layer onto a `FakePi` and drives the `input` chain the way
 * the host does — handlers in registration order, stopping at the first `handled` — so the guard's
 * position relative to the phase handler is a measured fact, not an assumption. The compaction is
 * the fake's: a test pulls its `onComplete` / `onError` when it wants the gate's wait to end, and
 * `setMessages` stands for the projection the host rebuilds around a compaction entry.
 */

import { expect, test } from "bun:test";
import type {
	ContextEventResult,
	ExtensionCommandContext,
	ExtensionContext,
	SessionEntry,
	SlashCommandInfo,
} from "@earendil-works/pi-coding-agent";
import type { AgentMessage, PiModel } from "../src/types/host.ts";
import {
	assistantMessage,
	asExtensionApi,
	customEntry,
	fakeCompactEvent,
	fakeCompactionPreparation,
	fakeContext,
	fakeContextEvent,
	fakeModel,
	fakeModelRegistry,
	fakeProjection,
	fakeSessionManager,
	fakeUi,
	messageEntry,
	nextEntryId,
	slashCommandInfo,
	systemMessage,
	userMessage,
} from "./host/fake-pi.ts";
import {
	CLEAR_COMPACTION_SUMMARY,
	CLEAR_ENTRY_TYPE,
	COMMAND_SPIRITS_CLEAR,
	FIT_CONFIRM_CLEAR,
	FIT_CONFIRM_COMPACT,
	FIT_CONFIRM_DONT_SEND,
	FIT_GATE_INFLIGHT_NOTICE,
	FIT_SECOND_PASS_ENTRY_TYPE,
	STEP_ENTRY_TYPE,
} from "../src/constants.ts";
import { clearedMessageCount, recordClearBoundary } from "../src/commands/clear.ts";
import { registerManagedCommands } from "../src/commands/register.ts";
import { registerDualModelRouting, type FitBoundary } from "../src/routing/register.ts";
import { spiritsStepEntry } from "../src/routing/phase.ts";
import { AUTO_SELECTION, fakeSelect, type FakeSelectBehavior, FakePi, makeInputEvent, makeRequest } from "./routing/fake-pi.ts";

const SMALL: PiModel = fakeModel("fake", "small", { contextWindow: 32000 });
const BIG: PiModel = fakeModel("fake", "big", { contextWindow: 128000 });
// A strong target on SMALL's frame: a step that starts on it must still feel the gate, so the step's
// role answers on a window the cleared conversation does not fit.
const MID: PiModel = fakeModel("fake", "mid", { contextWindow: 32000 });

/** A user message of exactly `tokens` tokens by pi's chars/4 estimate. */
function messageOfTokens(tokens: number): AgentMessage {
	return userMessage("x".repeat(tokens * 4));
}

// SMALL's threshold is 32000 - 16384 = 15616, so 20000 tokens of history is over by any reading.
const HUGE: AgentMessage[] = [messageOfTokens(20000)];

interface CompactCall {
	onComplete?: (result: unknown) => void;
	onError?: (error: Error) => void;
}

interface Harness {
	pi: FakePi;
	ctx: ExtensionContext;
	phase: ReturnType<typeof registerDualModelRouting>["phase"];
	compactions: CompactCall[];
	notifications: Array<{ message: string; type: string | undefined }>;
	editor: () => string;
	setMessages: (messages: AgentMessage[]) => void;
	emit: (
		text: string,
		options?: { source?: "interactive" | "rpc" | "extension"; streamingBehavior?: "steer" | "followUp" },
	) => Promise<{ action: string }>;
	flush: () => Promise<void>;
	/** The `ui.select()` calls, only when the test gave a `select` behavior. */
	selects: Array<{ title: string; options: string[]; timeout?: number }>;
}

/** Wait past the injected confirmation clocks, so a timeout wait has actually run out. */
function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function gateHarness(
	options: {
		mode?: "tui" | "rpc" | "json" | "print";
		model?: PiModel;
		messages?: AgentMessage[];
		branch?: SessionEntry[];
		settings?: Record<string, unknown>;
		commands?: SlashCommandInfo[];
		notifyThrows?: boolean;
		/** Runs inside the fake `compact()` before it returns, standing for a synchronous host. */
		onCompact?: (call: CompactCall) => void;
		/** How `ui.select()` answers the over-threshold confirmation. */
		select?: FakeSelectBehavior;
		/** The clear-boundary contract, as the entry would wire it from the command surface. */
		fitBoundary?: () => FitBoundary | undefined;
		/** The confirmation's clocks, the same pair the step-start confirmation injects. */
		confirmClock?: { timeoutMs: number; slackMs: number };
	} = {},
): Harness {
	const pi = new FakePi();
	pi.settings = options.settings ?? { defaultProvider: "fake", defaultModel: "small" };
	pi.slashCommands = options.commands ?? [];
	const selector = options.select === undefined ? undefined : fakeSelect(options.select);
	const routing = registerDualModelRouting(asExtensionApi(pi), {}, {}, {
		...(options.fitBoundary === undefined ? {} : { fitBoundary: options.fitBoundary }),
		...(options.confirmClock === undefined ? {} : { confirmClock: options.confirmClock }),
	});

	const compactions: CompactCall[] = [];
	const notifications: Array<{ message: string; type: string | undefined }> = [];
	let editor = "";
	let messages = [...(options.messages ?? [])];
	const ctx = fakeContext({
		mode: options.mode ?? "rpc",
		model: options.model ?? AUTO_SELECTION,
		ui: fakeUi({
			notify: (message: string, type?: "info" | "warning" | "error") => {
				if (options.notifyThrows) throw new Error("the host refused the notice");
				notifications.push({ message, type });
			},
			getEditorText: () => editor,
			setEditorText: (text: string) => {
				editor = text;
			},
			...(selector ? { select: selector.select } : {}),
		}),
		sessionManager: fakeSessionManager({
			getBranch: () => [...(options.branch ?? [])],
			// pi's projection carries one entry per conversation record, each message tied back to its
			// source entry — the shape `measureFit` walks. A flat message list alone would measure empty.
			buildSessionProjection: () =>
				fakeProjection({
					messages,
					entries: messages.map((message, index) => ({
						sourceEntry: messageEntry(message, `m${index}`),
						messages: [message],
					})),
				}),
		}),
		modelRegistry: fakeModelRegistry({
			getAvailable: () => [SMALL, BIG],
			find: (provider: string, modelId: string) =>
				[SMALL, BIG].find((model) => model.provider === provider && model.id === modelId),
			hasConfiguredAuth: () => true,
		}),
		compact: (call: CompactCall) => {
			compactions.push(call);
			options.onCompact?.(call);
		},
	});

	async function emit(
		text: string,
		emitOptions: { source?: "interactive" | "rpc" | "extension"; streamingBehavior?: "steer" | "followUp" } = {},
	): Promise<{ action: string }> {
		const event = makeInputEvent(text, emitOptions.streamingBehavior, emitOptions.source ?? "rpc");
		for (const handler of [...(pi.handlers.get("input") ?? [])]) {
			try {
				const result = (await handler(event, ctx)) as { action?: string } | undefined;
				// The host stops the chain at the first `handled`; nothing after it sees the input.
				if (result?.action === "handled") return { action: "handled" };
			} catch (error) {
				pi.errors.push(error);
			}
		}
		return { action: "continue" };
	}

	return {
		pi,
		ctx,
		phase: routing.phase,
		compactions,
		notifications,
		editor: () => editor,
		setMessages: (next) => {
			messages = [...next];
		},
		emit,
		flush: () => new Promise((resolve) => setTimeout(resolve, 0)),
		selects: selector?.calls ?? [],
	};
}

/** The clear-boundary contract a confirmation test offers, counting the writes it receives. */
function stubBoundary(): FitBoundary & { records: number; releases: number } {
	const boundary = {
		records: 0,
		releases: 0,
		record() {
			boundary.records += 1;
		},
		dropCount: () => 0,
		releasePendingApply() {
			boundary.releases += 1;
		},
		boundaryTakenOver: () => false,
	};
	return boundary;
}

/** Pull the wait's end on the compaction the gate started. */
function complete(h: Harness, index = 0): void {
	h.compactions[index].onComplete?.({ summary: "s", firstKeptEntryId: "k", tokensBefore: 0 });
}
function fail(h: Harness, message: string, index = 0): void {
	h.compactions[index].onError?.(new Error(message));
}

// ------------------------------------------------------------------
// 4.1 scope of the judgment
// ------------------------------------------------------------------

// spec "dual-model-routing / 判定を適用する入力と適用しない入力"
test("an input that starts no model request is out of scope", async () => {
	const h = gateHarness({ messages: HUGE, commands: [slashCommandInfo("spirits-role", "extension")] });

	expect((await h.emit("/spirits-role status")).action).toBe("continue");
	expect((await h.emit("   ")).action).toBe("continue");
	expect((await h.emit("!echo hi")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
});

test("a steering input is out of scope", async () => {
	const h = gateHarness({ messages: HUGE });

	const result = await h.emit("steer now", { streamingBehavior: "steer" });

	expect(result.action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications).toEqual([]);
});

test("an extension source input is out of scope", async () => {
	const h = gateHarness({ messages: HUGE });

	expect((await h.emit("from another extension", { source: "extension" })).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
});

test("a print mode input is out of scope", async () => {
	const h = gateHarness({ messages: HUGE, mode: "print" });

	expect((await h.emit("pipelined prompt")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications).toEqual([]);
});

test("a json mode input is out of scope", async () => {
	const h = gateHarness({ messages: HUGE, mode: "json" });

	expect((await h.emit("machine prompt")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
});

test("an rpc input is in scope", async () => {
	const h = gateHarness({ messages: HUGE, mode: "rpc" });

	const firing = h.emit("back to work");
	await h.flush();

	expect(h.compactions.length).toBe(1);
	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

// ------------------------------------------------------------------
// 4.2 compact, re-measure, decide
// ------------------------------------------------------------------

// spec scenario "圧縮後は送る" / "収まっている場合は圧縮しない"
test("a fitting conversation is sent after the compaction", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	expect(h.compactions.length).toBe(1);

	// The compaction entry lands and the rebuilt projection reads short again.
	h.setMessages([messageOfTokens(500)]);
	complete(h);

	expect((await firing).action).toBe("continue");
	expect(h.notifications).toEqual([]);
});

// spec scenario "圧縮後も枠を超える"
test("a conversation that still does not fit is not sent", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	complete(h);

	expect((await firing).action).toBe("handled");
	expect(h.notifications.length).toBe(1);
	expect(h.notifications[0]?.message).toContain("still past the threshold after compaction");
});

// spec scenario "圧縮の成立しなかったことを名指す"
test("a failed compaction does not send", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	fail(h, "provider exploded");

	expect((await firing).action).toBe("handled");
	expect(h.notifications[0]?.message).toContain("the ahead compaction did not complete");
	expect(h.notifications[0]?.message).toContain("provider exploded");
});

// spec requirement "自動 compaction の設定を打ち消さない"
test("auto compaction disabled compresses nothing and blocks with the same threshold", async () => {
	const h = gateHarness({ messages: HUGE, settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } } });

	const result = await h.emit("back to work");

	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications[0]?.message).toContain("automatic compaction is disabled");
	// The same reserve-inclusive threshold as when compaction is enabled: 32000 - 16384.
	expect(h.notifications[0]?.message).toContain("15616");
});

// ------------------------------------------------------------------
// 4.4 state after a block
// ------------------------------------------------------------------

// spec requirement "送らないことを選んだときに入力とロールの状態を残す"
test("a blocked input leaves the phase where the input found it", async () => {
	const h = gateHarness({
		messages: HUGE,
		commands: [slashCommandInfo("opsx-propose", "prompt")],
	});

	const firing = h.emit("/opsx-propose build the gate");
	await h.flush();
	fail(h, "provider exploded");

	expect((await firing).action).toBe("handled");
	// The step the input opened is not running, and the role reads as it did before the line.
	expect(h.phase.step()).toBeUndefined();
	expect(h.phase.current()).toBe("normal");
	// The rollback is the recorded kind: an open and a restore, the way the step-start undo writes them.
	const steps = h.pi.entries.filter((entry) => entry.customType === STEP_ENTRY_TYPE);
	expect(steps.length).toBe(2);
	expect(steps[0]?.data).toEqual({ step: "opsx-propose", runId: expect.any(String) });
	expect(steps[1]?.data).toEqual({ step: null });
});

// spec scenario "断ったあとに読み直すと入力前の位置である"
test("a reopened runtime reads the pre-input step after a block", async () => {
	const h = gateHarness({ commands: [slashCommandInfo("opsx-propose", "prompt")], messages: HUGE });

	const firing = h.emit("/opsx-propose build the gate");
	await h.flush();
	fail(h, "provider exploded");
	await firing;

	// Reading the session back the way a reload and a branch move do lands before the blocked input.
	const branch = h.pi.entries.map((entry) => customEntry(entry.customType, entry.data, nextEntryId()));
	expect(spiritsStepEntry(branch)).toBeUndefined();
});

// spec scenario "対話端末で断って本文を残す"
test("a blocked input returns the text to the editor in the terminal", async () => {
	const h = gateHarness({ messages: HUGE, mode: "tui" });

	const firing = h.emit("back to work");
	await h.flush();
	fail(h, "provider exploded");
	await firing;

	expect(h.editor()).toBe("back to work");
});

// ------------------------------------------------------------------
// 4.5 the notice
// ------------------------------------------------------------------

// spec requirement "送らないことを選んだ理由を出す"
test("the block notice names the target, its window, the estimate, and the threshold", async () => {
	const h = gateHarness({ messages: HUGE, settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } } });

	await h.emit("go");

	const notice = h.notifications[0]?.message ?? "";
	expect(notice).toContain("fake/small");
	expect(notice).toContain("32000");
	// 20000 tokens of history plus the two-character line, estimated by the host's own estimator.
	expect(notice).toContain("20001");
	expect(notice).toContain("15616");
	// `keepRecentTokens` is named so the user can see why a compaction may not shrink enough.
	expect(notice).toContain("20000");
});

// spec scenario "本文を戻せない経路ではその旨を出す"
test("the block notice says the text may not be restored outside the terminal", async () => {
	const terminal = gateHarness({ messages: HUGE, mode: "tui" });
	const remote = gateHarness({ messages: HUGE, mode: "rpc" });

	const first = terminal.emit("same line");
	await terminal.flush();
	fail(terminal, "boom");
	await first;
	const second = remote.emit("same line");
	await remote.flush();
	fail(remote, "boom");
	await second;

	expect(terminal.notifications[0]?.message).not.toContain("may not come back");
	expect(remote.notifications[0]?.message).toContain("may not come back");
});

test("the rpc block is delivered as an extension notification", async () => {
	const h = gateHarness({ messages: HUGE, mode: "rpc" });

	const firing = h.emit("back to work");
	await h.flush();
	fail(h, "boom");

	expect((await firing).action).toBe("handled");
	// In RPC the notice is the contract: the host carries it as `extension_ui_request` method `notify`.
	expect(h.notifications.length).toBe(1);
	expect(h.notifications[0]?.type).toBe("warning");
});

// ------------------------------------------------------------------
// 4.6 physical selection
// ------------------------------------------------------------------

test("a physical selection is left to pi", async () => {
	const h = gateHarness({ messages: HUGE, model: SMALL });

	expect((await h.emit("back to work")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications).toEqual([]);
});

// ------------------------------------------------------------------
// 4.7 cancellation
// ------------------------------------------------------------------

// spec scenario "Esc で先行圧縮を取り消す"
test("a cancelled compaction blocks the input with the cancellation named", async () => {
	const h = gateHarness({ messages: HUGE, mode: "tui" });

	const firing = h.emit("back to work");
	await h.flush();
	// The host reports the abort on its own event before the handler's `onError` line arrives.
	await h.pi.fire(
		"session_compact_failed",
		{ type: "session_compact_failed", reason: "manual", aborted: true, willRetry: false, fromExtension: false },
		h.ctx,
	);
	fail(h, "Compaction cancelled");

	expect((await firing).action).toBe("handled");
	expect(h.notifications[0]?.message).toContain("the ahead compaction was cancelled");
	// The text went back to the editor instead of a run.
	expect(h.editor()).toBe("back to work");
});

// ------------------------------------------------------------------
// 4.8 inputs that arrive while the ahead compaction is in flight
// ------------------------------------------------------------------

// spec requirement "先行圧縮の在職による入力の拒否"
test("an input during an in-flight compaction is blocked with one notice", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	const racing = await h.emit("a second line");

	expect(racing.action).toBe("handled");
	expect(h.compactions.length).toBe(1);
	expect(h.notifications.length).toBe(1);
	expect(h.notifications[0]?.message).toContain("was not sent");

	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

// spec requirement "在職中に拒否した入力の戻し方": append, so queued lines survive whole.
test("a blocked input appends its text without overwriting the editor", async () => {
	const h = gateHarness({ messages: HUGE, mode: "tui" });

	const firing = h.emit("back to work");
	await h.flush();
	await h.emit("first queued line");
	await h.emit("second queued line");

	expect(h.editor()).toBe("first queued linesecond queued line");

	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

test("templates and skill commands are blocked while in flight", async () => {
	const h = gateHarness({ messages: HUGE, commands: [slashCommandInfo("fitgate-tpl", "prompt")] });

	const firing = h.emit("back to work");
	await h.flush();

	// In the ordinary flow these two are judged by the fit rule; while the compaction is in flight
	// the in-flight rejection answers before any fit judgment, phase or all.
	expect((await h.emit("/fitgate-tpl do the thing")).action).toBe("handled");
	expect((await h.emit("/skill:some-skill do the thing")).action).toBe("handled");
	expect(h.phase.step()).toBeUndefined();

	complete(h);
	await firing;
});

// design D10: the guard stands before the handler that calls `phase.handleInput`, so a rejected
// input cannot open a step of its own or overwrite the pending-undo slot of the waiting input.
test("the in-flight check runs before the routing phase handler", async () => {
	const h = gateHarness({
		messages: HUGE,
		commands: [slashCommandInfo("opsx-propose", "prompt")],
	});

	const firing = h.emit("back to work");
	await h.flush();
	const racing = await h.emit("/opsx-propose a step started mid-compaction");

	expect(racing.action).toBe("handled");
	// The phase handler never saw the line: no step opened, no record written for it.
	expect(h.phase.step()).toBeUndefined();
	expect(h.pi.entries.filter((entry) => entry.customType === STEP_ENTRY_TYPE)).toEqual([]);

	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

test("an extension source input is blocked while in flight", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();

	// Normally an extension-sent input is out of the gate's scope; while the compaction is in
	// flight everything that reaches the input event is refused, source notwithstanding.
	expect((await h.emit("machine line", { source: "extension" })).action).toBe("handled");

	complete(h);
	await firing;
});

// ------------------------------------------------------------------
// 4.9 the lifetime of the in-flight flag
// ------------------------------------------------------------------

test("the flag is set synchronously before the compaction await", async () => {
	let racingAction: string | undefined;
	const probe = (h: Harness) => {
		// Run the first registered input handler synchronously: the flag must already be up before
		// the gate handler ever yields, because the host may deliver an input between the `compact()`
		// call and its completion with no await point in between.
		const handler = (h.pi.handlers.get("input") ?? [])[0];
		const result = handler?.(makeInputEvent("probe", undefined, "rpc"), h.ctx) as { action?: string } | undefined;
		racingAction = result?.action;
	};
	const h = gateHarness({ messages: HUGE, onCompact: () => probe(h) });

	const firing = h.emit("back to work");
	await h.flush();

	expect(racingAction).toBe("handled");
	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

test("a throwing gate handler still lowers the flag", async () => {
	const h = gateHarness({ messages: HUGE, notifyThrows: true });

	const firing = h.emit("back to work");
	await h.flush();
	complete(h);
	// The block path throws on its way out (the host would report it and let the input through);
	// the finally still lowers the flag.
	await firing;
	expect(h.pi.errors.length).toBe(1);

	// The next input is not refused as in-flight: it fits, and it goes through untouched.
	h.setMessages([messageOfTokens(10)]);
	expect((await h.emit("next line")).action).toBe("continue");
	expect(h.notifications).toEqual([]);
});

test("compaction_end does not lower the flag while the handler is open", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	// The host's compaction events fire while the gate handler still holds the flag open: settling
	// them must not reopen the window a queued input could run in.
	await h.pi.fire(
		"session_compact",
		{ type: "session_compact", reason: "manual", compactionEntry: { type: "compaction", id: "c", parentId: null, timestamp: "0", summary: "s", firstKeptEntryId: "k", tokensBefore: 0 } },
		h.ctx,
	);
	await h.pi.fire("agent_settled", { type: "agent_settled", aborted: false }, h.ctx);

	expect((await h.emit("queued during compaction")).action).toBe("handled");

	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

// ------------------------------------------------------------------
// 4.10 spec scenarios the sections above left without a gate-level test
// ------------------------------------------------------------------

// spec scenario "収まっている場合は圧縮しない"
test("an input that fits starts no compaction", async () => {
	const h = gateHarness({ messages: [messageOfTokens(1000)] });

	expect((await h.emit("back to work")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications).toEqual([]);
});

// spec scenario "無効でも収まっている": the switch removes the compaction, not the send.
test("an input that fits with compaction disabled is sent", async () => {
	const h = gateHarness({
		messages: [messageOfTokens(1000)],
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
	});

	expect((await h.emit("back to work")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications).toEqual([]);
});

// spec scenario "スキル起動のコマンドでは展開前の本文で判定する"
test("a skill command is judged on its unexpanded text", async () => {
	// A skill launch reaches `input` before the host expands it, and pi reports it with the `skill`
	// command source, which the gate does not exclude (only `extension` commands are).
	const commands = [slashCommandInfo("some-skill", "skill")];

	const h = gateHarness({ messages: HUGE, commands });
	const firing = h.emit("/skill:some-skill do the thing");
	await h.flush();
	expect(h.compactions.length).toBe(1);

	h.setMessages([messageOfTokens(10)]);
	complete(h);
	expect((await firing).action).toBe("continue");

	// What it measured is the received line and nothing more: the 30 characters of `/skill:some-skill
	// do the thing` read as 8 tokens on top of the 20000 of history, so the expanded skill body never
	// entered the estimate (the host's own compaction takes that part, design Decision D9).
	const blocked = gateHarness({
		messages: HUGE,
		commands,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
	});
	await blocked.emit("/skill:some-skill do the thing");

	expect(blocked.compactions.length).toBe(0);
	expect(blocked.notifications[0]?.message).toContain("20008");
});

// spec scenario "公称の収容量の内側でも reserve を越えていれば断る"
test("a refusal inside the nominal window names the threshold", async () => {
	const h = gateHarness({ messages: HUGE });

	const firing = h.emit("back to work");
	await h.flush();
	// The compaction lands and the projection reads the same amount: nothing was left to summarize.
	complete(h);

	expect((await firing).action).toBe("handled");
	const notice = h.notifications[0]?.message ?? "";
	// 20003 tokens fit inside the 32000 the provider advertises, yet pass the reserve-inclusive
	// threshold of 32000 - 16384, which is the reading the gate rejects on (design Decision D2).
	expect(notice).toContain("32000");
	expect(notice).toContain("20003");
	expect(notice).toContain("15616");
});

// ------------------------------------------------------------------
// choose-clear-or-compact 4.2: the over-threshold confirmation at the terminal
// ------------------------------------------------------------------

// The confirmation's clocks, shrunk the way the step-start confirmation's are in
// `routing-integration.test.ts`: the timeout/Esc boundary is only measurable in tens of ms, and the
// real shared `stepConfirmWait` path runs — no timer mocks.
const CONFIRM_CLOCK = { timeoutMs: 60, slackMs: 20 };

// spec scenario "ステップを始める入力は clear が先頭"
test("a step-starting input is confirmed with clear first", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		commands: [slashCommandInfo("opsx-propose", "prompt")],
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	const result = await h.emit("/opsx-propose build the gate");

	expect(h.selects.length).toBe(1);
	expect(h.selects[0]?.options).toEqual([FIT_CONFIRM_CLEAR, FIT_CONFIRM_COMPACT, FIT_CONFIRM_DONT_SEND]);
	expect(result.action).toBe("handled");
});

// spec scenario "ステップを始めない入力は圧縮が先頭"
test("an input that starts no step is confirmed with compact first", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	await h.emit("back to work");

	expect(h.selects[0]?.options).toEqual([FIT_CONFIRM_COMPACT, FIT_CONFIRM_CLEAR, FIT_CONFIRM_DONT_SEND]);
});

// spec requirement "収容量超過のときに端末で clear・圧縮・送らないの選択を出す": the dialog shows the
// model that would answer, the threshold, and the measured conversation.
test("the confirmation shows the answering model, the threshold, and the measured amount", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	await h.emit("go");

	const title = h.selects[0]?.title ?? "";
	expect(title).toContain("fake/small");
	expect(title).toContain("15616");
	expect(title).toContain("20001");
});

// spec scenario "有効時の時間切れは圧縮し、収まれば送る"
test("a timeout with compaction enabled compacts, and a conversation that fits is sent", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { abortAsCancel: true },
		confirmClock: CONFIRM_CLOCK,
		fitBoundary: () => stubBoundary(),
	});

	const firing = h.emit("back to work");
	await sleep(120);

	// The shared wait aborted the dialog past its deadline: that is a timeout, and a timeout compacts.
	expect(h.compactions.length).toBe(1);
	h.setMessages([messageOfTokens(500)]);
	complete(h);
	expect((await firing).action).toBe("continue");
	expect(h.notifications).toEqual([]);
});

// spec scenario "有効時の時間切れは圧縮し、収まれば送る" (the refusing half) and "圧縮後も越えている
// 場合は会話リクエストは 0 件で run は始まらない"
test("a timeout that still does not fit after the compaction is not sent", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { abortAsCancel: true },
		confirmClock: CONFIRM_CLOCK,
		fitBoundary: () => stubBoundary(),
	});

	const firing = h.emit("back to work");
	await sleep(120);
	complete(h);

	expect((await firing).action).toBe("handled");
	expect(h.notifications[0]?.message).toContain("still past the threshold after compaction");
});

// spec scenario "無効で枠を超えている" (timeout half): no answer with compaction off is not a choice.
test("a timeout with compaction disabled does not send and names the setting", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
		select: { abortAsCancel: true },
		confirmClock: CONFIRM_CLOCK,
		fitBoundary: () => stubBoundary(),
	});

	const firing = h.emit("back to work");
	await sleep(120);

	expect((await firing).action).toBe("handled");
	expect(h.compactions.length).toBe(0);
	const notice = h.notifications[0]?.message ?? "";
	expect(notice).toContain("automatic compaction is disabled");
	// Not the user's choice: the notice must not name a choice nobody made.
	expect(notice).not.toContain("you chose");
	expect(h.editor()).toBe("back to work");
});

// spec scenario "Esc は送らない"
test("Esc at the confirmation does not send, restores the text, and rewinds the step", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		commands: [slashCommandInfo("opsx-propose", "prompt")],
		select: { escAfterMs: 5 },
		confirmClock: CONFIRM_CLOCK,
		fitBoundary: () => stubBoundary(),
	});

	const result = await h.emit("/opsx-propose build the gate");

	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
	expect(h.editor()).toBe("/opsx-propose build the gate");
	expect(h.phase.step()).toBeUndefined();
	expect(h.phase.current()).toBe("normal");
	expect(h.notifications[0]?.message).toContain("you chose not to send");
});

// spec scenario "利用者が送らないを選んだことを名指す"
test("an explicit don't-send is refused as the user's choice", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	const result = await h.emit("back to work");

	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications[0]?.message).toContain("you chose not to send");
});

// spec requirement "送らないことを選んだ理由を出す": with automatic compaction off, a chosen refusal
// names both the choice and the setting.
test("a chosen refusal with compaction disabled also names the setting", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	await h.emit("back to work");

	const notice = h.notifications[0]?.message ?? "";
	expect(notice).toContain("you chose not to send");
	expect(notice).toContain("automatic compaction is disabled");
});

// spec scenario "無効で枠を超えている": two choices, and the dialog says why there is no compact.
test("with compaction disabled the confirmation is clear and don't-send, naming the setting", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
		select: { value: FIT_CONFIRM_DONT_SEND },
		fitBoundary: () => stubBoundary(),
	});

	await h.emit("back to work");

	expect(h.selects[0]?.options).toEqual([FIT_CONFIRM_CLEAR, FIT_CONFIRM_DONT_SEND]);
	expect(h.selects[0]?.title).toContain("Automatic compaction is disabled");
});

// spec scenario "境界処理未登録では clear を出さず促さない" (the enabled half): with no boundary
// contract the clear answer is off the dialog, the question offers only what the gate can honor,
// and the timeout rule stays the enabled rule.
test("without the boundary contract the confirmation is compact and don't-send", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { value: FIT_CONFIRM_DONT_SEND },
	});

	const result = await h.emit("back to work");

	expect(h.selects[0]?.options).toEqual([FIT_CONFIRM_COMPACT, FIT_CONFIRM_DONT_SEND]);
	expect(h.selects[0]?.title).not.toContain("Clear");
	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
});

// spec scenario "境界処理未登録では clear を出さず促さない" (the disabled half): the compact answer is
// already off, so without the boundary contract only don't-send remains, and the question says so.
test("without the boundary contract and with compaction disabled only don't-send is offered", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
		select: { value: FIT_CONFIRM_DONT_SEND },
	});

	const result = await h.emit("back to work");

	expect(h.selects[0]?.options).toEqual([FIT_CONFIRM_DONT_SEND]);
	expect(h.selects[0]?.title).not.toContain("Clear");
	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
});

// spec: a dialog the host will not show is a timeout, never a silent pass (the original bug).
test("a select that throws acts like a timeout and still compacts", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		select: { error: "the host refuses dialogs" },
		fitBoundary: () => stubBoundary(),
	});

	const firing = h.emit("back to work");
	await h.flush();

	expect(h.compactions.length).toBe(1);
	h.setMessages([messageOfTokens(500)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

test("a select that throws with compaction disabled refuses with the setting named", async () => {
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
		select: { error: "the host refuses dialogs" },
		fitBoundary: () => stubBoundary(),
	});

	const result = await h.emit("back to work");

	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications[0]?.message).toContain("automatic compaction is disabled");
});

// spec scenario "RPC では確認を出さない"
test("RPC asks nobody and reaches the ahead compaction directly", async () => {
	const h = gateHarness({
		mode: "rpc",
		messages: HUGE,
		select: { value: FIT_CONFIRM_CLEAR },
		fitBoundary: () => stubBoundary(),
	});

	const firing = h.emit("back to work");
	await h.flush();

	expect(h.selects.length).toBe(0);
	expect(h.compactions.length).toBe(1);
	h.setMessages([messageOfTokens(500)]);
	complete(h);
	expect((await firing).action).toBe("continue");
});

// spec requirement "先行圧縮の在職による入力の拒否" / scenario "確認の待ち受け中に届いた入力も同じ経路で断る"
test("an input that arrives during the confirmation is refused with the shared notice", async () => {
	const boundary = stubBoundary();
	let racing: { action: string } | undefined;
	const h = gateHarness({
		mode: "tui",
		messages: HUGE,
		commands: [slashCommandInfo("opsx-propose", "prompt")],
		select: {
			value: FIT_CONFIRM_COMPACT,
			during: async () => {
				racing = await h.emit("/opsx-propose a step started mid-confirmation");
			},
		},
		fitBoundary: () => boundary,
	});

	const firing = h.emit("back to work");
	await h.flush();

	expect(racing?.action).toBe("handled");
	expect(h.notifications.length).toBe(1);
	expect(h.notifications[0]?.message).toBe(FIT_GATE_INFLIGHT_NOTICE);
	// The refused line never reached the phase handler: no step opened for it.
	expect(h.phase.step()).toBeUndefined();

	h.setMessages([messageOfTokens(500)]);
	complete(h);
	expect((await firing).action).toBe("continue");
	expect(boundary.records).toBe(0);
});

// ------------------------------------------------------------------
// choose-clear-or-compact 4.3: the clear answer on the whole boundary path
// ------------------------------------------------------------------

/**
 * The gate wired beside the command surface, the way `index.ts` wires them.
 *
 * The branch is the session: the projection, `clearedMessageCount`, the `context` removal, and the
 * `session_before_compact` takeover all read it, and the contract the gate receives is the one the
 * entry builds — available only after the command surface reports its boundary handlers registered,
 * with the boundary write landing on the branch and the takeover fact rewritten per compaction.
 */
/**
 * Stands for pi's own compaction machinery, above the boundary handlers (design Decision D6).
 *
 * With it `ctx.compact()` does what pi does: fire `session_before_compact`, land the summary the hook
 * or pi produced as a compaction record at the branch tail, and answer the gate's wait. `keepFrom`
 * says which entry each summary keeps from — the newest clear boundary makes that call the boundary's
 * takeover, which leaves the conversation the same size; an entry after it is an ordinary summary that
 * leaves `afterSummary` tokens. `failCall` answers one call the way a provider error answers a summary.
 */
interface FakeHostCompaction {
	afterSummary: number;
	keepFrom: (branch: SessionEntry[], call: number) => string;
	failCall?: number;
}

function wiredHarness(
	options: {
		branch?: SessionEntry[];
		settings?: Record<string, unknown>;
		commands?: SlashCommandInfo[];
		select?: FakeSelectBehavior;
		confirmClock?: { timeoutMs: number; slackMs: number };
		/** Stands for pi projecting the leading system prompt into the first conversation entry. */
		systemIntoFirst?: boolean;
		mode?: "tui" | "rpc";
		hostCompaction?: FakeHostCompaction;
	} = {},
) {
	const pi = new FakePi();
	pi.settings = options.settings ?? { defaultProvider: "fake", defaultModel: "small" };
	pi.slashCommands = options.commands ?? [];
	const branch = [...(options.branch ?? [])];
	const compactions: CompactCall[] = [];
	const notifications: Array<{ message: string; type: string | undefined }> = [];
	const releases: number[] = [];
	let editor = "";
	let wired = false;
	let tookOver = false;
	// pi writes an appended entry onto the branch, which is where the host condition of design Decision
	// D6 reads the newest record from. The fake that keeps custom entries out of the session would model
	// a host the gate's entry cannot reach.
	pi.appendEntry = (customType: string, data?: unknown): void => {
		pi.entries.push({ customType, data });
		branch.push(customEntry(customType, data, nextEntryId()));
	};
	/** The newest branch record each `ctx.compact()` call saw, which is what pi's refusal reads. */
	const compactTails: string[] = [];
	// Assigned once `ctx` exists, because firing the host's hook needs it.
	let hostCompact: (call: CompactCall) => void = () => {};
	const selector = options.select === undefined ? undefined : fakeSelect(options.select);
	const ctx = fakeContext({
		mode: options.mode ?? "tui",
		model: AUTO_SELECTION,
		ui: fakeUi({
			notify: (message: string, type?: "info" | "warning" | "error") => {
				notifications.push({ message, type });
			},
			getEditorText: () => editor,
			setEditorText: (text: string) => {
				editor = text;
			},
			setStatus: () => {},
			...(selector ? { select: selector.select } : {}),
		}),
		sessionManager: fakeSessionManager({
			getBranch: () => [...branch],
			buildSessionProjection: () => {
				const entries = branch.map((entry) => ({
					sourceEntry: entry,
					// pi projects a compaction into its summary message, which is what marks the end of the
					// span the next summary reads (`createCompactionSummaryMessage`). The fake has no message
					// kind of its own for it and hands the summary text back as a conversation turn.
					messages:
						entry.type === "message"
							? [entry.message]
							: entry.type === "compaction"
								? [userMessage(entry.summary)]
								: [],
				}));
				if (options.systemIntoFirst && entries[0]) {
					entries[0] = { ...entries[0], messages: [systemMessage("prompt"), ...entries[0].messages] };
				}
				return fakeProjection({ entries, messages: entries.flatMap((entry) => entry.messages) });
			},
		}),
		modelRegistry: fakeModelRegistry({
			getAvailable: () => [SMALL, MID, BIG],
			find: (provider: string, modelId: string) =>
				[SMALL, MID, BIG].find((model) => model.provider === provider && model.id === modelId),
			hasConfiguredAuth: () => true,
		}),
		compact: (call: CompactCall) => {
			compactions.push(call);
			compactTails.push(tailKind(branch.at(-1)));
			hostCompact(call);
		},
	});
	const roles: string[] = [];
	// The entry's own wiring, mimicked: the contract exists only once the command surface reports its
	// boundary handlers, and every compaction rewrites the takeover fact the gate reads.
	const routing = registerDualModelRouting(
		asExtensionApi(pi),
		{ onRole: (role) => roles.push(role) },
		{},
		{
		fitBoundary: (): FitBoundary | undefined =>
			wired
				? {
							record: () => recordClearBoundary((customType, data) => pi.appendEntry(customType, data)),
							dropCount: (sessionManager) => clearedMessageCount(sessionManager),
							releasePendingApply: () => {
								releases.push(1);
							},
							boundaryTakenOver: () => tookOver,
						}
					: undefined,
			...(options.confirmClock === undefined ? {} : { confirmClock: options.confirmClock }),
	});
	registerManagedCommands(asExtensionApi(pi), {
		phase: routing.phase,
		lastRequest: () => undefined,
		patchSettings: () => {},
		boundaryHandlersWired: () => {
			wired = true;
		},
		boundaryCompactionTakenOver: (taken) => {
			tookOver = taken;
		},
	});

	const host = options.hostCompaction;
	if (host) {
		let calls = 0;
		hostCompact = (call: CompactCall): void => {
			// pi's own refusal, observed on Pi 1.10.0: a branch whose newest record is a compaction is
			// turned away before the hook is dispatched, so a taken-over conversation cannot be compacted
			// a second time and the takeover fact stays as it was.
			if (branch.at(-1)?.type === "compaction") {
				void Promise.resolve().then(() => call.onError?.(new Error("Already compacted")));
				return;
			}
			const index = calls;
			calls += 1;
			void (async () => {
				const firstKeptEntryId = host.keepFrom(branch, index);
				const results = await pi.fire(
					"session_before_compact",
					fakeCompactEvent({
						preparation: fakeCompactionPreparation({ firstKeptEntryId, tokensBefore: 9000 }),
						branchEntries: [...branch],
					}),
					ctx,
				);
				const taken = results[0] as { compaction?: { summary?: string; firstKeptEntryId?: string } } | undefined;
				if (index === host.failCall) {
					call.onError?.(new Error("provider exploded"));
					return;
				}
				if (taken?.compaction) {
					// The hook's own summary keeps from the boundary: the conversation after it survives
					// whole, which is the size the gate has to notice and compact again over.
					branch.push(
						compactionRecord(
							taken.compaction.summary ?? "",
							taken.compaction.firstKeptEntryId ?? firstKeptEntryId,
						),
					);
					call.onComplete?.(taken);
					return;
				}
				// pi's own summary absorbs the span it summarized. The fake projection has no compaction
				// scoping of its own, so the branch is rewritten to what that summary leaves behind: the
				// conversation at `afterSummary` tokens and the new record at the tail.
				for (let at = branch.length - 1; at >= 0; at--) {
					if (branch[at].type === "message") branch.splice(at, 1);
				}
				const kept = messageEntry(messageOfTokens(host.afterSummary), nextEntryId());
				branch.push(kept, compactionRecord("pi summarized the conversation", kept.id!));
				call.onComplete?.({});
			})();
		};
	}

	async function emit(
		text: string,
		options2: { source?: "interactive" | "rpc" | "extension"; streamingBehavior?: "steer" | "followUp" } = {},
	): Promise<{ action: string }> {
		const event = makeInputEvent(text, options2.streamingBehavior, options2.source ?? "interactive");
		for (const handler of [...(pi.handlers.get("input") ?? [])]) {
			try {
				const result = (await handler(event, ctx)) as { action?: string } | undefined;
				if (result?.action === "handled") return { action: "handled" };
			} catch (error) {
				pi.errors.push(error);
			}
		}
		return { action: "continue" };
	}

	return {
		pi,
		ctx,
		phase: routing.phase,
		branch,
		compactions,
		notifications,
		releases,
		roles,
		editor: () => editor,
		selects: selector?.calls ?? [],
		emit,
		compactTails,
		boundaryTakenOver: () => tookOver,
		/** Ask the host to compact with nothing else in the way, and report how it answered. */
		compactDirectly: () =>
			new Promise<string>((resolve) => {
				ctx.compact({
					onComplete: () => resolve("complete"),
					onError: (error: Error) => resolve(error.message),
				});
			}),
		clear: () => pi.commands.get(COMMAND_SPIRITS_CLEAR)!.handler("", ctx as unknown as ExtensionCommandContext),
		/** Run the command surface's `context` handler over the conversation pi rebuilt. */
		context: async (messages: AgentMessage[]) => {
			const results = await pi.fire("context", fakeContextEvent(messages), ctx);
			return results[0] as ContextEventResult | undefined;
		},
		/** Run the command surface's `session_before_compact` hook over a compaction pi prepared. */
		beforeCompact: async (firstKeptEntryId: string) => {
			const results = await pi.fire(
				"session_before_compact",
				fakeCompactEvent({
					preparation: fakeCompactionPreparation({ firstKeptEntryId, tokensBefore: 9000 }),
					branchEntries: [...branch],
				}),
				ctx,
			);
			return results[0] as { compaction?: { summary?: string } } | undefined;
		},
	};
}

/** What kind of branch record pi's refusal would read: its type, or a custom entry's name. */
function tailKind(entry: SessionEntry | undefined): string {
	if (entry === undefined) return "none";
	return entry.type === "custom" ? entry.customType : entry.type;
}

/** A compaction record as pi writes one, with the summary its projection carries. */
function compactionRecord(summary: string, firstKeptEntryId: string): SessionEntry {
	return {
		type: "compaction",
		id: nextEntryId(),
		parentId: null,
		timestamp: new Date(0).toISOString(),
		summary,
		firstKeptEntryId,
		tokensBefore: 9000,
	};
}

/** An assistant entry that reports a real context size, with as little text as the shape allows. */
function usageEntry(totalTokens: number, id = nextEntryId()): SessionEntry {
	return messageEntry(
		assistantMessage("ok", {
			usage: {
				input: totalTokens,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
		}),
		id,
	);
}

// spec requirement "clear を選んだときは境界を記録してロールとステップを変えずに送る"
test("choosing clear records the boundary, releases the apply wait, compacts nothing, and sends on the step's role", async () => {
	const h = wiredHarness({
		// Over the threshold on the usage reading too: the assistant reports 20000 context tokens.
		branch: [messageEntry(messageOfTokens(20000), nextEntryId()), usageEntry(20000)],
		commands: [slashCommandInfo("opsx-propose", "prompt")],
		settings: {
			defaultProvider: "fake",
			defaultModel: "small",
			models: { strong: "fake/mid", steps: { "opsx-propose": { role: "strong" } } },
		},
		select: { value: FIT_CONFIRM_CLEAR },
	});

	const result = await h.emit("/opsx-propose build the gate");

	expect(result.action).toBe("continue");
	// The same boundary the command writes, on the session and on the host.
	expect(h.branch.at(-1)).toMatchObject({ type: "custom", customType: CLEAR_ENTRY_TYPE });
	expect(h.pi.entries.some((entry) => entry.customType === CLEAR_ENTRY_TYPE)).toBe(true);
	// No compaction from the gate: no summary model call, and the typed line is not put back.
	expect(h.compactions.length).toBe(0);
	expect(h.editor()).toBe("");
	// The wait a chunked apply holds on the conversation the boundary cuts is released.
	expect(h.releases.length).toBe(1);
	// The step the input opened stands, and its role answers: one conversation request, on strong.
	expect(h.phase.step()?.name).toBe("opsx-propose");
	const routed = h.pi.route()(makeRequest(), h.ctx) as { model: PiModel };
	expect(routed.model.id).toBe("mid");
	expect(h.roles.at(-1)).toBe("strong");

	// The `context` handler removes the pre-boundary conversation from the request that follows and
	// keeps what came after the boundary.
	const post = messageEntry(userMessage("after the boundary"), nextEntryId());
	h.branch.push(post);
	const filtered = await h.context([
		...(h.branch.filter((entry) => entry.type === "message") as Array<{ message: AgentMessage }>).map((e) => e.message),
	]);
	expect(filtered?.messages?.map((message) => (message as { content: string }).content)).toEqual(["after the boundary"]);
});

// spec scenario "送信前に host の圧縮が発火しても要約の呼び出しは 0 件" + the takeover-fact wiring.
test("a host compaction after the chosen clear is taken over with no summary call, and the fact rewrites", async () => {
	const kept = messageEntry(userMessage("after the boundary"), nextEntryId());
	const h = wiredHarness({
		branch: [messageEntry(messageOfTokens(20000), nextEntryId()), usageEntry(20000)],
		select: { value: FIT_CONFIRM_CLEAR },
	});

	expect((await h.emit("back to work")).action).toBe("continue");
	h.branch.push(kept);

	// pi fires its pre-send compaction over the span that still holds the cleared conversation: the
	// boundary handler answers with its own summary, so the request needs no summary model call.
	const takeover = await h.beforeCompact(kept.id!);
	expect(takeover?.compaction?.summary).toBe(CLEAR_COMPACTION_SUMMARY);
	expect(h.compactions.length).toBe(0);
	// The takeover fact reached the gate's contract, and an ordinary compaction rewrites it to false.
	expect(h.boundaryTakenOver()).toBe(true);

	// A compaction that keeps from the very first entry summarizes nothing the boundary removed: pi's
	// ordinary summary proceeds, and the takeover fact is rewritten to false for that compaction.
	const ordinary = await h.beforeCompact(h.branch[0]!.id!);
	expect(ordinary).toBeUndefined();
	expect(h.boundaryTakenOver()).toBe(false);
});

// spec scenario "clear 直後の収まる入力": the command's own boundary makes the next fitting line quiet.
test("an input that fits right after /spirits-clear gets no confirmation and no compaction", async () => {
	const h = wiredHarness({
		branch: [messageEntry(messageOfTokens(20000), nextEntryId()), usageEntry(1)],
		select: { value: FIT_CONFIRM_COMPACT },
	});

	await h.clear();
	const result = await h.emit("back to work");

	expect(result.action).toBe("continue");
	expect(h.selects.length).toBe(0);
	expect(h.compactions.length).toBe(0);
	expect(h.notifications.length).toBe(1); // the command's own notice, nothing from the gate
});

// spec scenario "送られる会話が境界より前を含まない" (measurement side): with a system message in the
// real projection, the pre-boundary conversation and its usage leave both the measurement and the
// request, and what survives fits.
test("the measurement drops the pre-boundary usage from a projection that carries system messages", async () => {
	const clearAt = nextEntryId();
	const h = wiredHarness({
		// Pre-boundary: a big user turn and an assistant reporting 17000 context tokens (past SMALL's
		// 15616 threshold on text that chars/4 would read as nothing). Post-boundary: one short line.
		branch: [
			messageEntry(messageOfTokens(20000), nextEntryId()),
			usageEntry(17000),
			customEntry(CLEAR_ENTRY_TYPE, { at: 0 }, clearAt),
			messageEntry(userMessage("短いその後"), nextEntryId()),
		],
		systemIntoFirst: true,
		select: { value: FIT_CONFIRM_COMPACT },
	});

	// The removal the command surface applies is what the measurement reads: both turns before the
	// boundary, the system message not counted.
	expect(clearedMessageCount(h.ctx.sessionManager)).toBe(2);

	const result = await h.emit("back to work");

	// Without the drop the 17000 usage would confirm; with it, the line is simply sent.
	expect(result.action).toBe("continue");
	expect(h.selects.length).toBe(0);
	expect(h.compactions.length).toBe(0);

	// The request the `context` handler rebuilds (pi hands it without system messages) carries only the
	// post-boundary line.
	const filtered = await h.context([
		messageOfTokens(20000),
		assistantMessage("ok"),
		userMessage("短いその後"),
	]);
	expect(filtered?.messages?.map((message) => (message as { content: unknown }).content)).toEqual(["短いその後"]);
});

// ------------------------------------------------------------------
// choose-clear-or-compact 4.4: usage over, chars/4 under
// ------------------------------------------------------------------

/** A cleared Japanese conversation: chars/4 reads ~30 tokens, the reported usage reads 17000. */
function clearedJapaneseBranch(): SessionEntry[] {
	return [
		customEntry(CLEAR_ENTRY_TYPE, { at: 0 }, nextEntryId()),
		messageEntry(userMessage("こんにちは".repeat(20)), nextEntryId()),
		usageEntry(17000),
	];
}

// spec scenario "推算が収容内に読める日本語の会話を usage で測る" (terminal half)
test("a cleared Japanese conversation past the threshold on usage gets the confirmation", async () => {
	const h = wiredHarness({
		branch: clearedJapaneseBranch(),
		select: { value: FIT_CONFIRM_DONT_SEND },
	});

	const result = await h.emit("go");

	expect(h.selects.length).toBe(1);
	// The estimate the dialog shows is the usage-based one (>= 17000), not the chars/4 reading of ~30.
	const measured = Number(/measured at (\d+) tokens/.exec(h.selects[0]?.title ?? "")?.[1]);
	expect(measured).toBeGreaterThanOrEqual(17000);
	expect(h.selects[0]?.title).toContain("15616");
	expect(result.action).toBe("handled");
});

// spec scenario "推算が収容内に読める日本語の会話を usage で測る" (RPC half)
test("the same conversation reaches the ahead-compaction path on RPC", async () => {
	const h = wiredHarness({ branch: clearedJapaneseBranch(), mode: "rpc", select: { value: FIT_CONFIRM_CLEAR } });

	// RPC asks nobody: the over-threshold reading goes straight to the ahead compaction.
	const firing = h.emit("go");
	const call = await new Promise<CompactCall>((resolve) => {
		const check = () => {
			if (h.compactions.length > 0) resolve(h.compactions[0]);
			else setTimeout(check, 5);
		};
		check();
	});

	expect(call).toBeDefined();
	// Nothing shrinks: the request is refused, and no confirmation was shown.
	call.onComplete?.({});
	expect((await firing).action).toBe("handled");
	expect(h.selects.length).toBe(0);
});

// spec scenario "収容量のあるモデルへ替えてから同じ本文を送る"
test("a refused line is sent after the target grows", async () => {
	const h = gateHarness({
		messages: HUGE,
		settings: { defaultProvider: "fake", defaultModel: "small", compaction: { enabled: false } },
	});

	expect((await h.emit("back to work")).action).toBe("handled");
	expect(h.notifications.length).toBe(1);

	// The user moves the role's target to a model with room, then sends the same text again.
	h.pi.settings = { defaultProvider: "fake", defaultModel: "big" };

	expect((await h.emit("back to work")).action).toBe("continue");
	expect(h.compactions.length).toBe(0);
	expect(h.notifications.length).toBe(1);
});

// ------------------------------------------------------------------
// choose-clear-or-compact 5.1: the re-measurement after a compaction, and the second pass
// ------------------------------------------------------------------

/**
 * The shape behind the reported `context_length_exceeded`: a conversation cleared earlier, whose
 * remaining part reads 1000 tokens by chars/4 and 20000 by the usage the assistant reported after it.
 * The compaction pi runs over it is the boundary's takeover: the summary is rewritten, and every
 * message after the boundary is kept, so the conversation comes out exactly as big as it went in.
 */
function clearedGrowingScene() {
	const boundaryId = nextEntryId();
	const postId = nextEntryId();
	return {
		boundaryId,
		postId,
		entries: [
			messageEntry(userMessage("before the boundary"), nextEntryId()),
			customEntry(CLEAR_ENTRY_TYPE, { at: 0 }, boundaryId),
			messageEntry(userMessage("x".repeat(4000)), postId),
			usageEntry(20000),
		],
	};
}

/** How many of the gate's entries of this type the session carries. */
function secondPassEntries(h: { pi: FakePi }): number {
	return h.pi.entries.filter((entry) => entry.customType === FIT_SECOND_PASS_ENTRY_TYPE).length;
}

// spec scenario "境界の肩代わりで縮まない会話は 2 回目の圧縮で縮める"
test("a takeover that leaves the size is compacted again, between the two records", async () => {
	const scene = clearedGrowingScene();
	const h = wiredHarness({
		branch: scene.entries,
		select: { value: FIT_CONFIRM_COMPACT },
		hostCompaction: {
			// The second summary is an ordinary one, and this time the conversation really shrinks.
			afterSummary: 300,
			keepFrom: (_branch, call) => (call === 0 ? scene.boundaryId : scene.postId),
		},
	});

	const result = await h.emit("go");

	// Over the threshold on the usage reading, so the terminal asks first.
	expect(h.selects.length).toBe(1);
	// The re-measurement carries the pre-compaction ratio: without it the takeover's 1000-token-looking
	// conversation would read as fit and the gate would send it, which is the bug.
	expect(h.compactions.length).toBe(2);
	// The second compaction started with the gate's context-free entry as the newest branch record —
	// the first compaction's record is what pi refuses on, and this entry is what lifts it.
	expect(h.compactTails).toEqual(["message", FIT_SECOND_PASS_ENTRY_TYPE]);
	expect(secondPassEntries(h)).toBe(1);
	// The branch, in order: the boundary, the takeover's record, the gate's entry, the shrunk
	// conversation, and the ordinary summary's record.
	expect(h.branch.map((entry) => tailKind(entry))).toEqual([
		CLEAR_ENTRY_TYPE,
		"compaction",
		FIT_SECOND_PASS_ENTRY_TYPE,
		"message",
		"compaction",
	]);
	// The ordinary summary rewrote the takeover fact, and the input went out with nothing refused.
	expect(h.boundaryTakenOver()).toBe(false);
	expect(result.action).toBe("continue");
	expect(h.notifications).toEqual([]);

	// The host condition that entry answers: with a compaction record as the newest branch entry, the
	// host turns the next compaction away before its hook ever runs. The fake refuses the same way,
	// and one context-free custom entry is what lifts it.
	expect(await h.compactDirectly()).toBe("Already compacted");
	h.pi.appendEntry(FIT_SECOND_PASS_ENTRY_TYPE, { at: 0 });
	expect(await h.compactDirectly()).toBe("complete");
});

// spec scenario "境界の肩代わりで縮まない会話は 2 回目の圧縮で縮める" (RPC half): no confirmation, the
// same two-pass route.
test("RPC compacts again after a takeover without asking", async () => {
	const scene = clearedGrowingScene();
	const h = wiredHarness({
		branch: scene.entries,
		mode: "rpc",
		select: { value: FIT_CONFIRM_CLEAR },
		hostCompaction: { afterSummary: 300, keepFrom: (_branch, call) => (call === 0 ? scene.boundaryId : scene.postId) },
	});

	const result = await h.emit("go");

	expect(h.selects.length).toBe(0);
	expect(h.compactions.length).toBe(2);
	expect(secondPassEntries(h)).toBe(1);
	expect(result.action).toBe("continue");
	expect(h.notifications).toEqual([]);
});

// spec requirement "圧縮後も収まらないリクエストは送らない": the second pass belongs to the takeover
// alone, and the fact of a takeover that happened just before is overwritten by the ordinary summary
// that follows it.
test("an ordinary summary that still does not fit is refused after one compaction", async () => {
	const boundaryId = nextEntryId();
	const laterLineId = nextEntryId();
	const h = wiredHarness({
		// Past the threshold by the plain estimate: the takeover's own record invalidates any usage
		// reference, so this input is measured at the size of what the summary kept.
		branch: [
			messageEntry(userMessage("before the boundary"), nextEntryId()),
			customEntry(CLEAR_ENTRY_TYPE, { at: 0 }, boundaryId),
			messageEntry(messageOfTokens(20000), nextEntryId()),
		],
		select: { value: FIT_CONFIRM_COMPACT },
		hostCompaction: {
			// Nothing left to shrink: pi's summary leaves the same amount behind. pi keeps from the turn
			// that followed the takeover's record, so its span holds no cleared conversation.
			afterSummary: 20000,
			keepFrom: () => laterLineId,
		},
	});

	// The state the task names: a boundary takeover that really happened, and the record it wrote.
	expect((await h.beforeCompact(boundaryId))?.compaction?.summary).toBe(CLEAR_COMPACTION_SUMMARY);
	expect(h.boundaryTakenOver()).toBe(true);
	h.branch.push(compactionRecord(CLEAR_COMPACTION_SUMMARY, boundaryId));
	// pi only accepts a compaction again once something follows that record; a later turn is enough.
	h.branch.push(messageEntry(userMessage("a later line"), laterLineId));

	const result = await h.emit("go");

	expect(result.action).toBe("handled");
	expect(h.compactions.length).toBe(1);
	expect(secondPassEntries(h)).toBe(0);
	const notice = h.notifications[0]?.message ?? "";
	expect(notice).toContain("still past the threshold after compaction");
	expect(notice).toContain("15616");
	// The ordinary summary overwrote the takeover fact on the way through, which is why no second pass
	// followed: the gate read the compaction it had just waited for, not the one before it.
	expect(h.boundaryTakenOver()).toBe(false);
});

// spec requirement "圧縮後も収まらないリクエストは送らない" (max two) and scenario "境界の肩代わりで
// 縮まない会話は 2 回目の圧縮で縮める" (the refusing half).
test("a conversation still past the threshold after the second compaction is refused at two", async () => {
	const scene = clearedGrowingScene();
	const h = wiredHarness({
		branch: scene.entries,
		select: { value: FIT_CONFIRM_COMPACT },
		hostCompaction: {
			// The ordinary summary shrinks the conversation and still leaves it past the threshold.
			afterSummary: 20000,
			keepFrom: (_branch, call) => (call === 0 ? scene.boundaryId : scene.postId),
		},
	});

	const result = await h.emit("go");

	expect(h.compactions.length).toBe(2);
	expect(secondPassEntries(h)).toBe(1);
	expect(result.action).toBe("handled");
	expect(h.notifications.length).toBe(1);
	expect(h.notifications[0]?.message).toContain("still past the threshold after compaction");
	// The editor got the line back, and no third compaction was asked for.
	expect(h.editor()).toBe("go");
	expect(h.compactTails).toEqual(["message", FIT_SECOND_PASS_ENTRY_TYPE]);
});

// spec scenario "圧縮が成立しなかったことを名指す": the second pass fails the way any summary fails.
test("a second compaction that fails is refused with the host's line", async () => {
	const scene = clearedGrowingScene();
	const h = wiredHarness({
		branch: scene.entries,
		select: { value: FIT_CONFIRM_COMPACT },
		hostCompaction: {
			afterSummary: 300,
			keepFrom: (_branch, call) => (call === 0 ? scene.boundaryId : scene.postId),
			failCall: 1,
		},
	});

	const result = await h.emit("go");

	expect(h.compactions.length).toBe(2);
	expect(secondPassEntries(h)).toBe(1);
	expect(result.action).toBe("handled");
	const notice = h.notifications[0]?.message ?? "";
	expect(notice).toContain("the ahead compaction did not complete");
	expect(notice).toContain("provider exploded");
	expect(h.editor()).toBe("go");
});

