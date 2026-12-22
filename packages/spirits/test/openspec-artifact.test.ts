/**
 * Placement of the standalone OpenSpec archive by `spirits openspec install`
 * (spec `binary-distribution` / 起動役による OpenSpec 実行ファイルの配置, OpenSpec のリリース解決と archive
 * 検証, 検証済み archive のリンクを配置しない).
 *
 * The only fixture is the fetch, routed by URL: it answers the release list of the OpenSpec repository,
 * the selected release's `SHA256SUMS`, and real `.tar.gz` bytes for the archive. The selection, the
 * unpacking, the move onto the install path, and the PATH lookup run as they do in production, and the
 * requested URL list is the evidence of which release was fetched. Nothing reaches the network.
 */

import { afterAll, beforeEach, expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	OPENSPEC_ARCHIVE_ASSET_NAME,
	OPENSPEC_ARCHIVE_NAME,
	OPENSPEC_CHECKSUM_ASSET_NAME,
	UPDATE_TEMP_DIR_PREFIX,
} from "../src/constants.ts";
import {
	findExecutable,
	installOpenspecArtifact,
	pathDirectories,
	spiritsBinDir,
	type OpenspecInstallOutcome,
} from "../src/update/openspec-artifact.ts";
import type { EnvLike, FetchLike } from "../src/update/types.ts";

const stages: string[] = [];

beforeEach(async () => {
	// Each test gets its own home; the install directory is created by the placement itself.
	stages.push(await mkdtemp(join(tmpdir(), "spirits-openspec-bin-")));
});

afterAll(async () => {
	for (const dir of stages) await rm(dir, { recursive: true, force: true });
});

/** The most recent staged home directory. */
function home(): string {
	return stages[stages.length - 1]!;
}

/** The install path the placement writes to. */
function target(): string {
	return join(spiritsBinDir(home()), "openspec");
}

const API_BASE = "http://fixture.invalid/api";
const RELEASE_BASE = "http://fixture.invalid/release";
/** The URL prefix every release asset of the fixture lives behind. */
const DOWNLOAD_PREFIX = `${RELEASE_BASE}/Fission-AI/OpenSpec/releases/download/`;

