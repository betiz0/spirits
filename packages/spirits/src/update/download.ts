/**
 * Artifact download with streamed SHA256 verification.
 *
 * The checksum is fetched first; the artifact is then written to `destinationPath` while the hash
 * is computed. A mismatch (or any download failure) removes the partial file before throwing.
 */

import { open, rm } from "node:fs/promises";
import { fetchWithIdleTimeout } from "./timeout.ts";
import type { FetchLike } from "./types.ts";

/** SHA256 hex digest length in characters. */
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

/** Fields in a `sha256sum`-style checksum file are separated by whitespace. */
const CHECKSUM_FIELD_SEPARATOR = /\s+/;

/** Permission bits for the partial download; the caller raises them for executables or assets. */
const PARTIAL_FILE_MODE = 0o600;

/** Options accepted by `downloadVerifiedArtifact`. */
export interface DownloadVerifiedArtifactOptions {
	fetch: FetchLike;
	artifactUrl: string;
	checksumUrl: string;
	/** Path of the partial file; the caller owns its parent directory. */
	destinationPath: string;
	/** Idle timeout for each request. Unit: milliseconds. */
	timeoutMs: number;
}

/** Parse the expected sha256 from a `sha256sum`-style file; `undefined` when malformed. */
export function parseChecksumFile(text: string): string | undefined {
	const firstLine = text.split(/\r?\n/, 1)[0]?.trim() ?? "";
	if (firstLine.length === 0) return undefined;
	const [hash] = firstLine.split(CHECKSUM_FIELD_SEPARATOR);
	if (hash === undefined || !SHA256_HEX_PATTERN.test(hash)) return undefined;
	return hash.toLowerCase();
}

async function fetchOk(fetchImpl: FetchLike, url: string, timeoutMs: number): Promise<Response> {
	const response = await fetchWithIdleTimeout(fetchImpl, url, {}, timeoutMs);
	if (!response.ok) {
		throw new Error(`Request failed with HTTP ${response.status}.`);
	}
	return response;
}

/**
 * One `sha256sum`-style line in the form coreutils writes it: the 64-hex digest, exactly one space, a
 * one-character mode field (a space for text mode, `*` for binary mode), then the file name verbatim to
 * the end of the line. Nothing around the name is separator, so `hash  name ` names `name `, `hash   name`
 * names ` name`, and `hash  *name` (text mode) names `*name`; none of them names `name`.
 */
const CHECKSUM_ENTRY_PATTERN = /^([0-9a-f]{64}) (?:[ *])(.+)$/i;

/**
 * The digest `assetName` carries in a `sha256sum`-style list, or `undefined` when the list has no such entry.
 *
 * A list covers every asset of a release, so reading the first line answers for the wrong file once a
 * release attaches more than one. Entries are matched by name: the name is the text after the one-space
 * separator and the one-character mode field, in full and unmodified, so an entry for a differently named
 * file — an alias with a suffix, a trailing space, or a leading `*`, for example — is skipped rather than
 * read as the target. Only the LF or CRLF line ending is removed from a line. A directory prefix is
 * accepted.
 */
export function checksumEntryFor(text: string, assetName: string): string | undefined {
	for (const line of text.split(/\r?\n/)) {
		const entry = CHECKSUM_ENTRY_PATTERN.exec(line);
		if (entry === null) continue;
		const [, hash, name] = entry;
		if (hash === undefined || name === undefined) continue;
		if (name.slice(name.lastIndexOf("/") + 1) === assetName) return hash.toLowerCase();
	}
	return undefined;
}

/** Options accepted by `downloadChecksummedArtifact`. */
export interface DownloadChecksummedArtifactOptions {
	fetch: FetchLike;
	/** URL of the asset to download. */
	assetUrl: string;
	/** URL of a `sha256sum`-style list covering several assets of the same release. */
	checksumListUrl: string;
	/** The entry of that list whose digest belongs to `assetUrl`. */
	assetName: string;
	/** Path of the partial file; the caller owns its parent directory. */
	destinationPath: string;
	/** Idle timeout for each request. Unit: milliseconds. */
	timeoutMs: number;
}

