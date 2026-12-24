/**
 * One live check for `fix-deep-verify-report-window` task 5.3.
 *
 * Flow: open a deep verification on change `alpha`, interrupt its run after the answer streamed
 * (the interrupted answer lands as `d-verify1.md`), **end the process**, then start a second
 * process over the same session with **`spirits --continue` — the compiled launcher binary**, not
 * the host CLI. The staged managed set is what the launcher reads, so the set's own
 * `spirits-extension.js` (the bundle built from this working tree) is loaded by the launcher and no
 * `-e <bundle>` appears in the command. The continuation input answers with a **completed report**
 * (a `### Verdict` heading outside fences) and must land as `d-verify2.md` with the restored notice
 * on the wire; the window must then close, so the next plain input — a fix instruction that no
 * start command recognizes — is answered without the save tool declared and without a `d-verify3`.
 *
 * Usage: bun evidence/run-fdv.ts --bundle <extension.js> --out <evidence.json> --launcher <spirits>
 */

import { readFileSync } from "node:fs";
import { mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	OPENSPEC_PROPOSAL_FILE_NAME,
	OPENSPEC_ROOT_DIRECTORY_NAME,
	ROUTING_MODEL_ID,
	ROUTING_PROVIDER_ID,
	SETTINGS_FILE_NAME,
	TOOL_NAME_VERIFY_REPORT_SAVE,
} from "/home/betiz/projects/spirits/packages/spirits/src/constants.ts";
import { computeManagedEnv } from "/home/betiz/projects/spirits/packages/spirits/src/managed-pi/environment.ts";
import { managedRoot, readCurrentSet } from "/home/betiz/projects/spirits/packages/spirits/src/managed-pi/layout.ts";
import type { FakeReply } from "/home/betiz/projects/spirits/scripts/managed-pi-compat/fake-provider.ts";
import { startFakeProvider } from "/home/betiz/projects/spirits/scripts/managed-pi-compat/fake-provider.ts";
import { stageFixtureBundle } from "/home/betiz/projects/spirits/scripts/managed-pi-compat/fixture-bundle.ts";
import { type RpcRecord, type RpcRequest, runStagedRpcProbe } from "/home/betiz/projects/spirits/scripts/managed-pi-compat/rpc.ts";
import { createCompatRunner } from "/home/betiz/projects/spirits/scripts/managed-pi-compat/runner.ts";

const FAKE_PROVIDER_ENV = "MANAGED_PI_COMPAT_FAKE_PROVIDER_URL";
const PROBE_ENV = "MANAGED_PI_COMPAT_VERIFY_REPORT";
const COMPAT_PROVIDER = "compat-fake";
const FAKE_MODEL_ID = "fake-model";
const RPC_TIMEOUT_MS = 60_000;

const ABORT_MARKER = "FDV-WINDOW-ABORT-ME";
const CONTINUE_MARKER = "FDV-WINDOW-CONTINUE-ME";
const FIX_MARKER = "FDV-WINDOW-FIX-ME";
/** The answer the interrupted run streams before the abort lands (no `### Verdict`). */
const PARTIAL_ANSWER = "# Deep verification of alpha\n\n- verdict: unknown (stopped)\n\nFDV-WINDOW-PARTIAL\n";
/** The completed report: a `### Verdict` heading outside any fence. */
const COMPLETED_BODY =
	"# Deep verification of alpha\n\n### Verdict\n\n- verdict: PASS (completed after the restart)\n\nFDV-WINDOW-COMPLETED\n";
/** The fix instruction's answer: no `### Verdict` heading, so it is not a completed report. */
const FIX_BODY = "# 修正報告\n\nW-1 を直しました。\n\nFDV-WINDOW-FIX-BODY\n";
/** The new adoption notice wording (`constants.ts`, chunk 3). */
const RESTORED_NOTICE_PHRASE = "only a completed report will be saved";
/** How long the interrupted run holds its response open after the answer streamed. */
const STALL_MS = 8_000;

