/**
 * Manifest for the managed Pi experimental route.
 *
 * A manifest pins every artifact of one supported set: the official Pi tarball, the pinned Bun
 * runtime, the prebundled spirits extension, the generated overlay package, and any assets.
 * Parsing a release manifest is strict so a missing checksum or an unsupported platform fails
 * before anything is installed. A manifest *stored* in a set may predate the Bun member and is
 * then read as the legacy shape (design D10 of `bundle-bun-in-managed-set`).
 */

import { readFile } from "node:fs/promises";
import { MANAGED_PI_PLATFORM, PINNED_PI } from "../constants.ts";

/** One downloadable artifact with its expected SHA256. */
export interface ManagedArtifact {
	/** Absolute or release-relative URL. */
	url: string;
	/** Lowercase or uppercase SHA256 hex digest. */
	sha256: string;
}

/** One non-code asset shipped with the set. */
export interface ManagedAsset extends ManagedArtifact {
	/** File name inside the release set. */
	name: string;
}

/** Overlay metadata generated after extracting the official artifact. */
export interface ManagedOverlay {
	/** Overlay identity recorded in the manifest. */
	version: string;
	/** SHA256 of the generated `package.json`. */
	sha256: string;
}

/** A complete supported managed Pi set. */
export interface ManagedManifest {
	/** Manifest format version. */
	schemaVersion: 1;
	/** Stable set identifier, used as the release directory name. */
	setId: string;
	/** Supported platform, for example `linux-x64`. */
	platform: string;
	/** Official Pi artifact and version. */
	pi: {
		version: string;
		artifact: ManagedArtifact;
	};
	/** Prebundled spirits extension. */
	extension: {
		version: string;
		artifact: ManagedArtifact;
	};
	/** Pinned Bun runtime the managed route starts the cell child on. */
	bun: {
		version: string;
		artifact: ManagedArtifact;
	};
	/** Generated package metadata overlay. */
	overlay: ManagedOverlay;
	/** Extra assets shipped next to the bundle. */
	assets: ManagedAsset[];
}

/**
 * The members every managed manifest has pinned. A set installed before the change that bundled
 * Bun has exactly this and no more (design D10), so code that does not need the Bun member —
 * install, verification, the installed-state write — takes this shape and a legacy set keeps
 * flowing through it.
 */
export type LegacyManagedManifest = Omit<ManagedManifest, "bun">;

/**
 * A manifest read from a stored set, told apart by shape: `current` carries the Bun member, and
 * `legacy` is the pre-Bun shape a set installed before this change left behind (design D10).
 */
export type StoredManagedManifest =
	| { readonly shape: "current"; readonly manifest: ManagedManifest }
	| { readonly shape: "legacy"; readonly manifest: LegacyManagedManifest };

/**
 * The shape install, the stored-manifest rewrite, and the installed-state write accept: every set
 * pins the {@link LegacyManagedManifest} members, and a set built by this change pins the Bun
 * member on top (design D10). Both {@link ManagedManifest} and {@link LegacyManagedManifest}
 * satisfy it, so a repair of a stored manifest of either shape flows through the same install.
 */
export type InstallableManifest = LegacyManagedManifest & { bun?: ManagedManifest["bun"] };

/** Raised when a manifest is missing, malformed, or unsupported. */
export class ManagedManifestError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ManagedManifestError";
	}
}

/** Release download origin of the pinned official Pi artifact. */
const PINNED_PI_RELEASE_ORIGIN = "https://github.com/earendil-works/pi/releases/download";

/** Origin npm serves package tarballs from. */
const NPM_REGISTRY_ORIGIN = "https://registry.npmjs.org";

const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const SET_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

/** Download URL of the pinned official Pi artifact. */
function pinnedPiArtifactUrl(): string {
	return `${PINNED_PI_RELEASE_ORIGIN}/v${PINNED_PI.version}/${PINNED_PI.artifactName}`;
}

/**
 * Download URL of the pinned Bun tarball, derived the way {@link pinnedPiArtifactUrl} derives the
 * host's from its release: registry origin, the scoped package name, and the unscoped file name npm
 * publishes the tarball under (`@oven/bun-linux-x64` → `bun-linux-x64-<version>.tgz`).
 */
