import { afterAll, expect, test } from "bun:test";
import { runBootstrapHelper } from "../bin/bootstrap-helper.ts";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MANAGED_PI_EXTENSION_ASSET_NAME } from "../src/constants.ts";
import { MANAGED_CELL_BUN_ENV } from "../src/managed-pi/environment.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { launchManagedPi } from "../src/managed-pi/launch.ts";
import { managedBunPath, managedExtensionPath, managedInstalledStatePath, managedPiExecutable, readCurrentSet } from "../src/managed-pi/layout.ts";
import { repairManagedSet } from "../src/managed-pi/repair.ts";
import { installManagedSetFromRelease } from "../src/managed-pi/release-assets.ts";
import { verifyManagedSet } from "../src/managed-pi/verify.ts";
import { cleanupManagedFixture, directoryExists, makeManagedFixture, PI_SCRIPT, stripBunFromInstalledSet, type ManagedFixture } from "./managed-pi-fixtures.ts";
import { makeReleaseFixture, stopManagedReleaseFixtures } from "./managed-pi-release-fixtures.ts";

const fixtures: ManagedFixture[] = [];
afterAll(async () => {
	for (const fixture of fixtures) await cleanupManagedFixture(fixture);
	await stopManagedReleaseFixtures();
});

test("repair does not create the managed agent directory", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedExtensionPath(value.root, value.manifest.setId));
	const result = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(result.exitCode).toBe(0);
	expect(await directoryExists(join(value.root, "agent"))).toBe(false);
	expect(await directoryExists(join(value.work, ".spirits", "agent"))).toBe(false);
});

test("repair restores a missing extension bundle", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedExtensionPath(value.root, value.manifest.setId));
	await expect(stat(managedExtensionPath(value.root, value.manifest.setId))).rejects.toThrow();
	const result = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(result.exitCode).toBe(0);
	expect(await readFile(managedExtensionPath(value.root, value.manifest.setId), "utf8")).toContain("export default");
	expect(await readCurrentSet(value.root)).toBe(value.manifest.setId);
});

test("repair restores a missing bundled Bun", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedBunPath(value.root, value.manifest.setId));
	const result = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(result.exitCode).toBe(0);
	const bunPath = managedBunPath(value.root, value.manifest.setId);
	expect(await readFile(bunPath, "utf8")).toBe(value.bunScript);
	expect(((await stat(bunPath)).mode & 0o111) !== 0).toBe(true);
	const verified = await verifyManagedSet(value.root, value.manifest.setId);
	expect(verified.bunExecutable).toBe(bunPath);
	expect(await readCurrentSet(value.root)).toBe(value.manifest.setId);
});

test("repair restores a missing npm entry point", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	const cli = managedPiExecutable(value.root, value.manifest.setId);
	await rm(cli);
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow();
	const result = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(result.exitCode).toBe(0);
	expect(await readFile(cli, "utf8")).toBe(PI_SCRIPT);
	const verified = await verifyManagedSet(value.root, value.manifest.setId);
	expect(verified.piExecutable).toBe(cli);
	expect(await readCurrentSet(value.root)).toBe(value.manifest.setId);
});

test("repair keeps a stored legacy manifest without a Bun runtime", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await stripBunFromInstalledSet(value.root, value.manifest.setId);
	const result = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(result.exitCode).toBe(0);
	await expect(stat(managedBunPath(value.root, value.manifest.setId))).rejects.toThrow();
	const state = JSON.parse(
		await readFile(managedInstalledStatePath(value.root, value.manifest.setId), "utf8"),
	) as Record<string, unknown>;
	expect(state.bunSha256).toBeUndefined();
	// A set without the recorded runtime is not the set this build installs, so launch refuses it
	// with the explicit-update hint (design D6).
	await expect(verifyManagedSet(value.root, value.manifest.setId)).rejects.toThrow("no recorded Bun runtime");
	// The stored manifest names no runtime, so only the original install ever fetched the tarball.
	expect(value.requests.filter((path) => path === "/bun.tgz")).toHaveLength(1);
});

test("repair の後の managed 起動は子環境の変数が <set>/bun を指す", async () => {
	// The observation chunk 2 left open: a repaired set is launched with its restored runtime named
	// for the tsrepl cell child, through the same verified read every other launch route uses.
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedBunPath(value.root, value.manifest.setId));
	const repaired = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(repaired.exitCode).toBe(0);
	let childEnv: Record<string, string | undefined> | undefined;
	const launch = await launchManagedPi({
		root: value.root,
		args: ["--version"],
		env: {},
		home: value.work,
		spawn: async (spawned) => {
			childEnv = spawned.env;
			return 0;
		},
		io: { out: () => {}, err: () => {} },
	});
	expect(launch).toEqual({ exitCode: 0, launched: true });
	expect(childEnv?.[MANAGED_CELL_BUN_ENV]).toBe(managedBunPath(value.root, value.manifest.setId));
});

