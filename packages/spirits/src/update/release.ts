/**
 * Latest stable release resolution for one GitHub repository.
 *
 * The same release contract backs two fetches: spirits' own update, which is the newest non-draft,
 * non-prerelease `spirits-v*` release (the contract `scripts/install.sh` shares), and the OpenSpec CLI,
 * which reads a different repository under a different tag prefix and only accepts a release old enough
 * to have been used (`bundle-latest-openspec` D2). The age gate and the clock are therefore inputs; the
 * spirits call passes neither and keeps the behaviour it always had.
 */

import {
	DEFAULT_GITHUB_API_BASE_URL,
	DEFAULT_GITHUB_RELEASE_BASE_URL,
	ENV_UPDATE_API_BASE_URL,
	ENV_UPDATE_RELEASE_BASE_URL,
	type GitHubRepository,
	MS_PER_SECOND,
	RELEASE_TAG_PREFIX,
	SPIRITS_RELEASE_REPOSITORY,
} from "../constants.ts";
import { fetchWithIdleTimeout } from "./timeout.ts";
import type { EnvLike, FetchLike } from "./types.ts";

/** One GitHub API page holds at most 100 releases; one request suffices for the newest stable. */
const RELEASES_PAGE_SIZE = 100;

/** Accept header for the GitHub REST API. */
const GITHUB_ACCEPT_HEADER = "application/vnd.github+json";

/** A resolved release tag and its version. */
export interface StableRelease {
	/** Tag name, e.g. `spirits-v0.3.0` or `v2.9.0`. */
	tag: string;
	/** Version without the tag prefix, e.g. `0.3.0`. */
	version: string;
}

/** The rules a tag list, already narrowed to one repository's release tags, is selected under. */
export interface TagSelection {
	/**
	 * The shortest age of an eligible release. Unit: milliseconds.
	 *
	 * `0` accepts any age. With a gate, a release whose published date the payload does not carry in a
	 * readable form is not eligible: the gate cannot be confirmed, and the gate exists to refuse an
	 * unverified-fresh release rather than to fall open.
	 */
	minAgeMs: number;
	/** Milliseconds since the epoch to measure the age against. */
	nowMs: number;
}

/** Options accepted by `resolveLatestStableRelease`. */
export interface ResolveReleaseOptions {
	env: EnvLike;
	fetch: FetchLike;
	/** Idle timeout for the API request. Unit: milliseconds. */
	timeoutMs: number;
	/** Repository to read the release list from. Defaults to the spirits repository. */
	repository?: GitHubRepository;
	/** Tag prefix that marks a release tag. Defaults to {@link RELEASE_TAG_PREFIX}. */
	tagPrefix?: string;
	/** Shortest age of an eligible release. Unit: seconds. Without it, any age qualifies. */
	minAgeSeconds?: number;
	/** Clock reading "now" as milliseconds since the epoch. Defaults to `Date.now`. */
	now?: () => number;
}

/** Shape of the release fields read from the GitHub API. */
interface GitHubRelease {
	tag_name?: unknown;
	draft?: unknown;
	prerelease?: unknown;
	published_at?: unknown;
}

/** One release entry reduced to the fields the selection reads. */
export interface ReleaseEntry {
	/** Tag name, e.g. `spirits-v0.3.0`. */
	tag: string;
	/** When the release was published, ms since the epoch. `undefined` when the payload has no readable date. */
	publishedAtMs: number | undefined;
}

/** Thrown when the release list contains no stable release under the selected prefix. */
export class NoStableReleaseError extends Error {
	constructor(tagPrefix: string = RELEASE_TAG_PREFIX) {
		super(`No stable ${tagPrefix}* release found.`);
		this.name = "NoStableReleaseError";
	}
}

/** GitHub API base URL, honoring the fixture override. */
export function resolveApiBaseUrl(env: EnvLike): string {
	const value = env[ENV_UPDATE_API_BASE_URL];
	return value ? value : DEFAULT_GITHUB_API_BASE_URL;
}

/** Release download base URL, honoring the fixture override. */
export function resolveReleaseBaseUrl(env: EnvLike): string {
	const value = env[ENV_UPDATE_RELEASE_BASE_URL];
	return value ? value : DEFAULT_GITHUB_RELEASE_BASE_URL;
}

