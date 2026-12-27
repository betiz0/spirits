/**
 * What a host that moved under spirits costs the session.
 *
 * pi initializes an extension by calling its factory and discards *every* registration the extension
 * made if that call throws (`core/extensions/loader.ts`). The tests here break one optional layer at
 * a time and check two things: the core is still registered, and the user is told once about the
 * layer that went missing.
 */

import { expect, test } from "bun:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { asExtensionApi, assistantMessage, customEntry, fakeBeforeAgentStartEvent, fakeContextWithSystemEvent, fakeModel, fakeSourceInfo, fakeSystemPromptOptions, hostEventRegistrar, nextEntryId, slashCommandInfo, systemMessage, userMessage, withoutEvent } from "./host/fake-pi.ts";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ContextEventResult, ExtensionCommandContext, ExtensionContext, SessionEntry } from "@earendil-works/pi-coding-agent";
import type { PiModel } from "../src/types/host.ts";
import { COMMAND_SPIRITS_CLEAR, COMMAND_SPIRITS_ROLE, DEFAULT_TODO_TOGGLE_KEY, ENV_ACTION_GUARD, ENV_AGENT_DIR, ENV_OPENSPEC_DISABLED, INTENT_HTML_FILE_NAME, ROLE_MODEL_STATUS_KEY, ROLE_STATUS_KEY, SETTINGS_FILE_NAME, STEP_ENTRY_TYPE, TOOL_NAME_SKILL_SAVE, TOOL_NAME_VERIFY_REPORT_SAVE } from "../src/constants.ts";
import { OPENSPEC_DETECTION_SLOT } from "../src/harness/openspec/detect.ts";
import { TODO_ENTRY_TYPE } from "../src/todo/state.ts";
import { MANAGE_TODOS_TOOL_NAME } from "../src/todo/tool.ts";
import spiritsExtension, { fallbackRoutingPhase } from "../src/index.ts";
import { projectSettingsPath } from "../src/commands/settings-store.ts";
import { createChildModelResolver } from "../src/routing/child.ts";
import { registerDualModelRouting } from "../src/routing/register.ts";
import { AUTO_SELECTION, fakeCatalog, fakeCommandContext, FakePi, fakeToolContext, makeCustomEntry, makeInputEvent, makeRequest, makeSettledEvent } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";
import { SessionManager } from "./pi-runtime/session-manager.ts";

const SONNET: PiModel = fakeModel("anthropic", "claude-sonnet-4-5", { name: "Sonnet", api: "anthropic" });

/** A host whose virtual-model API throws, the way a pi that changed its signature would. */
class HostWithoutVirtualModel extends FakePi {
	override registerVirtualModel(): void {
		throw new Error("registerVirtualModel no longer accepts this shape");
	}
}

/** An official host whose command API throws. The commands are its only route to the same state. */
class HostWithoutCommandApi extends FakePi {
	override registerCommand(): void {
		throw new Error("registerCommand no longer accepts this shape");
	}
}

function toolNames(pi: FakePi): string[] {
	return pi.tools.map((tool) => tool.name);
}

/**
 * Load the extension with a temporary agent dir whose `settings.json` holds `content`, so the file the
 * entry point reads at load is the one the test wrote. `~/.spirits` stays untouched, and an absent
 * `content` leaves the dir without a settings file.
 *
 * `run` gets the loaded host and the dir, so a test can rewrite the settings file and load the extension
 * a second time the way `/reload` does. The agent dir stays pointed at for the whole run and is removed
 * with it, so a run leaves no temporary state behind.
 */
async function withSettingsDir<T>(
	content: string | undefined,
	run: (pi: FakePi, agentDir: string) => Promise<T>,
): Promise<T> {
	const agentDir = await mkdtemp(join(tmpdir(), "spirits-todo-settings-"));
	const previous = process.env[ENV_AGENT_DIR];
	process.env[ENV_AGENT_DIR] = agentDir;
	try {
		if (content !== undefined) await writeFile(join(agentDir, SETTINGS_FILE_NAME), content, "utf-8");
		const pi = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
		return await run(pi, agentDir);
	} finally {
		if (previous === undefined) delete process.env[ENV_AGENT_DIR];
		else process.env[ENV_AGENT_DIR] = previous;
		await rm(agentDir, { recursive: true, force: true });
	}
}

/** A branch with one pending TODO, the smallest state the panel draws. */
function todoBranch(): SessionEntry[] {
	return [customEntry(TODO_ENTRY_TYPE, { nextId: 2, items: [{ id: 1, text: "A1", done: false }] }, nextEntryId())];
}

/** The TODO lines a loaded extension draws for that branch on the next `session_start`. */
async function panelLines(pi: FakePi): Promise<string[]> {
	const widgets: unknown[] = [];
	const base = fakeCatalog({ branch: todoBranch() });
	const ctx = {
		...base.ctx,
		mode: "tui",
		ui: { ...base.ctx.ui, setWidget: (_key: string, content: unknown) => void widgets.push(content) },
	} as unknown as ExtensionContext;

	await pi.fire("session_start", { reason: "startup" }, ctx);

	const factory = widgets.at(-1) as ((tui: unknown, theme: unknown) => { render(width: number): string[] }) | undefined;
	return factory ? factory(undefined, undefined).render(80) : [];
}

/** The core: the REPL tool with `rlm` in it, the harness tools, and the session TODO tool. */
function expectCoreRegistered(pi: FakePi): void {
	expect(toolNames(pi)).toContain("tsrepl");
	expect(toolNames(pi)).toContain(TOOL_NAME_SKILL_SAVE);
	expect(toolNames(pi)).toContain(MANAGE_TODOS_TOOL_NAME);
	// `rlm` reaches a cell through the tsrepl tool description, so this is where its presence shows.
	expect(pi.tools.find((tool) => tool.name === "tsrepl")?.description).toContain("await rlm(prompt)");
}

