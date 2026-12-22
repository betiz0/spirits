import { afterAll, expect, test } from "bun:test";
import { chmod, lstat, mkdir, readdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runBootstrapHelper } from "../bin/bootstrap-helper.ts";
import { ENV_AGENT_DIR, MANAGED_PI_MANIFEST_ASSET_NAME, managedSetId } from "../src/constants.ts";
import { runManagedCommand } from "../src/managed-pi/command.ts";
import { runDefaultManagedStartup, type DefaultManagedStartupOptions } from "../src/managed-pi/default-route.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import type { ManagedSpawnRequest } from "../src/managed-pi/launch.ts";
import {
	managedBunPath,
	managedBunfigPath,
	managedInstalledStatePath,
	managedSetDir,
	readCurrentSet,
	switchCurrent,
} from "../src/managed-pi/layout.ts";
import { directoryExists, stripBunFromInstalledSet } from "./managed-pi-fixtures.ts";
import { makeReleaseFixture, stopManagedReleaseFixtures, type ReleaseFixture } from "./managed-pi-release-fixtures.ts";

afterAll(stopManagedReleaseFixtures);

interface Harness {
	fixture: ReleaseFixture;
	baseUrl: string;
	home: string;
	root: string;
	agentDir: string;
	backupsDir: string;
	argsFile: string;
	envFile: string;
	settingsFile: string;
	out: string[];
	err: string[];
	/** Run the default route with the production spawner: the recorded Pi really runs. */
	run(overrides?: Partial<DefaultManagedStartupOptions>): Promise<{
		exitCode: number;
		launched: boolean;
		agentDir: string;
	}>;
	envOf(): Promise<Record<string, string>>;
	argsOf(): Promise<string>;
}

async function makeHarness(fixture: ReleaseFixture, installed: boolean): Promise<Harness> {
	if (installed) {
		await installManagedSet({
			root: fixture.root,
			manifest: fixture.manifest,
			fetch,
			timeoutMs: 5000,
			io: { out: () => {}, err: () => {} },
		});
	}
	const out: string[] = [];
	const err: string[] = [];
	const harness: Harness = {
		fixture,
		baseUrl: fixture.baseUrl,
		home: fixture.home,
		root: fixture.root,
		agentDir: join(fixture.home, ".spirits", "agent"),
		backupsDir: join(fixture.home, ".spirits", "backups"),
		argsFile: join(fixture.home, "args.txt"),
		envFile: join(fixture.home, "env.txt"),
		settingsFile: join(fixture.home, "written-settings.json"),
		out,
		err,
		envOf: async () =>
			Object.fromEntries(
				(await readFile(harness.envFile, "utf8"))
					.split("\n")
					.filter((line) => line.includes("="))
					.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
			),
		argsOf: () => readFile(harness.argsFile, "utf8"),
		// The fixture server stands in for the release host, so the managed manifest of
		// `spirits-v<version>` is served from it.
		run: (overrides = {}) =>
			runDefaultManagedStartup({
				root: fixture.root,
				home: fixture.home,
				version: "0.1.0",
				// The compiled launcher knows a release; the uncompiled path is its own case.
				compiled: true,
				fetch,
				args: [],
				io: { out: (line) => out.push(line), err: (line) => err.push(line) },
				...overrides,
				env: {
					PATH: process.env.PATH ?? "/usr/bin:/bin",
					SPIRITS_RELEASE_BASE_URL: fixture.baseUrl,
					PI_ARGS_FILE: harness.argsFile,
					PI_ENV_FILE: harness.envFile,
					PI_SETTINGS_FILE: harness.settingsFile,
					...(overrides.env ?? {}),
				},
			}),
	};
	return harness;
}

async function entries(dir: string): Promise<string[]> {
	try {
		return (await readdir(dir)).sort();
	} catch {
		return [];
	}
}

