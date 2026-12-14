/**
 * Placement of the standalone OpenSpec archive by `spirits openspec install`
 * (spec `binary-distribution` / 起動役による OpenSpec 実行ファイルの配置).
 *
 * The only fixture is the fetch, which answers with a real `.tar.gz` built here; the unpacking, the move
 * onto the install path, and the PATH lookup run as they do in production. The digest is computed from
 * exactly the bytes the fixture serves, which is the same value the pinned constant is checked against
 * (design Context F-10). Nothing reaches the network.
 */

import { afterAll, beforeEach, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UPDATE_TEMP_DIR_PREFIX } from "../src/constants.ts";
import {
	findExecutable,
	installOpenspecArtifact,
	pathDirectories,
	spiritsBinDir,
	type OpenspecInstallOutcome,
} from "../src/update/openspec-artifact.ts";
import type { FetchLike } from "../src/update/types.ts";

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

/** The sha256 of bytes, the same way the downloader computes it. */
function digestOf(bytes: Uint8Array): string {
	return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

/** A fetch that answers every URL with the same body. */
function serve(body: Uint8Array | string, init: { status?: number } = {}): { fetch: FetchLike; digest: string } {
	const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
	return {
		digest: digestOf(bytes),
		fetch: async () =>
			new Response(bytes, { status: init.status ?? 200, headers: { "content-type": "application/octet-stream" } }),
	};
}

/** The bytes of a `.tar.gz` holding the named members at its top level, as the release ships one. */
async function tarball(members: Record<string, string>): Promise<Uint8Array> {
	const source = await mkdtemp(join(tmpdir(), "spirits-openspec-src-"));
	for (const [name, content] of Object.entries(members)) {
		await mkdir(join(source, name, ".."), { recursive: true });
		await writeFile(join(source, name), content, "utf8");
	}
	const archive = join(source, "openspec.tar.gz");
	const ran = Bun.spawnSync({ cmd: ["tar", "-czf", archive, "-C", source, ...Object.keys(members)], stdout: "pipe", stderr: "pipe" });
	expect(ran.exitCode).toBe(0);
	return new Uint8Array(await readFile(archive));
}

test("a verified archive is placed as an executable and reported once", async () => {
	const fixture = serve(await tarball({ openspec: "#!/bin/sh\necho openspec\n", LICENSE: "MIT" }));
	const result: OpenspecInstallOutcome = await installOpenspecArtifact({
		home: home(),
		fetch: fixture.fetch,
		expectedSha256: fixture.digest,
		env: { PATH: "" },
	});
	expect(result.ok).toBe(true);
	expect(result.path).toBe(join(home(), ".spirits", "bin", "openspec"));
	const placed = await readFile(result.path!, "utf8");
	expect(placed).toContain("openspec");
	expect((await Bun.file(result.path!).exists())).toBe(true);
	// The mode carries the executable bit, which is the whole point of placing it.
	expect(((await stat(result.path!)).mode & 0o111) !== 0).toBe(true);
	expect(result.message).toContain(result.path!);
	// Staging happened inside the install directory and left nothing behind: the move that placed the file
	// could not cross a device boundary.
	const left = (await readdir(spiritsBinDir(home()))).filter((entry) => entry.startsWith(UPDATE_TEMP_DIR_PREFIX));
	expect(left).toEqual([]);
});

test("a digest mismatch places nothing and leaves an existing file untouched", async () => {
	const targetDir = spiritsBinDir(home());
	await mkdir(targetDir, { recursive: true });
	const existing = join(targetDir, "openspec");
	await writeFile(existing, "the file that was already here\n", "utf8");

	const result = await installOpenspecArtifact({
		home: home(),
		...(await serve(await tarball({ openspec: "a replaced binary\n" }))),
		expectedSha256: digestOf(new TextEncoder().encode("a different archive")),
		env: { PATH: "" },
	});

	expect(result.ok).toBe(false);
	expect(result.message).toContain("was not installed");
	expect(await readFile(existing, "utf8")).toBe("the file that was already here\n");
});

test("a download that fails places nothing and leaves no partial file", async () => {
	const result = await installOpenspecArtifact({
		home: home(),
		fetch: async () => new Response("not found", { status: 404 }),
		expectedSha256: digestOf(new TextEncoder().encode("anything")),
		env: { PATH: "" },
	});
	expect(result.ok).toBe(false);
	expect(await Bun.file(join(spiritsBinDir(home()), "openspec")).exists()).toBe(false);
});

test("an archive whose top level holds no executable is refused", async () => {
	const fixture = serve(await tarball({ README: "no tool here\n" }));
	const result = await installOpenspecArtifact({
		home: home(),
		fetch: fixture.fetch,
		expectedSha256: fixture.digest,
		env: { PATH: "" },
	});
	expect(result.ok).toBe(false);
	expect(result.message).toContain("openspec");
	expect(await Bun.file(join(spiritsBinDir(home()), "openspec")).exists()).toBe(false);
});

test("the install directory itself is not a shadow, another directory is", async () => {
	const fixture = serve(await tarball({ openspec: "#!/bin/sh\necho openspec\n" }));
	const other = await mkdtemp(join(tmpdir(), "spirits-openspec-other-bin-"));
	await writeFile(join(other, "openspec"), "#!/bin/sh\necho the other one\n", "utf8");
	await chmod(join(other, "openspec"), 0o755);

	const own = await installOpenspecArtifact({
		home: home(),
		fetch: fixture.fetch,
		expectedSha256: fixture.digest,
		env: { PATH: spiritsBinDir(home()) },
	});
	expect(own.ok).toBe(true);
	// Without a shadow the notice stays the placement plus the separator spelling: no other file is named,
	// and the reserved first argument still needs `--` for a host input (spec scenario).
	expect(own.message).toContain(`spirits: OpenSpec was placed at ${own.path}.`);
	expect(own.message).toContain("spirits -- openspec");
	expect(own.message).not.toContain(other);

	const shadowed = await installOpenspecArtifact({
		home: home(),
		fetch: fixture.fetch,
		expectedSha256: fixture.digest,
		env: { PATH: `${other}:${spiritsBinDir(home())}` },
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