/**
 * Download one asset of a release, verified by its own entry in that release's checksum list.
 *
 * The list is read first, so a release that does not publish the asset is refused before its bytes are
 * transferred. Everything after the digest is found is {@link downloadArtifactWithDigest}.
 */
export async function downloadChecksummedArtifact(options: DownloadChecksummedArtifactOptions): Promise<void> {
	const response = await fetchOk(options.fetch, options.checksumListUrl, options.timeoutMs);
	const expected = checksumEntryFor(await response.text(), options.assetName);
	if (expected === undefined) {
		throw new Error(`The checksum list has no SHA256 digest for ${options.assetName}.`);
	}
	await downloadArtifactWithDigest({
		fetch: options.fetch,
		artifactUrl: options.assetUrl,
		expectedSha256: expected,
		destinationPath: options.destinationPath,
		timeoutMs: options.timeoutMs,
	});
}

/** Options accepted by `downloadArtifactWithDigest`. */
export interface DownloadArtifactWithDigestOptions {
	fetch: FetchLike;
	artifactUrl: string;
	/** Expected SHA256 hex digest; the manifest path reads it directly instead of a checksum URL. */
	expectedSha256: string;
	/** Path of the partial file; the caller owns its parent directory. */
	destinationPath: string;
	/** Idle timeout for each request. Unit: milliseconds. */
	timeoutMs: number;
}

/**
 * Download an artifact, verify it against a digest the caller already has, and keep it.
 *
 * This is the shared half of `downloadVerifiedArtifact`: the streamed hash and the partial-file
 * cleanup live here so the manifest path and the checksum-URL path cannot drift.
 */
export async function downloadArtifactWithDigest(options: DownloadArtifactWithDigestOptions): Promise<void> {
	if (!SHA256_HEX_PATTERN.test(options.expectedSha256)) {
		throw new Error("The expected SHA256 digest is malformed.");
	}
	const expected = options.expectedSha256.toLowerCase();
	const response = await fetchOk(options.fetch, options.artifactUrl, options.timeoutMs);
	if (response.body === null) {
		throw new Error("The artifact download returned an empty response body.");
	}

	const hasher = new Bun.CryptoHasher("sha256");
	const reader = response.body.getReader();
	const handle = await open(options.destinationPath, "w", PARTIAL_FILE_MODE);
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
			await handle.write(bytes);
			hasher.update(bytes);
		}
	} catch (error) {
		await handle.close().catch(() => {});
		await rm(options.destinationPath, { force: true }).catch(() => {});
		throw error;
	}
	await handle.close();

	const actual = hasher.digest("hex");
	if (actual !== expected) {
		await rm(options.destinationPath, { force: true }).catch(() => {});
		throw new Error(`Checksum mismatch: expected ${expected}, got ${actual}.`);
	}
}

/**
 * Download an artifact and its checksum, verify the streamed hash, and keep the verified file.
 *
 * Throws on a non-OK response, an invalid checksum file, a mismatch, or an idle timeout. The
 * partial file is removed on every failure path.
 */
export async function downloadVerifiedArtifact(options: DownloadVerifiedArtifactOptions): Promise<void> {
	const checksumResponse = await fetchOk(options.fetch, options.checksumUrl, options.timeoutMs);
	const expected = parseChecksumFile(await checksumResponse.text());
	if (expected === undefined) {
		throw new Error("The checksum file does not contain a SHA256 digest.");
	}
	await downloadArtifactWithDigest({
		fetch: options.fetch,
		artifactUrl: options.artifactUrl,
		expectedSha256: expected,
		destinationPath: options.destinationPath,
		timeoutMs: options.timeoutMs,
	});
}
