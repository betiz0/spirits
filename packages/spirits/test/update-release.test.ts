import { afterAll, expect, test } from "bun:test";
import {
	NoStableReleaseError,
	releaseAssetUrl,
	releaseEntriesFromPayload,
	resolveApiBaseUrl,
	resolveLatestStableRelease,
	selectLatestStableTag,
	tagToVersion,
} from "../src/update/release.ts";
import type { FetchLike } from "../src/update/types.ts";

interface Fixture {
	server: ReturnType<typeof Bun.serve>;
	baseUrl: string;
	requests: string[];
	stop(): void;
}

const runningServers: Array<ReturnType<typeof Bun.serve>> = [];

afterAll(() => {
	for (const server of runningServers) {
		server.stop(true);
	}
});

function startReleasesServer(payload: unknown): Fixture {
	const requests: string[] = [];
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			requests.push(new URL(request.url).pathname);
			return Response.json(payload);
		},
	});
	runningServers.push(server);
	return {
		server,
		baseUrl: `http://127.0.0.1:${server.port}`,
		requests,
		stop: () => server.stop(true),
	};
}

/** A fixed "now" and the age gate the OpenSpec release resolution runs under. Unit: ms, seconds. */
const NOW_MS = 1_700_000_000_000;
const MIN_AGE_SECONDS = 172800;

/** A release list entry of the OpenSpec repository, published `ageSeconds` before {@link NOW_MS}. */
function openspecRelease(tag: string, ageSeconds: number, flags: { draft?: boolean; prerelease?: boolean } = {}) {
	return {
		tag_name: tag,
		draft: flags.draft ?? false,
		prerelease: flags.prerelease ?? false,
		published_at: new Date(NOW_MS - ageSeconds * 1000).toISOString(),
	};
}

/** Resolve the OpenSpec release of a payload with the age gate and the clock that gate needs. */
async function resolveOpenspecRelease(
	payload: unknown,
): Promise<{ release: { tag: string; version: string }; fixture: Fixture }> {
	const fixture = startReleasesServer(payload);
	const release = await resolveLatestStableRelease({
		env: { SPIRITS_API_BASE_URL: fixture.baseUrl },
		fetch,
		timeoutMs: 2000,
		repository: { owner: "Fission-AI", repo: "OpenSpec" },
		tagPrefix: "v",
		minAgeSeconds: MIN_AGE_SECONDS,
		now: () => NOW_MS,
	});
	return { release, fixture };
}

test("selects the newest non-draft non-prerelease spirits-v* release", async () => {
	const fixture = startReleasesServer([
		{ tag_name: "v9.9.9", draft: false, prerelease: false },
		{ tag_name: "spirits-v0.4.0", draft: true, prerelease: false },
		{ tag_name: "spirits-v0.3.0-rc.1", draft: false, prerelease: true },
		{ tag_name: "spirits-v0.3.0", draft: false, prerelease: false },
		{ tag_name: "spirits-v0.2.0", draft: false, prerelease: false },
	]);
	const release = await resolveLatestStableRelease({
		env: { SPIRITS_API_BASE_URL: fixture.baseUrl },
		fetch,
		timeoutMs: 2000,
	});
	expect(release).toEqual({ tag: "spirits-v0.3.0", version: "0.3.0" });
	fixture.stop();
});

// The spirits call passes no age gate, so a payload that names no published date stays selectable: the
// update path behaved this way before the gate existed and still does.
test("a spirits release with no published date is still eligible", async () => {
	const fixture = startReleasesServer([{ tag_name: "spirits-v1.2.3", draft: false, prerelease: false }]);
	const release = await resolveLatestStableRelease({
		env: { SPIRITS_API_BASE_URL: fixture.baseUrl },
		fetch,
		timeoutMs: 2000,
	});
	expect(release.version).toBe("1.2.3");
	fixture.stop();
});

