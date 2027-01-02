import { expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { MANAGED_PI_BUN_ASSET_NAME, MANAGED_PI_PI_ASSET_NAME, PINNED_PI } from "../src/constants.ts";
import { sha256Hex } from "../src/managed-pi/overlay.ts";
import {
	assertCacheSeparateFromOutput,
	buildBunArtifact,
	buildManagedInputs,
	buildPiNpmArtifact,
	computeCacheKey,
	isTrustedEntry,
	parseCacheDir,
	readCacheEntry,
	writeCacheEntry,
	type BunCacheInputs,
	type PiCacheInputs,
	type TrustStat,
} from "../../../scripts/build-managed-pi-inputs.ts";

/** The npm package the official installer's lockfile resolves, as far as the build reads it. */
const NPM_PACKAGE_NAME = "@earendil-works/pi-coding-agent";
const NPM_PACKAGE_JSON = `${JSON.stringify(
	{ name: NPM_PACKAGE_NAME, version: PINNED_PI.version, piConfig: { configDir: ".pi" } },
	null,
	"\t",
)}\n`;
const CLI_BODY = 'console.log("cli");\n';

/**
 * A stand-in for `npm ci`.
 *
 * It records the arguments it was given and lays down the tree the real `npm ci` would install, so the
 * build's orchestration — the installer files it fetches, the flags it passes, the tarball it packs —
 * is measured without a registry or a network.
 */
const FAKE_NPM = `#!/bin/sh
printf '%s\\n' "$*" > "$(dirname "$0")/npm-args.txt"
mkdir -p "node_modules/.bin" "node_modules/${NPM_PACKAGE_NAME}/dist/bundle"
printf '%s' "lock-$PWD" > "node_modules/.package-lock.json"
ln -s "../${NPM_PACKAGE_NAME}/dist/bundle/cli.js" "node_modules/.bin/pi"
printf '%s' '${NPM_PACKAGE_JSON.replace(/'/g, "'\\''")}' > "node_modules/${NPM_PACKAGE_NAME}/package.json"
printf '%s' '${CLI_BODY}' > "node_modules/${NPM_PACKAGE_NAME}/dist/bundle/cli.js"
if [ "$(basename "$PWD")" = "first-work" ]; then
  stamp=202001010000
else
  stamp=202101010000
fi
touch -t "$stamp" "node_modules/${NPM_PACKAGE_NAME}/package.json" "node_modules/${NPM_PACKAGE_NAME}/dist/bundle/cli.js"
`;

test("the Pi npm artifact is assembled from the installer files and the npm tree", async () => {
	const work = await mkdtemp(join(tmpdir(), "spirits-pi-artifact-"));
	const requests: string[] = [];
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			const path = new URL(request.url).pathname;
			requests.push(path);
			if (path === `/${PINNED_PI.version}/package.json`) return new Response(NPM_PACKAGE_JSON);
			if (path === `/${PINNED_PI.version}/package-lock.json`) {
				return new Response(`${JSON.stringify({ name: NPM_PACKAGE_NAME, lockfileVersion: 3, packages: {} })}\n`);
			}
			return new Response("not found", { status: 404 });
		},
	});
	try {
		const npm = join(work, "fake-npm");
		await writeFile(npm, FAKE_NPM);
		await chmod(npm, 0o755);
		const outDir = join(work, "out");
		const artifact = await buildPiNpmArtifact({
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${server.port}`,
			npm,
			outDir,
			workDir: join(work, "first-work"),
		});

		// The installer files the official installer uses are the build's only registry input.
		expect(requests).toContain(`/${PINNED_PI.version}/package.json`);
		expect(requests).toContain(`/${PINNED_PI.version}/package-lock.json`);
		// The production tree the official installer installs, with its lifecycle scripts off.
		expect(await readFile(join(work, "npm-args.txt"), "utf8")).toContain(
			"ci --ignore-scripts --omit=dev --include=optional",
		);

		expect(artifact.tarballPath).toBe(join(outDir, MANAGED_PI_PI_ASSET_NAME));
		// The digest is the tarball's own, and the sidecar the release attaches carries it.
		expect(artifact.sha256).toBe(sha256Hex(await readFile(artifact.tarballPath)));
		expect(await readFile(`${artifact.tarballPath}.sha256`, "utf8")).toContain(artifact.sha256);

		// The tarball's root is `pi/`: the two files a pre-段2 launcher's install touches, and the tree.
		const listing = Bun.spawnSync({ cmd: ["tar", "-tzf", artifact.tarballPath], stdout: "pipe" }).stdout.toString();
		expect(listing).toContain("pi/package.json");
		expect(listing).toContain("pi/pi");
		expect(listing).toContain(`pi/node_modules/${NPM_PACKAGE_NAME}/package.json`);
		expect(listing).not.toContain("node_modules/.package-lock.json");
		const names = listing.trim().split("\n");
		expect(names).toEqual([...names].sort());
		const verboseListing = Bun.spawnSync({
			cmd: ["tar", "--full-time", "--utc", "-tvzf", artifact.tarballPath],
			stdout: "pipe",
			env: { ...process.env, LC_ALL: "C" },
		}).stdout.toString();
		expect(verboseListing).toContain("0/0");
		expect(verboseListing).toContain("1970-01-01 00:00:00");
		const archiveBytes = await readFile(artifact.tarballPath);
		expect(Array.from(archiveBytes.subarray(4, 8))).toEqual([0, 0, 0, 0]);

		// `pi/package.json` is the npm package's own metadata, and `pi/pi` is its entry point.
		const untar = Bun.spawnSync({ cmd: ["tar", "-xzf", artifact.tarballPath, "-C", work] });
		expect(untar.exitCode).toBe(0);
		expect(await readFile(join(work, "pi", "package.json"), "utf8")).toBe(NPM_PACKAGE_JSON);
		expect(await readFile(join(work, "pi", "pi"), "utf8")).toBe(CLI_BODY);
		expect(await readFile(join(work, "pi", "node_modules", NPM_PACKAGE_NAME, "package.json"), "utf8")).toBe(
			NPM_PACKAGE_JSON,
		);
		expect(await readlink(join(work, "pi", "node_modules", ".bin", "pi"))).toBe(
			`../${NPM_PACKAGE_NAME}/dist/bundle/cli.js`,
		);

		// The same installer files and npm tree must produce the same bytes even when the temporary
		// paths, hidden npm lockfile, creation order, and mtimes differ between the two builds.
		const second = await buildPiNpmArtifact({
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${server.port}`,
			npm,
			outDir: join(work, "second-out"),
			workDir: join(work, "second-work"),
		});
		expect(second.sha256).toBe(artifact.sha256);
		expect(await readFile(second.tarballPath)).toEqual(archiveBytes);
	} finally {
		server.stop(true);
		await rm(work, { recursive: true, force: true });
	}
}, 30_000);

