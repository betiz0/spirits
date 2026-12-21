import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildRuntimeEvidence, identifyRuntime, redactSecrets } from "../../../scripts/managed-pi-compat/evidence.ts";
import { assertOfficialArtifactSha, assertOfficialBundleSha, buildOfficialIdentity, classifyOfficialArtifactSha, classifyOfficialBundleSha, createBundleVerifier, createOfficialLaunchVerifier, managedInputsPaths, OfficialArtifactError } from "../../../scripts/managed-pi-compat/official.ts";
import { firstSupportedManifest } from "../src/managed-pi/manifest.ts";

/** The manifest every evidence test needs; the release manifest pins the artifact digests. */
function fixtureManifest() {
	return firstSupportedManifest(
		{ version: "0.1.0", url: "https://example.invalid/spirits-managed-pi-extension.js", sha256: "a".repeat(64) },
		{ url: "https://example.invalid/pi-node-modules.tar.gz", sha256: "a".repeat(64) },
		{ url: "https://example.invalid/bun.tgz", sha256: "e".repeat(64) },
		{ version: "1.10.0-spirits.1", sha256: "f".repeat(64) },
	);
}

test("official mode rejects a non-official artifact", () => {
	const confirmed = "a".repeat(64);
	const wrong = "0".repeat(64);
	expect(classifyOfficialArtifactSha(wrong, confirmed).state).toBe("failed");
	expect(classifyOfficialArtifactSha(wrong, confirmed).detail).toContain("not the confirmed artifact");
	expect(classifyOfficialArtifactSha(confirmed, confirmed).state).toBe("confirmed");
	expect(() => assertOfficialArtifactSha(wrong, confirmed)).toThrow(OfficialArtifactError);
	expect(() => assertOfficialArtifactSha(confirmed, confirmed)).not.toThrow();
});

test("official mode records artifact and bundle identity", () => {
	const manifest = fixtureManifest();
	const identity = buildOfficialIdentity({
		manifest,
		manifestSha256: "b".repeat(64),
		artifactSha256: "a".repeat(64),
		executableSha256: "c".repeat(64),
		bunVersion: "1.5.0",
		bundleSha256: "d".repeat(64),
		bundleVersion: "0.1.0",
		targetCommit: "abc123",
		workingTreeClean: false,
	});
	expect(identity.piVersion).toBe(manifest.pi.version);
	expect(identity.artifactSha256).toBe("a".repeat(64));
	expect(identity.executableSha256).toBe("c".repeat(64));
	expect(identity.bunVersion).toBe("1.5.0");
	expect(identity.bundleVersion).toBe("0.1.0");
	expect(identity.bundleSha256).toBe("d".repeat(64));
	expect(identity.manifestSetId).toBe(manifest.setId);
	expect(identity.manifestSha256).toBe("b".repeat(64));
	expect(identity.overlayVersion).toBe(manifest.overlay.version);
	expect(identity.overlaySha256).toBe(manifest.overlay.sha256);
	expect(identity.targetCommit).toBe("abc123");
	expect(identity.workingTreeClean).toBe(false);
});

test("official mode rejects a bundle that is not the manifest extension", () => {
	const manifest = fixtureManifest();
	expect(classifyOfficialBundleSha(manifest, "b".repeat(64)).state).toBe("failed");
	expect(classifyOfficialBundleSha(manifest, "b".repeat(64)).detail).toContain("manifest extension.artifact.sha256");
	expect(classifyOfficialBundleSha(manifest, "a".repeat(64)).state).toBe("confirmed");
	expect(() => assertOfficialBundleSha(manifest, "b".repeat(64))).toThrow(OfficialArtifactError);
	expect(() => assertOfficialBundleSha(manifest, "a".repeat(64))).not.toThrow();
});

