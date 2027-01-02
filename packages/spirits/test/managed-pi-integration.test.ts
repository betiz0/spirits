import { afterAll, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { classifyManagedPiArgs } from "../src/managed-pi/classify.ts";
import { runManagedCommand } from "../src/managed-pi/command.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { launchManagedPi } from "../src/managed-pi/launch.ts";
import { hostExecutablePath } from "../src/managed-pi/host.ts";
import { readCurrentSet, managedBunPath } from "../src/managed-pi/layout.ts";
import { repairManagedSet } from "../src/managed-pi/repair.ts";
import { updateManagedSet } from "../src/managed-pi/update.ts";
import { classifyUpdateArgs } from "../src/update/classify.ts";
import { cleanupManagedFixture, directoryExists, FAKE_RPC_PI_SCRIPT, makeManagedFixture, PI_SCRIPT, type ManagedFixture } from "./managed-pi-fixtures.ts";

const fixtures: ManagedFixture[] = [];
afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
});

const silent = { out: () => {}, err: () => {} };

/** Path, modification time, and content of every file under `root`, in a stable order. */
async function snapshotTree(root: string): Promise<string> {
	const entries: string[] = [];
	async function walk(dir: string): Promise<void> {
		for (const name of (await readdir(dir)).sort()) {
			const path = join(dir, name);
			const info = await lstat(path);
			if (info.isDirectory()) {
				await walk(path);
				continue;
			}
			entries.push(`${relative(root, path)}\t${info.mtimeMs}\t${await readFile(path, "utf8")}`);
		}
	}
	await walk(root);
	return entries.join("\n");
}

test("managed commands leave the existing agent fixture unchanged", async () => {
	// `PI_SCRIPT` exits 0 for both `--version` and a plain launch, so the real spawner can run it.
	const fixture = await makeManagedFixture({ piScript: PI_SCRIPT });
	fixtures.push(fixture);
	const home = fixture.work;
	const existing = join(home, ".spirits", "agent");
	await mkdir(join(existing, "sessions", "project"), { recursive: true });
	await mkdir(join(existing, "extensions"), { recursive: true });
	await writeFile(join(existing, "settings.json"), '{"theme":"dark"}\n');
	await writeFile(join(existing, "auth.json"), '{"anthropic":"fixture-secret"}\n');
	await writeFile(join(existing, "sessions", "project", "session.jsonl"), '{"type":"session"}\n');
	await writeFile(join(existing, "extensions", "index.ts"), "export default function () {}\n");
	const before = await snapshotTree(existing);

	await installManagedSet({ root: fixture.root, manifest: fixture.manifest, fetch, timeoutMs: 3000 });
	await updateManagedSet({ root: fixture.root, manifest: fixture.manifest, fetch, timeoutMs: 3000 });
	await repairManagedSet({ root: fixture.root, setId: fixture.manifest.setId, fetch, timeoutMs: 3000 });
	await runManagedCommand({ root: fixture.root, action: { kind: "help" }, env: {}, fetch, home, version: "0.1.0", compiled: true, io: silent });
	// Version and the plain launch go through the production spawner (`spawnManagedProcess`), not a
	// seam, so the test exercises the same child-process path the wrapper uses.
	for (const args of [["--version"], []]) {
		const result = await launchManagedPi({
			root: fixture.root,
			args,
			env: {},
			home,
			io: silent,
		});
		expect(result).toEqual({ exitCode: 0, launched: true });
	}

	// Every existing file keeps its path, bytes, and modification time, and nothing new appeared.
	expect(await snapshotTree(existing)).toBe(before);
	expect(await directoryExists(join(fixture.root, "agent"))).toBe(true);
}, 120_000);

