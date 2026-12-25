/**
 * Managed release layout and the atomic `current` switch.
 *
 * Layout:
 *   <managed root>/releases/<set-id>/{pi,bun,bunfig.toml,spirits-extension.js,manifest.json}
 *   <managed root>/current -> releases/<set-id>
 *
 * `pi/` is the npm tree the release builds: `pi/package.json` and `pi/pi` are the two files a
 * launcher built before the npm tree touched, and `pi/node_modules/` is the dependency tree the
 * host runs from (design D1/D2 of `run-pi-from-npm-on-bundled-bun`). `bun` is the bundled runtime
 * the managed route starts the host and the tsrepl cell child on, and `bunfig.toml` is the empty
 * config passed to it with `--config` so the user's project config never reaches the host (design D2).
 *
 * The whole set is prepared in a temporary directory under the managed root and renamed into
 * `releases/`. Only a complete set becomes `current`; a failed update leaves the old link. The
 * rename of a symlink is atomic on Linux, which is the only supported platform.
 */

import { access, cp, lstat, mkdir, readlink, rename, rm, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import {
	MANAGED_PI_CURRENT_LINK_NAME,
	MANAGED_PI_RELEASES_DIR_NAME,
	MANAGED_PI_ROOT_NAME,
	MANAGED_PI_SET_BUN_NAME,
	MANAGED_PI_SET_BUNFIG_NAME,
	MANAGED_PI_SET_EXTENSION_NAME,
	MANAGED_PI_SET_PI_DIR_NAME,
	MANAGED_PI_SET_INSTALLED_STATE_NAME,
	MANAGED_PI_SET_MANIFEST_NAME,
	MANAGED_PI_TEMP_DIR_PREFIX,
	SPIRITS_CONFIG_DIR_NAME,
} from "../constants.ts";
import { cleanStaleTempDirs } from "../update/cleanup.ts";
import {
	hostExecutablePath,
	hostPackageDir,
	OFFICIAL_PI_HOST,
	type HostDescriptor,
} from "./host.ts";

/** Resolve the managed root from a home directory. */
export function managedRoot(home: string = homedir()): string {
	return join(home, SPIRITS_CONFIG_DIR_NAME, MANAGED_PI_ROOT_NAME);
}

/** Releases directory inside a managed root. */
export function managedReleasesDir(root: string): string {
	return join(root, MANAGED_PI_RELEASES_DIR_NAME);
}

/** Directory of one set. */
export function managedSetDir(root: string, setId: string): string {
	return join(managedReleasesDir(root), setId);
}

/** `current` symlink path. */
export function managedCurrentPath(root: string): string {
	return join(root, MANAGED_PI_CURRENT_LINK_NAME);
}

/** Path of the set's Pi tree (`pi/`), which holds the npm tree and the two legacy files. */
export function managedPiTreeDir(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_PI_DIR_NAME);
}

/** Path of the installed host package inside a set. */
export function managedPiDir(root: string, setId: string, host: HostDescriptor = OFFICIAL_PI_HOST): string {
	return hostPackageDir(managedSetDir(root, setId), host);
}

/** Path of the host executable inside a set. */
export function managedPiExecutable(root: string, setId: string, host: HostDescriptor = OFFICIAL_PI_HOST): string {
	return hostExecutablePath(managedSetDir(root, setId), host);
}

/** Path of the extension bundle inside a set. */
export function managedExtensionPath(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_EXTENSION_NAME);
}

/** Path of the bundled Bun executable inside a set. */
export function managedBunPath(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_BUN_NAME);
}

/** Path of the empty Bun config file inside a set, passed to the bundled Bun with `--config`. */
export function managedBunfigPath(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_BUNFIG_NAME);
}

/** Path of the installed manifest inside a set. */
export function managedManifestPath(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_MANIFEST_NAME);
}

/**
 * Command prefix that starts the host of the set `current` selects.
 *
 * The direct-execution guidance for a refused `update` uses this instead of building the command
 * itself, so the runtime and the isolation flags cannot drift from the managed launch (design D3).
 * The paths go through `current`, the same directory the managed launch reads the entry point and
 * the bundle from.
 */
export function managedCurrentLaunchCommand(
	root: string,
	host: HostDescriptor = OFFICIAL_PI_HOST,
): readonly string[] {
	const current = managedCurrentPath(root);
	return host.launchCommand({
		bun: join(current, MANAGED_PI_SET_BUN_NAME),
		bunfig: join(current, MANAGED_PI_SET_BUNFIG_NAME),
		cli: hostExecutablePath(current, host),
	});
}

/** Temporary directory inside the managed root. */
export function managedTempDir(root: string, pid: number = process.pid): string {
	return join(root, `${MANAGED_PI_TEMP_DIR_PREFIX}${pid}`);
}

/** Ensure the managed root exists and remove stale temporary directories. */
export async function prepareManagedRoot(root: string): Promise<void> {
	await mkdir(managedReleasesDir(root), { recursive: true });
	await cleanStaleTempDirs(root);
}

/** Resolve the set id currently selected by `current`, or undefined when absent. */
export async function readCurrentSet(root: string): Promise<string | undefined> {
	try {
		const target = await readlink(managedCurrentPath(root));
		return basename(target);
	} catch {
		return undefined;
	}
}

