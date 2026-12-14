/**
 * Placing the standalone OpenSpec CLI next to the launcher.
 *
 * The launcher's `openspec install` subcommand calls this. The archive is fetched from one fixed URL and
 * its **bytes** are hashed before anything is unpacked, because the release ships a kit (an executable
 * plus a licence) and only the archive as a whole carries the pinned digest (design Context F-10). Nothing
 * is written into the install directory until a verified archive has produced an executable: every failure
 * path leaves an existing `~/.spirits/bin/openspec` exactly as it was, which is what makes a refused or a
 * failed install safe to walk away from (spec `binary-distribution` / 検証失敗では配置しない).
 *
 * The download is the one parameter a test replaces, and it answers with real archive bytes: unpacking,
 * the move onto the install path, and the PATH lookup are the code under test. The staging directory is
 * made inside the install directory, so the move of the verified executable never crosses devices.
 */

import { constants as fsConstants } from "node:fs";
import { access, chmod, mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import {
	OPENSPEC_ARCHIVE_NAME,
	OPENSPEC_CLI_NAME,
	OPENSPEC_CLI_TIMEOUT_MS,
	OPENSPEC_PASS_THROUGH_LINE,
	OPENSPEC_SHADOW_TAIL,
	OPENSPEC_STANDALONE_SHA256,
	OPENSPEC_STANDALONE_URL,
	SPIRITS_BIN_DIR_NAME,
	SPIRITS_CONFIG_DIR_NAME,
	UPDATE_TEMP_DIR_PREFIX,
} from "../constants.ts";
import { guardTempDir } from "./cleanup.ts";
import { downloadArtifactWithDigest } from "./download.ts";
import type { EnvLike, FetchLike } from "./types.ts";

/** Options accepted by {@link installOpenspecArtifact}. */
export interface InstallOpenspecOptions {
	/** Home directory the install directory hangs under. */
	home: string;
	/** Where the archive comes from: the only input a test replaces, answering with real bytes. */
	fetch: FetchLike;
	/** Idle timeout for the download. Unit: milliseconds. */
	timeoutMs?: number;
	/** Environment consulted for the PATH lookup. */
	env?: EnvLike;
	/** SHA256 of the pinned archive. A test hands in the digest of the fixture its fetch serves. */
	expectedSha256?: string;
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
 * Download the pinned archive, verify its bytes, and place its executable.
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
		const archivePath = join(tempDir, OPENSPEC_ARCHIVE_NAME);
		await downloadArtifactWithDigest({
			fetch: options.fetch,
			artifactUrl: OPENSPEC_STANDALONE_URL,
			expectedSha256: options.expectedSha256 ?? OPENSPEC_STANDALONE_SHA256,
			destinationPath: archivePath,
			timeoutMs,
		});
		const extractedDir = join(tempDir, "extracted");
		await extractArchive(archivePath, extractedDir);
		const source = join(extractedDir, OPENSPEC_CLI_NAME);
		const info = await stat(source).catch(() => undefined);
		if (info === undefined || !info.isFile()) {
			throw new Error(`The archive does not contain an executable ${OPENSPEC_CLI_NAME}.`);
		}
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