test("official mode re-verifies the executable before launch", async () => {
	const dirs: string[] = [];
	const dir = await mkdtemp(join(tmpdir(), "spirits-official-launch-"));
	dirs.push(dir);
	try {
		const executablePath = join(dir, "pi");
		await writeFile(executablePath, "official executable");
		const sha256 = new Bun.CryptoHasher("sha256").update("official executable").digest("hex");
		const bunPath = join(dir, "bun");
		await writeFile(bunPath, "bundled bun");
		const bunSha256 = new Bun.CryptoHasher("sha256").update("bundled bun").digest("hex");
		const verify = createOfficialLaunchVerifier({ executablePath, executableSha256: sha256, bunPath, bunSha256 });
		await expect(verify()).resolves.toBeUndefined();
		await writeFile(executablePath, "replaced executable");
		await expect(verify()).rejects.toBeInstanceOf(OfficialArtifactError);
		await writeFile(executablePath, "official executable");
		await writeFile(bunPath, "replaced bun");
		await expect(verify()).rejects.toBeInstanceOf(OfficialArtifactError);
	} finally {
		for (const path of dirs) await rm(path, { recursive: true, force: true });
	}
});

test("the build output directory names both files the run needs", () => {
	// `--inputs` is the whole pairing: the bundle, and the manifest that records its digest. Naming the
	// directory cannot mix a bundle with a manifest from another build.
	expect(managedInputsPaths("/build/dist")).toEqual({
		bundlePath: "/build/dist/spirits-managed-pi-extension.js",
		manifestPath: "/build/dist/spirits-managed-pi-manifest.json",
	});
});

test("a substituted run stops when the measured bundle changes mid-run", async () => {
	const dir = await mkdtemp(join(tmpdir(), "spirits-compat-bundle-"));
	try {
		const bundlePath = join(dir, "spirits-managed-pi-extension.js");
		await writeFile(bundlePath, "first build");
		const verify = createBundleVerifier(bundlePath, new Bun.CryptoHasher("sha256").update("first build").digest("hex"));
		await expect(verify()).resolves.toBeUndefined();
		await writeFile(bundlePath, "second build");
		await expect(verify()).rejects.toBeInstanceOf(OfficialArtifactError);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("evidence redaction removes secrets", () => {
	const text = [
		"ANTHROPIC_API_KEY=sk-live-secret-value",
		"authorization: Bearer abcdef123456",
		"proxy=http://user:password@proxy.invalid:8080",
		"x-api-key: super-secret-key",
	].join("\n");
	const redacted = redactSecrets(text);
	expect(redacted).not.toContain("sk-live-secret-value");
	expect(redacted).not.toContain("abcdef123456");
	expect(redacted).not.toContain("password");
	expect(redacted).not.toContain("super-secret-key");
	expect(redacted).toContain("ANTHROPIC_API_KEY=***");
	expect(redacted).toContain("Bearer ***");
});

test("runtime and required api presence are recorded separately", () => {
	const evidence = buildRuntimeEvidence({
		runnerRuntime: "bun 1.4.4",
		requiredApis: { getSettings: true, appendEntry: undefined, setThinkingLevel: false },
	});
	expect(evidence.runner).toBe("bun 1.4.4");
	expect(evidence.host).toBe("unknown");
	expect(evidence.requiredApis).toEqual({
		getSettings: true,
		appendEntry: "unknown",
		setThinkingLevel: false,
	});
	const withHost = buildRuntimeEvidence({
		runnerRuntime: identifyRuntime({ bunVersion: "1.4.4" }),
		hostRuntime: identifyRuntime({ bunVersion: "1.4.2" }),
		requiredApis: {},
	});
	expect(withHost.host).toBe("bun 1.4.2");
	// A Bun host reports the Node-compatibility version through `process.version`, so the value has
	// to name the runtime that actually ran the host.
	expect(identifyRuntime({ bunVersion: "1.4.2", nodeVersion: "v24.3.0" })).toBe("bun 1.4.2");
	expect(identifyRuntime({ nodeVersion: "v24.3.0" })).toBe("node v24.3.0");
	expect(identifyRuntime({})).toBe("unknown");
	expect(buildRuntimeEvidence({ runnerRuntime: identifyRuntime({ bunVersion: "1.4.4" }) }).runner).toBe("bun 1.4.4");
});