test("the default route launches managed with the fork's agent directory", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const result = await harness.run();
	expect(result.exitCode).toBe(0);
	expect(result.launched).toBe(true);
	expect(result.agentDir).toBe(harness.agentDir);
	const env = await harness.envOf();
	expect(env.SPIRITS_CODING_AGENT_DIR).toBe(harness.agentDir);
	// Pi takes the session directory as the directory itself, so pinning it here would move new
	// sessions out of the layout the fork route wrote. The default route leaves it unset.
	expect(env.SPIRITS_CODING_AGENT_SESSION_DIR).toBeUndefined();
	expect(env.PI_CODING_AGENT_DIR).toBeUndefined();
	expect(env.PI_APP_NAME).toBeUndefined();
	expect(env.PI_PACKAGE_DIR).toContain(join("managed-pi", "current", "pi"));
	// The child wrote into the existing-rule agent dir, and nothing under the managed root's agent.
	expect(await readFile(harness.settingsFile, "utf8")).toContain("dark");
	expect(await entries(join(harness.root, "agent"))).toEqual([]);
}, 60_000);

test("explicit and defaulted agent directories follow the caller", async () => {
	const fixture = await makeReleaseFixture();
	const harness = await makeHarness(fixture, true);
	const custom = join(fixture.home, "elsewhere-agent");
	const result = await harness.run({
		env: {
			PATH: "/usr/bin:/bin",
			SPIRITS_CODING_AGENT_DIR: custom,
			PI_ARGS_FILE: harness.argsFile,
			PI_ENV_FILE: harness.envFile,
		},
	});
	expect(result.exitCode).toBe(0);
	expect((await harness.envOf())[ENV_AGENT_DIR]).toBe(custom);
});

test("Pi arguments are forwarded unchanged", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	for (const args of [
		["--continue"],
		["--resume"],
		["--session", join("relative", "session.jsonl")],
		["--fork", "session.jsonl"],
		["--session-dir", "/tmp/sessions"],
		["--export", "out.html", "session.jsonl"],
		["--help"],
	]) {
		const result = await harness.run({ args });
		expect(result.exitCode).toBe(0);
		// The caller's arguments reach the dedicated Pi unchanged, after the bundle selection.
		const received = (await harness.argsOf()).trim();
		expect(received.endsWith(args.join(" "))).toBe(true);
		expect(received.startsWith("-e ")).toBe(true);
	}
}, 60_000);

test("the first launch backs the agent directory up once", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), '{"theme":"light"}\n');
	await writeFile(join(harness.agentDir, "auth.json"), '{"key":"secret"}\n');
	await chmod(join(harness.agentDir, "auth.json"), 0o600);
	await mkdir(join(harness.agentDir, "private"), { recursive: true });
	await chmod(join(harness.agentDir, "private"), 0o700);
	const outside = join(harness.home, "outside-skills");
	await mkdir(outside, { recursive: true });
	await writeFile(join(outside, "SKILL.md"), "outside body\n");
	await symlink(outside, join(harness.agentDir, "skills"));

	const first = await harness.run();
	expect(first.exitCode).toBe(0);
	const backups = await entries(harness.backupsDir);
	expect(backups.length).toBe(1);
	expect(backups[0]).toMatch(/^agent-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/);
	const backup = join(harness.backupsDir, backups[0] as string);
	expect(await entries(backup)).toEqual(["auth.json", "private", "settings.json", "skills"]);
	expect(await readFile(join(backup, "settings.json"), "utf8")).toContain("light");
	expect((await lstat(join(backup, "auth.json"))).mode & 0o777).toBe(0o600);
	expect((await lstat(join(backup, "private"))).mode & 0o777).toBe(0o700);
	// The link stayed a link and its target was never copied.
	expect((await lstat(join(backup, "skills"))).isSymbolicLink()).toBe(true);
	expect(await entries(join(backup, "skills"))).toEqual(["SKILL.md"]);

	const listing = harness.out.join("\n");
	expect(listing).toContain(`Backup: ${backup}`);
	expect(listing).toContain("Size:");
	expect(listing).toContain("skills");
	expect(listing).toContain(outside);

	// The record keeps a second launch from copying again.
	const second = await harness.run();
	expect(second.exitCode).toBe(0);
	expect(await entries(harness.backupsDir)).toEqual(backups);
	expect(await readFile(join(harness.root, "agent-backup.json"), "utf8")).toContain(backup);
}, 60_000);