test("honors SPIRITS_API_BASE_URL and requests 100 releases per page", async () => {
	const fixture = startReleasesServer([{ tag_name: "spirits-v0.1.0", draft: false, prerelease: false }]);
	const fetchImpl: FetchLike = (input, init) => {
		if (!input.startsWith(fixture.baseUrl)) {
			throw new Error(`unexpected request URL: ${input}`);
		}
		return fetch(input, init);
	};
	const release = await resolveLatestStableRelease({
		env: { SPIRITS_API_BASE_URL: fixture.baseUrl },
		fetch: fetchImpl,
		timeoutMs: 2000,
	});
	expect(release.version).toBe("0.1.0");
	expect(fixture.requests).toEqual(["/repos/betiz0/spirits/releases"]);
	fixture.stop();
});

test("reads the release list of another repository", async () => {
	const { release, fixture } = await resolveOpenspecRelease([openspecRelease("v2.9.0", 300000)]);
	expect(release).toEqual({ tag: "v2.9.0", version: "2.9.0" });
	expect(fixture.requests).toEqual(["/repos/Fission-AI/OpenSpec/releases"]);
	fixture.stop();
});

// spec scenario newest が年齢門を通らない: the newest release is refused by its age, not by its name, and
// the one before it answers.
test("an age-gated newest release falls back to the previous stable", async () => {
	const payload = [openspecRelease("v3.0.0", 60), openspecRelease("v2.9.0", 300000), openspecRelease("v2.8.0", 600000)];
	const { release, fixture } = await resolveOpenspecRelease(payload);
	expect(release.tag).toBe("v2.9.0");
	fixture.stop();
});

// spec scenario 年齢門の境界: exactly 172800 s old qualifies, so the boundary itself does not fall open.
test("a release of exactly the gate age is eligible", async () => {
	const payload = [
		openspecRelease("v3.0.0", MIN_AGE_SECONDS - 1),
		openspecRelease("v2.9.0", MIN_AGE_SECONDS),
		openspecRelease("v2.8.0", MIN_AGE_SECONDS + 1),
	];
	const { release, fixture } = await resolveOpenspecRelease(payload);
	expect(release.tag).toBe("v2.9.0");
	fixture.stop();
});

// spec scenario draft・prerelease を除外しメジャー更新も許す: the majors above the gate are a draft and a
// prerelease, so a major jump to an older stable tag is the answer, not a refusal to leave 2.x.
test("drafts and prereleases never qualify and a major jump is allowed", async () => {
	const payload = [
		openspecRelease("v5.0.0", 400000, { draft: true }),
		openspecRelease("v4.0.0", 400000, { prerelease: true }),
		openspecRelease("v3.0.0", 350000),
		openspecRelease("v2.9.9", 300000),
	];
	const { release, fixture } = await resolveOpenspecRelease(payload);
	expect(release).toEqual({ tag: "v3.0.0", version: "3.0.0" });
	fixture.stop();
});

// spec scenario 公開日時が読めない release は選択しない: the gate cannot be confirmed, so the entry is
// dropped rather than trusted.
test("a release with no readable published date is not eligible under a gate", async () => {
	const payload = [
		{ tag_name: "v3.1.0", draft: false, prerelease: false },
		{ tag_name: "v3.0.5", draft: false, prerelease: false, published_at: "yesterday o'clock" },
		openspecRelease("v2.9.0", 300000),
	];
	const { release, fixture } = await resolveOpenspecRelease(payload);
	expect(release.tag).toBe("v2.9.0");
	fixture.stop();
});

test("fails when every release is too young for the gate", async () => {
	await expect(
		resolveOpenspecRelease([openspecRelease("v3.0.0", 10), openspecRelease("v2.9.0", 20)]),
	).rejects.toBeInstanceOf(NoStableReleaseError);
});

