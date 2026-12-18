/**
 * The release contract words — the artifact name and the tag prefix — are defined in
 * `packages/spirits/src/constants.ts` (`RELEASE_ARTIFACT_NAME`, `RELEASE_TAG_PREFIX`). Files that
 * cannot import TypeScript repeat them, so this test fails when a copy drifts from the definition.
 * It is read-only: it never writes to the files it reads.
 *
 * Verified files and the line shapes they must carry:
 *
 * - `scripts/install.sh` — the lines `ARTIFACT="<name>"` and `TAG_PREFIX="<prefix>"`.
 * - `scripts/self-update-smoke.sh` — the same two lines.
 * - `.github/workflows/spirits-release.yml` — the tag trigger item `- '<prefix>*'`, the expansions
 *   `${GITHUB_REF_NAME#<prefix>}`, and `dist/` paths covering the artifact and its `.sha256`.
 *
 * An extraction of zero values fails, so rewriting a line shape cannot silence the check.
 * `theme-assets-contract.test.ts` asks whether theme assets are attached and kept out of the
 * installer; this file asks whether the same two release words are written identically everywhere.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findRepoRoot } from "./architecture/repo.ts";
import { RELEASE_ARTIFACT_NAME, RELEASE_TAG_PREFIX } from "../src/constants.ts";

const ROOT = findRepoRoot(import.meta.dir)!;

function read(relativePath: string): string {
	return readFileSync(join(ROOT, relativePath), "utf8");
}

/** Unique capture-group matches, sorted for stable comparisons. */
function captures(source: string, pattern: RegExp): string[] {
	return [...new Set([...source.matchAll(pattern)].map((match) => match[1]))].sort();
}

/** Assert every extracted copy equals the definition, reporting file, actual value, and constant. */
function expectCopies(
	file: string,
	label: string,
	actual: string[],
	constant: string,
	expected: string,
): void {
	expect(actual.length, `${file}: no ${label} extracted; expected a copy equal to ${constant}`).toBeGreaterThan(0);
	expect(
		actual,
		`${file}: ${label} drifted from ${constant}: actual ${JSON.stringify(actual)}, expected ["${expected}"]`,
	).toEqual([expected]);
}

function shellVar(source: string, name: string): string[] {
	return captures(source, new RegExp(`^${name}="([^"]*)"\\r?$`, "gm"));
}

function expectShellContract(file: string): void {
	const source = read(file);
	expectCopies(file, 'ARTIFACT=""', shellVar(source, "ARTIFACT"), "RELEASE_ARTIFACT_NAME", RELEASE_ARTIFACT_NAME);
	expectCopies(file, 'TAG_PREFIX=""', shellVar(source, "TAG_PREFIX"), "RELEASE_TAG_PREFIX", RELEASE_TAG_PREFIX);
}

test("install.sh repeats the release contract from constants.ts", () => {
	expectShellContract("scripts/install.sh");
});

test("self-update-smoke.sh repeats the release contract from constants.ts", () => {
	expectShellContract("scripts/self-update-smoke.sh");
});

test("spirits-release.yml repeats the release contract from constants.ts", () => {
	const file = ".github/workflows/spirits-release.yml";
	const source = read(file);

	const prefixes = [
		// The tag trigger: `push: tags: - 'spirits-v*'`.
		...captures(source, /^\s*-\s*'([A-Za-z0-9._-]+)\*'\s*$/gm),
		// The version strips: `${GITHUB_REF_NAME#spirits-v}`.
		...captures(source, /\$\{GITHUB_REF_NAME#([^}]+)\}/g),
	];
	expectCopies(file, "tag prefix", [...new Set(prefixes)].sort(), "RELEASE_TAG_PREFIX", RELEASE_TAG_PREFIX);

	const distNames = captures(source, /dist\/([A-Za-z0-9._-]+)/g);
	expect(distNames.length, `${file}: no dist/ path extracted; the artifact name must appear`).toBeGreaterThan(0);
	expect(
		distNames,
		`${file}: artifact drifted from RELEASE_ARTIFACT_NAME: found ${JSON.stringify(distNames)}, ` +
			`expected dist paths for ["${RELEASE_ARTIFACT_NAME}", "${RELEASE_ARTIFACT_NAME}.sha256"]`,
	).toEqual(
		expect.arrayContaining([RELEASE_ARTIFACT_NAME, `${RELEASE_ARTIFACT_NAME}.sha256`]),
	);
});
