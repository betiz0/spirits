/**
 * Integrity verification for an installed managed set.
 *
 * The manifest pins the downloadable artifacts. After extraction the executable has no tarball
 * digest of its own, so install writes a small `installed.json` with the executable digest. Launch
 * verifies the state, the overlay, the bundle, and the executable before spawning anything.
 */

import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
	MANAGED_PI_PLATFORM,
	MANAGED_PI_REPAIR_COMMAND,
	MANAGED_PI_ROLLBACK_HINT,
	MANAGED_PI_SET_BUN_NAME,
	MANAGED_PI_SET_BUNFIG_NAME,
	MANAGED_PI_SET_EXTENSION_NAME,
	MANAGED_PI_SET_INSTALLED_STATE_NAME,
	MANAGED_PI_UPDATE_COMMAND,
	managedSetId,
} from "../constants.ts";
import { hostExecutablePath, hostPackageDir, OFFICIAL_PI_HOST, type HostDescriptor } from "./host.ts";
import { readAndCreateOverlay, sha256Hex } from "./overlay.ts";
import { loadManagedManifest, type InstallableManifest, type LegacyManagedManifest } from "./manifest.ts";
import {
	managedBunfigPath,
	managedBunPath,
	managedExtensionPath,
	managedInstalledStatePath,
	managedManifestPath,
	managedPiDir,
	managedPiExecutable,
	managedSetDir,
} from "./layout.ts";

/** Raised when the installed set is missing, corrupt, or does not match its manifest. */
export class ManagedSetError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ManagedSetError";
	}
}

/** State written after a successful install or update. */
export interface ManagedInstalledState {
	schemaVersion: 1;
	setId: string;
	piExecutableSha256: string;
	extensionSha256: string;
	overlaySha256: string;
	/**
	 * Digest of the empty `<set>/bunfig.toml` the launch passes to the bundled Bun with `--config`.
	 * Absent on a set installed before this change, whose state predates the file; launch refuses
	 * such a set the same way it refuses one without the recorded Bun (design D6).
	 */
	bunfigSha256?: string;
	/**
	 * Digest of the extracted `<set>/bun` executable. Absent on a set installed before the set
	 * gained Bun (design D10); launch refuses such a set, because the npm tree always ships a
	 * runtime and a set without the record is not the set this build installs (design D6).
	 */
	bunSha256?: string;
}

/** A verified managed set ready to launch. */
export interface VerifiedManagedSet {
	root: string;
	setId: string;
	/**
	 * The set's manifest. A set stored before the Bun member exists reads as the legacy shape
	 * (design D10), so launch routes only ever see the members every shape pins.
	 */
	manifest: LegacyManagedManifest;
	piExecutable: string;
	packageDir: string;
	extensionPath: string;
	/**
	 * Path of the bundled Bun executable, which runs the host and the tsrepl cell children. Every
	 * set this build installs records the Bun digest, so launch always has one; a set without the
	 * record is refused before this is read (design D6).
	 */
	bunExecutable: string;
}

