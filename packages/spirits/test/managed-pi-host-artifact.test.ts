import { expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, readlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MANAGED_PI_PI_ASSET_NAME, PINNED_PI } from "../src/constants.ts";
import { sha256Hex } from "../src/managed-pi/overlay.ts";
import { buildPiNpmArtifact } from "../../../scripts/build-managed-pi-inputs.ts";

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
			cmd: ["tar", "--full-time", "-tvzf", artifact.tarballPath],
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
