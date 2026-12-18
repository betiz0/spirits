/**
 * Lock-stepped writes to pi's global settings file.
 *
 * The extension API hands out settings but never takes them back, so persisting a choice means
 * writing the file pi itself writes. Doing that safely is a matter of following the same procedure
 * pi follows (`FileSettingsStorage.withLock` and `SettingsManager.persistScopedSettings` in
 * `core/settings-manager.ts`): take a proper-lockfile lock on the settings path with
 * `{ realpath: false }`, retry while another holder has it, read what is on disk under the lock,
 * merge *only* the fields being changed, write, release. Unknown keys survive because the merge
 * starts from the file's current content, which is what lets `models.strong` and `models.role` live
 * next to pi's own keys.
 *
 * `withFileMutationQueue` is deliberately not used: it serializes writes inside one process, while
 * the writer that matters here is a different spirits process — another `spirits` run, or the host it
 * spawns, sharing the same agent dir. Only the file lock is inter-process.
 *
 * Two files are written: pi's global file and the project file the session's working directory holds
 * at `.spirits/settings.json` (the default write target of `/spirits-role`). A project write is refused
 * when its resolved path — through symlinks included — leaves the working directory, so a project save
 * and an `unset` can never change a file another scope owns. The lock and the write of a project write
 * go to the very landing path the boundary check verified, and the check runs again under that lock:
 * a link that moves after the inspection cannot carry the write past the boundary (d-verify2 C-2).
 */

import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { lockSync } from "proper-lockfile";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { SETTINGS_FILE_NAME, type SettingsScope, SPIRITS_CONFIG_DIR_NAME } from "../constants.ts";

/** Lock retries before giving up, and the pause between them. Pi's own numbers. */
const MAX_LOCK_ATTEMPTS = 10;
const LOCK_RETRY_DELAY_MS = 20;

/** Lock options matching pi: the settings path is used as given, never resolved through a symlink. */
const LOCK_OPTIONS = { realpath: false } as const;

/**
 * The settings file a write lands in: the project file of the session's working directory, or pi's
 * global file when the write chose the user scope explicitly. The read provenance names the same two
 * files with the same vocabulary ({@link SettingsScope} in `constants.ts`), because a write to one
 * scope and the item it answers live in one pair of files.
 */
export type SettingsWriteScope = SettingsScope;

/** Fields to persist. A plain-object value merges into the object on disk key by key. */
export type SettingsPatch = Readonly<Record<string, unknown>>;

/** Inputs of one write. `settingsPath` is injectable so a test drives the same code pi would run. */
export interface SettingsWriteOptions {
	settingsPath: string;
	fields: SettingsPatch;
	/**
	 * Runs under the lock, before the file is read: a refusal here aborts the write. The project writers
	 * use it to re-verify the verified landing path (d-verify2 C-2); the global writers have no check.
	 */
	confirmUnderLock?: () => void;
}

/**
 * A nested settings location, spelled the way the settings file nests:
 * `[SETTINGS_KEY_MODELS, SETTINGS_KEY_STEPS, "opsx-propose", "role"]`. At least one element.
 */
export type SettingsPath = readonly string[];

/** Inputs of one path-addressed write. `value` of `undefined` deletes the key the path names. */
export interface SettingsPathWriteOptions {
	settingsPath: string;
	path: SettingsPath;
	value: unknown;
	/** Runs under the lock, before the file is read; a refusal aborts the write (d-verify2 C-2). */
	confirmUnderLock?: () => void;
}

/** Inputs of one path-addressed read of a file's own content. */
export interface SettingsPathReadOptions {
	settingsPath: string;
	path: SettingsPath;
	/** Runs under the lock, before the file is read; a refusal aborts the operation (d-verify2 C-2). */
	confirmUnderLock?: () => void;
}

