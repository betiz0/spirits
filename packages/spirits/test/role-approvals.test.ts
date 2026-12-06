/**
 * The project role settings approvals record (`test/role-approvals.test.ts` in the task list).
 *
 * The record is a small JSON file in the agent directory keyed by working directory, holding the sha256
 * of the project settings content the user approved. These cases drive the production functions against
 * real temp files, so the lock, the merge, and the fail-closed reads are the ones the product runs
 * (design Decision 3 of `add-project-role-settings`).
 *
 * The approval decision and the resolution share one read (d-verify1 C-1): every decision below hands
 * over {@link readProjectContent}'s answer for the file's current bytes, the way the reader does.
 */

import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approveRoleSettings, readProjectContent, readRoleApproval } from "../src/commands/role-approvals.ts";

const tempDirs: string[] = [];
function tempDir(name: string): string {
	const dir = mkdtempSync(join(tmpdir(), `spirits-${name}-`));
	tempDirs.push(dir);
	return dir;
}

afterAll(() => {
	for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

/** The paths one approval decision needs. */
interface ApprovalPaths {
	cwd: string;
	projectPath: string;
	approvalsPath: string;
}

/** A working directory with its own project settings file, the shape one approval is about. */
function project(name: string, content?: string): ApprovalPaths {
	const dir = tempDir(name);
	const cwd = join(dir, "work");
	const projectPath = join(cwd, ".spirits", "settings.json");
	// The directory is always there; only the file may be missing, which is the absent-approval case.
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	if (content !== undefined) writeFileSync(projectPath, content, "utf-8");
	return { cwd, projectPath, approvalsPath: join(dir, "role-approvals.json") };
}

/** The decision's inputs: the one read of the file's current bytes and the record path. */
function inputs(paths: ApprovalPaths): { cwd: string; content: ReturnType<typeof readProjectContent>; approvalsPath: string } {
	return { cwd: paths.cwd, content: readProjectContent(paths.projectPath), approvalsPath: paths.approvalsPath };
}

/** Read the approval state of the file's current bytes, the way the reader reads it. */
function readApproval(paths: ApprovalPaths): ReturnType<typeof readRoleApproval> {
	return readRoleApproval(inputs(paths));
}

/** Record the file's current bytes as approved, the way the reader approves them. */
function approve(paths: ApprovalPaths): ReturnType<typeof approveRoleSettings> {
	return approveRoleSettings(inputs(paths));
}

// spec scenario "一覧を見て戻れば承認される" のストア側: 承認の保存と再読込。
test("an approval is saved and read back", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-round-trip", JSON.stringify({ models: { role: "strong" } }));
	const options = { cwd, projectPath, approvalsPath };

	expect(approve(options)).toEqual({ ok: true });
	expect(readApproval(options)).toEqual({ state: "approved" });
	// The record is a plain JSON file in the agent directory's shape: one key per working directory.
	const record = JSON.parse(readFileSync(approvalsPath, "utf-8")) as Record<string, unknown>;
	expect(Object.keys(record)).toHaveLength(1);
	expect(Object.values(record)[0]).toMatch(/^[0-9a-f]{64}$/);
});

// spec scenario "再起動では承認が引き継がれる": the record outlives the process that wrote it — a new
// read from a fresh store sees the same approval, because the record is the only state there is.
test("a fresh reader sees the approval the record holds", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-restart", "{}");
	const options = { cwd, projectPath, approvalsPath };

	approve(options);
	// The same pair read twice agrees, and a reader that never approved still reads approved: the file
	// is the state, not the session.
	expect(readApproval(options).state).toBe("approved");
	expect(readApproval(options).state).toBe("approved");
});

