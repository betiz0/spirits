import { afterAll, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planLauncherArgs, runLauncher, type LauncherRuntime } from "../bin/bootstrap.ts";
import { computeEnvDefaults } from "../bin/env-defaults.ts";
import { copyCallerEnv, installManagedSetAfterUpdate, runDefaultManaged, runManagedStartup } from "../bin/startup.ts";
import { resolveLaunchAgentDir } from "../src/managed-pi/agent-dir-arg.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { hostExecutablePath } from "../src/managed-pi/host.ts";
import { managedBunPath } from "../src/managed-pi/layout.ts";
import type { ManagedSpawnRequest } from "../src/managed-pi/launch.ts";
import { cleanupManagedFixture, directoryExists, makeManagedFixture, type ManagedFixture } from "./managed-pi-fixtures.ts";
import { makeReleaseFixture, stopManagedReleaseFixtures } from "./managed-pi-release-fixtures.ts";

const fixtures: ManagedFixture[] = [];

afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
	await stopManagedReleaseFixtures();
});

/** The archive the launcher's OpenSpec step downloads: the shape the release ships, plus its digest. */
async function releaseArchive(body = "#!/bin/sh\necho openspec 2.4.1\n"): Promise<{ bytes: Uint8Array; digest: string }> {
	const source = await mkdtemp(join(tmpdir(), "spirits-launcher-openspec-"));
	await writeFile(join(source, "openspec"), body, "utf8");
	await chmod(join(source, "openspec"), 0o755);
	await writeFile(join(source, "LICENSE"), "MIT\n", "utf8");
	const archive = join(source, "openspec.tar.gz");
	const ran = Bun.spawnSync({ cmd: ["tar", "-czf", archive, "-C", source, "openspec", "LICENSE"] });
	expect(ran.exitCode).toBe(0);
	const bytes = new Uint8Array(await readFile(archive));
	await rm(source, { recursive: true, force: true });
	return { bytes, digest: new Bun.CryptoHasher("sha256").update(bytes).digest("hex") };
}

/** A fixture managed set under a temporary home, with the existing agent dir left alone. */
async function startupFixture(): Promise<{ fixture: ManagedFixture; root: string; home: string; agentDir: string; existing: string }> {
	const fixture = await makeManagedFixture();
	fixtures.push(fixture);
	await installManagedSet({ root: fixture.root, manifest: fixture.manifest, fetch, timeoutMs: 3000 });
	const home = fixture.work;
	return { fixture, root: fixture.root, home, agentDir: join(fixture.root, "agent"), existing: join(home, ".spirits", "agent") };
}

interface Launch {
	request: ManagedSpawnRequest | undefined;
	exitCode: number;
	errors: string[];
}

/** Run the same hand-off the wrapper calls, with the spawn replaced by a seam. */
async function launch(
	value: Awaited<ReturnType<typeof startupFixture>>,
	snapshot: Record<string, string | undefined>,
	args: string[] = [],
): Promise<Launch> {
	let request: ManagedSpawnRequest | undefined;
	const errors: string[] = [];
	const exitCode = await runManagedStartup({
		snapshot,
		action: { kind: "launch", args },
		root: value.root,
		fetch,
		home: value.home,
		version: "0.1.0",
		compiled: true,
		io: { out: () => {}, err: (line) => errors.push(line) },
		spawn: async (spawned) => {
			request = spawned;
			return 0;
		},
	});
	return { request, exitCode, errors };
}

test("snapshot is a copy and does not receive defaults", () => {
	const home = "/home/tester";
	const callerEnv: Record<string, string | undefined> = { PATH: "/bin" };
	const snapshot = copyCallerEnv(callerEnv);
	// What `applyEnvDefaults()` does to `process.env` afterwards.
	for (const [name, value] of Object.entries(computeEnvDefaults(callerEnv, home))) {
		callerEnv[name] = value;
	}
	expect(callerEnv.SPIRITS_CODING_AGENT_DIR).toBe(join(home, ".spirits", "agent"));
	expect(snapshot.SPIRITS_CODING_AGENT_DIR).toBeUndefined();
	expect(snapshot.PATH).toBe("/bin");
});

