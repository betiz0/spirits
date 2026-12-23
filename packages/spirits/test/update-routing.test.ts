/**
 * Routing of `update` and of the host's own commands through the launcher.
 *
 * The launcher knows two outcomes for an `update`: the self-update forms reach `runSelfUpdate`, and
 * everything else is refused with the commands that do the rest. A command the host dispatches from its
 * own first argument (`install`, `list`, ...) starts the host without the spirits bundle argument, so the
 * word stays the host's own first argument and the host's exit code comes back unchanged. A test
 * therefore drives `runLauncher` with the self-update, the host spawn, and the network replaced by seams,
 * so the routing is observed without ever touching the binary that runs the tests or running a real host.
 */
import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import { planLauncherArgs, runLauncher } from "../bin/bootstrap.ts";
import { managedSetId } from "../src/constants.ts";
import { OFFICIAL_PI_HOST } from "../src/managed-pi/host.ts";
import type { ManagedSpawnRequest } from "../src/managed-pi/launch.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import type { RunUpdateOptions, UpdateIo, UpdateResult } from "../src/update/run.ts";
import type { FetchLike } from "../src/update/types.ts";
import { cleanupManagedFixture, makeManagedFixture, type ManagedFixture } from "./managed-pi-fixtures.ts";

const fixtures: ManagedFixture[] = [];

afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
});

interface Captured {
	io: UpdateIo;
	out: string[];
	err: string[];
}

function makeIo(): Captured {
	const out: string[] = [];
	const err: string[] = [];
	return { io: { out: (line) => out.push(line), err: (line) => err.push(line) }, out, err };
}

/** A fetch that records URLs and fails, so nothing reaches the network. */
function recordingFetch(): { urls: string[]; fetch: FetchLike } {
	const urls: string[] = [];
	return {
		urls,
		fetch: async (input: string | URL | Request) => {
			urls.push(String(input));
			return new Response("not served", { status: 503 });
		},
	};
}

/** A managed set on disk, so a host launch reaches the spawn seam instead of the install guidance. */
async function launchedFixture(): Promise<{ root: string; home: string }> {
	const fixture = await makeManagedFixture();
	fixtures.push(fixture);
	await installManagedSet({ root: fixture.root, manifest: fixture.manifest, fetch, timeoutMs: 3000 });
	return { root: fixture.root, home: fixture.work };
}

interface UpdateRun {
	exitCode: number;
	/** Managed root the launcher was pointed at, for messages that name a path inside it. */
	root: string;
	/** Isolated home from which the installed launcher path is derived. */
	home: string;
	options: RunUpdateOptions[];
	out: string[];
	err: string[];
	fetchUrls: string[];
	spawnRequests: ManagedSpawnRequest[];
}

/**
 * The host launch prefix, written out literally: the set's bundled Bun, the flags that keep the
 * user's project `.env` and `bunfig.toml` out, and the npm entry point, with no extension argument
 * (design D3). It is both the spawn command prefix and what the `update` refusal names, so a change
 * in the flags fails here.
 */
