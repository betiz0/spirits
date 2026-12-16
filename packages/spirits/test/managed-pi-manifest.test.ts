import { expect, test } from "bun:test";
import { PINNED_PI } from "../src/constants.ts";
import { firstSupportedManifest, loadManagedManifest, ManagedManifestError, parseManagedManifest, type ManagedManifest } from "../src/managed-pi/manifest.ts";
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