function pinnedBunArtifactUrl(): string {
	const unscoped = PINNED_PI.bunNpmPackage.replace(/^@[^/]+\//, "");
	return `${NPM_REGISTRY_ORIGIN}/${PINNED_PI.bunNpmPackage}/-/${unscoped}-${PINNED_PI.bunVersion}.tgz`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
	if (typeof value !== "string" || value.trim().length === 0) {
		throw new ManagedManifestError(`Manifest field ${field} must be a non-empty string.`);
	}
	return value;
}

function requireSha256(value: unknown, field: string): string {
	const text = requireString(value, field);
	if (!SHA256_PATTERN.test(text)) {
		throw new ManagedManifestError(`Manifest field ${field} must be a SHA256 hex digest.`);
	}
	return text.toLowerCase();
}

function requireArtifact(value: unknown, field: string): ManagedArtifact {
	if (!isRecord(value)) {
		throw new ManagedManifestError(`Manifest field ${field} must be an object.`);
	}
	return {
		url: requireString(value.url, `${field}.url`),
		sha256: requireSha256(value.sha256, `${field}.sha256`),
	};
}

function requireAsset(value: unknown, index: number): ManagedAsset {
	const field = `assets[${index}]`;
	if (!isRecord(value)) {
		throw new ManagedManifestError(`Manifest field ${field} must be an object.`);
	}
	return {
		name: requireString(value.name, `${field}.name`),
		...requireArtifact(value, field),
	};
}

/**
 * Validate a manifest that must carry the Bun member (a release manifest, design D1/D10).
 *
 * The pre-Bun stored shape is not a manifest this build installs from a release: it names no
 * runtime, so it is rejected here rather than installed and noticed at the first cell.
 */
export function parseManagedManifest(value: unknown): ManagedManifest {
	const stored = parseStoredManagedManifest(value);
	if (stored.shape === "legacy") {
		throw new ManagedManifestError("Manifest field bun must be an object.");
	}
	return stored.manifest;
}

/**
 * Validate the members every manifest pins and tell the two stored shapes apart (design D10).
 *
 * A stored manifest written before the set gained Bun is a valid `legacy` read. A `bun` field that
 * is present but malformed is an error, never a legacy read: a set that means to carry a runtime
 * and pins it wrong is damaged, not old.
 */
export function parseStoredManagedManifest(value: unknown): StoredManagedManifest {
	if (!isRecord(value)) {
		throw new ManagedManifestError("Manifest must be a JSON object.");
	}
	if (value.schemaVersion !== 1) {
		throw new ManagedManifestError("Manifest schemaVersion must be 1.");
	}
	const platform = requireString(value.platform, "platform");
	if (platform !== MANAGED_PI_PLATFORM) {
		throw new ManagedManifestError(`Unsupported managed Pi platform: ${platform}.`);
	}
	const setId = requireString(value.setId, "setId");
	if (!SET_ID_PATTERN.test(setId)) {
		throw new ManagedManifestError(`Manifest field setId is not a safe release id: ${setId}.`);
	}
	if (!isRecord(value.pi)) {
		throw new ManagedManifestError("Manifest field pi must be an object.");
	}
	if (!isRecord(value.extension)) {
		throw new ManagedManifestError("Manifest field extension must be an object.");
	}
	if (!isRecord(value.overlay)) {
		throw new ManagedManifestError("Manifest field overlay must be an object.");
	}
	if (!Array.isArray(value.assets)) {
		throw new ManagedManifestError("Manifest field assets must be an array.");
	}
	const base: LegacyManagedManifest = {
		schemaVersion: 1,
		setId,
		platform,
		pi: {
			version: requireString(value.pi.version, "pi.version"),
			artifact: requireArtifact(value.pi.artifact, "pi.artifact"),
		},
		extension: {
			version: requireString(value.extension.version, "extension.version"),
			artifact: requireArtifact(value.extension.artifact, "extension.artifact"),
		},
		overlay: {
			version: requireString(value.overlay.version, "overlay.version"),
			sha256: requireSha256(value.overlay.sha256, "overlay.sha256"),
		},
		assets: value.assets.map(requireAsset),
	};
	if (value.bun === undefined) {
		return { shape: "legacy", manifest: base };
	}
	if (!isRecord(value.bun)) {
		throw new ManagedManifestError("Manifest field bun must be an object.");
	}
	return {
		shape: "current",
		manifest: {
			...base,
			bun: {
				version: requireString(value.bun.version, "bun.version"),
				artifact: requireArtifact(value.bun.artifact, "bun.artifact"),
			},
		},
	};
}

/**
 * The current shape of a stored manifest, refusing the pre-Bun legacy one.
 *
 * Routes that read a set built by this change — the compatibility runner's manifest read, the
 * fixture staging — name the runtime and take this. The launch routes do not: they keep the
 * legacy set working (design D10).
 */
export function requireCurrentStoredManifest(stored: StoredManagedManifest, path: string): ManagedManifest {
	if (stored.shape === "legacy") {
		throw new ManagedManifestError(
			`The managed manifest at ${path} predates the bundled Bun and has no bun member. Run \`spirits managed-pi update\` to reinstall the set with it.`,
		);
	}
	return stored.manifest;
}

/**
 * Read and validate a manifest from disk.
 *
 * A stored manifest from before the set gained Bun comes back as the legacy shape rather than
 * failing (design D10); a release manifest goes through {@link parseManagedManifest}, which makes
 * the member required.
 */
export async function loadManagedManifest(path: string): Promise<StoredManagedManifest> {
	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		throw new ManagedManifestError(
			`Could not read the managed Pi manifest at ${path}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (error) {
		throw new ManagedManifestError(
			`The managed Pi manifest at ${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	return parseStoredManagedManifest(parsed);
}

/**
 * The supported set, built from `PINNED_PI` (the pinned Pi version, Linux x64 today). The version is
 * never written here, so a host bump cannot leave this note behind.
 *
 * The extension checksum is filled in by `scripts/build-managed-pi-inputs.ts`; this function is the
 * code-level description of the host and overlay half so tests and docs can refer to it.
 */
export function firstSupportedManifest(extension: { url: string; sha256: string; version: string }): ManagedManifest {
	return parseManagedManifest({
		schemaVersion: 1,
		setId: `pi-${PINNED_PI.version}`,
		platform: MANAGED_PI_PLATFORM,
		pi: {
			version: PINNED_PI.version,
			artifact: {
				url: pinnedPiArtifactUrl(),
				sha256: PINNED_PI.artifactSha256,
			},
		},
		extension: {
			version: extension.version,
			artifact: { url: extension.url, sha256: extension.sha256 },
		},
		bun: {
			version: PINNED_PI.bunVersion,
			artifact: { url: pinnedBunArtifactUrl(), sha256: PINNED_PI.bunArtifactSha256 },
		},
		overlay: {
			version: PINNED_PI.overlayVersion,
			sha256: PINNED_PI.overlaySha256,
		},
		assets: [],
	});
}