function directHostCommand(root: string): string {
	const current = join(root, "current");
	const cli = join(current, "pi", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle", "cli.js");
	return `${join(current, "bun")} --no-env-file --config=${join(current, "bunfig.toml")} run ${cli}`;
}

/**
 * The spawn command the launcher builds for the given arguments: the same prefix, but with the Bun
 * that set verification resolved (the release directory, not the `current` link).
 */
function spawnHostCommand(root: string, args: string[]): string[] {
	const prefix = directHostCommand(root).split(" ");
	prefix[0] = join(root, "releases", managedSetId(), "bun");
	return [...prefix, ...args];
}

/** The argv as the caller typed it, or built from the isolated home once the fixture exists. */
type LaunchArgv = string[] | ((home: string) => string[]);

/**
 * Run one launcher invocation with the self-update, the host spawn, and the network replaced.
 * `spawnExitCode` is what the seam reports, standing in for the host's own exit code.
 */
async function runUpdateLaunch(
	argv: LaunchArgv,
	updateResult: UpdateResult,
	spawnExitCode = 0,
): Promise<UpdateRun> {
	const { root, home } = await launchedFixture();
	const args = typeof argv === "function" ? argv(home) : argv;
	const captured = makeIo();
	const recorder = recordingFetch();
	const options: RunUpdateOptions[] = [];
	const spawnRequests: ManagedSpawnRequest[] = [];
	const exitCode = await runLauncher({
		argv: args,
		env: {},
		home,
		root,
		context: { kind: "installed", version: "0.2.0" },
		bunVersion: "1.4.2",
		fetch: recorder.fetch,
		io: captured.io,
		spawn: async (request) => {
			spawnRequests.push(request);
			return spawnExitCode;
		},
		runUpdate: async (updateOptions) => {
			options.push(updateOptions);
			return updateResult;
		},
	});
	return {
		exitCode,
		root,
		home,
		options,
		out: captured.out,
		err: captured.err,
		fetchUrls: recorder.urls,
		spawnRequests,
	};
}

test("the accepted forms plan a self-update and the rest a refusal", () => {
	expect(planLauncherArgs(["update"])).toEqual({ kind: "update", force: false });
	expect(planLauncherArgs(["update", "self", "--force"])).toEqual({ kind: "update", force: true });
	expect(planLauncherArgs(["update", "-a"])).toEqual({ kind: "update", force: false });
	expect(planLauncherArgs(["update", "--extensions"])).toEqual({
		kind: "update-refusal",
		args: ["--extensions"],
	});
	expect(planLauncherArgs(["update", "--all"])).toEqual({ kind: "update-refusal", args: ["--all"] });
});

test("a self-update runs with the launcher's version, force flag, and environment", async () => {
	const run = await runUpdateLaunch(["update", "self", "--force"], {
		exitCode: 0,
		replaced: false,
		releaseTag: "spirits-v0.2.0",
	});
	expect(run.options).toHaveLength(1);
	expect(run.options[0]).toMatchObject({
		force: true,
		installedVersion: "0.2.0",
		execPath: join(run.home, ".spirits", "bin", "spirits"),
		compiled: true,
	});
	// The managed set of the release the update reported is fetched right after the executable step.
	expect(run.fetchUrls.some((url) => url.includes("spirits-v0.2.0"))).toBe(true);
	expect(run.spawnRequests).toHaveLength(0);
});

test("a failing self-update stops before the managed set", async () => {
	const run = await runUpdateLaunch(["update"], { exitCode: 1, replaced: false });
	expect(run.exitCode).toBe(1);
	expect(run.fetchUrls).toHaveLength(0);
	expect(run.spawnRequests).toHaveLength(0);
});

for (const argv of [["update", "--extensions"], ["update", "--all"], ["update", "--unknown"], ["update", "-h"]]) {
	test(`"${argv[1]}" is refused with both commands and no host launch`, async () => {
		const run = await runUpdateLaunch(argv, { exitCode: 0, replaced: true, releaseTag: "spirits-v0.3.0" });
		expect(run.exitCode).not.toBe(0);
		expect(run.options).toHaveLength(0);
		expect(run.fetchUrls).toHaveLength(0);
		expect(run.spawnRequests).toHaveLength(0);
		const message = run.err.join("\n");
		expect(message).toContain("spirits managed-pi update");
		// Measured on the pinned host (Pi 1.5.0): `spirits -- update --extensions` is parsed as a
		// prompt plus an unknown option, because the launcher loads the bundle first and the host only
		// dispatches `update` as its own first argument. The refusal therefore names the host
		// executable and warns about the prompt instead of suggesting the pass-through spelling.
		expect(message).toContain(`${directHostCommand(run.root)} update ${argv.slice(1).join(" ")}`);
		expect(message).toContain('"spirits -- update ..." is a prompt to the model');
		expect(message.split("\n").some((line) => line.trim().startsWith("spirits -- update"))).toBe(false);
	});
}

// Measured on the pinned host (Pi 1.5.0): `<host> list` lists packages, `-e <bundle> list` reads `list`
// as a prompt to the model, and `<host> list -e <bundle>` reports `Unknown option -e for "list"`. A
// command-word launch therefore carries no extension argument, and the word stays the host's first one.
test("every command word launches the host with the word right after the prefix and no bundle", async () => {
	for (const word of OFFICIAL_PI_HOST.commandWords) {
		const run = await runUpdateLaunch([word, "x"], { exitCode: 0, replaced: false });
		expect(run.exitCode).toBe(0);
		expect(run.options).toHaveLength(0);
		expect(run.spawnRequests).toHaveLength(1);
		// The equality also proves the launch carries no `-e <bundle>` argument anywhere.
		expect(run.spawnRequests[0]?.command).toEqual(spawnHostCommand(run.root, [word, "x"]));
	}
});

test("every command word of the host descriptor plans a bundle-less host launch", () => {
	for (const word of OFFICIAL_PI_HOST.commandWords) {
		expect(planLauncherArgs([word, "x"])).toEqual({ kind: "host", args: [word, "x"], loadBundle: false });
		expect(planLauncherArgs([word])).toEqual({ kind: "host", args: [word], loadBundle: false });
	}
	// `update` is the launcher's own command, so it stays out of the host's table.
	expect(OFFICIAL_PI_HOST.commandWords).not.toContain("update");
	expect(planLauncherArgs(["update", "--extensions"])).toEqual({ kind: "update-refusal", args: ["--extensions"] });
});

test("launches that are not command words keep the bundle-loaded plan", () => {
	expect(planLauncherArgs([])).toEqual({ kind: "host", args: [] });
	expect(planLauncherArgs(["--continue"])).toEqual({ kind: "host", args: ["--continue"] });
	expect(planLauncherArgs(["--agent-dir", "/tmp/agent", "list"])).toEqual({
		kind: "host",
		args: ["--agent-dir", "/tmp/agent", "list"],
	});
});

test("a command word behind the separator stays a bundle-loaded host launch", () => {
	expect(planLauncherArgs(["--", "list"])).toEqual({ kind: "host", args: ["list"] });
});

test("a command word keeps its later arguments and separator in the spawn command", async () => {
	const run = await runUpdateLaunch(["mcp", "add", "srv", "--", "some-command", "--flag", "value"], {
		exitCode: 0,
		replaced: false,
	});
	expect(run.exitCode).toBe(0);
	expect(run.spawnRequests).toHaveLength(1);
	expect(run.spawnRequests[0]?.command).toEqual(
		spawnHostCommand(run.root, ["mcp", "add", "srv", "--", "some-command", "--flag", "value"]),
	);
});

test("a host command that fails returns the host's exit code", async () => {
	const run = await runUpdateLaunch(["remove", "absent-extension"], { exitCode: 0, replaced: false }, 1);
	expect(run.exitCode).toBe(1);
	expect(run.spawnRequests).toHaveLength(1);
	expect(run.spawnRequests[0]?.command.slice(-2)).toEqual(["remove", "absent-extension"]);
});

test("bundle loading is kept for launches that are not command words", async () => {
	const cases: (string[] | ((home: string) => string[]))[] = [
		[],
		["--continue"],
		["--", "list"],
		(home) => ["--agent-dir", join(home, "agent"), "list"],
	];
	for (const argv of cases) {
		const run = await runUpdateLaunch(argv, { exitCode: 0, replaced: false });
		expect(run.exitCode).toBe(0);
		expect(run.spawnRequests).toHaveLength(1);
		const bundle = join(run.root, "current", "spirits-extension.js");
		expect(run.spawnRequests[0]?.command).toContain("-e");
		expect(run.spawnRequests[0]?.command).toContain(bundle);
	}
});

test("the separator hands an update invocation to the host untouched", async () => {
	expect(planLauncherArgs(["--", "update", "--extensions"])).toEqual({
		kind: "host",
		args: ["update", "--extensions"],
	});
	const run = await runUpdateLaunch(["--", "update", "--extensions"], {
		exitCode: 0,
		replaced: false,
	});
	expect(run.exitCode).toBe(0);
	expect(run.options).toHaveLength(0);
	expect(run.spawnRequests).toHaveLength(1);
	const command = run.spawnRequests[0]?.command ?? [];
	expect(command.slice(-2)).toEqual(["update", "--extensions"]);
});

test("the launcher help offers the host command words and exits 0", async () => {
	const run = await runUpdateLaunch(["--help"], { exitCode: 0, replaced: false });
	expect(run.exitCode).toBe(0);
	expect(run.spawnRequests).toHaveLength(0);
	const message = run.out.join("\n");
	// The command words are reachable as typed now; only the host's own `update` still names the host
	// executable, and no wording refuses the words.
	expect(message).toContain("(install, remove, uninstall, list, config, auth, mcp) work as typed");
	expect(message).not.toContain("are not reachable here");
	expect(message).not.toContain("spirits does not run");
});

test("a source run refuses to update itself", async () => {
	const { root, home } = await launchedFixture();
	const captured = makeIo();
	const recorder = recordingFetch();
	const options: RunUpdateOptions[] = [];
	const exitCode = await runLauncher({
		argv: ["update"],
		env: {},
		home,
		root,
		context: { kind: "source" },
		bunVersion: "1.4.2",
		fetch: recorder.fetch,
		io: captured.io,
		runUpdate: async (updateOptions) => {
			options.push(updateOptions);
			return { exitCode: 0, replaced: true };
		},
	});
	expect(exitCode).not.toBe(0);
	expect(options).toHaveLength(0);
	expect(captured.err.join("\n")).toContain("running from source");
});