function parseArgs(args: readonly string[]): { bundle: string; out: string; launcher: string } {
	let bundle = "";
	let out = "";
	let launcher = "";
	for (let index = 0; index < args.length; index += 1) {
		if (args[index] === "--bundle") bundle = args[index + 1] ?? "";
		else if (args[index] === "--out") out = args[index + 1] ?? "";
		else if (args[index] === "--launcher") launcher = args[index + 1] ?? "";
	}
	if (!bundle || !out || !launcher) {
		throw new Error("Usage: run-fdv.ts --bundle <extension.js> --out <evidence.json> --launcher <spirits>");
	}
	return { bundle, out, launcher };
}

function textOfContent(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((block) => String((block as { text?: unknown }).text ?? "")).join("");
}

interface ProbeEvidence {
	mode: string;
	runs: Array<{ prompt: string; messageType: string; activeTools: string[]; promptHasTool: boolean }>;
	settles: Array<{ entries: number; canContinue: boolean; outcome: string }>;
	settled: Array<{ aborted: boolean }>;
	ends: Array<{ messages: number; lastRole: string; lastTextChars: number; lastStopReason: string }>;
}

function readProbe(path: string): ProbeEvidence {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as ProbeEvidence;
	} catch {
		return { mode: "", runs: [], settles: [], settled: [], ends: [] };
	}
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

function notifyTexts(records: readonly RpcRecord[]): string[] {
	return records
		.filter((record) => record.type === "extension_ui_request" && record.method === "notify")
		.map((record) => String(record.message ?? ""));
}

async function dVerifyNames(dir: string): Promise<string[]> {
	try {
		const names = await readdir(dir);
		return names.filter((name) => /^d-verify\d+\.md$/.test(name)).sort();
	} catch {
		return [];
	}
}