test("fails when the release list has no stable spirits release", async () => {
	const fixture = startReleasesServer([
		{ tag_name: "v9.9.9", draft: false, prerelease: false },
		{ tag_name: "spirits-v0.4.0", draft: true, prerelease: false },
		{ tag_name: "spirits-v0.3.0-rc.1", draft: false, prerelease: true },
	]);
	await expect(
		resolveLatestStableRelease({
			env: { SPIRITS_API_BASE_URL: fixture.baseUrl },
			fetch,
			timeoutMs: 2000,
		}),
	).rejects.toBeInstanceOf(NoStableReleaseError);
	fixture.stop();
});

test("fails when the releases API returns an error status", async () => {
	const server = Bun.serve({
		port: 0,
		fetch() {
			return new Response("nope", { status: 500 });
		},
	});
	runningServers.push(server);
	await expect(
		resolveLatestStableRelease({
			env: { SPIRITS_API_BASE_URL: `http://127.0.0.1:${server.port}` },
			fetch,
			timeoutMs: 2000,
		}),
	).rejects.toThrow("HTTP 500");
	server.stop(true);
});

test("resolves the API base URL with a fallback", () => {
	expect(resolveApiBaseUrl({})).toBe("https://api.github.com");
	expect(resolveApiBaseUrl({ SPIRITS_API_BASE_URL: "http://localhost:8080" })).toBe("http://localhost:8080");
});

test("builds an asset URL of one tag of any repository", () => {
	expect(releaseAssetUrl({ owner: "betiz0", repo: "spirits" }, "spirits-v0.3.0", "spirits-linux-x64", "https://github.com")).toBe(
		"https://github.com/betiz0/spirits/releases/download/spirits-v0.3.0/spirits-linux-x64",
	);
	expect(
		releaseAssetUrl({ owner: "Fission-AI", repo: "OpenSpec" }, "v2.9.0", "SHA256SUMS", "https://dl.example"),
	).toBe("https://dl.example/Fission-AI/OpenSpec/releases/download/v2.9.0/SHA256SUMS");
});

test("reads eligible entries out of a payload", () => {
	const payload = [
		openspecRelease("v3.0.0", 100),
		{ tag_name: "unrelated", draft: false, prerelease: false, published_at: "2026-01-01T00:00:00Z" },
		openspecRelease("v2.9.0", 200, { prerelease: true }),
		openspecRelease("v2.8.0", 300, { draft: true }),
		{ tag_name: "v2.7.0", draft: false, prerelease: false, published_at: 12345 },
		"a string entry",
	];
	expect(releaseEntriesFromPayload(payload, "v")).toEqual([
		{ tag: "v3.0.0", publishedAtMs: NOW_MS - 100 * 1000 },
		{ tag: "v2.7.0", publishedAtMs: undefined },
	]);
	expect(() => releaseEntriesFromPayload({ not: "an array" }, "v")).toThrow("expected a JSON array");
});

test("selects and converts tags", () => {
	expect(selectLatestStableTag([{ tag: "v2.0.0", publishedAtMs: undefined }], { minAgeMs: 0, nowMs: NOW_MS })).toBe("v2.0.0");
	// Without a published date an entry cannot clear a gate, and an exactly-gate-aged entry does.
	expect(selectLatestStableTag([{ tag: "v2.0.0", publishedAtMs: undefined }], { minAgeMs: 1000, nowMs: NOW_MS })).toBeUndefined();
	expect(
		selectLatestStableTag(
			[
				{ tag: "v3.0.0", publishedAtMs: NOW_MS - 999 },
				{ tag: "v2.0.0", publishedAtMs: NOW_MS - 1000 },
			],
			{ minAgeMs: 1000, nowMs: NOW_MS },
		),
	).toBe("v2.0.0");
	expect(selectLatestStableTag([], { minAgeMs: 0, nowMs: NOW_MS })).toBeUndefined();
	expect(tagToVersion("spirits-v0.2.0")).toBe("0.2.0");
	expect(tagToVersion("spirits-v")).toBeUndefined();
	expect(tagToVersion("v0.2.0")).toBeUndefined();
	expect(tagToVersion("v0.2.0", "v")).toBe("0.2.0");
	expect(tagToVersion("spirits-v0.2.0", "v")).toBeUndefined();
});
