import { afterAll, expect, test } from "bun:test";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { launchManagedPi } from "../src/managed-pi/launch.ts";
import { managedBunfigPath, managedBunPath, managedCurrentPath, managedExtensionPath, managedPiDir, managedPiExecutable, managedPiTreeDir, managedReleasesDir, managedSetDir, readCurrentSet } from "../src/managed-pi/layout.ts";
import { verifyManagedSet } from "../src/managed-pi/verify.ts";
import type { FetchLike } from "../src/update/types.ts";
import { stageFixtureBundle } from "../../../scripts/managed-pi-compat/fixture-bundle.ts";
import { cleanupManagedFixture, directoryExists, makeManagedFixture, NPM_PACKAGE_NAME, OFFICIAL_PACKAGE, PI_SCRIPT, stripBunFromInstalledSet, type ManagedFixture } from "./managed-pi-fixtures.ts";

const fixtures: ManagedFixture[] = [];
afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
});

async function fixture(options: { setId?: string; extensionBody?: string } = {}): Promise<ManagedFixture> {
	const value = await makeManagedFixture(options);
	fixtures.push(value);
	return value;
}

test("install does not create the managed agent directory", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	expect(await directoryExists(join(value.root, "agent"))).toBe(false);
	expect(await directoryExists(join(value.work, ".spirits", "agent"))).toBe(false);
});

test("install places a verified set", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	expect(await readCurrentSet(value.root)).toBe(value.manifest.setId);
	expect(await readFile(managedExtensionPath(value.root, value.manifest.setId), "utf8")).toBe(
		"export default function () {}\n",
	);
	expect(JSON.parse(await readFile(join(managedPiDir(value.root, value.manifest.setId), "package.json"), "utf8")).piConfig.name).toBe(
		"spirits",
	);
	expect(await stat(managedCurrentPath(value.root))).toBeDefined();
});

test("install places the bundled Bun executable", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const bunPath = managedBunPath(value.root, value.manifest.setId);
	// The fixture packed the executable non-executable, so the mode here can only be install's chmod.
	expect(await readFile(bunPath, "utf8")).toBe(value.bunScript);
	expect(((await stat(bunPath)).mode & 0o111) !== 0).toBe(true);
	const verified = await verifyManagedSet(value.root, value.manifest.setId);
	expect(verified.bunExecutable).toBe(bunPath);
});

test("install fetches the Bun tarball from the manifest, never the npm registry", async () => {
	const value = await fixture();
	const urls: string[] = [];
	const recordingFetch: FetchLike = async (input, init) => {
		urls.push(input);
		return await fetch(input, init);
	};
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch: recordingFetch, timeoutMs: 2000 });
	expect(urls.some((url) => url.includes("registry.npmjs.org"))).toBe(false);
	expect(urls.some((url) => url === `${value.baseUrl}/bun.tgz`)).toBe(true);
});

test("install places the npm entry point and an empty Bun config", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const cli = managedPiExecutable(value.root, value.manifest.setId);
	// The fixture packed the entry point non-executable, so the mode here can only be install's chmod.
	expect(await readFile(cli, "utf8")).toBe(PI_SCRIPT);
	expect(((await stat(cli)).mode & 0o111) !== 0).toBe(true);
	expect(await readFile(managedBunfigPath(value.root, value.manifest.setId), "utf8")).toBe("");
});

test("re-install with a changed Bun checksum keeps the installed set", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const bunPath = managedBunPath(value.root, value.manifest.setId);
	const before = await readFile(bunPath, "utf8");
	const currentSet = await readCurrentSet(value.root);
	const manifest = {
		...value.manifest,
		bun: { ...value.manifest.bun, artifact: { ...value.manifest.bun.artifact, sha256: "0".repeat(64) } },
	};
	// The release's `.sha256` sidecar still names the real digest, so the manifest change is caught
	// before the tarball is fetched (design D1).
	await expect(installManagedSet({ root: value.root, manifest, fetch, timeoutMs: 2000 })).rejects.toThrow(
		"Checksum sidecar mismatch",
	);
	expect(await readFile(bunPath, "utf8")).toBe(before);
	expect(await readCurrentSet(value.root)).toBe(currentSet);
});

