import { afterAll, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	commitReleaseDir,
	managedBunfigPath,
	managedBunPath,
	managedCurrentPath,
	managedExtensionPath,
	managedManifestPath,
	managedPiDir,
	managedPiExecutable,
	managedReleasesDir,
	managedSetDir,
	managedTempDir,
	prepareManagedRoot,
	readCurrentSet,
	switchCurrent,
} from "../src/managed-pi/layout.ts";
import { installManagedSet } from "../src/managed-pi/install.ts";
import { launchManagedPi } from "../src/managed-pi/launch.ts";
import { verifyManagedSet } from "../src/managed-pi/verify.ts";
import { managedSetId, PINNED_PI } from "../src/constants.ts";
import { stripBunFromInstalledSet } from "./managed-pi-fixtures.ts";
import { makeReleaseFixture, stopManagedReleaseFixtures } from "./managed-pi-release-fixtures.ts";

const CROSS_DEVICE_CHILD = join(import.meta.dir, "fixtures", "managed-pi-cross-device-child.ts");

const dirs: string[] = [];

afterAll(async () => {
	for (const dir of dirs) await rm(dir, { recursive: true, force: true });
	await stopManagedReleaseFixtures();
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

interface ChildResult {
	exitCode: number;
	error?: string;
	errorCode?: string;
	out: string[];
	err: string[];
	spawnCommand?: string[];
	rmCalls: string[];
}

interface ChildRun {
	status: number;
	result: ChildResult;
}

/**
 * Run one scenario in an isolated child process.
 *
 * The child replaces `rename`, `rm`, and `cp` from `node:fs/promises` with `mock.module` before the
 * production modules are imported, so the production API keeps no injection seam (design D4). The
 * parent awaits the child (not `spawnSync`) because the entry scenarios fetch from the fixture server
 * this process serves.
 */
async function runChild(config: Record<string, unknown>): Promise<ChildRun> {
	const dir = await root();
	const configPath = join(dir, "config.json");
	await writeFile(configPath, JSON.stringify(config));
	const child = Bun.spawn([process.execPath, CROSS_DEVICE_CHILD], {
		env: { ...process.env, SPIRITS_XDEV_CONFIG: configPath },
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdout, stderr] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
	]);
	const status = await child.exited;
	const line = stdout.trim().split("\n").filter((value) => value.length > 0).at(-1);
	if (line === undefined) {
		throw new Error(`the cross-device child produced no result (exit ${status}): ${stderr}`);
	}
	return { status, result: JSON.parse(line) as ChildResult };
}

/** A simple old set and the prepared directory a direct `commitReleaseDir` call places. */
async function makeCommitFixture(options: { current?: boolean } = {}): Promise<{
	dir: string;
	setId: string;
	target: string;
	prepared: string;
}> {
	const dir = await root();
	const setId = "pi-npm-test";
	const target = managedSetDir(dir, setId);
	await mkdir(target, { recursive: true });
	await writeFile(join(target, "marker.txt"), "old\n");
	await writeFile(join(target, "extra.txt"), "extra\n");
	const prepared = managedTempDir(dir);
	await mkdir(prepared, { recursive: true });
	await writeFile(join(prepared, "marker.txt"), "new\n");
	if (options.current !== false) {
		await switchCurrent(dir, setId);
	}
	return { dir, setId, target, prepared };
}

async function readMarker(target: string): Promise<string> {
	return await readFile(join(target, "marker.txt"), "utf8");
}

test("旧セットが無い場合のコミット", async () => {
	const dir = await root();
	await prepareManagedRoot(dir);
	const setId = "pi-npm-test";
	const prepared = managedTempDir(dir);
	await mkdir(prepared, { recursive: true });
	await writeFile(join(prepared, "marker.txt"), "new\n");
	await commitReleaseDir(dir, setId, prepared);
	expect(await readMarker(managedSetDir(dir, setId))).toBe("new\n");
});

test("クロスデバイスでの再導入は旧セットを置き換える", async () => {
	const fixture = await makeCommitFixture();
	const run = await runChild({
		scenario: "commit",
		root: fixture.dir,
		setId: fixture.setId,
		preparedDir: fixture.prepared,
		failRenameFromTarget: true,
	});
	expect(run.result.error).toBeUndefined();
	expect(await readCurrentSet(fixture.dir)).toBe(fixture.setId);
	// The link is read through `current`, the way a launch reads the set.
	expect(await readFile(join(managedCurrentPath(fixture.dir), "marker.txt"), "utf8")).toBe("new\n");
	await expect(readFile(join(fixture.target, "extra.txt"), "utf8")).rejects.toThrow();
	expect((await readdir(fixture.dir)).filter((entry) => entry.startsWith(".previous-"))).toEqual([]);
});

test("配置失敗時は旧セットを復元する", async () => {
	const fixture = await makeCommitFixture();
	const run = await runChild({
		scenario: "commit",
		root: fixture.dir,
		setId: fixture.setId,
		preparedDir: fixture.prepared,
		failRenameFromTarget: true,
		failRenameFromTemp: true,
	});
	expect(run.result.errorCode).toBe("EIO");
	expect(run.result.error).toBe("placement failed");
	expect(await readMarker(fixture.target)).toBe("old\n");
	expect(await readFile(join(managedCurrentPath(fixture.dir), "marker.txt"), "utf8")).toBe("old\n");
});

test("`releases/` がリンクの場合外を削除しない", async () => {
	const dir = await root();
	const external = join(dir, "external");
	const setId = "pi-npm-test";
	await mkdir(join(external, setId), { recursive: true });
	await writeFile(join(external, setId, "keep.txt"), "external-set\n");
	await mkdir(dir, { recursive: true });
	await symlink(external, managedReleasesDir(dir));
	const prepared = managedTempDir(dir);
	await mkdir(prepared, { recursive: true });
	await writeFile(join(prepared, "marker.txt"), "new\n");
	const run = await runChild({
		scenario: "commit",
		root: dir,
		setId,
		preparedDir: prepared,
		failRenameFromTarget: true,
	});
	expect(run.result.errorCode).toBe("EXDEV");
	expect(await readFile(join(external, setId, "keep.txt"), "utf8")).toBe("external-set\n");
});

test("target がシンボリックリンクまたは通常ファイルの場合に変更しない", async () => {
	for (const kind of ["symlink", "file"] as const) {
		const dir = await root();
		const setId = "pi-npm-test";
		const target = managedSetDir(dir, setId);
		await mkdir(managedReleasesDir(dir), { recursive: true });
		const external = join(dir, "external");
		await mkdir(external, { recursive: true });
		await writeFile(join(external, "keep.txt"), "external\n");
		if (kind === "symlink") await symlink(external, target);
		else await writeFile(target, "plain file\n");
		const prepared = managedTempDir(dir);
		await mkdir(prepared, { recursive: true });
		await writeFile(join(prepared, "marker.txt"), "new\n");
		const run = await runChild({
			scenario: "commit",
			root: dir,
			setId,
			preparedDir: prepared,
			failRenameFromTarget: true,
		});
		expect(run.result.errorCode).toBe("EXDEV");
		const stats = await lstat(target);
		expect(stats.isSymbolicLink() || stats.isFile()).toBe(true);
		if (kind === "symlink") {
			expect(await readFile(join(external, "keep.txt"), "utf8")).toBe("external\n");
		} else {
			expect(await readFile(target, "utf8")).toBe("plain file\n");
		}
	}
});

test("コピー失敗時は旧セットを削除しない", async () => {
	const fixture = await makeCommitFixture();
	const run = await runChild({
		scenario: "commit",
		root: fixture.dir,
		setId: fixture.setId,
		preparedDir: fixture.prepared,
		failRenameFromTarget: true,
		failCopyFromTarget: true,
	});
	// The retreat reason is reported, not the copy failure.
	expect(run.result.errorCode).toBe("EXDEV");
	expect(run.result.error).toBe("cross-device link");
	expect(await readMarker(fixture.target)).toBe("old\n");
	expect(run.result.rmCalls.filter((path) => path === fixture.target)).toEqual([]);
});

test("不在以外の退避失敗を握り潰さない", async () => {
	const fixture = await makeCommitFixture();
	const run = await runChild({
		scenario: "commit",
		root: fixture.dir,
		setId: fixture.setId,
		preparedDir: fixture.prepared,
		failRenameFromTarget: true,
		failRmTarget: true,
	});
	// The delete failure is not what reaches the user: the retreat reason is, and it is not ENOTEMPTY.
	expect(run.result.errorCode).toBe("EXDEV");
	expect(run.result.error).toBe("cross-device link");
	expect(await readMarker(fixture.target)).toBe("old\n");
});

test("削除途中の失敗で旧状態が復元される", async () => {
	const fixture = await makeCommitFixture();
	const run = await runChild({
		scenario: "commit",
		root: fixture.dir,
		setId: fixture.setId,
		preparedDir: fixture.prepared,
		failRenameFromTarget: true,
		failRmTarget: true,
		partialDeleteFile: "marker.txt",
	});
	expect(run.result.errorCode).toBe("EXDEV");
	// The deleted marker is restored from the copy, so the old set is whole again.
	expect(await readMarker(fixture.target)).toBe("old\n");
	expect(await readFile(join(fixture.target, "extra.txt"), "utf8")).toBe("extra\n");
});

interface EntryFixture {
	release: Awaited<ReturnType<typeof makeReleaseFixture>>;
	setId: string;
	target: string;
}

async function makeEntryFixture(options: { legacy?: boolean } = {}): Promise<EntryFixture> {
	const release = await makeReleaseFixture();
	await installManagedSet({
		root: release.root,
		manifest: release.manifest,
		fetch,
		timeoutMs: 5000,
		io: { out: () => {}, err: () => {} },
	});
	const setId = release.manifest.setId;
	if (options.legacy === true) await stripBunFromInstalledSet(release.root, setId);
	const target = managedSetDir(release.root, setId);
	await writeFile(join(target, "old-marker.txt"), "old\n");
	return { release, setId, target };
}

function runEntry(
	entry: "install" | "update" | "repair" | "default",
	fixture: EntryFixture,
	extra: Record<string, unknown> = {},
): Promise<ChildRun> {
	return runChild({
		scenario: "entry",
		entry,
		root: fixture.release.root,
		setId: fixture.setId,
		manifestUrl: `${fixture.release.baseUrl}/spirits-managed-pi-manifest.json`,
		releaseBaseUrl: fixture.release.baseUrl,
		home: fixture.release.home,
		version: "0.1.0",
		...extra,
	});
}

async function expectNewSet(fixture: EntryFixture): Promise<void> {
	expect(await readCurrentSet(fixture.release.root)).toBe(fixture.setId);
	expect(await readFile(join(managedCurrentPath(fixture.release.root), "manifest.json"), "utf8")).toContain(
		fixture.setId,
	);
	await expect(readFile(join(fixture.target, "old-marker.txt"), "utf8")).rejects.toThrow();
}

test("update はクロスデバイスでも同じ set id を置き換える", async () => {
	const fixture = await makeEntryFixture();
	const run = await runEntry("update", fixture, { failRenameFromTarget: true });
	expect(run.result.exitCode).toBe(0);
	await expectNewSet(fixture);
});

test("repair は保存済み manifest の同じ set id をクロスデバイスで置き換える", async () => {
	const fixture = await makeEntryFixture();
	const run = await runEntry("repair", fixture, { failRenameFromTarget: true });
	expect(run.result.exitCode).toBe(0);
	await expectNewSet(fixture);
});

test("明示 install は既存の同じ set id をクロスデバイスで置き換える", async () => {
	const fixture = await makeEntryFixture();
	const run = await runEntry("install", fixture, { failRenameFromTarget: true });
	expect(run.result.exitCode).toBe(0);
	await expectNewSet(fixture);
});

test("既定経路の自動再導入は同じ set id の旧形式をクロスデバイスで新しいセットに置き換え、新しいセットで起動を続ける", async () => {
	const fixture = await makeEntryFixture({ legacy: true });
	const run = await runEntry("default", fixture, { failRenameFromTarget: true });
	expect(run.result.exitCode).toBe(0);
	await expectNewSet(fixture);
	// The launch continued on the set that was just installed, through its own runtime.
	expect(run.result.spawnCommand?.[0]).toBe(join(fixture.target, "bun"));
});

test("自動再導入は host の終了コードをそのまま返す", async () => {
	const fixture = await makeEntryFixture({ legacy: true });
	const run = await runEntry("default", fixture, { failRenameFromTarget: true, hostExitCode: 3 });
	expect(run.result.exitCode).toBe(3);
	await expectNewSet(fixture);
});

const EXPLICIT_ENTRIES = ["update", "repair", "install"] as const;
const ALL_ENTRIES = [...EXPLICIT_ENTRIES, "default"] as const;

/**
 * The default route only reinstalls a set this build does not install, so a failure has to be
 * injected while it reintroduces the legacy shape. The explicit entries reinstall the current shape
 * over itself.
 */
function isLegacyEntry(entry: (typeof ALL_ENTRIES)[number]): boolean {
	return entry === "default";
}

/** A set the launch route can still verify and start, read the way a launch reads it. */
async function expectLaunchable(fixture: EntryFixture): Promise<void> {
	await verifyManagedSet(fixture.release.root, fixture.setId);
	let spawned: string[] | undefined;
	const launch = await launchManagedPi({
		root: fixture.release.root,
		args: ["--version"],
		env: {},
		home: fixture.release.home,
		spawn: async (request) => {
			spawned = request.command;
			return 0;
		},
		io: { out: () => {}, err: () => {} },
	});
	expect(launch.launched).toBe(true);
	expect(spawned?.[0]).toBe(managedBunPath(fixture.release.root, fixture.setId));
}

test("各入口の配置失敗は旧セットを復元して非ゼロで終了する", async () => {
	for (const entry of ALL_ENTRIES) {
		const fixture = await makeEntryFixture({ legacy: isLegacyEntry(entry) });
		const run = await runEntry(entry, fixture, { failRenameFromTarget: true, failRenameFromTemp: true });
		expect(run.result.exitCode).toBe(1);
		expect(run.result.err.join("\n")).toContain("placement failed");
		expect(await readFile(join(fixture.target, "old-marker.txt"), "utf8")).toBe("old\n");
		expect(await readFile(join(managedCurrentPath(fixture.release.root), "old-marker.txt"), "utf8")).toBe("old\n");
		// The default route reports the failure instead of starting a host.
		if (entry === "default") expect(run.result.spawnCommand).toBeUndefined();
	}
});

test("配置失敗後に旧セットは検証できて起動できる", async () => {
	for (const entry of EXPLICIT_ENTRIES) {
		const fixture = await makeEntryFixture();
		await runEntry(entry, fixture, { failRenameFromTarget: true, failRenameFromTemp: true });
		await expectLaunchable(fixture);
	}
});

test("欠落していた repair 対象は配置失敗後に元の欠落状態へ戻る", async () => {
	const fixture = await makeEntryFixture();
	const extensionPath = managedExtensionPath(fixture.release.root, fixture.setId);
	await rm(extensionPath);
	const run = await runEntry("repair", fixture, {
		failRenameFromTarget: true,
		failRenameFromTemp: true,
	});
	expect(run.result.exitCode).toBe(1);
	expect(run.result.err.join("\n")).toContain("placement failed");
	// The restore copies back what the set held before the repair, so the missing bundle stays missing.
	await expect(lstat(extensionPath)).rejects.toThrow();
	expect(await readFile(join(fixture.target, "old-marker.txt"), "utf8")).toBe("old\n");
});

test("各入口の保全失敗は旧セットを削除せず退避の理由を表示する", async () => {
	for (const entry of ALL_ENTRIES) {
		const fixture = await makeEntryFixture({ legacy: isLegacyEntry(entry) });
		const run = await runEntry(entry, fixture, {
			failRenameFromTarget: true,
			failCopyFromTarget: true,
		});
		// The retreat reason is reported, not the copy failure.
		expect(run.result.exitCode).toBe(1);
		expect(run.result.err.join("\n")).toContain("cross-device link");
		expect(await readFile(join(fixture.target, "old-marker.txt"), "utf8")).toBe("old\n");
		expect(run.result.rmCalls.filter((path) => path === fixture.target)).toEqual([]);
		if (entry === "default") expect(run.result.spawnCommand).toBeUndefined();
	}
});

test("各入口の削除失敗 (途中失敗を含む) は旧状態を復元する", async () => {
	for (const entry of ALL_ENTRIES) {
		const fixture = await makeEntryFixture({ legacy: isLegacyEntry(entry) });
		const run = await runEntry(entry, fixture, {
			failRenameFromTarget: true,
			failRmTarget: true,
			partialDeleteFile: "old-marker.txt",
		});
		expect(run.result.exitCode).toBe(1);
		expect(run.result.err.join("\n")).toContain("cross-device link");
		// The deleted marker is restored from the copy, so the old set is whole again.
		expect(await readFile(join(fixture.target, "old-marker.txt"), "utf8")).toBe("old\n");
		if (entry === "default") expect(run.result.spawnCommand).toBeUndefined();
	}
});

test("各入口の切替失敗は配置済みのセットをリンクが解決する", async () => {
	for (const entry of ALL_ENTRIES) {
		const fixture = await makeEntryFixture({ legacy: isLegacyEntry(entry) });
		const run = await runEntry(entry, fixture, { failRenameFromTarget: true, failSwitch: true });
		expect(run.result.exitCode).toBe(1);
		expect(run.result.err.join("\n")).toContain("switch failed");
		// `current` already named this set id, so the link resolves the placed set and is not dangling.
		expect(await readCurrentSet(fixture.release.root)).toBe(fixture.setId);
		expect(await readFile(join(managedCurrentPath(fixture.release.root), "manifest.json"), "utf8")).toContain(
			fixture.setId,
		);
		await expect(
			readFile(join(managedCurrentPath(fixture.release.root), "old-marker.txt"), "utf8"),
		).rejects.toThrow();
		if (entry === "default") expect(run.result.spawnCommand).toBeUndefined();
	}
});

test("旧形式の repair 後も起動拒否は従来どおり", async () => {
	const fixture = await makeEntryFixture({ legacy: true });
	const run = await runEntry("repair", fixture, { failRenameFromTarget: true, failSwitch: true });
	expect(run.result.exitCode).toBe(1);
	expect(run.result.err.join("\n")).toContain("switch failed");
	expect(await readCurrentSet(fixture.release.root)).toBe(fixture.setId);
	// The link resolves the newly placed legacy set, which launch still refuses.
	expect(await readFile(join(managedCurrentPath(fixture.release.root), "manifest.json"), "utf8")).toContain(
		fixture.setId,
	);
	// This launch cannot fetch a replacement, so the refusal is the explicit-update guidance. A launcher
	// that can fetch reintroduces the same id first (see the default-route case above), and
	// `no recorded Bun runtime` is a direct verification error, not this guidance.
	let spawned = false;
	const errors: string[] = [];
	const launch = await launchManagedPi({
		root: fixture.release.root,
		args: ["--version"],
		env: {},
		home: fixture.release.home,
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
