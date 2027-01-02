/**
 * Managed Pi compatibility runner.
 *
 * Usage:
 *   bun scripts/managed-pi-compat/run.ts [--mode fixture|official] [--host <descriptor.json>]
 *     [--artifact-root <managed-root>] [--bundle <path>] [--commit <sha>]
 *     [--bundle-version <version>] [--out <path>] [--keep]
 *
 * `official` mode (default) verifies the official artifact digest against the product trust root,
 * extracts it into an isolated area, and measures it with a target-commit bundle. `fixture` mode
 * measures a managed root that carries a fixture set and labels every result `fixture-only`.
 * `--host` measures a host someone described instead (see `host.ts`); it records its own
 * identification and never claims the fixed artifact's compatibility.
 * Process checks that cannot run are recorded as `not-run`, never as success. The runner never
 * reads or writes the user's real agent dir.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
// The routing entry a session selects, the skill command prefix, and the bundled skill that puts the
// router into its strong phase: the runner measures what ships, so it reads the product's own names
// instead of holding copies that can drift from it.
import {
	REVIEW_STEP_NAME,
	ROUTING_MODEL_ID,
	ROUTING_PROVIDER_ID,
	SETTINGS_FILE_NAME,
	SKILL_COMMAND_PREFIX,
} from "../../packages/spirits/src/constants.ts";
import { computeManagedEnv } from "../../packages/spirits/src/managed-pi/environment.ts";
import { managedRoot, readCurrentSet } from "../../packages/spirits/src/managed-pi/layout.ts";
import type { LegacyManagedManifest } from "../../packages/spirits/src/managed-pi/manifest.ts";
import { sha256Hex, writeOverlayPackage } from "../../packages/spirits/src/managed-pi/overlay.ts";
import { managedSetFailureMessage, verifyManagedSet } from "../../packages/spirits/src/managed-pi/verify.ts";
import { buildChildBody } from "../build-managed-pi-inputs.ts";
import {
	alivePids,
	CELL_SESSION_TIMEOUT_MS,
	CHILD_MEMORY_CELL,
	CHILD_PID_CELL,
	cellAnswerSpans,
	classifyChildObservations,
	classifyCutOffCell,
	classifyEscapedFailure,
	classifyOrphan,
	classifyProjectFiles,
	countCrashRecords,
	FOLLOW_UP_CELL,
	makeCellProject,
	numberFromCellText,
	ORPHAN_LIMIT_MS,
	observedCells,
	parseProjectProbe,
	projectProbeCell,
	SPAWN_ENOENT_CELL,
	toolResultText,
	UNSTOPPABLE_CELL,
	UNSTOPPABLE_CELL_TIMEOUT_MS,
	waitForPidExit,
} from "./cell-child.ts";
import {
	type BoundaryJudgement,
	type BoundaryProvider,
	type BranchRecord,
	type CompactionRecord,
	compactionRecords,
	forkTargetOf,
	judgeAutomaticCompaction,
	judgeFork,
	judgeManualCompaction,
	judgeResume,
	judgeTreeMove,
	type ManualCompactionAttempt,
	NO_AUTOMATIC_COMPACTION,
	startBoundaryProvider,
	treeTargetOf,
} from "./clear-boundary.ts";
import {
	classifyAuthRead,
	classifyDedicatedRead,
	classifyDedicatedWrite,
	classifyExternalExtensionRead,
	classifySettingsWrite,
	classifyWriteBackCompatibility,
	seedRedactedAgentFixture,
} from "./data.ts";
import {
	buildRunnerProvenance,
	buildRuntimeEvidence,
	CLEAR_BOUNDARY_ITEMS,
	countStates,
	FIT_GATE_ITEMS,
	formatStateCounts,
	HOST_VERIFICATION_ITEM,
	identifyRuntime,
} from "./evidence.ts";
import type { FakeProviderRequest, FakeReply, FakeToolCall } from "./fake-provider.ts";
import { reasoningEffortFor, requestFakeToolCall, startFakeProvider } from "./fake-provider.ts";
import {
	FIT_GATE_BLOCK_MARKERS,
	FIT_GATE_FILL_MARKER,
	FIT_GATE_FILL_TURNS,
	FIT_GATE_FILLER_CHARS,
	FIT_GATE_KEEP_BLOCKS,
	FIT_GATE_KEEP_FITS,
	FIT_GATE_TRANSITION_MARKER,
	type FitGateProvider,
	fitGateFillPrompt,
	fitGateSettings,
	judgeAheadCompaction,
	judgeBlocked,
	judgeSingleCompaction,
	startFitGateProvider,
} from "./fit-gate.ts";
import { stagedLaunchCommand, stageFixtureBundle } from "./fixture-bundle.ts";
import {
	classifySystemPrompt,
	classifyThemeArtColours,
	extractSystemPrompt,
	observeThemeArtColours,
	readArtColorTokens,
} from "./host-surfaces.ts";
import {
	type ClearStateRecord,
	clearPurposeObservations,
	deriveRows,
	modelPurposeObservations,
	type PurposeObservation,
	rolePurposeObservations,
	validateMatrix,
	validatePurposeObservations,
} from "./matrix.ts";
import {
	assertOfficialBundleSha,
	buildOfficialIdentity,
	createBundleVerifier,
	createOfficialLaunchVerifier,
	loadOfficialArtifact,
	managedInputsPaths,
	type OfficialArtifact,
	OfficialArtifactError,
} from "./official.ts";
import {
	classifyEnv,
	classifyExtensionLoad,
	classifyHelpSideEffects,
	classifyHostVersion,
	classifyPreservedEnv,
	classifyWrittenMarkdown,
	listFiles,
} from "./probes.ts";
import {
	type ChildAbortObservation,
	classifyAutoChild,
	classifyChildAbort,
	classifyChildAnswer,
	classifyChildCreation,
	classifyChildModelSource,
	classifyChildUsage,
	classifyPhysicalChild,
	fixtureProvidesChildTarget,
	type RlmChildObservation,
	rlmUsageOutcome,
	writeRlmFixture,
} from "./rlm.ts";
import {
	findResponse,
	type RpcProbeOptions,
	type RpcRecord,
	type RpcStep,
	runAbortRpcProbe,
	runCommandProbe,
	runRpcProbe,
	runStagedRpcProbe,
	type StagedRpcProbeOptions,
} from "./rpc.ts";
import type { CompatResult } from "./runner.ts";
import { type CompatRunner, createCompatRunner } from "./runner.ts";
import { parseSubstitutedHost, type SubstitutedHost, substitutedIdentity } from "./substituted-host.ts";
import {
	classifyAuxiliaryProbe,
	classifyCellFailure,
	classifyCellOutcome,
	classifyNormalToolPath,
	closeProbeTsreplTool,
	createProbeTsreplTool,
	executeCapturedTsrepl,
	simpleReturnValue,
} from "./tsrepl.ts";

interface CliOptions {
	mode: "fixture" | "official";
	/** A host the caller described instead of the installed set or the fixed artifact. */
	host?: string;
	artifactRoot?: string;
	bundle?: string;
	/** Output directory of `build-managed-pi-inputs.ts`: bundle and manifest in one place. */
	inputs?: string;
	bundleVersion?: string;
	commit?: string;
	out?: string;
	keep: boolean;
}

/** One tsrepl cell the fake provider hands to the model, with the timeout the caller asked for. */
interface CellScript {
	code: string;
	timeout?: number;
}

const PROBE_EXTENSION = join(import.meta.dir, "fixtures", "probe-extension.ts");
const PROVIDER_EXTENSION = join(import.meta.dir, "fixtures", "custom-provider.ts");
const PROBE_STATE_ENV = "MANAGED_PI_COMPAT_PROBE_STATE";
const PROBE_RESULT_ENV = "MANAGED_PI_COMPAT_PROBE_RESULT";
/** Labelled session states, kept out of the result file because `agent_settled` rewrites it. */
const PROBE_PURPOSE_ENV = "MANAGED_PI_COMPAT_PROBE_PURPOSE";

const FAKE_PROVIDER_ENV = "MANAGED_PI_COMPAT_FAKE_PROVIDER_URL";
const FAKE_API_KEY = "compat-fake-key";
const FAKE_PROXY = "http://compat-proxy.invalid";
/** Provider and models the fixture registers; the strong id proves a strong-phase route happened. */
const COMPAT_PROVIDER = "compat-fake";
const FAKE_MODEL_ID = "fake-model";
const STRONG_MODEL_ID = "fake-strong";
/** The fixture's deliberately small-window model, the normal role target of the fit-gate items. */
const SMALL_MODEL_ID = "fake-small";
/** Prompt markers, so the request that carried one can be matched with the model that served it. */
const PLAIN_PROMPT = "compat plain prompt answer ok";
/** Turns that only measure the role pin, so their model choice is unambiguous. */
const PINNED_PROMPT = "compat pinned role prompt answer ok";
const UNPINNED_PROMPT = "compat unpinned role prompt answer ok";
/** The turn a step's own role setting is judged on. */
const STEP_PROMPT = "compat step setting prompt answer ok";
const STRONG_PROMPT = "compat strong prompt answer ok";
/** The thinking level one `/spirits-role global normal thinking <level>` line is asked to install. */
const MODEL_PURPOSE_LEVEL = "high";
/** The turn that shows whether the role's thinking level reached the provider. */
const MODEL_PURPOSE_PROMPT = "compat thinking level prompt answer ok";
/** The bound for a command that never answers; official host 1.12.0 answers once the command finishes. */
const PURPOSE_SETTLE_MS = 1500;
/** Real provider credentials never reach a managed Pi launch started by this harness. */
const noRealCredentials: Record<string, string | undefined> = {
	ANTHROPIC_API_KEY: undefined,
	OPENAI_API_KEY: undefined,
};
const RPC_TIMEOUT_MS = 60_000;
const RLM_ABORT_AFTER_MS = 3000;
/** Wait this long after the cell tool starts, so the abort lands while the child session runs. */
const RLM_ABORT_AFTER_TOOL_MS = 1500;
/** Re-read the entries for at most this long after the abort, instead of only at `agent_settled`. */
const RLM_ABORT_POLL_MS = 15_000;
const RLM_ABORT_POLL_INTERVAL_MS = 500;
/** The child stop counts once its provider request stayed closed this long, so the write can land. */
const RLM_CHILD_STOP_SETTLE_MS = 700;
/** The held-open child reply, so the abort provably arrives while the child is still waiting. */
const RLM_CHILD_REPLY_DELAY_MS = 8000;
/**
 * The parent prompt, which the fake endpoint answers with the rlm tool call.
 *
 * It is also what tells the parent's requests from a child's: a request that carries neither this
 * prompt nor a tool result came from a session the parent spawned.
 */
const RLM_PARENT_PROMPT = "run one rlm cell";
const REPO_ROOT = resolve(import.meta.dir, "../..");
/** The product source that names the colours the startup art paints, read as text (see `readArtColorTokens`). */
const HEADER_SOURCE = join(REPO_ROOT, "packages", "spirits", "src", "branding", "header.ts");
/** The tools whose prompt declarations spirits owns, so each one has to reach the prompt. */
const SPIRITS_PROMPT_TOOLS = ["tsrepl", "manage_todos"];
/** Tools pi lists by itself, which must still be listed once spirits adds its own. */
const PI_OWN_TOOLS = ["bash", "read"];
/** One rule pi writes by itself. A rules section that only carries spirits' text has lost it. */
const PI_OWN_RULE = "Use bash for file operations like ls, rg, find";
/** The heading of the section spirits adds through its own declaration. */
const SPIRITS_SECTION_MARKER = "## spirits code-mode";

interface ProbeState {
	sessionStarted: boolean;
	tools: string[];
	commands: string[];
	hostVersion?: string;
	hostRuntime?: string;
	appName?: string;
	packageDir?: string;
	agentDir?: string;
	oldAgentDir?: string;
	apiKey?: string;
	proxy?: string;
	settingsKeys: string[];
	sessionEntries: number;
	model?: { provider: string; id: string };
	thinkingLevel?: string;
	/** Each tool's own prompt declaration, as the host reported it inside the managed process. */
	toolPrompts?: Array<{ name: string; guidelines: string[] }>;
	apis: Record<string, boolean>;
}

/** One labelled session state the probe extension recorded, with the branch it read. */
interface ProbePurposeState {
	sessionId?: string;
	sessionFile?: string;
	messageEntries?: number;
	todoEntries?: number;
	branch?: BranchRecord[];
	/** Compaction entries the host had written when the snapshot was taken, oldest first. */
	compactions?: CompactionRecord[];
	/** Set by `/compat-purpose-navigate`. */
	targetId?: string;
	moved?: boolean;
	error?: string;
}

interface ProbeResult {
	text?: string;
	isError?: boolean;
	bypassedPiHooks?: boolean;
	rlmUsage?: unknown[];
	toolRegistered?: boolean;
	direct?: unknown;
	settingsKeys?: string[];
	sessionEntries?: number;
	auth?: { stored?: { configured: boolean; source?: string }; control?: { configured: boolean; source?: string } };
	externalExtension?: { commandName: string; commandObserved: boolean };
	purposeStates?: Record<string, ProbePurposeState>;
	before?: { level?: string; model?: { provider: string; id: string }; defaults?: Record<string, string | undefined> };
	after?: { level?: string; model?: { provider: string; id: string }; defaults?: Record<string, string | undefined> };
	/** What `/compat-purpose-readback` reported: the runtime state after someone else changed it. */
	level?: string;
	model?: { provider: string; id: string };
	defaults?: Record<string, string | undefined>;
	levelChanged?: boolean;
	setModelResult?: boolean;
	defaultsChanged?: boolean;
	/** What `/compat-settings-write` reported about a persistent settings write. */
	available?: boolean;
	written?: boolean;
	detail?: string;
	error?: string;
	[key: string]: unknown;
}