// 承認の cwd 別分离: one record file, two working directories, one approval each way.
test("approvals are keyed per working directory", () => {
	const base = tempDir("approval-two-cwds");
	const cwdA = join(base, "a");
	const cwdB = join(base, "b");
	const projectA = join(cwdA, ".spirits", "settings.json");
	const projectB = join(cwdB, ".spirits", "settings.json");
	mkdirSync(join(cwdA, ".spirits"), { recursive: true });
	mkdirSync(join(cwdB, ".spirits"), { recursive: true });
	writeFileSync(projectA, JSON.stringify({ models: { role: "strong" } }), "utf-8");
	writeFileSync(projectB, JSON.stringify({ models: { role: "normal" } }), "utf-8");
	const approvalsPath = join(base, "role-approvals.json");
	const pathsA: ApprovalPaths = { cwd: cwdA, projectPath: projectA, approvalsPath };
	const pathsB: ApprovalPaths = { cwd: cwdB, projectPath: projectB, approvalsPath };

	expect(approve(pathsA)).toEqual({ ok: true });
	// B is approved for its own content, and A's approval says nothing about B.
	expect(readApproval(pathsB).state).toBe("unapproved");
	expect(approve(pathsB).ok).toBe(true);
	expect(readApproval(pathsA).state).toBe("approved");
	expect(readApproval(pathsB).state).toBe("approved");
	// Changing A's content expires A only.
	writeFileSync(projectA, JSON.stringify({ models: { role: "normal" } }), "utf-8");
	expect(readApproval(pathsA).state).toBe("expired");
	expect(readApproval(pathsB).state).toBe("approved");
});

// 不在センチネル: an approval of a project with no settings file, and a file that appears after it.
test("an approval without a file expires when a file appears", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-absent");
	const options = { cwd, projectPath, approvalsPath };

	expect(approve(options)).toEqual({ ok: true });
	// The file was not there and still is not: the approval covers the absence.
	expect(readApproval(options)).toEqual({ state: "approved" });

	writeFileSync(projectPath, JSON.stringify({ models: { strong: "compat-fake/fake-strong" } }), "utf-8");
	// The file appeared after the approval: a mismatch, and the record no longer covers the absence.
	expect(readApproval(options).state).toBe("expired");
	expect(approve(options)).toEqual({ ok: true });
	expect(readApproval(options)).toEqual({ state: "approved" });
});

// spec scenario "失効後に元の内容へ戻っても再承認が要る": the revocation stands after the file goes back.
test("a file that returns to the approved content stays unapproved until re-approved", () => {
	const first = '{"models":{"role":"strong"}}';
	const second = '{"models":{"role":"normal"}}';
	const { cwd, projectPath, approvalsPath } = project("approval-revert", first);
	const options = { cwd, projectPath, approvalsPath };

	approve(options);
	writeFileSync(projectPath, second, "utf-8");
	expect(readApproval(options).state).toBe("expired");
	// Back to the content that was approved: still not approved. The revocation is the fact, not the
	// current bytes.
	writeFileSync(projectPath, first, "utf-8");
	const reverted = readApproval(options);
	expect(reverted.state).toBe("unapproved");
	expect(reverted.reason).toContain("approve it again");
	// A new approval lifts it.
	expect(approve(options)).toEqual({ ok: true });
	expect(readApproval(options)).toEqual({ state: "approved" });
});

// d-verify1 C-3: the fact "different bytes were read" is kept apart from the parse failure. C1 approved
// → unparseable C2 observed → C1 again: still unapproved. The revocation was written the moment the
// different bytes were read, whatever C2 parsed to.
test("observing unparseable content revokes the approval and going back does not lift it", () => {
	const first = '{"models":{"role":"strong"}}';
	const { cwd, projectPath, approvalsPath } = project("approval-unparseable-revoke", first);
	const options = { cwd, projectPath, approvalsPath };

	approve(options);
	writeFileSync(projectPath, "{ not json", "utf8");
	// The bytes are not a settings object: unapproved, with the read failure as the diagnosis.
	const observed = readApproval(options);
	expect(observed.state).toBe("unapproved");
	expect(observed.reason).toContain("could not be read");
	// The revocation reached the record: the value it holds is an expiry marker, not the approval.
	const record = JSON.parse(readFileSync(approvalsPath, "utf-8")) as Record<string, unknown>;
	const value = Object.values(record)[0];
	expect(typeof value).toBe("object");
	expect((value as { expired?: string }).expired).toMatch(/^[0-9a-f]{64}$/);
	// Back to the approved content: the revocation the observation wrote stands.
	writeFileSync(projectPath, first, "utf8");
	const reverted = readApproval(options);
	expect(reverted.state).toBe("unapproved");
	expect(reverted.reason).toContain("approve it again");
	// A new approval lifts it.
	expect(approve(options)).toEqual({ ok: true });
	expect(readApproval(options)).toEqual({ state: "approved" });
});

