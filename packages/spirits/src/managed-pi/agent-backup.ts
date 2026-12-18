/**
 * One-time backup of the agent directory before the first managed launch.
 *
 * The default route points the managed Pi at the agent directory older releases have been writing.
 * Before that process ever opens the directory, the launcher copies it once. The copy is the way
 * back for data the managed route has never written, so a failed copy stops the launch instead of
 * trading the only copy for a launch.
 *
 * Rules the callers depend on:
 *
 * - once per agent directory, recorded in the managed root, never a second time;
 * - the copy root is the directory's entity (`realpath`, or the resolved path when it does not exist
 *   yet), which is also the key the record uses. A selection that is itself a symlink therefore copies
 *   what the host will open instead of one link, and another selection of the same entity (another
 *   link, or the entity itself) is the already-recorded case; entries *under* the directory keep being
 *   stored as links, whichever way the directory was selected;
 * - symlinks stay symlinks. `~/.spirits/agent/skills -> ~/.pi/agent/skills` is copied as a link and
 *   reported with its target, because following it would copy data the agent directory does not own
 *   and would make the restore overwrite that data;
 * - file and directory permission bits are preserved;
 * - the copy lands in a `.partial` directory and is renamed when complete, so an interrupted backup
 *   never looks like a finished one;
 * - any failure throws with the path that failed and leaves no record, so the next launch retries.
 *
 * This is a copy, not a snapshot: files a concurrent process writes while the copy runs can be
 * mixed. The launcher runs before any Pi process exists, which is the closest thing to a quiet
 * moment the route has.
 */