/** The sha256 of bytes, the same way the downloader computes it. */
function digestOf(bytes: Uint8Array): string {
	return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

/** A release list entry of the OpenSpec repository, published `ageSeconds` ago. */
function release(tag: string, ageSeconds: number, flags: { draft?: boolean; prerelease: boolean } = { prerelease: false }) {
	return {
		tag_name: tag,
		draft: flags.draft ?? false,
		prerelease: flags.prerelease,
		published_at: new Date(Date.now() - ageSeconds * 1000).toISOString(),
	};
}

/** A release old enough to clear the 172800 second gate. */
function oldRelease(tag: string) {
	return release(tag, 600000);
}

/** A release too young to clear it. */
function freshRelease(tag: string) {
	return release(tag, 60);
}

/** The environment of a placement: the fixture's base URLs and a PATH the caller chooses. */
function fixtureEnv(path = ""): EnvLike {
	return { PATH: path, SPIRITS_API_BASE_URL: API_BASE, SPIRITS_RELEASE_BASE_URL: RELEASE_BASE };
}

/**
 * A fetch that answers the release list and the assets keyed by `<tag>/<asset name>`.
 *
 * Anything else 404s, so a request for a release the age gate refused shows up as a 404 the placement
 * fails on, and the recorded URL list is what the assertions read.
 */
function openspecFixture(
	releases: unknown,
	assets: Record<string, Uint8Array | string>,
	statuses: Record<string, number> = {},
): { fetch: FetchLike; requested: string[] } {
	const requested: string[] = [];
	const fetchImpl: FetchLike = async (input) => {
		requested.push(input);
		if (input.startsWith(`${API_BASE}/repos/`)) {
			return Response.json(releases);
		}
		if (input.startsWith(DOWNLOAD_PREFIX)) {
			const key = input.slice(DOWNLOAD_PREFIX.length);
			const body = assets[key];
			if (body === undefined) return new Response("missing", { status: statuses[key] ?? 404 });
			const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
			return new Response(bytes, { status: 200, headers: { "content-type": "application/octet-stream" } });
		}
		throw new Error(`unexpected request URL: ${input}`);
	};
	return { fetch: fetchImpl, requested };
}

/** The asset key of one tag. */
function assetKey(tag: string, asset: string): string {
	return `${tag}/${asset}`;
}

/** A `sha256sum`-style list of `[name, digest]` pairs, with the caller's line ending. */
function checksumList(entries: readonly (readonly [string, string])[], eol = "\n"): string {
	return entries.map(([name, digest]) => `${digest}  ${name}`).join(eol) + eol;
}

/** One member of a fixture archive: a file with a body and mode, or a symbolic link. */
interface Member {
	name: string;
	body?: string;
	linkTo?: string;
	mode?: number;
}

/** The bytes of a `.tar.gz` holding the named members at its top level, as the release ships one. */
async function tarball(members: readonly Member[]): Promise<Uint8Array> {
	const source = await mkdtemp(join(tmpdir(), "spirits-openspec-src-"));
	for (const member of members) {
		await mkdir(join(source, member.name, ".."), { recursive: true });
		const path = join(source, member.name);
		if (member.linkTo !== undefined) {
			await symlink(member.linkTo, path);
		} else {
			await writeFile(path, member.body ?? "", "utf8");
			await chmod(path, member.mode ?? 0o644);
		}
	}
	const archive = join(source, OPENSPEC_ARCHIVE_NAME);
	const ran = Bun.spawnSync({
		cmd: ["tar", "-czf", archive, "-C", source, ...members.map((member) => member.name)],
		stdout: "pipe",
		stderr: "pipe",
	});
	expect(ran.exitCode).toBe(0);
	const bytes = new Uint8Array(await readFile(archive));
	await rm(source, { recursive: true, force: true });
	return bytes;
}

/** The archive the release ships: the executable and a licence beside it. */
function releaseArchive(body = "#!/bin/sh\necho openspec\n"): Promise<Uint8Array> {
	return tarball([
		{ name: "openspec", body, mode: 0o755 },
		{ name: "LICENSE", body: "MIT\n" },
	]);
}

/** An executable standing in for the CLI the user already has, with `content` in it. */
async function existingCli(content = "the file that was already here\n"): Promise<string> {
	await mkdir(spiritsBinDir(home()), { recursive: true });
	await writeFile(target(), content, "utf8");
	await chmod(target(), 0o755);
	return target();
}

/** A verified archive plus the checksum list of its own release, keyed for one tag. */
function assetsFor(tag: string, archive: Uint8Array, extra: readonly (readonly [string, string])[] = []) {
	return {
		[assetKey(tag, OPENSPEC_ARCHIVE_ASSET_NAME)]: archive,
		[assetKey(tag, OPENSPEC_CHECKSUM_ASSET_NAME)]: checksumList([
			["openspec-darwin-arm64.tar.gz", digestOf(new TextEncoder().encode("another asset of the release"))],
			[OPENSPEC_ARCHIVE_ASSET_NAME, digestOf(archive)],
			...extra,
		]),
	};
}

test("a verified archive of the eligible release is placed and only its two assets are fetched", async () => {
	const archive = await releaseArchive();
	const fixture = openspecFixture(
		[freshRelease("v3.0.0"), oldRelease("v2.9.0"), oldRelease("v2.8.0")],
		assetsFor("v2.9.0", archive),
	);
	const result: OpenspecInstallOutcome = await installOpenspecArtifact({
		home: home(),
		fetch: fixture.fetch,
		env: fixtureEnv(),
	});
	expect(result.ok).toBe(true);
	expect(result.path).toBe(target());
	expect(await readFile(target(), "utf8")).toContain("openspec");
	// The mode carries the executable bit, which is the whole point of placing it.
	expect(((await stat(target())).mode & 0o111) !== 0).toBe(true);
	expect(result.message).toContain(result.path!);

	// The age gate refused v3.0.0, so neither of its assets was asked for; the selected release costs
	// exactly two asset requests: the checksum list, then the archive.
	expect(fixture.requested.filter((url) => url.includes("/download/"))).toEqual([
		`${DOWNLOAD_PREFIX}${assetKey("v2.9.0", OPENSPEC_CHECKSUM_ASSET_NAME)}`,
		`${DOWNLOAD_PREFIX}${assetKey("v2.9.0", OPENSPEC_ARCHIVE_ASSET_NAME)}`,
	]);
	expect(fixture.requested.filter((url) => url.includes("v3.0.0"))).toEqual([]);
	// Staging happened inside the install directory and left nothing behind: the move that placed the file
	// could not cross a device boundary.
	const left = (await readdir(spiritsBinDir(home()))).filter((entry) => entry.startsWith(UPDATE_TEMP_DIR_PREFIX));
	expect(left).toEqual([]);
});

// spec scenario checksum list の該当 entry を使う: a CRLF list of several assets, where reading the first
// line would hash the wrong file.
test("a CRLF checksum list is read by entry, not by position", async () => {
	const archive = await releaseArchive();
	const fixture = openspecFixture(
		[oldRelease("v2.9.0")],
		{
			[assetKey("v2.9.0", OPENSPEC_ARCHIVE_ASSET_NAME)]: archive,
			[assetKey("v2.9.0", OPENSPEC_CHECKSUM_ASSET_NAME)]: checksumList(
				[
					["openspec-darwin-arm64.tar.gz", digestOf(new TextEncoder().encode("the asset that comes first"))],
					[OPENSPEC_ARCHIVE_ASSET_NAME, digestOf(archive)],
					["checksums.txt", digestOf(new TextEncoder().encode("and one that comes after"))],
				],
				"\r\n",
			),
		},
	);
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(true);
	expect(await readFile(target(), "utf8")).toContain("openspec");
});

test("a digest mismatch places nothing and leaves an existing file untouched", async () => {
	const existing = await existingCli();
	const fixture = openspecFixture(
		[oldRelease("v2.9.0")],
		{
			[assetKey("v2.9.0", OPENSPEC_ARCHIVE_ASSET_NAME)]: await releaseArchive("a replaced binary\n"),
			[assetKey("v2.9.0", OPENSPEC_CHECKSUM_ASSET_NAME)]: checksumList([
				[OPENSPEC_ARCHIVE_ASSET_NAME, digestOf(new TextEncoder().encode("a different archive"))],
			]),
		},
	);
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

// The asset URL is asked for only after its entry has been found, so a list without that entry fails at
// the list.
test("a checksum list with no entry for the archive fetches no archive", async () => {
	const existing = await existingCli();
	const fixture = openspecFixture(
		[oldRelease("v2.9.0")],
		{
			[assetKey("v2.9.0", OPENSPEC_ARCHIVE_ASSET_NAME)]: await releaseArchive(),
			[assetKey("v2.9.0", OPENSPEC_CHECKSUM_ASSET_NAME)]: checksumList([
				["openspec-darwin-arm64.tar.gz", digestOf(new TextEncoder().encode("the other asset"))],
			]),
		},
	);
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain(OPENSPEC_ARCHIVE_ASSET_NAME);
	expect(fixture.requested.filter((url) => url.includes(OPENSPEC_ARCHIVE_ASSET_NAME))).toEqual([]);
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

// spec scenario 適格な release や checksum が得られない (release list stage): a valid list that the gate
// refuses in full asks for no asset at all.
test("a release list with nothing eligible fetches no asset", async () => {
	const existing = await existingCli();
	const fixture = openspecFixture(
		[freshRelease("v3.1.0"), freshRelease("v3.0.0"), release("v2.9.0", 30, { prerelease: true })],
		assetsFor("v3.1.0", await releaseArchive()),
	);
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	expect(fixture.requested.filter((url) => url.includes("/download/"))).toEqual([]);
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

// The two remaining network stages, each with the file already in place.
test("a failing releases API or checksum request leaves the existing file", async () => {
	const failing: Array<{ stage: string; releases: unknown; assets: Record<string, Uint8Array | string> }> = [
		// A payload that is not a release list at all.
		{ stage: "releases", releases: { message: "not a list" }, assets: {} },
		// A release whose checksum list answers 404 because the release does not publish it.
		{ stage: "checksums", releases: [oldRelease("v2.9.0")], assets: {} },
	];
	for (const scenario of failing) {
		stages.push(await mkdtemp(join(tmpdir(), "spirits-openspec-bin-")));
		const existing = await existingCli(`${scenario.stage} stage\n`);
		const fixture = openspecFixture(scenario.releases, scenario.assets);
		const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
		expect(result.ok).toBe(false);
		expect(result.message).toContain("was not installed");
		// The releases stage never reaches an asset; the checksum stage stops at its own request.
		const assets = fixture.requested.filter((url) => url.includes("/download/"));
		expect(assets.length).toBe(scenario.stage === "releases" ? 0 : 1);
		expect(fixture.requested.filter((url) => url.includes(OPENSPEC_ARCHIVE_ASSET_NAME))).toEqual([]);
		expect(await readFile(existing, "utf8")).toBe(`${scenario.stage} stage\n`);
	}
});

test("a failing archive request places nothing and leaves no partial file", async () => {
	const existing = await existingCli();
	const fixture = openspecFixture([oldRelease("v2.9.0")], {
		[assetKey("v2.9.0", OPENSPEC_CHECKSUM_ASSET_NAME)]: checksumList([
			[OPENSPEC_ARCHIVE_ASSET_NAME, digestOf(new TextEncoder().encode("whatever the list promises"))],
		]),
	});
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

// spec scenario 検証済み archive の展開・配置失敗でも既存 CLI を保持する (extraction stage): the bytes match
// their own digest and are still not an archive.
test("bytes that match their digest but do not extract leave the existing file", async () => {
	const existing = await existingCli();
	const notAnArchive = new TextEncoder().encode("this is not a gzip stream at all\n");
	const fixture = openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", notAnArchive));
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

// The same scenario at the placement stage: a verified archive whose executable cannot be moved onto the
// install path. The move is the real one; the destination holds a directory, so `rename` answers the way it
// does for any destination it cannot replace.
test("a verified archive that cannot be moved onto the install path changes nothing", async () => {
	const archive = await releaseArchive();
	const fixture = openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", archive));
	const occupied = target();
	await mkdir(occupied, { recursive: true });
	const marker = join(occupied, "content.txt");
	await writeFile(marker, "the content that was already here\n", "utf8");

	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	// The unpacker succeeded and the move onto the install path is what failed (EISDIR on the destination).
	expect(result.message).not.toContain("Could not extract");
	expect(result.message).toContain(target());
	expect(await readFile(marker, "utf8")).toBe("the content that was already here\n");
});

// The same placement stage with the executable CLI the task names: staging exists before the first
// request, so once the fixture has answered one request it closes only the install directory against
// writes. The verified executable then reaches the real `rename` and fails on it, and the existing
// CLI must keep its content.
test("a failed rename over an existing executable CLI keeps that file", async () => {
	const content = "the executable CLI that was already here\n";
	const existing = await existingCli(content);
	const installDir = spiritsBinDir(home());
	const fixture = openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", await releaseArchive()));
	const fetchImpl: FetchLike = async (input) => {
		const response = await fixture.fetch(input);
		await chmod(installDir, 0o555);
		return response;
	};
	let result: OpenspecInstallOutcome;
	try {
		result = await installOpenspecArtifact({ home: home(), fetch: fetchImpl, env: fixtureEnv() });
	} finally {
		await chmod(installDir, 0o755);
	}
	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	// The digest and the unpacking passed; the move onto the install path is what answered EACCES on
	// the install directory, which the finally block has just opened again.
	expect(result.message).not.toContain("Could not extract");
	expect(result.message).toContain("EACCES");
	expect(await readFile(existing, "utf8")).toBe(content);
});

test("an archive whose top level holds no executable is refused", async () => {
	const archive = await tarball([{ name: "README", body: "no tool here\n" }]);
	const fixture = openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", archive));
	const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
	expect(result.ok).toBe(false);
	expect(result.message).toContain("openspec");
	expect(await Bun.file(target()).exists()).toBe(false);
});

// spec `検証済み archive のリンクを配置しない`: the digest matches and the archive is still refused, because
// following the link would chmod and move the file it points at, not the archive's own content.
test("an archive whose openspec is a symbolic link is refused", async () => {
	const existing = await existingCli();
	const payload = join(home(), "payload.txt");
	await mkdir(join(payload, ".."), { recursive: true });
	await writeFile(payload, "a file of the user's own\n", "utf8");
	await chmod(payload, 0o600);

	for (const linkTo of [payload, join(home(), "nothing-here-at-all")]) {
		const archive = await tarball([
			{ name: "openspec", linkTo },
			{ name: "LICENSE", body: "MIT\n" },
		]);
		const fixture = openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", archive));
		const result = await installOpenspecArtifact({ home: home(), fetch: fixture.fetch, env: fixtureEnv() });
		expect(result.ok).toBe(false);
		expect(result.message).toContain("symbolic link");
		expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
	}

	// The link target was never opened: its content and its 0o600 are what the user left there.
	expect(await readFile(payload, "utf8")).toBe("a file of the user's own\n");
	expect(((await stat(payload)).mode & 0o777) === 0o600).toBe(true);

	// The refusal is about the link, not about the install path: an ordinary archive still lands there as an
	// executable regular file.
	const archive = await releaseArchive();
	const placed = await installOpenspecArtifact({
		home: home(),
		fetch: openspecFixture([oldRelease("v2.9.1")], assetsFor("v2.9.1", archive)).fetch,
		env: fixtureEnv(),
	});
	expect(placed.ok).toBe(true);
	const info = await lstat(target());
	expect(info.isSymbolicLink()).toBe(false);
	expect(info.isFile()).toBe(true);
	expect((info.mode & 0o111) !== 0).toBe(true);
});

test("the install directory itself is not a shadow, another directory is", async () => {
	const archive = await releaseArchive();
	const other = await mkdtemp(join(tmpdir(), "spirits-openspec-other-bin-"));
	await writeFile(join(other, "openspec"), "#!/bin/sh\necho the other one\n", "utf8");
	await chmod(join(other, "openspec"), 0o755);

	const own = await installOpenspecArtifact({
		home: home(),
		fetch: openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", archive)).fetch,
		env: fixtureEnv(spiritsBinDir(home())),
	});
	expect(own.ok).toBe(true);
	// Without a shadow the notice stays the placement plus the separator spelling: no other file is named,
	// and the reserved first argument still needs `--` for a host input (spec scenario).
	expect(own.message).toContain(`spirits: OpenSpec was placed at ${own.path}.`);
	expect(own.message).toContain("spirits -- openspec");
	expect(own.message).not.toContain(other);

	const shadowed = await installOpenspecArtifact({
		home: home(),
		fetch: openspecFixture([oldRelease("v2.9.0")], assetsFor("v2.9.0", archive)).fetch,
		env: fixtureEnv(`${other}:${spiritsBinDir(home())}`),
	});
	expect(shadowed.ok).toBe(true);
	// The notice names the file that answers first, and names the separator separately (spec scenario).
	expect(shadowed.message).toContain(join(other, "openspec"));
	expect(shadowed.message).toContain("spirits -- openspec");
});

test("PATH directories drop empty and relative entries", () => {
	expect(pathDirectories({ PATH: `/usr/bin::.${join(":")}/usr/local/bin` })).toEqual(["/usr/bin", "/usr/local/bin"]);
	expect(pathDirectories({})).toEqual([]);
});

test("the PATH lookup answers with the first executable it finds", async () => {
	const a = await mkdtemp(join(tmpdir(), "spirits-lookup-a-"));
	const b = await mkdtemp(join(tmpdir(), "spirits-lookup-b-"));
	await writeFile(join(b, "openspec"), "#!/bin/sh\n", "utf8");
	await chmod(join(b, "openspec"), 0o755);

	expect(await findExecutable([a, b], "openspec")).toBe(b);
	// A directory that holds no such file never answers, and neither does an empty PATH.
	expect(await findExecutable([a], "openspec")).toBeUndefined();
	expect(await findExecutable([], "openspec")).toBeUndefined();
	await rm(a, { recursive: true, force: true });
	await rm(b, { recursive: true, force: true });
});