// d-verify2 C-3: a revocation observed but not persisted must not lapse. A record that refuses the
// write (here: the file is read-only, so the lock and the read work and the overwrite does not) keeps
// the old approval, yet the hold answers until the record takes the revocation again: the file going
// back to the approved content reads as the revocation, and the failed revocation reaches the record
// as soon as the record is writable again.
test("a revocation that failed to record is held and re-applied before the record matches again", () => {
	const first = '{"models":{"role":"strong"}}';
	const second = '{"models":{"role":"normal"}}';
	const { cwd, projectPath, approvalsPath } = project("approval-revocation-held", first);
	const options = { cwd, projectPath, approvalsPath };

	approve(options);
	// The record refuses the write: read-only file, writable directory, so the lock and the read work.
	chmodSync(approvalsPath, 0o444);
	try {
		writeFileSync(projectPath, second, "utf-8");
		// The mismatch is observed and the update that would record the revocation fails: fail closed
		// reports unapproved, and the revocation is held for this process.
		const observed = readApproval(options);
		expect(observed.state).toBe("unapproved");
		expect(observed.reason).toBeTruthy();

		// The file goes back to the approved content. The old approval must not come back: the hold
		// answers with the comparison the record's marker would make.
		writeFileSync(projectPath, first, "utf-8");
		const reverted = readApproval(options);
		expect(reverted.state).toBe("unapproved");
		expect(reverted.reason).toContain("approve it again");
		// The record still holds the old approval — the revocation has not reached it.
		const held = JSON.parse(readFileSync(approvalsPath, "utf-8")) as Record<string, unknown>;
		expect(typeof Object.values(held)[0]).toBe("string");
	} finally {
		chmodSync(approvalsPath, 0o644);
	}

	// The record is writable again. The held revocation is re-applied before the next match: it reaches
	// the record, and the approval stays revoked.
	const recovered = readApproval(options);
	expect(recovered.state).toBe("unapproved");
	expect(recovered.reason).toContain("approve it again");
	const record = JSON.parse(readFileSync(approvalsPath, "utf-8")) as Record<string, unknown>;
	const value = Object.values(record)[0];
	expect(typeof value).toBe("object");
	expect((value as { expired?: string }).expired).toMatch(/^[0-9a-f]{64}$/);

	// Only a new approval lifts the revocation.
	expect(approve(options).ok).toBe(true);
	expect(readApproval(options).state).toBe("approved");
});

// d-verify2 W-4: the fingerprint is the file's raw bytes, not the decoded string. Two files whose bytes
// differ but decode to the same string are different content: an approval of one does not cover the
// other, and observing the other revokes.
test("content that decodes to the same string but has different bytes is different content", () => {
	const head = '{"models":{"normal":"';
	const tail = '"}}';
	// A lone continuation byte 0x80 is invalid UTF-8 and decodes to U+FFFD — the same character the
	// valid EF BF BD sequence decodes to, and both files parse as the same settings object.
	const validBytes = Buffer.from(`${head}\uFFFD${tail}`, "utf8");
	const otherBytes = Buffer.concat([Buffer.from(head, "utf8"), Buffer.from([0x80]), Buffer.from(tail, "utf8")]);
	expect(otherBytes.toString("utf8")).toBe(validBytes.toString("utf8"));
	expect(validBytes.equals(otherBytes)).toBe(false);

	const { cwd, projectPath, approvalsPath } = project("approval-byte-identity");
	const options = { cwd, projectPath, approvalsPath };
	writeFileSync(projectPath, validBytes);
	approve(options);
	expect(readApproval(options).state).toBe("approved");

	// The same decoded string, different bytes: the approval does not cover them.
	writeFileSync(projectPath, otherBytes);
	expect(readApproval(options).state).toBe("expired");
	// Back to the approved bytes: still the revocation, not the approval.
	writeFileSync(projectPath, validBytes);
	expect(readApproval(options).state).toBe("unapproved");
	expect(approve(options).ok).toBe(true);
	expect(readApproval(options).state).toBe("approved");
});

// d-verify1 C-1: the decision follows the content the caller was handed, not a second read of the
// file. The hash and the parse of one read are the pair the record compares and the resolution uses.
test("the approval decision uses the content it was handed, not a fresh read", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-same-read");
	const options = { cwd, projectPath, approvalsPath };

	writeFileSync(projectPath, '{"models":{"role":"strong"}}', "utf8");
	approve(options);
	// The read the resolution shares: the content's hash and parse.
	const content = readProjectContent(projectPath);
	// The file changes after that read. The decision made from the handed content still judges that
	// content: approved, and the record untouched by bytes no read of it covered.
	writeFileSync(projectPath, '{"models":{"role":"normal"}}', "utf8");
	expect(readRoleApproval({ cwd, content, approvalsPath }).state).toBe("approved");
	// A fresh read sees the new content and reports the change.
	expect(readApproval(options).state).toBe("expired");
});