async function main(): Promise<number> {
	const cli = parseArgs(process.argv.slice(2));
	const provider = startFakeProvider(
		{ name: "noop", arguments: {} },
		{
			reply: (body): FakeReply => {
				const messages = ((body as { messages?: Array<{ role?: string; content?: unknown }> })?.messages ??
					[]) as Array<{ role?: string; content?: unknown }>;
				let lastUser = -1;
				for (let index = messages.length - 1; index >= 0; index -= 1) {
					if (messages[index]?.role === "user") {
						lastUser = index;
						break;
					}
				}
				const newestUserText = lastUser === -1 ? "" : textOfContent(messages[lastUser]?.content);
				const toolResultAfterUser = messages.slice(lastUser + 1).some((message) => message.role === "tool");
				if (!toolResultAfterUser && newestUserText.includes(CONTINUE_MARKER)) {
					return { kind: "text", text: COMPLETED_BODY };
				}
				if (!toolResultAfterUser && newestUserText.includes(FIX_MARKER)) {
					return { kind: "text", text: FIX_BODY };
				}
				if (!toolResultAfterUser && newestUserText.includes(ABORT_MARKER)) {
					return { kind: "text", text: PARTIAL_ANSWER, stallMs: STALL_MS };
				}
				return { kind: "text", text: "fdv probe answer ok" };
			},
		},
	);

	const runner = await createCompatRunner({});
	const artifactRoot = managedRoot();
	const setId = await readCurrentSet(artifactRoot);
	if (!setId) {
		await runner.cleanup();
		provider.stop();
		throw new Error(`no installed managed set under ${artifactRoot}`);
	}
	// The launcher resolves the managed set as `<HOME>/.spirits/managed-pi` and launches `current`, so the
	// staged set is placed under the run's fake HOME and `current` is pointed at it. Nothing here touches
	// the real `~/.spirits`: `artifactRoot` is only read.
	const home = runner.env().HOME ?? join(runner.workRoot, "home");
	const staged = await stageFixtureBundle({
		artifactRoot,
		setId,
		bundle: cli.bundle,
		workRoot: join(runner.workRoot, "stage"),
	});
	const stagedRoot = join(runner.workRoot, "stage", "managed-set");
	await mkdir(join(home, ".spirits"), { recursive: true });
	await symlink(stagedRoot, join(home, ".spirits", "managed-pi"), "dir");
	await symlink(join("releases", setId), join(stagedRoot, "current"), "dir");

	const changeDir = join(runner.workRoot, OPENSPEC_ROOT_DIRECTORY_NAME, "changes", "alpha");
	await mkdir(changeDir, { recursive: true });
	await writeFile(
		join(changeDir, OPENSPEC_PROPOSAL_FILE_NAME),
		`---\nname: alpha\ndescription: probe change\n---\n\n# alpha\n`,
	);
	await writeFile(
		join(runner.agentDir, SETTINGS_FILE_NAME),
		`${JSON.stringify({ defaultProvider: COMPAT_PROVIDER, defaultModel: FAKE_MODEL_ID }, null, "\t")}\n`,
	);

	const envFor = (probeFile: string) =>
		computeManagedEnv({
			env: runner.env({
				ANTHROPIC_API_KEY: "fdv-fake-key",
				[FAKE_PROVIDER_ENV]: provider.baseUrl,
				[PROBE_ENV]: probeFile,
			}),
			agentDir: runner.agentDir,
			packageDir: staged.set.packageDir,
		}) as Record<string, string | undefined>;

	/**
	 * The command of one process: the compiled launcher binary, its own argument, then the host flags.
	 *
	 * The spirits bundle is deliberately absent — the launcher loads `<current>/spirits-extension.js`,
	 * which is the bundle built from this tree and staged above. Only the compat probe and the fake
	 * provider are added by hand, and `--no-extensions` keeps the agent directory's own extensions out.
	 */
	const launch = (extra: readonly string[]): string[] => [
		cli.launcher,
		"--mode",
		"rpc",
		"--no-extensions",
		"-e",
		join("/home/betiz/projects/spirits/scripts/managed-pi-compat/fixtures", "verify-report-probe.ts"),
		"-e",
		join("/home/betiz/projects/spirits/scripts/managed-pi-compat/fixtures", "custom-provider.ts"),
		...extra,
	];
	const commandA = launch([]);
	const commandB = launch(["--continue"]);

	// ---- Process A: open deep verification, interrupt, end the process. ----
	const probeA = join(runner.workRoot, "probe-a.json");
	let beforeSettled = 0;
	const aborted = await runStagedRpcProbe({
		command: commandA,
		cwd: runner.workRoot,
		env: envFor(probeA),
		stages: [
			{ requests: [{ id: "model-a", type: "set_model", provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID }] },
			{
				requests: [promptRequest("deep-abort", `/skill:sprt-opsx-verify-deep alpha ${ABORT_MARKER}`)],
				waitFor: () => {
					beforeSettled = Math.max(beforeSettled, readProbe(probeA).settled.length);
					return false;
				},
				timeoutMs: 2_500,
			},
			{
				requests: [{ id: "abort", type: "abort" }],
				waitFor: (records, since) =>
					respondedTo("abort")(records, since) && readProbe(probeA).settled.length > beforeSettled,
				timeoutMs: 30_000,
			},
			{ requests: [], waitFor: () => false, timeoutMs: 1_500 },
		],
	});
	// The staged probe closes stdin here: this is the "終了" of the interrupted session.
	const filesAfterA = await dVerifyNames(changeDir);
	const evidenceA = await readFile(probeA, "utf8").catch(() => "{}");
	const partialOnDisk = await readFile(join(changeDir, "d-verify1.md"), "utf8").catch(() => undefined);

	// ---- Process B: `--continue`, completed report, then the fix instruction. ----
	const probeB = join(runner.workRoot, "probe-b.json");
	const resumed = await runStagedRpcProbe({
		command: commandB,
		cwd: runner.workRoot,
		env: envFor(probeB),
		stages: [
			{ requests: [{ id: "model-b", type: "set_model", provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID }] },
			{
				requests: [promptRequest("continue", `continue the stopped verification ${CONTINUE_MARKER}`)],
				waitFor: settledSince,
				timeoutMs: RPC_TIMEOUT_MS,
			},
			{ requests: [], waitFor: () => false, timeoutMs: 1_500 },
			{
				requests: [promptRequest("fix", `修正指示: 指摘を直して結果を報告して ${FIX_MARKER}`)],
				waitFor: settledSince,
				timeoutMs: RPC_TIMEOUT_MS,
			},
			{ requests: [], waitFor: () => false, timeoutMs: 1_500 },
		],
	});
	const filesAfterB = await dVerifyNames(changeDir);
	const evidenceB = await readFile(probeB, "utf8").catch(() => "{}");
	const completedOnDisk = await readFile(join(changeDir, "d-verify2.md"), "utf8").catch(() => undefined);

	const probeAdata = readProbe(probeA);
	const probeBdata = readProbe(probeB);
	const runWith = (runs: ProbeEvidence["runs"], marker: string) => runs.find((run) => run.prompt.includes(marker));
	const noticesB = notifyTexts(resumed.records);

	const claims = {
		// Process A: the interrupted run filed its answer as d-verify1.
		"interrupted-run-wrote-d-verify1": filesAfterA.join(",") === "d-verify1.md",
		"d-verify1-holds-the-partial-answer": partialOnDisk === PARTIAL_ANSWER,
		"deep-open-run-declared-the-save-tool":
			runWith(probeAdata.runs, ABORT_MARKER)?.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE) === true,
		"interrupt-settled-aborted": probeAdata.settled.some((entry) => entry.aborted === true),
		// Both processes ran through the launcher: the binary is the first token, the second one carries
		// `--continue`, and neither names the staged bundle, which is the launcher's to load.
		"launched-through-the-spirits-binary":
			commandA[0] === cli.launcher &&
			commandB[0] === cli.launcher &&
			!commandA.includes(staged.extensionPath) &&
			!commandB.includes(staged.extensionPath),
		"process-B-ran-spirits-continue": commandB.includes("--continue"),
		// Process B: `--continue` adopted the mark, the completed report landed as d-verify2.
		"continue-run-declared-the-save-tool":
			runWith(probeBdata.runs, CONTINUE_MARKER)?.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE) === true,
		"d-verify2-holds-the-completed-body": completedOnDisk === COMPLETED_BODY,
		"restored-notice-says-only-completed-is-saved": noticesB.some((text) => text.includes(RESTORED_NOTICE_PHRASE)),
		// The completed save closed the window: the fix run has no save tool and wrote nothing.
		"fix-run-has-no-save-tool":
			runWith(probeBdata.runs, FIX_MARKER)?.activeTools.includes(TOOL_NAME_VERIFY_REPORT_SAVE) === false,
		"fix-instruction-wrote-no-d-verify3": filesAfterB.join(",") === "d-verify1.md,d-verify2.md",
	};

	const evidence = {
		claims,
		allHolds: Object.values(claims).every((value) => value === true),
		// How the two processes were started, verbatim (task 5.3: the launch command is evidence).
		launchCommandA: commandA,
		launchCommandB: commandB,
		launcherBinary: cli.launcher,
		stagedExtensionPath: staged.extensionPath,
		managedSetLink: join(home, ".spirits", "managed-pi", "current"),
		filesAfterA,
		filesAfterB,
		probeA: JSON.parse(evidenceA) as ProbeEvidence,
		probeB: JSON.parse(evidenceB) as ProbeEvidence,
		noticesB,
		processA: { exitCode: aborted.exitCode, stderr: aborted.stderr.slice(0, 2000) },
		processB: { exitCode: resumed.exitCode, stderr: resumed.stderr.slice(0, 2000) },
	};
	await writeFile(cli.out, `${JSON.stringify(evidence, null, 2)}\n`);

	provider.stop();
	await runner.cleanup();
	return evidence.allHolds ? 0 : 1;
}

const code = await main();
process.exitCode = code;
