/**
 * Process-death measurement for the deep verification's auto-save (`always-save-deep-verify-report`
 * task 9.7, design Decision 16, d-verify2 W-3).
 *
 * The product moved the auto-save **write** to `agent_end` and left the announcement at the run's
 * boundary, so that a session killed just after its answer keeps the report. This runner proves that
 * against the real thing: it launches the managed Pi over RPC with the fake provider and the probe
 * fixture, waits for the moment the case asks for — read from the host's own event counts, which the
 * probe fixture writes to disk — and then kills the process with a signal.
 *
 * What is measured, per case:
 *
 * - whether the report file was already on disk **at the moment of the death** (the write's position),
 * - whether it is still on disk, whole, after the process died (the survival),
 * - whether the run had reached any settle boundary when the death landed (the boundary really was
 *   still ahead, so the file cannot have come from it),
 * - and that a death never leaves a half-written file (a report is complete or absent, D12).
 *
 * `stallMs` on the fake reply keeps the response open after the answer streams, which is how a run
 * that answered but has not settled is produced. A case that lets the run settle writes its report
 * before any death is delivered, and stands for "the session ended normally, then died".
 *
 * Usage: bun scripts/managed-pi-compat/verify-report-exit.ts --inputs <build-output-dir>
 *        --out <evidence.json>
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	MANAGED_PI_EXTENSION_ASSET_NAME,
	OPENSPEC_PROPOSAL_FILE_NAME,
	OPENSPEC_ROOT_DIRECTORY_NAME,
	ROUTING_MODEL_ID,
	ROUTING_PROVIDER_ID,
	SETTINGS_FILE_NAME,
	VERIFY_REPORT_FALLBACK_DIR_NAME,
} from "../../packages/spirits/src/constants.ts";
import { computeManagedEnv } from "../../packages/spirits/src/managed-pi/environment.ts";
import { managedRoot, readCurrentSet } from "../../packages/spirits/src/managed-pi/layout.ts";
import type { FakeReply } from "./fake-provider.ts";
import { startFakeProvider } from "./fake-provider.ts";
import { stagedLaunchCommand, stageFixtureBundle } from "./fixture-bundle.ts";
import { createCompatRunner } from "./runner.ts";

/** The answer the stopped run leaves behind, which the auto-save must file whole. */
const PARTIAL_ANSWER =
	"# Deep verification of alpha\n\n- verdict: unknown (stopped)\n\nVERIFY-REPORT-EXIT-PARTIAL-ANSWER\n";
/** A 4 MB body, so a death inside the write is measurable rather than theoretical. */
const HUGE_ANSWER = `${PARTIAL_ANSWER}${"x".repeat(4_000_000)}\n`;
const MARKER = "VERIFY-REPORT-EXIT-ME";
/** The provider keeps the answer on the wire and the run open for this long. */
const STALL_MS = 60_000;
/** How long a case waits for its moment before giving up. */
const MOMENT_TIMEOUT_MS = 60_000;

interface CliOptions {
	inputs: string;
	out: string;
}

function parseArgs(args: readonly string[]): CliOptions {
	const options: Partial<CliOptions> = {};
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "--inputs") options.inputs = args[++index];
		else if (arg === "--out") options.out = args[++index];
		else throw new Error(`Unknown argument: ${arg}`);
	}
	if (!options.inputs || !options.out) {
		throw new Error(
			"Usage: bun scripts/managed-pi-compat/verify-report-exit.ts --inputs <dir> --out <evidence.json>",
		);
	}
	return options as CliOptions;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Counts {
	runs: number;
	ends: number;
	settles: number;
	settled: number;
}

