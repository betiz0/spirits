/**
 * End-to-end measurement for the verification report saving (task 7.1 of
 * `enforce-verification-report-saving`).
 *
 * It launches the managed Pi (a staged fixture set around the just-built bundle, in an isolated
 * HOME) over RPC with `fixtures/verify-report-probe.ts` and the local fake provider, in a work
 * directory that holds a minimal openspec project (`changes/alpha` and `changes/beta`), and measures
 * the claims below. Each claim names the verdict keys that judge it, so a reader of the evidence can
 * tie a `true` back to a requirement: those 16 keys are the whole verdict set, beside the `all-holds`
 * aggregate.
 *
 * 1. the save tool is declared to the model **only while a verifying step is open** (the probe's
 *    per-run `getActiveTools()` and system-prompt reads) — `tool-declared-during-verify`,
 *    `tool-hidden-in-plain-run`, `tool-visible-in-answer-run`,
 * 2. a tool call saves the report under the change directory with the body it was given, whole, and
 *    the saved body is observed on the RPC/JSON display path: the `tool_execution_end` tool result
 *    event carries the body and the destination — `report-saved-whole-under-change`,
 *    `saved-body-on-tool-result-event`. In the interactive TUI the tool result line stays the host's
 *    default ten-line preview (spirits adds no `renderResult`) and the whole saved body reaches the
 *    screen as the run-end report block — the session entry `verify/transcript.ts` appends from the
 *    saved file — and `print` mode saves only; both are mode-split notes recorded beside the verdicts,
 *    because this runner measures the RPC stream.
 * 3. a settle with the target still un-pinned asks for nothing (no provider request carries the
 *    nudge text before the answer run) — `pending-settle-demanded-nothing`,
 * 4. after the user's answer pins the target, an unsaved settle adds exactly **one** continuation
 *    request, and that request carries the nudge message — `nudge-continued-exactly-once`,
 * 5. a later input naming the **other** listed change does not move the pinned destination: the
 *    next save is still alpha's, as the next number, and beta holds no report (d-verify1 C-1) —
 *    `later-change-name-did-not-move-target`,
 * 6. a verification opened with `--store <id>` reads its name list, its pin, and its save from that
 *    one store (d-verify3 C-1): a change only the **local** root has stays un-pinned and its save is
 *    refused, and the store's own change pins and saves into the store's change directory. The store
 *    is a real registered one — `openspec store setup` into this runner's isolated HOME, whose
 *    registry is the one the session's own openspec calls resolve against —
 *    `store-change-saved-into-the-store`, `store-listing-ignored-the-local-change`,
 *    `store-bait-save-was-refused`, and
 * 7. the verify prompt really comes from a **replaced** template body (task 7.1, d-verify3 W-1): the
 *    request that opens the first verification carries the replacement body with its expanded
 *    arguments, and that same run's unsaved settle buys exactly one nudge —
 *    `regenerated-template-expanded-and-nudged-once-in-same-run`. The count of requests taken at that
 *    settle splits the run from every later stage, so neither an earlier stage nor a later nudge can
 *    stand in for the two turns this judges.
 * 8. a nameless `--store` verification auto-selects the store's single change without a confirmation
 *    round, displays the choice on the wire **exactly once** (counted inside the stage's own record
 *    window, and the phrase said by a later stage is checked as its own zero — d-verify1 W-1,
 *    d-verify2 W-1), and saves under it as the next number
 *    (`auto-select-no-name-saved-the-store-change`, `auto-select-notice-once-on-the-wire`,
 *    `no-auto-select-notice-after-the-auto-select-stage`).
 * 9. a nameless verification in a root that holds two changes chooses nothing: the candidates are
 *    said once on the wire and the run that ends with no target writes no report
 *    (`candidates-notice-once-and-nothing-saved`). Which change the model then asks about is the
 *    model's own behavior and is not measured here; the product's half — say the candidates, pin
 *    nothing, write nothing — is.
 * 10. the deep verification's own route (always-save-deep-verify-report task 5.1, extended by design
 *     Decision 15). A deep verification whose run answers in text and never saves has its report written
 *     by spirits at the settle, byte for byte the answer, its destination said once on the wire, and that
 *     run buys no nudge (`deep-auto-save-wrote-the-answer`, `deep-auto-save-bought-no-nudge`). A **plain**
 *     input in the same verification, after that deep step closed at its settle, still finds the tool
 *     declared to its run and still saves through it as the deep series' next number
 *     (`tool-still-declared-after-the-step-closed`, `save-worked-after-the-step-closed`). A deep
 *     verification whose model saves into a change directory the stage has made read-only has the body it
 *     refused filed **outside** the change, under the agent directory's per-change fallback directory, said once with that path and with
 *     nothing written into the change and no nudge bought (`failed-explicit-save-filed-its-body-outside-
 *     the-change`, `failed-explicit-save-announced-where-it-went`, `failed-explicit-save-wrote-nothing-
 *     into-the-change`, `failed-explicit-save-bought-no-nudge`). A deep run stopped **after** its answer
 *     streamed files that answer and says it came from an interrupted run
 *     (`interrupted-run-wrote-its-answer`, `interrupted-run-said-it-was-stopped`); the probe's event counts
 *     around that one run are the host fact that route rests on — it reaches `agent_end` and
 *     `agent_settled(aborted)` and reaches **no** `agent_before_settle`, so the interrupted run needs the
 *     abort boundary rather than the settle one
 *     (`interrupted-run-reached-agent-end-but-no-settle-boundary`, `interrupt-was-observed-as-aborted`).
 *
 * Usage:
 *   bun scripts/managed-pi-compat/verify-report.ts \
 *     --inputs <dir written by build-managed-pi-inputs.ts> --out <evidence.json> [--keep]
 */

import { chmodSync, readFileSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	MANAGED_PI_EXTENSION_ASSET_NAME,
	OPENSPEC_CLI_NAME,
	OPENSPEC_PROPOSAL_FILE_NAME,
	OPENSPEC_ROOT_DIRECTORY_NAME,
	ROUTING_MODEL_ID,
	ROUTING_PROVIDER_ID,
	SETTINGS_FILE_NAME,
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_REPORT_AUTO_SAVE_PREFIX,
	VERIFY_REPORT_FALLBACK_DIR_NAME,
	VERIFY_REPORT_NUDGE_MESSAGE,
	VERIFY_REPORT_UNPINNED_REASON,
} from "../../packages/spirits/src/constants.ts";
import { computeManagedEnv } from "../../packages/spirits/src/managed-pi/environment.ts";
import { managedRoot, readCurrentSet } from "../../packages/spirits/src/managed-pi/layout.ts";
import { sha256Hex } from "../../packages/spirits/src/managed-pi/overlay.ts";
import { type FakeProviderRequest, type FakeReply, startFakeProvider } from "./fake-provider.ts";
import { stagedLaunchCommand, stageFixtureBundle } from "./fixture-bundle.ts";
import type { RpcRecord, RpcRequest, RpcStep } from "./rpc.ts";
import { runStagedRpcProbe } from "./rpc.ts";
import { createCompatRunner } from "./runner.ts";

const FAKE_PROVIDER_ENV = "MANAGED_PI_COMPAT_FAKE_PROVIDER_URL";
const PROBE_ENV = "MANAGED_PI_COMPAT_VERIFY_REPORT";
const COMPAT_PROVIDER = "compat-fake";
const FAKE_MODEL_ID = "fake-model";
const RPC_TIMEOUT_MS = 60_000;

/** Only the replacement template supplies this text; only the RPC command supplies the arguments. */
const REGENERATED_BODY = "Review the proposal and describe any remaining work:";
const REGENERATED_ARGS = "alpha VERIFY-REPORT-REGENERATED";

/** The first save input: the fake model answers it with the save tool call. */
const SAVE_MARKER = "VERIFY-REPORT-SAVE-ME";
/** The body the fake model passes to the save tool; the file must hold it byte for byte. */
const SAVED_BODY = "# Verification of alpha\n\n- findings: none\n- verdict: PASS\n\nVERIFY-REPORT-SAVED-BODY";
/** The verify input asked with no resolvable change name: the settle must stay pending. */
const ASK_MARKER = "VERIFY-REPORT-ASK-ME";
/** The second save request, after a later input named the other change (the C-1 measurement). */
const SAVE2_MARKER = "VERIFY-REPORT-SAVE2-ME";
/** The store the last two verifications name with `--store`, staged into the runner's isolated HOME. */
const STORE_ID = "vs1";
/** The store-only change: it exists inside the store and nowhere in the local root. */
const STORE_CHANGE = "gamma";
/** A store verification opened on a change the **local** root has and the store does not. */
const STORE_BAIT_MARKER = "VERIFY-REPORT-STORE-BAIT-ME";
/** A store verification opened on the store's own change. */
const STORE_PIN_MARKER = "VERIFY-REPORT-STORE-PIN-ME";
/** The save request asked inside a store verification (refused in the bait, saved in the pin). */
const STORE_SAVE_MARKER = "VERIFY-REPORT-STORE-SAVE-ME";
/** The store report's body, distinct so a mix-up between the two verifications is visible. */
const STORE_SAVED_BODY = "# Verification of gamma\n\n- store: vs1\n- verdict: PASS\n";
/** The body the auto-selected nameless store verification saves; its file must hold it byte for byte. */
const AUTO_SAVED_BODY = "# Verification of gamma (auto-selected)\n\n- verdict: PASS\n";
/**
 * The deep verification's own markers (always-save-deep-verify-report task 5.1).
 *
 * `DEEP_AUTO_MARKER` opens a deep verification whose run answers in text and never calls the save tool:
 * the auto-save is what has to put `d-verify1.md` on disk, byte for byte the answer.
 * `DEEP_SAVE2_MARKER` is a **plain** input in the same verification, after that deep step closed at its
 * settle: the save tool must still be declared and still write, as `d-verify2.md`.
 * `DEEP_ABORT_MARKER` opens a deep verification that is interrupted while its answer is still arriving:
 * nothing may be written from it, and the probe's counts say whether the host reached `agent_end` and
 * `agent_before_settle` at all on that run.
 */