test("the Pi npm artifact build fails when npm ci fails", async () => {
	const work = await mkdtemp(join(tmpdir(), "spirits-pi-artifact-fail-"));
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			const path = new URL(request.url).pathname;
			if (path.endsWith("/package.json") || path.endsWith("/package-lock.json")) return new Response("{}");
			return new Response("not found", { status: 404 });
		},
	});
	try {
		const npm = join(work, "fake-npm");
		await writeFile(npm, "#!/bin/sh\necho 'npm ci exploded' >&2\nexit 1\n");
		await chmod(npm, 0o755);
		await expect(
			buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${server.port}`,
				npm,
				outDir: join(work, "out"),
			}),
		).rejects.toThrow("npm ci exploded");
	} finally {
		server.stop(true);
		await rm(work, { recursive: true, force: true });
	}
}, 30_000);

// ---------------------------------------------------------------------------
// Build input cache
// ---------------------------------------------------------------------------

/** The cache format version this test knows about. Bump with the build script's constant. */
const CACHE_FORMAT_VERSION = 1;

/** The host package.json the fake npm installs, deliberately different from the installer's JSON. */
const HOST_PACKAGE_JSON = `${JSON.stringify(
	{ name: NPM_PACKAGE_NAME, version: PINNED_PI.version, piConfig: { configDir: ".pi" }, marker: "host" },
	null,
	"\t",
)}\n`;

/** A host package.json for a given version, as the fake npm installs it. */
function hostPackageJson(version: string): string {
	return `${JSON.stringify(
		{ name: NPM_PACKAGE_NAME, version, piConfig: { configDir: ".pi" }, marker: "host" },
		null,
		"\t",
	)}\n`;
}

/**
 * A fake npm that answers version and config queries, records every call, and lays down the tree.
 *
 * The host package.json is copied from a file beside the script so a test can change it without
 * rewriting the script.
 */
const CACHE_FAKE_NPM = `#!/bin/sh
dir=$(dirname "$0")
printf '%s\\n' "$*" >> "$dir/npm-calls.txt"
case "$1" in
--version)
  if [ -f "$dir/npm-version-fail.txt" ]; then exit 1; fi
  cat "$dir/npm-version.txt" 2>/dev/null || printf '12.0.2\\n'
  exit 0
  ;;
config)
  key="$3"
  if [ -f "$PWD/npm-config-$key.txt" ]; then cat "$PWD/npm-config-$key.txt"
  elif [ -f "$dir/config-$key.txt" ]; then cat "$dir/config-$key.txt"
  else printf '\\n'; fi
  exit 0
  ;;
ci)
  printf '%s\\n' "$*" >> "$dir/npm-ci-calls.txt"
  mkdir -p "node_modules/.bin" "node_modules/${NPM_PACKAGE_NAME}/dist/bundle"
  printf '%s' "lock-$PWD" > "node_modules/.package-lock.json"
  ln -s "../${NPM_PACKAGE_NAME}/dist/bundle/cli.js" "node_modules/.bin/pi"
  cp "$dir/host-package.json" "node_modules/${NPM_PACKAGE_NAME}/package.json"
  printf '%s' '${CLI_BODY}' > "node_modules/${NPM_PACKAGE_NAME}/dist/bundle/cli.js"
  exit 0
  ;;
esac
exit 1
`;

/** A `tar`/`gzip` stand-in that logs generation calls, can be made to fail, and delegates to the real tool. */
function generationWrapper(real: string, label: string, failFile: string): string {
	return `#!/bin/sh