/** The host's own event counts, as the probe fixture wrote them. */
async function counts(path: string): Promise<Counts> {
	try {
		const evidence = JSON.parse(await readFile(path, "utf8")) as {
			runs: unknown[];
			ends: unknown[];
			settles: unknown[];
			settled: unknown[];
		};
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

interface ReportFile {
	name: string;
	chars: number;
}

async function reports(dir: string): Promise<ReportFile[]> {
	let names: string[];
	try {
		names = await readdir(dir);
	} catch {
		return [];
	}
	const files: ReportFile[] = [];
	for (const name of names.sort()) {
		if (!/^d-verify\d+\.md$/.test(name)) continue;
		const text = await readFile(join(dir, name), "utf8").catch(() => "");
		files.push({ name, chars: text.length });
	}
	return files;
}

/** Where in the run the death is delivered. */
type Moment =
	/** A run is open and no answer was recorded. */
	| "run-open"
	/** `agent_end` was delivered: the answer exists and no settle boundary has run. */
	| "answer-recorded"
	/** The session settled and its report is on disk. */
	| "report-on-disk";

interface CaseSpec {
	case: string;
	moment: Moment;
	signal?: "SIGINT" | "SIGTERM" | "SIGHUP" | "SIGKILL";
	/** Send the RPC `abort` instead of a signal, leaving the process alive. */
	abort?: boolean;
	/** Grace past the moment, so a death lands after the write finished rather than inside it. */
	extraMs?: number;
	body?: string;
	/** Let the run settle on its own. */
	noStall?: boolean;
}

interface CaseResult extends CaseSpec {
	/** True when the death was delivered at the moment the case asked for. */
	momentReached: boolean;
	countsAtDeath: Counts;
	/** The report files at the instant before the death was delivered. */
	filesAtDeath: ReportFile[];
	exitCode: number | null;
	countsAfterDeath: Counts;
	changeFiles: ReportFile[];
	fallbackFiles: ReportFile[];
	/** The expected report body length for this case. */
	expectedChars: number;
	/** The extension notices the wire carried before the death. */
	notices: string[];
}

async function runCase(spec: CaseSpec, inputs: string): Promise<CaseResult> {
	const runner = await createCompatRunner({});
	const provider = startFakeProvider(
		{ name: "noop", arguments: {} },
		{
			reply: (): FakeReply =>
				spec.noStall === true
					? { kind: "text", text: spec.body ?? PARTIAL_ANSWER }
					: { kind: "text", text: spec.body ?? PARTIAL_ANSWER, stallMs: STALL_MS },
		},
	);
	const artifactRoot = managedRoot();
	const setId = await readCurrentSet(artifactRoot);
	if (!setId) throw new Error("no installed managed set");
	const staged = await stageFixtureBundle({
		artifactRoot,
		setId,
		bundle: join(inputs, MANAGED_PI_EXTENSION_ASSET_NAME),
		workRoot: runner.workRoot,
	});
	const changeDir = join(runner.workRoot, OPENSPEC_ROOT_DIRECTORY_NAME, "changes", "alpha");
	await mkdir(changeDir, { recursive: true });
	await writeFile(
		join(changeDir, OPENSPEC_PROPOSAL_FILE_NAME),
		"---\nname: alpha\ndescription: probe change\n---\n\n# alpha\n",
	);
	await writeFile(
		join(runner.agentDir, SETTINGS_FILE_NAME),
		`${JSON.stringify({ defaultProvider: "compat-fake", defaultModel: "fake-model" }, null, "\t")}\n`,
	);
	const probeFile = join(runner.workRoot, "probe.json");
	const env = computeManagedEnv({
		env: runner.env({
			ANTHROPIC_API_KEY: "verify-report-exit-fake-key",
			MANAGED_PI_COMPAT_FAKE_PROVIDER_URL: provider.baseUrl,
			MANAGED_PI_COMPAT_VERIFY_REPORT: probeFile,
		}),
		agentDir: runner.agentDir,
		packageDir: staged.set.packageDir,
	}) as Record<string, string | undefined>;

	const child = Bun.spawn(
		[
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
		{ cwd: runner.workRoot, env, stdin: "pipe", stdout: "pipe", stderr: "pipe" },
	);
	const notices: string[] = [];
	void (async () => {
		const reader = child.stdout.getReader();
		let buffer = "";
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += new TextDecoder().decode(value);
			for (;;) {
				const newline = buffer.indexOf("\n");
				if (newline === -1) break;
				const line = buffer.slice(0, newline);
				buffer = buffer.slice(newline + 1);
				if (!line.trim()) continue;
				try {
					const record = JSON.parse(line) as { method?: string; message?: unknown };
					if (record.method === "notify") notices.push(String(record.message ?? ""));
				} catch {
					/* not an RPC line */
				}
			}
		}
	})();
	void (async () => {
		const reader = child.stderr.getReader();
		for (;;) {
			const { done } = await reader.read();
			if (done) break;
		}
	})();

	child.stdin.write(
		`${JSON.stringify({ id: "m", type: "set_model", provider: ROUTING_PROVIDER_ID, modelId: ROUTING_MODEL_ID })}\n`,
	);
	child.stdin.write(
		`${JSON.stringify({ id: "p", type: "prompt", message: `/skill:sprt-opsx-verify-deep alpha ${MARKER}` })}\n`,
	);
	child.stdin.flush();

	let atDeath: Counts = { runs: 0, ends: 0, settles: 0, settled: 0 };
	let filesAtDeath: ReportFile[] = [];
	let reached = false;
	const deadline = Date.now() + MOMENT_TIMEOUT_MS;
	while (Date.now() < deadline) {
		atDeath = await counts(probeFile);
		filesAtDeath = await reports(changeDir);
		const hit =
			(spec.moment === "run-open" && atDeath.runs > 0 && atDeath.ends === 0) ||
			(spec.moment === "answer-recorded" && atDeath.ends > 0 && atDeath.settles === 0 && atDeath.settled === 0) ||
			(spec.moment === "report-on-disk" && filesAtDeath.length > 0 && atDeath.settles > 0);
		if (hit) {
			reached = true;
			if (spec.extraMs !== undefined) await sleep(spec.extraMs);
			atDeath = await counts(probeFile);
			filesAtDeath = await reports(changeDir);
			break;
		}
		await sleep(20);
	}

	if (spec.abort === true) {
		child.stdin.write(`${JSON.stringify({ id: "a", type: "abort" })}\n`);
		child.stdin.flush();
		await sleep(2_000);
		child.stdin.end();
	} else if (spec.signal !== undefined) {
		child.kill(spec.signal);
	}

	const waited = await Promise.race([child.exited, sleep(20_000).then(() => -9999)]);
	const exitCode = waited === -9999 ? null : (waited as number);
	if (waited === -9999) child.kill(9);

	const result: CaseResult = {
		...spec,
		momentReached: reached,
		countsAtDeath: atDeath,
		filesAtDeath,
		exitCode,
		countsAfterDeath: await counts(probeFile),
		changeFiles: await reports(changeDir),
		fallbackFiles: await reports(join(runner.agentDir, VERIFY_REPORT_FALLBACK_DIR_NAME, "alpha")),
		expectedChars: (spec.body ?? PARTIAL_ANSWER).length,
		notices,
	};
	await runner.cleanup();
	provider.stop();
	return result;
}

/** A report is either the whole body or missing; a shorter file is a torn write. */
function wholeOrAbsent(result: CaseResult): boolean {
	const files = [...result.changeFiles, ...result.fallbackFiles];
	return files.every((file) => file.chars === result.expectedChars);
}

async function main(): Promise<number> {
	const cli = parseArgs(process.argv.slice(2));
	const bundle = join(cli.inputs, MANAGED_PI_EXTENSION_ASSET_NAME);
	if (!(await Bun.file(bundle).exists())) throw new Error(`bundle not found: ${bundle}`);

	const cases: CaseResult[] = [];
	// A: the session settled and wrote its report, then dies. The file must survive and nothing may be
	// added, whatever the signal.
	cases.push(
		await runCase(
			{ case: "report-then-sigint", moment: "report-on-disk", signal: "SIGINT", noStall: true },
			cli.inputs,
		),
	);
	cases.push(
		await runCase(
			{ case: "report-then-sigkill", moment: "report-on-disk", signal: "SIGKILL", noStall: true },
			cli.inputs,
		),
	);
	// B: the answer is recorded at `agent_end` and no boundary has run. This is the window design
	// Decision 16 moved the write into, and the one d-verify2 W-3 lost with SIGINT and SIGKILL.
	cases.push(
		await runCase({ case: "agent-end-then-sigint", moment: "answer-recorded", signal: "SIGINT" }, cli.inputs),
	);
	cases.push(
		await runCase({ case: "agent-end-then-sigterm", moment: "answer-recorded", signal: "SIGTERM" }, cli.inputs),
	);
	cases.push(
		await runCase({ case: "agent-end-then-sighup", moment: "answer-recorded", signal: "SIGHUP" }, cli.inputs),
	);
	cases.push(
		await runCase({ case: "agent-end-then-sigkill", moment: "answer-recorded", signal: "SIGKILL" }, cli.inputs),
	);
	// B2: the same window with a grace period, so the death lands after the write rather than inside it.
	cases.push(
		await runCase(
			{ case: "just-after-agent-end-then-sigkill", moment: "answer-recorded", signal: "SIGKILL", extraMs: 400 },
			cli.inputs,
		),
	);
	// C: the run is open with no answer recorded at all. There is nothing to file.
	cases.push(await runCase({ case: "run-open-then-sigint", moment: "run-open", signal: "SIGINT" }, cli.inputs));
	// D: the user stops the run over RPC and the process lives.
	cases.push(await runCase({ case: "run-open-then-rpc-abort", moment: "run-open", abort: true }, cli.inputs));
	// E: a 4 MB body, so a death inside the write is measurable.
	cases.push(
		await runCase(
			{ case: "huge-at-agent-end-then-sigkill", moment: "answer-recorded", signal: "SIGKILL", body: HUGE_ANSWER },
			cli.inputs,
		),
	);
	cases.push(
		await runCase(
			{
				case: "huge-just-after-agent-end-then-sighup",
				moment: "answer-recorded",
				signal: "SIGHUP",
				body: HUGE_ANSWER,
				extraMs: 1_500,
			},
			cli.inputs,
		),
	);

	const stopped = cases.filter((item) => item.moment === "answer-recorded");
	/** A case whose death was delivered with no grace: the same instant the probe recorded `agent_end`. */
	const immediate = (item: CaseResult): boolean => item.extraMs === undefined;
	const filesOf = (item: CaseResult): number => item.changeFiles.length + item.fallbackFiles.length;
	const verdicts: Record<string, boolean> = {
		// The write is at `agent_end`, not at the boundary: a death delivered shortly after the answer was
		// recorded leaves the report on disk, whole, with no settle boundary having run (design Decision 16).
		"report-file-survives-a-death-shortly-after-agent-end":
			(cases.find((item) => item.case === "just-after-agent-end-then-sigkill")?.changeFiles.length ?? 0) === 1,
		"huge-report-survives-a-death-after-its-write":
			cases.find((item) => item.case === "huge-just-after-agent-end-then-sighup")?.changeFiles[0]?.chars ===
			4_000_095,
		// SIGINT in rpc mode, which d-verify2 measured as losing the report, now keeps it once the write is
		// done. At the very instant of `agent_end` a fatal signal still wins: that is the documented loss
		// window (spec 自動保存は run の終端で書きプロセスの死の限界を認める), measured here rather than assumed.
		"death-at-the-instant-of-agent-end-is-the-documented-loss": cases
			.filter(
				(item) =>
					item.moment === "answer-recorded" &&
					immediate(item) &&
					(item.signal === "SIGINT" || item.signal === "SIGKILL"),
			)
			.every((item) => filesOf(item) === 0),
		// A signal the host survives long enough to settle is filed by the aborted boundary even at that
		// instant, with the interrupted notice.
		"a-signal-that-lets-the-host-settle-still-files-the-report": cases
			.filter(
				(item) =>
					item.moment === "answer-recorded" &&
					immediate(item) &&
					(item.signal === "SIGTERM" || item.signal === "SIGHUP"),
			)
			.every((item) => filesOf(item) === 1 && item.notices.some((line) => line.includes("interrupted"))),
		// A report already written survives every signal, and nothing is added to it.
		"report-then-signal-writes-no-second-copy": cases
			.filter((item) => item.moment === "report-on-disk")
			.every((item) => item.changeFiles.length === 1),
		// A death never leaves a torn report: every file is the whole body.
		"process-death-leaves-no-partial-report": cases.every(wholeOrAbsent),
		// A death while the run is open and no answer reached the process leaves nothing: there is no
		// answer to file, and the product invents none.
		"a-death-with-no-answer-writes-nothing": cases
			.filter((item) => item.moment === "run-open" && item.signal !== undefined)
			.every((item) => filesOf(item) === 0),
		// The counterpart, kept as its own claim so no one reads the row above as the whole rule. An RPC
		// stop with the run still open is a race with the provider: the answer either reached the process,
		// in which case it is filed with the interrupted notice, or it did not, in which case nothing is
		// written. Either is honest; a file with no notice and a notice with no file are not.
		"an-rpc-stop-with-the-run-open-files-the-answer-or-writes-nothing": cases
			.filter((item) => item.moment === "run-open" && item.abort === true)
			.every(
				(item) =>
					(filesOf(item) === 1 && item.notices.some((line) => line.includes("interrupted"))) ||
					filesOf(item) === 0,
			),
		// The window really was pre-boundary: no settle had been recorded at the death.
		"agent-end-window-precedes-any-settle-boundary": stopped.every(
			(item) => item.countsAtDeath.settles === 0 && item.countsAtDeath.settled === 0,
		),
		"every-case-reached-its-moment": cases.every((item) => item.momentReached),
	};
	const allHolds = Object.values(verdicts).every((value) => value);

	// The 4 MB bodies stay out of the evidence: what a reader needs is their length and whether the file
	// on disk matches them, not 8 MB of filler.
	const casesOut = cases.map((item) => ({
		...item,
		body: item.body === undefined ? undefined : `<${item.body.length} chars: the partial answer plus filler>`,
	}));
	await writeFile(
		cli.out,
		`${JSON.stringify({ generatedAt: new Date().toISOString(), verdicts, "all-holds": allHolds, cases: casesOut }, null, "\t")}\n`,
	);
	console.log(
		JSON.stringify(
			{
				verdicts,
				"all-holds": allHolds,
				cases: cases.map((item) => ({
					case: item.case,
					reached: item.momentReached,
					atDeath: item.countsAtDeath,
					exit: item.exitCode,
					atDeathFiles: item.filesAtDeath.map((file) => `${file.name}:${file.chars}`),
					changeFiles: item.changeFiles.map((file) => `${file.name}:${file.chars}`),
					fallbackFiles: item.fallbackFiles.map((file) => `${file.name}:${file.chars}`),
					notices: item.notices.map((line) => line.slice(0, 110)),
				})),
			},
			null,
			1,
		),
	);
	return allHolds ? 0 : 1;
}

process.exitCode = await main();
