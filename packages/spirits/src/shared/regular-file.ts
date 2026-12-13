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

import { constants as fsConstants, open } from "node:fs/promises";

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