test("verification detects a missing or modified Bun config", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const bunfig = managedBunfigPath(value.root, value.manifest.setId);
	await rm(bunfig);
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("Bun config file");
	await writeFile(bunfig, "[install]\nregistry = \"https://example.invalid\"\n");
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("Bun config file");
});

test("verification detects a removed npm tree", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedPiDir(value.root, value.manifest.setId), { recursive: true });
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow();
});

test("verification detects a missing bundled Bun", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedBunPath(value.root, value.manifest.setId));
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("managed Bun executable");
});

test("verification detects a modified bundled Bun", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await writeFile(managedBunPath(value.root, value.manifest.setId), "tampered\n");
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("managed Bun executable");
});

test("a set without the recorded Bun runtime is refused", async () => {
	// The npm tree always ships a runtime, so a set whose state records none is not the set this
	// build installs: launch refuses it with the explicit-update hint (design D6).
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await stripBunFromInstalledSet(value.root, value.manifest.setId);
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("no recorded Bun runtime");
	const requestsBefore = value.requests.length;
	let spawned = false;
	const errors: string[] = [];
	const result = await launchManagedPi({
		root: value.root,
		args: ["--version"],
		env: {},
		home: value.work,
		spawn: async () => {
			spawned = true;
			return 0;
		},
		io: { out: () => {}, err: (line) => errors.push(line) },
	});
	expect(result).toEqual({ exitCode: 1, launched: false });
	expect(spawned).toBe(false);
	expect(errors.join("\n")).toContain("managed-pi update");
	expect(value.requests.length).toBe(requestsBefore);
});

test("the compatibility fixture staging carries the installed Bun into the staged set", async () => {
	const value = await fixture();
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const bundle = join(value.work, "staged-extension.js");
	await writeFile(bundle, "export default function staged() {}\n");
	const staged = await stageFixtureBundle({
		artifactRoot: value.root,
		setId: value.manifest.setId,
		bundle,
		workRoot: join(value.work, "compat-work"),
	});
	const stagedSet = join(value.work, "compat-work", "managed-set");
	const stagedBun = managedBunPath(stagedSet, value.manifest.setId);
	expect(staged.set.bunExecutable).toBe(stagedBun);
	expect(await readFile(stagedBun, "utf8")).toBe(value.bunScript);
	// The whole Pi tree travels: the host resolves its dependencies from `pi/node_modules/`, so a
	// staged set that carried only the package root would not launch (design D2).
	const stagedTree = managedPiTreeDir(stagedSet, value.manifest.setId);
	expect(await readFile(join(stagedTree, "package.json"), "utf8")).toBe(OFFICIAL_PACKAGE);
	expect(await readFile(join(stagedTree, "pi"), "utf8")).toBe(PI_SCRIPT);
	expect(await readFile(join(stagedTree, "node_modules", NPM_PACKAGE_NAME, "dist", "bundle", "cli.js"), "utf8")).toBe(
		PI_SCRIPT,
	);
});

test("install checksum failure leaves no new set", async () => {
	const value = await fixture();
	const manifest = {
		...value.manifest,
		extension: { ...value.manifest.extension, artifact: { ...value.manifest.extension.artifact, sha256: "0".repeat(64) } },
	};
	await expect(installManagedSet({ root: value.root, manifest, fetch, timeoutMs: 2000 })).rejects.toThrow(
		"Checksum mismatch",
	);
	expect(await readCurrentSet(value.root)).toBeUndefined();
	await expect(stat(managedSetDir(value.root, manifest.setId))).rejects.toThrow();
});

test("install does not touch the default install or agent dirs", async () => {
	const value = await fixture();
	const home = join(value.work, "home");
	const defaultBinary = join(home, ".spirits", "bin", "spirits");
	const agentFile = join(home, ".spirits", "agent", "settings.json");
	await mkdir(join(home, ".spirits", "bin"), { recursive: true });
	await mkdir(join(home, ".spirits", "agent"), { recursive: true });
	await writeFile(defaultBinary, "default binary");
	await writeFile(agentFile, "{}");
	const root = join(home, ".spirits", "managed-pi");
	await installManagedSet({ root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	expect(await readFile(defaultBinary, "utf8")).toBe("default binary");
	expect(await readFile(agentFile, "utf8")).toBe("{}");
	expect(await readCurrentSet(root)).toBe(value.manifest.setId);
	expect(managedReleasesDir(root).startsWith(root)).toBe(true);
});