// spec scenario "a host that refuses an optional layer keeps the core".
test("a host that cannot take a virtual model keeps the core and says so once", async () => {
	const pi = new HostWithoutVirtualModel();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// The commands cover the gap the missing routing leaves, so they are registered here.
	expect([...pi.commands.keys()]).toContain(COMMAND_SPIRITS_ROLE);
	// Six, not the seven a healthy host takes: with no routing there is no answer for the routed model
	// section to name, so that subscription is not asked for either (design D3). The seven are the intent
	// section, the routed model section, the harness's own section, the verify layer's target section, the
	// failure-pattern sections, and the two the chunked apply runs on, which is what `a host that refuses
	// the intent subscription loses only that layer` counts.
	expect(pi.handlersFor("before_agent_start")).toBe(6);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("model routing"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

test("a host that cannot take the commands keeps the core and says so once", async () => {
	const pi = new HostWithoutCommandApi();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	expect(pi.commands.size).toBe(0);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes(COMMAND_SPIRITS_CLEAR))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// The header is installed on `session_start`, so it fails inside a running session rather than at
// load, and pi catches handler errors on its own. What must not happen is the notice going out twice.
test("a header the host will not draw costs the header only", async () => {
	const pi = new FakePi();
	spiritsExtension(asExtensionApi(pi));

	const base = fakeCatalog();
	const ctx = {
		...base.ctx,
		// The header is TUI-only, so this is the case that reaches `setHeader`.
		mode: "tui",
		ui: {
			...base.ctx.ui,
			setHeader: () => {
				throw new Error("setHeader is gone");
			},
		},
	} as unknown as ExtensionContext;

	await pi.fire("session_start", { reason: "startup" }, ctx);
	await pi.fire("session_start", { reason: "resume" }, ctx);

	expect(pi.errors).toEqual([]);
	expect(base.notices.filter((notice) => notice.includes("startup header"))).toHaveLength(1);
	expectCoreRegistered(pi);
});

// The badge is drawn from inside the route, on the way to the user's answer.
test("a footer that refuses a status write does not stop the request", () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	registerDualModelRouting(asExtensionApi(pi), {
		onRole: () => {
			throw new Error("setStatus is gone");
		},
	});
	expect(pi.registrations).toHaveLength(1);

	const base = fakeCatalog({ available: [SONNET], authedProviders: ["anthropic"], model: AUTO_SELECTION });
	const ctx = {
		...base.ctx,
		ui: {
			...base.ctx.ui,
			setStatus: () => {
				throw new Error("setStatus is gone");
			},
		},
	} as unknown as ExtensionContext;

	expect(pi.route()(makeRequest(), ctx)).toMatchObject({ model: SONNET });
});

// spec "managed-commands / 片方の key の書き込みが失敗しても他方は描く": the footer is one host surface other
// extensions write to as well, and the role and its model are two writes on two keys. A host that refuses
// one loses that line alone — the other still reads, and the request is still routed.
test("a footer that refuses one status key still draws the other and routes the request", async () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	spiritsExtension(asExtensionApi(pi));

	const base = fakeCatalog({ available: [SONNET], authedProviders: ["anthropic"], model: AUTO_SELECTION });
	const refuse = (refused: string) => {
		const drawn = new Map<string, string | undefined>();
		const ctx = {
			...base.ctx,
			ui: {
				...base.ctx.ui,
				setStatus: (key: string, text: string | undefined) => {
					if (key === refused) throw new Error(`the host will not take ${key}`);
					drawn.set(key, text);
				},
			},
		} as unknown as ExtensionContext;
		return { ctx, drawn };
	};

	const noModelLine = refuse(ROLE_MODEL_STATUS_KEY);
	await pi.fire("session_start", { reason: "startup" }, noModelLine.ctx);
	expect(noModelLine.drawn.get(ROLE_STATUS_KEY)).toBe("[normal]");
	expect(pi.route()(makeRequest(), noModelLine.ctx)).toMatchObject({ model: SONNET });

	const noRoleLine = refuse(ROLE_STATUS_KEY);
	await pi.fire("session_start", { reason: "resume" }, noRoleLine.ctx);
	expect(noRoleLine.drawn.get(ROLE_MODEL_STATUS_KEY)).toBe("claude-sonnet-4-5");
	expect(pi.route()(makeRequest(), noRoleLine.ctx)).toMatchObject({ model: SONNET });

	// A footer the host will not take is a footer, not a failure: nothing reaches the session as an error.
	expect(pi.errors).toEqual([]);
});

// The badge and the request record are two reports, and only the first one is drawn on the terminal. A
// footer that refuses a write may cost the badge; `status` still has to be able to say what ran (spec
// `managed-commands` / `/spirits-role status`).
test("a throwing role reporter still records the request", () => {
	const pi = new FakePi();
	pi.settings = { defaultProvider: "anthropic", defaultModel: "claude-sonnet-4-5" };
	const seen: string[] = [];
	registerDualModelRouting(asExtensionApi(pi), {
		onRole: () => {
			throw new Error("setStatus is gone");
		},
		onRequest: (request) => seen.push(`${request.role} ${request.model}`),
	});

	const { ctx } = fakeCatalog({ available: [SONNET], authedProviders: ["anthropic"], model: AUTO_SELECTION });

	expect(pi.route()(makeRequest(), ctx)).toMatchObject({ model: SONNET });
	expect(seen).toEqual(["normal anthropic/claude-sonnet-4-5"]);
});

/**
 * The phase the child resolver gets when the routing layer never registered. `rlm` reads it once per
 * child, so the strong/normal choice survives; a parent on a physical model never reads it.
 */
test("the fallback phase carries the saved default role and the lock", () => {
	const phase = fallbackRoutingPhase(() => "strong");
	expect(phase.current()).toBe("strong");

	// `/spirits-role` locks a role for the session, and the lock beats the saved default.
	phase.setRole("normal");
	expect(phase.current()).toBe("normal");
});

test("a physical parent model still hands its own model to the child", () => {
	const resolve = createChildModelResolver({
		phase: fallbackRoutingPhase(() => "strong"),
		readSettings: () => ({ defaultRole: "strong" }),
	});
	const { ctx } = fakeToolContext({ available: [SONNET] });

	expect(resolve(SONNET, ctx)).toEqual({ model: SONNET });
});

/**
 * The refusal degraded hosts throw for the event the intent transcript, the intent edit page, and the
 * verify save settle on. One sentence for one event: the cases below stand for the same host having lost
 * the same subscription, so a rewording has one place to land (d-verify1 W-2).
 */
const HOST_REFUSES_BEFORE_SETTLE = "agent_before_settle is gone";

// Five subscriptions stand on `agent_before_settle`, held by four optional layers: the intent
// transcript, which registers right after the routing, the edit page that reads the tracker the
// transcript feeds, the review page, and the verify layer's save **and** its report block. The block
// registers at the end of the save's own registration, so a host that refuses the event loses both under
// that layer's one notice. A host without that event loses all four layers, says so once each, and keeps
// the core — the same shape as the other optional layers.
test("a host that refuses agent_before_settle keeps the core and loses the four layers that settle on it", async () => {
	class HostWithoutBeforeSettle extends FakePi {
		override readonly on: ExtensionAPI["on"] = withoutEvent(this.handlers, "agent_before_settle", HOST_REFUSES_BEFORE_SETTLE);
	}

	const pi = new HostWithoutBeforeSettle();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	expect(toolNames(pi)).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("verification report saving"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("intent html"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("review html"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// spec `opsx-intent` / 意図編集 HTML の best-effort: the page's own settle subscription is the second one,
// so refusing it costs the page and nothing else. The transcript keeps watching the run, the verify save
// and its report block keep their boundary, and the notice names the page once.
//
// The page loses its `agent_settled` subscription with its `agent_before_settle` one, because
// `registerIntentHtml` throws between the two: three settles remain, and none of them writes a page.
test("a host that refuses the intent html subscription loses only that layer", async () => {
	class HostWithoutHtmlSubscription extends FakePi {
		settles = 0;
		override readonly on: ExtensionAPI["on"] = ((event: string, handler: (evt: never, ctx: never) => unknown) => {
			if (event === "agent_before_settle") {
				this.settles += 1;
				// The transcript's subscription is the first one, so the page's is the second.
				if (this.settles === 2) throw new Error(HOST_REFUSES_BEFORE_SETTLE);
			}
			const record = hostEventRegistrar(this.handlers, this.unsubscribers) as unknown as (
				e: string,
				h: unknown,
			) => () => void;
			return record(event, handler);
		}) as ExtensionAPI["on"];
	}

	const pi = new HostWithoutHtmlSubscription();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// The transcript's, the review page's, the verify layer's two (the save and its report block), and the
	// chunked apply loop's are alive, and the intent page's `agent_settled` went with the subscription it
	// failed on.
	expect(pi.handlersFor("agent_before_settle")).toBe(5);
	expect(pi.handlersFor("agent_settled")).toBe(5);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("intent html"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(0);
	expect(first.notices.filter((notice) => notice.includes("verification report saving"))).toHaveLength(0);
	expect(pi.errors).toEqual([]);
});

// spec `opsx-review-html` / どの run が対象か: the review page's settle subscription is the third one, so a
// host that refuses it loses the page and nothing else. The intent page keeps both of its boundaries, the
// verify layer keeps its two, and the sentence names the review layer once.
test("a host that refuses the review html subscription loses only that layer", async () => {
	class HostWithoutReviewSubscription extends FakePi {
		settles = 0;
		override readonly on: ExtensionAPI["on"] = ((event: string, handler: (evt: never, ctx: never) => unknown) => {
			if (event === "agent_before_settle") {
				this.settles += 1;
				// The transcript's and the intent page's subscriptions are taken first, so the review's is third.
				if (this.settles === 3) throw new Error(HOST_REFUSES_BEFORE_SETTLE);
			}
			const record = hostEventRegistrar(this.handlers, this.unsubscribers) as unknown as (
				e: string,
				h: unknown,
			) => () => void;
			return record(event, handler);
		}) as ExtensionAPI["on"];
	}

	const pi = new HostWithoutReviewSubscription();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// The refused subscription's own settle went with it: five remain, held by the transcript, the intent
	// page, the verify layer twice, and the chunked apply loop — the layer that reads a run's end to decide
	// whether its chunk finished.
	expect(pi.handlersFor("agent_before_settle")).toBe(5);
	expect(pi.handlersFor("agent_settled")).toBe(5);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("review html"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("intent html"))).toHaveLength(0);
	expect(first.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(0);
	expect(first.notices.filter((notice) => notice.includes("verification report saving"))).toHaveLength(0);
	expect(pi.errors).toEqual([]);
});

/**
 * The wording the host itself throws for an action method called inside the load window. The host owns
 * it: `createExtensionRuntime()` builds one `notInitialized` closure and hands that same closure to
 * every stub, including `getActiveTools` and `setActiveTools`, so the two refusals below cannot legally
 * disagree. Measured in the host entity of each pinned version (1.5.0, 1.6.0, 1.8.0 and 1.10.0 `pi/pi` each hold
 * exactly one occurrence of this sentence; 1.12.0 holds one in
 * `dist/core/extensions/loader.js`), so a pin bump checks this line against the artifact instead
 * of leaving one stand-in behind with the old text.
 */
const HOST_LOAD_WINDOW_REFUSAL = "Extension runtime not initialized. Action methods cannot be called during extension loading.";

/**
 * A host that refuses the active-tool set during the extension's load window, the way the pinned host
 * `createExtensionRuntime` does: `getActiveTools` / `setActiveTools` stand as `notInitialized` stubs
 * until every extension has loaded, and calling one throws. The host swaps the real implementations
 * in once the window closes, which the test stands for by lowering `restricted`.
 */
class HostWithLoadRestrictedActiveTools extends FakePi {
	/** True while the factory runs: both calls then throw, the way the host's stubs do. */
	restricted = false;

	override getActiveTools(): string[] {
		if (this.restricted) throw new Error(HOST_LOAD_WINDOW_REFUSAL);
		return super.getActiveTools();
	}

	override setActiveTools(names: string[]): void {
		if (this.restricted) throw new Error(HOST_LOAD_WINDOW_REFUSAL);
		super.setActiveTools(names);
	}
}

// spec `verification-report-saving` / 保存手段の登録はロード窓中のホスト能力に依存しない: pi refuses the
// active-tool set until every extension has loaded, and a registration that reads the set inside the
// load window turns that refusal into a false "unavailable" report for a layer that is in fact alive
// (design Decisions D1, D2). The registration must finish without touching the set, and after the
// load the tool follows the verification step — opened and closed by input, the window intact.
test("a host that refuses the active set during loading keeps the save tool and stays quiet", async () => {
	const pi = new HostWithLoadRestrictedActiveTools();
	// The starters have to be commands pi would really expand, the way the routing's step opening and
	// the verify layer's "left the workflow" read do.
	pi.slashCommands = [slashCommandInfo("opsx-verify", "prompt"), slashCommandInfo("opsx-apply", "prompt")];
	pi.restricted = true;
	// (a) The factory finishes: the load window's refusal never reaches it.
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	// The host swaps its stubs in once every extension has loaded.
	pi.restricted = false;
	// (b) The tool is registered. Registration precedes the registration's last moment, so a refusal
	// there costs the layer its report, not the registration — which is why (b) alone would not catch
	// the regression (c) does.
	expect(toolNames(pi)).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	// (c) No degraded report about the save layer, on either start: the notice handler finds nothing
	// pending, because the load never failed.
	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);
	expect(first.notices.filter((notice) => notice.includes("verification report saving"))).toHaveLength(0);
	// (d) The handlers work after the load: one plain input runs through every layer without an error.
	await pi.fire("input", makeInputEvent("hello"), first.ctx);
	expect(pi.errors).toEqual([]);
	// (e) The verification context opens. An extension-sourced starter opens the step without the pin's
	// CLI reads — the verify handler returns on the source before it pins — and the tool joins the set.
	await pi.fire("input", makeInputEvent("/opsx-verify", undefined, "extension"), first.ctx);
	expect(pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	// (f) A plain input does not close the verification context, whatever it did to the step: the save
	// tool stays visible and callable, which is the point of the window (always-save-deep-verify-report
	// task 1.1). The input that starts another workflow is what takes it back out.
	await pi.fire("input", makeInputEvent("hello"), first.ctx);
	expect(pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
	await pi.fire("input", makeInputEvent("/opsx-apply other"), first.ctx);
	expect(pi.getActiveTools()).not.toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
});

// Design D1's restore path, on the same restricted host: the command surface restores the step from
// the branch record before the verify layer's `session_start` handler runs, so a session reopened
// inside a verification starts with the tool active — before the next input. This case passes before
// the removal too; it guards the restore path the removal relies on.
test("a reload inside a verification step starts with the save tool active", async () => {
	const pi = new HostWithLoadRestrictedActiveTools();
	pi.restricted = true;
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	pi.restricted = false;

	const branch = [makeCustomEntry(STEP_ENTRY_TYPE, { step: "opsx-verify" })];
	const { ctx } = fakeCatalog({ branch });
	await pi.fire("session_start", { reason: "reload" }, ctx);
	expect(pi.getActiveTools()).toContain(TOOL_NAME_VERIFY_REPORT_SAVE);
});

// spec `opsx-intent` / 節を足さない条件: a host that refuses the layer's own subscription loses the
// section, not the run. The intent layer subscribes right after the routing, so it is the first
// `before_agent_start` subscription; the harness's own section and the verify layer's target section
// (design Decision 6 of the auto-select change) are subscribed after it and still land.
class HostWithoutIntentSubscription extends FakePi {
	beforeAgentStarts = 0;
	override readonly on: ExtensionAPI["on"] = ((event: string, handler: (evt: never, ctx: never) => unknown) => {
		if (event === "before_agent_start") {
			this.beforeAgentStarts += 1;
			if (this.beforeAgentStarts === 1) throw new Error("before_agent_start is gone");
		}
		const record = hostEventRegistrar(this.handlers, this.unsubscribers) as unknown as (
			e: string,
			h: unknown,
		) => () => void;
		return record(event, handler);
	}) as ExtensionAPI["on"];
}

test("a host that refuses the intent subscription loses only that layer", async () => {
	const pi = new HostWithoutIntentSubscription();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// The subscriptions that came after the refused one are alive: the routed model section, the harness's
	// section, the verify layer's target section, the failure-pattern sections of the workflow steps, and the
	// two the chunked apply runs on — the loop that matches a launch to its run and the section that carries
	// a chunk's brief. The routing registered here, so the routed model section stands even though its
	// neighbour's subscription was refused (design D3: it is an `attempt` of its own, not part of the routing
	// or of the intent layer).
	expect(pi.handlersFor("before_agent_start")).toBe(6);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("intent before propose"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// spec `opsx-intent` / 意図表示の発火条件: the transcript layer registers right after the intent
// section, so its `agent_before_settle` subscription is the first one and the verify layer's two come
// after it. Refusing the first costs the display and leaves the save and its report block wired.
class HostWithoutTranscriptSubscription extends FakePi {
	settles = 0;
	override readonly on: ExtensionAPI["on"] = ((event: string, handler: (evt: never, ctx: never) => unknown) => {
		if (event === "agent_before_settle") {
			this.settles += 1;
			if (this.settles === 1) throw new Error(HOST_REFUSES_BEFORE_SETTLE);
		}
		const record = hostEventRegistrar(this.handlers, this.unsubscribers) as unknown as (
			e: string,
			h: unknown,
		) => () => void;
		return record(event, handler);
	}) as ExtensionAPI["on"];
}

test("a host that refuses the intent transcript subscription loses only that layer", async () => {
	const pi = new HostWithoutTranscriptSubscription();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// Four subscriptions survive the refused one: the edit page's, the verify layer's save and report block,
	// and the chunked apply loop's. The page holds them and can name nothing with them: the entry publishes
	// the shared tracker only once the display has taken every subscription it asks for (d-verify1 C-1),
	// which the case below runs end to end.
	expect(pi.handlersFor("agent_before_settle")).toBe(5);
	// Six settles remain, in the order they register: routing, the edit page, the review page, the chunked
	// apply loop, the commands, verify.
	expect(pi.handlersFor("agent_settled")).toBe(6);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// spec `opsx-intent` / 意図編集 HTML の best-effort: 意図表示の対象の観測が行われない run では HTML も作ら
// ない. Refusing the display's settle subscription leaves its `input` and `tool_call` readers behind, so a
// propose is still observed end to end — and a page written from that half-watched display is a file and a
// notice the specification does not allow (d-verify1 C-1). The entry publishes the shared tracker only once
// the display has taken every subscription it asks for, so this run ends with one sentence and nothing on
// disk.
test("a run whose display lost its settle subscription gets no edit page", async () => {
	const root = await mkdtemp(join(tmpdir(), "spirits-intent-page-"));
	const changeRoot = join(root, "openspec", "changes", "add-one");
	const intent = join(changeRoot, "intent.md");
	await mkdir(changeRoot, { recursive: true });
	await writeFile(intent, "## Anchor\n\n- A1: 意図をブラウザで読めるようにする\n", "utf-8");

	const pi = new HostWithoutTranscriptSubscription();
	// The starter has to be a command pi would really expand, or no step opens and the run proves nothing.
	pi.slashCommands = [slashCommandInfo("opsx-propose", "prompt")];
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();

	const start = fakeCatalog({ cwd: root });
	// The page resolves the change from the directory the session started in, and reads the settle's own
	// working directory off the same context.
	const ctx = { ...start.ctx, cwd: root };
	await pi.fire("session_start", { reason: "startup" }, ctx);
	expect(start.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(1);

	// A propose that writes the intent and ends on its own terms, which is the shape that writes a page.
	// One CLI answer is enough: the run observed the file, so only the page asks where the change lives.
	pi.execAnswers.push({ stdout: JSON.stringify({ changeRoot }), stderr: "", code: 0, killed: false, truncated: false });
	await pi.fire("input", makeInputEvent("/opsx-propose add-one"), ctx);
	await pi.fire("tool_call", { type: "tool_call", toolCallId: "call-1", toolName: "write", input: { path: intent } }, ctx);
	await pi.fire("agent_before_settle", { type: "agent_before_settle", outcome: "completed" }, ctx);
	await pi.fire("agent_settled", makeSettledEvent(), ctx);

	expect(await Bun.file(join(changeRoot, INTENT_HTML_FILE_NAME)).exists()).toBe(false);
	// The display is the only layer this session reports losing, and the run finished as though the page had
	// never been registered.
	expect(start.notices.filter((notice) => notice.includes(INTENT_HTML_FILE_NAME))).toHaveLength(0);
	expect(start.notices.filter((notice) => notice.includes("intent html"))).toHaveLength(0);
	expect(pi.errors).toEqual([]);

	await rm(root, { recursive: true, force: true });
});

// spec `openspec-integration` / OpenSpec CLI の検出 and OpenSpec の有無でほかの機能が落ちない: the setup offer
// opens a dialog and starts CLI processes. Each way that can go wrong — no `confirm` on the surface, a
// `confirm` that throws, a CLI process that will not start — leaves no notice, no error, and a session that
// still has its core. The stub CLI answers with the version and the missing-root listing the real CLIs do.
test("an offer that cannot be asked or answered keeps the session and says nothing", async () => {
	const stage = await mkdtemp(join(tmpdir(), "spirits-offer-"));
	const bin = join(stage, "bin");
	await mkdir(bin);
	await writeFile(
		join(bin, "openspec"),
		[
			"#!/bin/sh",
			'if [ "$1" = "--version" ]; then printf \'2.4.1\\n\'; exit 0; fi',
			'case "$1 $2" in',
			'  "list --json") printf \'%s\\n\n\' \'{"root":null,"status":[{"code":"no_openspec_root"}]}\'; exit 1 ;;',
			"esac",
			"exit 0",
		].join("\n"),
		"utf8",
	);
	await chmod(join(bin, "openspec"), 0o755);
	// The session's directory has to be one the CLI can start in: a missing cwd makes every call read as a
	// command that will not start, and the offer would stop before any dialog existed.
	await mkdir(join(stage, "project"), { recursive: true });

	const slots = globalThis as Record<symbol, unknown>;
	const previousPath = process.env.PATH;
	const previousHome = process.env.HOME;
	const previousSlot = slots[OPENSPEC_DETECTION_SLOT];
	delete slots[OPENSPEC_DETECTION_SLOT];
	process.env.HOME = stage;
	try {
		// The CLI cannot be started at all: the probe's own process fails, which reads as no OpenSpec. The
		// slot is cleared before each load, so every load below runs its own detection instead of inheriting
		// the first load's verdict — the one answer this file has to hold per load.
		delete slots[OPENSPEC_DETECTION_SLOT];
		process.env.PATH = join(stage, "no-such-directory");
		const unstartable = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(unstartable))).not.toThrow();
		expectCoreRegistered(unstartable);
		const closed = fakeCatalog({ cwd: join(stage, "project") });
		await unstartable.fire("session_start", { reason: "startup" }, closed.ctx);
		expect(closed.notices.filter((notice) => notice.includes("openspec"))).toHaveLength(0);

		process.env.PATH = bin;
		// A host with no `confirm` on its surface has nobody to ask. The CLI does answer here, so the offer
		// reaches the point where a dialog would be opened and finds no member to open it with.
		delete slots[OPENSPEC_DETECTION_SLOT];
		const silent = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(silent))).not.toThrow();
		expectCoreRegistered(silent);
		const quiet = fakeCatalog({ cwd: join(stage, "project") });
		await silent.fire("session_start", { reason: "startup" }, quiet.ctx);
		await silent.fire("session_start", { reason: "resume" }, quiet.ctx);
		expect(quiet.notices.filter((notice) => notice.includes("OpenSpec"))).toHaveLength(0);

		// A host whose dialog throws is the same dead end: the offer catches, says nothing, and moves on. The
		// counter is what shows the dialog was actually reached; a case that never called it would pass this
		// test without testing anything.
		delete slots[OPENSPEC_DETECTION_SLOT];
		const throwing = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(throwing))).not.toThrow();
		let asked = 0;
		const brokenDialog = fakeCatalog({ cwd: join(stage, "project") });
		brokenDialog.ctx.ui.confirm = () => {
			asked += 1;
			throw new Error("confirm no longer accepts this shape");
		};
		await throwing.fire("session_start", { reason: "startup" }, brokenDialog.ctx);
		expect(asked).toBe(1);

		for (const notices of [closed.notices, quiet.notices, brokenDialog.notices]) {
			expect(notices.filter((notice) => notice.toLowerCase().includes("openspec"))).toHaveLength(0);
		}
		expect(unstartable.errors).toEqual([]);
		expect(silent.errors).toEqual([]);
		expect(throwing.errors).toEqual([]);
	} finally {
		process.env.PATH = previousPath;
		process.env.HOME = previousHome;
		if (previousSlot === undefined) delete slots[OPENSPEC_DETECTION_SLOT];
		else slots[OPENSPEC_DETECTION_SLOT] = previousSlot;
		await rm(stage, { recursive: true, force: true });
	}
});

// spec `openspec-integration` / 無効化スイッチ: the entry reads the switch once and gates the whole layer with
// that one read, so a disabled load registers neither of its two handlers (design Decision 10).
test("the OpenSpec switch turns the layer off where it is registered", async () => {
	/** What the two OpenSpec registrations add to a load: one handler on each of two events. */
	type HandlerCounts = { discover: number; sessionStart: number };
	const counts = (pi: FakePi): HandlerCounts => ({
		discover: pi.handlers.get("resources_discover")?.length ?? 0,
		sessionStart: pi.handlers.get("session_start")?.length ?? 0,
	});

	const enabled = await withSettingsDir(undefined, async (pi) => counts(pi));
	const previous = process.env[ENV_OPENSPEC_DISABLED];
	process.env[ENV_OPENSPEC_DISABLED] = "0";
	let disabled: HandlerCounts = { discover: 0, sessionStart: 0 };
	try {
		disabled = await withSettingsDir(undefined, async (pi) => counts(pi));
	} finally {
		if (previous === undefined) delete process.env[ENV_OPENSPEC_DISABLED];
		else process.env[ENV_OPENSPEC_DISABLED] = previous;
	}

	// The prompt supply and the setup offer are the two handlers the gate takes away; every other layer of
	// the load stays registered either way.
	expect(disabled.discover).toBe(enabled.discover - 1);
	expect(disabled.sessionStart).toBe(enabled.sessionStart - 1);
});

// spec `opsx-intent` / 節を足さない条件: a skill the run cannot read skips the section and leaves every
// other layer's section alone — the handler is after the harness's, so its success is visible beside it.
test("a skill the intent layer cannot read leaves the other prompt layers working", async () => {
	await withSettingsDir(undefined, async (pi, agentDir) => {
		const missing = join(agentDir, "missing", "SKILL.md");
		pi.slashCommands = [
			slashCommandInfo("opsx-propose", "skill"),
			{ name: "skill:sprt-opsx-intent", source: "skill", sourceInfo: fakeSourceInfo(missing) },
		];
		const { ctx } = fakeCatalog();
		await pi.fire("input", { type: "input", text: "/opsx-propose add-foo", source: "interactive" }, ctx);

		const event = fakeBeforeAgentStartEvent({
			prompt: "",
			messageType: "user",
			systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
		});
		await pi.fire("before_agent_start", event, ctx);

		expect(event.systemPromptOptions.sections.spirits).toBeDefined();
		expect(event.systemPromptOptions.sections.spirits_intent).toBeUndefined();
		expect(pi.errors).toEqual([]);
	});
});

/** The output language section the loaded extension answers with on the next request, with its notices. */
async function outputLanguageSection(
	pi: FakePi,
	cwd: string | undefined = undefined,
): Promise<{ section: string | undefined; notices: string[] }> {
	const { ctx, notices } = fakeCatalog({ cwd });
	if (cwd !== undefined) await pi.fire("session_start", { reason: "startup" }, ctx);
	const event = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections: {}, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, ctx);
	return { section: event.systemPromptOptions.sections.spirits_output_language, notices };
}

// spec `output-language / 出力言語の節を足す条件`: the entry resolves the global file once and hands the
// harness the value, so every value that is not empty adds the section — an English locale and a value
// outside the locale shape included — and only an unset value leaves it out.
for (const language of ["ja_JP", "en_US", "en", "japanese"] as const) {
	test(`the global output.language ${language} adds the output language section`, async () => {
		await withSettingsDir(JSON.stringify({ output: { language } }), async (pi) => {
			const { section, notices } = await outputLanguageSection(pi);
			expect(section?.split("\n")[0]).toMatch(/^Output language: .+/);
			// A value spirits cannot read is not a failure the user hears about.
			expect(notices.filter((notice) => notice.toLowerCase().includes("output"))).toEqual([]);
		});
	});
}

// spec `不正な値は未設定として扱う`: only an unset value leaves the section out.
test("an unset output.language leaves out the output language section", async () => {
	await withSettingsDir(undefined, async (pi) => {
		const { section } = await outputLanguageSection(pi);
		expect(section).toBeUndefined();
	});
});

// spec `output-language / プロジェクトの設定ファイルは候補にしない`: the same key under the session's
// `.spirits/settings.json` is not a candidate, because the entry reads only the global file per load.
test("output.language in the project settings file adds no section", async () => {
	await withSettingsDir(undefined, async (pi, agentDir) => {
		const projectDir = join(agentDir, "project");
		await mkdir(dirname(projectSettingsPath(projectDir)), { recursive: true });
		await writeFile(projectSettingsPath(projectDir), JSON.stringify({ output: { language: "ja_JP" } }), "utf-8");
		const { section } = await outputLanguageSection(pi, projectDir);
		expect(section).toBeUndefined();
	});
});

// spec `output-language / 変更は /reload で反映する`: a load that started without the key keeps answering
// without the section after the file is written, and the load a re-run of the factory makes adds it.
test("an output.language written after the load lands on the next load", async () => {
	await withSettingsDir(undefined, async (pi, agentDir) => {
		expect((await outputLanguageSection(pi)).section).toBeUndefined();
		await writeFile(join(agentDir, SETTINGS_FILE_NAME), JSON.stringify({ output: { language: "ja_JP" } }), "utf-8");
		// The same registration reads nothing: the section is the value the load decided.
		expect((await outputLanguageSection(pi)).section).toBeUndefined();

		const reloaded = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(reloaded))).not.toThrow();
		const after = await outputLanguageSection(reloaded);
		expect(after.section).toContain("Japanese (Japan)");
		expect(after.notices.filter((notice) => notice.toLowerCase().includes("output"))).toEqual([]);
	});
});

// spec `output-language / 出力言語の再掲をリクエストの末尾に足す` and design D4: the reminder goes on the
// request after the `context` handler has sliced the transcript, so the `/spirits-clear` boundary
// survives, and the copy never reaches the session file. The session is pi's own, opened on a real file.
test("the reminder lands after the clear boundary and stays out of the session file", async () => {
	await withSettingsDir(JSON.stringify({ output: { language: "ja_JP" } }), async (pi, agentDir) => {
		const sessionFile = join(agentDir, "session.jsonl");
		const sm = SessionManager.open(sessionFile, agentDir, process.cwd());
		sm.appendMessage(systemMessage("system prompt and tool loadout"));
		sm.appendMessage(userMessage("old question"));
		sm.appendMessage(assistantMessage("old answer"));

		pi.appendEntry = (customType: string, data?: unknown): void => {
			sm.appendCustomEntry(customType, data);
		};
		const base = fakeCommandContext();
		const ctx = { ...base.ctx, sessionManager: sm } as unknown as ExtensionCommandContext;
		const command = pi.commands.get(COMMAND_SPIRITS_CLEAR);
		if (!command) throw new Error(`${COMMAND_SPIRITS_CLEAR} was not registered`);
		await command.handler("", ctx);
		sm.appendMessage(userMessage("question after the clear"));

		// pi hands the `context` handler the projection with the system prompt taken out; the handler
		// slices the two cleared turns away.
		const messages = sm.buildSessionProjection().messages.filter((message) => message.role !== "system");
		const contextResults = await pi.fire("context", { type: "context", messages }, ctx);
		const sliced = (contextResults[0] as ContextEventResult | undefined)?.messages ?? messages;
		expect(sliced.map((message) => ("content" in message ? message.content : undefined))).toEqual([
			"question after the clear",
		]);

		// The reminder is on the last message of the request, and the cleared turns are not back.
		const reminder = "Reminder: write the final answer and the body of `intent.md` in Japanese (Japan) / 日本語 (日本). Keep headings, field names, IDs, paths, commands, and code as the skills write them.";
		const systemResults = await pi.fire("context_with_system", fakeContextWithSystemEvent(sliced), ctx);
		const request = (systemResults[0] as ContextEventResult | undefined)?.messages ?? [];
		expect(request.map((message) => ("content" in message ? message.content : undefined))).toEqual([
			`question after the clear\n\n${reminder}`,
		]);

		// The session file is the branch the session already had: the reminder is request-only.
		const file = await Bun.file(sm.getSessionFile() ?? sessionFile).text();
		expect(file).not.toContain("Reminder:");
		expect(pi.errors).toEqual([]);
	});
});

// Two layers sit on the way to every tool call: the intent transcript's observation and the guard, the
// last registration. A host that refuses the subscription loses both and says so once each; the other
// thing worth holding is that a loaded extension stops a shell loop without the entry wiring knowing
// anything about the rules.
test("a host that refuses tool_call keeps the core and loses the two layers that watch every call", async () => {
	// The fake's `on` is an overloaded signature, so the forward goes through the prototype with the
	// loose signature this host is pretending not to have.
	class HostWithoutToolCall extends FakePi {
		override readonly on: ExtensionAPI["on"] = withoutEvent(this.handlers, "tool_call", "tool_call is gone");
	}

	const pi = new HostWithoutToolCall();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	expect(first.notices.filter((notice) => notice.includes("bash action guard"))).toHaveLength(1);
	expect(first.notices.filter((notice) => notice.includes("intent transcript"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

// spec "session-todo / 開閉キーは設定ファイル、環境変数、既定値の順に決まる": 読めない設定ファイル
// は設定の無い扱いになり、拡張の読み込みは失敗しない。
test("設定ファイルが無くても manage_todos とパネルが登録される", async () => {
	await withSettingsDir(undefined, async (pi) => {
		expect(toolNames(pi)).toContain(MANAGE_TODOS_TOOL_NAME);
		expect([...pi.shortcuts.keys()]).toEqual([DEFAULT_TODO_TOGGLE_KEY]);
		expect(await panelLines(pi)).toEqual(["○ #1 A1"]);
	});
});

test("設定ファイルが JSON として解釈できなくても manage_todos とパネルが登録される", async () => {
	await withSettingsDir("{ todo: ", async (pi) => {
		expect(toolNames(pi)).toContain(MANAGE_TODOS_TOOL_NAME);
		expect([...pi.shortcuts.keys()]).toEqual([DEFAULT_TODO_TOGGLE_KEY]);
		expect(await panelLines(pi)).toEqual(["○ #1 A1"]);
	});
});

test("設定ファイルの todo.toggleKey でショートカットが登録される", async () => {
	await withSettingsDir(JSON.stringify({ todo: { toggleKey: " Ctrl+Shift+K " } }), async (pi) => {
		expect([...pi.shortcuts.keys()]).toEqual(["ctrl+shift+k"]);
		expect(toolNames(pi)).toContain(MANAGE_TODOS_TOOL_NAME);
	});
});

// spec "session-todo / 開閉キーは設定ファイル、環境変数、既定値の順に決まる": 設定の変更は
// `/reload` で反映される。読み込みは拡張の読み込み時に 1 回だけなので、書き換えは factory を
// 呼び直すまで登録済みのキーを変えない。
test("設定ファイルの変更は再読み込みまで反映されない", async () => {
	await withSettingsDir(JSON.stringify({ todo: { toggleKey: "ctrl+shift+k" } }), async (first, agentDir) => {
		expect([...first.shortcuts.keys()]).toEqual(["ctrl+shift+k"]);

		await writeFile(join(agentDir, SETTINGS_FILE_NAME), JSON.stringify({ todo: { toggleKey: "alt+," } }), "utf-8");

		// 読み直さないランでは、書き換えたキーは登録されず古いキーのまま。
		expect([...first.shortcuts.keys()]).toEqual(["ctrl+shift+k"]);

		// `/reload` は拡張の factory を呼び直すため、そこで新しいキーが登録される。
		const second = new FakePi();
		expect(() => spiritsExtension(asExtensionApi(second))).not.toThrow();
		expect([...second.shortcuts.keys()]).toEqual(["alt+,"]);
	});
});

// spec `change-name-completion` / 補完の登録: a host that will not stack an autocomplete provider loses
// the `%` list, not the session. The refusal lands inside the `session_start` handlers every optional
// layer shares, so it has to cost its own layer alone and leave the next start untouched.
//
// This is the failure of the handler at start time. The failure of the subscription itself — the
// `optional()` wrapper around `registerChangeNameCompletion` — is the test below, which refuses the
// one `session_start` subscription the completion layer makes.
class HostWithoutCompletionSubscription extends FakePi {
	/**
	 * The completion's `session_start` handler is the only one whose source mentions
	 * `addAutocompleteProvider`, so this refuses that one subscription and lets every other
	 * registration through, the way a host whose subscription list lost the layer would.
	 */
	override readonly on: ExtensionAPI["on"] = ((event: string, handler: (evt: never, ctx: never) => unknown) => {
		if (event === "session_start" && String(handler).includes("addAutocompleteProvider")) {
			throw new Error("session_start is gone for the completion");
		}
		const record = hostEventRegistrar(this.handlers, this.unsubscribers) as unknown as (
			e: string,
			h: unknown,
		) => () => void;
		return record(event, handler);
	}) as ExtensionAPI["on"];
}

test("a host that refuses the completion subscription loses only that layer", async () => {
	const pi = new HostWithoutCompletionSubscription();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);
	// The ten other `session_start` subscriptions (header, degraded notice, the session cwd capture,
	// routing, the chunked apply loop — a start ends the orchestration it was mid-way through — commands,
	// TODO panel, verify save, the OpenSpec setup offer, and the `notes.md` compaction) landed; only the
	// completion's was refused.
	expect(pi.handlersFor("session_start")).toBe(10);

	const first = fakeCatalog();
	await pi.fire("session_start", { reason: "startup" }, first.ctx);
	await pi.fire("session_start", { reason: "resume" }, first.ctx);

	// The degraded notice names the completion alone, once, and no layer reported a handler error.
	expect(first.notices.filter((notice) => notice.includes("change name completion"))).toHaveLength(1);
	expect(pi.errors).toEqual([]);
});

test("a host that refuses an autocomplete provider loses the completion and keeps the session", async () => {
	const pi = new FakePi();
	expect(() => spiritsExtension(asExtensionApi(pi))).not.toThrow();
	expectCoreRegistered(pi);

	const refusal = new Error("this host has no autocomplete surface");
	const start = fakeCatalog();
	const ctx = {
		...start.ctx,
		ui: {
			...start.ctx.ui,
			addAutocompleteProvider: () => {
				throw refusal;
			},
		},
	};
	await pi.fire("session_start", { reason: "startup" }, ctx);

	// The completion is the only handler that failed, and the start itself still ran to its last
	// subscription: the degraded-feature notice handler is registered after every optional layer.
	expect(pi.errors).toEqual([refusal]);

	const next = fakeCatalog();
	await pi.fire("session_start", { reason: "resume" }, next.ctx);
	expect(pi.errors).toHaveLength(1);
});

test("a loaded bash action guard stops a shell loop", async () => {
	process.env[ENV_ACTION_GUARD] = "enforce";
	try {
		const pi = new FakePi();
		spiritsExtension(asExtensionApi(pi));
		const handlers = pi.handlers.get("tool_call") ?? [];
		expect(handlers.length).toBeGreaterThan(0);

		const results = await Promise.all(
			handlers.map((handler) =>
				handler({ type: "tool_call", toolCallId: "call-1", toolName: "bash", input: { command: "for f in *; do wc -l \"$f\"; done" } }, makeToolContext({ cwd: process.cwd() })),
			),
		);
		expect(results.filter((result) => (result as { block?: boolean })?.block)).toHaveLength(1);
	} finally {
		delete process.env[ENV_ACTION_GUARD];
	}
});
