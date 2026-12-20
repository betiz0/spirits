/**
 * Official artifact verification and identity evidence.
 *
 * The official tarball digest in `MANAGED_PI_FIRST_ARTIFACT_SHA256` is the trust root. A manifest
 * that records another digest is not an official artifact: the runner refuses it before writing a
 * result. The extracted executable digest is an observation for change detection, not an
 * independent signature.
 */

import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import {
	MANAGED_PI_EXTENSION_ASSET_NAME,
	MANAGED_PI_FIRST_ARTIFACT_NAME,
	MANAGED_PI_FIRST_ARTIFACT_SHA256,
	MANAGED_PI_MANIFEST_ASSET_NAME,
	MANAGED_PI_SET_MANIFEST_NAME,
} from "../../packages/spirits/src/constants.ts";
import { hostDescriptor } from "../../packages/spirits/src/managed-pi/host.ts";
import { type LegacyManagedManifest, loadManagedManifest } from "../../packages/spirits/src/managed-pi/manifest.ts";
import { sha256Hex } from "../../packages/spirits/src/managed-pi/overlay.ts";
import type { CompatState } from "./runner.ts";

/** Raised when the artifact root is not the official Pi artifact. */
export class OfficialArtifactError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "OfficialArtifactError";
	}
}

/** Identity of one official run, recorded with the result. */
export interface OfficialIdentity {
	piVersion: string;
	artifactSha256: string;
	executableSha256: string;
	bundleVersion: string;
	bundleSha256: string;
	manifestSetId: string;
	manifestSha256: string;
	overlayVersion: string;
	overlaySha256: string;
	targetCommit?: string;
	workingTreeClean?: boolean;
}

/** A verified official artifact set extracted into an isolated area. */
export interface OfficialArtifact {
	/**
	 * The stored manifest's members every shape pins. The runner measures the Pi artifact and the
	 * bundle, never the runtime, so a manifest from before the Bun member still identifies both
	 * (design D8); requiring the member belongs to the install routes.
	 */
	manifest: LegacyManagedManifest;
	manifestPath: string;
	manifestSha256: string;
	artifactTarballPath: string;
	artifactSha256: string;
	piDir: string;
	/** Package directory inside the extracted artifact (the official tarball nests it under `pi/`). */
	packageDir: string;
	executablePath: string;
	executableSha256: string;
}

/** Classify the manifest's recorded tarball digest against the official trust root. */
export function classifyOfficialArtifactSha(manifestSha256: string | undefined): {
	state: CompatState;
	detail: string;
} {
	if (manifestSha256 === undefined) {
		return { state: "failed", detail: "the manifest records no pi.artifact.sha256" };
	}
	if (manifestSha256.toLowerCase() !== MANAGED_PI_FIRST_ARTIFACT_SHA256) {
		return {
			state: "failed",
			detail: `manifest pi.artifact.sha256 ${manifestSha256} is not the official artifact`,
		};
	}
	return { state: "confirmed", detail: "manifest pi.artifact.sha256 matches the official artifact" };
}

/** Throw when the manifest's tarball digest is not the official artifact. */
export function assertOfficialArtifactSha(manifestSha256: string | undefined): void {
	const result = classifyOfficialArtifactSha(manifestSha256);
	if (result.state !== "confirmed") throw new OfficialArtifactError(result.detail);
}

/** Compare the requested bundle with the extension digest the manifest records. */
export function classifyOfficialBundleSha(
	manifest: LegacyManagedManifest,
	bundleSha256: string,
): {
	state: CompatState;
	detail: string;
} {
	const expected = manifest.extension.artifact.sha256.toLowerCase();
	if (bundleSha256.toLowerCase() === expected) {
		return { state: "confirmed", detail: "the requested bundle is the manifest extension" };
	}
	return {
		state: "failed",
		detail: `bundle digest ${bundleSha256} is not the manifest extension.artifact.sha256 ${expected}`,
	};
}

/** Throw when the requested bundle is not the extension the manifest records. */
export function assertOfficialBundleSha(manifest: LegacyManagedManifest, bundleSha256: string): void {
	const result = classifyOfficialBundleSha(manifest, bundleSha256);
	if (result.state !== "confirmed") throw new OfficialArtifactError(result.detail);
}

function tarballName(url: string): string {
	try {
		return basename(new URL(url).pathname);
	} catch {
		const parts = url.split("/");
		return parts[parts.length - 1] || MANAGED_PI_FIRST_ARTIFACT_NAME;
	}
}

async function fileSha256(path: string): Promise<string> {
	return sha256Hex(new Uint8Array(await Bun.file(path).arrayBuffer()));
}

/**
 * The two files `build-managed-pi-inputs.ts` writes into one directory.
 *
 * Passing that directory to the runner instead of naming a bundle and a version again removes the
 * chance of measuring a bundle whose digest some other manifest pairs with.
 */
export function managedInputsPaths(dir: string): { bundlePath: string; manifestPath: string } {
	return {
		bundlePath: join(dir, MANAGED_PI_EXTENSION_ASSET_NAME),
		manifestPath: join(dir, MANAGED_PI_MANIFEST_ASSET_NAME),
	};
}

