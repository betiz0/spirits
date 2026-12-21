/**
 * Official artifact verification and identity evidence.
 *
 * The release manifest in the artifact root is the trust root. The manifest that pairs the artifact
 * with the measured bundle is the measurement input; a manifest whose `pi.artifact.sha256` is not the
 * digest the artifact root records is not an official artifact, and the runner refuses it before
 * writing a result. The extracted entry point digest and the bundled Bun executable digest are
 * observations re-checked before every spawn, so a staged file that changed after extraction cannot
 * start.
 */

import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
	MANAGED_PI_EXTENSION_ASSET_NAME,
	MANAGED_PI_MANIFEST_ASSET_NAME,
	MANAGED_PI_PI_ASSET_NAME,
	MANAGED_PI_SET_BUN_NAME,
	MANAGED_PI_SET_BUNFIG_NAME,
	MANAGED_PI_SET_MANIFEST_NAME,
} from "../../packages/spirits/src/constants.ts";
import { type HostDescriptor, hostDescriptor, hostPackageDir } from "../../packages/spirits/src/managed-pi/host.ts";
import {
	type LegacyManagedManifest,
	loadManagedManifest,
	type ManagedManifest,
	requireCurrentStoredManifest,
} from "../../packages/spirits/src/managed-pi/manifest.ts";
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
	/** SHA256 of the npm tree tarball the manifest pins. */
	artifactSha256: string;
	/** SHA256 of the extracted `cli.js` the host runs from. */
	executableSha256: string;
	/** Version the bundled Bun reports, matched against the manifest before the first spawn. */
	bunVersion: string;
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
	 * The release manifest the artifact root records, which carries the Bun member the official
	 * measurement launches the host on.
	 */
	manifest: ManagedManifest;
	manifestPath: string;
	manifestSha256: string;
	artifactTarballPath: string;
	/** SHA256 of the npm tree tarball. */
	artifactSha256: string;
	piDir: string;
	/** Package directory inside the extracted artifact (`pi/node_modules/@earendil-works/pi-coding-agent`). */
	packageDir: string;
	executablePath: string;
	executableSha256: string;
	/** The bundled Bun the release ships beside the tarball, verified against the manifest. */
	bunPath: string;
	bunSha256: string;
	bunVersion: string;
	/** The empty config the launch passes to the bundled Bun with `--config`. */
	bunfigPath: string;
	/**
	 * The host launch prefix (design D3): the bundled Bun, the isolation flags, and the entry point.
	 * The caller appends its own arguments.
	 */
	launchCommand: readonly string[];
}

/**
 * Classify the measurement manifest's Pi digest against the digest the artifact root confirms.
 *
 * The confirmed value comes from the artifact root's release manifest, not from the `--inputs`
 * manifest that carries the measured bundle, so replacing both the manifest and the tarball with an
 * unofficial pair is rejected exactly as it was when the digest was a source constant.
 */
export function classifyOfficialArtifactSha(
	manifestSha256: string,
	confirmedSha256: string,
): {
	state: CompatState;
	detail: string;
} {
	if (manifestSha256.toLowerCase() !== confirmedSha256.toLowerCase()) {
		return {
			state: "failed",
			detail: `manifest pi.artifact.sha256 ${manifestSha256} is not the confirmed artifact ${confirmedSha256}`,
		};
	}
	return { state: "confirmed", detail: "manifest pi.artifact.sha256 matches the confirmed artifact" };
}

/** Throw when the measurement manifest's tarball digest is not the confirmed one. */
export function assertOfficialArtifactSha(manifestSha256: string, confirmedSha256: string): void {
	const result = classifyOfficialArtifactSha(manifestSha256, confirmedSha256);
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
		return parts[parts.length - 1] || MANAGED_PI_PI_ASSET_NAME;
	}
}

async function fileSha256(path: string): Promise<string> {
	return sha256Hex(new Uint8Array(await Bun.file(path).arrayBuffer()));
}

