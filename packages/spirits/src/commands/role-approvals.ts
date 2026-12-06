/**
 * The approvals that let a project's role settings take part in resolution.
 *
 * A project settings file is a fact about a repository, and a repository can carry one anywhere. The
 * approval is the user's permission for *this machine, this working directory, this content*: the pair
 * of the working directory and the sha256 of the settings file's content, kept in the agent directory
 * beside pi's own trust record and written under the same lock discipline (design Decision 3 of
 * `add-project-role-settings`).
 *
 * What a record holds, per working directory:
 *
 * - the sha256 of the content the user approved, which resolution may use while the file still holds it;
 * - the absent sentinel, an approval of a project with no settings file at all, so a file that appears
 *   later reads as a mismatch instead of an approval;
 * - an expiry marker carrying the value the approval last covered, written the moment a read observes
 *   different content. It reports expired while the file differs from that value, and unapproved once
 *   the file goes back to it: an approval revoked by a change is not resurrected by undoing the change,
 *   and the only way past the marker is a new approval.
 *
 * Every failure reads as unapproved (fail closed): a record that will not read, a settings file that
 * will not read, and a record that will not write all leave the project out of resolution and say so.
 *
 * One read serves one decision (d-verify1 C-1): {@link readProjectContent} reads the file once and
 * answers the hash and the parse of the same bytes, and both functions here take that pair. The hash
 * the record compares and the content the resolution uses therefore describe one read, so an approval
 * covers exactly the content that was checked with it — never content a second read happened to find.
 * The hash covers the bytes as read, not their decoding (d-verify2 W-4): two files whose bytes differ
 * are different content even when their UTF-8 decodings land on the same string.
 *
 * A revocation an earlier read observed but could not persist is held for the life of the process and
 * re-applied before the record is matched again (d-verify2 C-3), so a stale approval does not come
 * back while the record still cannot take the revocation. The hold ends with the process: a restart
 * judges by the record on disk alone.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { ROLE_APPROVALS_FILE_NAME } from "../constants.ts";
import { mutateRecordUnderLock, parseSettingsText } from "./settings-store.ts";

/**
 * The record value that stands for the current content: the file was not there, and a file
 * that appears later must not match it.
 */
const ABSENT = "absent";

/** What `status` and the list show about the project settings file. */
export type ApprovalState = "approved" | "unapproved" | "expired";

/** One approval decision: the state as of this read, and why when the state is not a plain approval. */
export interface ApprovalRead {
	state: ApprovalState;
	/** Why resolution cannot use the project settings, when it cannot. */
	reason?: string;
}

/** The outcome of recording an approval: failure says why, and an approval that failed is no approval. */
export interface ApprovalWrite {
	ok: boolean;
	reason?: string;
}

/** The paths one approval decision needs. `approvalsPath` is injectable so a test drives a temp file. */
export interface RoleApprovalOptions {
	/** The session's working directory, the approval's key. */
	cwd: string;
	/**
	 * The project settings file's content from the one read the decision and the resolution share,
	 * built by {@link readProjectContent}.
	 */
	content: ProjectContentRead;
	/** The approvals record. Defaults to the agent directory's `role-approvals.json`. */
	approvalsPath?: string;
}

/**
 * The project settings file as one read: the four facts apart from each other.
 *
 * - `absent`: the file is not there, which the absent sentinel stands for.
 * - `unreadable`: the bytes could not be read at all. There is no hash, and the record keeps what it held.
 * - `unparseable`: the bytes were read and hashed but are not a settings object. Resolution will not use
 *   them, yet the hash is still a fact the record compares: an approval revoked by observing them does
 *   not come back when the bytes change again (d-verify1 C-3).
 * - `content`: the bytes read, hashed, and parsed — the pair the approval decision and the overlay share.
 */
export type ProjectContentRead =
	| { state: "absent" }
	| { state: "unreadable"; reason: string }
	| { state: "unparseable"; hash: string; reason: string }
	| { state: "content"; hash: string; content: Record<string, unknown> };

/**
 * Read the project settings file once, and answer the hash and the parse of the same bytes.
 *
 * "Reads" here is the domain reading, not just the disk one: a file that is not a settings object —
 * invalid JSON, a read refusal — is a file resolution will not use, and approving it would bless
 * content nothing can read (design Decision 5 of `add-project-role-settings`). The hash is of the bytes
 * as read, parseable or not, because the record compares bytes, and a parse failure is a fact about
 * the bytes' use, not about their identity.
 *
 * The bytes are hashed exactly as read and decoded once for the parse (d-verify2 W-4): hashing the
 * decoded string would make two files with different bytes that decode to the same string the same
 * content, and the identity the approval covers is the file's bytes, not their rendering.
 */
