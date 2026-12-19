/**
 * The host API names spirits uses, taken from the published host packages.
 *
 * The published `@earendil-works/pi-coding-agent` exports its own interfaces (`ExtensionAPI`,
 * `ExtensionContext`, `ToolDefinition`, ...) but not the names of the values those interfaces carry:
 * a model handle, a thinking level, the model catalog, the session reader, a tool-call outcome.
 * Spirits names those here by reading them back out of the exported interfaces, so a host change is
 * a `tsc` error on the member spirits actually calls, not a drift between the host and a
 * hand-written copy. Nothing in this file restates a host member, which is what makes it not a type
 * mirror: delete the host package and nothing here can keep working, so nothing here can go stale.
 *
 * The TUI-side names come from `@earendil-works/pi-tui`, whose package root is a published entry
 * point. Spirits imports no host subpath and declares no ambient module (see the
 * `architecture-conventions` specification and `docs/architecture/convention-registry.md`).
 */

import type {
	AgentBeforeSettleEvent,
	ContextEvent,
	ExtensionAPI,
	ExtensionContext,
	ExtensionToolContext,
	InputEvent,
	RegisteredCommand,
	SessionStartEvent,
	SlashCommandInfo,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";


/** A model handle, as the host reports it on a context and accepts in `setModel()`. */
export type PiModel = NonNullable<ExtensionContext["model"]>;

/** A thinking level, as the host reports it for a session. */
export type ThinkingLevel = ReturnType<ExtensionAPI["getThinkingLevel"]>;

/** The run mode the host reports on every context. */
export type ExtensionMode = ExtensionContext["mode"];

/** The model catalog a router resolves its targets against. */
export type ExtensionModelRegistry = ExtensionContext["modelRegistry"];

/**
 * The part of a context a child-model resolution reads: the catalog, the session branch, and the
 * session's thinking level.
 *
 * The resolution runs both for an `rlm` call, which receives an `ExtensionToolContext`, and for a
 * `session_start` handler, which receives an `ExtensionContext` and therefore has no `executeTool()`.
 * Naming only the three members the resolution actually reads is what lets one resolver serve both meet
 * points while each keeps the host's own member types
 * (design D1 of add-notes-compaction).
 */
export type ChildModelContext = Pick<ExtensionContext, "modelRegistry" | "sessionManager" | "thinkingLevel">;

/**
 * One model the session has in scope, as the host reports that scope on `ctx.scopedModels`.
 *
 * The scope comes from `--models` / `enabledModels` and is what pi's `/model` and its model selector
 * will accept, so it is also what tells an extension whether a model it names is reachable here.
 */
export type ScopedModel = ExtensionContext["scopedModels"][number];

/** The session reader spirits walks for its own entries and for the last answered model. */
export type ReadonlySessionManager = ExtensionContext["sessionManager"];

/**
 * One entry of the session branch a session reader hands an extension.
 *
 * Spirits reads its own `spirits_step` and verification records back off the branch, newest first, so
 * this is the row type every one of those readers walks.
 */
export type SessionEntry = ReturnType<ReadonlySessionManager["getBranch"]>[number];

/**
 * The host's verdict on the run it is about to settle, read off the boundary event that carries it.
 *
 * The host derives it from the final assistant message's `stopReason` (`agent-session.js`'s
 * `_lastActivityOutcome`), which is why a run the user stopped says `aborted` and a run whose provider
 * retries were exhausted says `error` even though `agent_settled` still reports `aborted: false`.
 */
export type AgentActivityOutcome = AgentBeforeSettleEvent["outcome"];

/**
 * Where an input line came from, read off the `input` event that carries it.
 *
 * The word spirits compares against is {@link INPUT_SOURCE_EXTENSION}; the annotation there is what
 * ties this union to the value (`align-fixed-value-constants` design D3).
 */
export type InputSource = InputEvent["source"];

/**
 * What supplied a slash command, read off `SlashCommandInfo` — the row `getCommands()` reports.
 *
 * It spells `extension` for the same word `InputSource` spells, but for a different fact: who
 * supplied a command, not who typed a line. The two unions never merge (design D3).
 */
export type SlashCommandSource = SlashCommandInfo["source"];

/** Why a session started: what tells a reload from a conversation that never had the verification. */
export type SessionStartReason = SessionStartEvent["reason"];

/** One message of the transcript a `context` event hands an extension. */
export type AgentMessage = ContextEvent["messages"][number];

/** A message the user wrote: the same union read at one role. The host lists the union, not the roles. */
export type UserMessage = Extract<AgentMessage, { role: "user" }>;

/** A message the model answered with, read the same way. */
export type AssistantMessage = Extract<AgentMessage, { role: "assistant" }>;

/** A tool a tool context can call, as the host reports it on the context. */
export type CallableToolInfo = ExtensionToolContext["tools"][number];

/** What a nested tool call came back as, success or failure. */
export type AgentToolCallOutcome = Awaited<ReturnType<ExtensionToolContext["executeTool"]>>;

/** The structured payload a tool result may carry, which spirits passes through its own tools. */
export type JsonValue = NonNullable<AgentToolCallOutcome["result"]["structuredContent"]>;

/** The options object `registerCommand()` takes, before pi adds the name and the source info. */
export type RegisteredCommandOptions = Omit<RegisteredCommand, "name" | "sourceInfo">;

/**
 * One tool definition, erased of its parameter schema and its details type.
 *
 * The host lists erased definitions wherever several tools travel together — `createAgentSession()`'s
 * `customTools`, and nothing in spirits registers a tool through a list — so a definition built with
 * a concrete schema cannot be *stored* in one of those lists: the erased form declares
 * `renderCall` and `prepareArguments` over `Static<TSchema>`, which a concrete schema's own argument
 * type does not accept in reverse. Passing a definition straight to the host's generic
 * `registerTool()` needs no widening. This is the one place that widens, and the only reason it may:
 * the value is already a definition the host accepts, and no list of them survives into a call.
 */
export type AnyToolDefinition = ToolDefinition;

/**
 * A definition built for one schema that also fits the lists above.
 *
 * `defineTool()`, the host's own identity helper for this purpose, returns a definition together with
 * its erased form, so a tool built through it needs no widening to travel as one.
 */
export type BuiltTool<TParams extends TSchema, TDetails> = ToolDefinition<TParams, TDetails> & AnyToolDefinition;

export type { AutocompleteItem, Component, KeyId, TUI } from "@earendil-works/pi-tui";
import type { KeyId } from "@earendil-works/pi-tui";

/**
 * The single place a configured key string becomes pi's `KeyId`.
 *
 * `KeyId` is pi-tui's closed union of the key names it knows, with modifier permutations. A settings
 * file may name a key outside that list, and pi accepts it at runtime: the host lowercases the key it
 * is given and never checks it against the union, which is what lets a user bind a key pi-tui's type
 * cannot name. Spirits therefore keeps the configured value as a string and widens it only here, at
 * the hand-off to `registerShortcut`, so the widening has one named location instead of a cast at
 * every call site.
 */
export function hostKeyId(key: string): KeyId {
	return key as KeyId;
}