test("repair した旧形式の set の起動は明示更新の案内で止まる", async () => {
	// D6 end to end: a repaired legacy set is not the set this build installs, so the launch refuses
	// it with the update hint and never spawns the host on the launcher's own Bun.
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await stripBunFromInstalledSet(value.root, value.manifest.setId);
	const repaired = await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	expect(repaired.exitCode).toBe(0);
	let spawned = false;
	const errors: string[] = [];
	const launch = await launchManagedPi({
		root: value.root,
		args: ["--version"],
		env: { [MANAGED_CELL_BUN_ENV]: "/elsewhere/bun" },
		home: value.work,
		spawn: async () => {
			spawned = true;
			return 0;
		},
		io: { out: () => {}, err: (line) => errors.push(line) },
	});
	expect(launch).toEqual({ exitCode: 1, launched: false });
	expect(spawned).toBe(false);
	expect(errors.join("\n")).toContain("managed-pi update");
});

test("repair keeps the pi version", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await repairManagedSet({ root: value.root, setId: value.manifest.setId, fetch, timeoutMs: 2000 });
	const manifest = JSON.parse(
		await readFile(join(value.root, "releases", value.manifest.setId, "manifest.json"), "utf8"),
	);
	// Independent expectation: the set a repair rewrites still names the pinned host version (1.10.0).
	expect(manifest.pi.version).toBe("1.10.0");
});

test("repair restores a set whose release manifest named assets relatively", async () => {
	// The shape a real release ships (scripts/build-managed-pi-inputs.ts writes the extension URL
	// as the bare asset name). Repair only has the stored manifest, so the stored URLs must have
	// been resolved against the release the set came from at install time.
	const release = await makeReleaseFixture({ relativeExtensionUrl: true });
	const result = await installManagedSetFromRelease({
		root: release.root,
		tag: "spirits-v0.1.0",
		env: { SPIRITS_RELEASE_BASE_URL: release.baseUrl },
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	expect(result.exitCode).toBe(0);

	// The stored manifest keeps absolute URLs, so repair needs no release base URL of its own.
	const stored = JSON.parse(
		await readFile(join(release.root, "releases", release.manifest.setId, "manifest.json"), "utf8"),
	);
	expect(stored.extension.artifact.url).toBe(
		`${release.baseUrl}/betiz0/spirits/releases/download/spirits-v0.1.0/${MANAGED_PI_EXTENSION_ASSET_NAME}`,
	);
	expect(stored.pi.artifact.url).toBe(`${release.baseUrl}/pi.tar.gz`);

	// Tamper with the whole set the release shipped, then repair it back.
	await rm(managedExtensionPath(release.root, release.manifest.setId));
	await writeFile(managedPiExecutable(release.root, release.manifest.setId), "tampered\n");
	const repaired = await repairManagedSet({
		root: release.root,
		setId: release.manifest.setId,
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	expect(repaired.exitCode).toBe(0);
	expect(await readFile(managedExtensionPath(release.root, release.manifest.setId), "utf8")).toContain(
		"export default",
	);
	expect(await readCurrentSet(release.root)).toBe(release.manifest.setId);
});

test("Bootstrap repair handles exact repair and refuses extra arguments", async () => {
	const value = await makeManagedFixture();
	fixtures.push(value);
	await installManagedSet({ root: value.root, manifest: value.manifest, fetch, timeoutMs: 2000 });
	await rm(managedBunPath(value.root, value.manifest.setId));
	const repaired = await runBootstrapHelper({
		argv: ["managed-pi", "repair"],
		root: value.root,
		env: {},
		fetch,
		io: { out: () => {}, err: () => {} },
	});
	expect(repaired).toBe(0);
	expect(await readFile(managedBunPath(value.root, value.manifest.setId), "utf8")).toBe(value.bunScript);
	expect(await directoryExists(join(value.root, "agent"))).toBe(false);
	expect(await directoryExists(join(value.work, ".spirits", "agent"))).toBe(false);

	const requestsBefore = value.requests.length;
	const refused = await runBootstrapHelper({
		argv: ["managed-pi", "repair", "extra"],
		root: value.root,
		env: {},
		fetch,
		io: { out: () => {}, err: () => {} },
	});
	expect(refused).toBe(1);
	expect(value.requests.length).toBe(requestsBefore);
});