/** Remove the byte-order mark the way pi does before parsing the settings file. */
function stripBom(text: string): string {
	return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isErrorCode(error: unknown, code: string): boolean {
	return (
		typeof error === "object" && error !== null && "code" in error && String((error as { code?: unknown }).code) === code
	);
}

function sleepSync(ms: number): void {
	const start = Date.now();
	while (Date.now() - start < ms) {
		// Busy wait, exactly like pi's synchronous retry: the callers are extension command handlers
		// that already run to completion before the session continues.
	}
}

/**
 * Take the settings lock, retrying while another process holds it.
 *
 * `ELOCKED` is the contention pi retries too; anything else (including a lock that will never be
 * released) is raised so the caller sees a failed write instead of a silently lost one.
 */
function acquireLockWithRetry(path: string): () => void {
	let lastError: unknown;
	for (let attempt = 1; attempt <= MAX_LOCK_ATTEMPTS; attempt++) {
		try {
			return lockSync(path, LOCK_OPTIONS);
		} catch (error) {
			if (!isErrorCode(error, "ELOCKED") || attempt === MAX_LOCK_ATTEMPTS) throw error;
			lastError = error;
			sleepSync(LOCK_RETRY_DELAY_MS);
		}
	}
	throw (lastError as Error) ?? new Error(`could not lock ${path}`);
}

/** Merge one patch into the settings object read from disk, changing only the patched fields. */
function mergeFields(current: Record<string, unknown>, fields: SettingsPatch): Record<string, unknown> {
	const merged: Record<string, unknown> = { ...current };
	for (const [field, value] of Object.entries(fields)) {
		if (isPlainObject(value)) {
			const base = isPlainObject(current[field]) ? (current[field] as Record<string, unknown>) : {};
			merged[field] = { ...base, ...value };
		} else {
			merged[field] = value;
		}
	}
	return merged;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse settings-file text: the BOM strip, the JSON parse, and the object check. Invalid content raises. */
export function parseSettingsText(settingsPath: string, text: string): Record<string, unknown> {
	if (text.trim() === "") return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(stripBom(text));
	} catch (error) {
		throw new Error(
			`${settingsPath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}. Refusing to overwrite it.`,
		);
	}
	if (!isPlainObject(parsed)) throw new Error(`${settingsPath} does not hold a settings object.`);
	return parsed;
}

/** Read the settings file as an object. Absent or empty reads as `{}`; invalid JSON raises. */
export function readSettingsFile(settingsPath: string): Record<string, unknown> {
	if (!existsSync(settingsPath)) return {};
	return parseSettingsText(settingsPath, readFileSync(settingsPath, "utf-8"));
}

/**
 * Read the settings file under the lock and hand the content to `decide`.
 *
 * The lock is taken *before* the file is read, and a file that does not exist is not created until
 * there is something to write into it. Both halves matter for the same reason: proper-lockfile locks
 * `${path}.lock`, which it makes itself, so the settings file need not exist to be locked — and a
 * writer that created `{}` on its way to the lock could land an empty settings file over a first write
 * another process had just finished, or leave a file behind when it won the lock and found nothing to
 * write. Reading under the lock is what makes the existence check and the read one atomic fact.
 *
 * The transform returning `undefined` is the one case the file is not rewritten, which is what lets a
 * write that turns out to change nothing leave the file's bytes and modification time alone. A file
 * that does not exist and a merge that produced nothing are the same case: there is no content to
 * create.
 */
function mutateUnderLock(
	settingsPath: string,
	transform: (current: Record<string, unknown>) => Record<string, unknown> | undefined,
	confirmUnderLock?: () => void,
): Record<string, unknown> | undefined {
	const dir = dirname(settingsPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

	const release = acquireLockWithRetry(settingsPath);
	try {
		// The check runs under the lock, before the file is read: what it verifies is the path this call
		// locks and writes, so the boundary judgment carries into the actual write (d-verify2 C-2).
		if (confirmUnderLock) confirmUnderLock();
		const existed = existsSync(settingsPath);
		const merged = transform(readSettingsFile(settingsPath));
		if (merged === undefined) return undefined;
		if (!existed && Object.keys(merged).length === 0) return merged;
		writeFileSync(settingsPath, JSON.stringify(merged, null, 2), "utf-8");
		return merged;
	} finally {
		release();
	}
}

/** Read the settings file, transform it under the lock, and write the result back. */
function writeUnderLock(
	settingsPath: string,
	transform: (current: Record<string, unknown>) => Record<string, unknown>,
	confirmUnderLock?: () => void,
): Record<string, unknown> {
	// The transforms behind this call always answer with an object; the `undefined` case belongs to the
	// conditional `unset` below, which is the only writer allowed to leave the file alone.
	return mutateUnderLock(settingsPath, transform, confirmUnderLock) as Record<string, unknown>;
}

/**
 * The lock-stepped read-modify-write of a small JSON record file, shared with the role approvals record
 * so the two stores keep one lock discipline: the lock precedes the read, an unreadable file raises
 * instead of being replaced, and a transform that answers `undefined` leaves the bytes alone.
 */
export function mutateRecordUnderLock(
	recordPath: string,
	transform: (current: Record<string, unknown>) => Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
	return mutateUnderLock(recordPath, transform);
}

/** Merge `fields` into the settings file and return the written object. */
export function patchSettingsFile(options: SettingsWriteOptions): Record<string, unknown> {
	return writeUnderLock(options.settingsPath, (current) => mergeFields(current, options.fields), options.confirmUnderLock);
}

/**
 * Change exactly one nested key of a settings object, and return a new object.
 *
 * `mergeFields` is a one-level merge, so `{ models: { steps: { a: { role } } } }` would replace every
 * other step. A path write instead copies each object along the path and touches the one key it names
 * — which is what lets a step setting live beside its siblings and pi's own keys. A value of
 * `undefined` deletes the key and leaves the rest of its object alone; a path that runs through a
 * non-object replaces that branch, because there is nothing to keep inside it. An absent path element
 * on a delete is a no-op, so an `unset` of something never set costs nothing.
 *
 * `current` is `unknown` because the other caller is the host's settings object, which declares the
 * keys pi knows and passes the rest through; anything that is not an object reads as an empty one.
 */
export function writePathValue(current: unknown, path: SettingsPath, value: unknown): Record<string, unknown> {
	if (path.length === 0) throw new Error("a settings path needs at least one key");
	const base = isPlainObject(current) ? current : {};
	const [head, ...rest] = path;
	if (rest.length === 0) {
		const next: Record<string, unknown> = { ...base };
		if (value === undefined) delete next[head];
		else next[head] = value;
		return next;
	}
	const branch = isPlainObject(base[head]) ? (base[head] as Record<string, unknown>) : undefined;
	if (branch === undefined && value === undefined) return { ...base };
	return { ...base, [head]: writePathValue(branch ?? {}, rest, value) };
}

/** Change exactly one nested key of the settings file. `value` of `undefined` deletes it. */
export function patchSettingsPath(options: SettingsPathWriteOptions): Record<string, unknown> {
	return writeUnderLock(options.settingsPath, (current) => writePathValue(current, options.path, options.value), options.confirmUnderLock);
}

/**
 * Read the file while holding its lock, and ask one question of the content.
 *
 * A reader that took no lock could answer from bytes another process is replacing, and the question this one
 * serves is whether there is anything to write. A directory that is not there holds no file, and a reader
 * must not create one: the writers make the directory because they are about to fill it.
 */
function readUnderLock<T>(settingsPath: string, ask: (current: Record<string, unknown>) => T): T {
	if (!existsSync(dirname(settingsPath))) return ask({});
	const release = acquireLockWithRetry(settingsPath);
	try {
		return ask(readSettingsFile(settingsPath));
	} finally {
		release();
	}
}

/** Whether a settings object holds the key this path names, whatever value sits under it. */
export function holdsSettingsPath(current: unknown, path: SettingsPath): boolean {
	if (path.length === 0) throw new Error("a settings path needs at least one key");
	let node: unknown = current;
	for (const key of path) {
		if (!isPlainObject(node) || !Object.hasOwn(node, key)) return false;
		node = node[key];
	}
	return true;
}

/**
 * Whether the settings file holds the key this path names, read under the writers' own lock.
 *
 * The value under the key does not matter: a value pi will not interpret is still a key a delete removes.
 *
 * A file that will not read answers true rather than false. Absent is a fact about the file; a read that
 * raised is not, and answering "nothing to delete" would leave the key in place without ever telling anyone.
 * Asking for the write is what reports the reason.
 */
export function settingsPathExists(options: SettingsPathReadOptions): boolean {
	if (!existsSync(options.settingsPath)) return false;
	try {
		return readUnderLock(options.settingsPath, (current) => holdsSettingsPath(current, options.path));
	} catch {
		return true;
	}
}

/** pi's global settings path, resolved through pi's own agent-dir lookup. */
export function globalSettingsPath(): string {
	return join(getAgentDir(), SETTINGS_FILE_NAME);
}

/**
 * The project settings path: `<cwd>/.spirits/settings.json`, spelled with the same config directory
 * name the install root uses. The working directory is the only base — neither the Git root nor a
 * parent directory is searched (design Decision 1 of `add-project-role-settings`).
 */
export function projectSettingsPath(cwd: string): string {
	return join(cwd, SPIRITS_CONFIG_DIR_NAME, SETTINGS_FILE_NAME);
}

/** True when `target` is `root` itself or a path below it, matched on separators. */
function isWithin(root: string, target: string): boolean {
	const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
	return target === root || target.startsWith(prefix);
}

/**
 * How many link hops the landing path may take before the guard gives up. A chain that does not settle
 * within it — a symlink cycle included — is a path whose safety cannot be confirmed, and the write is
 * refused rather than followed forever (d-verify1 C-2).
 */
const MAX_LINK_DEPTH = 16;

/**
 * The path a write to `target` would actually land on, following every symlink the way the operating
 * system does — including a final element that is a link to a file that is not there yet. `existsSync`
 * reads such a link as an absent file, while the write still creates it at the link's target, so the
 * walk stops at the deepest entry that exists as a directory entry (`lstatSync` sees the dangling link)
 * and resolves from there (d-verify1 C-2).
 *
 * The names below the deepest existing entry exist nowhere yet and so cannot be links; they ride along
 * under whatever the entry resolves to. An entry whose kind cannot be read, or a chain that does not
 * settle, answers a refusal: a path whose safety cannot be confirmed is not written.
 */
function landingPath(target: string, depth: number): string {
	if (depth > MAX_LINK_DEPTH) {
		throw new Error(`the settings path ${target} does not settle through its links; refusing to write it`);
	}
	let probe = target;
	for (;;) {
		let stats;
		try {
			stats = lstatSync(probe);
		} catch (error) {
			if (!isErrorCode(error, "ENOENT")) {
				throw new Error(
					`the settings path ${target} cannot be inspected: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
			const parent = dirname(probe);
			if (parent === probe) {
				throw new Error(`the settings path ${target} has no existing parent; refusing to write it`);
			}
			probe = parent;
			continue;
		}
		if (!stats.isSymbolicLink()) {
			// An entry that exists and is not a link: where it lives is decided by its ancestors, which
			// `realpathSync` resolves, and the names below it are new.
			const real = realpathSync(probe);
			return probe === target ? real : join(real, relative(probe, target));
		}
		// The deepest existing entry is a link, so the write follows it wherever it points, created or
		// not. The names below the link ride along under the link's own target, and the resolution
		// repeats there.
		const below = relative(probe, target);
		return landingPath(join(resolve(dirname(probe), readlinkSync(probe)), below), depth + 1);
	}
}

/**
 * The verified destination of one project write: the landing path the lock and the write use, and the
 * check that runs under that lock before the file is read.
 *
 * The inspection and the write are tied to one path (d-verify2 C-2): the write lands on the very path
 * the boundary check verified — not on the spelling the caller named — so a link that moves after the
 * inspection cannot carry the write to a place the check never looked, and {@link
 * ProjectWriteTarget.confirmUnchanged} re-runs the resolution under the lock and refuses the write
 * when the spelling no longer lands on the verified path. A project save and an `unset` must not
 * change a file another scope owns (design Decision 1 of `add-project-role-settings`); anything the
 * inspection cannot confirm lands nowhere.
 */
export interface ProjectWriteTarget {
	/** The landing path the lock and the write go to, verified to be inside the working directory. */
	settingsPath: string;
	/** Re-runs the resolution under the lock: refuses when the verified landing path is no longer it. */
	confirmUnchanged(): void;
}

export function planProjectWriteTarget(cwd: string): ProjectWriteTarget {
	const target = projectSettingsPath(cwd);
	const root = realpathSync(cwd);
	const landing = landingPath(target, 0);
	if (!isWithin(root, landing)) {
		throw new Error(
			`the project settings path points outside the working directory: ${target} resolves to ${landing}, outside ${root}`,
		);
	}
	return {
		settingsPath: landing,
		confirmUnchanged(): void {
			// The write is about to land on `landing`; the same resolution the operating system would
		// run, re-run here: a different answer means the links moved between the inspection and the
		// lock, and the boundary judgment no longer describes the path being written.
			const again = landingPath(target, 0);
			if (again !== landing) {
				throw new Error(
					`the project settings path changed under the lock: ${target} resolves to ${again}, not to the verified ${landing}; refusing to write`,
				);
			}
		},
	};
}

/** Merge `fields` into pi's global settings file. */
export function patchGlobalSettings(fields: SettingsPatch): Record<string, unknown> {
	return patchSettingsFile({ settingsPath: globalSettingsPath(), fields });
}

/**
 * Change exactly one nested key of pi's global settings file, deleting it when `value` is
 * `undefined`. This is the only writer a nested spirits key should go through.
 */
export function patchGlobalSettingsPath(path: SettingsPath, value: unknown): Record<string, unknown> {
	return patchSettingsPath({ settingsPath: globalSettingsPath(), path, value });
}

/**
 * Whether pi's global settings file holds the key this path names.
 *
 * The one settings read that is not a question about what a session runs on: it answers what the global file
 * holds, under the lock the global writers take, so an unset asks about the file it is about to change.
 */
export function globalSettingsPathExists(path: SettingsPath): boolean {
	return settingsPathExists({ settingsPath: globalSettingsPath(), path });
}

/**
 * Delete one key of pi's global settings file when that file holds it, and answer whether it deleted.
 *
 * The question and the delete share one lock, which is the point of the pair: a reader that answered first
 * and deleted afterwards let another process take the key away in between, and the delete that followed
 * rewrote the same bytes and moved the modification time (design Decision 8). A transform that answers
 * `undefined` is the case `mutateUnderLock` leaves the file alone, so the absent key costs no write.
 */
export function deleteGlobalSettingsPathIfPresent(path: SettingsPath): boolean {
	return deleteSettingsPathIfPresent({ settingsPath: globalSettingsPath(), path });
}

/**
 * Delete one nested key of a settings file at `settingsPath` when that file holds it, and answer whether
 * it deleted. The same one-lock pair as the global delete above, for either scope's file.
 */
export function deleteSettingsPathIfPresent(options: SettingsPathReadOptions): boolean {
	return (
		mutateUnderLock(
			options.settingsPath,
			(current) => (holdsSettingsPath(current, options.path) ? writePathValue(current, options.path, undefined) : undefined),
			options.confirmUnderLock,
		)
		!== undefined
	);
}

// ---------------------------------------------------------------------------
// The project scope: `<cwd>/.spirits/settings.json`, guarded to the working directory
// ---------------------------------------------------------------------------

/** Merge `fields` into the project settings file, refusing a write that leaves the working directory. */
export function patchProjectSettings(options: { cwd: string; fields: SettingsPatch }): Record<string, unknown> {
	const plan = planProjectWriteTarget(options.cwd);
	return patchSettingsFile({ settingsPath: plan.settingsPath, fields: options.fields, confirmUnderLock: plan.confirmUnchanged });
}

/**
 * Change exactly one nested key of the project settings file, deleting it when `value` is `undefined`.
 * The containment guard runs before the lock, so a refused write touches no file in any scope.
 */
export function patchProjectSettingsPath(options: { cwd: string; path: SettingsPath; value: unknown }): Record<string, unknown> {
	const plan = planProjectWriteTarget(options.cwd);
	return patchSettingsPath({ settingsPath: plan.settingsPath, path: options.path, value: options.value, confirmUnderLock: plan.confirmUnchanged });
}

/** Whether the project settings file holds the key this path names. A read, so the guard does not run. */
export function projectSettingsPathExists(options: { cwd: string; path: SettingsPath }): boolean {
	return settingsPathExists({ settingsPath: projectSettingsPath(options.cwd), path: options.path });
}

/**
 * Delete one key of the project settings file when that file holds it, and answer whether it deleted.
 * The containment guard runs before the lock, like every project write.
 */
export function deleteProjectSettingsPathIfPresent(options: { cwd: string; path: SettingsPath }): boolean {
	const plan = planProjectWriteTarget(options.cwd);
	return deleteSettingsPathIfPresent({ settingsPath: plan.settingsPath, path: options.path, confirmUnderLock: plan.confirmUnchanged });
}