async function fileSha256(path: string): Promise<string> {
	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
	} catch (error) {
		throw new ManagedSetError(
			`Could not read ${path}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	return sha256Hex(bytes);
}

/** Write the installed state for a set directory that already contains the files. */
export async function writeInstalledStateForSet(
	setDir: string,
	manifest: InstallableManifest,
	host: HostDescriptor = OFFICIAL_PI_HOST,
): Promise<void> {
	const state: ManagedInstalledState = {
		schemaVersion: 1,
		setId: manifest.setId,
		piExecutableSha256: await fileSha256(hostExecutablePath(setDir, host)),
		extensionSha256: await fileSha256(join(setDir, MANAGED_PI_SET_EXTENSION_NAME)),
		overlaySha256: (await readAndCreateOverlay(hostPackageDir(setDir, host), host)).sha256,
		bunfigSha256: await fileSha256(join(setDir, MANAGED_PI_SET_BUNFIG_NAME)),
	};
	// The manifest pins the Bun tarball, not the extracted executable, so the digest of `<set>/bun`
	// is recorded here the way the host executable digest is — there is no manifest value to
	// compare it against. A manifest without the bun member never placed a runtime, so the field
	// stays absent and the set keeps launching as the set without Bun it is (design D10).
	if (manifest.bun !== undefined) {
		state.bunSha256 = await fileSha256(join(setDir, MANAGED_PI_SET_BUN_NAME));
	}
	if (state.extensionSha256 !== manifest.extension.artifact.sha256) {
		throw new ManagedSetError("The extension bundle does not match the manifest checksum.");
	}
	if (state.overlaySha256 !== manifest.overlay.sha256) {
		throw new ManagedSetError("The generated overlay does not match the manifest checksum.");
	}
	await Bun.write(join(setDir, MANAGED_PI_SET_INSTALLED_STATE_NAME), `${JSON.stringify(state, null, "\t")}\n`);
}

/** Write the installed state after all files have been verified. */
export async function writeInstalledState(
	root: string,
	setId: string,
	host: HostDescriptor = OFFICIAL_PI_HOST,
): Promise<void> {
	const stored = await loadManagedManifest(managedManifestPath(root, setId));
	await writeInstalledStateForSet(managedSetDir(root, setId), stored.manifest, host);
}

async function readInstalledState(root: string, setId: string): Promise<ManagedInstalledState> {
	const path = managedInstalledStatePath(root, setId);
	let parsed: unknown;
	try {
		parsed = JSON.parse(await readFile(path, "utf8"));
	} catch (error) {
		throw new ManagedSetError(
			`The managed set is not installed or its state is unreadable: ${path} (${error instanceof Error ? error.message : String(error)})`,
		);
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new ManagedSetError(`The managed set state is not an object: ${path}`);
	}
	const state = parsed as Record<string, unknown>;
	const fields = ["setId", "piExecutableSha256", "extensionSha256", "overlaySha256"] as const;
	for (const field of fields) {
		if (typeof state[field] !== "string") {
			throw new ManagedSetError(`The managed set state has no ${field}: ${path}`);
		}
	}
	if (state.schemaVersion !== 1 || state.setId !== setId) {
		throw new ManagedSetError(`The managed set state is for another set: ${path}`);
	}
	// Absent means the pre-Bun shape (design D10) or the pre-bunfig shape (design D6); present means
	// it must be a digest. A missing record is what makes the set one this build does not install,
	// so it is reported as absent rather than thrown: the launch routes migrate such a set.
	if (state.bunSha256 !== undefined && typeof state.bunSha256 !== "string") {
		throw new ManagedSetError(`The managed set state has an invalid bunSha256: ${path}`);
	}
	if (state.bunfigSha256 !== undefined && typeof state.bunfigSha256 !== "string") {
		throw new ManagedSetError(`The managed set state has an invalid bunfigSha256: ${path}`);
	}
	return state as unknown as ManagedInstalledState;
}

/** Verify every recorded part of a set and return the paths launch needs. */
export async function verifyManagedSet(
	root: string,
	setId: string,
	host: HostDescriptor = OFFICIAL_PI_HOST,
): Promise<VerifiedManagedSet> {
	const stored = await loadManagedManifest(managedManifestPath(root, setId));
	const manifest = stored.manifest;
	if (manifest.setId !== setId) {
		throw new ManagedSetError(`The installed manifest is for ${manifest.setId}, not ${setId}.`);
	}
	const state = await readInstalledState(root, setId);
	const extensionPath = managedExtensionPath(root, setId);
	const piExecutable = managedPiExecutable(root, setId, host);
	const packageDir = managedPiDir(root, setId, host);
	const bunfigPath = managedBunfigPath(root, setId);

	// The npm tree is the host's load path. The package root must be a directory and the entry point
	// a file, so a tree that was replaced or removed is caught before anything is spawned.
	const packageStat = await stat(packageDir).catch(() => {
		throw new ManagedSetError(`The managed Pi package directory is missing: ${packageDir}`);
	});
	if (!packageStat.isDirectory()) {
		throw new ManagedSetError(`The managed Pi package path is not a directory: ${packageDir}`);
	}
	const executableStat = await stat(piExecutable).catch(() => {
		throw new ManagedSetError(`The managed Pi entry point is missing: ${piExecutable}`);
	});
	if (!executableStat.isFile()) {
		throw new ManagedSetError(`The managed Pi entry point is not a file: ${piExecutable}`);
	}
	const bunfigSha = await fileSha256(bunfigPath).catch(() => {
		throw new ManagedSetError(`The managed Bun config file is missing or unreadable: ${bunfigPath}`);
	});
	// A state written before the set carried the file has no record to compare against, so the set
	// cannot be verified: it is refused with the explicit-update hint, exactly like a set whose
	// state records no bundled Bun (design D6).
	if (state.bunfigSha256 === undefined) {
		throw new ManagedSetError(
			`The managed set has no recorded Bun config. Run \`${MANAGED_PI_UPDATE_COMMAND}\` to reinstall it.`,
		);
	}
	if (bunfigSha !== state.bunfigSha256) {
		throw new ManagedSetError("The managed Bun config file does not match its recorded checksum.");
	}

	const extensionSha = await fileSha256(extensionPath);
	if (extensionSha !== manifest.extension.artifact.sha256 || extensionSha !== state.extensionSha256) {
		throw new ManagedSetError("The installed extension bundle does not match its recorded checksum.");
	}
	const overlay = await readAndCreateOverlay(packageDir, host);
	if (overlay.sha256 !== manifest.overlay.sha256 || overlay.sha256 !== state.overlaySha256) {
		throw new ManagedSetError("The installed overlay package.json does not match its recorded checksum.");
	}
	const executableSha = await fileSha256(piExecutable);
	if (executableSha !== state.piExecutableSha256) {
		throw new ManagedSetError("The managed Pi executable does not match its recorded checksum.");
	}
	const mode = (await stat(piExecutable)).mode;
	if ((mode & 0o111) === 0) {
		throw new ManagedSetError("The managed Pi executable is not executable.");
	}
	// Launch verifies offline, so the Bun check is the recorded executable digest and its mode,
	// exactly like the host's. The npm tree always ships a runtime, so a state without the recorded
	// digest is a set this build does not install: it is refused with the explicit-update hint rather
	// than launched on the launcher's own Bun (design D6).
	if (state.bunSha256 === undefined) {
		throw new ManagedSetError(
			`The managed set has no recorded Bun runtime. Run \`${MANAGED_PI_UPDATE_COMMAND}\` to reinstall it.`,
		);
	}
	const bunExecutable = managedBunPath(root, setId);
	const bunSha = await fileSha256(bunExecutable).catch((error: unknown) => {
		throw new ManagedSetError(
			`The managed Bun executable is missing or unreadable: ${error instanceof Error ? error.message : String(error)}`,
		);
	});
	if (bunSha !== state.bunSha256) {
		throw new ManagedSetError("The managed Bun executable does not match its recorded checksum.");
	}
	if (((await stat(bunExecutable)).mode & 0o111) === 0) {
		throw new ManagedSetError("The managed Bun executable is not executable.");
	}
	return { root, setId, manifest, piExecutable, packageDir, extensionPath, bunExecutable };
}

