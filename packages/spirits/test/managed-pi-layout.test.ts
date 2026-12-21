import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	managedBunfigPath,
	managedBunPath,
	managedCurrentPath,
	managedPiDir,
	managedPiExecutable,
	managedReleasesDir,
	managedSetDir,
	managedTempDir,
	prepareManagedRoot,
	readCurrentSet,
	switchCurrent,
} from "../src/managed-pi/layout.ts";
import { managedSetId, PINNED_PI } from "../src/constants.ts";

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function root(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "spirits-managed-layout-"));
	dirs.push(dir);
	return dir;
}

test("current switches atomically", async () => {
	const dir = await root();
	await prepareManagedRoot(dir);
	await mkdir(managedSetDir(dir, "set-a"), { recursive: true });
	await mkdir(managedSetDir(dir, "set-b"), { recursive: true });
	await switchCurrent(dir, "set-a");
	expect(await readCurrentSet(dir)).toBe("set-a");
	await switchCurrent(dir, "set-b");
	expect(await readCurrentSet(dir)).toBe("set-b");
	expect(await stat(managedCurrentPath(dir))).toBeDefined();
});

test("failed switch keeps the previous set", async () => {
	const dir = await root();
	await prepareManagedRoot(dir);
	await mkdir(managedSetDir(dir, "set-a"), { recursive: true });
	await switchCurrent(dir, "set-a");
	await expect(switchCurrent(dir, "missing-set")).rejects.toThrow();
	expect(await readCurrentSet(dir)).toBe("set-a");
});

test("the bundled Bun lives at the set root", () => {
	expect(managedBunPath("/managed", "pi-1.10.0")).toBe(join(managedSetDir("/managed", "pi-1.10.0"), "bun"));
});

test("the set this build installs is the npm set, and its paths live under it", () => {
	// The compiled-binary set id was `pi-<version>`; the npm set is a different directory, so a set
	// another release installed is never reused (design D5).
	const setId = managedSetId();
	expect(setId).toBe(`pi-npm-${PINNED_PI.version}`);
	expect(setId).not.toBe(`pi-${PINNED_PI.version}`);
	const set = join(managedReleasesDir("/managed"), setId);
	expect(managedSetDir("/managed", setId)).toBe(set);
	expect(managedPiDir("/managed", setId)).toBe(
		join(set, "pi", "node_modules", "@earendil-works", "pi-coding-agent"),
	);
	expect(managedPiExecutable("/managed", setId)).toBe(
		join(set, "pi", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle", "cli.js"),
	);
	expect(managedBunfigPath("/managed", setId)).toBe(join(set, "bunfig.toml"));
});

test("temporary directory stays inside the managed root", async () => {
	const dir = await root();
	await prepareManagedRoot(dir);
	await mkdir(managedTempDir(dir), { recursive: true });
	const entries = await readdir(dir);
	expect(entries.some((entry) => entry.startsWith(".spirits-tmp-"))).toBe(true);
	expect(managedReleasesDir(dir).startsWith(dir)).toBe(true);
});
