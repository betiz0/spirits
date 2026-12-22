import { afterAll, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, readlink, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planLauncherArgs, runLauncher, type LauncherRuntime } from "../bin/bootstrap.ts";
import { OPENSPEC_DYNAMIC_HELP_MARKER } from "../src/constants.ts";
import { computeEnvDefaults } from "../bin/env-defaults.ts";
import { copyCallerEnv, installManagedSetAfterUpdate, runDefaultManaged, runManagedStartup } from "../bin/startup.ts";
import { resolveLaunchAgentDir } from "../src/managed-pi/agent-dir-arg.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { hostExecutablePath } from "../src/managed-pi/host.ts";
import { managedBunPath } from "../src/managed-pi/layout.ts";
import type { ManagedSpawnRequest } from "../src/managed-pi/launch.ts";
import type { FetchLike } from "../src/update/types.ts";
import { cleanupManagedFixture, directoryExists, makeManagedFixture, type ManagedFixture } from "./managed-pi-fixtures.ts";
import { makeReleaseFixture, stopManagedReleaseFixtures } from "./managed-pi-release-fixtures.ts";

const fixtures: ManagedFixture[] = [];

afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
	await stopManagedReleaseFixtures();
});

/** The tag the fixture publishes, old enough to clear the launcher's age gate. */
const OPENSPEC_TAG = "v2.9.0";

/** The API path the launcher resolves OpenSpec releases from, whatever base URL the run uses. */
const OPENSPEC_API_PATH = "/repos/Fission-AI/OpenSpec/releases";
/** The path prefix the OpenSpec release assets of the fixture live behind, whatever base URL the run uses. */
const OPENSPEC_DOWNLOAD_PATH = "/Fission-AI/OpenSpec/releases/download/";

/** The body every OpenSpec archive fixture holds; tests compare placed content against it. */
const OPENSPEC_BODY = "#!/bin/sh\necho openspec 2.9.0\n";

/** The archive the launcher's OpenSpec step downloads: the shape the release ships. */
async function releaseArchive(body = OPENSPEC_BODY): Promise<Uint8Array> {
	const source = await mkdtemp(join(tmpdir(), "spirits-launcher-openspec-"));
	await writeFile(join(source, "openspec"), body, "utf8");
	await chmod(join(source, "openspec"), 0o755);
	await writeFile(join(source, "LICENSE"), "MIT\n", "utf8");
	const archive = join(source, "openspec.tar.gz");
	const ran = Bun.spawnSync({ cmd: ["tar", "-czf", archive, "-C", source, "openspec", "LICENSE"] });
	expect(ran.exitCode).toBe(0);
	const bytes = new Uint8Array(await readFile(archive));
	await rm(source, { recursive: true, force: true });
	return bytes;
}

/**
 * A fetch routed by URL for the launcher's OpenSpec step: one eligible release, its `SHA256SUMS`, and its
 * archive. The digest the check runs against is the entry the fixture publishes, so a test that wants a
 * mismatch hands in the digest of other bytes.
 */
function openspecFixture(archive: Uint8Array, digest = new Bun.CryptoHasher("sha256").update(archive).digest("hex")): FetchLike {
	const list = new TextEncoder().encode(`${digest}  openspec-linux-x64.tar.gz\n`);
	const assets: Record<string, Uint8Array> = {
		[`${OPENSPEC_TAG}/SHA256SUMS`]: list,
		[`${OPENSPEC_TAG}/openspec-linux-x64.tar.gz`]: archive,
	};
	return async (input) => {
		const path = new URL(input).pathname;
		if (path.startsWith(OPENSPEC_API_PATH)) {
			return Response.json([
				{
					tag_name: OPENSPEC_TAG,
					draft: false,
					prerelease: false,
					published_at: new Date(Date.now() - 600000 * 1000).toISOString(),
				},
			]);
		}
		const body = assets[path.slice(OPENSPEC_DOWNLOAD_PATH.length)];
		return body === undefined
			? new Response("missing", { status: 404 })
			: new Response(body, { status: 200, headers: { "content-type": "application/octet-stream" } });
	};
}