/**
 * True when the set at `setId` is the one this build installs: the id this build names, and an
 * installed state that records the bundled Bun the npm tree runs on (design D5/D6).
 *
 * A set under another id is the compiled-binary set or another release's, and a state without the
 * Bun digest is the pre-Bun shape; a launcher that has a release reinstalls either. An unreadable
 * state throws instead of returning false, because that set exists and cannot be verified — the
 * launch routes refuse it rather than reinstalling over a disk or permission problem.
 */
export async function managedSetIsCurrent(root: string, setId: string): Promise<boolean> {
	const state = await readInstalledState(root, setId);
	// A set without the recorded Bun or the recorded Bun config is the set a launcher built before
	// this change installed: the id can match (the pre-段2 launcher installs the manifest's id), so
	// the records are the discriminator (design D6).
	return setId === managedSetId() && state.bunSha256 !== undefined && state.bunfigSha256 !== undefined;
}

/** Platform identifier used by the manifest, derived from the runtime platform and arch. */
export function managedPlatformId(platform: NodeJS.Platform = process.platform, arch: string = process.arch): string {
	return `${platform}-${arch}`;
}

/**
 * Reject a set that was copied from another platform before spawning anything.
 *
 * The manifest itself is platform-pinned, so this catches both an unsupported artifact and a
 * managed root copied to a machine the release was not built for.
 */
export function assertSupportedManagedPlatform(
	manifestPlatform: string,
	platform: NodeJS.Platform = process.platform,
	arch: string = process.arch,
): void {
	if (manifestPlatform !== MANAGED_PI_PLATFORM) {
		throw new ManagedSetError(
			`The managed set targets ${manifestPlatform}; this build supports ${MANAGED_PI_PLATFORM}.`,
		);
	}
	const actual = managedPlatformId(platform, arch);
	if (actual !== MANAGED_PI_PLATFORM) {
		throw new ManagedSetError(
			`Unsupported platform ${actual}: the managed Pi route supports ${MANAGED_PI_PLATFORM} only.`,
		);
	}
}

/**
 * Return a human-readable reason plus both ways out.
 *
 * The install hint covers a set that is not installed yet. A set that is installed but has a
 * missing or tampered member (a failed `verifyManagedSet()`, e.g. the bundled Bun) is restored by
 * repair, which re-installs the stored manifest without resolving a release.
 */
export function managedSetFailureMessage(reason: string): string {
	return [
		reason,
		"Run `spirits managed-pi install` to install or repair the managed Pi set.",
		`Run \`${MANAGED_PI_REPAIR_COMMAND}\` to restore an installed set from its stored manifest.`,
		"The default launch (`spirits`) starts the same managed set and is the supported route.",
	].join("\n");
}

/**
 * Reason plus the two ways out: the repair command and the way back to a previous spirits binary.
 *
 * Every managed failure the user can act on shows both. Naming only the repair command would leave a
 * user who cannot reach the network looking at a command that also fails, with the way back hidden.
 */
export function managedRepairHint(reason: string): string {
	return [reason, `Repair: ${MANAGED_PI_REPAIR_COMMAND}`, MANAGED_PI_ROLLBACK_HINT].join("\n");
}