test("install, update, launch, and the compatibility runner complete on a fixture set", async () => {
	const first = await makeManagedFixture({ piScript: FAKE_RPC_PI_SCRIPT });
	const second = await makeManagedFixture({
		piScript: FAKE_RPC_PI_SCRIPT,
		extensionBody: "export default function updated() {}\n",
	});
	fixtures.push(first, second);
	await installManagedSet({ root: first.root, manifest: first.manifest, fetch, timeoutMs: 3000 });
	expect(await readCurrentSet(first.root)).toBe(first.manifest.setId);

	await updateManagedSet({ root: first.root, manifest: second.manifest, fetch, timeoutMs: 3000 });
	expect(await readCurrentSet(first.root)).toBe(second.manifest.setId);

	let command: string[] = [];
	const launched = await launchManagedPi({
		root: first.root,
		args: ["--version"],
		env: {},
		home: first.work,
		spawn: async (request) => {
			command = request.command;
			return 0;
		},
		io: silent,
	});
	expect(launched).toEqual({ exitCode: 0, launched: true });
	expect(command.slice(0, 5)).toEqual([
		managedBunPath(first.root, second.manifest.setId),
		"--no-env-file",
		`--config=${join(first.root, "current", "bunfig.toml")}`,
		"run",
		hostExecutablePath(join(first.root, "current")),
	]);

	const outDir = await mkdtemp(join(tmpdir(), "spirits-managed-integration-result-"));
	try {
		const out = join(outDir, "result.json");
		const startedAt = Date.now();
		const child = Bun.spawn(
			[
				process.execPath,
				join(import.meta.dir, "..", "..", "..", "scripts", "managed-pi-compat", "run.ts"),
				// The fixture mode is what stages a set around the installed release; the default is now
				// official, which measures a fixed artifact and needs its digest and a commit.
				"--mode",
				"fixture",
				"--artifact-root",
				first.root,
				"--out",
				out,
			],
			{ stdout: "pipe", stderr: "pipe" },
		);
		const exitCode = await child.exited;
		const processMs = Date.now() - startedAt;
		const stderr = await new Response(child.stderr).text();
		const result = JSON.parse(await readFile(out, "utf8")) as {
			results: Array<{ name: string; state: string; detail?: string; durationMs?: number }>;
		};
		expect(result.results.filter((entry) => entry.state === "failed")).toEqual([]);
		expect(stderr).toBe("");
		expect(exitCode).toBe(0);
		const states = new Set(result.results.map((entry) => entry.state));
		for (const state of ["confirmed", "limited", "not-run"]) expect(states.has(state)).toBe(true);
		const names = new Set(result.results.map((entry) => entry.name));
		expect(names.has("managed extension load")).toBe(true);
		expect(names.has("data read compatibility")).toBe(true);
		expect(names.has("role/clear/model matrix")).toBe(true);
		// The three observations that replaced the pin tests reaching into pi's sources (§8.1) are items of
		// every run, whatever the host answers. Their state is the measurement; being absent is not.
		for (const item of [
			"startup art colours resolve distinctly",
			"system prompt keeps pi defaults and spirits additions",
			"rlm child model comes from the answering response",
		]) {
			expect(names.has(item), item).toBe(true);
		}

		// Item-level breakdown: every item whose check ran reports its own time, and the sum of those
		// times is compared with the whole runner process, which is what makes the 80 s visible.
		const executed = result.results.filter((entry) => entry.durationMs !== undefined);
		for (const entry of result.results) {
			if (entry.state === "not-run") continue;
			expect(typeof entry.durationMs, `${entry.name} の durationMs`).toBe("number");
			expect(entry.durationMs!, `${entry.name} の durationMs`).toBeGreaterThanOrEqual(0);
		}
		// Only items recorded without running a check are left without a time. The fit gate item runs
		// its check and ends as `not-run`, so it still carries a time.
		const fitGate = result.results.find(
			(entry) => entry.name === "fit gate refuses a conversation that stays over the small window",
		);
		expect(fitGate?.state).toBe("not-run");
		expect(typeof fitGate?.durationMs, `${fitGate?.name} の durationMs`).toBe("number");
		expect(fitGate!.durationMs).toBeGreaterThanOrEqual(0);
		expect(result.results.every((entry) => entry.durationMs === undefined || entry.durationMs < processMs)).toBe(true);
		const itemSum = executed.reduce((total, entry) => total + (entry.durationMs ?? 0), 0);
		console.log("[integration] compat runner item breakdown (ms):");
		const ranked = [...executed].sort((left, right) => (right.durationMs ?? 0) - (left.durationMs ?? 0));
		for (const entry of ranked) console.log(`[integration]   ${entry.name}: ${entry.durationMs} ms`);
		console.log(`[integration] compat items total: ${itemSum} ms`);
		console.log(`[integration] compat runner process total: ${processMs} ms`);
		console.log(`[integration] compat outside items: ${processMs - itemSum} ms`);
	} finally {
		await rm(outDir, { recursive: true, force: true });
	}

	expect(classifyManagedPiArgs(["managed-pi", "update"])).toEqual({ kind: "update" });
	expect(classifyManagedPiArgs(["update"])).toEqual({ kind: "none" });
	expect(classifyUpdateArgs(["update"]).kind).toBe("self-update");
}, 120_000);
