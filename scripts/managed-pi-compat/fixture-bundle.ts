/**
 * A managed set built around an extension bundle the caller supplies.
 *
 * `--mode fixture` measures the installed managed set, which is a released bundle. Reviewing a change to
 * the extension with that set would report the behaviour of the code that shipped without the change, so
 * the runner needs a set whose spirits artifacts are the ones just built.
 *
 * The Pi half of the set is copied rather than linked. `verifyManagedSet` reads the overlay package out
 * of the Pi directory and creates one when it is missing, and a link would let that write land in the
 * user's installed set — the run's whole point is that it touches nothing outside its own roots.
 * `pi.tar.gz` is left out: the fixture route launches the extracted tree, and the tarball is only read
 * when an official artifact is being verified from scratch.
 */

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type HostDescriptor, hostDescriptor } from "../../packages/spirits/src/managed-pi/host.ts";
import {
	managedBunfigPath,
	managedBunPath,
	managedExtensionPath,
	managedManifestPath,
	managedPiTreeDir,
	managedSetDir,
} from "../../packages/spirits/src/managed-pi/layout.ts";
import { type LegacyManagedManifest, loadManagedManifest } from "../../packages/spirits/src/managed-pi/manifest.ts";
import { sha256Hex } from "../../packages/spirits/src/managed-pi/overlay.ts";
import {
	type VerifiedManagedSet,
	verifyManagedSet,
	writeInstalledStateForSet,
} from "../../packages/spirits/src/managed-pi/verify.ts";

/**
 * The host launch prefix for a verified set (design D3): the set's bundled Bun, the isolation flags,
 * and the entry point. The compatibility runner's direct-launch sites reuse it so the runtime and
 * the flags cannot drift from the managed route.
 */
export function stagedLaunchCommand(
	set: Pick<VerifiedManagedSet, "root" | "setId" | "bunExecutable" | "piExecutable">,
	host: HostDescriptor = hostDescriptor(),
): readonly string[] {
	return host.launchCommand({
		bun: set.bunExecutable,
		bunfig: managedBunfigPath(set.root, set.setId),
		cli: set.piExecutable,
	});
}

/** The extension the staged set runs, with the digest the set records for it. */
export interface StagedBundle {
	set: VerifiedManagedSet;
	extensionPath: string;
	extensionSha256: string;
}

/**
 * Stage a managed set around `bundle`, in the run's own work root.
 *
 * The installed manifest pins the Pi artifact and the overlay, and those pins carry over unchanged. The
 * extension entry is re-pinned to the bundle that was just written, because a manifest that named another
 * bundle would fail verification — and the point of the staged set is that its extension is this one.
 * Pinning is not attestation: the fixture route measures behaviour, and the official route is what
 * checks an artifact against the release digest.
 */
export async function stageFixtureBundle(options: {
	/** The managed root whose installed set supplies the Pi artifact. */
	artifactRoot: string;
	setId: string;
	/** The extension bundle to run instead of the installed one. */
	bundle: string;
	/** The run's work root, which the runner cleans up. */
	workRoot: string;
}): Promise<StagedBundle> {
	const root = join(options.workRoot, "managed-set");
	const setDir = managedSetDir(root, options.setId);
	await rm(root, { recursive: true, force: true });
	await mkdir(setDir, { recursive: true });
	// The whole Pi tree travels, not only the package root: the host resolves its dependencies from
	// `pi/node_modules/`, so a staged set that carried only the package would not launch.
	await cp(managedPiTreeDir(options.artifactRoot, options.setId), managedPiTreeDir(root, options.setId), {
		recursive: true,
	});
	// The empty Bun config travels with the set: the staged set is verified by the same launch path,
	// and a set without it is not the set the release installs (design D2).
	await cp(managedBunfigPath(options.artifactRoot, options.setId), managedBunfigPath(root, options.setId));
	// Read the stored manifest before staging the runtime: the shape decides whether there is one.
	// A set installed before the Bun member stages as the set without Bun it is (design D10), and an
	// unreadable manifest fails with its own reason instead of an ENOENT on a missing `<set>/bun`.
	const installedPath = managedManifestPath(options.artifactRoot, options.setId);
	const stored = await loadManagedManifest(installedPath);
	if (stored.shape === "current") {
		// The staged manifest carries the installed one's bun member, so the installed runtime has to
		// come along or the verification below fails on a missing `<set>/bun`.
		await cp(managedBunPath(options.artifactRoot, options.setId), managedBunPath(root, options.setId));
	}
	const installed = stored.manifest;
	const bytes = await readFile(options.bundle);
	const extensionSha256 = sha256Hex(bytes);
	const manifest: LegacyManagedManifest = {
		...installed,
		extension: { ...installed.extension, artifact: { ...installed.extension.artifact, sha256: extensionSha256 } },
	};
	const extensionPath = managedExtensionPath(root, options.setId);
	await writeFile(extensionPath, bytes);
	await writeFile(managedManifestPath(root, options.setId), `${JSON.stringify(manifest, null, "\t")}\n`);
	// The same verifier the install path uses, so a staged set that would not launch fails here rather
	// than in the middle of an item.
	await writeInstalledStateForSet(setDir, manifest);
	return { set: await verifyManagedSet(root, options.setId), extensionPath, extensionSha256 };
}