/** Model the fake provider received for the first request whose messages carry `marker`. */
function modelUsedFor(
	provider: { requests: Array<{ body?: unknown; model?: string }> },
	marker: string,
): string | undefined {
	for (const request of provider.requests) {
		const body = request.body as { messages?: unknown } | undefined;
		if (!body || !JSON.stringify(body.messages ?? "").includes(marker)) continue;
		return request.model;
	}
	return undefined;
}

interface LaunchContext {
	/**
	 * The host launch prefix from the host descriptor's `launchCommand()` (design D3): the set's
	 * bundled Bun, the isolation flags, and the entry point. The caller appends its own arguments.
	 */
	command: readonly string[];
	packageDir: string;
	extensionPath: string;
	/** The version the launched host has to report. */
	piVersion: string;
	/**
	 * The managed set manifest, absent for a host the caller described by hand. A set stored before
	 * the Bun member exists is measured with the members every shape pins (design D10).
	 */
	manifest?: LegacyManagedManifest;
}

const USAGE =
	"Usage: bun scripts/managed-pi-compat/run.ts [--mode fixture|official] [--host <descriptor.json>] [--artifact-root <managed-root>] [--inputs <build-output-dir> | --bundle <path>] [--commit <sha>] [--bundle-version <version>] [--out <path>] [--keep]\nA --host descriptor is a JSON object with label, executable, packageDir, bundle, piVersion and an optional note; the run records it as a substituted host and never as fixed-artifact compatibility.\n--inputs takes the directory build-managed-pi-inputs.ts wrote, so the measured bundle and the manifest that pins its digest come from one build; --artifact-root then only supplies the host tarball.";

/**
 * A path the caller typed at their own prompt.
 *
 * The runner stages the measured extension under its work root and spawns from there, so a relative
 * `--bundle` would be read back relative to the work root and the launch would fail on a file the
 * caller can see. `~` stays expandable because the managed paths are written that way.
 */
function inputPath(value: string): string {
	return value.startsWith("~") ? expandHome(value) : resolve(value);
}

function parseArgs(args: readonly string[]): CliOptions {
	// Official is the default: a run that did not say what it measured must not quietly produce a
	// fixture-labelled result. `--mode fixture` stays available for the installed managed set.
	const options: CliOptions = { mode: "official", keep: false };
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "--keep") {
			options.keep = true;
		} else if (arg === "--mode") {
			const value = args[++index];
			if (value !== "fixture" && value !== "official") throw new Error(`Unknown mode: ${value}`);
			options.mode = value;
		} else if (arg === "--host") {
			options.host = inputPath(args[++index] ?? "");
		} else if (arg === "--artifact-root") {
			options.artifactRoot = inputPath(args[++index] ?? "");
		} else if (arg === "--bundle") {
			options.bundle = inputPath(args[++index] ?? "");
		} else if (arg === "--inputs") {
			options.inputs = inputPath(args[++index] ?? "");
		} else if (arg === "--bundle-version") {
			options.bundleVersion = args[++index];
		} else if (arg === "--commit") {
			options.commit = args[++index];
		} else if (arg === "--out") {
			options.out = inputPath(args[++index] ?? "");
		} else if (arg === "--help" || arg === "-h") {
			console.log(USAGE);
			process.exit(0);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}
	if (options.host) {
		// The descriptor says which executable, package dir and bundle to measure, so mixing it with the
		// flags that select a managed set would leave the run unsure of its own subject.
		for (const [flag, value] of [
			["--artifact-root", options.artifactRoot],
			["--bundle", options.bundle],
			["--inputs", options.inputs],
			["--bundle-version", options.bundleVersion],
			["--commit", options.commit],
		] as const) {
			if (value !== undefined) throw new Error(`--host cannot be combined with ${flag}`);
		}
	}
	if (options.inputs && options.bundle !== undefined) {
		// The inputs directory carries the bundle its own manifest pins the digest of. A second bundle
		// would leave the run unsure which file the recorded identity describes.
		throw new Error("--inputs already names the bundle its manifest pairs with; --bundle cannot be combined with it");
	}
	return options;
}

/** Read and judge the `--host` file. */
async function readSubstitutedHost(path: string): Promise<SubstitutedHost> {
	const file = Bun.file(expandHome(path));
	if (!(await file.exists())) throw new Error(`host descriptor not found: ${path}`);
	return parseSubstitutedHost(await file.text(), path, homedir());
}

function expandHome(path: string): string {
	return path.replace(/^~(?=\/|$)/, homedir());
}

function modelEvents(records: readonly RpcRecord[], type: string): RpcRecord[] {
	return records.filter((record) => record.type === type);
}

/** `setStatus` requests the host received, with the text the extension asked for. */
function statusSetRecords(records: readonly RpcRecord[]): string[] {
	return records
		.filter((record) => record.type === "extension_ui_request" && record.method === "setStatus")
		.map((record) => String((record as { statusText?: unknown }).statusText ?? ""));
}

/** `notify` requests the host received, oldest first, with the message the extension asked for. */
function notifyRecords(records: readonly RpcRecord[]): string[] {
	return records
		.filter((record) => record.type === "extension_ui_request" && record.method === "notify")
		.map((record) => String((record as { message?: unknown }).message ?? ""));
}

/**
 * Whether a command stage already saw the signal that ends it.
 *
 * The fixture host answers a command and settles the run; official host 1.12.0 answers only after
 * the command finishes, so the timeout is the bound for a command that never answers.
 */
function commandCompleted(id: string, records: readonly RpcRecord[], since: number): boolean {
	const seen = records.slice(since);
	return seen.some((record) => (record.type === "response" && record.id === id) || record.type === "agent_settled");
}

function promptCommand(id: string, message: string) {
	return { id, type: "prompt" as const, message };
}

async function readProbeState(path: string): Promise<ProbeState | undefined> {
	try {
		return JSON.parse(await readFile(path, "utf8")) as ProbeState;
	} catch {
		return undefined;
	}
}

async function readProbeResult(path: string): Promise<ProbeResult | undefined> {
	try {
		return JSON.parse(await readFile(path, "utf8")) as ProbeResult;
	} catch {
		return undefined;
	}
}