/** The environment of a launcher OpenSpec run: fixture base URLs a routing fetch answers, and the caller's PATH. */
function openspecEnv(path = ""): Record<string, string> {
	return {
		PATH: path,
		SPIRITS_API_BASE_URL: "http://spirits.fixture",
		SPIRITS_RELEASE_BASE_URL: "http://spirits.fixture",
	};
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

// spec scenario 検証成功で配置: the launcher resolves a release, checks its archive against that release's
// checksum list, unpacks, and places, then reports where the file landed.
test("openspec install places the archive it fetched and reports the path", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-launcher-home-"));
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({
		argv: ["openspec", "install"],
		out,
		err,
		home,
		env: openspecEnv(),
		fetch: openspecFixture(await releaseArchive()),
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
		env: openspecEnv(),
		fetch: openspecFixture(
			await releaseArchive(),
			new Bun.CryptoHasher("sha256").update("a different archive than the one fetched").digest("hex"),
		),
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
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncherOf({
		argv: ["openspec", "install"],
		out,
		err,
		home,
		env: openspecEnv(earlier),
		fetch: openspecFixture(await releaseArchive()),
	});
	expect(exitCode).toBe(0);
	expect(out.join("\n")).toContain(join(home, ".spirits", "bin", "openspec"));
	expect(out.join("\n")).toContain(join(earlier, "openspec"));
	expect(out.join("\n")).toContain("`spirits -- openspec");
	await rm(home, { recursive: true, force: true });
	await rm(earlier, { recursive: true, force: true });
});

// spec `binary-distribution` / コンパイル済み spirits の起動: the help lists the new subcommand and the
// separator spelling, and `--version` still answers alone. The help also carries the dynamic-fetch marker
// (scenario 公開 help に動的取得対応の表示がある): it is the gate text `scripts/install.sh` greps for.
test("help lists openspec install and keeps the version line alone", async () => {
	const out: string[] = [];
	const err: string[] = [];
	expect(await runLauncherOf({ argv: ["--help"], out, err })).toBe(0);
	expect(out.join("\n")).toContain("spirits openspec install");
	expect(out.join("\n")).toContain(OPENSPEC_DYNAMIC_HELP_MARKER);
	expect(out.join("\n")).toContain("spirits -- openspec --help");

	const versionOut: string[] = [];
	expect(await runLauncherOf({ argv: ["--version"], out: versionOut, err })).toBe(0);
	expect(versionOut).toHaveLength(1);
	expect(versionOut[0]).toContain("0.1.0");
	expect(versionOut[0]).not.toContain("openspec");
});

/**
 * A fetch for the update path: the spirits self-update release list and binary come from the answer,
 * the OpenSpec endpoints from the given fixture (every OpenSpec path is recorded so a test can count
 * them), and everything else — the managed-set assets — passes to the real fetch of the release
 * fixture server. This is what lets one launcher run exercise the whole update wiring: replacement,
 * managed install, and the OpenSpec tail, over one temporary HOME.
 */
function updatePathFetch(options: {
	/** Tag the spirits releases list reports; `undefined` answers the list with HTTP 500. */
	spiritsTag: string | undefined;
	/** OpenSpec fixture for the OpenSpec endpoints; without it they answer 503. */
	openspec?: FetchLike;
	/** Refuse the managed manifest so the managed install fails. */
	manifestFails?: boolean;
	/** Every OpenSpec path this fetch saw, in request order. */
	record: string[];
}): FetchLike {
	const binary = new TextEncoder().encode("#!/bin/sh\necho the replaced launcher\n");
	const digest = new Bun.CryptoHasher("sha256").update(binary).digest("hex");
	const assetBase = options.spiritsTag === undefined ? "" : `/betiz0/spirits/releases/download/spirits-v${options.spiritsTag}/`;
	return async (input, init) => {
		const path = new URL(input).pathname;
		if (path.startsWith("/repos/Fission-AI/OpenSpec") || path.startsWith(OPENSPEC_DOWNLOAD_PATH)) {
			options.record.push(path);
			return options.openspec
				? await options.openspec(input, init)
			: new Response("no openspec fixture", { status: 503 });
		}
		if (path === "/repos/betiz0/spirits/releases") {
			return options.spiritsTag === undefined
				? new Response("server error", { status: 500 })
				: Response.json([{ tag_name: `spirits-v${options.spiritsTag}`, draft: false, prerelease: false }]);
		}
		if (path === `${assetBase}spirits-linux-x64`) {
			return new Response(binary, { status: 200, headers: { "content-type": "application/octet-stream" } });
		}
		if (path === `${assetBase}spirits-linux-x64.sha256`) {
			return new Response(`${digest}  spirits-linux-x64\n`);
		}
		if (options.manifestFails === true && path.endsWith("spirits-managed-pi-manifest.json")) {
			return new Response("no manifest", { status: 404 });
		}
		return fetch(input, init);
	};
}

/** What a recorded OpenSpec endpoint sees: nothing but the paths, counted by the test. */
function recordingFetch(record: string[]): FetchLike {
	return async (input, init) => {
		const path = new URL(input).pathname;
		if (path.startsWith("/repos/Fission-AI/OpenSpec") || path.startsWith(OPENSPEC_DOWNLOAD_PATH)) record.push(path);
		return fetch(input, init);
	};
}

interface UpdateCase {
	exitCode: number;
	out: string[];
	err: string[];
	home: string;
	root: string;
	openspecRequests: string[];
}

/** Run `spirits update` through `runLauncher` against a temporary HOME and a managed-release fixture. */
async function runUpdateCase(options: {
	spiritsTag: string | undefined;
	openspec?: FetchLike;
	manifestFails?: boolean;
	version?: string;
	home?: string;
}): Promise<UpdateCase> {
	const release = await makeReleaseFixture();
	const home = options.home ?? (await mkdtemp(join(tmpdir(), "spirits-update-home-")));
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	const openspecRequests: string[] = [];
	const out: string[] = [];
	const err: string[] = [];
	const exitCode = await runLauncher({
		argv: ["update"],
		env: { PATH: "", SPIRITS_API_BASE_URL: release.baseUrl, SPIRITS_RELEASE_BASE_URL: release.baseUrl },
		home,
		root: release.root,
		context: { kind: "installed", version: options.version ?? "0.1.0" },
		bunVersion: "1.4.2",
		fetch: updatePathFetch({
			spiritsTag: options.spiritsTag,
			...(options.openspec ? { openspec: options.openspec } : {}),
			...(options.manifestFails ? { manifestFails: true } : {}),
			record: openspecRequests,
		}),
		io: { out: (line) => out.push(line), err: (line) => err.push(line) },
	});
	return { exitCode, out, err, home, root: release.root, openspecRequests };
}

/** Launch the host through `runLauncher` against a home whose managed set is already installed. */
async function launchHostCase(home: string, root: string, record: string[]): Promise<{ exitCode: number; launched: boolean }> {
	let launched = false;
	const exitCode = await runLauncher({
		argv: [],
		env: { PATH: "/bin" },
		home,
		root,
		context: { kind: "installed", version: "0.1.0" },
		bunVersion: "1.4.2",
		fetch: recordingFetch(record),
		io: { out: () => {}, err: () => {} },
		spawn: async () => {
			launched = true;
			return 0;
		},
	});
	return { exitCode, launched };
}

/** An executable file standing in for an OpenSpec CLI placed by an earlier version. */
async function placeExistingOpenspec(home: string, body: string): Promise<string> {
	const placed = join(home, ".spirits", "bin", "openspec");
	await writeFile(placed, body, "utf8");
	await chmod(placed, 0o755);
	return placed;
}

// spec `self-update` / 自己更新に伴う OpenSpec CLI の取得. The three update success paths — replacement,
// the up-to-date no-op, and the newer-than-stable no-op — all fetch; the request counts come from the
// recording fetch, so a path that asks nothing is proven empty rather than unobserved.
test("a replacing update fetches OpenSpec after the managed set", async () => {
	const c = await runUpdateCase({ spiritsTag: "0.2.0", openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(c.out.join("\n")).toContain("OpenSpec was placed at");
	expect(c.openspecRequests).toContain(OPENSPEC_API_PATH);
	expect(c.openspecRequests.some((path) => path.endsWith("/SHA256SUMS"))).toBe(true);
	expect(c.openspecRequests.some((path) => path.endsWith("/openspec-linux-x64.tar.gz"))).toBe(true);
	const placed = join(c.home, ".spirits", "bin", "openspec");
	expect(await readFile(placed, "utf8")).toBe(OPENSPEC_BODY);
	expect(((await stat(placed)).mode & 0o111) !== 0).toBe(true);
	// The launcher binary was replaced before the OpenSpec fetch ran.
	expect(await readFile(join(c.home, ".spirits", "bin", "spirits"), "utf8")).toContain("the replaced launcher");
	await rm(c.home, { recursive: true, force: true });
});

test("the up-to-date no-op still fetches OpenSpec", async () => {
	const c = await runUpdateCase({ spiritsTag: "0.1.0", openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(c.out.join("\n")).toContain("OpenSpec was placed at");
	expect(c.openspecRequests).toContain(OPENSPEC_API_PATH);
	// The no-op placed no binary, yet OpenSpec came.
	expect(await Bun.file(join(c.home, ".spirits", "bin", "spirits")).exists()).toBe(false);
	expect(await readFile(join(c.home, ".spirits", "bin", "openspec"), "utf8")).toBe(OPENSPEC_BODY);
	await rm(c.home, { recursive: true, force: true });
});

test("the newer-than-stable no-op still fetches OpenSpec", async () => {
	const c = await runUpdateCase({ spiritsTag: "0.1.0", version: "9.9.9", openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(c.out.join("\n")).toContain("OpenSpec was placed at");
	expect(c.openspecRequests).toContain(OPENSPEC_API_PATH);
	expect(await Bun.file(join(c.home, ".spirits", "bin", "spirits")).exists()).toBe(false);
	expect(await readFile(join(c.home, ".spirits", "bin", "openspec"), "utf8")).toBe(OPENSPEC_BODY);
	await rm(c.home, { recursive: true, force: true });
});

// spec scenario 本体の更新失敗時は OpenSpec を取得しない: a self-update that fails at release resolution
// never reaches the OpenSpec endpoints.
test("a failed self-update fetches no OpenSpec", async () => {
	const c = await runUpdateCase({ spiritsTag: undefined, openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(1);
	expect(c.openspecRequests).toEqual([]);
	expect(await Bun.file(join(c.home, ".spirits", "bin", "openspec")).exists()).toBe(false);
	await rm(c.home, { recursive: true, force: true });
});

// The other half of the same scenario: the binary updated, the managed set failed, OpenSpec stays away.
test("a failed managed install fetches no OpenSpec", async () => {
	const c = await runUpdateCase({
		spiritsTag: "0.2.0",
		manifestFails: true,
		openspec: openspecFixture(await releaseArchive()),
	});
	expect(c.exitCode).toBe(1);
	expect(c.err.join("\n")).toContain("spirits managed-pi repair");
	expect(c.openspecRequests).toEqual([]);
	await rm(c.home, { recursive: true, force: true });
});

// spec `binary-distribution` / 自動取得が置換する既存ファイルの範囲 on the update path: a non-executable
// regular file is kept and nothing is requested for it.
test("a non-executable file at the placement path is kept with zero OpenSpec requests", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-update-home-"));
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	const placed = join(home, ".spirits", "bin", "openspec");
	await writeFile(placed, "a file that is not runnable\n", "utf8");
	await chmod(placed, 0o600);
	const c = await runUpdateCase({ spiritsTag: "0.1.0", home, openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(c.openspecRequests).toEqual([]);
	expect(await readFile(placed, "utf8")).toBe("a file that is not runnable\n");
	await rm(home, { recursive: true, force: true });
});

// The same gate for a link whose target is gone: the link and what it points at stay untouched.
test("a dangling symlink at the placement path is kept with zero OpenSpec requests", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-update-home-"));
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	const placed = join(home, ".spirits", "bin", "openspec");
	const target = join(home, "nowhere", "openspec");
	await symlink(target, placed);
	const c = await runUpdateCase({ spiritsTag: "0.1.0", home, openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(c.openspecRequests).toEqual([]);
	expect(await readlink(placed)).toBe(target);
	await rm(home, { recursive: true, force: true });
});

// spec scenario 既存 CLI は成功時だけ置換する (read on the update path): the selected version's content
// lands only on a success.
test("a successful fetch replaces an existing executable CLI with the selected version", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-update-home-"));
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	const placed = await placeExistingOpenspec(home, "#!/bin/sh\necho an older openspec\n");
	const c = await runUpdateCase({ spiritsTag: "0.1.0", home, openspec: openspecFixture(await releaseArchive()) });
	expect(c.exitCode).toBe(0);
	expect(await readFile(placed, "utf8")).toBe(OPENSPEC_BODY);
	await rm(home, { recursive: true, force: true });
});

// spec scenario OpenSpec の取得失敗は自己更新を失敗させない / OpenSpec が無い場合の失敗後も起動できる:
// the warning names the reason, the exit code stays 0, nothing is placed, and the next launch is a
// normal host start.
test("a failed fetch warns, places nothing, and leaves the update and the next launch alone", async () => {
	const c = await runUpdateCase({
		spiritsTag: "0.1.0",
		openspec: openspecFixture(
			await releaseArchive(),
			new Bun.CryptoHasher("sha256").update("a different archive than the one fetched").digest("hex"),
		),
	});
	expect(c.exitCode).toBe(0);
	expect(c.err.join("\n")).toContain("OpenSpec was not installed");
	expect(c.out.join("\n")).not.toContain("OpenSpec was placed");
	expect(await Bun.file(join(c.home, ".spirits", "bin", "openspec")).exists()).toBe(false);
	const after = await launchHostCase(c.home, c.root, c.openspecRequests);
	expect(after).toEqual({ exitCode: 0, launched: true });
	// Release, checksum list, then the archive, which is refused while its bytes are hashed.
	expect(c.openspecRequests).toEqual([
		OPENSPEC_API_PATH,
		`${OPENSPEC_DOWNLOAD_PATH}${OPENSPEC_TAG}/SHA256SUMS`,
		`${OPENSPEC_DOWNLOAD_PATH}${OPENSPEC_TAG}/openspec-linux-x64.tar.gz`,
	]);
	await rm(c.home, { recursive: true, force: true });
});

// spec scenario 既存 CLI は失敗時も残す (read on the update path): the file that answers to `openspec`
// keeps its content, and the launch after the failure still uses it.
test("a failed fetch keeps the existing executable CLI", async () => {
	const home = await mkdtemp(join(tmpdir(), "spirits-update-home-"));
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	const existing = "#!/bin/sh\necho an older openspec\n";
	const placed = await placeExistingOpenspec(home, existing);
	const c = await runUpdateCase({
		spiritsTag: "0.1.0",
		home,
		openspec: openspecFixture(
			await releaseArchive(),
			new Bun.CryptoHasher("sha256").update("a different archive than the one fetched").digest("hex"),
		),
	});
	expect(c.exitCode).toBe(0);
	expect(c.err.join("\n")).toContain("OpenSpec was not installed");
	expect(await readFile(placed, "utf8")).toBe(existing);
	const after = await launchHostCase(home, c.root, c.openspecRequests);
	expect(after).toEqual({ exitCode: 0, launched: true });
	expect(await readFile(placed, "utf8")).toBe(existing);
	await rm(home, { recursive: true, force: true });
});

// spec scenario 通常起動では更新確認しない: a host launch consults no OpenSpec endpoint.
test("a plain host launch makes no OpenSpec request", async () => {
	const release = await makeReleaseFixture();
	await installManagedSet({ root: release.root, manifest: release.manifest, fetch, timeoutMs: 3000 });
	const record: string[] = [];
	const after = await launchHostCase(release.home, release.root, record);
	expect(after).toEqual({ exitCode: 0, launched: true });
	expect(record).toEqual([]);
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