if [ "$1" = "--version" ]; then exec "${real}" --version; fi
if [ -f "${failFile}" ]; then echo "${label} failed" >&2; exit 1; fi
printf '${label}\\n' >> "$SPIRITS_TEST_GENERATION_LOG"
exec "${real}" "$@"
`;
}

interface CacheFixture {
	dir: string;
	cacheDir: string;
	npm: string;
	server: ReturnType<typeof Bun.serve>;
	installerRequests: string[];
	writeInstallerJson(text: string): void;
	writeInstallerLock(text: string): void;
	writeHostJson(text: string): Promise<void>;
	writeNpmVersion(text: string): Promise<void>;
	writeNpmVersionFailure(): Promise<void>;
	writeNpmConfig(key: string, value: string): Promise<void>;
	failTar(): Promise<void>;
	failGzip(): Promise<void>;
	npmCalls(): Promise<string[]>;
	npmCiCalls(): Promise<number>;
	generationCalls(): Promise<string[]>;
	close(): Promise<void>;
}

async function makeCacheFixture(versions: readonly string[] = [PINNED_PI.version]): Promise<CacheFixture> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-"));
	const binDir = join(dir, "bin");
	await mkdir(binDir, { recursive: true });
	const npm = join(dir, "fake-npm");
	await writeFile(npm, CACHE_FAKE_NPM);
	await chmod(npm, 0o755);
	await writeFile(join(dir, "npm-version.txt"), "12.0.2\n");
	await writeFile(join(dir, "host-package.json"), HOST_PACKAGE_JSON);
	const generationLog = join(dir, "generation.log");
	const realTar = Bun.which("tar") ?? "/usr/bin/tar";
	const realGzip = Bun.which("gzip") ?? "/usr/bin/gzip";
	for (const [name, real] of [
		["tar", realTar],
		["gzip", realGzip],
	] as const) {
		const wrapper = join(binDir, name);
		await writeFile(wrapper, generationWrapper(real, name, join(dir, `fail-${name}.txt`)));
		await chmod(wrapper, 0o755);
	}
	const originalPath = process.env.PATH;
	const originalLog = process.env.SPIRITS_TEST_GENERATION_LOG;
	process.env.PATH = `${binDir}:${originalPath ?? ""}`;
	process.env.SPIRITS_TEST_GENERATION_LOG = generationLog;
	let installerJson = NPM_PACKAGE_JSON;
	let installerLock = `${JSON.stringify({ name: NPM_PACKAGE_NAME, lockfileVersion: 3, packages: {} })}\n`;
	const installerRequests: string[] = [];
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			const path = new URL(request.url).pathname;
			installerRequests.push(path);
			const version = versions.find(
				(candidate) => path === `/${candidate}/package.json` || path === `/${candidate}/package-lock.json`,
			);
			if (version === undefined) return new Response("not found", { status: 404 });
			if (path.endsWith("/package.json")) return new Response(installerJson);
			return new Response(installerLock);
		},
	});
	const readLines = async (path: string): Promise<string[]> => {
		try {
			return (await readFile(path, "utf8")).trim().split("\n").filter((line) => line.length > 0);
		} catch {
			return [];
		}
	};
	return {
		dir,
		cacheDir: join(dir, "cache"),
		npm,
		server,
		installerRequests,
		writeInstallerJson: (text) => {
			installerJson = text;
		},
		writeInstallerLock: (text) => {
			installerLock = text;
		},
		writeHostJson: (text) => writeFile(join(dir, "host-package.json"), text),
		writeNpmVersion: (text) => writeFile(join(dir, "npm-version.txt"), text),
		writeNpmVersionFailure: () => writeFile(join(dir, "npm-version-fail.txt"), ""),
		writeNpmConfig: (key, value) => writeFile(join(dir, `config-${key}.txt`), value),
		failTar: () => writeFile(join(dir, "fail-tar.txt"), ""),
		failGzip: () => writeFile(join(dir, "fail-gzip.txt"), ""),
		npmCalls: () => readLines(join(dir, "npm-calls.txt")),
		npmCiCalls: async () => (await readLines(join(dir, "npm-ci-calls.txt"))).length,
		generationCalls: () => readLines(generationLog),
		close: async () => {
			server.stop(true);
			process.env.PATH = originalPath;
			if (originalLog === undefined) delete process.env.SPIRITS_TEST_GENERATION_LOG;
			else process.env.SPIRITS_TEST_GENERATION_LOG = originalLog;
			await rm(dir, { recursive: true, force: true });
		},
	};
}

function piInputs(overrides: Partial<PiCacheInputs> = {}): PiCacheInputs {
	return {
		kind: "pi",
		formatVersion: CACHE_FORMAT_VERSION,
		scriptSha256: "a".repeat(64),
		piVersion: PINNED_PI.version,
		hostPackageName: NPM_PACKAGE_NAME,
		installerPackageJsonSha256: "b".repeat(64),
		installerPackageLockSha256: "c".repeat(64),
		platform: "linux-x64",
		bunVersion: "1.5.0",
		npmVersion: "12.0.2",
		tarVersion: "tar 1.35",
		gzipVersion: "gzip 1.14",
		npmCiArgs: ["ci", "--ignore-scripts", "--omit=dev", "--include=optional"],
		npmConfig: { "install-strategy": "hoisted" },
		tarOptions: ["--format=gnu"],
		gzipLevel: "-6",
		...overrides,
	};
}

function bunInputs(overrides: Partial<BunCacheInputs> = {}): BunCacheInputs {
	return {
		kind: "bun",
		formatVersion: CACHE_FORMAT_VERSION,
		scriptSha256: "a".repeat(64),
		bunVersion: PINNED_PI.bunVersion,
		bunNpmPackage: PINNED_PI.bunNpmPackage,
		registryUrl: "https://registry.npmjs.org",
		...overrides,
	};
}

function cacheEntryPath(cacheDir: string, inputs: PiCacheInputs | BunCacheInputs, assetName: string): string {
	return join(cacheDir, inputs.kind, computeCacheKey(inputs), assetName);
}

/** Run `run`, collecting every `console.warn` line it prints. */
async function captureWarnings<T>(run: () => Promise<T>): Promise<{ result: T; warnings: string[] }> {
	const original = console.warn;
	const warnings: string[] = [];
	console.warn = (...args: unknown[]) => {
		warnings.push(args.map(String).join(" "));
	};
	try {
		return { result: await run(), warnings };
	} finally {
		console.warn = original;
	}
}

test("the cache key changes when any input changes", () => {
	const base = piInputs();
	const key = computeCacheKey(base);
	const changed: PiCacheInputs[] = [
		piInputs({ piVersion: "9.9.9" }),
		piInputs({ hostPackageName: "other" }),
		piInputs({ installerPackageJsonSha256: "d".repeat(64) }),
		piInputs({ installerPackageLockSha256: "e".repeat(64) }),
		piInputs({ platform: "darwin-arm64" }),
		piInputs({ bunVersion: "1.5.1" }),
		piInputs({ npmVersion: "12.0.3" }),
		piInputs({ tarVersion: "tar 1.36" }),
		piInputs({ gzipVersion: "gzip 1.15" }),
		piInputs({ gzipLevel: "-9" }),
		piInputs({ scriptSha256: "f".repeat(64) }),
		piInputs({ formatVersion: CACHE_FORMAT_VERSION + 1 }),
		piInputs({ npmCiArgs: [...base.npmCiArgs, "--x"] }),
		piInputs({ npmConfig: { ...base.npmConfig, "bin-links": "false" } }),
		piInputs({ tarOptions: [...base.tarOptions, "--x"] }),
	];
	for (const inputs of changed) expect(computeCacheKey(inputs)).not.toBe(key);
	const bun = bunInputs();
	const bunKey = computeCacheKey(bun);
	expect(computeCacheKey(bunInputs({ registryUrl: "https://example.test" }))).not.toBe(bunKey);
	expect(computeCacheKey(bunInputs({ bunVersion: "1.5.1" }))).not.toBe(bunKey);
	expect(computeCacheKey(bunInputs({ bunNpmPackage: "@x/bun" }))).not.toBe(bunKey);
});

test("a written cache entry is read back with its verified bytes and overlay", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-primitive-"));
	try {
		const inputs = piInputs();
		const bytes = new TextEncoder().encode("pi tarball bytes");
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, {
			packageJson: HOST_PACKAGE_JSON,
			sha256: sha256Hex(HOST_PACKAGE_JSON),
		});
		const hit = await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME);
		expect(hit).toBeDefined();
		expect(hit?.bytes).toEqual(bytes);
		expect(hit?.sha256).toBe(sha256Hex(bytes));
		expect(hit?.overlayPackageJson).toBe(HOST_PACKAGE_JSON);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a corrupt, partial, or untrusted cache entry is not reused", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-bad-"));
	try {
		const inputs = piInputs();
		const bytes = new TextEncoder().encode("pi tarball bytes");
		const overlay = { packageJson: HOST_PACKAGE_JSON, sha256: sha256Hex(HOST_PACKAGE_JSON) };
		const entry = cacheEntryPath(dir, inputs, MANAGED_PI_PI_ASSET_NAME);
		const metadataPath = join(dirname(entry), "cache-metadata.json");

		// A modified asset is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await writeFile(entry, new TextEncoder().encode("tampered"));
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A missing asset is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await rm(entry);
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A missing metadata file is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await rm(metadataPath);
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// Malformed metadata is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await writeFile(metadataPath, "{not json");
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A key mismatch is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const metadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
		await writeFile(metadataPath, JSON.stringify({ ...metadata, key: "0".repeat(64) }));
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A format version mismatch is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const formatMetadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
		await writeFile(metadataPath, JSON.stringify({ ...formatMetadata, formatVersion: CACHE_FORMAT_VERSION + 1 }));
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// An overlay digest mismatch is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const overlayMetadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
		await writeFile(metadataPath, JSON.stringify({ ...overlayMetadata, overlaySha256: "0".repeat(64) }));
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// An overlay name mismatch is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const nameMetadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
		const wrongName = `${JSON.stringify({ name: "other", version: PINNED_PI.version })}\n`;
		await writeFile(
			metadataPath,
			JSON.stringify({ ...nameMetadata, overlayPackageJson: wrongName, overlaySha256: sha256Hex(wrongName) }),
		);
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A symlinked asset is rejected.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const other = join(dir, "other-asset");
		await writeFile(other, bytes);
		await rm(entry);
		await symlink(other, entry);
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();

		// A group/other-writable entry directory is rejected.
		await rm(join(dir, "pi"), { recursive: true, force: true });
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await chmod(dirname(entry), 0o777);
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the trust check rejects a foreign owner, a symlink, and shared write permission", () => {
	const uid = process.getuid?.() ?? 0;
	const file = (overrides: Partial<TrustStat>): TrustStat => ({
		uid,
		mode: 0o600,
		isSymbolicLink: () => false,
		isFile: () => true,
		...overrides,
	});
	expect(isTrustedEntry(file({}), uid, "file")).toBe(true);
	expect(isTrustedEntry(file({ uid: uid + 1 }), uid, "file")).toBe(false);
	expect(isTrustedEntry(file({ mode: 0o666 }), uid, "file")).toBe(false);
	expect(isTrustedEntry(file({ isSymbolicLink: () => true }), uid, "file")).toBe(false);
	expect(isTrustedEntry(file({ isFile: () => false }), uid, "file")).toBe(false);
});

test("a read-only cache is skipped without failing the build", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-readonly-"));
	try {
		const inputs = piInputs();
		await chmod(dir, 0o500);
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, new TextEncoder().encode("x"));
		expect(await readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME)).toBeUndefined();
	} finally {
		await chmod(dir, 0o700);
		await rm(dir, { recursive: true, force: true });
	}
});

test("the Pi cache reuses a verified tarball and skips npm ci, tar, and gzip", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		const first = await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);
		expect(await fx.generationCalls()).toEqual(["tar", "gzip"]);

		const second = await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") });
		expect(second.sha256).toBe(first.sha256);
		expect(await readFile(second.tarballPath)).toEqual(await readFile(first.tarballPath));
		// The generation path did not run again.
		expect(await fx.npmCiCalls()).toBe(1);
		expect(await fx.generationCalls()).toEqual(["tar", "gzip"]);
		// The installer files are still fetched on a hit.
		expect(fx.installerRequests.filter((path) => path.endsWith("/package.json")).length).toBe(2);
		expect(fx.installerRequests.filter((path) => path.endsWith("/package-lock.json")).length).toBe(2);
		// The host package.json is the npm-installed one, not the installer's.
		expect(second.packageJson).toBe(HOST_PACKAGE_JSON);
		expect(await readFile(`${second.tarballPath}.sha256`, "utf8")).toContain(second.sha256);
	} finally {
		await fx.close();
	}
}, 30_000);

test("a changed Pi input regenerates only the Pi side", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);

		fx.writeInstallerJson(`${JSON.stringify({ name: NPM_PACKAGE_NAME, version: PINNED_PI.version, changed: true })}\n`);
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") });
		expect(await fx.npmCiCalls()).toBe(2);
		expect(await fx.generationCalls()).toEqual(["tar", "gzip", "tar", "gzip"]);

		// The next build with the new input hits again.
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(2);
	} finally {
		await fx.close();
	}
}, 30_000);

test("a changed npm version or effective config regenerates the Pi side", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);
		await fx.writeNpmVersion("12.0.3\n");
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") });
		expect(await fx.npmCiCalls()).toBe(2);
		await fx.writeNpmConfig("bin-links", "false\n");
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(3);
	} finally {
		await fx.close();
	}
}, 30_000);

test("the Bun cache reuses a verified tarball and skips the fetch", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-bun-cache-"));
	const body = "fixture bun tarball bytes";
	let requests = 0;
	const server = Bun.serve({
		port: 0,
		fetch() {
			requests++;
			return new Response(body);
		},
	});
	try {
		const base = { registryBaseUrl: `http://127.0.0.1:${server.port}`, cacheDir: join(dir, "cache") };
		const first = await buildBunArtifact({ ...base, outDir: join(dir, "out1") });
		expect(requests).toBe(1);
		const second = await buildBunArtifact({ ...base, outDir: join(dir, "out2") });
		expect(requests).toBe(1);
		expect(second.sha256).toBe(first.sha256);
		expect(await readFile(second.tarballPath, "utf8")).toBe(body);
	} finally {
		server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

test("a changed Bun registry URL re-fetches", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-bun-cache-url-"));
	const body = "fixture bun tarball bytes";
	let firstRequests = 0;
	let secondRequests = 0;
	const firstServer = Bun.serve({
		port: 0,
		fetch() {
			firstRequests++;
			return new Response(body);
		},
	});
	const secondServer = Bun.serve({
		port: 0,
		fetch() {
			secondRequests++;
			return new Response(body);
		},
	});
	try {
		const cacheDir = join(dir, "cache");
		await buildBunArtifact({ registryBaseUrl: `http://127.0.0.1:${firstServer.port}`, cacheDir, outDir: join(dir, "out1") });
		expect(firstRequests).toBe(1);
		await buildBunArtifact({ registryBaseUrl: `http://127.0.0.1:${secondServer.port}`, cacheDir, outDir: join(dir, "out2") });
		expect(secondRequests).toBe(1);
	} finally {
		firstServer.stop(true);
		secondServer.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

test("without a cache directory no cache is created and no tool version is queried", async () => {
	const fx = await makeCacheFixture();
	try {
		await buildPiNpmArtifact({
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			outDir: join(fx.dir, "out"),
		});
		expect(await Bun.file(fx.cacheDir).exists()).toBe(false);
		const calls = await fx.npmCalls();
		expect(calls.some((call) => call.startsWith("--version"))).toBe(false);
		expect(calls.some((call) => call.startsWith("config"))).toBe(false);
	} finally {
		await fx.close();
	}
}, 30_000);

test("the cache command line rejects a missing value and an overlap before fetching", async () => {
	expect(parseCacheDir([])).toEqual({ ok: true, value: undefined });
	expect(parseCacheDir(["--cache-dir", "/tmp/c"])).toEqual({ ok: true, value: "/tmp/c" });
	expect(parseCacheDir(["--cache-dir=/tmp/c"])).toEqual({ ok: true, value: "/tmp/c" });
	expect(parseCacheDir(["--cache-dir"]).ok).toBe(false);
	expect(parseCacheDir(["--cache-dir="]).ok).toBe(false);
	expect(parseCacheDir(["--cache-dir", ""]).ok).toBe(false);
	expect(parseCacheDir(["--cache-dir", "--out", "dist"]).ok).toBe(false);

	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-cli-"));
	try {
		const out = join(dir, "dist");
		await expect(assertCacheSeparateFromOutput(out, out)).rejects.toThrow("must not be the same");
		await expect(assertCacheSeparateFromOutput(join(out, "cache"), out)).rejects.toThrow("must not be the same");
		await expect(assertCacheSeparateFromOutput(out, join(out, "cache"))).rejects.toThrow("must not be the same");
		const link = join(dir, "link");
		await mkdir(out, { recursive: true });
		await symlink(out, link);
		await expect(assertCacheSeparateFromOutput(link, out)).rejects.toThrow("must not be the same");

		// The real entry refuses before it writes anything.
		const result = Bun.spawnSync({
			cmd: [
				process.execPath,
				join(import.meta.dir, "..", "..", "..", "scripts", "build-managed-pi-inputs.ts"),
				"--out",
				out,
				"--cache-dir",
				out,
			],
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toContain("must not be the same");
		expect(await Bun.file(join(out, MANAGED_PI_PI_ASSET_NAME)).exists()).toBe(false);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

test("concurrent builds share a cache and produce identical outputs", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		const [one, two] = await Promise.all([
			buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") }),
			buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") }),
		]);
		expect(one.sha256).toBe(two.sha256);
		expect(await readFile(one.tarballPath)).toEqual(await readFile(two.tarballPath));
		// A later build hits the entry one of them saved.
		const before = await fx.npmCiCalls();
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(before);
	} finally {
		await fx.close();
	}
}, 30_000);

test("cached and uncached builds produce identical distribution files", async () => {
	const fx = await makeCacheFixture();
	const bunBody = "fixture bun tarball bytes";
	let bunRequests = 0;
	const bunServer = Bun.serve({
		port: 0,
		fetch() {
			bunRequests++;
			return new Response(bunBody);
		},
	});
	try {
		const buildAll = async (outDir: string, cacheDir: string | undefined) => {
			const pi = await buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				outDir,
				cacheDir,
			});
			const bun = await buildBunArtifact({
				outDir,
				registryBaseUrl: `http://127.0.0.1:${bunServer.port}`,
				cacheDir,
			});
			const built = await buildManagedInputs({
				version: "9.9.9",
				outDir,
				piTarballPath: pi.tarballPath,
				bunTarballPath: bun.tarballPath,
				packageJson: pi.packageJson,
			});
			return { pi, bun, built };
		};
		const ref = await buildAll(join(fx.dir, "ref"), undefined);
		const miss = await buildAll(join(fx.dir, "miss"), fx.cacheDir);
		const hit = await buildAll(join(fx.dir, "hit"), fx.cacheDir);
		expect(bunRequests).toBe(2);
		const names = async (dir: string) => (await readdir(dir)).sort();
		const refNames = await names(join(fx.dir, "ref"));
		expect(await names(join(fx.dir, "miss"))).toEqual(refNames);
		expect(await names(join(fx.dir, "hit"))).toEqual(refNames);
		for (const name of refNames) {
			const refBytes = await readFile(join(fx.dir, "ref", name));
			expect(await readFile(join(fx.dir, "miss", name))).toEqual(refBytes);
			expect(await readFile(join(fx.dir, "hit", name))).toEqual(refBytes);
		}
		expect(hit.built.manifest.overlay).toEqual(ref.built.manifest.overlay);
		expect(hit.built.manifest.pi.artifact).toEqual(ref.built.manifest.pi.artifact);
		expect(hit.built.manifest.bun.artifact).toEqual(ref.built.manifest.bun.artifact);
	} finally {
		bunServer.stop(true);
		await fx.close();
	}
}, 60_000);

test("changing only the Bun input keeps the Pi cache hit", async () => {
	const fx = await makeCacheFixture();
	const bunBody = "fixture bun tarball bytes";
	let firstBunRequests = 0;
	let secondBunRequests = 0;
	const firstBun = Bun.serve({
		port: 0,
		fetch() {
			firstBunRequests++;
			return new Response(bunBody);
		},
	});
	const secondBun = Bun.serve({
		port: 0,
		fetch() {
			secondBunRequests++;
			return new Response(bunBody);
		},
	});
	try {
		const buildAll = async (outDir: string, registryBaseUrl: string) => {
			const pi = await buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				outDir,
				cacheDir: fx.cacheDir,
			});
			const bun = await buildBunArtifact({ outDir, registryBaseUrl, cacheDir: fx.cacheDir });
			return { pi, bun };
		};
		await buildAll(join(fx.dir, "out1"), `http://127.0.0.1:${firstBun.port}`);
		expect(await fx.npmCiCalls()).toBe(1);
		expect(firstBunRequests).toBe(1);
		await buildAll(join(fx.dir, "out2"), `http://127.0.0.1:${secondBun.port}`);
		// The Pi side hit; only the Bun side was fetched again.
		expect(await fx.npmCiCalls()).toBe(1);
		expect(secondBunRequests).toBe(1);
	} finally {
		firstBun.stop(true);
		secondBun.stop(true);
		await fx.close();
	}
}, 60_000);

test("a corrupted cached Pi asset is regenerated and the next build hits", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);
		const entries = await readdir(join(fx.cacheDir, "pi"));
		expect(entries.length).toBe(1);
		await writeFile(join(fx.cacheDir, "pi", entries[0], MANAGED_PI_PI_ASSET_NAME), "corrupt");
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") });
		expect(await fx.npmCiCalls()).toBe(2);
		// The repaired entry is reused next time.
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(2);
	} finally {
		await fx.close();
	}
}, 30_000);