test("managed launch receives the pre-default snapshot", async () => {
	const value = await startupFixture();
	const snapshot = { PATH: "/bin", SPIRITS_ROUTING_MODEL: "spirits/auto" };
	const result = await launch(value, snapshot);
	expect(result.exitCode).toBe(0);
	expect(result.request?.env.SPIRITS_ROUTING_MODEL).toBe("spirits/auto");
	expect(result.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
	expect(result.request?.env.SPIRITS_CODING_AGENT_SESSION_DIR).toBe(join(value.agentDir, "sessions"));
	expect(JSON.stringify(result.request?.env)).not.toContain(value.existing);
});

test("defaulted env is rejected while the snapshot is accepted", async () => {
	const value = await startupFixture();
	const defaulted: Record<string, string | undefined> = { PATH: "/bin" };
	for (const [name, envValue] of Object.entries(computeEnvDefaults({ PATH: "/bin" }, value.home))) {
		defaulted[name] = envValue;
	}
	const rejected = await launch(value, defaulted);
	expect(rejected.exitCode).toBe(1);
	expect(rejected.request).toBeUndefined();
	expect(await directoryExists(value.agentDir)).toBe(false);
	const accepted = await launch(value, { PATH: "/bin" });
	expect(accepted.exitCode).toBe(0);
	expect(accepted.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
});

test("unspecified launch uses the managed agent directory", async () => {
	const value = await startupFixture();
	const result = await launch(value, {});
	expect(result.exitCode).toBe(0);
	expect(result.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
	expect(await directoryExists(value.agentDir)).toBe(true);
	expect(await directoryExists(value.existing)).toBe(false);
});

test("explicit existing agent directory is rejected before spawn", async () => {
	const value = await startupFixture();
	await mkdir(value.existing, { recursive: true });
	await writeFile(join(value.existing, "settings.json"), "{}\n");
	const result = await launch(value, { SPIRITS_CODING_AGENT_DIR: value.existing });
	expect(result.exitCode).toBe(1);
	expect(result.request).toBeUndefined();
	expect(result.errors.join("\n")).toContain("explicit agent directory is not the managed agent directory");
	expect(await directoryExists(value.agentDir)).toBe(false);
	expect(await Bun.file(join(value.existing, "settings.json")).text()).toBe("{}\n");
});

test("explicit managed agent directory is accepted", async () => {
	const value = await startupFixture();
	const result = await launch(value, { SPIRITS_CODING_AGENT_DIR: value.agentDir });
	expect(result.exitCode).toBe(0);
	expect(result.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
	expect(await directoryExists(value.agentDir)).toBe(true);
});

test("arbitrary explicit directory is rejected before spawn", async () => {
	const value = await startupFixture();
	const result = await launch(value, { SPIRITS_CODING_AGENT_DIR: "/tmp/any-agent-dir" });
	expect(result.exitCode).toBe(1);
	expect(result.request).toBeUndefined();
	expect(result.errors.join("\n")).toContain(value.agentDir);
	expect(result.errors.join("\n")).toContain("/tmp/any-agent-dir");
	expect(await directoryExists(value.agentDir)).toBe(false);
});

test("normal route keeps the default agent directory", async () => {
	const value = await startupFixture();
	const defaults = computeEnvDefaults({}, value.home);
	expect(defaults.SPIRITS_CODING_AGENT_DIR).toBe(join(value.home, ".spirits", "agent"));
	expect(defaults.PI_SKIP_VERSION_CHECK).toBe("1");
	const managed = await launch(value, copyCallerEnv({}));
	expect(managed.exitCode).toBe(0);
	expect(managed.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
	expect(await directoryExists(value.existing)).toBe(false);
});

test("managed help uses the same guard", async () => {
	const value = await startupFixture();
	const result = await launch(value, {}, ["--help"]);
	expect(result.exitCode).toBe(0);
	expect(result.request?.command).toContain("--help");
	expect(result.request?.env.SPIRITS_CODING_AGENT_DIR).toBe(value.agentDir);
	expect(await directoryExists(value.agentDir)).toBe(true);
	expect(await directoryExists(value.existing)).toBe(false);
});

test("the launcher answers its own version and help", () => {
	expect(planLauncherArgs(["--version"])).toEqual({ kind: "version" });
	expect(planLauncherArgs(["-v"])).toEqual({ kind: "version" });
	expect(planLauncherArgs(["--help"])).toEqual({ kind: "help" });
	expect(planLauncherArgs(["-h"])).toEqual({ kind: "help" });
});

test("arguments after the separator reach the host without it", () => {
	expect(planLauncherArgs(["--", "--help"])).toEqual({ kind: "host", args: ["--help"] });
	expect(planLauncherArgs(["--", "update", "--extensions"])).toEqual({
		kind: "host",
		args: ["update", "--extensions"],
	});
	expect(planLauncherArgs(["--"])).toEqual({ kind: "host", args: [] });
	// Without the separator the arguments still reach the host, unchanged.
	expect(planLauncherArgs([])).toEqual({ kind: "host", args: [] });
	expect(planLauncherArgs(["--continue"])).toEqual({ kind: "host", args: ["--continue"] });
	expect(planLauncherArgs(["--session", "s.jsonl"])).toEqual({
		kind: "host",
		args: ["--session", "s.jsonl"],
	});
});

test("one leading separator is dropped and the host still reads --agent-dir", () => {
	// The launcher removes only its own separator, so the host receives the flag and applies it, and the
	// default route resolves the same directory from the list it hands over.
	const passed = planLauncherArgs(["--", "--agent-dir", "/tmp/passed-agent"]);
	expect(passed).toEqual({ kind: "host", args: ["--agent-dir", "/tmp/passed-agent"] });
	if (passed.kind !== "host") throw new Error("expected a host launch");
	expect(
		resolveLaunchAgentDir({ args: passed.args, env: {}, home: "/home/tester", cwd: "/work/project" }).agentDir,
	).toBe("/tmp/passed-agent");
});

test("a doubled separator keeps --agent-dir out of both option parsers", () => {
	const doubled = planLauncherArgs(["--", "--", "--agent-dir", "/tmp/not-an-option"]);
	expect(doubled).toEqual({ kind: "host", args: ["--", "--agent-dir", "/tmp/not-an-option"] });
	if (doubled.kind !== "host") throw new Error("expected a host launch");
	// The host stops at the first `--` of the list it receives and reads the rest as a prompt, and the
	// default route stops there too, so neither side stores under the name.
	expect(
		resolveLaunchAgentDir({ args: doubled.args, env: {}, home: "/home/tester", cwd: "/work/project" }),
	).toEqual({ source: "default", agentDir: "/home/tester/.spirits/agent" });
	expect(
		resolveLaunchAgentDir({
			args: doubled.args,
			env: { SPIRITS_CODING_AGENT_DIR: "/tmp/from-env" },
			home: "/home/tester",
			cwd: "/work/project",
		}).agentDir,
	).toBe("/tmp/from-env");
});

test("--version behind the separator is the host's, not the launcher's", () => {
	expect(planLauncherArgs(["--", "--help"])).toEqual({ kind: "host", args: ["--help"] });
	expect(planLauncherArgs(["--", "--version"])).toEqual({ kind: "host", args: ["--version"] });
	// In front of the separator the launcher answers with the spirits version.
	expect(planLauncherArgs(["--version"])).toEqual({ kind: "version" });
});

test("spirits subcommands are decided before any host launch", () => {
	// `SPIRITS_ROUTE=fork` is refused only on the host launch, so an operator who has not cleared the
	// variable can still update the binary, repair the set, and read the help.
	expect(planLauncherArgs(["update"])).toMatchObject({ kind: "update" });
	expect(planLauncherArgs(["update", "self"])).toMatchObject({ kind: "update" });
	expect(planLauncherArgs(["update", "--self", "--force"])).toMatchObject({ kind: "update" });
	expect(planLauncherArgs(["managed-pi", "help"])).toMatchObject({ kind: "managed" });
	expect(planLauncherArgs(["managed-pi", "install"])).toMatchObject({ kind: "managed" });
	expect(planLauncherArgs(["managed-pi", "repair"])).toMatchObject({ kind: "managed" });
	expect(planLauncherArgs(["--version"])).toMatchObject({ kind: "version" });
	expect(planLauncherArgs(["--help"])).toMatchObject({ kind: "help" });
});

// spec `binary-distribution` / 起動役による OpenSpec 実行ファイルの配置: the leading word is the
// launcher's, so the host never sees it and nothing is fetched for any other form.
test("the launcher owns its openspec subcommand", () => {
	expect(planLauncherArgs(["openspec", "install"])).toEqual({ kind: "openspec-install" });
	expect(planLauncherArgs(["openspec"])).toEqual({ kind: "openspec-unknown", args: [] });
	expect(planLauncherArgs(["openspec", "list"])).toEqual({ kind: "openspec-unknown", args: ["list"] });
	// The reserved word no longer reaches the host; behind the separator it does, unchanged.
	expect(planLauncherArgs(["--", "openspec", "--help"])).toEqual({ kind: "host", args: ["openspec", "--help"] });
});

// The two ways out of an unknown subcommand: the usage line names `install`, and nothing runs.
test("an unknown openspec subcommand is refused with the usage line", async () => {
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({ argv: ["openspec", "remove"], out, err });
	expect(exitCode).toBe(1);
	expect(err.join("\n")).toContain("Usage: spirits openspec install");
	expect(out).toEqual([]);
});

// spec scenario 検証成功で配置: the launcher fetches, checks, unpacks, and places, then reports where the
// file landed. The digest the check runs against is this fixture's own.
test("openspec install places the archive it fetched and reports the path", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-launcher-home-"));
	const archive = await releaseArchive();
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({
		argv: ["openspec", "install"],
		out,
		err,
		home,
		env: { PATH: "" },
		openspecSha256: archive.digest,
		fetch: async () => new Response(archive.bytes, { status: 200 }),
	});
	expect(exitCode).toBe(0);
	const placed = join(home, ".spirits", "bin", "openspec");
	expect(out.join("\n")).toContain(placed);
	expect(((await stat(placed)).mode & 0o111) !== 0).toBe(true);
	await rm(home, { recursive: true, force: true });
});

// spec scenario 検証失敗では配置しない: bytes that do not match the digest are refused before anything is
// placed, and the reason is the whole answer. The digest is taken over other bytes than the archive served,
// so the mismatch is built in rather than hoped for, and the file already sitting on the placement path is
// read back afterwards: a run that overwrote it would fail here instead of passing on an absence.
test("a mismatching archive is a non-zero exit that places nothing", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-launcher-home-"));
	const archive = await releaseArchive();
	const placed = join(home, ".spirits", "bin", "openspec");
	await mkdir(join(placed, ".."), { recursive: true });
	const existing = "#!/bin/sh\necho the file that was already here\n";
	await writeFile(placed, existing, "utf8");
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({
		argv: ["openspec", "install"],
		out,
		err,
		home,
		env: { PATH: "" },
		openspecSha256: new Bun.CryptoHasher("sha256").update("a different archive than the one fetched").digest("hex"),
		fetch: async () => new Response(archive.bytes, { status: 200 }),
	});
	expect(exitCode).toBe(1);
	expect(err.join("\n")).toContain("was not installed");
	expect(out).toEqual([]);
	expect(await readFile(placed, "utf8")).toBe(existing);
	await rm(home, { recursive: true, force: true });
});

// spec scenario ほかの場所の openspec との関係を案内する: the placed path, the file that answers to
// `openspec` first, and the separator are three separate facts of the notice.
test("a placement behind another openspec says which one answers first", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-launcher-home-"));
	const earlier = await mkdtemp(join(tmpdir(), "spirits-launcher-other-"));
	await writeFile(join(earlier, "openspec"), "#!/bin/sh\necho the other one\n", "utf8");
	await chmod(join(earlier, "openspec"), 0o755);
	const archive = await releaseArchive();
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({
		argv: ["openspec", "install"],
		out,
		err,
		home,
		env: { PATH: earlier },
		openspecSha256: archive.digest,
		fetch: async () => new Response(archive.bytes, { status: 200 }),
	});
	expect(exitCode).toBe(0);
	expect(out.join("\n")).toContain(join(home, ".spirits", "bin", "openspec"));
	expect(out.join("\n")).toContain(join(earlier, "openspec"));
	expect(out.join("\n")).toContain("`spirits -- openspec");
	await rm(home, { recursive: true, force: true });
	await rm(earlier, { recursive: true, force: true });
});

// spec `binary-distribution` / コンパイル済み spirits の起動: the help lists the new subcommand and the
// separator spelling, and `--version` still answers alone.
test("help lists openspec install and keeps the version line alone", async () => {
	const out: string[] = [];
	const err: string[] = [];
	expect(await runLauncherOf({ argv: ["--help"], out, err })).toBe(0);
	expect(out.join("\n")).toContain("spirits openspec install");
	expect(out.join("\n")).toContain("spirits -- openspec --help");

	const versionOut: string[] = [];
	expect(await runLauncherOf({ argv: ["--version"], out: versionOut, err })).toBe(0);
	expect(versionOut).toHaveLength(1);
	expect(versionOut[0]).toContain("0.1.0");
	expect(versionOut[0]).not.toContain("openspec");
});

/** A launcher runtime over a fixed home, with the outputs collected. */
async function runLauncherOf(
	partial: Partial<LauncherRuntime> & { argv: readonly string[]; out: string[]; err: string[] },
): Promise<number> {
	return runLauncher({
		env: {},
		home: "/home/tester",
		root: "/home/tester/.spirits/managed-pi",
		context: { kind: "installed", version: "0.1.0" },
		bunVersion: "1.4.2",
		fetch: async () => new Response("", { status: 200 }),
		io: { out: (line) => partial.out.push(line), err: (line) => partial.err.push(line) },
		...partial,
	});
}

test("the default hand-off uses the pre-default environment copy", async () => {
	const value = await startupFixture();
	let env: Record<string, string | undefined> | undefined;
	let command: string[] = [];
	const exitCode = await runDefaultManaged({
		snapshot: { PATH: "/bin", PI_APP_NAME: "spirits", ANTHROPIC_API_KEY: "fixture-key" },
		root: value.root,
		home: value.home,
		version: "0.1.0",
		compiled: true,
		fetch,
		args: ["--continue"],
		backupsDir: join(value.home, "backups"),
		io: { out: () => {}, err: () => {} },
		spawn: async (request) => {
			command = request.command;
			env = request.env;
			return 0;
		},
	});
	expect(exitCode).toBe(0);
	// The agent directory follows the fork rule from the caller's own environment.
	expect(env?.SPIRITS_CODING_AGENT_DIR).toBe(value.existing);
	expect(env?.SPIRITS_CODING_AGENT_SESSION_DIR).toBeUndefined();
	// The wrapper's injected identity never reaches the official Pi, which takes it from the overlay.
	expect(env?.PI_APP_NAME).toBeUndefined();
	expect(env?.PI_CODING_AGENT_DIR).toBeUndefined();
	expect(env?.ANTHROPIC_API_KEY).toBe("fixture-key");
	expect(command[0]).toBe(managedBunPath(value.root, value.fixture.manifest.setId));
	expect(command[1]).toBe("--no-env-file");
	expect(command[2]).toBe(`--config=${join(value.root, "current", "bunfig.toml")}`);
	expect(command[3]).toBe("run");
	expect(command[4]).toBe(hostExecutablePath(join(value.root, "current")));
	expect(command[5]).toBe("-e");
	expect(command[6]).toBe(join(value.root, "current", "spirits-extension.js"));
	expect(command.slice(7)).toEqual(["--continue"]);
});

test("the managed install after an update follows the release the update reported", async () => {
	const release = await makeReleaseFixture();
	const err: string[] = [];
	const exitCode = await installManagedSetAfterUpdate({
		snapshot: { SPIRITS_RELEASE_BASE_URL: release.baseUrl },
		root: release.root,
		fetch,
		// The binary on disk will be replaced by `0.1.0`, while its own build says `0.9.9`.
		installedVersion: "0.9.9",
		releaseTag: "spirits-v0.1.0",
		io: { out: () => {}, err: (line) => err.push(line) },
	});
	expect(exitCode).toBe(0);
	expect(release.requests).toContain("/betiz0/spirits/releases/download/spirits-v0.1.0/spirits-managed-pi-manifest.json");
	expect(release.requests.some((path) => path.includes("spirits-v0.9.9"))).toBe(false);
	expect(err).toEqual([]);
});

test("an update that reported no release installs the running binary's release", async () => {
	const release = await makeReleaseFixture();
	const exitCode = await installManagedSetAfterUpdate({
		snapshot: { SPIRITS_RELEASE_BASE_URL: release.baseUrl },
		root: release.root,
		fetch,
		installedVersion: "0.1.0",
		io: { out: () => {}, err: () => {} },
	});
	expect(exitCode).toBe(0);
	expect(release.requests).toContain("/betiz0/spirits/releases/download/spirits-v0.1.0/spirits-managed-pi-manifest.json");
});

test("a managed install failure after an update is a non-zero exit with repair and rollback", async () => {
	const release = await makeReleaseFixture();
	const err: string[] = [];
	const exitCode = await installManagedSetAfterUpdate({
		snapshot: { SPIRITS_RELEASE_BASE_URL: "http://127.0.0.1:9" },
		root: release.root,
		fetch,
		installedVersion: "0.1.0",
		releaseTag: "spirits-v0.1.0",
		io: { out: () => {}, err: (line) => err.push(line) },
	});
	expect(exitCode).toBe(1);
	const message = err.join("\n");
	expect(message).toContain("Repair: spirits managed-pi repair");
	expect(message).toContain("Rollback:");
	expect(message).toContain("docs/spirits-host-upgrade.md");
});

test("the default hand-off keeps an explicit agent directory", async () => {
	const value = await startupFixture();
	const custom = join(value.home, "chosen-agent");
	let env: Record<string, string | undefined> | undefined;
	const exitCode = await runDefaultManaged({
		snapshot: { SPIRITS_CODING_AGENT_DIR: custom },
		root: value.root,
		home: value.home,
		version: "0.1.0",
		compiled: true,
		fetch,
		args: [],
		backupsDir: join(value.home, "backups"),
		io: { out: () => {}, err: () => {} },
		spawn: async (request) => {
			env = request.env;
			return 0;
		},
	});
	expect(exitCode).toBe(0);
	expect(env?.SPIRITS_CODING_AGENT_DIR).toBe(custom);
});