test("a different agent directory gets its own first backup", async () => {
	// The record is per agent directory (S-2): pointing `SPIRITS_CODING_AGENT_DIR` at another
	// directory is that directory's first managed launch, not a repeat of the default one.
	const fixture = await makeReleaseFixture();
	const harness = await makeHarness(fixture, true);
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), '{"which":"default"}\n');
	const custom = join(fixture.home, "chosen-agent");
	await mkdir(custom, { recursive: true });
	await writeFile(join(custom, "settings.json"), '{"which":"chosen"}\n');

	// Distinct timestamps: two directories handled inside the same second would derive the same
	// backup directory name (recorded as follow-up W-5).
	const first = await harness.run({ now: new Date("2026-11-12T08:00:00.000Z") });
	expect(first.exitCode).toBe(0);
	expect(await entries(harness.backupsDir)).toHaveLength(1);

	const second = await harness.run({
		now: new Date("2026-11-12T08:00:01.000Z"),
		env: {
			PATH: "/usr/bin:/bin",
			SPIRITS_CODING_AGENT_DIR: custom,
			PI_ARGS_FILE: harness.argsFile,
			PI_ENV_FILE: harness.envFile,
		},
	});
	expect(second.exitCode).toBe(0);
	expect(await entries(harness.backupsDir)).toHaveLength(2);
	// The second copy is the custom directory's content, not the default one's.
	const secondBackup = join(harness.backupsDir, "agent-2026-11-12T08-00-01Z");
	expect(await readFile(join(secondBackup, "settings.json"), "utf8")).toContain("chosen");
	// A third launch of either directory copies nothing.
	await harness.run({ now: new Date("2026-11-12T08:00:02.000Z") });
	await harness.run({
		now: new Date("2026-11-12T08:00:03.000Z"),
		env: {
			PATH: "/usr/bin:/bin",
			SPIRITS_CODING_AGENT_DIR: custom,
			PI_ARGS_FILE: harness.argsFile,
			PI_ENV_FILE: harness.envFile,
		},
	});
	expect(await entries(harness.backupsDir)).toHaveLength(2);
}, 60_000);

test("a missing agent directory records the backup without copying", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const result = await harness.run();
	expect(result.exitCode).toBe(0);
	expect(await entries(harness.backupsDir)).toEqual([]);
	expect(await Bun.file(join(harness.root, "agent-backup.json")).exists()).toBe(true);
	expect(harness.out.join("\n")).toContain("No agent directory to back up yet");
}, 60_000);

test("a failed backup stops the launch", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), "{}\n");
	// A read-only backups root makes every copy and rename under it fail.
	await mkdir(harness.backupsDir, { recursive: true });
	await chmod(harness.backupsDir, 0o500);
	try {
		const result = await harness.run();
		expect(result.exitCode).toBe(1);
		expect(result.launched).toBe(false);
		const message = harness.err.join("\n");
		expect(message).toContain("The managed launch did not start");
		expect(message).toContain("spirits managed-pi repair");
		expect(message).toContain("Rollback:");
		expect(message).toContain("no Pi process was started");
		// Nothing was launched and nothing was recorded, so the next launch retries the backup.
		expect(await Bun.file(harness.argsFile).exists()).toBe(false);
		expect(await Bun.file(join(harness.root, "agent-backup.json")).exists()).toBe(false);
	} finally {
		await chmod(harness.backupsDir, 0o700);
	}
}, 60_000);