/** URL of one asset of a tag; the spirits checksum of an artifact lives at `<url>.sha256`. */
export function releaseAssetUrl(
	repository: GitHubRepository,
	tag: string,
	assetName: string,
	releaseBaseUrl: string,
): string {
	return `${releaseBaseUrl}/${repository.owner}/${repository.repo}/releases/download/${tag}/${assetName}`;
}

/** Return the first eligible tag from a newest-first entry list. */
export function selectLatestStableTag(entries: readonly ReleaseEntry[], selection: TagSelection): string | undefined {
	for (const entry of entries) {
		if (selection.minAgeMs > 0) {
			if (entry.publishedAtMs === undefined) continue;
			if (selection.nowMs - entry.publishedAtMs < selection.minAgeMs) continue;
		}
		return entry.tag;
	}
	return undefined;
}

/** Release tag a spirits version is published under (`0.7.0` -> `spirits-v0.7.0`). */
export function releaseTagForVersion(version: string): string {
	return `${RELEASE_TAG_PREFIX}${version}`;
}

/** Convert a tag to its version, or `undefined` when the tag does not carry that prefix. */
export function tagToVersion(tag: string, tagPrefix: string = RELEASE_TAG_PREFIX): string | undefined {
	if (!tag.startsWith(tagPrefix)) return undefined;
	const version = tag.slice(tagPrefix.length);
	return version.length > 0 ? version : undefined;
}

/** The published instant of a release, or `undefined` when the payload has none or it cannot be parsed. */
function publishedAtMilliseconds(value: unknown): number | undefined {
	if (typeof value !== "string") return undefined;
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? undefined : parsed;
}

/**
 * The release entries of an API payload, oldest-of-the-list last, with drafts and prereleases dropped.
 *
 * The API answers newest first, and the selection below relies on that order rather than sorting: a
 * release the API reports first is the one the repository published last.
 */
export function releaseEntriesFromPayload(payload: unknown, tagPrefix: string): ReleaseEntry[] {
	if (!Array.isArray(payload)) {
		throw new Error("Unexpected releases response: expected a JSON array.");
	}
	const entries: ReleaseEntry[] = [];
	for (const item of payload) {
		if (typeof item !== "object" || item === null) continue;
		const release = item as GitHubRelease;
		if (release.draft === true || release.prerelease === true) continue;
		if (typeof release.tag_name !== "string") continue;
		if (!release.tag_name.startsWith(tagPrefix)) continue;
		entries.push({ tag: release.tag_name, publishedAtMs: publishedAtMilliseconds(release.published_at) });
	}
	return entries;
}

/** Resolve the newest stable release of a repository; throws when none is eligible. */
export async function resolveLatestStableRelease(options: ResolveReleaseOptions): Promise<StableRelease> {
	const repository = options.repository ?? SPIRITS_RELEASE_REPOSITORY;
	const tagPrefix = options.tagPrefix ?? RELEASE_TAG_PREFIX;
	const url = `${resolveApiBaseUrl(options.env)}/repos/${repository.owner}/${repository.repo}/releases?per_page=${RELEASES_PAGE_SIZE}`;
	const response = await fetchWithIdleTimeout(
		options.fetch,
		url,
		{ headers: { accept: GITHUB_ACCEPT_HEADER } },
		options.timeoutMs,
	);
	if (!response.ok) {
		throw new Error(`Releases API request failed with HTTP ${response.status}.`);
	}
	const entries = releaseEntriesFromPayload(await response.json(), tagPrefix);
	const minAgeMs = options.minAgeSeconds === undefined ? 0 : options.minAgeSeconds * MS_PER_SECOND;
	const tag = selectLatestStableTag(entries, { minAgeMs, nowMs: (options.now ?? Date.now)() });
	if (tag === undefined) {
		throw new NoStableReleaseError(tagPrefix);
	}
	const version = tagToVersion(tag, tagPrefix);
	if (version === undefined) {
		throw new NoStableReleaseError(tagPrefix);
	}
	return { tag, version };
}
