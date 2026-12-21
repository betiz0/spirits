import { expect, test } from "bun:test";
import { managedSetId, PINNED_PI } from "../src/constants.ts";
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

// The artifacts the release build computes and the manifest pins: the Pi npm tree tarball, the bundled
// Bun tarball, and the identity overlay (design D1 of `run-pi-from-npm-on-bundled-bun`). They are
// parameters now, so the manifest has to carry exactly what the caller passes.
const PI_ARTIFACT = { url: "pi-node-modules.tar.gz", sha256: "1".repeat(64) };
const BUN_ARTIFACT = { url: "bun.tgz", sha256: "2".repeat(64) };
const OVERLAY = { version: "0.1.0-spirits.1", sha256: DIGEST };

function validManifest(): ManagedManifest {
	return firstSupportedManifest(
		{ version: "0.1.0", url: "spirits-extension.js", sha256: DIGEST },
		PI_ARTIFACT,
		BUN_ARTIFACT,
		OVERLAY,
	);
}

test("manifest accepts the first supported set", () => {
	const manifest = parseManagedManifest(validManifest());
	expect(manifest.platform).toBe("linux-x64");
	expect(manifest.pi.version).toBe("1.10.0");
	expect(manifest.pi.artifact).toEqual(PI_ARTIFACT);
	expect(manifest.extension.version).toBe("0.1.0");
	expect(manifest.overlay.sha256).toHaveLength(64);
});

test("the manifest carries the release-computed artifacts", () => {
	const pi = { url: "custom-pi.tar.gz", sha256: "3".repeat(64) };
	const bun = { url: "custom-bun.tgz", sha256: "4".repeat(64) };
	const overlay = { version: "9.9.9-spirits.1", sha256: "5".repeat(64) };
	const manifest = firstSupportedManifest(
		{ version: "1.2.3", url: "bundle.js", sha256: "6".repeat(64) },
		pi,
		bun,
		overlay,
	);
	expect(manifest.pi.artifact).toEqual(pi);
	expect(manifest.bun.artifact).toEqual(bun);
	expect(manifest.overlay).toEqual(overlay);
	expect(manifest.pi.version).toBe(PINNED_PI.version);
	expect(manifest.bun.version).toBe(PINNED_PI.bunVersion);
	expect(manifest.setId).toBe(managedSetId());
});

test("managedSetId names the npm set, not the compiled-binary set", () => {
	expect(managedSetId()).toBe(`pi-npm-${PINNED_PI.version}`);
	expect(managedSetId()).not.toBe(`pi-${PINNED_PI.version}`);
});

// The Bun runtime is still a source pin (design D1): its version and npm package are read by the
// release build, while the tarball's URL and digest are release-computed and arrive as parameters.
test("the Bun member keeps the pinned version and npm package", () => {
	expect(PINNED_PI.bunVersion).toBe("1.5.0");
	expect(PINNED_PI.bunNpmPackage).toBe("@oven/bun-linux-x64");
	const manifest = validManifest();
	expect(manifest.bun.version).toBe(PINNED_PI.bunVersion);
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
	expect(stored.manifest.setId).toBe(managedSetId());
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
	expect(requireCurrentStoredManifest(stored, path).bun.artifact.sha256).toBe(BUN_ARTIFACT.sha256);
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