test("a different cache directory starts from a miss", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1"), cacheDir: fx.cacheDir });
		expect(await fx.npmCiCalls()).toBe(1);
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2"), cacheDir: join(fx.dir, "other-cache") });
		expect(await fx.npmCiCalls()).toBe(2);
	} finally {
		await fx.close();
	}
}, 30_000);

// B-1: the overlap check must catch the filesystem root, a link that points into the output, and a
// path below that link, and must reject a link cycle instead of following it forever.
test("the cache refuses the filesystem root, a link into the output, and a path below it", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-overlap-"));
	try {
		const out = join(dir, "dist");
		await mkdir(out, { recursive: true });
		const link = join(dir, "link");
		await symlink(out, link);

		await expect(assertCacheSeparateFromOutput("/", out)).rejects.toThrow("must not be the same");
		await expect(assertCacheSeparateFromOutput(link, out)).rejects.toThrow("must not be the same");
		await expect(assertCacheSeparateFromOutput(join(link, "sub"), out)).rejects.toThrow("must not be the same");

		// A link whose target does not exist yet still points into the output.
		const dangling = join(dir, "dangling");
		await symlink(join(out, "not-yet"), dangling);
		await expect(assertCacheSeparateFromOutput(dangling, out)).rejects.toThrow("must not be the same");

		// A link cycle is rejected rather than followed forever.
		const cycleA = join(dir, "cycle-a");
		const cycleB = join(dir, "cycle-b");
		await symlink(cycleB, cycleA);
		await symlink(cycleA, cycleB);
		await expect(assertCacheSeparateFromOutput(cycleA, out)).rejects.toThrow("symbolic links");

		// The real entry refuses before it fetches or writes anything.
		const entry = join(import.meta.dir, "..", "..", "..", "scripts", "build-managed-pi-inputs.ts");
		for (const cacheDir of ["/", link, join(link, "sub")]) {
			const result = Bun.spawnSync({
				cmd: [process.execPath, entry, "--out", out, "--cache-dir", cacheDir],
				stdout: "pipe",
				stderr: "pipe",
			});
			expect(result.exitCode).not.toBe(0);
			expect(result.stderr.toString()).toContain("must not be the same");
		}
		expect(await Bun.file(join(out, MANAGED_PI_PI_ASSET_NAME)).exists()).toBe(false);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// R-2: a link target's `..` is applied to the path resolved so far, not collapsed before the link it
// follows is resolved. `link` -> `s/../dist` with `s` -> `other/deep` resolves to `other/dist`.
test("a link target that steps up through another link resolves correctly", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-link-up-"));
	try {
		await mkdir(join(dir, "other", "deep"), { recursive: true });
		await symlink(join(dir, "other", "deep"), join(dir, "s"));
		// `join` would collapse the `..`, so the target is written literally.
		await symlink("s/../dist", join(dir, "link"));

		// The real target is `other/dist`, so the cache overlaps an output there.
		await expect(assertCacheSeparateFromOutput(join(dir, "link"), join(dir, "other", "dist"))).rejects.toThrow(
			"must not be the same",
		);
		// A sibling `dist` does not overlap, so the cache is accepted.
		await expect(assertCacheSeparateFromOutput(join(dir, "link"), join(dir, "dist"))).resolves.toBeUndefined();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// R-1: a cache root under missing parents is created (0700) and then reused, without a save warning.
test("a cache under missing parent directories is created and reused", async () => {
	const fx = await makeCacheFixture();
	const bunBody = "fixture bun tarball bytes";
	let bunRequests = 0;
	const bunServer = Bun.serve({
		port: 0,
		fetch() {
			bunRequests++;
			return new Response(bunBody);
		},
	});
	try {
		const cacheDir = join(fx.dir, "missing", "parents", "cache");
		const piBase = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir,
		};
		const bunBase = { registryBaseUrl: `http://127.0.0.1:${bunServer.port}`, cacheDir };

		const first = await captureWarnings(async () => {
			await buildPiNpmArtifact({ ...piBase, outDir: join(fx.dir, "out1") });
			await buildBunArtifact({ ...bunBase, outDir: join(fx.dir, "bun1") });
		});
		expect(first.warnings).toEqual([]);
		expect(await fx.npmCiCalls()).toBe(1);
		expect(bunRequests).toBe(1);

		// The second build hits both sides: no `npm ci`, no Bun fetch, and no save-failure warning.
		const second = await captureWarnings(async () => {
			await buildPiNpmArtifact({ ...piBase, outDir: join(fx.dir, "out2") });
			await buildBunArtifact({ ...bunBase, outDir: join(fx.dir, "bun2") });
		});
		expect(second.warnings).toEqual([]);
		expect(await fx.npmCiCalls()).toBe(1);
		expect(bunRequests).toBe(1);
	} finally {
		bunServer.stop(true);
		await fx.close();
	}
}, 30_000);

// B-2: a level that is a symlink must not be written through, and the build still succeeds.
test("a symlinked cache level is left alone and the build still succeeds", async () => {
	const fx = await makeCacheFixture();
	try {
		const target = join(fx.dir, "link-target");
		await mkdir(target, { recursive: true });
		await mkdir(fx.cacheDir, { recursive: true });
		await symlink(target, join(fx.cacheDir, "pi"));
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		const { result, warnings } = await captureWarnings(() =>
			buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") }),
		);
		expect(result.sha256).toBeDefined();
		expect(await fx.npmCiCalls()).toBe(1);
		expect(warnings.some((line) => line.includes("untrusted"))).toBe(true);
		// Nothing was created through the link.
		expect(await readdir(target)).toEqual([]);
	} finally {
		await fx.close();
	}
}, 30_000);

// B-2: a group-writable level is not written into, and the build still succeeds.
test("a group-writable cache level is not written into and the build still succeeds", async () => {
	const fx = await makeCacheFixture();
	try {
		await mkdir(join(fx.cacheDir, "pi"), { recursive: true });
		await chmod(join(fx.cacheDir, "pi"), 0o777);
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		const { result, warnings } = await captureWarnings(() =>
			buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") }),
		);
		expect(result.sha256).toBeDefined();
		expect(await fx.npmCiCalls()).toBe(1);
		expect(warnings.some((line) => line.includes("untrusted"))).toBe(true);
		expect(await readdir(join(fx.cacheDir, "pi"))).toEqual([]);
	} finally {
		await fx.close();
	}
}, 30_000);

// B-2: an untrusted existing artifact or metadata file is not updated.
test("an untrusted existing cache file is not updated", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-untrusted-write-"));
	try {
		const inputs = piInputs();
		const original = new TextEncoder().encode("original");
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, original);
		const assetPath = cacheEntryPath(dir, inputs, MANAGED_PI_PI_ASSET_NAME);
		const other = join(dir, "other-asset");
		await writeFile(other, "other");
		await rm(assetPath);
		await symlink(other, assetPath);

		const symlinked = await captureWarnings(() =>
			writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, new TextEncoder().encode("updated")),
		);
		expect(symlinked.warnings.some((line) => line.includes("refusing to update untrusted"))).toBe(true);
		expect((await lstat(assetPath)).isSymbolicLink()).toBe(true);
		expect(await readFile(other, "utf8")).toBe("other");

		// A group-writable metadata file is not updated either, and the artifact stays as it was.
		await rm(assetPath);
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, original);
		const metadataPath = join(dirname(assetPath), "cache-metadata.json");
		await chmod(metadataPath, 0o666);
		const before = await readFile(assetPath);
		const writable = await captureWarnings(() =>
			writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, new TextEncoder().encode("updated")),
		);
		expect(writable.warnings.some((line) => line.includes("refusing to update untrusted"))).toBe(true);
		expect(await readFile(assetPath)).toEqual(before);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// B-3: metadata gets the same trust check as the artifact, and a read failure other than ENOENT warns.
test("untrusted or unreadable metadata is rejected with a warning", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-cache-metadata-"));
	try {
		const inputs = piInputs();
		const bytes = new TextEncoder().encode("pi tarball bytes");
		const overlay = { packageJson: HOST_PACKAGE_JSON, sha256: sha256Hex(HOST_PACKAGE_JSON) };
		const metadataPath = join(dirname(cacheEntryPath(dir, inputs, MANAGED_PI_PI_ASSET_NAME)), "cache-metadata.json");

		// A symlinked metadata file is untrusted.
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		const other = join(dir, "other-metadata");
		await writeFile(other, await readFile(metadataPath));
		await rm(metadataPath);
		await symlink(other, metadataPath);
		const symlinked = await captureWarnings(() => readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME));
		expect(symlinked.result).toBeUndefined();
		expect(symlinked.warnings.some((line) => line.includes("untrusted cache metadata"))).toBe(true);

		// A group-writable metadata file is untrusted.
		await rm(metadataPath);
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await chmod(metadataPath, 0o666);
		const writable = await captureWarnings(() => readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME));
		expect(writable.result).toBeUndefined();
		expect(writable.warnings.some((line) => line.includes("untrusted cache metadata"))).toBe(true);

		// A mode-000 metadata file passes the trust check but cannot be read.
		await rm(metadataPath);
		await writeCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME, bytes, overlay);
		await chmod(metadataPath, 0o000);
		const unreadable = await captureWarnings(() => readCacheEntry(dir, inputs, MANAGED_PI_PI_ASSET_NAME));
		expect(unreadable.result).toBeUndefined();
		expect(unreadable.warnings.some((line) => line.includes("could not read cache metadata"))).toBe(true);
	} finally {
		await chmod(dir, 0o700).catch(() => {});
		await rm(dir, { recursive: true, force: true });
	}
});

