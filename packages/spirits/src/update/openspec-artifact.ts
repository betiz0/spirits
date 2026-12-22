/**
 * Placing the standalone OpenSpec CLI next to the launcher.
 *
 * The launcher's `openspec install` subcommand calls this, and the installer and the self-update call the
 * same function. Neither the version nor the digest is a fixed value: the release is resolved from the
 * OpenSpec repository at run time (the newest stable `v*` release old enough to clear the age gate) and
 * the archive's **bytes** are hashed against that same release's `SHA256SUMS` entry before anything is
 * unpacked (`bundle-latest-openspec` D2, D3). Nothing is written into the install directory until a
 * verified archive has produced an executable: every failure path leaves an existing
 * `~/.spirits/bin/openspec` exactly as it was, which is what makes a refused or a failed install safe to
 * walk away from (spec `binary-distribution` / 検証失敗では配置しない).
 *
 * The fetch is the one parameter a test replaces, and it answers with a release list, a checksum list, and
 * real archive bytes: the selection, the unpacking, the move onto the install path, and the PATH lookup are
 * the code under test. The staging directory is made inside the install directory, so the move of the
 * verified executable never crosses devices.
 */

import { constants as fsConstants } from "node:fs";
import { access, chmod, lstat, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import {
	OPENSPEC_ARCHIVE_ASSET_NAME,
	OPENSPEC_ARCHIVE_NAME,
	OPENSPEC_CHECKSUM_ASSET_NAME,
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
	OPENSPEC_PASS_THROUGH_LINE,
	OPENSPEC_RELEASE_MIN_AGE_SECONDS,
	OPENSPEC_RELEASE_REPOSITORY,
	OPENSPEC_RELEASE_TAG_PREFIX,
	OPENSPEC_SHADOW_TAIL,
	SPIRITS_BIN_DIR_NAME,
	SPIRITS_CONFIG_DIR_NAME,
	UPDATE_TEMP_DIR_PREFIX,
} from "../constants.ts";
import { guardTempDir } from "./cleanup.ts";
import { downloadChecksummedArtifact } from "./download.ts";
import { releaseAssetUrl, resolveLatestStableRelease, resolveReleaseBaseUrl } from "./release.ts";
import type { EnvLike, FetchLike } from "./types.ts";

/** Options accepted by {@link installOpenspecArtifact}. */
export interface InstallOpenspecOptions {
	/** Home directory the install directory hangs under. */
	home: string;
	/** Where the release list, the checksum list, and the archive come from: the input a test replaces. */
	fetch: FetchLike;
	/** Idle timeout for each request. Unit: milliseconds. */
	timeoutMs?: number;
	/** Environment consulted for the fixture base URLs and the PATH lookup. */
	env?: EnvLike;
}

/** What a placement did: where the file landed, or why it did not. */
export interface OpenspecInstallOutcome {
	readonly ok: boolean;
	/** The placed file, when it was placed. */
	readonly path?: string;
	/** Why nothing was placed, or the line that came with placing it. */
	readonly message: string;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The install directory the launcher's own tools live in (`~/.spirits/bin`). */
export function spiritsBinDir(home: string): string {
	return join(home, SPIRITS_CONFIG_DIR_NAME, SPIRITS_BIN_DIR_NAME);
}

/**
 * Whether an automatic caller may replace what sits on the placement path.
 *
 * Only an executable regular file is in scope for a replacement; a symbolic link (including one whose
 * target is gone) would be renamed over and take whatever it points at with it, and a regular file the
 * user running the update cannot execute is not a CLI spirits is allowed to run or overwrite
 * (spec `binary-distribution` / 自動取得が置換する既存ファイルの範囲). "Executable" is the calling user's
 * verdict, not any bit in the mode: a file whose execute bits belong to group or other only (0641, say)
 * is not runnable by its owner, so `access(X_OK)` decides after `lstat` has confirmed a regular file.
 * An empty path is fetchable. When `lstat` cannot answer, there is no safe verdict and the existing
 * entry wins: skipping costs one skipped fetch, guessing wrong costs a user's file. Manual
 * `spirits openspec install` does not consult this gate; its existing replacement and failure contract
 * is unchanged.
 */
export async function autoFetchMayReplace(targetPath: string): Promise<boolean> {
	let info;
	try {
		info = await lstat(targetPath);
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT";
	}
	if (info.isSymbolicLink() || !info.isFile()) return false;
	try {
		await access(targetPath, fsConstants.X_OK);
	} catch {
		return false;
	}
	return true;
}

/** The PATH directories of an environment, in order, skipping empty and relative entries. */
export function pathDirectories(env: EnvLike): string[] {
	const value = env.PATH ?? "";
	return value.split(":").filter((entry) => entry !== "" && entry !== "." && entry !== "..");
}

/** The first directory holding an executable `name`, or undefined when none does. */
export async function findExecutable(directories: readonly string[], name: string): Promise<string | undefined> {
	for (const directory of directories) {
		try {
			// eslint-disable-next-line no-await-in-loop
			await access(join(directory, name), fsConstants.X_OK);
			return directory;
		} catch {
			// Not there, or not runnable. The next entry answers for it.
		}
	}
	return undefined;
}

/** Extract a `.tar.gz` into `destination` with the system tar implementation. */
export async function extractArchive(archivePath: string, destination: string): Promise<void> {
	await mkdir(destination, { recursive: true });
	const result = Bun.spawnSync({ cmd: ["tar", "-xzf", archivePath, "-C", destination], stdout: "pipe", stderr: "pipe" });
	if (result.exitCode !== 0) {
		throw new Error(`Could not extract ${archivePath}: ${result.stderr.toString().trim()}`);
	}
}

/**
 * The lines a placement reports: where it landed, the file that answers to `openspec` ahead of it when one
 * does (the install directory is never a shadow of itself), and how a word meant for the host gets past the
 * reserved first argument. Only the second is conditional: the reserved word moved the host input for every
 * placement, so the separator is named even when nothing shadows this one.
 */
function placementMessage(placedPath: string, installDir: string, shadowDir: string | undefined): string {
	const lines = [`spirits: OpenSpec was placed at ${placedPath}.`];
	if (shadowDir !== undefined && shadowDir !== installDir) {
		lines.push(`${join(shadowDir, OPENSPEC_CLI_NAME)} ${OPENSPEC_SHADOW_TAIL}`);
	}
	lines.push(OPENSPEC_PASS_THROUGH_LINE);
	return lines.join("\n");
}

/**
 * The executable the verified archive holds, refused when it is not one.
 *
 * `lstat`, never `stat`: `tar` restores a symlink as a symlink, and following it would chmod the file it
 * points at and move that file onto the install path. A target inside the staging directory is deleted by
 * the cleanup right after, leaving a broken link; a target outside it puts one of the user's own files on
 * the path the launcher runs (spec 検証済み archive のリンクを配置しない).
 */
async function verifiedExecutable(extractedDir: string): Promise<string> {
	const source = join(extractedDir, OPENSPEC_CLI_NAME);
	const info = await lstat(source).catch(() => undefined);
	if (info?.isSymbolicLink()) {
		throw new Error(`The archive holds ${OPENSPEC_CLI_NAME} as a symbolic link, which is not placed.`);
	}
	if (info === undefined || !info.isFile()) {
		throw new Error(`The archive does not contain an executable ${OPENSPEC_CLI_NAME}.`);
	}
	return source;
}

/**
 * Resolve the newest eligible OpenSpec release, verify its archive, and place its executable.
 *
 * The verification is of the archive itself and happens while it streams, so a mismatch never reaches the
 * unpacker. Extraction runs in a staging directory made inside the install directory, and only the verified
 * executable moves onto the install path: an atomic rename that cannot answer `EXDEV`, because staging and
 * destination are one filesystem by construction. Nothing else under the install path is touched before
 * that move, so every failure here leaves an existing file exactly as it was.
 */
export async function installOpenspecArtifact(options: InstallOpenspecOptions): Promise<OpenspecInstallOutcome> {
	const env = options.env ?? process.env;
	const timeoutMs = options.timeoutMs ?? OPENSPEC_CLI_TIMEOUT_MS;
	const targetDir = spiritsBinDir(options.home);

	let tempDir: string;
	try {
		await mkdir(targetDir, { recursive: true });
		tempDir = await mkdtemp(join(targetDir, UPDATE_TEMP_DIR_PREFIX));
	} catch (error) {
		return { ok: false, message: `spirits: OpenSpec could not be staged. ${errorMessage(error)}` };
	}
	const guard = guardTempDir(tempDir);
	try {
		const release = await resolveLatestStableRelease({
			env,
			fetch: options.fetch,
			timeoutMs,
			repository: OPENSPEC_RELEASE_REPOSITORY,
			tagPrefix: OPENSPEC_RELEASE_TAG_PREFIX,
			minAgeSeconds: OPENSPEC_RELEASE_MIN_AGE_SECONDS,
		});
		const assetUrl = (assetName: string) =>
			releaseAssetUrl(OPENSPEC_RELEASE_REPOSITORY, release.tag, assetName, resolveReleaseBaseUrl(env));
		const archivePath = join(tempDir, OPENSPEC_ARCHIVE_NAME);
		await downloadChecksummedArtifact({
			fetch: options.fetch,
			assetUrl: assetUrl(OPENSPEC_ARCHIVE_ASSET_NAME),
			checksumListUrl: assetUrl(OPENSPEC_CHECKSUM_ASSET_NAME),
			assetName: OPENSPEC_ARCHIVE_ASSET_NAME,
			destinationPath: archivePath,
			timeoutMs,
		});
		const extractedDir = join(tempDir, "extracted");
		await extractArchive(archivePath, extractedDir);
		const source = await verifiedExecutable(extractedDir);
		const targetPath = join(targetDir, OPENSPEC_CLI_NAME);
		await chmod(source, 0o755);
		await rename(source, targetPath);
		const shadowDir = await findExecutable(pathDirectories(env), OPENSPEC_CLI_NAME);
		return { ok: true, path: targetPath, message: placementMessage(targetPath, targetDir, shadowDir) };
	} catch (error) {
		// The existing file, if there is one, was never opened. Only the staging directory goes away.
		return { ok: false, message: `spirits: OpenSpec was not installed. ${errorMessage(error)}` };
	} finally {
		guard.dispose();
		await rm(tempDir, { recursive: true, force: true }).catch(() => {});
	}
}
