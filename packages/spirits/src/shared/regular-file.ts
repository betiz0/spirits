/**
 * Reading and writing a file without following its final symbolic link.
 *
 * Two layers open files that a person, or something running as them, may have replaced with a link: the
 * read-only server serves a page out of a change directory, and the review page is written next to the
 * report it was made from. Following `intent.md -> /etc/passwd` would read a file nobody asked for, and
 * writing through `review.html -> ~/.bashrc` would overwrite one (spec `opsx-review-html` / 対象の一致).
 *
 * The two do it the same way, and it is not an `lstat` followed by a read: a separate `lstat` lets a
 * replacement symlink land between the check and the open. `O_NOFOLLOW` makes the open itself refuse the
 * link, and the type is then read off **the opened handle**, so what was inspected is what gets read.
 */

import { constants as fsConstants, lstat, open, rename, unlink, type FileHandle } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

/** The flags every open here passes: no final symlink, and no blocking on a device or fifo. */
const NO_FOLLOW = fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK;

/**
 * The bytes of a regular file, or undefined when there is no readable regular file at that path.
 *
 * Undefined is the answer for a missing file, a directory, a fifo, and a symbolic link alike: each of
 * those is "nothing here to serve" rather than an error worth throwing, and the callers already have a
 * nothing-happens path.
 */
export async function readRegularFile(filePath: string): Promise<Buffer | undefined> {
	const handle = await open(filePath, fsConstants.O_RDONLY | NO_FOLLOW).catch(() => undefined);
	if (handle === undefined) return undefined;
	try {
		const stats = await handle.stat();
		if (!stats.isFile()) return undefined;
		return await handle.readFile();
	} catch {
		return undefined;
	} finally {
		await handle.close().catch(() => {});
	}
}

/** The text of a regular file, or undefined under the same conditions as {@link readRegularFile}. */
export async function readRegularTextFile(filePath: string): Promise<string | undefined> {
	const body = await readRegularFile(filePath);
	return body?.toString("utf8");
}

/** What a whole-file update found at a path: nothing there, the text, or something it could not read. */
export type RegularTextUpdateRead = { kind: "absent" } | { kind: "unreadable" } | { kind: "text"; text: string };

/**
 * The text of a file a whole-file rewrite is about to replace, telling absence from unreadability.
 *
 * {@link readRegularFile} answers the same `undefined` for a file that was never there and for one that is
 * there and cannot be read, which is enough to supply from but not to write over: a rewrite that treats
 * every failed read as "new file" takes `O_WRONLY | O_CREAT | O_TRUNC` to a person's file it could not
 * open for reading — an unreadable store loses its contents in silence (design Decision 6 of
 * `add-failure-patterns`, spec 既在で読めない保管では元の内容とレポートが残る). So only the answer that says
 * `absent` — an `ENOENT` on the path itself — is a place where creating is safe. A directory, a symbolic
 * link, and a file whose bytes would not come all say `unreadable`, and the caller writes nothing over any
 * of them.
 */
export async function readRegularTextFileForUpdate(filePath: string): Promise<RegularTextUpdateRead> {
	let handle: FileHandle | undefined;
	try {
		handle = await open(filePath, fsConstants.O_RDONLY | NO_FOLLOW);
		const stats = await handle.stat();
		if (!stats.isFile()) return { kind: "unreadable" };
		// A body that stops mid-read is a partial original, and merging into a partial original rewrites the
		// whole file with rows that were never read.
		const body = await handle.readFile();
		return { kind: "text", text: body.toString("utf8") };
	} catch (error) {
		return absentOrUnreadable(error);
	} finally {
		await handle?.close().catch(() => {});
	}
}

/** Whether a failed open means nothing stands at the path, or that something there cannot be read. */
function absentOrUnreadable(error: unknown): RegularTextUpdateRead {
	return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT" ? { kind: "absent" } : { kind: "unreadable" };
}

/**
 * Append one line to a regular file, refusing to write through a symbolic link.
 *
 * This is the write the progress log needs (`commands/apply-log.ts`): a log whose history was cut away
 * by a rewrite is worse than no log, because the whole point of the file is that a broken tail leaves
 * the earlier lines readable. So the open is `O_APPEND` (every write lands at the end, and a second
 * writer appends beside the first rather than over it) and the last byte of the file is read **through
 * the opened handle** before anything is written: when the file ends mid-line — a run killed inside an
 * earlier append — the line separator is put back so the two entries stay two lines.
 *
 * False means nothing was written, with the same meaning as {@link writeRegularFile}: a link, a
 * directory, or a file this process cannot open. A log path that answers with a symlink is refused here
 * and reported by the caller, which is what keeps a `spirits-apply-log.jsonl -> ~/.bashrc` out of the
 * picture (spec `spirits-apply` / 置き場が通常ファイルでなければ更新しない).
 */