/** Run one git command in the repository and return stdout, or `undefined` when git is unavailable. */
function gitOutput(args: readonly string[]): string | undefined {
	const result = Bun.spawnSync({ cmd: ["git", ...args], cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe" });
	if (result.exitCode !== 0) return undefined;
	return result.stdout.toString();
}

/**
 * The version of the harness that produced this result.
 *
 * The measured bundle records its own `--commit`. The runner is separate code in the same checkout,
 * and a judgement change lives there, so HEAD, the digest of the working diff, and the untracked list
 * are recorded next to it.
 */
function runnerProvenance() {
	return buildRunnerProvenance({
		commit: gitOutput(["rev-parse", "HEAD"]),
		diff: gitOutput(["diff", "HEAD"]),
		status: gitOutput(["status", "--porcelain"]),
	});
}

/** Every `get_entries` response in arrival order, with only its `rlm_usage` entries kept. */
function usageReadsOf(records: readonly RpcRecord[]): Array<{ id: string; entries: Array<Record<string, unknown>> }> {
	return records
		.filter((record) => record.type === "response" && record.command === "get_entries" && record.success === true)
		.map((record) => {
			const entries = (record.data as { entries?: Array<Record<string, unknown>> } | undefined)?.entries ?? [];
			return {
				id: String(record.id ?? ""),
				entries: entries.filter((entry) => entry.type === "custom" && entry.customType === "rlm_usage"),
			};
		});
}

/**
 * The last assistant message entry the host wrote, with the fields the child-model resolution reads.
 *
 * These are the fields the deleted pin test asserted on pi's own session manager: the model that
 * answered a turn and how the turn ended. Nothing else in the entry matters to that resolution, so
 * nothing else is read here.
 */
function assistantRecordOf(
	records: readonly RpcRecord[],
): { provider?: string; model?: string; stopReason?: string } | undefined {
	const entries = records
		.filter((record) => record.type === "response" && record.command === "get_entries" && record.success === true)
		.flatMap((record) => (record.data as { entries?: Array<Record<string, unknown>> } | undefined)?.entries ?? []);
	for (let index = entries.length - 1; index >= 0; index--) {
		const entry = entries[index];
		if (entry?.type !== "message") continue;
		const message = entry.message as { role?: unknown; provider?: unknown; model?: unknown; stopReason?: unknown };
		if (message?.role !== "assistant") continue;
		return {
			provider: typeof message.provider === "string" ? message.provider : undefined,
			model: typeof message.model === "string" ? message.model : undefined,
			stopReason: typeof message.stopReason === "string" ? message.stopReason : undefined,
		};
	}
	return undefined;
}

/** How many entries carry an abort outcome, which the product stores under `entry.data`. */
function abortedUsageCount(entries: readonly Record<string, unknown>[]): number {
	return entries.filter((entry) => rlmUsageOutcome(entry) === "aborted").length;
}

/**
 * The cell's own notice for a run an outside abort cut short.
 *
 * `repl/cell.ts` renders the abort as an `AbortError` line whose message is Japanese text, so the
 * check accepts either the error name or the message and never a bare non-zero tool result.
 */
const CELL_ABORT_MARKERS = ["AbortError", "呼び出し元の中断"];

/** True when the tool result is the cell's abort notice. */
function cellReportsAbort(text: string | undefined): boolean {
	if (text === undefined) return false;
	return CELL_ABORT_MARKERS.some((marker) => text.includes(marker));
}

async function main(): Promise<number> {
	const options = parseArgs(process.argv.slice(2));
	const runner = await createCompatRunner({ mode: options.host ? "substituted" : options.mode });
	// Recorded before anything can fail, so even a partial run names the harness that ran it.
	runner.setEvidence({ runnerProvenance: runnerProvenance() });
	const recorded = new Map<string, CompatResult>();
	const run: CompatRunner["run"] = async (name, check) => {
		const result = await runner.run(name, check);
		recorded.set(name, result);
		return result;
	};
	const notRun = (name: string, detail?: string) => {
		recorded.set(name, runner.notRun(name, detail));
	};
	// The probe cell tool runs a cell child of its own. It is created here so the run can stop it on the way
	// out: a real session closes its tsrepl on `session_shutdown`, and the runner has no session to shut down.
	const localTool = createProbeTsreplTool();
	try {
		const purposesDefined = deriveRows([]);
		validateMatrix(purposesDefined);
		await run("role/clear/model matrix is internally consistent", async () => ({
			state: "confirmed",
			detail: `${purposesDefined.length} purpose rows, every row derived from a purpose definition`,
		}));

		await run("tsrepl simple cell", async () => {
			const result = await executeCapturedTsrepl(localTool, "return 1 + 1", runner.workRoot);
			return simpleReturnValue(result) === 2
				? { state: "confirmed", detail: "local probe cell returned 2 (probe bypasses Pi hooks)" }
				: { state: "failed", detail: result.text };
		});

		const transportProvider = startFakeProvider({ name: "tsrepl", arguments: { code: "return 1 + 1" } });
		try {
			await run("fake provider reaches tsrepl", async () => {
				const response = await requestFakeToolCall(transportProvider.baseUrl, "tsrepl");
				const cell = await executeCapturedTsrepl(
					localTool,
					String(response.toolCalls[0]?.arguments.code ?? "return 1 + 1"),
					runner.workRoot,
				);
				return simpleReturnValue(cell) === 2
					? { state: "confirmed", detail: "local fake provider transport only; not real-provider compatibility" }
					: { state: "failed", detail: cell.text };
			});
		} finally {
			transportProvider.stop();
		}

		await run("compatibility matrix validation", async () => {
			validateMatrix(purposesDefined);
			return { state: "confirmed", detail: "every row is derived from a purpose definition" };
		});

		// Resolve the launch context. Official mode verifies the artifact before anything is written.
		// `--inputs` is the directory `build-managed-pi-inputs.ts` wrote: the bundle, plus the manifest
		// that records its digest, both from one build.
		const inputs = options.inputs ? managedInputsPaths(options.inputs) : undefined;
		const bundle = options.bundle ?? inputs?.bundlePath;
		let launch: LaunchContext | undefined;
		// Re-checked before every spawn: a staged executable that changed after extraction must not start.
		let verifyLaunch: () => Promise<void> = async () => {};
		if (options.host) {
			// A host someone described: the same matrix, recorded under its own name, never as the fixed
			// artifact's compatibility evidence.
			const descriptor = await readSubstitutedHost(options.host);
			const bundleBytes = new Uint8Array(await Bun.file(descriptor.bundle).arrayBuffer());
			const bundleSha256 = sha256Hex(bundleBytes);
			runner.setEvidence({
				substitutedHost: substitutedIdentity(descriptor),
				bundleSha256,
				piVersion: descriptor.piVersion,
			});
			// A substituted host has no digest this check could trust as a root, so its executable goes
			// unverified and the result says so (§10.5). The bundle is the one input the run can hold fixed,
			// so every spawn re-reads it before launching.
			verifyLaunch = createBundleVerifier(descriptor.bundle, bundleSha256);
			launch = {
				command: [descriptor.executable],
				packageDir: descriptor.packageDir,
				extensionPath: descriptor.bundle,
				piVersion: descriptor.piVersion,
			};
		} else if (options.mode === "official") {
			if (!options.artifactRoot || bundle === undefined || !options.commit) {
				throw new Error("official mode requires --artifact-root, --inputs or --bundle, and --commit");
			}
			const artifact: OfficialArtifact = await loadOfficialArtifact({
				artifactRoot: expandHome(options.artifactRoot),
				workRoot: runner.workRoot,
				manifestPath: inputs?.manifestPath,
			});
			await writeOverlayPackage(artifact.packageDir, artifact.manifest.overlay.sha256);
			const bundleSha256 = sha256Hex(new Uint8Array(await Bun.file(bundle).arrayBuffer()));
			// The bundle must be the extension the manifest pairs with this artifact, or the run would
			// measure some other commit and still report itself as official.
			assertOfficialBundleSha(artifact.manifest, bundleSha256);
			verifyLaunch = createOfficialLaunchVerifier(artifact);
			const identity = buildOfficialIdentity({
				manifest: artifact.manifest,
				manifestSha256: artifact.manifestSha256,
				artifactSha256: artifact.artifactSha256,
				executableSha256: artifact.executableSha256,
				bunVersion: artifact.bunVersion,
				bundleSha256,
				bundleVersion: options.bundleVersion ?? artifact.manifest.extension.version,
				targetCommit: options.commit,
				workingTreeClean: runner.evidence.runnerProvenance?.clean,
			});
			runner.setEvidence(identity);
			launch = {
				command: artifact.launchCommand,
				packageDir: artifact.packageDir,
				extensionPath: bundle,
				piVersion: artifact.manifest.pi.version,
				manifest: artifact.manifest,
			};
		} else {
			const artifactRoot = options.artifactRoot ? expandHome(options.artifactRoot) : managedRoot();
			const setId = await readCurrentSet(artifactRoot);
			if (setId) {
				// A bundle the caller built (by `--bundle` or by `--inputs`) stages a set around it, so the run
				// measures the code under review instead of the release that happens to be installed. Without
				// one the run measures the installed set, which is what this mode has always meant.
				const verified = bundle
					? (await stageFixtureBundle({ artifactRoot, setId, bundle, workRoot: runner.workRoot })).set
					: await verifyManagedSet(artifactRoot, setId);
				launch = {
					command: stagedLaunchCommand(verified),
					packageDir: verified.packageDir,
					extensionPath: verified.extensionPath,
					piVersion: verified.manifest.pi.version,
					manifest: verified.manifest,
				};
			}
		}
		// Which extension the run actually launched, recorded with the result: a matrix row that cannot say
		// what it measured cannot be compared with another run.
		let measuredExtension: { path: string; sha256: string } | undefined;
		if (launch) {
			const bytes = new Uint8Array(await Bun.file(launch.extensionPath).arrayBuffer());
			measuredExtension = { path: launch.extensionPath, sha256: sha256Hex(bytes) };
		}

		const processItems = [
			"managed extension load",
			"agent dir precedence",
			"package dir decoy does not change identity",
			"help touches only the isolated home",
			"api key and proxy survive",
			"bundled SKILL.md is raw markdown",
			"host version",
			HOST_VERIFICATION_ITEM,
			"startup art colours resolve distinctly",
			"system prompt keeps pi defaults and spirits additions",
			"managed tsrepl simple cell",
			"managed tsrepl Bun.Transpiler cell",
			"managed tsrepl node:vm cell",
			"cell failure is not reported as a load failure",
			"model tool call reaches tsrepl",
			"direct execute probe is auxiliary",
			"no real credentials are read",
			"rlm child creation",
			"rlm child answer",
			"rlm child usage",
			"rlm child abort",
			"rlm child model comes from the answering response",
			"rlm physical model child",
			"rlm auto parent",
			"data read compatibility",
			"auth read compatibility",
			"external extension read compatibility",
			"dedicated Pi write path",
			"existing agent dir write-back compatibility",
			"settings write compatibility",
			"role/clear/model matrix",
			CLEAR_BOUNDARY_ITEMS.automaticCompaction,
			CLEAR_BOUNDARY_ITEMS.manualCompaction,
			CLEAR_BOUNDARY_ITEMS.fork,
			CLEAR_BOUNDARY_ITEMS.treeMove,
			CLEAR_BOUNDARY_ITEMS.resume,
			FIT_GATE_ITEMS.aheadCompaction,
			FIT_GATE_ITEMS.blocked,
			FIT_GATE_ITEMS.singleCompaction,
		];
		if (!launch) {
			for (const name of processItems) {
				notRun(name, options.mode === "official" ? "official artifact unavailable" : "no current managed set");
			}
		} else {
			try {
				// Extraction and digest checks are preconditions of an official run, so they are recorded as
				// an observation too: a run that measured the installed set or a described host says which.
				await run(HOST_VERIFICATION_ITEM, async () => {
					if (options.host !== undefined) {
						// What a substituted run did not check belongs in its result: there is no digest this
						// check trusts for someone else's build, so the executable goes unverified. The bundle is
						// the input the run can still hold fixed, and it is re-read before every spawn.
						return {
							state: "not-run" as const,
							detail: `the run measured the substituted host ${options.host}; its executable was not verified, while the measured bundle was re-checked before every spawn`,
						};
					}
					if (options.mode !== "official") {
						return {
							state: "not-run" as const,
							detail:
								"the run measured the installed managed set; no fixed artifact was extracted and no bundle was asserted against a manifest",
						};
					}
					const identity = runner.evidence;
					return {
						state: "confirmed" as const,
						detail: `artifact and bundle digests matched the manifest before any launch (${String(identity.artifactSha256).slice(0, 12)}, bundle ${String(identity.bundleSha256).slice(0, 12)}); every spawn re-checks the executable`,
						data: {
							artifactSha256: identity.artifactSha256,
							executableSha256: identity.executableSha256,
							bundleSha256: identity.bundleSha256,
							manifestSetId: identity.manifestSetId,
						},
					};
				});
				const managedEnv = (extra: Record<string, string | undefined> = {}) =>
					computeManagedEnv({
						env: runner.env({
							ANTHROPIC_API_KEY: FAKE_API_KEY,
							HTTPS_PROXY: FAKE_PROXY,
							...extra,
						}),
						agentDir: runner.agentDir,
						packageDir: launch.packageDir,
					});
				const baseEnv = managedEnv({ [PROBE_STATE_ENV]: join(runner.workRoot, "probe-state.json") });
				// `--no-extensions` keeps unrelated code out of every measurement. The one item that asks
				// whether an external extension in the agent dir gets loaded drops it, because that flag is
				// exactly what stops the host from reading those files.
				const launchCommand = (
					extraExtensions: readonly string[] = [],
					agentExtensions = false,
					sessionFile?: string,
				) => [
					...launch.command,
					"--mode",
					"rpc",
					...(sessionFile === undefined ? ["--no-session"] : ["--session", sessionFile]),
					...(agentExtensions ? [] : ["--no-extensions"]),
					"-e",
					PROBE_EXTENSION,
					...extraExtensions.flatMap((path) => ["-e", path]),
				];
				// Every spawn re-verifies the launch target first, so a verification failure stops the run
				// before a process starts rather than producing an unlabelled measurement.
				const rpcProbe = async (options: RpcProbeOptions) => {
					await verifyLaunch();
					return runRpcProbe(options);
				};
				const stagedProbe = async (options: StagedRpcProbeOptions) => {
					await verifyLaunch();
					return runStagedRpcProbe(options);
				};
				const abortProbe = async (options: Parameters<typeof runAbortRpcProbe>[0]) => {
					await verifyLaunch();
					return runAbortRpcProbe(options);
				};
				const processProbe = async (options: Parameters<typeof runCommandProbe>[0]) => {
					await verifyLaunch();
					return runCommandProbe(options);
				};
				// The redacted existing agent dir becomes the storage the dedicated Pi reads, so the read
				// items measure settings, auth, sessions, and an external extension through that runtime.
				const seededAgentFiles = await seedRedactedAgentFixture(runner.agentDir);
				const loadRun = await rpcProbe({
					command: launchCommand([launch.extensionPath]),
					cwd: runner.workRoot,
					env: baseEnv,
					requests: [
						{ id: "state-1", type: "get_state" },
						{ id: "commands-1", type: "get_commands" },
					],
					timeoutMs: RPC_TIMEOUT_MS,
				});
				const state = await readProbeState(String(baseEnv[PROBE_STATE_ENV]));
				const sessionStarted = findResponse(loadRun.records, "get_state")?.success === true;
				const toolNames = state?.tools ?? [];
				await run("managed extension load", async () => ({
					...classifyExtensionLoad({ sessionStarted, tools: toolNames, stderr: loadRun.stderr }),
					log: { command: launchCommand([launch.extensionPath]), stderr: loadRun.stderr },
				}));
				await run("agent dir precedence", async () =>
					state
						? classifyEnv(
								{
									agentDir: state.agentDir,
									packageDir: state.packageDir,
									appName: state.appName,
									version: state.hostVersion,
									packageDirDecoyUsed: state.packageDir !== launch.packageDir,
									apiKey: state.apiKey,
									proxy: state.proxy,
								},
								{ agentDir: runner.agentDir, version: launch.piVersion },
							)
						: { state: "not-run", detail: "the probe did not report its environment" },
				);
				await run("help touches only the isolated home", async () => {
					const before = new Set(listFiles(runner.home));
					const help = await processProbe({
						command: [...launch.command, "--help"],
						cwd: runner.workRoot,
						env: baseEnv,
						timeoutMs: RPC_TIMEOUT_MS,
					});
					const after = listFiles(runner.home);
					const all = [...before, ...after];
					return {
						...classifyHelpSideEffects(all, runner.home),
						data: { exitCode: help.exitCode },
					};
				});
				await run("api key and proxy survive", async () =>
					state
						? classifyPreservedEnv(
								{ apiKey: state.apiKey, proxy: state.proxy },
								{ apiKey: FAKE_API_KEY, proxy: FAKE_PROXY },
							)
						: { state: "not-run", detail: "the probe did not report its environment" },
				);
				const decoy = join(runner.workRoot, "decoy-package");
				await mkdir(decoy, { recursive: true });
				await writeFile(
					join(decoy, "package.json"),
					JSON.stringify({ name: "decoy", version: "9.9.9", piConfig: { name: "decoy", configDir: ".pi" } }),
				);
				await run("package dir decoy does not change identity", async () => {
					const version = await processProbe({
						command: [...launch.command, "--version"],
						cwd: runner.workRoot,
						env: managedEnv({ PI_PACKAGE_DIR: decoy }),
						timeoutMs: RPC_TIMEOUT_MS,
					});
					const output = version.stdout.trim();
					return output.includes(launch.piVersion) && !output.includes("9.9.9")
						? { state: "confirmed", detail: "the decoy package dir did not change the version" }
						: { state: "failed", detail: `version output was ${output || version.stderr.trim()}` };
				});
				await run("bundled SKILL.md is raw markdown", async () => {
					// The written path is the proof that the storage in use is the isolated agent dir.
					const skills = listFiles(runner.agentDir).filter((path) => path.endsWith("SKILL.md"));
					const skill = skills[0];
					const bundled = skills.filter((path) => path.includes("bundled-skills")).length;
					return skill
						? {
								...classifyWrittenMarkdown(skill),
								data: { isolatedAgentDir: runner.agentDir, bundledSkillFiles: bundled, firstSkillFile: skill },
							}
						: { state: "not-run", detail: "the session did not write a bundled SKILL.md" };
				});
				await run("host version", async () =>
					state
						? classifyHostVersion(state.hostVersion, launch.piVersion)
						: { state: "not-run", detail: "the probe did not report the host version" },
				);
				// The colours of the startup art are the host's, not spirits': the header asks the running
				// theme for four named colours, and the artifact ships the theme. Reading the theme file the
				// artifact carries is the only way to see a rename or a collision without the theme loader,
				// which the published package does not export.
				await run("startup art colours resolve distinctly", async () => {
					const tokens = readArtColorTokens(await Bun.file(HEADER_SOURCE).text());
					const themes = observeThemeArtColours(launch.packageDir, tokens);
					return {
						...classifyThemeArtColours(themes, tokens),
						data: { tokens, packageDir: launch.packageDir, themes },
					};
				});
				// Cell execution goes through the normal model-to-tool path: the fake provider issues
				// the tool call and the runner reads the observed tool result.
				const cell = async (name: string, code: string, expected: unknown) => {
					const cellProvider = startFakeProvider({ name: "tsrepl", arguments: { code } });
					try {
						return await run(name, async () => {
							const result = await rpcProbe({
								command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
								cwd: runner.workRoot,
								env: {
									...baseEnv,
									[FAKE_PROVIDER_ENV]: cellProvider.baseUrl,

									ANTHROPIC_API_KEY: undefined,
									OPENAI_API_KEY: undefined,
								},
								requests: [
									{ id: "model-1", type: "set_model", provider: "compat-fake", modelId: "fake-model" },
									promptCommand("prompt-1", "run one tsrepl cell"),
								],
								timeoutMs: RPC_TIMEOUT_MS,
								waitFor: (records) => modelEvents(records, "agent_settled").length > 0,
							});
							const end = modelEvents(result.records, "tool_execution_end").find(
								(record) => record.toolName === "tsrepl",
							);
							const text = toolResultText(end?.result);
							// The cell ran through pi's tool path, so there is no bypass to report and the
							// reader takes only what it uses.
							const value = simpleReturnValue({ text, isError: end?.isError === true });
							return classifyCellOutcome({
								value,
								expected,
								isError: end?.isError === true,
								text,
								fixtureHost: runner.mode === "fixture",
							});
						});
					} finally {
						cellProvider.stop();
					}
				};
				await cell("managed tsrepl simple cell", "return 1 + 1", 2);
				await cell("managed tsrepl Bun.Transpiler cell", "const n: number = 2; return n", 2);
				await cell(
					"managed tsrepl node:vm cell",
					"const vm = await use('node:vm'); return vm.runInNewContext('1 + 2')",
					3,
				);
				await run("cell failure is not reported as a load failure", async () => {
					const failureProvider = startFakeProvider({
						name: "tsrepl",
						arguments: { code: "throw new Error('cell boom')" },
					});
					try {
						const result = await rpcProbe({
							command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
							cwd: runner.workRoot,
							env: {
								...baseEnv,
								[FAKE_PROVIDER_ENV]: failureProvider.baseUrl,
								ANTHROPIC_API_KEY: undefined,
								OPENAI_API_KEY: undefined,
							},
							requests: [
								{ id: "model-1", type: "set_model", provider: "compat-fake", modelId: "fake-model" },
								promptCommand("prompt-1", "run one failing tsrepl cell"),
							],
							timeoutMs: RPC_TIMEOUT_MS,
							waitFor: (records) => modelEvents(records, "agent_settled").length > 0,
						});
						const end = modelEvents(result.records, "tool_execution_end").find(
							(record) => record.toolName === "tsrepl",
						);
						return classifyCellFailure(
							end?.isError === true && toolResultText(end?.result).includes("cell boom"),
							runner.mode === "fixture",
						);
					} finally {
						failureProvider.stop();
					}
				});

				// The cell child. What running cells in another process buys is only visible from outside a
				// single cell: a failure that escapes the cell, a cell that cannot be stopped, a host that dies
				// mid-cell, and a project that must not reach the cell. Each item drives its own Pi so one
				// failure cannot explain the next, and every cell goes through the model-to-tool path.
				const cellTurn =
					(cells: readonly CellScript[]) =>
					(body: unknown): FakeReply => {
						const messages = (body as { messages?: Array<{ role?: string }> } | undefined)?.messages ?? [];
						const answered = messages.filter((message) => message.role === "tool").length;
						const cell = cells[answered];
						if (cell === undefined) return { kind: "text", text: "done" };
						return {
							kind: "tool-call",
							toolCall: {
								name: "tsrepl",
								arguments:
									cell.timeout === undefined
										? { code: cell.code }
										: { code: cell.code, timeout: cell.timeout },
							},
						};
					};
				const cellSession = async (
					cells: readonly CellScript[],
					options: {
						cwd?: string;
						killWhen?: StagedRpcProbeOptions["externalKillWhen"];
					} = {},
				) => {
					const sessionProvider = startFakeProvider(
						{ name: "tsrepl", arguments: { code: cells[0]?.code ?? "" } },
						{ reply: cellTurn(cells) },
					);
					try {
						const session = await stagedProbe({
							command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
							cwd: options.cwd ?? runner.workRoot,
							env: {
								...baseEnv,
								[FAKE_PROVIDER_ENV]: sessionProvider.baseUrl,
								ANTHROPIC_API_KEY: undefined,
								OPENAI_API_KEY: undefined,
							},
							stages: [
								{
									requests: [
										{ id: "model-1", type: "set_model", provider: "compat-fake", modelId: "fake-model" },
										promptCommand("prompt-1", "run the tsrepl cells"),
									],
									// The session is over when every cell answered. A probe that kills the host never
									// gets there and finishes on its own timeout instead.
									waitFor: (records) => observedCells(records).length >= cells.length,
									// Bounded below the general RPC timeout: a host that runs no cell has to stop costing
									// the run, because a cell that never answers leaves nothing else to end the stage.
									timeoutMs: CELL_SESSION_TIMEOUT_MS,
								},
							],
							externalKillWhen: options.killWhen,
							timeoutMs: RPC_TIMEOUT_MS,
						});
						return session;
					} finally {
						sessionProvider.stop();
					}
				};
				// A fixture host answers tool calls without evaluating cell code, so no cell child is ever
				// started and these items would measure the fixture. They are a named gap there, and a probe is
				// not even launched: waiting for cells that cannot answer would cost the whole run.
				const cellChildGap = (): { state: "not-run"; detail: string } | undefined =>
					runner.mode === "fixture"
						? {
								state: "not-run",
								detail:
									"the fixture host accepts tool calls without executing cell code, so it starts no cell child",
							}
						: undefined;
				const tsreplStarts = (records: readonly RpcRecord[]): number =>
					records.filter((record) => record.type === "tool_execution_start" && record.toolName === "tsrepl")
						.length;

				await run("tsrepl cell child survives an escaped failure", async () => {
					const gap = cellChildGap();
					if (gap !== undefined) return gap;
					// A spawn whose program cannot be found reports itself on the `error` event, and a cell that
					// only waits for `exit` never sees it. The failure has to land inside the cell result, which
					// means the host is the thing that stays alive.
					const crashFile = join(runner.agentDir, "crashes.json");
					const before = (await countCrashRecords(crashFile)) ?? 0;
					const session = await cellSession([{ code: SPAWN_ENOENT_CELL }, { code: FOLLOW_UP_CELL }]);
					const after = (await countCrashRecords(crashFile)) ?? 0;
					const judgement = classifyEscapedFailure(observedCells(session.records), before, after);
					return {
						state: judgement.holds ? ("confirmed" as const) : ("failed" as const),
						detail: `${judgement.detail} (crash records in ${crashFile}: ${before} before, ${after} after)`,
						data: { ...judgement.data, exitCode: session.exitCode },
					};
				});

				await run("tsrepl cell cut short by timeout loses its state", async () => {
					const gap = cellChildGap();
					if (gap !== undefined) return gap;
					// The loop starts after an `await`, so nothing inside the cell can be interrupted: only the
					// parent cutting the child over, and saying so, is a correct answer. The pid cells bracket the
					// cut-off: the same pid on both sides would mean the child came back with its state, which is
					// the thing this item promises cannot happen.
					const session = await cellSession([
						{ code: CHILD_PID_CELL },
						{ code: UNSTOPPABLE_CELL, timeout: UNSTOPPABLE_CELL_TIMEOUT_MS },
						{ code: FOLLOW_UP_CELL },
					]);
					const observed = observedCells(session.records);
					const judgement = classifyCutOffCell(observed, tsreplStarts(session.records), {
						before: numberFromCellText(observed[0]?.text ?? ""),
						after: numberFromCellText(observed[2]?.text ?? ""),
					});
					return {
						state: judgement.holds ? ("confirmed" as const) : ("failed" as const),
						detail: judgement.detail,
						data: { ...judgement.data, exitCode: session.exitCode },
					};
				});

				await run("no orphan cell child when the host is killed", async () => {
					const gap = cellChildGap();
					if (gap !== undefined) return gap;
					// The host has to die while its cell child is still there, and no polite request produces
					// that. The child outlives the cell it ran, so the probe reads the child's pid out of one
					// cell and SIGKILLs the host on the spot, then times how long the child takes to go away.
					const session = await cellSession([{ code: CHILD_PID_CELL }], {
						killWhen: (records) => observedCells(records).length >= 1,
					});
					const reported = numberFromCellText(observedCells(session.records)[0]?.text ?? "") ?? Number.NaN;
					const pollStartedAt = Date.now();
					const goneAfterMs =
						session.killedAt === undefined ? null : await waitForPidExit(reported, ORPHAN_LIMIT_MS);
					const sinceKill = session.killedAt === undefined ? 0 : Math.max(0, pollStartedAt - session.killedAt);
					const judgement = classifyOrphan(
						reported,
						goneAfterMs === null ? null : goneAfterMs + sinceKill,
						ORPHAN_LIMIT_MS,
					);
					return {
						state: judgement.holds ? ("confirmed" as const) : ("failed" as const),
						detail: judgement.detail,
						data: {
							...judgement.data,
							hostKilled: session.killedAt !== undefined,
							hostExitCode: session.exitCode,
							stillAlive: alivePids([reported]),
						},
					};
				});

				await run("cell child ignores the project .env and preload", async () => {
					const gap = cellChildGap();
					if (gap !== undefined) return gap;
					// The project is only a real test if the cell actually stands in it, so the same cell reports
					// whether it can see the `.env` file while reading nothing from it.
					const project = await makeCellProject();
					try {
						const session = await cellSession([{ code: projectProbeCell(project.markerDir) }], {
							cwd: project.dir,
						});
						const observed = observedCells(session.records)[0];
						if (observed === undefined || observed.isError) {
							return {
								state: "failed" as const,
								detail: `the probe cell did not report the project: ${observed?.text.slice(0, 200) ?? "no result"}`,
								data: { stderr: session.stderr.slice(0, 300) },
							};
						}
						const seen = parseProjectProbe(observed.text);
						if (seen === null) {
							return {
								state: "failed" as const,
								detail: `the probe cell did not answer with the project report: ${observed.text.slice(0, 200)}`,
							};
						}
						if (seen.sawProjectEnvFile !== true) {
							return {
								state: "not-run" as const,
								detail: `the cell ran in ${seen.cwd ?? "an unknown directory"}, which is not the project directory`,
								data: { projectDir: project.dir, ...seen },
							};
						}
						const judgement = classifyProjectFiles(seen.env, seen.ownPreloadMarker);
						return {
							state: judgement.holds ? ("confirmed" as const) : ("failed" as const),
							detail: judgement.detail,
							data: { ...judgement.data, projectMarkers: seen.markers, cwd: seen.cwd },
						};
					} finally {
						await project.dispose();
					}
				});

				await run("tsrepl cell child observations", async () => {
					const gap = cellChildGap();
					if (gap !== undefined) return gap;
					// Three numbers, no threshold: the first cell of a session pays for the child's start-up, the
					// second one runs in a warm child, and the embedded body is what the bundle carries. A value
					// that moves is a fact for the report, not a build failure.
					const session = await cellSession([{ code: CHILD_MEMORY_CELL }, { code: CHILD_MEMORY_CELL }]);
					const observed = observedCells(session.records);
					const spans = cellAnswerSpans(session.records);
					const rssBytes = numberFromCellText(observed[0]?.text ?? "");
					// Bytes, not UTF-16 code units: the build log reports the same number with `Buffer.byteLength`,
					// and the body carries Japanese strings so the two would disagree (d-verify2 W-5).
					const childBodyBytes = Buffer.byteLength(
						await buildChildBody(runner.evidence.bundleVersion ?? "0.0.0"),
						"utf8",
					);
					const judgement = classifyChildObservations({
						firstAnswerMs: spans[0] ?? null,
						warmAnswerMs: spans[1] ?? null,
						rssBytes: Number.isFinite(rssBytes) ? rssBytes : null,
						childBodyBytes,
					});
					return {
						state: judgement.holds ? ("confirmed" as const) : ("failed" as const),
						detail: judgement.detail,
						data: { ...judgement.data, cells: observed.length },
					};
				});

				// Existing-data reads run before any later item rewrites the agent dir, over the redacted
				// fixture copied into the isolated storage, so settings, auth, sessions, and an external
				// extension are all read through the dedicated Pi runtime.
				const probeOnce = async (
					requestId: string,
					command: string,
					resultFile: string,
					extraExtensions: readonly string[] = [],
					extraEnv: Record<string, string | undefined> = {},
					agentExtensions = false,
				) => {
					const spawn = launchCommand([...extraExtensions, launch.extensionPath], agentExtensions);
					const resultPath = join(runner.workRoot, resultFile);
					const result = await rpcProbe({
						command: spawn,
						cwd: runner.workRoot,
						env: { ...baseEnv, [PROBE_RESULT_ENV]: resultPath, ...extraEnv },
						requests: [promptCommand(requestId, command)],
						timeoutMs: RPC_TIMEOUT_MS,
					});
					return { probe: await readProbeResult(resultPath), log: { command: spawn, stderr: result.stderr } };
				};
				await run("data read compatibility", async () => {
					const { probe, log } = await probeOnce("data-read-1", "/compat-data-read", "data-read.json");
					return {
						...classifyDedicatedRead({
							settingsKeys: probe?.settingsKeys ?? [],
							sessionEntries: probe?.sessionEntries ?? 0,
						}),
						data: {
							seededAgentFiles: seededAgentFiles.length,
							settingsKeys: probe?.settingsKeys ?? [],
							sessionEntries: probe?.sessionEntries ?? 0,
						},
						log,
					};
				});
				const sources = await probeOnce("data-sources-1", "/compat-data-sources", "data-sources.json");
				await run("auth read compatibility", async () => ({
					...classifyAuthRead(sources.probe?.auth ?? {}),
					data: sources.probe?.auth,
					log: sources.log,
				}));
				const externalSources = await probeOnce(
					"data-sources-2",
					"/compat-data-sources",
					"data-sources-external.json",
					[],
					{},
					true,
				);
				await run("external extension read compatibility", async () => ({
					...classifyExternalExtensionRead({
						commandObserved: externalSources.probe?.externalExtension?.commandObserved === true,
						commandName: externalSources.probe?.externalExtension?.commandName ?? "compat-redacted-command",
					}),
					data: { commands: externalSources.probe?.commands },
					log: externalSources.log,
				}));
				await run("dedicated Pi write path", async () => {
					const write = await probeOnce("data-write-1", "/compat-data-write", "data-write.json");
					const model = await probeOnce("model-write-1", "/compat-model-write", "model-write.json");
					return {
						...classifyDedicatedWrite({
							sessionWritten: write.probe?.sessionWritten === true,
							sessionReadBack: write.probe?.sessionReadBack === true,
							modelChanged: model.probe?.modelChanged === true,
							thinkingLevelChanged: model.probe?.thinkingLevelChanged === true,
						}),
						log: write.log,
					};
				});
				// The dedicated Pi write path says nothing about writing back into an existing agent dir, so
				// that stays its own item and never inherits a verdict from the write path above.
				await run("existing agent dir write-back compatibility", async () =>
					classifyWriteBackCompatibility({ proven: false }),
				);
				await run("settings write compatibility", async () => {
					const { probe, log } = await probeOnce(
						"settings-write-1",
						"/compat-settings-write",
						"settings-write.json",
					);
					return {
						...classifySettingsWrite({
							available: probe?.available === true,
							written: probe?.written,
							error: probe?.error,
						}),
						log,
					};
				});

				const provider = startFakeProvider(
					{ name: "tsrepl", arguments: { code: "return 1 + 1" } },
					{ finalAnswerAfterToolResult: "finished" },
				);
				try {
					await run("model tool call reaches tsrepl", async () => {
						const result = await rpcProbe({
							command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
							cwd: runner.workRoot,
							env: {
								...baseEnv,
								[FAKE_PROVIDER_ENV]: provider.baseUrl,
								ANTHROPIC_API_KEY: undefined,
								OPENAI_API_KEY: undefined,
							},
							requests: [
								{ id: "model-1", type: "set_model", provider: "compat-fake", modelId: "fake-model" },
								promptCommand("prompt-1", "run one tsrepl cell"),
							],
							timeoutMs: RPC_TIMEOUT_MS,
							waitFor: (records) => modelEvents(records, "agent_settled").length > 0,
						});
						return {
							...classifyNormalToolPath(result.records, "tsrepl"),
							log: {
								command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
								stderr: result.stderr,
							},
						};
					});
					// The auxiliary item no longer depends on capturing another extension's registration:
					// it reports what the dedicated Pi's own tool inventory shows and that no tool
					// definition is reachable for a direct `execute`.
					await run("direct execute probe is auxiliary", async () => {
						const resultPath = join(runner.workRoot, "auxiliary-probe.json");
						const command = launchCommand([launch.extensionPath]);
						const result = await rpcProbe({
							command,
							cwd: runner.workRoot,
							env: { ...baseEnv, [PROBE_RESULT_ENV]: resultPath },
							requests: [promptCommand("aux-1", "/compat-auxiliary")],
							timeoutMs: RPC_TIMEOUT_MS,
						});
						const observed = await readProbeResult(resultPath);
						return {
							...classifyAuxiliaryProbe({ toolRegistered: observed?.toolRegistered === true }),
							log: { command, stderr: result.stderr },
						};
					});
					await run("no real credentials are read", async () => {
						const authorization = provider.requests.map((request) => request.authorization ?? "");
						return authorization.every((value) => value === "Bearer fake" || value === "")
							? { state: "confirmed", detail: "only the fake bearer token was sent" }
							: { state: "failed", detail: "a non-fake authorization header reached the fake provider" };
					});
					// The prompt the provider received is where pi's own builder and spirits' declarations
					// meet, which is what the deleted pin test judged against pi's builder in-process. Both
					// directions stay measured here: pi's defaults survive what spirits adds, and what spirits
					// declares arrives. The digest is recorded rather than asserted, because the prompt names
					// the working directory and so differs between runs.
					await run("system prompt keeps pi defaults and spirits additions", async () => {
						const request = provider.requests[0];
						return classifySystemPrompt({
							prompt: extractSystemPrompt(request?.body),
							spiritsTools: SPIRITS_PROMPT_TOOLS,
							declared: state?.toolPrompts ?? [],
							piTools: PI_OWN_TOOLS,
							piRule: PI_OWN_RULE,
							sectionMarker: SPIRITS_SECTION_MARKER,
							reason:
								request === undefined
									? "the fake provider recorded no request around the tool call"
									: undefined,
						});
					});

					// rlm: the child inherits the parent model, so the fixture must make both the
					// physical model and `spirits/auto` resolvable. The child runs through the normal
					// model-to-tool path; `rlm_usage` is read back through the dedicated Pi's entries.
					const physicalModel = { provider: "compat-fake", modelId: "fake-model" };
					const autoModel = { provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID };
					interface RlmCellRun {
						text: string;
						isError: boolean;
						/** The entries the probe extension recorded at the run's `agent_settled`. */
						usageAtSettled: Array<Record<string, unknown>>;
						/** Every `get_entries` read in arrival order: the abort run polls, so the last one is after the stop. */
						usageReads: Array<{ id: string; entries: Array<Record<string, unknown>> }>;
						stderr: string;
						records: readonly RpcRecord[];
						/** Whether this run wrote an abort request to the host stdin. */
						abortSent?: boolean;
						/** How the host answered the abort request, for the run that sent one. */
						abortAccepted?: boolean;
					}
					const runRlmCell = async (
						model: { provider: string; modelId: string },
						cellProvider: { baseUrl: string },
						resultPath: string,
						options: {
							abortAfterMs?: number;
							abortAfterEventMs?: number;
							/** Re-read the entries until this reports the child stopped, then take one final read. */
							childStopped?: () => boolean;
						} = {},
					): Promise<RlmCellRun> => {
						const requests = [
							{ id: "model-rlm", type: "set_model", provider: model.provider, modelId: model.modelId },
							promptCommand("rlm-1", RLM_PARENT_PROMPT),
						];
						const settleRequests = [{ id: "entries-rlm", type: "get_entries" }];
						const env = {
							...baseEnv,
							[FAKE_PROVIDER_ENV]: cellProvider.baseUrl,
							[PROBE_RESULT_ENV]: resultPath,
							ANTHROPIC_API_KEY: undefined,
							OPENAI_API_KEY: undefined,
						};
						const command = launchCommand([PROVIDER_EXTENSION, launch.extensionPath]);
						const result =
							options.abortAfterMs !== undefined
								? await abortProbe({
										command,
										cwd: runner.workRoot,
										env,
										requests,
										abortRequest: { id: "abort-rlm", type: "abort" },
										abortAfterMs: options.abortAfterMs,
										abortAfterEventMs: options.abortAfterEventMs,
										abortWhen: (records) => records.some((record) => record.type === "tool_execution_start"),
										timeoutMs: RPC_TIMEOUT_MS,
										// A run that was cut short keeps writing after `agent_settled`, so the reads
										// continue until the child's own provider request closes or the poll window ends.
										// Only a run that can create a child polls: a fixture host never does.
										poll:
											options.childStopped === undefined
												? undefined
												: {
														request: { id: "entries-poll", type: "get_entries" },
														intervalMs: RLM_ABORT_POLL_INTERVAL_MS,
														timeoutMs: RLM_ABORT_POLL_MS,
														until: options.childStopped,
													},
									})
								: await rpcProbe({
										command,
										cwd: runner.workRoot,
										env,
										requests,
										timeoutMs: RPC_TIMEOUT_MS,
										waitFor: (records) => modelEvents(records, "agent_settled").length > 0,
										settleRequests,
									});
						const endRecord = modelEvents(result.records, "tool_execution_end").find(
							(record) => record.toolName === "tsrepl",
						);
						const fileResult = await readProbeResult(resultPath);
						const abortResponse = result.records.find(
							(record) =>
								record.type === "response" && (record.command === "abort" || record.id === "abort-rlm"),
						);
						return {
							text: toolResultText(endRecord?.result),
							isError: endRecord?.isError === true,
							usageAtSettled: Array.isArray(fileResult?.rlmUsage)
								? (fileResult?.rlmUsage as Array<Record<string, unknown>>)
								: [],
							usageReads: usageReadsOf(result.records),
							stderr: result.stderr,
							records: result.records,
							...(options.abortAfterMs === undefined
								? {}
								: {
										abortSent: result.abortSent === true,
										...(abortResponse === undefined
											? {}
											: { abortAccepted: abortResponse.success !== false }),
									}),
						};
					};

					// An rlm child loads no extensions, but it is created inside the parent's process and resolves
					// its agent dir with the host's own getAgentDir(), which the managed launch pins to the
					// isolated agent dir. A run that put the fixture only in <home>/.pi/agent failed with
					// "No API key found for compat-fake" while the same run with the fixture only in the isolated
					// agent dir answered, so no extra child directory is written.
					// The same cell runs in the parent and, through rlm, in the child. The parent is the
					// request that carries the harness prompt; anything else is a child request and gets a
					// plain text answer, so a child never recurses into another rlm call.
					const rlmCellCode = 'return await rlm("child task")';
					const rlmToolCall: FakeToolCall = { name: "tsrepl", arguments: { code: rlmCellCode } };
					const rlmReply =
						(childDelayMs: number) =>
						(body: unknown): FakeReply => {
							// A tool result means the cell already ran, so end the run instead of calling the
							// tool again forever.
							const messages = (body as { messages?: Array<{ role?: string }> } | undefined)?.messages ?? [];
							if (messages.some((message) => message.role === "tool")) return { kind: "text", text: "finished" };
							return JSON.stringify(body ?? "").includes(RLM_PARENT_PROMPT)
								? { kind: "tool-call", toolCall: rlmToolCall }
								: { kind: "text", text: "child answer", delayMs: childDelayMs };
						};
					// The child request is the one that asked for the held-open reply, so the provider's own
					// record names the child traffic without reading request bodies.
					const childRequestsOf = (requests: readonly FakeProviderRequest[]) =>
						requests.filter((request) => request.delayMs === RLM_CHILD_REPLY_DELAY_MS);
					// The model the child asked for, which is the whole `rlm auto parent` judgement: a parent that
					// resolved its selection sends a physical model, one that did not sends nothing at all.
					const childRequestedModel = (requests: readonly FakeProviderRequest[]): string | undefined => {
						for (const request of requests) {
							const messages =
								(request.body as { messages?: Array<{ role?: string }> } | undefined)?.messages ?? [];
							if (messages.some((message) => message.role === "tool")) continue;
							if (JSON.stringify(request.body ?? "").includes(RLM_PARENT_PROMPT)) continue;
							return request.model;
						}
						return undefined;
					};
					// A failed cell returns its error text, which is not a child answer. Reading it as one would
					// confirm an item whose child never ran.
					const answerOf = (run: RlmCellRun | undefined): string | undefined =>
						run !== undefined && !run.isError ? run.text : undefined;
					/**
					 * A predicate reporting that the child stopped: every child request closed and stayed closed
					 * long enough for the detached continuation to write its entry before the final read.
					 */
					const childStoppedFor = (collect: () => readonly FakeProviderRequest[]) => (): boolean => {
						const seen = childRequestsOf(collect());
						if (seen.length === 0) return false;
						if (seen.some((request) => request.closedAt === undefined)) return false;
						const lastClose = Math.max(...seen.map((request) => request.closedAt ?? 0));
						return Date.now() - lastClose >= RLM_CHILD_STOP_SETTLE_MS;
					};
					/** The provider connection record, without the request bodies. */
					const providerLog = (requests: readonly FakeProviderRequest[]) =>
						requests.map((request) => ({
							kind: request.kind,
							model: request.model,
							receivedAt: request.receivedAt,
							respondedAt: request.respondedAt,
							closedAt: request.closedAt,
							delayMs: request.delayMs,
						}));
					// The entries a completed run recorded: the probe agent_settled write, or the last read when
					// that write did not happen.
					const usageOf = (run: RlmCellRun | undefined): Array<Record<string, unknown>> =>
						run === undefined
							? []
							: run.usageAtSettled.length > 0
								? run.usageAtSettled
								: (run.usageReads.at(-1)?.entries ?? []);
					// Abort first: the child request is held open so the cell is still inside rlm when the
					// abort arrives, and the entry reads continue until the child's own request closes, because
					// a tool call that was cut short keeps running after the run settled.
					const abortProvider = startFakeProvider(rlmToolCall, {
						reply: rlmReply(RLM_CHILD_REPLY_DELAY_MS),
					});
					await writeRlmFixture({
						agentDir: runner.agentDir,
						providerBaseUrl: abortProvider.baseUrl,
					});
					let abortRun: RlmCellRun | undefined;
					try {
						abortRun = await runRlmCell(physicalModel, abortProvider, join(runner.workRoot, "rlm-abort.json"), {
							abortAfterMs: RLM_ABORT_AFTER_MS,
							abortAfterEventMs: RLM_ABORT_AFTER_TOOL_MS,
							// A fixture host emits fixed events and never creates a child, so it has no child
							// stop to wait for and no product behaviour to measure here.
							childStopped:
								runner.mode === "official" ? childStoppedFor(() => abortProvider.requests) : undefined,
						});
					} finally {
						abortProvider.stop();
					}
					// The rlm cells all run through this launch, so the item logs name the command that ran them.
					const rlmCommand = launchCommand([PROVIDER_EXTENSION, launch.extensionPath]);
					// The stop evidence is read after the run, from the request record the endpoint kept.
					const abortChildren = childRequestsOf(abortProvider.requests);
					const abortObservation: ChildAbortObservation = {
						abortSent: abortRun?.abortSent === true,
						...(abortRun?.abortAccepted === undefined ? {} : { abortAccepted: abortRun.abortAccepted }),
						cellAborted: abortRun?.isError === true && cellReportsAbort(abortRun.text),
						childSeen: abortChildren.length > 0,
						childStopped:
							abortChildren.length > 0 && abortChildren.every((request) => request.closedAt !== undefined),
						usageAtSettled: abortedUsageCount(abortRun?.usageAtSettled ?? []),
						usageAfterStop: abortedUsageCount(abortRun?.usageReads.at(-1)?.entries ?? []),
						pollWindowMs: RLM_ABORT_POLL_MS,
						...(abortRun === undefined ? { error: "the child abort was not exercised" } : {}),
					};
					await run("rlm child abort", async () => ({
						...classifyChildAbort(abortObservation),
						data: {
							phases: abortObservation,
							cellText: abortRun?.text,
							cellIsError: abortRun?.isError,
							// childCutMidRequest is the endpoint's own record that the child hung up on a request it
							// had not been answered: the direct proof that the parent abort reached the child.
							childCutMidRequest: abortChildren.some(
								(request) => request.closedAt !== undefined && request.respondedAt === undefined,
							),
							usageAtSettledEntries: abortRun?.usageAtSettled.length ?? 0,
							usageAfterStopEntries: abortRun?.usageReads.at(-1)?.entries.length ?? 0,
							pollReads: (abortRun?.usageReads ?? []).map((read) => ({
								id: read.id,
								entries: read.entries.length,
								outcomes: read.entries.map((entry) => rlmUsageOutcome(entry)),
							})),
							providerRequests: providerLog(abortProvider.requests),
						},
						log: { command: rlmCommand, stdout: abortRun?.text, stderr: abortRun?.stderr },
					}));
					const physicalProvider = startFakeProvider(rlmToolCall, { reply: rlmReply(0) });
					await writeRlmFixture({
						agentDir: runner.agentDir,
						providerBaseUrl: physicalProvider.baseUrl,
					});
					let physicalRequests: FakeProviderRequest[] = [];
					let physicalRun: RlmCellRun | undefined;
					try {
						physicalRun = await runRlmCell(
							physicalModel,
							physicalProvider,
							join(runner.workRoot, "rlm-physical.json"),
						);
					} finally {
						physicalRequests = [...physicalProvider.requests];
						physicalProvider.stop();
					}
					const physicalUsage = usageOf(physicalRun);
					const physicalObservation: RlmChildObservation = {
						childCreated: physicalRun !== undefined && !physicalRun.isError,
						finalAnswer: answerOf(physicalRun),
						usageRecorded: physicalUsage.length > 0,
						childRequestedModel: childRequestedModel(physicalRequests),
						error: physicalRun?.isError ? physicalRun.text : physicalRun?.stderr,
					};
					const physicalLog = {
						command: rlmCommand,
						stdout: physicalRun?.text,
						stderr: physicalRun?.stderr,
					};
					await run("rlm child creation", async () => ({
						...classifyChildCreation(physicalObservation),
						log: physicalLog,
					}));
					await run("rlm child answer", async () => ({
						...classifyChildAnswer(physicalObservation),
						log: physicalLog,
					}));
					await run("rlm child usage", async () => ({
						...classifyChildUsage(physicalObservation),
						log: physicalLog,
					}));
					await run("rlm physical model child", async () => ({
						...classifyPhysicalChild(physicalObservation),
						data: { usageEntries: physicalUsage.length, providerRequests: providerLog(physicalRequests) },
						log: physicalLog,
					}));
					const autoProvider = startFakeProvider(rlmToolCall, { reply: rlmReply(0) });
					const autoFixture = await writeRlmFixture({
						agentDir: runner.agentDir,
						providerBaseUrl: autoProvider.baseUrl,
					});
					let autoRequests: FakeProviderRequest[] = [];
					let autoRun: RlmCellRun | undefined;
					try {
						autoRun = await runRlmCell(autoModel, autoProvider, join(runner.workRoot, "rlm-auto.json"));
					} finally {
						autoRequests = [...autoProvider.requests];
						autoProvider.stop();
					}
					await run("rlm child model comes from the answering response", async () => {
						const recorded = assistantRecordOf(autoRun?.records ?? []);
						const requested = childRequestedModel(autoRequests);
						return {
							...classifyChildModelSource({
								attempted: autoRun !== undefined && autoRun.isError !== true,
								hostCanRequestProvider: runner.mode === "official",
								recorded,
								childRequestedModel: requested,
								reason:
									autoRun === undefined
										? "the auto-parent run did not complete"
										: `the auto-parent cell reported an error: ${autoRun.text.trim().slice(0, 160)}`,
							}),
							data: { recorded, childRequestedModel: requested, providerRequests: providerLog(autoRequests) },
						};
					});
					await run("rlm auto parent", async () => ({
						...classifyAutoChild({
							childCreated: autoRun !== undefined && !autoRun.isError,
							finalAnswer: answerOf(autoRun),
							usageRecorded: usageOf(autoRun).length > 0,
							childRequestedModel: childRequestedModel(autoRequests),
							error: autoRun?.isError ? autoRun.text : autoRun?.stderr,
							// The two gaps that alone make the item `not-run`: a fixture with no model the child
							// could run, and a host that answers with fixed events (a fixture run).
							childTargetInFixture: fixtureProvidesChildTarget(autoFixture, COMPAT_PROVIDER),
							hostCanRequestProvider: runner.mode === "official",
						}),
						data: { providerRequests: providerLog(autoRequests) },
						log: {
							command: rlmCommand,
							stdout: autoRun?.text,
							stderr: autoRun?.stderr,
						},
					}));
				} finally {
					provider.stop();
				}

				// Purpose observations on the dedicated Pi. A purpose the harness cannot drive stays
				// `not-run`, and a command that a command list omits is never read as unavailability.
				const purposes: PurposeObservation[] = [];

				// role: which physical model served a strong-phase skill command, read from the request the
				// fake provider actually received.
				await writeRlmFixture({ agentDir: runner.agentDir, strongModel: `${COMPAT_PROVIDER}/${STRONG_MODEL_ID}` });
				const roleProvider = startFakeProvider(
					{ name: "tsrepl", arguments: { code: "return 1" } },
					{ reply: () => ({ kind: "text", text: "ok" }) },
				);
				let strongAttempt: Parameters<typeof rolePurposeObservations>[0];
				try {
					const roleRun = await stagedProbe({
						command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
						cwd: runner.workRoot,
						env: {
							...baseEnv,
							[FAKE_PROVIDER_ENV]: roleProvider.baseUrl,
							ANTHROPIC_API_KEY: undefined,
							OPENAI_API_KEY: undefined,
						},
						stages: [
							{
								requests: [
									{
										id: "auto-model",
										type: "set_model",
										provider: ROUTING_PROVIDER_ID,
										modelId: ROUTING_MODEL_ID,
									},
								],
							},
							{
								requests: [promptCommand("plain-1", PLAIN_PROMPT)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							{
								requests: [
									promptCommand("strong-1", `${SKILL_COMMAND_PREFIX}${REVIEW_STEP_NAME} ${STRONG_PROMPT}`),
								],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							// The pin is a separate command, so it is measured separately: the selection stays
							// `spirits/auto` and only the role changes, and the very next request has to follow it.
							{
								requests: [promptCommand("pin-strong", "/spirits-role strong")],
								waitFor: (records, since) => commandCompleted("pin-strong", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [promptCommand("pinned-1", PINNED_PROMPT)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							{
								requests: [promptCommand("pin-normal", "/spirits-role normal")],
								waitFor: (records, since) => commandCompleted("pin-normal", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [promptCommand("unpinned-1", UNPINNED_PROMPT)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							// A step setting is narrower than the step list's default role and than the lock, so the
							// review step — whose listed default is strong — is asked to answer on normal. Only the
							// setting can bring that request back from the strong model. `global` for the same reason
							// the model-purpose writes carry it: an unapproved project save is inert over RPC.
							{
								requests: [promptCommand("step-set", `/spirits-role global ${REVIEW_STEP_NAME} role normal`)],
								waitFor: (records, since) => commandCompleted("step-set", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [
									promptCommand("step-run", `${SKILL_COMMAND_PREFIX}${REVIEW_STEP_NAME} ${STEP_PROMPT}`),
								],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							// The status report is asked for after a routing has been answered, so the report the
							// matrix judges is one that has a lock, a step, and a last request to name.
							{
								requests: [promptCommand("status-report", "/spirits-role status")],
								waitFor: (records, since) => commandCompleted("status-report", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
						],
						timeoutMs: RPC_TIMEOUT_MS,
					});
					strongAttempt = {
						attempted: true,
						normalRequestModel: modelUsedFor(roleProvider, PLAIN_PROMPT),
						strongRequestModel: modelUsedFor(roleProvider, STRONG_PROMPT),
						expectedNormalModel: FAKE_MODEL_ID,
						expectedStrongModel: STRONG_MODEL_ID,
						reason: roleRun.records.some(
							(record) => record.type === "response" && record.id === "auto-model" && record.success === false,
						)
							? "the dedicated Pi refused the spirits/auto selection"
							: undefined,
						roleVocabulary: {
							observed: true,
							state:
								modelUsedFor(roleProvider, PINNED_PROMPT) === STRONG_MODEL_ID &&
								modelUsedFor(roleProvider, UNPINNED_PROMPT) === FAKE_MODEL_ID
									? "available"
									: "unavailable",
							detail:
								modelUsedFor(roleProvider, PINNED_PROMPT) === STRONG_MODEL_ID &&
								modelUsedFor(roleProvider, UNPINNED_PROMPT) === FAKE_MODEL_ID
									? `/spirits-role strong sent the next request to ${STRONG_MODEL_ID} and /spirits-role normal sent the one after it back to ${FAKE_MODEL_ID}, with the selection unchanged`
									: `/spirits-role strong served ${String(modelUsedFor(roleProvider, PINNED_PROMPT))} and normal served ${String(modelUsedFor(roleProvider, UNPINNED_PROMPT))}, expected ${STRONG_MODEL_ID} then ${FAKE_MODEL_ID}`,
						},
						// The badge is a footer surface, but drawing it is an RPC call the harness does see:
						// the extension asks the host to set status text, and that request names the role.
						// The step setting is read the same way the routing is: the model that served the step's
						// request. Normal means the setting beat the step list's strong default.
						stepSettingsApplied: modelUsedFor(roleProvider, STEP_PROMPT) === FAKE_MODEL_ID,
						roleBadge:
							statusSetRecords(roleRun.records).length > 0
								? {
										observed: true,
										state: "limited",
										detail: `the extension asked the host to draw ${statusSetRecords(roleRun.records).length} role status line(s) over RPC, which is the extension status line, not the core footer badge`,
									}
								: { observed: false, detail: "the extension never asked the host to set status text" },
						// The status report reaches the user as a notice, and a notice is an RPC call the harness
						// can read. The last one is the report the `status` line asked for.
						statusReport: notifyRecords(roleRun.records).at(-1),
					};
				} finally {
					roleProvider.stop();
				}
				purposes.push(...rolePurposeObservations(strongAttempt));

				// /spirits-role: a role's model and thinking level are settings, so the command line owns the
				// write and the probe only reads the runtime back. The level is measured where it counts: in the
				// body the fake provider received, not in a value read off an extension call. The saved target is
				// read through the dedicated Pi after its reload, because a Node read of the file would judge the
				// harness's own view of disk rather than what pi loads into a new session.
				//
				// The writes carry `global` on purpose: a project save needs an approval that only the interactive
				// TUI can give, and an RPC session can neither grant nor observe it, so the purpose rows that must
				// be confirmed over RPC save to the user settings and read the keys back through `pi.getSettings()`.
				// The project save and its approval are observed in the TUI verification instead.
				const modelPurposePath = join(runner.workRoot, "purpose-model.json");
				const levelProvider = startFakeProvider(
					{ name: "tsrepl", arguments: { code: "return 1" } },
					{ reply: () => ({ kind: "text", text: "ok" }) },
				);
				try {
					const modelRun = await stagedProbe({
						command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
						cwd: runner.workRoot,
						env: {
							...baseEnv,
							[PROBE_RESULT_ENV]: modelPurposePath,
							...noRealCredentials,
							[FAKE_PROVIDER_ENV]: levelProvider.baseUrl,
						},
						stages: [
							// Both settings first: a request can only carry what the reloaded runtime can read, and each
							// of these lines reloads the extension on its own.
							{
								requests: [
									promptCommand(
										"mp-target",
										`/spirits-role global normal model ${COMPAT_PROVIDER}/${FAKE_MODEL_ID}`,
									),
								],
								waitFor: (records, since) => commandCompleted("mp-target", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [
									promptCommand("mp-level", `/spirits-role global normal thinking ${MODEL_PURPOSE_LEVEL}`),
								],
								waitFor: (records, since) => commandCompleted("mp-level", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							// The routing model is what applies them. A physical selection would leave the level to pi.
							{
								requests: [
									{
										id: "mp-auto",
										type: "set_model",
										provider: ROUTING_PROVIDER_ID,
										modelId: ROUTING_MODEL_ID,
									},
								],
							},
							{
								requests: [promptCommand("mp-run", MODEL_PURPOSE_PROMPT)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							// The session's own model, read after the routed run settled rather than in the same
							// breath as the selection: `set_model` answers with the model it resolved, and reading the
							// state before the reload that selection ends reports the model the session started on.
							// This is a different row from the role's target the readback reports beside it.
							{
								requests: [
									{ id: "mp-state", type: "get_state" },
									promptCommand("mp-read", "/compat-purpose-readback"),
								],
								waitFor: (records, since) =>
									records.slice(since).some((record) => record.type === "response" && record.id === "mp-read"),
								timeoutMs: RPC_TIMEOUT_MS,
							},
						],
						timeoutMs: RPC_TIMEOUT_MS,
					});
					const modelReadback = await readProbeResult(modelPurposePath);
					const savedTarget = `${COMPAT_PROVIDER}/${FAKE_MODEL_ID}`;
					// The session's own model. `set_model` answers with the model it selected and `get_state`
					// reports what the session is holding afterwards, and the two are the selection and its readback.
					// Which model it is does not matter to this row — that the session moved and says so does — and
					// it is not the role's target either, which the readback below reports separately.
					const modelName = (value: unknown): string | undefined => {
						const model = value as { provider?: string; id?: string } | undefined;
						return model?.provider && model.id ? `${model.provider}/${model.id}` : undefined;
					};
					const stateResponse = findResponse(modelRun.records, "get_state");
					purposes.push(
						...modelPurposeObservations({
							attempted: modelReadback !== undefined,
							reason:
								modelReadback === undefined
									? `the readback reported nothing (${modelRun.stderr.trim().slice(0, 160)})`
									: undefined,
							requestedLevel: MODEL_PURPOSE_LEVEL,
							observedLevel: reasoningEffortFor(levelProvider, MODEL_PURPOSE_PROMPT),
							roleModelSaved: modelReadback?.defaults?.normal === savedTarget,
							sessionSelection: {
								requested: modelName(findResponse(modelRun.records, "set_model")?.data),
								readBack: modelName((stateResponse?.data as { model?: unknown } | undefined)?.model),
							},
						}),
					);
				} finally {
					levelProvider.stop();
				}
				// /spirits-clear: the session state is recorded around the command, and the conversation
				// purpose is decided from the request the provider received — the session file keeps every
				// message on purpose, so only the request can show what left the model's context.
				const todoToolCall: FakeToolCall = {
					name: "manage_todos",
					arguments: { updates: [{ op: "add", text: "compat todo" }] },
				};
				const clearBeforeMarker = `compat-clear-before-${Date.now()}`;
				const clearAfterMarker = `compat-clear-after-${Date.now()}`;
				const clearProvider = startFakeProvider(todoToolCall, {
					// Only the seed turn answers with a tool call, so the marked turns stay plain and the
					// last request is the one that carries the conversation after the boundary.
					reply: (body) => {
						const json = JSON.stringify(body ?? "");
						if (json.includes("compat seed a todo") && !json.includes('"role":"tool"')) {
							return { kind: "tool-call", toolCall: todoToolCall };
						}
						return { kind: "text", text: "ok" };
					},
				});
				let clearAttempt: Parameters<typeof clearPurposeObservations>[0];
				const clearPurposePath = join(runner.workRoot, "purpose-clear.json");
				let clearDiagnostics: { stderr: string; recordTypes: string[] } = { stderr: "", recordTypes: [] };
				try {
					const clearRun = await stagedProbe({
						command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
						cwd: runner.workRoot,
						env: {
							...baseEnv,
							[FAKE_PROVIDER_ENV]: clearProvider.baseUrl,
							[PROBE_PURPOSE_ENV]: clearPurposePath,
							ANTHROPIC_API_KEY: undefined,
							OPENAI_API_KEY: undefined,
						},
						stages: [
							{
								requests: [
									{ id: "clear-model", type: "set_model", provider: COMPAT_PROVIDER, modelId: FAKE_MODEL_ID },
								],
							},
							{
								requests: [promptCommand("todo-1", "compat seed a todo")],
								waitFor: (records, since) => modelEvents(records.slice(since), "tool_execution_end").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							{
								requests: [promptCommand("clear-marker-before", clearBeforeMarker)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
							{
								requests: [promptCommand("clear-before", "/compat-purpose-state before")],
								waitFor: (records, since) => commandCompleted("clear-before", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [promptCommand("clear-run", "/spirits-clear")],
								waitFor: (records, since) => commandCompleted("clear-run", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [promptCommand("clear-after", "/compat-purpose-state after")],
								waitFor: (records, since) => commandCompleted("clear-after", records, since),
								timeoutMs: PURPOSE_SETTLE_MS,
							},
							{
								requests: [promptCommand("clear-marker-after", clearAfterMarker)],
								waitFor: (records, since) => modelEvents(records.slice(since), "agent_settled").length > 0,
								timeoutMs: RPC_TIMEOUT_MS,
							},
						],
						timeoutMs: RPC_TIMEOUT_MS,
					});
					const states = (await readProbeResult(clearPurposePath))?.purposeStates;
					clearDiagnostics = {
						stderr: clearRun.stderr.trim(),
						recordTypes: [...new Set(clearRun.records.map((record) => String(record.type)))],
					};
					const lastRequest = clearProvider.requests.at(-1);
					const lastBody = JSON.stringify(lastRequest?.body ?? "");
					clearAttempt = {
						attempted: true,
						before: states?.before as ClearStateRecord | undefined,
						after: states?.after as ClearStateRecord | undefined,
						context:
							lastRequest === undefined
								? { observed: false, detail: "the fake provider recorded no request around the clear" }
								: {
										observed: lastBody.includes(clearAfterMarker),
										cleared: lastBody.includes(clearAfterMarker) && !lastBody.includes(clearBeforeMarker),
										detail: lastBody.includes(clearBeforeMarker)
											? `the request after the command still carried the conversation from before it (${clearBeforeMarker})`
											: `the request after the command carried ${clearAfterMarker} and not ${clearBeforeMarker}, while the session file kept every message entry`,
									},
						reason: clearRun.stderr.includes("unknown command")
							? "the host rejected /spirits-clear on the RPC surface"
							: undefined,
					};
				} finally {
					clearProvider.stop();
				}
				purposes.push(...clearPurposeObservations(clearAttempt));

				// A clear boundary only helps while everything that rebuilds the context after it keeps
				// honouring it. Each item below drives one of those paths on the dedicated Pi and is judged
				// by the request the fake provider received and the entries the host wrote.
				const boundarySettled = (records: readonly RpcRecord[], since: number) =>
					records.slice(since).some((record) => record.type === "agent_settled");
				const boundaryPrompt = (id: string, message: string): RpcStep => ({
					requests: [promptCommand(id, message)],
					waitFor: boundarySettled,
					timeoutMs: RPC_TIMEOUT_MS,
				});
				const boundaryCommand = (id: string, line: string): RpcStep => ({
					requests: [promptCommand(id, line)],
					waitFor: (records, since) => commandCompleted(id, records, since),
					timeoutMs: PURPOSE_SETTLE_MS,
				});
				// Pi decides compaction from the settings file, so the threshold the boundary items are measured
				// against has to be in place before the launch. The items that judge the settings file itself
				// already ran, and nothing after this point reads it. The other keys are kept: dropping the
				// provider and model entries would route these items somewhere other than the fake endpoint.
				await Bun.write(
					join(runner.agentDir, SETTINGS_FILE_NAME),
					`${JSON.stringify({ compaction: { enabled: true, keepRecentTokens: 1, reserveTokens: 1024 } }, null, "\t")}\n`,
				);
				const boundaryStage = (options: {
					purpose: string;
					provider: BoundaryProvider;
					stages: readonly RpcStep[];
					sessionFile?: string;
				}) =>
					stagedProbe({
						command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath], false, options.sessionFile),
						cwd: runner.workRoot,
						env: {
							...baseEnv,
							[FAKE_PROVIDER_ENV]: options.provider.baseUrl,
							[PROBE_PURPOSE_ENV]: join(runner.workRoot, `${options.purpose}.json`),
							// A stage that failed to select the compat model has to fail loudly. With a key present
							// pi would pick a real provider and the item would measure nothing while looking like it
							// measured something.
							ANTHROPIC_API_KEY: "",
							OPENAI_API_KEY: "",
						},
						stages: options.stages,
						timeoutMs: RPC_TIMEOUT_MS,
					});
				const boundaryStates = async (purpose: string) =>
					(await readProbeResult(join(runner.workRoot, `${purpose}.json`)))?.purposeStates;
				/** A session file that outlives its process, which the fork, tree move, and resume reopen. */
				const boundarySessionFile = (purpose: string) => join(runner.workRoot, `${purpose}-session.jsonl`);
				/** One seeded session with a cleared conversation in it, kept for the items that reopen it. */
				const seedBoundarySession = async (purpose: string, markers: { before: string; after: string }) => {
					const provider = startBoundaryProvider(NO_AUTOMATIC_COMPACTION);
					const sessionFile = boundarySessionFile(purpose);
					try {
						await boundaryStage({
							purpose,
							provider,
							sessionFile,
							stages: [
								{
									requests: [
										{
											id: `${purpose}-model`,
											type: "set_model",
											provider: COMPAT_PROVIDER,
											modelId: FAKE_MODEL_ID,
										},
									],
								},
								boundaryPrompt(`${purpose}-before`, `${markers.before} answer ok`),
								boundaryCommand(`${purpose}-clear`, "/spirits-clear"),
								boundaryPrompt(`${purpose}-after`, `${markers.after} answer ok`),
								boundaryCommand(`${purpose}-state`, "/compat-purpose-state seed"),
							],
						});
					} finally {
						provider.stop();
					}
					const seeded = (await boundaryStates(purpose))?.seed;
					return seeded === undefined ? undefined : { ...seeded, sessionFile: seeded.sessionFile ?? sessionFile };
				};
				/** A stage set whose provider never answered measured nothing, whatever the host wrote. */
				const noRequestSeen = (provider: BoundaryProvider): BoundaryJudgement | undefined =>
					provider.requests.length === 0
						? {
								state: "not-run",
								detail: "the fake provider received no request, so the compat model never answered",
							}
						: undefined;

				await run(CLEAR_BOUNDARY_ITEMS.automaticCompaction, async () => {
					const markers = {
						before: `compat-clear-auto-before-${Date.now()}`,
						after: `compat-clear-auto-after-${Date.now()}`,
					};
					// The threshold has to be crossed by the turn that follows the clear. Pi checks it when a
					// turn ends, so triggering on the conversation before the boundary would compact before
					// the command and measure pi's own summary instead of the takeover.
					const provider = startBoundaryProvider(markers.after);
					try {
						const probed = await boundaryStage({
							purpose: "boundary-auto",
							provider,
							stages: [
								{
									requests: [
										{
											id: "auto-model",
											type: "set_model",
											provider: COMPAT_PROVIDER,
											modelId: FAKE_MODEL_ID,
										},
									],
								},
								boundaryPrompt("auto-before", `${markers.before} answer ok`),
								boundaryCommand("auto-clear", "/spirits-clear"),
								boundaryPrompt("auto-after", `${markers.after} answer ok`),
								boundaryPrompt("auto-follow", `${markers.after} follow up answer ok`),
								boundaryCommand("auto-state", "/compat-purpose-state observed"),
							],
						});
						const observed = (await boundaryStates("boundary-auto"))?.observed;
						const compactions = compactionRecords(observed);
						return {
							...(noRequestSeen(provider) ??
								judgeAutomaticCompaction({
									attempted: true,
									compactions,
									summarizationRequests: provider.summarizationRequests(),
									followingRequest: provider.bodyWith("follow up answer ok"),
									beforeMarker: markers.before,
									afterMarker: markers.after,
								})),
							data: {
								stderr: probed.stderr.trim().slice(0, 300),
								requests: provider.requests.length,
								compactions: compactions.map((entry) => ({
									fromHook: entry.fromHook,
									firstKeptEntryId: entry.firstKeptEntryId,
									summary: entry.summary?.slice(0, 160),
								})),
							},
						};
					} finally {
						provider.stop();
					}
				});

				await run(CLEAR_BOUNDARY_ITEMS.manualCompaction, async () => {
					const markers = {
						before: `compat-clear-manual-before-${Date.now()}`,
						after: `compat-clear-manual-after-${Date.now()}`,
					};
					const attempt = async (
						purpose: string,
						stages: readonly RpcStep[],
					): Promise<ManualCompactionAttempt> => {
						const provider = startBoundaryProvider(NO_AUTOMATIC_COMPACTION);
						try {
							const probed = await boundaryStage({ purpose, provider, stages });
							const response = probed.records.find(
								(record) => record.type === "response" && record.command === "compact",
							);
							const entry = compactionRecords((await boundaryStates(purpose))?.observed).at(-1);
							return {
								ran: response?.success === true,
								error:
									response?.error ??
									(provider.requests.length === 0 ? "the fake provider received no request" : undefined),
								summary: (response?.data as { summary?: string } | undefined)?.summary ?? entry?.summary,
								fromHook: entry?.fromHook,
								summarizationRequests: provider.summarizationRequests(),
							};
						} finally {
							provider.stop();
						}
					};
					const seed = (purpose: string): RpcStep => ({
						requests: [
							{ id: `${purpose}-model`, type: "set_model", provider: COMPAT_PROVIDER, modelId: FAKE_MODEL_ID },
						],
					});
					// Cleared conversation sits inside the span pi is about to summarize.
					const clearedSpan = await attempt("boundary-manual-cleared", [
						seed("boundary-manual-cleared"),
						boundaryPrompt("manual-before", `${markers.before} answer ok`),
						boundaryCommand("manual-clear", "/spirits-clear"),
						boundaryPrompt("manual-after", `${markers.after} answer ok`),
						{ requests: [{ id: "manual-cleared-compact", type: "compact" }] },
						boundaryCommand("manual-cleared-state", "/compat-purpose-state observed"),
					]);
					// The boundary has nothing cleared behind it, so pi's own summary has to survive.
					const cleanSpan = await attempt("boundary-manual-clean", [
						seed("boundary-manual-clean"),
						boundaryCommand("manual-clean", "/spirits-clear"),
						boundaryPrompt("manual-kept-one", `${markers.after} kept one answer ok`),
						boundaryPrompt("manual-kept-two", `${markers.after} kept two answer ok`),
						{ requests: [{ id: "manual-clean-compact", type: "compact" }] },
						boundaryCommand("manual-clean-state", "/compat-purpose-state observed"),
					]);
					return {
						...judgeManualCompaction({ attempted: true, clearedSpan, cleanSpan, beforeMarker: markers.before }),
						data: { clearedSpan, cleanSpan },
					};
				});

				await run(CLEAR_BOUNDARY_ITEMS.fork, async () => {
					const markers = {
						before: `compat-clear-fork-before-${Date.now()}`,
						after: `compat-clear-fork-after-${Date.now()}`,
					};
					const seeded = await seedBoundarySession("boundary-fork", markers);
					const target = forkTargetOf(seeded?.branch ?? []);
					if (seeded?.sessionFile === undefined || target === undefined) {
						return {
							...judgeFork({
								attempted: false,
								reason: "the seeded session reported no boundary and no message after it",
							}),
							data: { branch: seeded?.branch },
						};
					}
					const provider = startBoundaryProvider(NO_AUTOMATIC_COMPACTION);
					try {
						const probed = await boundaryStage({
							purpose: "boundary-fork-run",
							provider,
							sessionFile: seeded.sessionFile,
							stages: [
								{
									requests: [
										{
											id: "fork-model",
											type: "set_model",
											provider: COMPAT_PROVIDER,
											modelId: FAKE_MODEL_ID,
										},
									],
								},
								{ requests: [{ id: "fork-run", type: "fork", entryId: target.id }] },
								boundaryCommand("fork-state", "/compat-purpose-state forked"),
								boundaryPrompt("fork-prompt", "forked answer ok"),
							],
						});
						const forked = (await boundaryStates("boundary-fork-run"))?.forked;
						const response = probed.records.find(
							(record) => record.type === "response" && record.id === "fork-run",
						);
						return {
							...(noRequestSeen(provider) ??
								judgeFork({
									attempted: true,
									forked: response?.success === true,
									reason: response?.error ?? "the host refused the fork",
									sessionFile: forked?.sessionFile,
									parentSessionFile: seeded.sessionFile,
									followingRequest: provider.bodyWith("forked answer ok"),
									beforeMarker: markers.before,
								})),
							data: {
								forkTarget: target.id,
								parentSessionFile: seeded.sessionFile,
								forkedSessionFile: forked?.sessionFile,
							},
						};
					} finally {
						provider.stop();
					}
				});

				await run(CLEAR_BOUNDARY_ITEMS.treeMove, async () => {
					const markers = {
						before: `compat-clear-tree-before-${Date.now()}`,
						after: `compat-clear-tree-after-${Date.now()}`,
					};
					const seeded = await seedBoundarySession("boundary-tree", markers);
					const target = treeTargetOf(seeded?.branch ?? [], markers.before);
					if (seeded?.sessionFile === undefined || target === undefined) {
						return {
							...judgeTreeMove({
								attempted: false,
								reason: "the seeded session reported no reply that carried the cleared message",
							}),
							data: { branch: seeded?.branch },
						};
					}
					const provider = startBoundaryProvider(NO_AUTOMATIC_COMPACTION);
					try {
						await boundaryStage({
							purpose: "boundary-tree-run",
							provider,
							sessionFile: seeded.sessionFile,
							stages: [
								{
									requests: [
										{
											id: "tree-model",
											type: "set_model",
											provider: COMPAT_PROVIDER,
											modelId: FAKE_MODEL_ID,
										},
									],
								},
								boundaryCommand("tree-move", `/compat-purpose-navigate ${target.id}`),
								boundaryPrompt("tree-prompt", "moved answer ok"),
							],
						});
						const moved = (await boundaryStates("boundary-tree-run"))?.navigate;
						return {
							...(noRequestSeen(provider) ??
								judgeTreeMove({
									attempted: true,
									moved: moved?.moved === true,
									reason: moved?.error ?? "the extension API refused the move",
									followingRequest: provider.bodyWith("moved answer ok"),
									beforeMarker: markers.before,
								})),
							data: { treeTarget: target.id, branchAfterMove: moved?.branch },
						};
					} finally {
						provider.stop();
					}
				});

				await run(CLEAR_BOUNDARY_ITEMS.resume, async () => {
					const markers = {
						before: `compat-clear-resume-before-${Date.now()}`,
						after: `compat-clear-resume-after-${Date.now()}`,
					};
					const seeded = await seedBoundarySession("boundary-resume", markers);
					if (seeded?.sessionFile === undefined) {
						return judgeResume({
							attempted: false,
							reason: "the seeded session reported no session file to reopen",
						});
					}
					const provider = startBoundaryProvider(NO_AUTOMATIC_COMPACTION);
					try {
						await boundaryStage({
							purpose: "boundary-resume-run",
							provider,
							sessionFile: seeded.sessionFile,
							stages: [
								{
									requests: [
										{
											id: "resume-model",
											type: "set_model",
											provider: COMPAT_PROVIDER,
											modelId: FAKE_MODEL_ID,
										},
									],
								},
								boundaryCommand("resume-state", "/compat-purpose-state resumed"),
								boundaryPrompt("resume-prompt", "resumed answer ok"),
							],
						});
						const resumed = (await boundaryStates("boundary-resume-run"))?.resumed;
						return {
							...(noRequestSeen(provider) ??
								judgeResume({
									attempted: true,
									sessionFile: seeded.sessionFile,
									openedSessionFile: resumed?.sessionFile,
									followingRequest: provider.bodyWith("resumed answer ok"),
									beforeMarker: markers.before,
								})),
							data: { sessionFile: seeded.sessionFile, openedSessionFile: resumed?.sessionFile },
						};
					} finally {
						provider.stop();
					}
				});

				// The context fit gate, measured on the fixture's two windows. These stages replace the
				// settings file the boundary items last wrote: the strong role answers on the 128000-token
				// model, the normal role target is the 32000-token fake-small, and each scenario pins the
				// compaction numbers it is judged against before its launch, the way the boundary items do.
				// Nothing after this point reads the settings file.
				const fitGateStage = async (options: {
					provider: FitGateProvider;
					keepRecentTokens: number;
					stages: readonly RpcStep[];
				}) => {
					await Bun.write(
						join(runner.agentDir, SETTINGS_FILE_NAME),
						`${JSON.stringify(
							fitGateSettings(options.keepRecentTokens, COMPAT_PROVIDER, STRONG_MODEL_ID, SMALL_MODEL_ID),
							null,
							"\t",
						)}\n`,
					);
					return stagedProbe({
						command: launchCommand([PROVIDER_EXTENSION, launch.extensionPath]),
						cwd: runner.workRoot,
						env: {
							...baseEnv,
							[FAKE_PROVIDER_ENV]: options.provider.baseUrl,
							// As in boundaryStage: a stage that failed to route to the compat models has to fail
							// loudly, because with a live key the transition would answer from a real provider
							// while the item measured nothing.
							ANTHROPIC_API_KEY: "",
							OPENAI_API_KEY: "",
						},
						stages: options.stages,
						timeoutMs: RPC_TIMEOUT_MS,
					});
				};
				const fitGateAutoStep: RpcStep = {
					requests: [
						{ id: "fitgate-model", type: "set_model", provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID },
					],
				};
				// The turns that grow the conversation: strong-phase skill steps, each answered with a
				// long filler text. They cross the small window's threshold while staying under the strong
				// one, so only the transition input can make the gate act.
				const fitGateFillSteps = (): RpcStep[] =>
					Array.from({ length: FIT_GATE_FILL_TURNS }, (_unused, index) =>
						boundaryPrompt(
							`fitgate-fill-${index + 1}`,
							`${SKILL_COMMAND_PREFIX}${REVIEW_STEP_NAME} ${fitGateFillPrompt(index + 1)}`,
						),
					);
				const fitGateEntriesStep = (id: string): RpcStep => ({
					requests: [{ id, type: "get_entries" }],
					waitFor: (records, since) => commandCompleted(id, records, since),
					timeoutMs: PURPOSE_SETTLE_MS,
				});
				/** Compaction entries the host wrote, read off the scenario's `get_entries` response. */
				const compactionEntriesIn = (records: readonly RpcRecord[]): number =>
					records
						.filter(
							(record) =>
								record.type === "response" && record.command === "get_entries" && record.success === true,
						)
						.flatMap(
							(record) =>
								(record.data as { entries?: Array<Record<string, unknown>> } | undefined)?.entries ?? [],
						)
						.filter((entry) => entry?.type === "compaction").length;
				// Every fill prompt stays in the conversation, so a later request carries the earlier
				// markers too; the fill turns are proven by the newest request carrying the last of them.
				const fillTurnsRan = (provider: FitGateProvider): boolean =>
					provider.modelFor(`${FIT_GATE_FILL_MARKER} ${FIT_GATE_FILL_TURNS}`) === STRONG_MODEL_ID &&
					provider.requests.length >= FIT_GATE_FILL_TURNS;

				// The transition turn of the fitting scenario, kept for the item that counts its compaction.
				let fitGateTransition: { ran: boolean; compactionEntries: number; transitionRequests: number } | undefined;
				await run(FIT_GATE_ITEMS.aheadCompaction, async () => {
					const provider = startFitGateProvider(FIT_GATE_FILLER_CHARS);
					try {
						const probed = await fitGateStage({
							provider,
							keepRecentTokens: FIT_GATE_KEEP_FITS,
							stages: [
								fitGateAutoStep,
								...fitGateFillSteps(),
								boundaryPrompt("fitgate-transition", `${FIT_GATE_TRANSITION_MARKER} answer ok`),
								fitGateEntriesStep("fitgate-entries"),
							],
						});
						const ran = fillTurnsRan(provider);
						const transitionModel = provider.modelFor(FIT_GATE_TRANSITION_MARKER);
						const summarizationModels = provider.summarizationModels();
						const compactionEntries = compactionEntriesIn(probed.records);
						const transitionRequests = provider.conversationRequests(FIT_GATE_TRANSITION_MARKER);
						fitGateTransition = { ran, compactionEntries, transitionRequests };
						return {
							...judgeAheadCompaction(
								{
									attempted: ran,
									...(ran
										? {}
										: {
												reason: `the last fill turn was not answered by ${STRONG_MODEL_ID} (${String(provider.requests.length)} request(s) reached the provider)`,
											}),
									summarizationModels,
									...(transitionModel !== undefined ? { transitionModel } : {}),
								},
								{ summaryModel: STRONG_MODEL_ID, targetModel: SMALL_MODEL_ID },
							),
							data: {
								requests: provider.requests.length,
								summarizationModels,
								transitionModel,
								compactionEntries,
								stderr: probed.stderr.trim().slice(0, 300),
							},
						};
					} finally {
						provider.stop();
					}
				});

				await run(FIT_GATE_ITEMS.singleCompaction, async () =>
					judgeSingleCompaction({
						attempted: fitGateTransition?.ran === true,
						...(fitGateTransition?.ran === true
							? {}
							: {
									reason: "the transition scenario never reached its fill turns, so there is no turn to count",
								}),
						compactionEntries: fitGateTransition?.compactionEntries ?? 0,
						transitionRequests: fitGateTransition?.transitionRequests ?? 0,
					}),
				);

				await run(FIT_GATE_ITEMS.blocked, async () => {
					const provider = startFitGateProvider(FIT_GATE_FILLER_CHARS);
					// A refusal answers `handled` and starts no run, so a blocked stage waits for the notice
					// the refusal carries. The fixture host settles immediately, so `agent_settled` is the
					// other end condition; the 20 second bound remains for an official host that never answers.
					const refused = (count: number): Pick<RpcStep, "waitFor" | "timeoutMs"> => ({
						waitFor: (records, since) =>
							notifyRecords(records).length >= count ||
							modelEvents(records.slice(since), "agent_settled").length > 0,
						timeoutMs: 20_000,
					});
					try {
						const probed = await fitGateStage({
							provider,
							keepRecentTokens: FIT_GATE_KEEP_BLOCKS,
							stages: [
								fitGateAutoStep,
								...fitGateFillSteps(),
								{
									requests: [promptCommand("fitgate-block-one", `${FIT_GATE_BLOCK_MARKERS[0]} answer ok`)],
									...refused(1),
								},
								{
									requests: [promptCommand("fitgate-block-two", `${FIT_GATE_BLOCK_MARKERS[1]} answer ok`)],
									...refused(2),
								},
								fitGateEntriesStep("fitgate-block-entries"),
							],
						});
						const ran = fillTurnsRan(provider);
						const blockRequests = FIT_GATE_BLOCK_MARKERS.reduce(
							(total, marker) => total + provider.conversationRequests(marker),
							0,
						);
						const notices = notifyRecords(probed.records);
						const compactionEntries = compactionEntriesIn(probed.records);
						return {
							...judgeBlocked({
								attempted: ran,
								...(ran
									? {}
									: {
											reason: `the last fill turn was not answered by ${STRONG_MODEL_ID}, so the conversation never crossed the small window`,
										}),
								blockRequests,
								agentStarts: probed.records.filter((record) => record.type === "agent_start").length,
								buildTurns: FIT_GATE_FILL_TURNS,
								notices: notices.length,
								compactionEntries,
							}),
							data: {
								requests: provider.requests.length,
								blockRequests,
								notices: notices.map((text) => text.slice(0, 160)),
								compactionEntries,
								stderr: probed.stderr.trim().slice(0, 300),
							},
						};
					} finally {
						provider.stop();
					}
				});

				const rows = deriveRows(purposes);
				validateMatrix(rows);
				validatePurposeObservations(purposes);
				const observedPurposes = purposes.filter((purpose) => purpose.state !== "not-run");
				const unavailablePurposes = purposes.filter((purpose) => purpose.state === "unavailable");
				// `confirmed` here means the purpose was observed behaving on the dedicated Pi. It does not
				// mean every purpose works: an observation of a missing capability is `unavailable`, and it
				// still counts as observed. The row states and the per-purpose states are both in `data`.
				await run("role/clear/model matrix", async () => ({
					state: observedPurposes.length > 0 ? ("confirmed" as const) : ("not-run" as const),
					detail:
						observedPurposes.length > 0
							? `confirmed here means observed on the dedicated Pi, including ${unavailablePurposes.length} purpose(s) observed as unavailable; ${observedPurposes.length} of ${purposes.length} purposes observed, rows derive from those observations`
							: "no role/clear/model purpose could be observed on this host",
					data: {
						confirmedMeans:
							"a purpose behaviour was observed on the dedicated Pi; unavailable is an observation too",
						rows,
						purposes,
						clearAttempt,
						clearDiagnostics,
					},
				}));

				runner.setEvidence({
					runtime: buildRuntimeEvidence({
						// The runner side names its own runtime; the host side comes from the value the probe
						// extension read inside the managed Pi process.
						runnerRuntime: identifyRuntime({
							bunVersion: typeof Bun === "undefined" ? undefined : Bun.version,
							nodeVersion: process.version,
						}),
						hostRuntime: state?.hostRuntime,
						requiredApis: state?.apis,
						extension: measuredExtension,
					}),
				});
			} catch (error) {
				// A failed official verification must stop the run without writing a result, so the
				// evidence can never record a launch that was not measured against the official set.
				if (error instanceof OfficialArtifactError) throw error;
				const reason = managedSetFailureMessage(error instanceof Error ? error.message : String(error));
				for (const name of processItems) {
					if (!recorded.has(name)) notRun(name, reason);
				}
			}
		}

		// Measured after every launch, and a changed existing agent dir is a failed item, so the exit
		// code below reflects it.
		await runner.verifyExistingAgentDir();
		const resultPath = await runner.writeResult(options.out);
		const evidence = runner.buildEvidence();
		const results = runner.results();
		console.log(`Compatibility result: ${resultPath}`);
		console.log(formatStateCounts(countStates(results)));
		console.log(
			`mode=${evidence.mode} runnerCompleted=${evidence.runnerCompleted} compatibilityMet=${evidence.compatibilityMet}`,
		);
		const failed = results.some((result) => result.state === "failed");
		if (failed) return 1;
		// A guard violation is reported through the item above; the evidence field must agree with it.
		if (evidence.existingAgentDirUnchanged === false) return 1;
		if (options.mode === "official" && !evidence.compatibilityMet) return 1;
		return 0;
	} finally {
		await closeProbeTsreplTool(localTool);
		if (!options.keep) await runner.cleanup();
	}
}

if (import.meta.main) {
	try {
		process.exit(await main());
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