export function readProjectContent(projectPath: string): ProjectContentRead {
	if (!existsSync(projectPath)) return { state: "absent" };
	let bytes: Buffer;
	try {
		bytes = readFileSync(projectPath);
	} catch (error) {
		return { state: "unreadable", reason: error instanceof Error ? error.message : String(error) };
	}
	const hash = createHash("sha256").update(bytes).digest("hex");
	const text = bytes.toString("utf8");
	try {
		return { state: "content", hash, content: parseSettingsText(projectPath, text) };
	} catch (error) {
		return { state: "unparseable", hash, reason: error instanceof Error ? error.message : String(error) };
	}
}

/** The normalized key of one working directory: the resolved, symlink-followed path when it exists. */
function cwdKey(cwd: string): string {
	try {
		return realpathSync(cwd);
	} catch {
		return resolve(cwd);
	}
}

/**
 * Revocations observed but not yet persisted (d-verify2 C-3), keyed by the approvals record's path and
 * the working directory's key: a hold on one record says nothing about another. The value is the
 * approval the observed change revoked — the record value the revocation would overwrite.
 *
 * The hold lives for the life of the process. A revocation the record will not take must not lapse
 * just because the record stays broken: while it is held, the next read re-applies it before the
 * record answers anything, and a file that goes back to the approved content reads as the revocation
 * rather than as an approval. A restart holds nothing — the record on disk is the state there.
 */
const pendingRevocations = new Map<string, string>();

function pendingKey(approvalsPath: string, key: string): string {
	return `${resolve(approvalsPath)}\u0000${key}`;
}

/**
 * Re-apply a revocation an earlier read observed but could not persist, before the record is matched
 * again (d-verify2 C-3). The record is written only while it still holds the approval the revocation
 * covers: a record that moved on — a newer approval, a marker another writer persisted, no key at all
 * — needs nothing from the hold, and the hold is dropped. A record that still will not take the write
 * keeps the hold, and the answer below.
 *
 * Answers the held revocation when it is still held, and undefined when there was none or the record
 * took it.
 */
function retryHeldRevocation(approvalsPath: string, key: string): string | undefined {
	const heldKey = pendingKey(approvalsPath, key);
	const held = pendingRevocations.get(heldKey);
	if (held === undefined) return undefined;
	try {
		mutateRecordUnderLock(approvalsPath, (current) =>
			approvedValue(current[key]) === held ? { ...current, [key]: { expired: held } } : undefined,
		);
	} catch {
		return held;
	}
	pendingRevocations.delete(heldKey);
	return undefined;
}

/** The value a record holds for a cwd: the approved hash or the absent sentinel, or an expiry marker. */
function approvedValue(record: unknown): string | undefined {
	return typeof record === "string" ? record : undefined;
}

/** The value an approval last covered, read off an expiry marker. */
function expiredValue(record: unknown): string | undefined {
	if (typeof record !== "object" || record === null || Array.isArray(record)) return undefined;
	const value = (record as Record<string, unknown>).expired;
	return typeof value === "string" ? value : undefined;
}

/**
 * The state of one working directory's approval, read under the writers' lock, for the content the
 * caller read (d-verify1 C-1).
 *
 * The comparison and the overwrite that follow it are one locked operation, so two readers cannot
 * both report the mismatch and neither can lose the other cwd's record. The overwrite carries the
 * value the approval last covered, which is what keeps a file that went back to the approved content
 * reading as unapproved rather than approved: the revocation stands until a new approval (design
 * Decision 3 of `add-project-role-settings`).
 *
 * Content whose bytes are not a settings object reports as unapproved whatever the record holds —
 * resolution will not use it — and the observed bytes still revoke an approval of different bytes:
 * the fact "different bytes were read" is kept apart from the parse failure, so an approval does not
 * resurrect after the file goes back to the content that was approved (d-verify1 C-3).
 *
 * A revocation this read observes is held the moment the comparison decides it, and the hold is
 * re-applied before the record is matched again: when the record update that follows fails, the old
 * approval does not come back on the next read while the file sits on the approved content
 * (d-verify2 C-3).
 */