/** Verify the manifest, the tarball digest, and extract the official artifact. */
export async function loadOfficialArtifact(options: {
	artifactRoot: string;
	workRoot: string;
	/**
	 * Manifest that pairs the artifact with the measured bundle. Defaults to the staging directory's
	 * own `manifest.json`; a build directory passed with `--inputs` names its own instead, while the
	 * artifact root still supplies the tarball.
	 */
	manifestPath?: string;
}): Promise<OfficialArtifact> {
	const manifestPath = options.manifestPath ?? join(options.artifactRoot, MANAGED_PI_SET_MANIFEST_NAME);
	// The measurement needs the members every stored shape pins (pi, extension, overlay); a
	// pre-Bun manifest identifies them and is measured as the set without Bun it is (design D8, D10).
	const manifest = (await loadManagedManifest(manifestPath)).manifest;
	assertOfficialArtifactSha(manifest.pi.artifact.sha256);
	const manifestSha256 = await fileSha256(manifestPath);
	const artifactTarballPath = join(options.artifactRoot, tarballName(manifest.pi.artifact.url));
	const artifactSha256 = await fileSha256(artifactTarballPath);
	if (artifactSha256 !== manifest.pi.artifact.sha256.toLowerCase()) {
		throw new OfficialArtifactError(
			`artifact tarball digest ${artifactSha256} does not match the manifest ${manifest.pi.artifact.sha256}`,
		);
	}
	const piDir = join(options.workRoot, "official-stage");
	await rm(piDir, { recursive: true, force: true });
	await mkdir(piDir, { recursive: true });
	const extract = Bun.spawn({
		cmd: ["tar", "-xzf", artifactTarballPath, "-C", piDir],
		stdout: "ignore",
		stderr: "pipe",
	});
	const stderr = await new Response(extract.stderr).text();
	if ((await extract.exited) !== 0) {
		throw new OfficialArtifactError(`could not extract the official artifact: ${stderr.trim()}`);
	}
	// The official tarball nests the package under the host descriptor's directory name; a fixture
	// tarball may extract flat. `hostPackageDir`/`hostExecutablePath` take a release set directory, and
	// this is a staging directory, so the two fields are joined here instead.
	const host = hostDescriptor();
	const nested = join(piDir, host.packageDirName);
	const packageDir = existsSync(nested) ? nested : piDir;
	const executablePath = join(packageDir, host.executableName);
	const executableSha256 = await fileSha256(executablePath);
	return {
		manifest,
		manifestPath,
		manifestSha256,
		artifactTarballPath,
		artifactSha256,
		piDir,
		packageDir,
		executablePath,
		executableSha256,
	};
}

/**
 * Build the bundle check run immediately before every Pi spawn.
 *
 * A substituted host has no digest trust root, so the executable cannot be verified the way the
 * official artifact is. The measured bundle is the one thing the run can still hold fixed: if it
 * changed between spawns, the rows would come from different code than the recorded identity.
 */
export function createBundleVerifier(bundlePath: string, bundleSha256: string): () => Promise<void> {
	return async () => {
		const current = await fileSha256(bundlePath);
		if (current !== bundleSha256) {
			throw new OfficialArtifactError(
				`the measured bundle ${bundlePath} changed from ${bundleSha256} to ${current} during the run`,
			);
		}
	};
}

/**
 * Build the check run immediately before every Pi spawn.
 *
 * The extracted executable digest comes from the verified tarball. Recomputing it right before
 * launch detects a staged executable that changed after extraction. A mismatch throws, so the
 * runner neither spawns Pi nor writes a result.
 */
export function createOfficialLaunchVerifier(
	artifact: Pick<OfficialArtifact, "executablePath" | "executableSha256">,
): () => Promise<void> {
	return async () => {
		const current = await fileSha256(artifact.executablePath);
		if (current !== artifact.executableSha256) {
			throw new OfficialArtifactError(
				`the launch target changed after extraction: ${current} is not ${artifact.executableSha256}`,
			);
		}
	};
}

/** Build the identity evidence recorded with an official run. */
export function buildOfficialIdentity(input: {
	manifest: LegacyManagedManifest;
	manifestSha256: string;
	artifactSha256: string;
	executableSha256: string;
	bundleSha256: string;
	bundleVersion?: string;
	targetCommit?: string;
	workingTreeClean?: boolean;
}): OfficialIdentity {
	return {
		piVersion: input.manifest.pi.version,
		artifactSha256: input.artifactSha256,
		executableSha256: input.executableSha256,
		bundleVersion: input.bundleVersion ?? "unknown",
		bundleSha256: input.bundleSha256,
		manifestSetId: input.manifest.setId,
		manifestSha256: input.manifestSha256,
		overlayVersion: input.manifest.overlay.version,
		overlaySha256: input.manifest.overlay.sha256,
		...(input.targetCommit ? { targetCommit: input.targetCommit } : {}),
		...(input.workingTreeClean === undefined ? {} : { workingTreeClean: input.workingTreeClean }),
	};
}
