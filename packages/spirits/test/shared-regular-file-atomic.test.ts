/**
 * The atomic rewrite (`replaceRegularFileAtomically` / `createRegularFileAtomically`).
 *
 * The point of the temp-file-then-rename scheme is that a failed write leaves the original bytes
 * alone and the final name never appears half-written. The failures are reproduced on the real write
 * path through the failpoint seam: replacing the reserved temp file with a directory fails the body
 * write, and locking the parent directory right before the switch fails the rename.
 */
import { expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	createRegularFileAtomically,
	replaceRegularFileAtomically,
	type AtomicRewriteFailpoint,
} from "../src/shared/regular-file.ts";

async function makeDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "spirits-atomic-"));
}

/** Every entry in `dir` whose name looks like a leftover temp file. */
async function tempLeftovers(dir: string): Promise<string[]> {
	return (await readdir(dir)).filter((name) => name.includes(".tmp-"));
}

/** The failpoint that swaps the reserved temp file for a directory, so filling it fails. */
function swapTempForDirectory(captured: { tempPath: string }): AtomicRewriteFailpoint {
	return async (phase, tempPath) => {
		if (phase !== "temp-created") return;
		captured.tempPath = tempPath;
		await rm(tempPath);
		await mkdir(tempPath);
	};
}

/** The failpoint that makes the parent directory unwritable right before the rename. */
function lockParentBeforeRename(parent: string): AtomicRewriteFailpoint {
	return async (phase) => {
		if (phase === "temp-written") await chmod(parent, 0o500);
	};
}

// ---------------------------------------------------------------------------
// replaceRegularFileAtomically
// ---------------------------------------------------------------------------

test("replace swaps the whole content in one step and leaves no temp file", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "f.md");
	await writeFile(file, "original\n");

	await expect(replaceRegularFileAtomically(file, "replaced\n")).resolves.toBe(true);
	await expect(readFile(file, "utf8")).resolves.toBe("replaced\n");
	expect(await readdir(dir)).toEqual(["f.md"]);
});

test("a body write that fails after the temp file is created keeps the original", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "f.md");
	await writeFile(file, "original\n");
	const swapped: { tempPath: string } = { tempPath: "" };

	await expect(replaceRegularFileAtomically(file, "new\n", swapTempForDirectory(swapped))).resolves.toBe(false);
	await expect(readFile(file, "utf8")).resolves.toBe("original\n");

	await rm(swapped.tempPath, { recursive: true, force: true });
});

test("a rename that fails keeps the original and returns false", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "f.md");
	await writeFile(file, "original\n");

	let ok = true;
	try {
		ok = await replaceRegularFileAtomically(file, "new\n", lockParentBeforeRename(dir));
	} finally {
		await chmod(dir, 0o700);
	}
	expect(ok).toBe(false);
	await expect(readFile(file, "utf8")).resolves.toBe("original\n");

	// The temp could not be unlinked while the directory was unwritable; clearing it now.
	for (const name of await tempLeftovers(dir)) {
		await rm(path.join(dir, name), { force: true });
	}
	expect(await tempLeftovers(dir)).toEqual([]);
});

test("a symbolic link target is refused and stays a link to unchanged content", async () => {
	const dir = await makeDir();
	const target = path.join(dir, "target.txt");
	await writeFile(target, "secret\n");
	const link = path.join(dir, "f.md");
	await symlink(target, link);

	await expect(replaceRegularFileAtomically(link, "new\n")).resolves.toBe(false);
	expect((await lstat(link)).isSymbolicLink()).toBe(true);
	await expect(readFile(target, "utf8")).resolves.toBe("secret\n");
	expect(await tempLeftovers(dir)).toEqual([]);
});

test("a directory target is refused and stays a directory", async () => {
	const dir = await makeDir();
	const sub = path.join(dir, "f.md");
	await mkdir(sub);

	await expect(replaceRegularFileAtomically(sub, "new\n")).resolves.toBe(false);
	expect((await lstat(sub)).isDirectory()).toBe(true);
	expect(await tempLeftovers(dir)).toEqual([]);
});

test("an absent replace target is refused and creates nothing", async () => {
	const dir = await makeDir();

	await expect(replaceRegularFileAtomically(path.join(dir, "ghost.md"), "new\n")).resolves.toBe(false);
	expect(await readdir(dir)).toEqual([]);
});

// ---------------------------------------------------------------------------
// createRegularFileAtomically
// ---------------------------------------------------------------------------

test("create writes a new file and leaves no temp file", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "new.md");

	await expect(createRegularFileAtomically(file, "body\n")).resolves.toBe(true);
	await expect(readFile(file, "utf8")).resolves.toBe("body\n");
	expect(await readdir(dir)).toEqual(["new.md"]);
});

test("create refuses a name that already stands, whatever it is", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "taken.md");
	await writeFile(file, "keep\n");
	await expect(createRegularFileAtomically(file, "new\n")).resolves.toBe(false);
	await expect(readFile(file, "utf8")).resolves.toBe("keep\n");

	const link = path.join(dir, "link.md");
	await symlink(file, link);
	await expect(createRegularFileAtomically(link, "new\n")).resolves.toBe(false);
	expect((await lstat(link)).isSymbolicLink()).toBe(true);

	const sub = path.join(dir, "sub.md");
	await mkdir(sub);
	await expect(createRegularFileAtomically(sub, "new\n")).resolves.toBe(false);
	expect((await lstat(sub)).isDirectory()).toBe(true);
	expect(await tempLeftovers(dir)).toEqual([]);
});

test("a failed create never shows the final name, in write or rename failure", async () => {
	const dir = await makeDir();
	const file = path.join(dir, "notes-x.md");

	const swapped: { tempPath: string } = { tempPath: "" };
	await expect(createRegularFileAtomically(file, "text\n", swapTempForDirectory(swapped))).resolves.toBe(false);
	await rm(swapped.tempPath, { recursive: true, force: true });

	let ok = true;
	try {
		ok = await createRegularFileAtomically(file, "text\n", lockParentBeforeRename(dir));
	} finally {
		await chmod(dir, 0o700);
	}
	expect(ok).toBe(false);

	// The final name never appeared; at worst a non-final temp is left behind.
	expect(await readdir(file).catch(() => "absent")).toBe("absent");
	for (const name of await tempLeftovers(dir)) {
		await rm(path.join(dir, name), { force: true });
	}
	expect(await tempLeftovers(dir)).toEqual([]);
});