export async function appendRegularFileLine(filePath: string, line: string): Promise<boolean> {
	// `O_RDWR` rather than `O_WRONLY` because the tail byte below is read through this same handle.
	const handle = await open(
		filePath,
		fsConstants.O_RDWR | fsConstants.O_CREAT | fsConstants.O_APPEND | NO_FOLLOW,
	).catch(() => undefined);
	if (handle === undefined) return false;
	try {
		const stats = await handle.stat();
		if (!stats.isFile()) return false;
		// The separator question, answered off the bytes rather than off a fresh open: an `lstat` of the
		// path here would inspect one file and append to another. An empty file needs none at all — refusing
		// there would be refusing every first line of every log — and a tail that cannot be read is the one
		// case where writing nothing beats guessing which side of a newline it ended on.
		if (stats.size > 0) {
			const tail = await readLastByte(handle, stats.size);
			if (tail === undefined) return false;
			if (tail !== NEWLINE) {
				await handle.write("\n");
			}
		}
		await handle.write(`${line}\n`);
		return true;
	} catch {
		return false;
	} finally {
		await handle.close().catch(() => {});
	}
}

/** The byte every complete line ends with. */
const NEWLINE = 10;

/** The last byte of an already-open file, or nothing when it cannot be read. */
async function readLastByte(handle: FileHandle, size: number): Promise<number | undefined> {
	const buffer = Buffer.alloc(1);
	try {
		const read = await handle.read(buffer, 0, 1, size - 1);
		return read.bytesRead === 1 ? buffer[0] : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Write text to a file that must not exist yet, refusing the path when anything already stands there.
 *
 * {@link writeRegularFile} may replace a regular file, which is wrong for a write that started from an
 * `absent` answer from {@link readRegularTextFileForUpdate}: a file somebody created between that read
 * and this open is an original the writer never read, and truncating it deletes content nobody asked to
 * lose (`add-failure-patterns` C-2, design Decision 6). So the creating branch adds `O_EXCL` to the same
 * safety flags: the open succeeds only while nothing is at the path, and a file, a directory, and a link
 * alike answer false with nothing written — the same refusal {@link writeRegularFile} gives, so the
 * caller keeps its one notice line.
 */
export async function createRegularFileExclusive(filePath: string, content: string): Promise<boolean> {
	const handle = await open(
		filePath,
		fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NO_FOLLOW,
	).catch(() => undefined);
	if (handle === undefined) return false;
	try {
		await handle.writeFile(content, "utf8");
		return true;
	} catch {
		return false;
	} finally {
		await handle.close().catch(() => {});
	}
}

/** Where a test can intervene in an atomic rewrite to reproduce a failure on the real write path. */
export type AtomicRewritePhase = "temp-created" | "temp-written";

/**
 * Test seam called between the phases of an atomic rewrite, with the temp path.
 *
 * The failures a rewrite must survive — a body that cannot be written, a rename that cannot land — are
 * the ones no caller can arrange from outside, so the seam lets a test replace the temp file or lock the
 * directory at the exact phase and watch the real `open` / `rename` path fail. Production callers omit
 * it; the phases then run back to back.
 */
export type AtomicRewriteFailpoint = (phase: AtomicRewritePhase, tempPath: string) => Promise<void> | void;

/** Prefix of the temp file, hidden from listings a person reads, and its separator before the uuid. */
const TEMP_PREFIX = ".";
const TEMP_INFIX = ".tmp-";

/**
 * Replace or create a file through a temp file in the same directory, so no reader sees a half state.
 *
 * `writeRegularFile` truncates at open: a write that dies halfway leaves the file shorter or empty.
 * Here the whole body lands in a temp file first (`O_EXCL`, so the name is this call's alone), and only
 * then does `rename` switch it in — a reader sees either the whole old file or the whole new one, and a
 * failed write leaves the old file byte-identical. The temp body is filled by re-opening the path with
 * `O_NOFOLLOW`: a temp replaced by a symlink or a directory between reserving the name and filling it is
 * refused there, and only a regular file can be guessed into that name (the uuid is this process's).
 *
 * Replace requires the target to be a regular file **as lstat sees it** — a link, a directory, or an
 * absent path is refused with the target untouched, because `rename` would replace the entry itself.
 * Create requires the target to be absent; a name that appeared since the caller checked is an original
 * this writer never read and is refused, same as {@link createRegularFileExclusive}. On any failure the
 * temp file is removed best-effort; a temp the test turned into a directory stays where it is (removal
 * is never recursive), but it is never the final name, which is what the callers rely on.
 */
async function rewriteAtomically(
	filePath: string,
	content: string,
	requireAbsentTarget: boolean,
	failpoint?: AtomicRewriteFailpoint,
): Promise<boolean> {
	const tempPath = join(dirname(filePath), `${TEMP_PREFIX}${basename(filePath)}${TEMP_INFIX}${randomUUID()}`);
	const reserved = await open(
		tempPath,
		fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NO_FOLLOW,
	).catch(() => undefined);
	if (reserved === undefined) return false;
	await reserved.close().catch(() => {});
	await failpoint?.("temp-created", tempPath);
	const filled = await fillTempFile(tempPath, content);
	if (!filled) {
		await removeTemp(tempPath);
		return false;
	}
	await failpoint?.("temp-written", tempPath);
	// `null` means nothing stands at the target, `undefined` means the question could not be answered.
	const target = await lstat(filePath).catch((error: unknown) =>
		(error as NodeJS.ErrnoException | undefined)?.code === "ENOENT" ? null : undefined,
	);
	if (target === undefined) {
		await removeTemp(tempPath);
		return false;
	}
	const acceptable = requireAbsentTarget ? target === null : target !== null && target.isFile();
	if (!acceptable) {
		await removeTemp(tempPath);
		return false;
	}
	try {
		await rename(tempPath, filePath);
		return true;
	} catch {
		await removeTemp(tempPath);
		return false;
	}
}

/** Write the whole body into the reserved temp path, refusing a path that is no longer openable as a file. */
async function fillTempFile(tempPath: string, content: string): Promise<boolean> {
	const handle = await open(tempPath, fsConstants.O_WRONLY | fsConstants.O_TRUNC | NO_FOLLOW).catch(() => undefined);
	if (handle === undefined) return false;
	try {
		await handle.writeFile(content, "utf8");
		return true;
	} catch {
		return false;
	} finally {
		await handle.close().catch(() => {});
	}
}

/** Remove the temp file, ignoring any failure: the target is already safe at this point. */
async function removeTemp(tempPath: string): Promise<void> {
	await unlink(tempPath).catch(() => {});
}

/**
 * Replace a regular file's whole text atomically, or refuse without touching the target.
 *
 * False means the target was not a regular file as `lstat` saw it, or the temp write or the rename
 * failed; in every case the target keeps the exact bytes it had (spec 書き換えの失敗時の原文保持).
 */
export async function replaceRegularFileAtomically(
	filePath: string,
	content: string,
	failpoint?: AtomicRewriteFailpoint,
): Promise<boolean> {
	return rewriteAtomically(filePath, content, false, failpoint);
}

/**
 * Create a file with this content atomically, refusing any path where something already stands.
 *
 * The content is complete in the temp file before the final name appears, so a failed creation never
 * leaves a half-written file under the final name — which is what lets a name-based reader (the archive
 * name scan, design D4) never adopt a file whose content was never finished.
 */
export async function createRegularFileAtomically(
	filePath: string,
	content: string,
	failpoint?: AtomicRewriteFailpoint,
): Promise<boolean> {
	return rewriteAtomically(filePath, content, true, failpoint);
}

/**
 * Write text over a regular file, refusing to write through a symbolic link.
 *
 * False means nothing was written — the path is a link, a directory, or otherwise not openable — and is
 * not an error to report: the caller has one notice to give and no reason to spell out why it stopped.
 */
export async function writeRegularFile(filePath: string, content: string): Promise<boolean> {
	const handle = await open(filePath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_TRUNC | NO_FOLLOW).catch(
		() => undefined,
	);
	if (handle === undefined) return false;
	try {
		await handle.writeFile(content, "utf8");
		return true;
	} catch {
		return false;
	} finally {
		await handle.close().catch(() => {});
	}
}