// B-4: the npm version and config are read in the directory `npm ci` installs into, so a project-level
// config that only applies there changes the key and regenerates the Pi side.
test("an npm config effective only in the build directory changes the Pi key", async () => {
	const fx = await makeCacheFixture();
	try {
		const workDir = join(fx.dir, "work");
		await mkdir(workDir, { recursive: true });
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
			workDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);

		await writeFile(join(workDir, "npm-config-install-strategy.txt"), "nested\n");
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") });
		expect(await fx.npmCiCalls()).toBe(2);

		// The new key is reused next time.
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(2);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: a corrupted Bun entry is refetched, and the repaired entry is reused next time.
test("a corrupted cached Bun asset is refetched and the next build hits", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-bun-corrupt-"));
	let requests = 0;
	const body = "fixture bun tarball bytes";
	const server = Bun.serve({
		port: 0,
		fetch() {
			requests++;
			return new Response(body);
		},
	});
	try {
		const cacheDir = join(dir, "cache");
		const base = { registryBaseUrl: `http://127.0.0.1:${server.port}`, cacheDir };
		const first = await buildBunArtifact({ ...base, outDir: join(dir, "out1") });
		expect(requests).toBe(1);
		const entries = await readdir(join(cacheDir, "bun"));
		await writeFile(join(cacheDir, "bun", entries[0], MANAGED_PI_BUN_ASSET_NAME), "corrupt");
		const corrupted = await captureWarnings(() => buildBunArtifact({ ...base, outDir: join(dir, "out2") }));
		expect(requests).toBe(2);
		expect(corrupted.result.sha256).toBe(first.sha256);
		expect(corrupted.warnings.some((line) => line.includes("ignoring corrupt cache asset"))).toBe(true);
		const repaired = await captureWarnings(() => buildBunArtifact({ ...base, outDir: join(dir, "out3") }));
		expect(requests).toBe(2);
		expect(repaired.warnings).toEqual([]);
		expect(await readFile(repaired.result.tarballPath)).toEqual(await readFile(first.tarballPath));
	} finally {
		server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// BW-1: a Bun fetch failure is a real build failure, not a cache warning, and nothing is cached.
test("a Bun fetch failure propagates and is not cached", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-bun-fetch-fail-"));
	const server = Bun.serve({
		port: 0,
		fetch() {
			return new Response("not found", { status: 404 });
		},
	});
	try {
		const cacheDir = join(dir, "cache");
		await expect(
			buildBunArtifact({ registryBaseUrl: `http://127.0.0.1:${server.port}`, cacheDir, outDir: join(dir, "out") }),
		).rejects.toThrow("HTTP 404");
		expect(await Bun.file(join(cacheDir, "bun")).exists()).toBe(false);
	} finally {
		server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// BW-1: a lockfile-only change regenerates the Pi side and leaves the Bun cache hit.
test("a lockfile-only change regenerates Pi and keeps the Bun cache hit", async () => {
	const fx = await makeCacheFixture();
	const bunBody = "fixture bun tarball bytes";
	let bunRequests = 0;
	const bunServer = Bun.serve({
		port: 0,
		fetch() {
			bunRequests++;
			return new Response(bunBody);
		},
	});
	try {
		const buildAll = async (outDir: string) => {
			const pi = await buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				outDir,
				cacheDir: fx.cacheDir,
			});
			const bun = await buildBunArtifact({ outDir, registryBaseUrl: `http://127.0.0.1:${bunServer.port}`, cacheDir: fx.cacheDir });
			return { pi, bun };
		};
		await buildAll(join(fx.dir, "out1"));
		expect(await fx.npmCiCalls()).toBe(1);
		expect(bunRequests).toBe(1);

		fx.writeInstallerLock(`${JSON.stringify({ name: NPM_PACKAGE_NAME, lockfileVersion: 3, packages: { changed: true } })}\n`);
		await buildAll(join(fx.dir, "out2"));
		// Only the Pi side regenerated; the Bun tarball was not fetched again.
		expect(await fx.npmCiCalls()).toBe(2);
		expect(bunRequests).toBe(1);
	} finally {
		bunServer.stop(true);
		await fx.close();
	}
}, 60_000);

// BW-1: a Pi version change regenerates Pi, and the new version hits next time.
test("a Pi version change regenerates Pi and the new version hits next time", async () => {
	const otherVersion = "9.9.9";
	const fx = await makeCacheFixture([PINNED_PI.version, otherVersion]);
	try {
		const base = {
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, version: PINNED_PI.version, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);

		await fx.writeHostJson(hostPackageJson(otherVersion));
		await buildPiNpmArtifact({ ...base, version: otherVersion, outDir: join(fx.dir, "out2") });
		expect(await fx.npmCiCalls()).toBe(2);

		await buildPiNpmArtifact({ ...base, version: otherVersion, outDir: join(fx.dir, "out3") });
		expect(await fx.npmCiCalls()).toBe(2);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: a tool version query failure skips the cache, warns, and still builds.
test("a tool version query failure skips the cache and still builds", async () => {
	const fx = await makeCacheFixture();
	try {
		await fx.writeNpmVersionFailure();
		const { result, warnings } = await captureWarnings(() =>
			buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				cacheDir: fx.cacheDir,
				outDir: join(fx.dir, "out1"),
			}),
		);
		expect(result.sha256).toBeDefined();
		expect(await fx.npmCiCalls()).toBe(1);
		expect(warnings.some((line) => line.includes("could not determine Pi cache inputs"))).toBe(true);
		expect(await Bun.file(fx.cacheDir).exists()).toBe(false);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: a tar failure propagates and the failed artifact is not cached.
test("a tar failure propagates and is not cached", async () => {
	const fx = await makeCacheFixture();
	try {
		await fx.failTar();
		await expect(
			buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				cacheDir: fx.cacheDir,
				outDir: join(fx.dir, "out1"),
			}),
		).rejects.toThrow("Could not pack");
		expect(await fx.npmCiCalls()).toBe(1);
		expect(await Bun.file(join(fx.cacheDir, "pi")).exists()).toBe(false);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: a gzip failure propagates and the failed artifact is not cached.
test("a gzip failure propagates and is not cached", async () => {
	const fx = await makeCacheFixture();
	try {
		await fx.failGzip();
		await expect(
			buildPiNpmArtifact({
				version: PINNED_PI.version,
				installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
				npm: fx.npm,
				cacheDir: fx.cacheDir,
				outDir: join(fx.dir, "out1"),
			}),
		).rejects.toThrow("Could not gzip");
		expect(await fx.npmCiCalls()).toBe(1);
		expect(await Bun.file(join(fx.cacheDir, "pi")).exists()).toBe(false);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: a failure writing the distribution output propagates and nothing is cached.
test("a distribution write failure propagates and is not cached", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-bun-write-fail-"));
	const outDir = join(dir, "out");
	const server = Bun.serve({
		port: 0,
		fetch() {
			return new Response("fixture bun tarball bytes");
		},
	});
	try {
		await mkdir(outDir, { recursive: true });
		await chmod(outDir, 0o500);
		const cacheDir = join(dir, "cache");
		await expect(
			buildBunArtifact({ registryBaseUrl: `http://127.0.0.1:${server.port}`, cacheDir, outDir }),
		).rejects.toThrow();
		expect(await Bun.file(join(cacheDir, "bun")).exists()).toBe(false);
	} finally {
		await chmod(outDir, 0o700);
		server.stop(true);
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);

// BW-1: an overlay that is missing, invalid JSON, or the wrong version regenerates Pi, then hits.
test("an overlay that is missing, invalid, or the wrong version regenerates Pi", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);
		const entries = await readdir(join(fx.cacheDir, "pi"));
		const metadataPath = join(fx.cacheDir, "pi", entries[0], "cache-metadata.json");
		const readMetadata = async () => JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;

		const missing = await readMetadata();
		delete missing.overlayPackageJson;
		delete missing.overlaySha256;
		await writeFile(metadataPath, JSON.stringify(missing));
		const missingBuild = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") }));
		expect(await fx.npmCiCalls()).toBe(2);
		expect(missingBuild.warnings.some((line) => line.includes("invalid overlay package.json"))).toBe(true);

		const invalid = await readMetadata();
		invalid.overlayPackageJson = "{not json";
		invalid.overlaySha256 = sha256Hex("{not json");
		await writeFile(metadataPath, JSON.stringify(invalid));
		const invalidBuild = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") }));
		expect(await fx.npmCiCalls()).toBe(3);
		expect(invalidBuild.warnings.some((line) => line.includes("invalid overlay package.json"))).toBe(true);

		const wrongVersion = await readMetadata();
		const text = `${JSON.stringify({ name: NPM_PACKAGE_NAME, version: "0.0.1" })}\n`;
		wrongVersion.overlayPackageJson = text;
		wrongVersion.overlaySha256 = sha256Hex(text);
		await writeFile(metadataPath, JSON.stringify(wrongVersion));
		const wrongVersionBuild = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out4") }));
		expect(await fx.npmCiCalls()).toBe(4);
		expect(wrongVersionBuild.warnings.some((line) => line.includes("invalid overlay package.json"))).toBe(true);

		// The repaired entry is reused next time, with no warning.
		const repaired = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out5") }));
		expect(await fx.npmCiCalls()).toBe(4);
		expect(repaired.warnings).toEqual([]);
	} finally {
		await fx.close();
	}
}, 30_000);

// BW-1: an artifact whose recorded size is wrong is regenerated, then hits.
test("a cached artifact whose recorded size is wrong is regenerated", async () => {
	const fx = await makeCacheFixture();
	try {
		const base = {
			version: PINNED_PI.version,
			installerBaseUrl: `http://127.0.0.1:${fx.server.port}`,
			npm: fx.npm,
			cacheDir: fx.cacheDir,
		};
		await buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out1") });
		expect(await fx.npmCiCalls()).toBe(1);
		const entries = await readdir(join(fx.cacheDir, "pi"));
		const metadataPath = join(fx.cacheDir, "pi", entries[0], "cache-metadata.json");
		const metadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
		metadata.size = (metadata.size as number) + 1;
		await writeFile(metadataPath, JSON.stringify(metadata));
		const wrongSize = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out2") }));
		expect(await fx.npmCiCalls()).toBe(2);
		expect(wrongSize.warnings.some((line) => line.includes("ignoring corrupt cache asset"))).toBe(true);

		const repaired = await captureWarnings(() => buildPiNpmArtifact({ ...base, outDir: join(fx.dir, "out3") }));
		expect(await fx.npmCiCalls()).toBe(2);
		expect(repaired.warnings).toEqual([]);
	} finally {
		await fx.close();
	}
}, 30_000);