const DEEP_AUTO_MARKER = "VERIFY-REPORT-DEEP-AUTO-ME";
const DEEP_SAVE2_MARKER = "VERIFY-REPORT-DEEP-SAVE2-ME";
const DEEP_ABORT_MARKER = "VERIFY-REPORT-DEEP-ABORT-ME";
/**
 * `DEEP_CONTINUE_MARKER` is the plain input that continues the interrupted verification: it starts no
 * workflow, its deep step closed several runs ago, and the window is marked as waiting for it
 * (d-verify2 W-1). Its answer must reach the disk as the deep series' next number.
 */
const DEEP_CONTINUE_MARKER = "VERIFY-REPORT-DEEP-CONTINUE-ME";
/**
 * `DEEP_ERROR_MARKER` opens a deep verification whose answer streams and then whose response **dies**: the
 * host retries, exhausts, and ends the run with its own `error` outcome while `agent_settled` still reports
 * `aborted: false` (d-verify3 W-2, design Decision 17). `DEEP_ERROR_CONTINUE_MARKER` is the plain input that
 * continues it, which is the report the old rule lost.
 */
const DEEP_ERROR_MARKER = "VERIFY-REPORT-DEEP-ERROR-ME";
const DEEP_ERROR_CONTINUE_MARKER = "VERIFY-REPORT-DEEP-ERROR-CONTINUE-ME";
const DEEP_ERROR_VERSION_BODY =
	"# Deep verification of alpha\n\n- verdict: unknown (the retries failed)\n\nVERIFY-REPORT-DEEP-ERROR-VERSION\n";
const DEEP_ERROR_CONTINUED_BODY =
	"# Deep verification of alpha\n\n- verdict: PASS (completed after the error)\n\nVERIFY-REPORT-DEEP-ERROR-CONTINUED-BODY\n";
/** How long the answer stays on the wire before the response dies. */
const DEEP_ERROR_DIE_MS = 200;
const DEEP_CONTINUED_BODY =
	"# Deep verification of alpha\n\n- verdict: PASS (continued)\n\nVERIFY-REPORT-DEEP-CONTINUED-BODY\n";
/**
 * `DEEP_FAIL_MARKER` opens a deep verification whose model saves, and the change directory is held
 * read-only for that stage (design Decision 15): the explicit save fails, and the refused body is what
 * the fallback has to file outside the change. The change is `beta`, which no other stage writes.
 */
const DEEP_FAIL_MARKER = "VERIFY-REPORT-DEEP-FAIL-ME";
const DEEP_FAILED_BODY = "# Deep verification of beta\n\n- verdict: FAIL\n\nVERIFY-REPORT-DEEP-REFUSED-BODY\n";
/** The answer a stopped run leaves behind: streamed, then the session is aborted inside the stall. */
const DEEP_PARTIAL_ANSWER =
	"# Deep verification of alpha\n\n- verdict: unknown (stopped)\n\nVERIFY-REPORT-DEEP-PARTIAL-ANSWER\n";
/** The deep run's answer, which the auto-save must write unannotated. */
const DEEP_AUTO_ANSWER = "# Deep verification of alpha\n\n- verdict: PASS\n\nVERIFY-REPORT-DEEP-AUTO-ANSWER\n";
/** The body the later plain input saves through the still-callable tool. */
const DEEP_SAVED_BODY =
	"# Deep verification of alpha (later run)\n\n- verdict: PASS\n\nVERIFY-REPORT-DEEP-SAVED-BODY\n";
/** How long the stopped run stays open **after** its answer streamed, so the abort lands inside it. */
const DEEP_ABORT_DELAY_MS = 8_000;

interface CliOptions {
	inputs: string;
	out: string;
	keep: boolean;
}

function parseArgs(args: readonly string[]): CliOptions {
	const options: Partial<CliOptions> = { keep: false };
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "--inputs") options.inputs = args[++index];
		else if (arg === "--out") options.out = args[++index];
		else if (arg === "--keep") options.keep = true;
		else throw new Error(`Unknown argument: ${arg}`);
	}
	if (!options.inputs || !options.out) {
		throw new Error(
			"Usage: bun scripts/managed-pi-compat/verify-report.ts --inputs <build-output-dir> --out <evidence.json> [--keep]",
		);
	}
	return options as CliOptions;
}

/**
 * Register a store and put one change in it, the way a person with a second OpenSpec store would.
 *
 * The registration runs with this runner's own environment, so the registry entry the CLI writes
 * (`$XDG_DATA_HOME/openspec/stores/registry.yaml`) is the entry the session's own openspec calls
 * resolve against — the same route `--store <id>` takes in the product.
 */
async function stageStore(options: {
	env: Record<string, string | undefined>;
	cwd: string;
	root: string;
}): Promise<{ storeRoot: string; changeRoot: string }> {
	await mkdir(options.root, { recursive: true });
	const setup = Bun.spawn({
		cmd: [OPENSPEC_CLI_NAME, "store", "setup", STORE_ID, "--path", options.root, "--no-init-git", "--json"],
		cwd: options.cwd,
		env: options.env,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdout = await new Response(setup.stdout).text();
	const stderr = await new Response(setup.stderr).text();
	const code = await setup.exited;
	if (code !== 0) throw new Error(`openspec store setup exited ${code}: ${(stderr || stdout).trim()}`);
	const changeRoot = join(options.root, OPENSPEC_ROOT_DIRECTORY_NAME, "changes", STORE_CHANGE);
	await mkdir(changeRoot, { recursive: true });
	await writeFile(
		join(changeRoot, OPENSPEC_PROPOSAL_FILE_NAME),
		`---\nname: ${STORE_CHANGE}\ndescription: store-only change\n---\n\n# ${STORE_CHANGE}\n`,
	);
	return { storeRoot: options.root, changeRoot };
}

interface ProbeEvidence {
	mode: string;
	runs: Array<{ prompt: string; messageType: string; activeTools: string[]; promptHasTool: boolean }>;
	/** The host's own verdict per `agent_before_settle`, beside the boundary facts (design Decision 17). */
	settles: Array<{ entries: number; canContinue: boolean; outcome: string }>;
	settled: Array<{ aborted: boolean }>;
	/** `lastStopReason` is the fact the host reads that verdict from, recorded as the run left it. */
	ends: Array<{ messages: number; lastRole: string; lastTextChars: number; lastStopReason: string }>;
}

async function readProbe(path: string): Promise<ProbeEvidence> {
	const file = Bun.file(path);
	if (!(await file.exists())) return { mode: "", runs: [], settles: [], settled: [], ends: [] };
	return JSON.parse(await file.text()) as ProbeEvidence;
}

/**
 * The same read from inside a stage's `waitFor`, which is synchronous.
 *
 * A stage boundary is the only moment the driver can take the probe's event counts *before* the run it
 * is about to start adds its own, which is what turns the probe's arrays into per-run counts.
 */
function readProbeCounts(path: string): { runs: number; ends: number; settles: number; settled: number } {
	try {
		const evidence = JSON.parse(readFileSync(path, "utf8")) as ProbeEvidence;
		return {
			runs: evidence.runs.length,
			ends: evidence.ends.length,
			settles: evidence.settles.length,
			settled: evidence.settled.length,
		};
	} catch {
		return { runs: 0, ends: 0, settles: 0, settled: 0 };
	}
}

/**
 * The plain text of a wire message's content: a string, or the joined text blocks of an array.
 *
 * pi sends user and assistant content as content-block arrays, so `String(content)` would read
 * "[object Object]" and no needle would ever match. Read as text, the newlines are the real ones —
 * `JSON.stringify` would escape them and lose matches the other way.
 */
function textOfContent(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) {
		return content
			.map((block) =>
				typeof block === "object" && block !== null ? String((block as { text?: unknown }).text ?? "") : "",
			)
			.join("\n");
	}
	return "";
}

/** True when an assistant message's text content carries `needle`. */
function assistantEchoes(request: FakeProviderRequest, needle: string): boolean {
	const messages = (request.body as { messages?: Array<{ role?: string; content?: unknown }> })?.messages ?? [];
	return messages.some((message) => message.role === "assistant" && textOfContent(message.content).includes(needle));
}

/** The plain text of a `tool_execution_end` record's result content blocks. */
function resultTextOf(record: RpcRecord): string {
	const result = record.result as { content?: Array<{ text?: unknown }> } | undefined;
	if (!Array.isArray(result?.content)) return "";
	return result.content
		.map((block) => (typeof block === "object" && block !== null ? String(block.text ?? "") : ""))
		.join("\n");
}

/**
 * The extension notices the wire carried inside one stage's record window.
 *
 * Counted from the stage instead of over the whole run (d-verify1 W-1): a one-time display is a
 * claim about a count, and `.some()` over every stage's records is true for a notice said twice.
 * `until` closes the window at the next stage's boundary (d-verify2 W-1), so a notice a later stage
 * wrongly says is measured there instead of passing for this stage's display.
 */
function noticesFrom(records: readonly RpcRecord[], since: number, until = records.length): string[] {
	return records
		.slice(since, until)
		.filter((record) => record.type === "extension_ui_request" && record.method === "notify")
		.map((record) => String(record.message ?? ""));
}

/** True when the record is the RPC-JSON display path carrying `needle` at `path`. */
function saveEventCarries(records: readonly RpcRecord[], needle: string, path: string): boolean {
	return records.some(
		(record) =>
			record.type === "tool_execution_end" &&
			record.toolName === TOOL_NAME_VERIFY_REPORT_SAVE &&
			resultTextOf(record).includes(needle) &&
			(record.result as { details?: { path?: unknown } } | undefined)?.details?.path === path,
	);
}

function promptRequest(id: string, message: string): RpcRequest {
	return { id, type: "prompt", message };
}

function settledSince(records: readonly RpcRecord[], since: number): boolean {
	return records.slice(since).some((record) => record.type === "agent_settled");
}

function respondedTo(id: string): (records: readonly RpcRecord[], since: number) => boolean {
	return (records, since) => records.slice(since).some((record) => record.type === "response" && record.id === id);
}

function promptStep(id: string, message: string): RpcStep {
	return { requests: [promptRequest(id, message)], waitFor: settledSince, timeoutMs: RPC_TIMEOUT_MS };
}

/** True when the request body carries `needle`. */
function carries(request: FakeProviderRequest, needle: string): boolean {
	return JSON.stringify(request.body ?? "").includes(needle);
}

/**
 * The plain text of the last user message in a request body.
 *
 * The conversation grows, so "which user line is this request answering" is only decidable from the
 * newest user message: the nudge continuation of the ask run still carries the ask text, and only
 * the pinned answer adds a user line that is exactly the change name. Read as plain text: the nudge
 * message interpolates the change name, so a substring match over a JSON blob could not tell the
 * two apart.
 */
function lastUserText(request: FakeProviderRequest): string {
	const messages = (request.body as { messages?: Array<{ role?: string; content?: unknown }> })?.messages ?? [];
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const message = messages[index];
		if (message?.role === "user") return textOfContent(message.content);
	}
	return "";
}

