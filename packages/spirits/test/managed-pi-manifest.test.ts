import { expect, test } from "bun:test";
import { PINNED_PI } from "../src/constants.ts";
import {
	firstSupportedManifest,
	loadManagedManifest,
	ManagedManifestError,
	parseManagedManifest,
	parseStoredManagedManifest,
	requireCurrentStoredManifest,
	type ManagedManifest,
} from "../src/managed-pi/manifest.ts";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIGEST = "a".repeat(64);

function validManifest(): ManagedManifest {
	return firstSupportedManifest({ version: "0.1.0", url: "spirits-extension.js", sha256: DIGEST });
}

test("manifest accepts the first supported set", () => {
	const manifest = parseManagedManifest(validManifest());
	expect(manifest.platform).toBe("linux-x64");
	// Independent expectation copied from the 1.10.0 release's `SHA256SUMS` (design D5: a wrong pin has to
	// fail here, not only fail to be noticed by the propagation case below).
	expect(manifest.pi.version).toBe("1.10.0");
	expect(manifest.pi.artifact.sha256).toBe("9d3ab63c88f9974b74526b206592f50b2ef6e5858a5016d174a0234b28a6bd82");
	expect(manifest.extension.version).toBe("0.1.0");
	expect(manifest.overlay.sha256).toHaveLength(64);
});

test("the manifest takes every pinned value from PINNED_PI", () => {
	const manifest = validManifest();
	expect(manifest.pi.version).toBe(PINNED_PI.version);
	expect(manifest.pi.artifact.sha256).toBe(PINNED_PI.artifactSha256);
	expect(manifest.pi.artifact.url).toContain(PINNED_PI.version);
	expect(manifest.pi.artifact.url).toContain(PINNED_PI.artifactName);
	expect(manifest.overlay.version).toBe(PINNED_PI.overlayVersion);
	expect(manifest.overlay.sha256).toBe(PINNED_PI.overlaySha256);
	expect(manifest.setId).toBe(`pi-${PINNED_PI.version}`);
});

// Independent expectations transcribed from the npm registry metadata for `@oven/bun-linux-x64`
// (design D2: the pin lives beside the host version and has to fail here, not in an install). The
// URL is the registry's `dist.tarball`; the digest is the SHA256 of that tarball, taken after the
// download's sha512 matched the registry's published `dist.integrity`.
const NPM_BUN_VERSION = "1.5.0";
const NPM_BUN_TARBALL_URL = "https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz";
const NPM_BUN_TARBALL_SHA256 = "ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6";

test("the manifest pins the Bun runtime the npm registry publishes", () => {
	const manifest = validManifest();
	expect(manifest.bun.version).toBe(NPM_BUN_VERSION);
	expect(manifest.bun.artifact.url).toBe(NPM_BUN_TARBALL_URL);
	expect(manifest.bun.artifact.sha256).toBe(NPM_BUN_TARBALL_SHA256);
});

test("the Bun member takes its values from PINNED_PI", () => {
	expect(PINNED_PI.bunVersion).toBe(NPM_BUN_VERSION);
	expect(PINNED_PI.bunNpmPackage).toBe("@oven/bun-linux-x64");
	expect(PINNED_PI.bunArtifactSha256).toBe(NPM_BUN_TARBALL_SHA256);
	const manifest = validManifest();
	expect(manifest.bun.version).toBe(PINNED_PI.bunVersion);
	expect(manifest.bun.artifact.sha256).toBe(PINNED_PI.bunArtifactSha256);
	expect(manifest.bun.artifact.url).toContain(PINNED_PI.bunNpmPackage);
	expect(manifest.bun.artifact.url).toContain(`${PINNED_PI.bunVersion}.tgz`);
});

test("a release manifest without the bun member is rejected", () => {
	const manifest = { ...validManifest() } as unknown as Record<string, unknown>;
	delete manifest.bun;
	expect(() => parseManagedManifest(manifest)).toThrow(ManagedManifestError);
	expect(() => parseManagedManifest(manifest)).toThrow("bun");
});

test("a stored manifest without the bun member reads as the legacy shape", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-manifest-legacy-"));
	const path = join(dir, "manifest.json");
	const legacy = { ...validManifest() } as unknown as Record<string, unknown>;
	delete legacy.bun;
	await writeFile(path, JSON.stringify(legacy));
	const stored = await loadManagedManifest(path);
	expect(stored.shape).toBe("legacy");
	expect(stored.manifest.setId).toBe(`pi-${PINNED_PI.version}`);
	expect(stored.manifest.pi.version).toBe(PINNED_PI.version);
	expect(() => requireCurrentStoredManifest(stored, path)).toThrow(ManagedManifestError);
});

test("a stored manifest with the bun member reads as the current shape", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-manifest-current-"));
	const path = join(dir, "manifest.json");
	await writeFile(path, JSON.stringify(validManifest()));
	const stored = await loadManagedManifest(path);
	expect(stored.shape).toBe("current");
	if (stored.shape !== "current") throw new Error("unreachable");
	expect(requireCurrentStoredManifest(stored, path).bun.artifact.sha256).toBe(PINNED_PI.bunArtifactSha256);
});

test("a malformed bun member is an error, not a legacy read", () => {
	const malformed = { ...validManifest(), bun: { version: "1.5.0" } };
	expect(() => parseStoredManagedManifest(malformed)).toThrow("bun.artifact");
	expect(() => parseStoredManagedManifest({ ...validManifest(), bun: "yes" })).toThrow("bun must be an object");
});

test("manifest rejects a missing checksum", () => {
	const manifest = validManifest() as unknown as Record<string, unknown>;
	const pi = manifest.pi as Record<string, unknown>;
	const artifact = pi.artifact as Record<string, unknown>;
	delete artifact.sha256;
	expect(() => parseManagedManifest(manifest)).toThrow(ManagedManifestError);
	expect(() => parseManagedManifest(manifest)).toThrow("pi.artifact.sha256");
});

test("manifest rejects an unsupported platform", () => {
	const manifest = { ...validManifest(), platform: "darwin-arm64" };
	expect(() => parseManagedManifest(manifest)).toThrow("Unsupported managed Pi platform");
});

test("manifest rejects malformed JSON and unsafe set ids", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-manifest-"));
	const path = join(dir, "manifest.json");
	await writeFile(path, "not json");
	await expect(loadManagedManifest(path)).rejects.toThrow("not valid JSON");
	await expect(loadManagedManifest(join(dir, "missing.json"))).rejects.toThrow("Could not read");
	expect(() => parseManagedManifest({ ...validManifest(), setId: "../escape" })).toThrow("safe release id");
});