test("a missing managed set is fetched from the running binary's release", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), false);
	const result = await harness.run({ version: "0.1.0" });
	expect(harness.err.join("\n") + "\n" + harness.out.join("\n")).toContain("Installed managed Pi");
	expect(result.exitCode).toBe(0);
	expect(harness.fixture.requests).toContain(
		`/betiz0/spirits/releases/download/spirits-v0.1.0/${MANAGED_PI_MANIFEST_ASSET_NAME}`,
	);
	expect(harness.out.join("\n")).toContain("Installing it from spirits-v0.1.0");
	expect(await readFile(harness.settingsFile, "utf8")).toContain("dark");
}, 60_000);

test("a missing set is fetched only for a compiled launcher", async () => {
	// A run from source has no release tag of its own, so nothing is downloaded: the way to install
	// is shown and the exit code is non-zero.
	const harness = await makeHarness(await makeReleaseFixture(), false);
	const result = await harness.run({ compiled: false });
	expect(result.exitCode).toBe(1);
	expect(result.launched).toBe(false);
	const message = harness.err.join("\n");
	expect(message).toContain("spirits managed-pi install");
	expect(message).toContain("SPIRITS_MANAGED_PI_MANIFEST_URL");
	expect(harness.fixture.requests).toEqual([]);
	expect(await Bun.file(join(harness.root, "current")).exists()).toBe(false);
}, 60_000);

test("a legacy set is reinstalled with its bundled Bun on the first default launch", async () => {
	// Spec scenario 「旧形式の保存済み manifest の再導入」 (design D10): a set left behind by a
	// pre-change launcher verifies and would launch without a cell runtime, so the default route's
	// first launch re-resolves the manifest from the running binary's release and places <set>/bun.
	const fixture = await makeReleaseFixture();
	const harness = await makeHarness(fixture, true);
	await stripBunFromInstalledSet(fixture.root, fixture.manifest.setId);
	const result = await harness.run();
	expect(result.exitCode).toBe(0);
	expect(result.launched).toBe(true);
	expect(await readFile(managedBunPath(fixture.root, fixture.manifest.setId), "utf8")).toContain("bundled-bun");
	const state = JSON.parse(
		await readFile(managedInstalledStatePath(fixture.root, fixture.manifest.setId), "utf8"),
	) as Record<string, unknown>;
	expect(typeof state.bunSha256).toBe("string");
	// The install in makeHarness fetched the tarball once; the reinstall fetched it a second time.
	expect(fixture.requests.filter((path) => path.endsWith("/bun.tgz")).length).toBe(2);
}, 60_000);

test("a set installed before the Bun config file existed is migrated", async () => {
	// The real pre-段2 shape (design D6): the launcher installed the set id of the manifest it read,
	// so the id matches, but its state records neither the bundled Bun nor the Bun config file. The
	// records, not the id, are what tells such a set apart from the one this build installs.
	const fixture = await makeReleaseFixture();
	const harness = await makeHarness(fixture, true);
	const statePath = managedInstalledStatePath(fixture.root, fixture.manifest.setId);
	const state = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;
	delete state.bunSha256;
	delete state.bunfigSha256;
	await writeFile(statePath, `${JSON.stringify(state, null, "\t")}\n`);
	const result = await harness.run();
	expect(result.exitCode).toBe(0);
	expect(result.launched).toBe(true);
	const reinstalled = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;
	expect(typeof reinstalled.bunSha256).toBe("string");
	expect(typeof reinstalled.bunfigSha256).toBe("string");
}, 60_000);