export function readRoleApproval(options: RoleApprovalOptions): ApprovalRead {
	const approvalsPath = options.approvalsPath ?? join(getAgentDir(), ROLE_APPROVALS_FILE_NAME);
	const key = cwdKey(options.cwd);
	const content = options.content;
	// The value the record compares against: the hash of the bytes read, or the absent sentinel. Bytes
	// that could not be read have no hash, and the record keeps what it held.
	const currentValue = content.state === "absent" ? ABSENT : content.state === "unreadable" ? undefined : content.hash;
	// The reason an unparseable file answers with: it is there and it will not read, which is the same
	// fact the reader reports for bytes that could not be read at all.
	const couldNotRead = content.state === "unparseable" ? "the project settings file could not be read" : undefined;

	// A revocation an earlier read observed but could not persist is re-applied before this read matches
	// the record (d-verify2 C-3). While the record still will not take it, the hold answers with the
	// same comparison the record's marker would make: the revocation stands whatever the file does next.
	const held = retryHeldRevocation(approvalsPath, key);
	if (held !== undefined) {
		if (content.state === "unreadable") return { state: "unapproved", reason: "the project settings file could not be read" };
		if (couldNotRead !== undefined) return { state: "unapproved", reason: couldNotRead };
		return held === currentValue
			? { state: "unapproved", reason: "the approval was revoked when the file changed; approve it again" }
			: { state: "expired", reason: "the file changed since it was approved" };
	}

	let read: ApprovalRead = { state: "unapproved" };
	// The revocation the transform below decided to record, set before the write that persists it: when
	// the write fails, this is what the hold keeps, so the revocation outlives the failed record update.
	let revocation: string | undefined;
	try {
		mutateRecordUnderLock(approvalsPath, (current) => {
			const record = current[key];
			if (content.state === "unreadable") {
				// A file whose bytes could not be read is unapproved, and not a fact about the record: the
				// record keeps what it held, and the diagnosis rides on the read.
				read = { state: "unapproved", reason: "the project settings file could not be read" };
				return undefined;
			}
			if (record === undefined) {
				read = couldNotRead === undefined ? { state: "unapproved" } : { state: "unapproved", reason: couldNotRead };
				return undefined;
			}
			const approved = approvedValue(record);
			const expired = expiredValue(record);
			if (approved === undefined && expired === undefined) {
				// Neither a value nor a marker: a record this reader cannot interpret. Fail closed as a
				// revocation of the current content, so only a new approval lifts it.
				read = { state: "unapproved", reason: "the approval record was not readable; approve it again" };
				revocation = currentValue;
				return { ...current, [key]: { expired: currentValue } };
			}
			if (expired !== undefined) {
				// The approval was revoked by an observed change. It reports expired while the file differs
				// from the value it covered, and unapproved once the file goes back to that value — the
				// revocation does not lift, and re-approval is the only way past it.
				read =
					expired === currentValue
						? couldNotRead === undefined
							? { state: "unapproved", reason: "the approval was revoked when the file changed; approve it again" }
							: { state: "unapproved", reason: couldNotRead }
						: couldNotRead === undefined
							? { state: "expired", reason: "the file changed since it was approved" }
							: { state: "unapproved", reason: couldNotRead };
				return undefined;
			}
			if (approved === currentValue) {
				// The same bytes the approval covers. An approval only ever records parsed content, so the
				// same bytes parse; the `couldNotRead` spelling is the defense against a hand-written record.
				read = couldNotRead === undefined ? { state: "approved" } : { state: "unapproved", reason: couldNotRead };
				return undefined;
			}
			// Different bytes: the approval is revoked and the record carries the value it last covered.
			// An unparseable file reports the read failure on top of the revocation, and the revocation
			// stands whatever the file becomes next (d-verify1 C-3).
			read = couldNotRead === undefined ? { state: "expired", reason: "the file changed since it was approved" } : { state: "unapproved", reason: couldNotRead };
			revocation = approved;
			return { ...current, [key]: { expired: approved } };
		});
	} catch (error) {
		// The record will not read or will not take the write: fail closed, and say so. An approvals file
		// that is not valid JSON costs the project layer until it is repaired, and nothing else. A
		// revocation the transform decided to record is held for this process, so the failed update does
		// not leave the old approval one file edit away from answering as approved (d-verify2 C-3).
		if (revocation !== undefined) pendingRevocations.set(pendingKey(approvalsPath, key), revocation);
		return { state: "unapproved", reason: error instanceof Error ? error.message : String(error) };
	}
	return read;
}

/**
 * Record the content of the project settings file as approved, under the writers' lock.
 *
 * The approval is of the content at this moment — the caller's screen may have edited the file just
 * before, and those edits are part of what gets approved — and the recorded hash is the hash of the
 * very bytes that were checked to parse (d-verify1 C-1). A file that will not read cannot be approved,
 * and a record that will not write is no approval: both answer a failure the caller reports instead of
 * treating the project as approved (design Decision 3 of `add-project-role-settings`).
 */
export function approveRoleSettings(options: RoleApprovalOptions): ApprovalWrite {
	const approvalsPath = options.approvalsPath ?? join(getAgentDir(), ROLE_APPROVALS_FILE_NAME);
	const key = cwdKey(options.cwd);
	const content = options.content;
	if (content.state === "unreadable" || content.state === "unparseable") {
		return { ok: false, reason: "the project settings file could not be read" };
	}
	const value = content.state === "absent" ? ABSENT : content.hash;
	try {
		mutateRecordUnderLock(approvalsPath, (current) => ({ ...current, [key]: value }));
	} catch (error) {
		return { ok: false, reason: error instanceof Error ? error.message : String(error) };
	}
	// A new approval supersedes a revocation an earlier read held: the record now carries the user's
	// latest decision, and there is nothing left to re-apply on its behalf.
	pendingRevocations.delete(pendingKey(approvalsPath, key));
	return { ok: true };
}