/** Verify that a string cannot escape the managed root when used as a directory name. */
export function assertSafeSetId(setId: string): void {
	if (!setId || setId.includes("/") || setId.includes("\\") || setId === "." || setId === "..") {
		throw new Error(`Unsafe managed set id: ${setId}`);
	}
}

/** True when the error reports that a path does not exist. */
function isMissingPath(error: unknown): boolean {
	return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

/** True when the path is a directory that is not a symbolic link. */
async function isRealDirectory(path: string): Promise<boolean> {
	try {
		const stats = await lstat(path);
		return stats.isDirectory() && !stats.isSymbolicLink();
	} catch {
		return false;
	}
}

/**
 * Copy the preserved old set back over `target`, then drop the copy.
 *
 * `fs.cp` merges into an existing directory, so this restores the missing parts after a partial
 * delete as well as recreating a target that was deleted entirely. A failure here is swallowed: the
 * caller reports the retreat or placement reason, which is the failure the user can act on.
 */
async function restoreFromBackup(backup: string, target: string): Promise<void> {
	await cp(backup, target, { recursive: true }).catch(() => {});
	await rm(backup, { recursive: true, force: true }).catch(() => {});
}

/**
 * Place `preparedDir` over `target` when the old set cannot be renamed aside.
 *
 * Some filesystems refuse to rename a non-empty directory (overlayfs lower layers return EXDEV), so
 * the old set is copied to `backup` and deleted before the new one is placed. A failure at any point
 * restores the old set from the copy, so the set that was there before is kept.
 */
async function commitByCopy(
	root: string,
	target: string,
	preparedDir: string,
	backup: string,
	retreatError: unknown,
): Promise<void> {
	// `releases/` and the old set must both be real directories. A `releases/` symlink would make the
	// delete reach outside the managed root, and a symlink or plain file as the old set is never
	// copied or deleted: it is left alone and the retreat failure is reported instead.
	if (!(await isRealDirectory(managedReleasesDir(root))) || !(await isRealDirectory(target))) {
		throw retreatError;
	}
	try {
		await cp(target, backup, { recursive: true });
	} catch {
		// The old set is untouched; drop the partial copy and report the retreat reason.
		await rm(backup, { recursive: true, force: true }).catch(() => {});
		throw retreatError;
	}
	try {
		await rm(target, { recursive: true, force: true });
	} catch {
		// The delete may have removed part of the old set; restore the missing parts from the copy.
		await restoreFromBackup(backup, target);
		throw retreatError;
	}
	try {
		await rename(preparedDir, target);
	} catch (placeError) {
		await restoreFromBackup(backup, target);
		throw placeError;
	}
	await rm(backup, { recursive: true, force: true }).catch(() => {});
}

/** Move a completed release directory into `releases/`; returns the installed set path. */
export async function commitReleaseDir(root: string, setId: string, preparedDir: string): Promise<string> {
	assertSafeSetId(setId);
	const target = managedSetDir(root, setId);
	if (resolve(preparedDir) === resolve(target)) {
		return target;
	}
	await mkdir(managedReleasesDir(root), { recursive: true });
	if (!target.startsWith(managedReleasesDir(root) + sep)) {
		throw new Error(`Release target escaped the managed root: ${target}`);
	}
	// A repair uses the same set id. Move the old directory aside, install the new one, then
	// delete the backup. A failure restores the old directory so `current` never points at a
	// half-written set.
	const backup = join(root, `.previous-${process.pid}`);
	await rm(backup, { recursive: true, force: true });
	let movedPrevious = false;
	let retreatError: unknown;
	try {
		await rename(target, backup);
		movedPrevious = true;
	} catch (error) {
		// No previous set with this id: only an absent target continues. Any other failure means the
		// old set is there but could not be moved, so it is reported and handled by the copy fallback.
		if (!isMissingPath(error)) {
			retreatError = error;
		}
	}
	if (retreatError !== undefined) {
		await commitByCopy(root, target, preparedDir, backup, retreatError);
		return target;
	}
	try {
		await rename(preparedDir, target);
	} catch (error) {
		if (movedPrevious) {
			await rename(backup, target).catch(() => {});
		}
		throw error;
	}
	if (movedPrevious) {
		await rm(backup, { recursive: true, force: true }).catch(() => {});
	}
	return target;
}

/** Atomically point `current` at `setId`. */
export async function switchCurrent(root: string, setId: string): Promise<void> {
	assertSafeSetId(setId);
	// Refuse to point `current` at a release that was never committed. The previous link stays.
	await access(managedSetDir(root, setId));
	const link = managedCurrentPath(root);
	const temporary = join(root, `.current-${process.pid}`);
	await rm(temporary, { force: true });
	await symlink(join(MANAGED_PI_RELEASES_DIR_NAME, setId), temporary);
	try {
		await rename(temporary, link);
	} catch (error) {
		await rm(temporary, { force: true }).catch(() => {});
		throw error;
	}
}


/** Verification state written after a set is installed. */
export function managedInstalledStatePath(root: string, setId: string): string {
	return join(managedSetDir(root, setId), MANAGED_PI_SET_INSTALLED_STATE_NAME);
}