async function main(): Promise<number> {
	const cli = parseArgs(process.argv.slice(2));
	const bundlePath = join(cli.inputs, MANAGED_PI_EXTENSION_ASSET_NAME);
	if (!(await Bun.file(bundlePath).exists())) throw new Error(`bundle not found: ${bundlePath}`);
	const bundleSha256 = sha256Hex(new Uint8Array(await Bun.file(bundlePath).arrayBuffer()));

	const provider = startFakeProvider(
		{ name: "noop", arguments: {} },
		{
			reply: (body): FakeReply => {
				const messages = ((body as { messages?: Array<{ role?: string; content?: unknown }> })?.messages ??
					[]) as Array<{ role?: string; content?: unknown }>;
				// A save request is the marker in the **newest user message** with no tool result after
				// it: the conversation of the second save still carries the first save's tool result, so
				// matching the whole body would keep answering the old request — and the nudge
				// continuation must not answer with a second save either (its newest user line is the nudge).
				let lastUser = -1;
				for (let index = messages.length - 1; index >= 0; index -= 1) {
					if (messages[index]?.role === "user") {
						lastUser = index;
						break;
					}
				}
				const newestUserText = lastUser === -1 ? "" : textOfContent(messages[lastUser]?.content);
				const toolResultAfterUser = messages.slice(lastUser + 1).some((message) => message.role === "tool");
				if (!toolResultAfterUser && newestUserText.includes(STORE_SAVE_MARKER)) {
					return {
						kind: "tool-call",
						toolCall: { name: TOOL_NAME_VERIFY_REPORT_SAVE, arguments: { body: STORE_SAVED_BODY } },
					};
				}
				const wantsSave =
					!toolResultAfterUser && (newestUserText.includes(SAVE_MARKER) || newestUserText.includes(SAVE2_MARKER));
				if (wantsSave) {
					return {
						kind: "tool-call",
						toolCall: { name: TOOL_NAME_VERIFY_REPORT_SAVE, arguments: { body: SAVED_BODY } },
					};
				}
				// The nameless store verification carries no marker: the model answers it like any
				// verify run, and the save call measures the product's auto-select, not a marker match.
				if (!toolResultAfterUser && newestUserText.includes(`--store ${STORE_ID}`)) {
					return {
						kind: "tool-call",
						toolCall: { name: TOOL_NAME_VERIFY_REPORT_SAVE, arguments: { body: AUTO_SAVED_BODY } },
					};
				}
				// The deep verification's answer, which spirits is expected to save by itself: a text answer
				// and no save call, so the file can only come from the auto-save.
				if (!toolResultAfterUser && newestUserText.includes(DEEP_AUTO_MARKER)) {
					return { kind: "text", text: DEEP_AUTO_ANSWER };
				}
				// The later plain input: the save tool must still be callable after the deep step closed.
				if (!toolResultAfterUser && newestUserText.includes(DEEP_SAVE2_MARKER)) {
					return {
						kind: "tool-call",
						toolCall: { name: TOOL_NAME_VERIFY_REPORT_SAVE, arguments: { body: DEEP_SAVED_BODY } },
					};
				}
				// The deep verification whose model saves into a change directory the stage has made
				// read-only: the call below is the save that fails, and its refused body is what the
				// auto-save has to file outside the change.
				if (!toolResultAfterUser && newestUserText.includes(DEEP_FAIL_MARKER)) {
					return {
						kind: "tool-call",
						toolCall: { name: TOOL_NAME_VERIFY_REPORT_SAVE, arguments: { body: DEEP_FAILED_BODY } },
					};
				}
				// The deep run that gets interrupted: its answer is streamed first, then the response is held
				// open so the abort lands on a run that already produced its text.
				// The continuation of the stopped verification: a text answer, no save call, so the only
				// route to a file is the auto-save's waiting mark.
				if (!toolResultAfterUser && newestUserText.includes(DEEP_CONTINUE_MARKER)) {
					return { kind: "text", text: DEEP_CONTINUED_BODY };
				}
				// The deep run whose response dies after its answer: every attempt of the retry chain gets the
				// same dying reply, so the run ends on the host's error outcome with its version streamed.
				if (!toolResultAfterUser && newestUserText.includes(DEEP_ERROR_MARKER)) {
					return { kind: "text", text: DEEP_ERROR_VERSION_BODY, dieAfterMs: DEEP_ERROR_DIE_MS };
				}
				if (!toolResultAfterUser && newestUserText.includes(DEEP_ERROR_CONTINUE_MARKER)) {
					return { kind: "text", text: DEEP_ERROR_CONTINUED_BODY };
				}
				if (!toolResultAfterUser && newestUserText.includes(DEEP_ABORT_MARKER)) {
					return { kind: "text", text: DEEP_PARTIAL_ANSWER, stallMs: DEEP_ABORT_DELAY_MS };
				}
				// The model does not re-output the report body: the screen report is the saved body the
				// tool result carries, so the text answer stays free of it.
				if (messages.some((message) => message.role === "tool")) return { kind: "text", text: "report complete" };
				return { kind: "text", text: "verify-report probe answer ok" };
			},
		},
	);

	const runner = await createCompatRunner({});
	const artifactRoot = managedRoot();
	const setId = await readCurrentSet(artifactRoot);
	if (!setId) {
		await runner.cleanup();
		provider.stop();
		throw new Error(
			`no installed managed set under ${artifactRoot}; the fixture route needs one for the Pi artifact`,
		);
	}
	const staged = await stageFixtureBundle({
		artifactRoot,
		setId,
		bundle: bundlePath,
		workRoot: runner.workRoot,
	});

	// A minimal openspec project in the session's cwd: two changes with proposals are enough for
	// `openspec list --json` and `openspec status --change <name> --json` to answer. The second one
	// is the bait for the C-1 measurement: an input naming it while alpha is pinned.
	const changeDirs: Record<string, string> = {};
	for (const name of ["alpha", "beta"]) {
		const dir = join(runner.workRoot, OPENSPEC_ROOT_DIRECTORY_NAME, "changes", name);
		await mkdir(dir, { recursive: true });
		await writeFile(
			join(dir, OPENSPEC_PROPOSAL_FILE_NAME),
			`---\nname: ${name}\ndescription: probe change\n---\n\n# ${name}\n`,
		);
		changeDirs[name] = dir;
	}
	// The verify prompt template, so `/opsx-verify <args>` is a command pi really expands.
	await mkdir(join(runner.agentDir, "prompts"), { recursive: true });
	await writeFile(
		join(runner.agentDir, "prompts", "opsx-verify.md"),
		`---\ndescription: replacement verify template\n---\n${REGENERATED_BODY} $ARGUMENTS\n`,
	);
	await writeFile(
		join(runner.agentDir, "prompts", "probe-close.md"),
		"---\ndescription: probe closer template\n---\nLeave the workflow. $ARGUMENTS\n",
	);

	const evidenceFile = join(runner.workRoot, "verify-report-probe.json");
	// The realistic configuration: the session selects the routing model, so a step's run really
	// resolves (`requestResolved`) and a continuing step survives the clarification answer. On a
	// physical model the routing rule "a step that never resolved a request is over before the next
	// input" applies, which is recorded as a limitation beside this evidence.
	await writeFile(
		join(runner.agentDir, SETTINGS_FILE_NAME),
		`${JSON.stringify({ defaultProvider: COMPAT_PROVIDER, defaultModel: FAKE_MODEL_ID }, null, "\t")}\n`,
	);
	const env = computeManagedEnv({
		env: runner.env({
			ANTHROPIC_API_KEY: "verify-report-fake-key",
			[FAKE_PROVIDER_ENV]: provider.baseUrl,
			[PROBE_ENV]: evidenceFile,
		}),
		agentDir: runner.agentDir,
		packageDir: staged.set.packageDir,
	}) as Record<string, string | undefined>;

	// The store the last two verifications name: registered into the same isolated HOME the session
	// runs with, so the session's own `openspec` calls resolve `--store vs1` against it (d-verify3 C-1).
	const store = await stageStore({
		env: runner.env(),
		cwd: runner.workRoot,
		root: join(runner.workRoot, `store-${STORE_ID}`),
	});

	// Capture the wire boundary at agent_settled, before the next RPC prompt is sent. A later
	// request carrying this prompt or its nudge in conversation history is not evidence for this run.
	let regeneratedRequestCount = 0;
	// The record index where the two nameless verifications started (d-verify1 W-1). A display is
	// counted from its own stage's boundary, so a notice repeated by another stage — or twice by the
	// same one — cannot pass for the one-time display these two stages measure.
	let autoSelectSince = Number.MAX_SAFE_INTEGER;
	let candidatesSince = Number.MAX_SAFE_INTEGER;
	// The deep verification's own window (task 5.1): the provider's request count when its run settled,
	// to count nudges inside that run, and the probe's event counts before the interrupted run starts, to
	// count the events that run itself produced.
	let deepAutoRequestCount = 0;
	let deepAutoStartRequests = 0;
	let beforeAbortCounts = { runs: 0, ends: 0, settles: 0, settled: 0 };
	let afterAbortCounts = { runs: 0, ends: 0, settles: 0, settled: 0 };
	let deepAutoSince = Number.MAX_SAFE_INTEGER;
	let deepSave2Since = Number.MAX_SAFE_INTEGER;
	let deepFailSince = Number.MAX_SAFE_INTEGER;
	let deepFailStartRequests = 0;
	let deepFailRequestCount = 0;
	let deepAbortSince = Number.MAX_SAFE_INTEGER;
	let deepAbortEnd = Number.MAX_SAFE_INTEGER;
	let deepContinueSince = Number.MAX_SAFE_INTEGER;
	let deepContinueEnd = Number.MAX_SAFE_INTEGER;
	let deepErrorSince = Number.MAX_SAFE_INTEGER;
	let deepErrorEnd = Number.MAX_SAFE_INTEGER;
	let deepQuietEnd = Number.MAX_SAFE_INTEGER;
	// The errored stages' probe window, so the host's verdict on that run is read as a difference of two
	// reads and not as a claim over every stage of the session.
	let beforeErrorCounts = { runs: 0, ends: 0, settles: 0, settled: 0 };
	let afterErrorCounts = { runs: 0, ends: 0, settles: 0, settled: 0 };
	const probed = await runStagedRpcProbe({
		command: [
			...stagedLaunchCommand(staged.set),
			"--mode",
			"rpc",
			"--no-session",
			"--no-extensions",
			"-e",
			join(import.meta.dir, "fixtures", "verify-report-probe.ts"),
			"-e",
			join(import.meta.dir, "fixtures", "custom-provider.ts"),
			"-e",
			staged.extensionPath,
		],
		cwd: runner.workRoot,
		env,
		stages: [
			{ requests: [{ id: "model-1", type: "set_model", provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID }] },
			// The fake model answers this pinned verification without saving. Pi must expand the
			// replacement template, then deliver exactly one nudge before this prompt settles.
			{
				requests: [promptRequest("regenerated-verify", `/opsx-verify ${REGENERATED_ARGS}`)],
				waitFor: (records, since) => {
					if (!settledSince(records, since)) return false;
					regeneratedRequestCount = provider.requests.length;
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 1. Verify with a named change: tool visible, tool call saves the body.
			promptStep("verify-save", `/opsx-verify alpha ${SAVE_MARKER}`),
			// 2. A different expanded command closes the step; the tool goes back out.
			promptStep("close-step", "/probe-close done"),
			promptStep("plain-run", "plain tools probe please"),
			// 3. Verify with no resolvable name: the settle stays pending, nothing is demanded.
			promptStep("verify-ask", `/opsx-verify ${ASK_MARKER}`),
			// 4. The answer pins; this run's settle buys exactly one nudge continuation.
			promptStep("answer-pin", "alpha"),
			// 5. A later input naming the other listed change must not move the pinned target.
			promptStep("move-attempt", "beta"),
			// 6. A second save still lands under alpha (the next number), and beta stays untouched.
			promptStep("save-again", `save the verification report again ${SAVE2_MARKER}`),
			// 6a. A deep verification whose run answers in text and never saves (always-save-deep-verify-
			// report task 5.1): the auto-save is the only thing that can put `d-verify1.md` on disk, and the
			// run buys no nudge.
			{
				requests: [promptRequest("deep-auto", `/skill:sprt-opsx-verify-deep alpha ${DEEP_AUTO_MARKER}`)],
				waitFor: (records, since) => {
					if (deepAutoSince === Number.MAX_SAFE_INTEGER) {
						deepAutoSince = since;
						deepAutoStartRequests = provider.requests.length;
					}
					if (!settledSince(records, since)) return false;
					deepAutoRequestCount = provider.requests.length;
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6b. A **plain** input in the same verification, after that deep step closed at its settle: the
			// tool is still declared to that run and its call still writes, as the deep series' next number.
			{
				requests: [
					promptRequest("deep-save-again", `save the deep verification report again ${DEEP_SAVE2_MARKER}`),
				],
				waitFor: (records, since) => {
					if (deepSave2Since === Number.MAX_SAFE_INTEGER) deepSave2Since = since;
					return settledSince(records, since);
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6c. A deep verification whose model saves, into a change that will not take the report: the
			// explicit save fails, and the body it refused is what the fallback has to file outside every
			// change (spec 変更ディレクトリに書けないときは spirits の状態に預ける, design Decision 15). `beta` is
			// blocked for this stage alone and nothing else writes there.
			{
				requests: [promptRequest("deep-fail", `/skill:sprt-opsx-verify-deep beta ${DEEP_FAIL_MARKER}`)],
				waitFor: (records, since) => {
					if (deepFailSince === Number.MAX_SAFE_INTEGER) {
						deepFailSince = since;
						deepFailStartRequests = provider.requests.length;
						// The change is held read-only for this stage: the model's save and the auto-save's
						// first attempt both fail, so only the fallback can leave a file.
						chmodSync(changeDirs.beta!, 0o500);
					}
					if (!settledSince(records, since)) return false;
					deepFailRequestCount = provider.requests.length;
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6d. A deep verification interrupted **after** its answer streamed: the run reaches `agent_end`
			// with its text and never reaches the settle boundary, so `agent_settled(aborted)` is where that
			// answer is filed (spec 中断した run の応答も自動保存される). The counts the probe held before this run
			// started are taken here, so the events of this one run are a difference of two probe reads.
			{
				requests: [promptRequest("deep-abort", `/skill:sprt-opsx-verify-deep alpha ${DEEP_ABORT_MARKER}`)],
				waitFor: (_records, since) => {
					if (deepAbortSince === Number.MAX_SAFE_INTEGER) {
						deepAbortSince = since;
						beforeAbortCounts = readProbeCounts(evidenceFile);
						// The blocked change of the previous stage is opened again: this stage writes into
						// `alpha`, and the staged tree has to stay removable.
						chmodSync(changeDirs.beta!, 0o755);
					}
					return false;
				},
				timeoutMs: 2_000,
			},
			{
				requests: [{ id: "abort", type: "abort" }],
				// One stage does both ends of the measurement: the abort is answered, and the interrupted run
				// is over when the **probe** has recorded its settle. The probe's handler and the RPC stream are
				// two routes of the same event, and the staged runner only calls a stage's `waitFor` once a new
				// record has arrived, so a later empty stage could wait out its whole timeout after the fact.
				// Reading the counts off the file is what makes the difference of two reads one run's events.
				waitFor: (records, since) => {
					const counts = readProbeCounts(evidenceFile);
					if (counts.settled > beforeAbortCounts.settled) afterAbortCounts = counts;
					return respondedTo("abort")(records, since) && afterAbortCounts.settled > 0;
				},
				timeoutMs: 30_000,
			},
			// 6e. The continuation of that stopped verification (d-verify2 W-1, design Decision 16): a plain
			// input that starts no new workflow, in a window whose deep step closed several runs ago. The
			// interrupted run left the window marked as waiting, so this run's answer is filed as the deep
			// series' next number. Its own stage boundary closes the interrupted run's notice window.
			{
				requests: [promptRequest("deep-continue", `continue the stopped verification ${DEEP_CONTINUE_MARKER}`)],
				waitFor: (records, since) => {
					if (deepAbortEnd === Number.MAX_SAFE_INTEGER) deepAbortEnd = since;
					if (deepContinueSince === Number.MAX_SAFE_INTEGER) deepContinueSince = since;
					return settledSince(records, since);
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6f. A short quiet stage: it keeps a late notice inside its own stage's window.
			{ requests: [], waitFor: () => false, timeoutMs: 1_500 },
			// 6g. A deep verification whose answer streams and whose response then **dies** (d-verify3 W-2, design
			// Decision 17): pi's automatic retry runs and is exhausted, so the run ends with the host's `error`
			// outcome while `agent_settled` still reports `aborted: false`. The version it streamed has to reach
			// the disk, the notice has to call it a version, and the window has to stay waiting.
			{
				requests: [promptRequest("deep-error", `/skill:sprt-opsx-verify-deep alpha ${DEEP_ERROR_MARKER}`)],
				waitFor: (records, since) => {
					if (deepErrorSince === Number.MAX_SAFE_INTEGER) {
						deepErrorSince = since;
						// The stopped run's continuation window closes here: its notice is a claim about the run
						// that answered `continue the stopped verification`, and the errored stages below announce
						// their own destinations.
						if (deepContinueEnd === Number.MAX_SAFE_INTEGER) deepContinueEnd = since;
						beforeErrorCounts = readProbeCounts(evidenceFile);
					}
					return settledSince(records, since);
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6h. The continuation of that errored verification. The mark came from an error outcome and not from
			// an abort, and this run's answer is the report the old rule lost.
			{
				requests: [
					promptRequest("deep-error-continue", `continue the errored verification ${DEEP_ERROR_CONTINUE_MARKER}`),
				],
				waitFor: (records, since) => {
					if (deepErrorEnd === Number.MAX_SAFE_INTEGER) deepErrorEnd = since;
					if (!settledSince(records, since)) return false;
					afterErrorCounts = readProbeCounts(evidenceFile);
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 6i. A short quiet stage, so a notice the errored stages owe cannot hide behind their boundaries.
			{
				requests: [],
				waitFor: (_records, since) => {
					if (deepQuietEnd === Number.MAX_SAFE_INTEGER) deepQuietEnd = since;
					return false;
				},
				timeoutMs: 1_500,
			},
			// 7. A store verification opened on a change the local root has and the store does not:
			// the name list is the store's, so nothing pins and the save in the same run is refused. Its
			// own boundary also closes the interrupted run's notice window.
			{
				requests: [
					promptRequest(
						"store-bait",
						`/opsx-verify beta --store ${STORE_ID} ${STORE_BAIT_MARKER} ${STORE_SAVE_MARKER}`,
					),
				],
				waitFor: (records, since) => {
					if (deepContinueEnd === Number.MAX_SAFE_INTEGER) deepContinueEnd = since;
					return settledSince(records, since);
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 8. A store verification opened on the store's own change: it pins through the store's
			// list and its save resolves into the store's change directory.
			promptStep(
				"store-pin",
				`/opsx-verify ${STORE_CHANGE} --store ${STORE_ID} ${STORE_PIN_MARKER} ${STORE_SAVE_MARKER}`,
			),
			// 9. A nameless store verification: the store's single change auto-selects without a
			// confirmation round, the choice is displayed on the wire, and the save lands as the next
			// number in the store's change directory.
			{
				requests: [promptRequest("auto-select", `/opsx-verify --store ${STORE_ID}`)],
				waitFor: (records, since) => {
					if (!settledSince(records, since)) return false;
					autoSelectSince = since;
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			// 10. A nameless verification in the local root, which holds two changes: the product shows
			// the candidates instead of choosing one for the user, and the run that ends with no target
			// writes no report anywhere. The candidates stage's notices are counted from its boundary to
			// the end of the record stream (a duplicate arriving in the trailing wait is caught too);
			// the auto-select stage's display is counted inside its own window (d-verify2 W-1).
			{
				requests: [promptRequest("candidates", "/opsx-verify")],
				waitFor: (records, since) => {
					if (!settledSince(records, since)) return false;
					candidatesSince = since;
					return true;
				},
				timeoutMs: RPC_TIMEOUT_MS,
			},
			{ requests: [], waitFor: () => false, timeoutMs: 1_500 },
		],
		timeoutMs: RPC_TIMEOUT_MS,
	});

	const probe = await readProbe(evidenceFile);
	const reportPath = join(changeDirs.alpha!, "verify1.md");
	const savedFile = Bun.file(reportPath);
	const savedText = (await savedFile.exists()) ? await savedFile.text() : undefined;
	// The C-1 measurement: after the "beta" input, the next save must be alpha's verify2.md, and
	// beta's directory must hold no report at all.
	const secondReportPath = join(changeDirs.alpha!, "verify2.md");
	const secondSavedText = (await Bun.file(secondReportPath).exists())
		? await Bun.file(secondReportPath).text()
		: undefined;
	const betaReports = (await readdir(changeDirs.beta!)).filter((name) => /(^|\/)(d-)?verify\d+\.md$/.test(name));
	// The store measurement: the store's change directory holds the store reports (the pinned save and
	// the auto-selected one) and nothing else, and the local changes hold nothing the store
	// verifications wrote (the bait's refused save included).
	const storeDirNames = (await readdir(store.changeRoot)).sort();
	const storeReportPath = join(store.changeRoot, "verify1.md");
	const storeReportText = (await Bun.file(storeReportPath).exists())
		? await Bun.file(storeReportPath).text()
		: undefined;
	const alphaReports = (await readdir(changeDirs.alpha!)).filter((name) => /(^|\/)verify\d+\.md$/.test(name)).sort();
	// The auto-select measurement: the nameless store verification's save lands as gamma's verify2.md.
	const autoReportPath = join(store.changeRoot, "verify2.md");
	const autoReportText = (await Bun.file(autoReportPath).exists()) ? await Bun.file(autoReportPath).text() : undefined;

	// The two nameless stages' notices, each counted inside its own stage (d-verify1 W-1, d-verify2
	// W-1): the auto-select display is counted between the auto-select boundary and the candidates
	// boundary, and the phrase said from the candidates boundary on is a separate zero-count check —
	// a later stage saying it is not a pass hiding behind the first stage's one notice.
	const autoSelectNotices = noticesFrom(probed.records, autoSelectSince, candidatesSince).filter((message) =>
		message.includes("auto-selected"),
	);
	const laterAutoSelectNotices = noticesFrom(probed.records, candidatesSince).filter((message) =>
		message.includes("auto-selected"),
	);
	const candidatesNotices = noticesFrom(probed.records, candidatesSince).filter((message) =>
		message.includes("which change should this verification target"),
	);

	// The deep verification's own reads (task 5.1). The auto-saved report, the later save through the
	// still-declared tool, and what the interrupted run left behind.
	const deepAutoReportPath = join(changeDirs.alpha!, "d-verify1.md");
	const deepAutoReportText = (await Bun.file(deepAutoReportPath).exists())
		? await Bun.file(deepAutoReportPath).text()
		: undefined;
	const deepSave2ReportPath = join(changeDirs.alpha!, "d-verify2.md");
	const deepSave2ReportText = (await Bun.file(deepSave2ReportPath).exists())
		? await Bun.file(deepSave2ReportPath).text()
		: undefined;
	const deepReports = (await readdir(changeDirs.alpha!))
		.filter((name) => name.startsWith(VERIFY_REPORT_AUTO_SAVE_PREFIX))
		.sort();
	// The run that answered the plain input after the deep step closed, and the events the interrupted
	// run produced (a difference of the probe's counts around that stage).
	const deepSave2Run = probe.runs.find((run) => run.prompt.includes(DEEP_SAVE2_MARKER));
	// The interrupted run on its own: the probe's counts differ between the two reads taken around it, so
	// this is one run's events rather than a window over later stages. The host fact the interrupt rule
	// rests on is in these numbers — the run reached `agent_end` and `agent_settled(aborted)`, and reached
	// no `agent_before_settle` at all.
	const interruptEvents = {
		runs: afterAbortCounts.runs - beforeAbortCounts.runs,
		ends: afterAbortCounts.ends - beforeAbortCounts.ends,
		settles: afterAbortCounts.settles - beforeAbortCounts.settles,
		settled: afterAbortCounts.settled - beforeAbortCounts.settled,
		abortedSettles: probe.settled
			.slice(beforeAbortCounts.settled, afterAbortCounts.settled)
			.filter((entry) => entry.aborted).length,
		boundaryBefore: beforeAbortCounts,
		boundaryAfter: afterAbortCounts,
	};
	const deepAutoNudges = provider.requests
		.slice(deepAutoStartRequests, deepAutoRequestCount)
		.filter((request) => lastUserText(request).includes(VERIFY_REPORT_NUDGE_MESSAGE));
	// The auto-save's own notice, counted inside its stage (a one-time display is a count).
	const deepAutoNotices = noticesFrom(probed.records, deepAutoSince, deepSave2Since).filter((message) =>
		message.includes("saved automatically"),
	);
	// The failing-save stage (design Decision 15). The refused body has to be on disk **outside** the
	// change, said once with the path it went to, and the change itself has to hold nothing.
	// The fallback root holds one directory per change (d-verify2 W-2), so it is listed as
	// `<change>/<report>` entries and beta's report is read from `beta/`.
	const fallbackDir = join(runner.agentDir, VERIFY_REPORT_FALLBACK_DIR_NAME);
	const fallbackListings = await Promise.all(
		["alpha", "beta"].map(async (change) =>
			(await readdir(join(fallbackDir, change)).catch(() => [] as string[]))
				.filter((name) => /^d-verify\d+\.md$/.test(name))
				.map((name) => `${change}/${name}`),
		),
	);
	const fallbackReports = fallbackListings.flat().sort();
	const fallbackReportPath = join(fallbackDir, "beta", "d-verify1.md");
	const fallbackText = (await Bun.file(fallbackReportPath).exists())
		? await Bun.file(fallbackReportPath).text()
		: undefined;
	const deepFailNotices = noticesFrom(probed.records, deepFailSince, deepAbortSince).filter((message) =>
		message.includes("outside the change"),
	);
	const deepFailNudges = provider.requests
		.slice(deepFailStartRequests, deepFailRequestCount)
		.filter((request) => lastUserText(request).includes(VERIFY_REPORT_NUDGE_MESSAGE));
	// The stopped run's answer, filed by `agent_settled(aborted)`, and the notice that says it was stopped.
	const deepInterruptedReportPath = join(changeDirs.alpha!, "d-verify3.md");
	const deepInterruptedText = (await Bun.file(deepInterruptedReportPath).exists())
		? await Bun.file(deepInterruptedReportPath).text()
		: undefined;
	const deepAbortNotices = noticesFrom(probed.records, deepAbortSince, deepAbortEnd).filter((message) =>
		message.includes("interrupted"),
	);
	// The continuation (task 9.1): its own stage's notices, and the newest report of the deep series,
	// which must be this run's answer rather than the stopped run's partial one.
	const deepContinueNotices = noticesFrom(probed.records, deepContinueSince, deepContinueEnd).filter((message) =>
		message.includes("saved automatically"),
	);
	const deepContinuedReportPath = join(changeDirs.alpha!, "d-verify4.md");
	const deepContinuedText = (await Bun.file(deepContinuedReportPath).exists())
		? await Bun.file(deepContinuedReportPath).text()
		: undefined;
	// The errored run (d-verify3 W-2, design Decision 17). Its response died after the answer streamed, so the
	// host retried and ended the run with its `error` outcome while `agent_settled` reported `aborted: false`.
	// The version it streamed has to be on disk, the notice has to call it a version, and the continuation
	// that follows has to be filed by the mark the error raised. The deep series is deterministic here: 1 the
	// auto-save, 2 the tool save, 3 the stopped run, 4 its continuation, 5 this version, 6 this continuation.
	const deepErrorReportPath = join(changeDirs.alpha!, "d-verify5.md");
	const deepErrorText = (await Bun.file(deepErrorReportPath).exists())
		? await Bun.file(deepErrorReportPath).text()
		: undefined;
	const deepErrorContinuedPath = join(changeDirs.alpha!, "d-verify6.md");
	const deepErrorContinuedText = (await Bun.file(deepErrorContinuedPath).exists())
		? await Bun.file(deepErrorContinuedPath).text()
		: undefined;
	const deepErrorNotices = noticesFrom(probed.records, deepErrorSince, deepErrorEnd).filter((message) =>
		message.includes("did not complete"),
	);
	const deepErrorSavedNotices = noticesFrom(probed.records, deepErrorSince, deepErrorEnd).filter((message) =>
		message.includes("saved automatically"),
	);
	const deepErrorContinuedNotices = noticesFrom(probed.records, deepErrorEnd, deepQuietEnd).filter((message) =>
		message.includes("saved automatically"),
	);
	// The host facts design Decision 17 reads, from the probe's own records of those two stages: the settle
	// boundary says `error` while `agent_settled` says it was not aborted, and the run's final messages say
	// the same thing the boundary does. The two flags disagree there by construction.
	const erroredHostVerdicts = {
		settleOutcomes: probe.settles
			.slice(beforeErrorCounts.settles, afterErrorCounts.settles)
			.map((entry) => entry.outcome),
		settledAborted: probe.settled
			.slice(beforeErrorCounts.settled, afterErrorCounts.settled)
			.map((entry) => entry.aborted),
		endStopReasons: probe.ends
			.slice(beforeErrorCounts.ends, afterErrorCounts.ends)
			.map((entry) => entry.lastStopReason),
	};

	const verifyRun = probe.runs.find((run) => run.prompt.includes(SAVE_MARKER));
	const answerRun = probe.runs.find((run) => run.prompt.trim() === "alpha");
	const plainRun = probe.runs.find((run) => run.prompt.includes("plain tools probe"));
	// The nudge continuation is the request whose **newest** user line is the nudge: the history of
	// every later request also carries the nudge text, so matching the body would count them all.
	const regeneratedTurns = provider.requests.slice(0, regeneratedRequestCount).map(lastUserText);
	const nudgeRequests = provider.requests
		.slice(regeneratedRequestCount)
		.filter((request) => lastUserText(request).includes(VERIFY_REPORT_NUDGE_MESSAGE));
	// A nudge may only come after the answer run: the request answering the bare "alpha" user line
	// must precede every nudge request. A pending settle buying a continuation is the failure this
	// rules out (the nudge request itself turns the nudge into the newest user message, so ordering
	// by time is what separates the two). The answer line is matched exactly — the nudge message
	// names the change too, and only a whole-line match tells the answer apart from the nudge.
	const answerRequest = provider.requests.findLast((request) => lastUserText(request).trim() === "alpha");
	const pendingRequestedNothing =
		answerRequest !== undefined && nudgeRequests.every((request) => request.receivedAt > answerRequest.receivedAt);

	const measurements = {
		probe,
		regeneratedVerification: {
			command: `/opsx-verify ${REGENERATED_ARGS}`,
			templateBody: `${REGENERATED_BODY} $ARGUMENTS`,
			newestUserMessagesThroughSettle: regeneratedTurns,
		},
		providerRequests: provider.requests.map((request) => ({
			kind: request.kind ?? null,
			atMs: Math.round(request.receivedAt),
			hasSaveMarker: carries(request, SAVE_MARKER),
			hasAskMarker: carries(request, ASK_MARKER),
			hasNudge: carries(request, VERIFY_REPORT_NUDGE_MESSAGE),
			hasSavedBody: carries(request, SAVED_BODY),
			lastUserIncludesAlpha: lastUserText(request).includes("alpha"),
			assistantEchoesSavedBody: assistantEchoes(request, SAVED_BODY),
			nudgeLastUser: lastUserText(request).slice(0, 60),
		})),

		savedFile: {
			path: reportPath,
			exists: savedText !== undefined,
			byteEqualToToolBody: savedText === SAVED_BODY,
		},
		secondSavedFile: {
			path: secondReportPath,
			exists: secondSavedText !== undefined,
			byteEqualToToolBody: secondSavedText === SAVED_BODY,
			betaReports,
		},
		storeVerification: {
			storeId: STORE_ID,
			storeRoot: store.storeRoot,
			changeRoot: store.changeRoot,
			directoryListing: storeDirNames,
			reportPath: storeReportPath,
			byteEqualToToolBody: storeReportText === STORE_SAVED_BODY,
			localReports: { alpha: alphaReports, beta: betaReports },
		},
		autoSelectVerification: {
			command: `/opsx-verify --store ${STORE_ID}`,
			reportPath: autoReportPath,
			exists: autoReportText !== undefined,
			byteEqualToToolBody: autoReportText === AUTO_SAVED_BODY,
			noticesOnWire: autoSelectNotices,
			noticesAfterTheStage: laterAutoSelectNotices,
		},
		candidatesVerification: {
			command: "/opsx-verify",
			localChanges: ["alpha", "beta"],
			noticesOnWire: candidatesNotices,
			reportsAfterTheRun: { alpha: alphaReports, beta: betaReports },
		},
		deepAutoSave: {
			command: `/skill:sprt-opsx-verify-deep alpha ${DEEP_AUTO_MARKER}`,
			answer: DEEP_AUTO_ANSWER,
			reportPath: deepAutoReportPath,
			exists: deepAutoReportText !== undefined,
			byteEqualToAnswer: deepAutoReportText === DEEP_AUTO_ANSWER,
			noticesOnWire: deepAutoNotices,
			nudgeRequestsInThatRun: deepAutoNudges.length,
		},
		deepSaveAfterStepClose: {
			input: `save the deep verification report again ${DEEP_SAVE2_MARKER}`,
			reportPath: deepSave2ReportPath,
			exists: deepSave2ReportText !== undefined,
			byteEqualToToolBody: deepSave2ReportText === DEEP_SAVED_BODY,
			toolDeclaredToThatRun: deepSave2Run?.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE) === true,
			thatRunDeclaredToolInPrompt: deepSave2Run?.promptHasTool === true,
		},
		deepFailedSave: {
			command: `/skill:sprt-opsx-verify-deep beta ${DEEP_FAIL_MARKER}`,
			refusedBody: DEEP_FAILED_BODY,
			changeDirectoryHeld: "read-only (0500) for this stage",
			fallbackPath: fallbackReportPath,
			fallbackListing: fallbackReports,
			byteEqualToRefusedBody: fallbackText === DEEP_FAILED_BODY,
			answerOfThatRun: "report complete",
			noticesOnWire: deepFailNotices,
			nudgeRequestsInThatRun: deepFailNudges.length,
		},
		interruptedDeepRun: {
			command: `/skill:sprt-opsx-verify-deep alpha ${DEEP_ABORT_MARKER}`,
			notice: "the answer streamed and the session was aborted while the response stayed open 8s",
			answer: DEEP_PARTIAL_ANSWER,
			reportPath: deepInterruptedReportPath,
			byteEqualToAnswer: deepInterruptedText === DEEP_PARTIAL_ANSWER,
			noticesOnWire: deepAbortNotices,
			eventsFromThatRun: interruptEvents,
			deepReportsAfterwards: deepReports,
			boundaryBeforeAbort: beforeAbortCounts,
		},
		deepContinuation: {
			input: `continue the stopped verification ${DEEP_CONTINUE_MARKER}`,
			answer: DEEP_CONTINUED_BODY,
			reportPath: deepContinuedReportPath,
			byteEqualToAnswer: deepContinuedText === DEEP_CONTINUED_BODY,
			noticesOnWire: deepContinueNotices,
		},
		// The errored run (d-verify3 W-2, design Decision 17): a run whose provider retries were exhausted.
		// The version it streamed, the notice that calls it a version, the continuation the error mark paid for,
		// and the host's own verdict on that run — which is where `agent_before_settle` and `agent_settled`
		// disagree, and why the mark cannot hang on the abort flag.
		deepErroredRun: {
			command: `/skill:sprt-opsx-verify-deep alpha ${DEEP_ERROR_MARKER}`,
			version: DEEP_ERROR_VERSION_BODY,
			reportPath: deepErrorReportPath,
			byteAsStreamed: deepErrorText === DEEP_ERROR_VERSION_BODY,
			versionNotices: deepErrorNotices,
			savedNoticesInThatWindow: deepErrorSavedNotices,
			continuedInput: `continue the errored verification ${DEEP_ERROR_CONTINUE_MARKER}`,
			continuedPath: deepErrorContinuedPath,
			byteEqualToContinuedAnswer: deepErrorContinuedText === DEEP_ERROR_CONTINUED_BODY,
			continuedNotices: deepErrorContinuedNotices,
			hostVerdicts: erroredHostVerdicts,
		},
		stderr: probed.stderr.slice(0, 800),
	};

	const verdicts = {
		"regenerated-template-expanded-and-nudged-once-in-same-run":
			regeneratedTurns.length === 2 &&
			regeneratedTurns[0]?.trim() === `${REGENERATED_BODY} ${REGENERATED_ARGS}` &&
			regeneratedTurns[1]?.includes(VERIFY_REPORT_NUDGE_MESSAGE) === true,
		"tool-declared-during-verify":
			verifyRun?.promptHasTool === true && verifyRun.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE),
		"tool-hidden-in-plain-run":
			plainRun?.promptHasTool === false && !plainRun.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE),
		"report-saved-whole-under-change": measurements.savedFile.exists && measurements.savedFile.byteEqualToToolBody,
		// The saved body is observed on the RPC/JSON display path: the `tool_execution_end` tool result
		// event carries the whole body at the destination path (spec: the tool result event carries the
		// full text and the save destination). The model no longer re-outputs the body — the text answer
		// stays free of it, which `assistantEchoesSavedBody` records per request.
		"saved-body-on-tool-result-event": saveEventCarries(probed.records, SAVED_BODY, reportPath),
		"pending-settle-demanded-nothing": pendingRequestedNothing,
		"nudge-continued-exactly-once": nudgeRequests.length === 1,
		// The answer run still sees the save tool both ways it can be observed: a continuing step
		// keeps its window open (d-verify1 G-2: the active-tools half is asserted, not just recorded).
		"tool-visible-in-answer-run":
			answerRun?.promptHasTool === true && answerRun.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE),
		// d-verify1 C-1: the input naming the other listed change after the pin must not move the
		// destination. The second save lands under alpha as the next number; beta holds no report.
		"later-change-name-did-not-move-target": secondSavedText === SAVED_BODY && betaReports.length === 0,
		// d-verify3 C-1: a verification opened with `--store` reads its list, its pin, and its save
		// from that store. The store's change saves into the store; the local-only change neither
		// pinned nor wrote anything anywhere (beta empty, alpha still at its two reports).
		"store-change-saved-into-the-store": storeReportText === STORE_SAVED_BODY,
		"store-listing-ignored-the-local-change":
			storeDirNames.join(",") === "proposal.md,verify1.md,verify2.md" &&
			betaReports.length === 0 &&
			alphaReports.join(",") === "verify1.md,verify2.md",
		// The bait run reached the save tool and the tool answered with the un-pinned refusal — a
		// measured refusal, not a run that never asked.
		"store-bait-save-was-refused": provider.requests.some((request) =>
			carries(request, VERIFY_REPORT_UNPINNED_REASON),
		),
		// The nameless store verification: the store's single change auto-selected without a
		// confirmation round, and its save landed as the next number with the body the tool result event
		// carries at that path.
		"auto-select-no-name-saved-the-store-change":
			autoReportText === AUTO_SAVED_BODY && saveEventCarries(probed.records, AUTO_SAVED_BODY, autoReportPath),
		// The one-time display of the auto-selected target: exactly one notice inside the auto-select
		// stage's own window, and it names the change (d-verify1 W-1: a count, not a `.some()` over
		// the whole run; d-verify2 W-1: the window closes at the candidates boundary).
		"auto-select-notice-once-on-the-wire":
			autoSelectNotices.length === 1 && autoSelectNotices[0]?.includes(STORE_CHANGE) === true,
		// The same display said after the candidates stage began is not a repeat of the one-time
		// display — it is checked as its own zero (d-verify2 W-1).
		"no-auto-select-notice-after-the-auto-select-stage": laterAutoSelectNotices.length === 0,
		// The multi-change nameless verification (spec 複数候補ではどれを対象にするか問い合わせる): the
		// product says which changes are active and picks none — one notice, both names in it, and no
		// report written for the run that ended with no target.
		"candidates-notice-once-and-nothing-saved":
			candidatesNotices.length === 1 &&
			candidatesNotices[0]?.includes("alpha") === true &&
			candidatesNotices[0]?.includes("beta") === true &&
			betaReports.length === 0 &&
			alphaReports.join(",") === "verify1.md,verify2.md",
		// always-save-deep-verify-report task 5.1. A deep verification whose run answered in text and never
		// saved: the report exists, byte for byte the answer, and its destination was said once on the wire.
		"deep-auto-save-wrote-the-answer":
			deepAutoReportText === DEEP_AUTO_ANSWER &&
			deepAutoNotices.length === 1 &&
			deepAutoNotices[0]?.includes("d-verify1.md") === true,
		// The same run buys no nudge: the auto-save settled the obligation before the settle.
		"deep-auto-save-bought-no-nudge": deepAutoNudges.length === 0,
		// The step closed at that deep settle (`continuing: false`), and a plain input in the same
		// verification still finds the tool declared and still saves through it, as the next deep number.
		"tool-still-declared-after-the-step-closed":
			deepSave2Run?.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE) === true,
		"save-worked-after-the-step-closed": deepSave2ReportText === DEEP_SAVED_BODY,
		// The explicit save failed into a change that would not take the report, and the refused body is on
		// disk anyway: outside every change, byte for byte the body the model passed, said once with its
		// path, with nothing written into the change and no nudge bought (spec 変更ディレクトリに書けないときは…).
		"failed-explicit-save-filed-its-body-outside-the-change": fallbackText === DEEP_FAILED_BODY,
		"failed-explicit-save-announced-where-it-went":
			deepFailNotices.length === 1 && deepFailNotices[0]?.includes(fallbackReportPath) === true,
		"failed-explicit-save-wrote-nothing-into-the-change": betaReports.length === 0,
		"failed-explicit-save-bought-no-nudge": deepFailNudges.length === 0,
		// The stopped run wrote its answer: the deep series holds the auto-saved report, the one the later
		// plain input saved, and this one, byte for byte the streamed answer, with the stop said once. The
		// event counts beside it are the measured host fact about which boundaries an aborted run reaches.
		"interrupted-run-wrote-its-answer":
			deepInterruptedText === DEEP_PARTIAL_ANSWER &&
			// The series through the stopped run. The continuation stage adds `d-verify4.md`, which its own
			// key judges (design Decision 16), so this one reads the first three numbers only.
			deepReports.slice(0, 3).join(",") === "d-verify1.md,d-verify2.md,d-verify3.md",
		// d-verify2 W-1 (design Decision 16): the continuation of a stopped verification files its own
		// answer as the next number, and says where it wrote it.
		"continuation-after-a-stop-filed-its-answer": deepContinuedText === DEEP_CONTINUED_BODY,
		"continuation-after-a-stop-announced-its-destination": deepContinueNotices.length === 1,
		// design Decision 17 (d-verify3 W-2): a run that ended on the host's error outcome is unfinished too.
		// Its streamed version reaches the disk, its notice says so rather than claiming a finished save, and
		// the run that continues it is filed by the mark the error raised — all while `agent_settled` insists
		// the run was not aborted.
		"errored-run-filed-its-version": deepErrorText === DEEP_ERROR_VERSION_BODY,
		"errored-run-called-its-report-a-version": deepErrorNotices.length === 1 && deepErrorSavedNotices.length === 0,
		"errored-run-ended-on-the-host-error-outcome-without-an-abort":
			erroredHostVerdicts.settleOutcomes.includes("error") &&
			erroredHostVerdicts.settledAborted.length > 0 &&
			erroredHostVerdicts.settledAborted.every((aborted) => aborted === false),
		"continuation-after-an-error-filed-its-answer":
			deepErrorContinuedText === DEEP_ERROR_CONTINUED_BODY && deepErrorContinuedNotices.length === 1,
		"interrupted-run-said-it-was-stopped": deepAbortNotices.length === 1,
		// The interrupt was really observed as an interrupt, not as a run that never started.
		"interrupt-was-observed-as-aborted": interruptEvents.abortedSettles >= 1,
		// The host fact the design assumed (D11, task 5.1): across the window that holds the interrupted
		// run, every run ends with `agent_end` and settles, and the settle boundary is the one event the
		// interrupted run does NOT get — one boundary fewer than there are runs, and exactly one aborted
		// settle. So "an interrupted run is never auto-saved" needs no abort flag of its own: the boundary
		// the auto-save hangs on is already absent.
		"interrupted-run-reached-agent-end-but-no-settle-boundary":
			interruptEvents.runs === 1 &&
			interruptEvents.ends === 1 &&
			interruptEvents.settled === 1 &&
			interruptEvents.settles === 0 &&
			interruptEvents.abortedSettles === 1,
	};
	const holds = Object.values(verdicts).every((value) => value === true);

	const evidence = {
		generatedAt: new Date().toISOString(),
		measuredSet: setId,
		bundle: { path: bundlePath, sha256: bundleSha256 },
		mode:
			"fixture set staged around the built bundle; the Pi half is the installed pi-" +
			setId.replace("pi-", "") +
			" artifact; the model half is the local fake provider (fake-provider success, not real-provider); " +
			"the --store route is measured end to end against a store registered with `openspec store setup` " +
			"into this run's isolated HOME (d-verify3 C-1; the d-verify2 G-2 limitation is closed); the " +
			"nameless `--store` verification measures the auto-select of the store's single change " +
			"(verify-save-before-display); the deep verification's auto-save, the save route outliving its " +
			"step, and the boundaries an interrupted run reaches are measured here too " +
			"(always-save-deep-verify-report)",
		"unpinned-close-notice":
			"the Decision 14 notice (a verification that closed with no target pinned says so once, and how to reopen it) is unit-covered, not measured here: every stage of this run either names its change on the opening line or replaces the step before it closes, so no un-pinned close happens. Cases: packages/spirits/test/verify-report-nudge.test.ts 'a deep verification that settles asking which change says no report was saved', 'a physical model session that answers an un-named verification is told once', 'the un-pinned close goes to stderr in stdout modes and stays silent on an abort' (print and json), plus the d-verify3 C-1 boundary that the close consumes its obligation: 'an aborted pinned deep verification is not announced by a later input', 'leaving a pinned verification through another command announces nothing later', 'a session start or tree move drops the window without the notice'",
		"io-failure-regressions":
			"d-verify3 C-2's two failure injections are unit regressions, not RPC measurements: " +
			"packages/spirits/test/verify-report-save.test.ts cases 'a directory gone before the numbering is a reason, not an exception', " +
			"'a write that fails after the temporary file exists removes the temporary file', and " +
			"'the saver turns a post-resolution I/O failure into a reason'",
		"failed-save-and-retry-refusal":
			"The save failure path is unit-covered, not measured on this wire: a failure spends the obligation (no nudge), carries the reason and the prepared body unsaved, and the same body is refused for the rest of the step while a reopened verification saves it again. Cases: packages/spirits/test/verify-report-tool.test.ts 'a failed save shows the reason and the prepared body, unsaved, and spends the obligation', 'the same body is refused a second time in the same step, with the reason only', 'a reopened verification saves the body the previous step failed with', 'a failed save in a stdout mode rides stderr, reason and body', and packages/spirits/test/verify-report-nudge.test.ts 'a save that failed spends the obligation: the settle neither nudges nor notices' (which retries the same body through the registered tool)",
		"target-decision-surfaces":
			"Three surfaces carry the target the opening line decided, and only the first is on this wire: the one-time display of the chosen target or of the candidates / reason (measured here for both nameless stages), the prompt section that tells the verification run its target (design Decision 6; unit-covered by packages/spirits/test/verify-report-prompt.test.ts and 'the run's prompt carries the target the opening line decided' in verify-report-register.test.ts), and the save refusals that hold when the model disagrees (the un-pinned refusal is measured by store-bait-save-was-refused)",
		"saved-body-display-modes":
			"The RPC/JSON display path is measured here: the tool_execution_end tool result event carries the saved body and the destination path, and the model no longer re-outputs the body (assistantEchoesSavedBody is recorded false per request). In the interactive TUI the tool result line is the host's default preview — `FALLBACK_PREVIEW_LINES` (10) in `modes/interactive/components/tool-execution.js`, the fallback every tool without a `renderResult` takes, and spirits registers none — while a block from the saved file is shown at the run's end: the custom session entry `packages/spirits/src/verify/transcript.ts` appends at `agent_before_settle`, read back from the saved file, terminal only, at most one per run, and never for an auto-saved, interrupted, or failed-save run (show-verify-report-at-run-end); in the deep series (`d-verify<N>.md`) that block draws a mechanically extracted digest while folded and the whole file under the expand operation — an entry created while already expanded starts with the full text — while the default `verify<N>.md` series keeps the full body in every expansion state, and a cleanly finished review run gets its own digest entry behind the final answer (show-report-digest-at-run-end; unit-covered by `packages/spirits/test/verify-report-transcript.test.ts`, `packages/spirits/test/verify-report-digest.test.ts`, and `packages/spirits/test/harness-review-digest.test.ts`, observed in the interactive tmux check of that change). print mode saves only (stdout keeps its shape, no display guarantee). The preview half is pinned by the host's public code — interactive formatToolExecution/getTextOutput, rpc-mode's session event forwarding, print-mode's assistant-only stdout — measured live on host 1.6.0 in the verify-save-before-display change record (mode-split-verify.md), re-read on 1.8.0 and 1.10.0, and re-read again on the pinned 1.12.0 (`dist/modes/interactive/components/tool-execution.js` still holds `FALLBACK_PREVIEW_LINES = 10` with `getTextOutput` / `formatToolExecution`), where the same names are still exported",
		"deep-auto-save-write-failure-continuation-and-interrupt":
			"Six deep-verification claims are measured on this wire (always-save-deep-verify-report, design Decisions 15 and 16; the process-death half of Decision 16 is measured by the sibling runner `verify-report-exit.ts`, whose evidence is `evidence/process-exit.json`): the auto-save of a run that answered in text and never saved (`deep-auto-save-wrote-the-answer`, byte for byte the answer, its destination announced once, no nudge bought by that run); the save route outliving the step that opened it (`tool-still-declared-after-the-step-closed`, `save-worked-after-the-step-closed` on a plain input after the deep settle); an explicit save that failed into a read-only change, whose refused body is filed outside every change under the agent directory and announced with that path, with nothing written into the change and no nudge (`failed-explicit-save-*`); and a run stopped after its answer streamed, which leaves that answer on disk with a notice naming the stop (`interrupted-run-wrote-its-answer`, `interrupted-run-said-it-was-stopped`). The interrupt claim rests on the measured boundary counts of that one run, recorded under `measurements.interruptedDeepRun.eventsFromThatRun`: one `agent_end`, one `agent_settled` with `aborted` true, and zero `agent_before_settle` — the reason the interrupted run is filed at the abort boundary. The staged tree's `beta` change directory is held read-only (0500) for the failing stage and opened again at the next one; `beta` holds no report afterwards. The same claims are also observed in the interactive TUI (the tmux run of task 5.2, recorded under this change's `evidence/tmux/`)",
		"run-judgement-definition":
			"a run exists per before_agent_start the probe records; a provider request carrying the nudge message is the one continuation the settle bought; the saved files are read from the staged work directory's openspec/changes/alpha/{verify1,verify2}.md, openspec/changes/beta/ must hold no report after the move-attempt input, and the store's change directory must hold verify1.md (the pinned store save) and verify2.md (the auto-selected nameless store save)",
		"host-facts-observed":
			"at every quiet settle the event context reports canContinue=false (it is computed before boundary drafts, with the assistant message last); the host re-checks continuation after committing the drafts, and the nudge custom_message reaches the wire as the newest user turn; the session runs on the spirits/auto routing model because a physical-model session ends an unresolved step at the next idle input (routing rule), which is outside this change",
		...verdicts,
		"all-holds": holds,
		measurements,
	};

	await mkdir(dirname(cli.out), { recursive: true });
	await writeFile(cli.out, `${JSON.stringify(evidence, null, "\t")}\n`);
	console.log(JSON.stringify({ out: cli.out, ...verdicts, "all-holds": holds }, null, "\t"));

	provider.stop();
	if (!cli.keep) await runner.cleanup();
	return holds ? 0 : 1;
}

await main().then((code) => process.exit(code));