import { chmod, copyFile, lstat, mkdir, readlink, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { AGENT_BACKUP_DIR_PREFIX, AGENT_BACKUP_TEMP_SUFFIX, BYTES_PER_KIBI } from "../constants.ts";
import type { ManagedIo } from "./install.ts";

/** Permission bits copied from the source entry. */
const MODE_BITS = 0o7777;

/**
 * Length of `Date#toISOString()` up to the seconds field (`2026-11-10T09:12:33`), the milliseconds cut.
 *
 * A backup file name carries date and time to the second; milliseconds only make the two backups of one
 * launch look like different events.
 */
const ISO_TIMESTAMP_SECONDS_LENGTH = 19;

/** One symlink found in the agent directory, reported with the target it points at. */
export interface AgentBackupLink {
	/** Path inside the backup, `/` separated from the backup root. */
	path: string;
	/** Raw link target, exactly as stored. */
	target: string;
	/** Resolved entity path, or `undefined` when the target does not exist. */
	resolved: string | undefined;
}

/** Outcome of one call to {@link backupAgentDirOnce}. */
export interface AgentBackupResult {
	/** Why the call did or did not copy. */
	reason: "backed-up" | "already-recorded" | "missing-agent-dir";
	/** Final backup directory, present only when a copy was taken. */
	destination?: string;
	/** Bytes of regular file content copied. */
	byteSize: number;
	/** Number of regular files copied. */
	fileCount: number;
	/** Symlinks kept as links. */
	links: AgentBackupLink[];
	/** Entries that are neither directory, regular file, nor symlink (sockets, fifos). */
	skipped: string[];
}

/** Inputs for one first-launch backup. */
export interface BackupAgentDirOptions {
	/** Agent directory the managed route is about to use. */
	agentDir: string;
	/** Backups root (`~/.spirits/backups`). */
	backupsDir: string;
	/** Record path inside the managed root. */
	statePath: string;
	/** Timestamp for the directory name and the record. Defaults to the current time. */
	now?: Date;
	io?: ManagedIo;
	/** Process id for the temporary directory name. Injectable for tests. */
	pid?: number;
}

/** One handled agent directory inside the record. */
interface AgentBackupRecord {
	at: string;
	agentDir: string;
	reason: AgentBackupResult["reason"];
	destination?: string;
	byteSize: number;
}

/**
 * Record written to the managed root, one entry per agent directory.
 *
 * Entries are keyed by the agent directory's entity path (`realpath`), so pointing
 * `SPIRITS_CODING_AGENT_DIR` at a different directory takes that directory's first backup instead
 * of being skipped because some other directory was already handled. A directory that does not
 * exist yet is keyed by its resolved path (there is no entity to resolve).
 */
interface AgentBackupStateFile {
	schemaVersion: 2;
	directories: Record<string, AgentBackupRecord>;
}

function isMissing(error: unknown): boolean {
	return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** UTC file-name-safe timestamp, e.g. `2026-11-10T09-12-33Z`. */
export function agentBackupTimestamp(now: Date): string {
	return now.toISOString().slice(0, ISO_TIMESTAMP_SECONDS_LENGTH).replace(/:/g, "-") + "Z";
}

/** Byte count for the user-visible summary. */
export function formatByteSize(bytes: number): string {
	if (bytes < BYTES_PER_KIBI) return `${bytes} B`;
	const units = ["KiB", "MiB", "GiB", "TiB"];
	let value = bytes / BYTES_PER_KIBI;
	let unit = 0;
	while (value >= BYTES_PER_KIBI && unit < units.length - 1) {
		value = value / BYTES_PER_KIBI;
		unit++;
	}
	return `${value.toFixed(1)} ${units[unit]}`;
}

async function exists(path: string): Promise<boolean> {
	try {
		await lstat(path);
		return true;
	} catch (error) {
		if (isMissing(error)) return false;
		throw new Error(`Could not read ${path}: ${errorMessage(error)}`);
	}
}

/**
 * Entity path of an agent directory; resolved path when the directory does not exist yet.
 *
 * One value answers two questions on purpose: which entry of the record this launch has been handled
 * in, and which tree to copy. Keeping them apart recorded a symlinked selection as handled while the
 * data behind it was never copied.
 */
async function agentDirEntity(agentDir: string): Promise<string> {
	try {
		return await realpath(agentDir);
	} catch {
		return resolve(agentDir);
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown, path: string): AgentBackupRecord {
	if (!isRecord(value) || typeof value.at !== "string" || typeof value.agentDir !== "string") {
		throw new Error(`The backup record at ${path} has an entry without at or agentDir.`);
	}
	const reason = value.reason;
	if (reason !== "backed-up" && reason !== "already-recorded" && reason !== "missing-agent-dir") {
		throw new Error(`The backup record at ${path} has an unknown reason: ${String(reason)}.`);
	}
	return {
		at: value.at,
		agentDir: value.agentDir,
		reason,
		destination: typeof value.destination === "string" ? value.destination : undefined,
		byteSize: typeof value.byteSize === "number" ? value.byteSize : 0,
	};
}

/**
 * Read the record as the per-agent-directory form.
 *
 * The schemaVersion 1 record held a single handled agent directory. It migrates to an entry under
 * that directory's entity path, so an environment that already took its first backup keeps it and
 * only takes new backups for directories it has not handled.
 */
async function readState(statePath: string): Promise<AgentBackupStateFile | undefined> {
	const text = await readFileOrUndefined(statePath).catch((error: unknown) => {
		throw new Error(`Could not read the backup record at ${statePath}: ${errorMessage(error)}`);
	});
	if (text === undefined) return undefined;
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new Error(
			`The backup record at ${statePath} is not valid JSON, so no backup was taken: ${errorMessage(error)}`,
		);
	}
	if (!isRecord(parsed)) {
		throw new Error(`The backup record at ${statePath} is not an object, so no backup was taken.`);
	}
	if (parsed.schemaVersion === 2 && isRecord(parsed.directories)) {
		const directories: Record<string, AgentBackupRecord> = {};
		for (const [key, entry] of Object.entries(parsed.directories)) directories[key] = asRecord(entry, statePath);
		return { schemaVersion: 2, directories };
	}
	if (parsed.schemaVersion === 1) {
		const legacy = asRecord(parsed, statePath);
		const key = await agentDirEntity(legacy.agentDir);
		return { schemaVersion: 2, directories: { [key]: legacy } };
	}
	throw new Error(`The backup record at ${statePath} has an unknown schemaVersion or reason.`);
}

async function readFileOrUndefined(path: string): Promise<string | undefined> {
	try {
		return await Bun.file(path).text();
	} catch (error) {
		if (isMissing(error)) return undefined;
		throw error;
	}
}

interface CopyTotals {
	byteSize: number;
	fileCount: number;
	links: AgentBackupLink[];
	skipped: string[];
}

/** Copy one entry, keeping links as links and permission bits as they are. */
async function copyEntry(
	source: string,
	destination: string,
	sourceRoot: string,
	totals: CopyTotals,
): Promise<void> {
	const info = await lstat(source).catch((error: unknown) => {
		throw new Error(`Could not read ${source}: ${errorMessage(error)}`);
	});
	if (info.isSymbolicLink()) {
		const target = await readlink(source).catch((error: unknown) => {
			throw new Error(`Could not read the link ${source}: ${errorMessage(error)}`);
		});
		try {
			await symlink(target, destination);
		} catch (error) {
			throw new Error(`Could not copy the link ${source} to ${destination}: ${errorMessage(error)}`);
		}
		const resolved = await realpath(source).catch(() => undefined);
		// Reported relative to the agent directory, the path the user has to recognize.
		totals.links.push({ path: relative(sourceRoot, source), target, resolved });
		return;
	}
	if (info.isDirectory()) {
		try {
			await mkdir(destination, { mode: 0o700 });
		} catch (error) {
			throw new Error(`Could not create ${destination}: ${errorMessage(error)}`);
		}
		let names: string[];
		try {
			names = await readdirSorted(source);
		} catch (error) {
			throw new Error(`Could not read the directory ${source}: ${errorMessage(error)}`);
		}
		for (const name of names) {
			await copyEntry(join(source, name), join(destination, name), sourceRoot, totals);
		}
		await chmod(destination, info.mode & MODE_BITS).catch((error: unknown) => {
			throw new Error(`Could not set permissions on ${destination}: ${errorMessage(error)}`);
		});
		return;
	}
	if (info.isFile()) {
		try {
			await copyFile(source, destination);
			await chmod(destination, info.mode & MODE_BITS);
		} catch (error) {
			throw new Error(`Could not copy ${source} to ${destination}: ${errorMessage(error)}`);
		}
		totals.byteSize += info.size;
		totals.fileCount += 1;
		return;
	}
	totals.skipped.push(relative(sourceRoot, source));
}

async function readdirSorted(dir: string): Promise<string[]> {
	const names = await readdir(dir);
	return names.sort();
}

/** Show where the copy went, how big it is, and every link that stayed a link. */
function report(result: AgentBackupResult, io: ManagedIo): void {
	if (result.reason === "missing-agent-dir") {
		io.out("No agent directory to back up yet; the first managed launch will create it.");
		return;
	}
	if (result.reason !== "backed-up" || result.destination === undefined) return;
	io.out(`Backed up the agent directory before the first managed launch.`);
	io.out(`Backup: ${result.destination}`);
	io.out(`Size: ${formatByteSize(result.byteSize)} (${result.byteSize} bytes in ${result.fileCount} files)`);
	if (result.links.length > 0) {
		io.out(`Symlinks kept as links (${result.links.length}):`);
		for (const link of result.links) {
			io.out(`  ${link.path} -> ${link.target} (${link.resolved ?? "target does not exist"})`);
		}
	}
	if (result.skipped.length > 0) {
		io.out(`Skipped ${result.skipped.length} special entries: ${result.skipped.join(", ")}`);
	}
}

/**
 * Take the first-launch backup, or report that it was already handled.
 *
 * Throws with the failing path when a copy could not be completed; the caller then refuses to launch
 * managed so the user keeps the only copy of the data.
 */
const DEFAULT_IO: ManagedIo = {
	out: (line) => console.log(line),
	err: (line) => console.error(line),
};

export async function backupAgentDirOnce(options: BackupAgentDirOptions): Promise<AgentBackupResult> {
	const io = options.io ?? DEFAULT_IO;
	const now = options.now ?? new Date();
	// The record key and the copy root are the same entity, so a symlinked selection is handled as the
	// directory the host opens.
	const key = await agentDirEntity(options.agentDir);
	const existing = (await readState(options.statePath)) ?? { schemaVersion: 2 as const, directories: {} };
	if (existing.directories[key] !== undefined) {
		return { reason: "already-recorded", byteSize: 0, fileCount: 0, links: [], skipped: [] };
	}
	if (!(await exists(key))) {
		await writeState(options.statePath, {
			schemaVersion: 2,
			directories: {
				...existing.directories,
				[key]: { at: now.toISOString(), agentDir: options.agentDir, reason: "missing-agent-dir", byteSize: 0 },
			},
		});
		const result: AgentBackupResult = { reason: "missing-agent-dir", byteSize: 0, fileCount: 0, links: [], skipped: [] };
		report(result, io);
		return result;
	}
	const name = `${AGENT_BACKUP_DIR_PREFIX}${agentBackupTimestamp(now)}`;
	const finalPath = join(options.backupsDir, name);
	const tempPath = `${finalPath}${AGENT_BACKUP_TEMP_SUFFIX}${options.pid ?? process.pid}`;
	const totals: CopyTotals = { byteSize: 0, fileCount: 0, links: [], skipped: [] };
	try {
		await mkdir(options.backupsDir, { recursive: true, mode: 0o700 });
		await rm(tempPath, { recursive: true, force: true });
		await copyEntry(key, tempPath, key, totals);
		await rename(tempPath, finalPath);
	} catch (error) {
		await rm(tempPath, { recursive: true, force: true }).catch(() => {});
		throw error instanceof Error ? error : new Error(String(error));
	}
	await writeState(options.statePath, {
		schemaVersion: 2,
		directories: {
			...existing.directories,
			[key]: {
				at: now.toISOString(),
				agentDir: options.agentDir,
				reason: "backed-up",
				destination: finalPath,
				byteSize: totals.byteSize,
			},
		},
	});
	const result: AgentBackupResult = {
		reason: "backed-up",
		destination: finalPath,
		byteSize: totals.byteSize,
		fileCount: totals.fileCount,
		links: totals.links,
		skipped: totals.skipped,
	};
	report(result, io);
	return result;
}

async function writeState(statePath: string, state: AgentBackupStateFile): Promise<void> {
	await mkdir(join(statePath, ".."), { recursive: true, mode: 0o700 }).catch(() => {});
	try {
		await writeFile(statePath, `${JSON.stringify(state, null, "\t")}\n`);
	} catch (error) {
		throw new Error(`Could not write the backup record at ${statePath}: ${errorMessage(error)}`);
	}
}