// A record that will not parse is unapproved, and the read says so (fail closed).
test("an unreadable approvals record reads as unapproved", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-bad-record", "{}");
	writeFileSync(approvalsPath, "{ not json", "utf8");

	const read = readApproval({ cwd, projectPath, approvalsPath });
	expect(read.state).toBe("unapproved");
	expect(read.reason).toBeTruthy();
	// The broken record is not silently replaced by a read: the write is what fails or repairs it.
	expect(readFileSync(approvalsPath, "utf-8")).toBe("{ not json");
});

// A project settings file that will not parse cannot be approved, and reads as unapproved.
test("an unreadable project settings file is unapproved and cannot be approved", () => {
	const { cwd, projectPath, approvalsPath } = project("approval-bad-project");
	writeFileSync(projectPath, "{ not json", "utf8");
	const options = { cwd, projectPath, approvalsPath };

	expect(approve(options)).toEqual({ ok: false, reason: "the project settings file could not be read" });
	const read = readApproval(options);
	expect(read.state).toBe("unapproved");
	expect(read.reason).toContain("could not be read");
});

/**
 * Lock contention: the record is written under the same lock the settings writers take, so a writer that
 * cannot get the lock fails instead of writing over the holder, and two writers that both land keep both
 * keys. The child process is the same fixture the settings tests use, so the lock measured here is the
 * production lock.
 */
test("an approval that loses the lock fails and leaves the record alone", async () => {
	const dir = tempDir("approval-lock-contended");
	const approvalsPath = join(dir, "role-approvals.json");
	const cwd = join(dir, "work");
	const projectPath = join(cwd, ".spirits", "settings.json");
	mkdirSync(join(cwd, ".spirits"), { recursive: true });
	writeFileSync(projectPath, "{}", "utf-8");
	const proceed = join(dir, "failure-observed");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	const holder = Bun.spawn([process.execPath, child, approvalsPath, "other", "hold", proceed], { stdout: "ignore", stderr: "pipe" });
	await waitFor(() => existsSync(`${approvalsPath}.lock`), "the other process to hold the approvals lock");

	// The retry budget is spent because the lock was held, and the failure says so.
	const failed = approveRoleSettings({ cwd, content: readProjectContent(projectPath), approvalsPath });
	expect(failed.ok).toBe(false);
	expect(failed.reason).toBeTruthy();
	expect(existsSync(approvalsPath)).toBe(false);

	writeFileSync(proceed, "seen", "utf8");
	expect(await holder.exited).toBe(0);
	// The holder's key stands, and the approval can now land beside it.
	expect(JSON.parse(readFileSync(approvalsPath, "utf-8"))).toEqual({ other: "done" });
	expect(approveRoleSettings({ cwd, content: readProjectContent(projectPath), approvalsPath }).ok).toBe(true);
	const record = JSON.parse(readFileSync(approvalsPath, "utf-8")) as Record<string, unknown>;
	expect(record.other).toBe("done");
	expect(Object.keys(record)).toHaveLength(2);
}, 30_000);

// Two approvals at the same moment keep both working directories' entries and leave no lock behind.
test("two concurrent approvals keep both keys", async () => {
	const dir = tempDir("approval-concurrent");
	const approvalsPath = join(dir, "role-approvals.json");
	const child = join(import.meta.dir, "fixtures", "settings-writer-child.ts");

	const writers = ["first", "second"].map((key) =>
		Bun.spawn([process.execPath, child, approvalsPath, key, "write", "1"], { stdout: "pipe", stderr: "pipe" }),
	);
	const results = await Promise.all(writers.map((writer) => writer.exited));
	expect(results).toEqual([0, 0]);

	expect(JSON.parse(readFileSync(approvalsPath, "utf-8"))).toEqual({ first: "done", second: "done" });
	expect(existsSync(`${approvalsPath}.lock`)).toBe(false);
}, 30_000);

/**
 * Wait for a spawned process to reach a state, the way the settings tests do: the states themselves —
 * the lock directory present — are what the test waits on, not a guessed duration.
 */
async function waitFor(check: () => boolean, what: string, limitMs = 5_000): Promise<void> {
	const start = Date.now();
	while (!check()) {
		if (Date.now() - start > limitMs) throw new Error(`timed out waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
}