test("a set another release installed is migrated on both managed routes", async () => {
	// Spec scenarios 「既定経路の移行」 and 「隔離経路の移行」 (design D5/D6): a launcher built before the
	// npm tree installed the compiled-binary set under `pi-<version>`. Both routes treat a set that is
	// not the one this build installs as not installed, reinstall it from the running binary's own
	// release, and leave the old set directory in place.
	const fixture = await makeReleaseFixture();
	const harness = await makeHarness(fixture, false);
	const compiledSetId = `pi-${fixture.manifest.pi.version}`;
	await installManagedSet({
		root: fixture.root,
		manifest: { ...fixture.manifest, setId: compiledSetId },
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	expect(await readCurrentSet(fixture.root)).toBe(compiledSetId);
	const tarballsAfterInstall = fixture.requests.filter((path) => path.endsWith("/pi.tar.gz")).length;

	const result = await harness.run();
	expect(result.exitCode).toBe(0);
	expect(result.launched).toBe(true);
	expect(await readCurrentSet(fixture.root)).toBe(managedSetId());
	// The old set is left in place: the two ids never share a directory.
	expect(await directoryExists(managedSetDir(fixture.root, compiledSetId))).toBe(true);
	// One manifest request and one more tarball fetch: the migration re-resolves the release.
	expect(fixture.requests.filter((path) => path.endsWith(MANAGED_PI_MANIFEST_ASSET_NAME))).toHaveLength(1);
	expect(fixture.requests.filter((path) => path.endsWith("/pi.tar.gz"))).toHaveLength(tarballsAfterInstall + 1);
	const state = JSON.parse(
		await readFile(managedInstalledStatePath(fixture.root, managedSetId()), "utf8"),
	) as Record<string, unknown>;
	expect(typeof state.bunSha256).toBe("string");
	expect(await readFile(managedBunPath(fixture.root, managedSetId()), "utf8")).toContain("bundled-bun");

	// The isolated route takes the same migration without the default route having run first.
	await switchCurrent(fixture.root, compiledSetId);
	let spawned: ManagedSpawnRequest | undefined;
	const isolated = await runManagedCommand({
		root: fixture.root,
		action: { kind: "launch", args: ["--version"] },
		env: { PATH: "/usr/bin:/bin", SPIRITS_RELEASE_BASE_URL: fixture.baseUrl },
		fetch,
		home: fixture.home,
		version: "0.1.0",
		compiled: true,
		io: { out: () => {}, err: (line) => harness.err.push(line) },
		spawn: async (request) => {
			spawned = request;
			return 0;
		},
	});
	expect(isolated).toBe(0);
	expect(spawned?.command[0]).toBe(managedBunPath(fixture.root, fixture.manifest.setId));
	expect(await readCurrentSet(fixture.root)).toBe(fixture.manifest.setId);
}, 60_000);

test("SPIRITS_ROUTE=fork is refused before the host starts", async () => {
	// The fork is gone. Silently ignoring the setting would leave the user believing a fork ran, so
	// the refusal says why, says `unset` restores the launch, and gives the way back.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const result = await harness.run({ env: { SPIRITS_ROUTE: "fork" } });
	expect(result.exitCode).toBe(1);
	expect(result.launched).toBe(false);
	const message = harness.err.join("\n");
	expect(message).toContain("selects the Pi fork");
	expect(message).toContain("Unset SPIRITS_ROUTE");
	expect(message).toContain("Rollback:");
	expect(message).toContain("spirits-fork-final");
	// No host process was started and no backup was taken.
	expect(await Bun.file(harness.argsFile).exists()).toBe(false);
	expect(await entries(harness.backupsDir)).toEqual([]);

	// Any other value keeps the launch, so a variable another tool set cannot break it.
	const kept = await makeHarness(await makeReleaseFixture(), true);
	const other = await kept.run({ env: { SPIRITS_ROUTE: "FORK" } });
	expect(other.exitCode).toBe(0);
	expect(other.launched).toBe(true);
}, 60_000);

test("--agent-dir is forwarded to the dedicated Pi unchanged", async () => {
	// The launcher reads the flag to decide what to back up and never rewrites it: the host applies it.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const named = join(harness.home, "other-agent");
	const result = await harness.run({ args: ["--model", "spirits/auto", "--agent-dir", named, "hello"] });
	expect(result.exitCode).toBe(0);
	const received = (await harness.argsOf()).trim();
	expect(received).toBe(`-e ${join(harness.root, "current", "spirits-extension.js")} --model spirits/auto --agent-dir ${named} hello`);
	// No duplicate and no removal, whatever the launcher resolved.
	expect(received.match(/--agent-dir/g)?.length).toBe(1);
}, 60_000);

test("the backup takes the directory named by --agent-dir in the list handed over the separator", async () => {
	// `planLauncherArgs` drops the launcher's own leading `--`, so the default route receives exactly the
	// list `spirits -- --agent-dir <dir>` hands to the host.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), '{"which":"default"}\n');
	const named = join(harness.home, "passed-agent");
	await mkdir(named, { recursive: true });
	await writeFile(join(named, "settings.json"), '{"which":"passed"}\n');

	const result = await harness.run({
		args: ["--agent-dir", named],
		now: new Date("2026-12-07T09:00:00.000Z"),
	});
	expect(result.exitCode).toBe(0);
	const backups = await entries(harness.backupsDir);
	expect(backups).toEqual(["agent-2026-12-07T09-00-00Z"]);
	// The copy is the named directory's content, and `~/.spirits/agent` was never read.
	expect(await entries(join(harness.backupsDir, backups[0] as string))).toEqual(["settings.json"]);
	expect(await readFile(join(harness.backupsDir, backups[0] as string, "settings.json"), "utf8")).toContain("passed");
	expect(harness.out.join("\n")).toContain(`Backup: ${join(harness.backupsDir, backups[0] as string)}`);
}, 60_000);

test("the child environment keeps the launcher's agent directory", async () => {
	// Reading the flag is one-way. The child still gets the environment and home rule, so the host is the
	// only writer of the value the flag names.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const named = join(harness.home, "other-agent");
	expect((await harness.run({ args: ["--agent-dir", named] })).exitCode).toBe(0);
	expect((await harness.envOf())[ENV_AGENT_DIR]).toBe(harness.agentDir);

	// With both an environment value and the flag, the child sees the environment value: the flag wins for
	// the host and for the backup, and nothing is injected here.
	const fromEnv = join(harness.home, "from-env-agent");
	const both = await harness.run({
		args: ["--agent-dir", named],
		env: {
			PATH: "/usr/bin:/bin",
			[ENV_AGENT_DIR]: fromEnv,
			PI_ARGS_FILE: harness.argsFile,
			PI_ENV_FILE: harness.envFile,
		},
	});
	expect(both.exitCode).toBe(0);
	expect((await harness.envOf())[ENV_AGENT_DIR]).toBe(fromEnv);
	expect((await harness.envOf())[ENV_AGENT_DIR]).not.toBe(named);
}, 60_000);

test("a refused launch reports the agent directory the flag named", async () => {
	const harness = await makeHarness(await makeReleaseFixture(), true);
	await writeFile(join(harness.root, "current", "spirits-extension.js"), "tampered\n");
	const named = join(harness.home, "named-agent");
	const result = await harness.run({ args: ["--agent-dir", named] });
	expect(result.launched).toBe(false);
	expect(result.exitCode).toBe(1);
	expect(result.agentDir).toBe(named);
	// Nothing was stored under the named directory and no backup was taken for the default one.
	expect(await entries(harness.backupsDir)).toEqual([]);
}, 60_000);

test("a launch whose --agent-dir has no value backs up nothing and records nothing", async () => {
	// The host stops this launch with `--agent-dir requires a directory`, so no directory is in use. The
	// launcher must not copy the directory it would have used, and must not mark one handled.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), '{"which":"default"}\n');

	const result = await harness.run({ args: ["--agent-dir"], now: new Date("2026-12-07T09:30:00.000Z") });
	expect(result.exitCode).toBe(0);
	expect(result.launched).toBe(true);
	expect(await entries(harness.backupsDir)).toEqual([]);
	expect(await Bun.file(join(harness.root, "agent-backup.json")).exists()).toBe(false);
	expect(harness.out.join("\n")).not.toContain("Backed up the agent directory");
});

test("a launch without --agent-dir backs up the default directory beside a recorded one", async () => {
	// The record is per directory: a named directory that is already handled does not silence the
	// default one.
	const harness = await makeHarness(await makeReleaseFixture(), true);
	const named = join(harness.home, "other-agent");
	await mkdir(named, { recursive: true });
	await writeFile(join(named, "settings.json"), '{"which":"other"}\n');
	await mkdir(harness.agentDir, { recursive: true });
	await writeFile(join(harness.agentDir, "settings.json"), '{"which":"default"}\n');

	expect((await harness.run({ args: ["--agent-dir", named], now: new Date("2026-12-07T10:00:00.000Z") })).exitCode).toBe(0);
	expect(await entries(harness.backupsDir)).toHaveLength(1);

	expect((await harness.run({ now: new Date("2026-12-07T10:00:01.000Z") })).exitCode).toBe(0);
	const backups = await entries(harness.backupsDir);
	expect(backups).toEqual(["agent-2026-12-07T10-00-00Z", "agent-2026-12-07T10-00-01Z"]);
	expect(await readFile(join(harness.backupsDir, backups[1] as string, "settings.json"), "utf8")).toContain("default");
	const state = JSON.parse(await readFile(join(harness.root, "agent-backup.json"), "utf8"));
	expect(Object.keys(state.directories).sort()).toEqual([await realpath(harness.agentDir), await realpath(named)].sort());
}, 60_000);

test("a fetch failure and a corrupt set both refuse to launch", async () => {
	const missing = await makeHarness(await makeReleaseFixture(), false);
	const unreachable = await runDefaultManagedStartup({
		root: missing.root,
		home: missing.home,
		version: "0.1.0",
		compiled: true,
		// A closed port: the manifest request cannot be served.
		fetch: (async () => {
			throw new Error("network is unavailable");
		}) as unknown as typeof fetch,
		args: [],
		env: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
		io: { out: () => {}, err: (line) => missing.err.push(line) },
	});
	expect(unreachable.exitCode).toBe(1);
	expect(unreachable.launched).toBe(false);
	expect(unreachable.agentDir).toBe(missing.agentDir);
	const fetchMessage = missing.err.join("\n");
	expect(fetchMessage).toContain("spirits managed-pi repair");
	expect(fetchMessage).toContain("Rollback:");
	expect(await entries(missing.backupsDir)).toEqual([]);

	// An installed set whose bundle was rewritten is left alone: the refusal names the repair command
	// instead of refetching on every launch.
	const corrupt = await makeHarness(await makeReleaseFixture(), true);
	await writeFile(join(corrupt.root, "current", "spirits-extension.js"), "tampered\n");
	const result = await corrupt.run();
	expect(result.launched).toBe(false);
	expect(result.exitCode).toBe(1);
	const message = corrupt.err.join("\n");
	expect(message).toContain("does not match its recorded checksum");
	expect(message).toContain("spirits managed-pi repair");
	expect(message).toContain("Rollback:");
	expect(await entries(corrupt.backupsDir)).toEqual([]);
}, 60_000);

test("Bootstrap prepare installs a missing set without creating agent directories", async () => {
	const fixture = await makeReleaseFixture();
	const exitCode = await runBootstrapHelper({
		argv: ["prepare"],
		root: fixture.root,
		home: fixture.home,
		version: "0.1.0",
		env: { SPIRITS_RELEASE_BASE_URL: fixture.baseUrl },
		fetch,
		io: { out: () => {}, err: () => {} },
	});
	expect(exitCode).toBe(0);
	expect(await readCurrentSet(fixture.root)).toBe(fixture.manifest.setId);
	expect(await directoryExists(join(fixture.home, ".spirits", "agent"))).toBe(false);
	expect(await directoryExists(join(fixture.root, "agent"))).toBe(false);
}, 60_000);

test("Bootstrap prepare migrates old ids and old forms from the running release", async () => {
	const fixture = await makeReleaseFixture();
	const oldSetId = `pi-${fixture.manifest.pi.version}`;
	await installManagedSet({
		root: fixture.root,
		manifest: { ...fixture.manifest, setId: oldSetId },
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	const runtime = {
		argv: ["prepare"],
		root: fixture.root,
		home: fixture.home,
		version: "0.1.0",
		env: { SPIRITS_RELEASE_BASE_URL: fixture.baseUrl },
		fetch,
		io: { out: () => {}, err: () => {} },
	} as const;
	expect(await runBootstrapHelper(runtime)).toBe(0);
	expect(await readCurrentSet(fixture.root)).toBe(fixture.manifest.setId);
	expect(await directoryExists(managedSetDir(fixture.root, oldSetId))).toBe(true);

	await stripBunFromInstalledSet(fixture.root, fixture.manifest.setId);
	expect(await runBootstrapHelper(runtime)).toBe(0);
	expect(await readFile(managedBunPath(fixture.root, fixture.manifest.setId), "utf8")).toContain("bundled-bun");
}, 60_000);

test("Bootstrap explicit install replaces a same-id set from another release", async () => {
	const target = await makeReleaseFixture();
	const other = await makeReleaseFixture();
	const otherManifest = {
		...other.manifest,
		extension: { ...other.manifest.extension, version: "other-extension" },
	};
	await installManagedSet({
		root: target.root,
		manifest: otherManifest,
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	const storedBefore = JSON.parse(await readFile(join(target.root, "current", "manifest.json"), "utf8"));
	expect(storedBefore.extension.version).toBe("other-extension");

	const exitCode = await runBootstrapHelper({
		argv: ["prepare", "--install-current"],
		root: target.root,
		home: target.home,
		version: "0.1.0",
		env: { SPIRITS_RELEASE_BASE_URL: target.baseUrl },
		fetch,
		io: { out: () => {}, err: () => {} },
	});
	expect(exitCode).toBe(0);
	const storedAfter = JSON.parse(await readFile(join(target.root, "current", "manifest.json"), "utf8"));
	expect(storedAfter.extension.version).toBe(target.manifest.extension.version);
	expect(await readCurrentSet(target.root)).toBe(target.manifest.setId);
}, 60_000);

test("Bootstrap prepare refuses current Bun and config alterations without fetching", async () => {
	for (const target of ["bun", "bunfig"] as const) {
		const fixture = await makeReleaseFixture();
		await installManagedSet({
			root: fixture.root,
			manifest: fixture.manifest,
			fetch,
			timeoutMs: 5000,
			io: { out: () => {}, err: () => {} },
		});
		const path = target === "bun"
			? managedBunPath(fixture.root, fixture.manifest.setId)
			: managedBunfigPath(fixture.root, fixture.manifest.setId);
		await writeFile(path, "tampered\n");
		const requestsBefore = fixture.requests.length;
		const errors: string[] = [];
		const exitCode = await runBootstrapHelper({
			argv: ["prepare"],
			root: fixture.root,
			home: fixture.home,
			version: "0.1.0",
			env: { SPIRITS_RELEASE_BASE_URL: fixture.baseUrl },
			fetch,
			io: { out: () => {}, err: (line) => errors.push(line) },
		});
		expect(exitCode).toBe(1);
		expect(fixture.requests.length).toBe(requestsBefore);
		expect(await readFile(path, "utf8")).toBe("tampered\n");
		expect(errors.join("\n")).toContain(target === "bun" ? "managed Bun executable" : "Bun config file");
		expect(await directoryExists(join(fixture.root, "agent"))).toBe(false);
	}
}, 60_000);