/** The version the bundled Bun reports, or a refusal naming the executable. */
async function readBunVersion(bunPath: string): Promise<string> {
	const process = Bun.spawn({ cmd: [bunPath, "--version"], stdout: "pipe", stderr: "pipe" });
	const stdout = await new Response(process.stdout).text();
	const stderr = await new Response(process.stderr).text();
	if ((await process.exited) !== 0) {
		throw new OfficialArtifactError(
			`the bundled Bun ${bunPath} did not report its version: ${stderr.trim() || stdout.trim()}`,
		);
	}
	const version = stdout.trim();
	if (version.length === 0) {
		throw new OfficialArtifactError(`the bundled Bun ${bunPath} reported no version`);
	}
	return version;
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

/**
 * Verify the manifest, the tarball digest, and the bundled Bun, then extract the npm tree.
 *
 * The artifact root carries the release manifest, the Pi tarball, and the bundled Bun. The
 * measurement manifest (`--inputs`, or the artifact root's own when the caller passes none) must
 * name the same Pi digest; a mismatch is refused before anything is extracted or spawned.
 */
export async function loadOfficialArtifact(options: {
	artifactRoot: string;
	workRoot: string;
	/**
	 * Manifest that pairs the artifact with the measured bundle. Defaults to the artifact root's own
	 * `manifest.json`; a build directory passed with `--inputs` names its own instead, while the
	 * artifact root still supplies the tarball and the confirmed digest.
	 */
	manifestPath?: string;
	/** Host the official artifact runs. Defaults to the official Pi. */
	host?: HostDescriptor;
}): Promise<OfficialArtifact> {
	const host = options.host ?? hostDescriptor();
	const confirmedPath = join(options.artifactRoot, MANAGED_PI_SET_MANIFEST_NAME);
	const confirmed = requireCurrentStoredManifest(await loadManagedManifest(confirmedPath), confirmedPath);
	const manifestPath = options.manifestPath ?? confirmedPath;
	const manifest =
		manifestPath === confirmedPath
			? confirmed
			: requireCurrentStoredManifest(await loadManagedManifest(manifestPath), manifestPath);
	// The confirmed digest is the artifact root's release manifest, independent of the measurement
	// input, so an unofficial manifest-and-tarball pair cannot pass as the official artifact (design D8).
	assertOfficialArtifactSha(manifest.pi.artifact.sha256, confirmed.pi.artifact.sha256);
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
	// The npm tarball root is `pi/`, so the package root is `pi/node_modules/<pkg>`; a fixture
	// tarball may extract flat, and this staging directory is not a release set, so the two fields
	// are joined here instead of through `hostPackageDir`.
	const nested = hostPackageDir(piDir, host);
	const packageDir = existsSync(nested) ? nested : piDir;
	const executablePath = join(packageDir, host.executableName);
	const executableSha256 = await fileSha256(executablePath);
	// The official mode runs the npm entry point on the verified bundled Bun the artifact root
	// carries; there is no fallback to the runner's own runtime (design D8).
	const bunPath = join(options.artifactRoot, MANAGED_PI_SET_BUN_NAME);
	const bunSha256 = await fileSha256(bunPath).catch((error: unknown) => {
		throw new OfficialArtifactError(
			`the bundled Bun is missing or unreadable at ${bunPath}: ${error instanceof Error ? error.message : String(error)}`,
		);
	});
	const bunVersion = await readBunVersion(bunPath);
	if (bunVersion !== confirmed.bun.version) {
		throw new OfficialArtifactError(
			`the bundled Bun at ${bunPath} reports ${bunVersion}, not the manifest ${confirmed.bun.version}`,
		);
	}
	const bunfigPath = join(options.workRoot, MANAGED_PI_SET_BUNFIG_NAME);
	await writeFile(bunfigPath, "");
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
		bunPath,
		bunSha256,
		bunVersion,
		bunfigPath,
		launchCommand: host.launchCommand({ bun: bunPath, bunfig: bunfigPath, cli: executablePath }),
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
 * The extracted entry point and the bundled Bun both come from the verified artifact. Recomputing
 * both digests right before launch detects a staged file that changed after extraction. A mismatch
 * throws, so the runner neither spawns Pi nor writes a result.
 */
export function createOfficialLaunchVerifier(
	artifact: Pick<OfficialArtifact, "executablePath" | "executableSha256" | "bunPath" | "bunSha256">,
): () => Promise<void> {
	return async () => {
		const current = await fileSha256(artifact.executablePath);
		if (current !== artifact.executableSha256) {
			throw new OfficialArtifactError(
				`the launch target changed after extraction: ${current} is not ${artifact.executableSha256}`,
			);
		}
		const bun = await fileSha256(artifact.bunPath);
		if (bun !== artifact.bunSha256) {
			throw new OfficialArtifactError(
				`the bundled Bun changed after verification: ${bun} is not ${artifact.bunSha256}`,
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
	bunVersion: string;
	bundleSha256: string;
	bundleVersion?: string;
	targetCommit?: string;
	workingTreeClean?: boolean;
}): OfficialIdentity {
	return {
		piVersion: input.manifest.pi.version,
		artifactSha256: input.artifactSha256,
		executableSha256: input.executableSha256,
		bunVersion: input.bunVersion,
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
