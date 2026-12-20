# Design

## Context

See proposal.md - Why. Primary references: `docs/spirits-design.md` (runtime section), `docs/spirits-m1-repl.md` §10 (child startup), and `docs/spirits-m2-distribution.md`. The pinned host measurement is recorded in `docs/spirits-host-upgrade.md` ("実測の記録 (Pi 1.10.0)": runner `bun 1.4.2`, host `bun 1.4.4`). The relevant current state:

- The managed set is one directory under `<managed root>/releases/<set-id>/` holding `pi/` (the host package), `spirits-extension.js`, `manifest.json`, and `installed.json`. `current` is a symlink to the selected set (`packages/spirits/src/managed-pi/layout.ts`).
- The manifest pins each downloadable member (`pi`, `extension`, `overlay`, `assets`) with a URL and a SHA256 (`packages/spirits/src/managed-pi/manifest.ts`). `firstSupportedManifest()` builds it from `PINNED_PI` in `packages/spirits/src/constants.ts`.
- Install downloads every member into a temporary directory, verifies the digests, writes `installed.json`, and only then moves the directory into `releases/` and switches `current` (`install.ts`, `verify.ts`). Repair reinstalls the stored manifest (`repair.ts`).
- The managed route builds the host child environment with `computeManagedEnv()`, which pins the agent dir, the package dir, and the version-check and telemetry names (`environment.ts`, `launch.ts`).
- The tsrepl cell child is started by `spawnChildProcess()` with `process.execPath` and the arguments `--no-env-file run -`, its body on standard input (`packages/spirits/src/repl/supervisor.ts`).

## Goals / Non-Goals

**Goals:**

- Pin one Bun version and SHA256 into the managed set and treat it as a first-class member for install, verification, and repair.
- Run the tsrepl cell child on that Bun in the managed route, and on `process.execPath` everywhere else.
- Raise the repository's documented and CI Bun baseline to 1.5.0.

**Non-Goals:**

- Running Pi itself on the bundled Bun (Pi stays the official binary).
- Replacing the compiled launcher with a script.
- Bundling OpenSpec.
- Changing the minimum Bun version, `@types/bun`, or `bun.lock`.
- Editing historical records (`docs/spirits-m1`-`m3`, the measurement records in `docs/spirits-host-upgrade.md`, the bundled skill's `As checked on Bun 1.4.2`).

## Decisions

### D1. Bun is a first-class manifest member, not an asset

Add `bun: { version, artifact: { url, sha256 } }` to `ManagedManifest`, beside `pi` and `extension`. `assets` stays for opaque extra files.

Alternative: reuse `assets` with a fixed file name. Rejected because an asset carries no version, no layout, and no repair semantics, and the requirement is that Bun is obtained, verified, and repaired like the other set members. An asset can be re-fetched by `repair` (`repair.ts:24`), so the rejection is about carrying a version and a layout, not about repair ability. Cost: `parseManagedManifest()` and the `install.ts` asset loop would have to interpret Bun as an asset (two places). Withdrawal: fold Bun back into `assets` if a later change no longer needs its version and its `<set>/bun` layout to be separate.

### D2. The Bun version and SHA256 live in `PINNED_PI`

Add `bunVersion`, the npm package name (`@oven/bun-linux-x64`), and `bunArtifactSha256` to `PINNED_PI` in `packages/spirits/src/constants.ts`, derive the artifact URL from the npm registry origin the way `pinnedPiArtifactUrl()` derives the host URL, and cross-check the pinned `SHA256` against the registry's published `integrity` (sha512) when the value is fixed.

Alternative: a separate `PINNED_BUN` object. Rejected because the request fixes the value in the same place as the host version, and one object keeps the manifest, the build script, and the verification reading one source.

### D3. The set layout puts the Bun executable at `<set>/bun`

Extract the Bun archive and place its `package/bin/bun` executable at `<set>/bun`, next to `pi/`, `manifest.json`, and `installed.json`. `layout.ts` gains `managedBunPath(root, setId)`. `installed.json` gains `bunSha256`, the digest of the extracted executable, and `verifyManagedSet()` checks it the same way it checks the host executable.

Alternative: a `bun/` subdirectory holding the executable. Rejected because the set root already holds the other loose files, and a directory adds a path segment without a benefit.

### D4. The Bun artifact is the npm-distributed Linux x64 `.tgz`, extracted with the existing system `tar`

Download the npm registry tarball of the Linux x64 build (`@oven/bun-linux-x64-<version>.tgz`), verify its SHA256 against the value pinned in `PINNED_PI`, and extract it with the existing `extractTarGz()`, which already runs the system `tar`. The executable is the archive's `package/bin/bun`; `bunx` may be extracted alongside it and is ignored. The user's machine gains no new external command, so this is not a breaking change.

Alternative: the Bun project's own GitHub release `bun-<platform>.zip`, extracted with the system `unzip`. Rejected because `unzip` is not part of the current Linux x64 install, adding it would make an update fail on a machine that works today, and the request keeps the distribution build unchanged.

Alternative: attach the `.tgz` to the spirits release and fetch it through the existing release-asset path, which adds no new external source. Rejected because the build side then has to fetch and attach the Bun artifact, and the digest rides the release rather than the value pinned beside the host version.

Cost: the registry URL and the digest live in one place (`PINNED_PI`). Withdrawal: if the npm registry cannot be the source, attach the `.tgz` to the spirits release and pin the release asset instead.

### D5. The managed child environment names the cell Bun; the supervisor honors it

`computeManagedEnv()` gains an optional cell-Bun path and sets a dedicated environment variable to it. `spawnManagedSet()` passes `<set>/bun` for a set that records the Bun executable digest, and passes nothing for a legacy set (D10), which leaves the child on `process.execPath`. `spawnChildProcess()` reads that variable from `process.env` and uses it as the child executable when it is set and non-empty, and `process.execPath` otherwise. The child's arguments and the standard-input body mechanism are unchanged.

Alternative: derive the path in the supervisor from `PI_PACKAGE_DIR` (`dirname(packageDir)/bun`). Rejected because it couples the repl layer to the managed layout and the host's package directory name, and it makes a missing Bun indistinguishable from a deliberately overridden one.

Alternative: pass the path through `ChildSupervisorOptions`. Rejected because it moves the decision out of the child-environment mechanism the request names: `packages/spirits/src/tools.ts` is the only `new ChildSupervisor(...)` construction site, so the value would be read there and forwarded into the repl layer, while the environment mechanism already carries it to every route that runs a cell - the in-process `rlm` child session included - with no call-site change. An empty value is treated as unset. Cost: the environment name is duplicated across the repl and managed-pi layers (D6). Withdrawal: if the repl layer may import the managed-pi layer, pass the path directly and drop the variable.

### D6. The environment variable name is declared once per layer, with an equality test

`spirits:repl` may import only host packages, and `spirits:managed-pi` may not import `spirits:repl` (`docs/architecture/convention-registry.md`, `registry:layers`), so the two layers cannot share a constant directly. Declare the name in the repl layer (`protocol.ts`) and re-declare the same string in the managed-pi layer, and add a test that imports both and asserts they are equal.

Alternative: bridge the value through the entry layer, which may import both, so the repl layer takes an option instead of reading the environment. Rejected because it moves the decision out of the child environment mechanism the request names, and because the `rlm` child session would need the bridge repeated.

`ARCH-REPL` and `ARCH-SPIRITS-LAYER` (`docs/architecture/convention-registry.md`) keep `spirits:repl` from importing another spirits layer. `managed-pi → shared → repl` is permitted (`src/config.ts:57` is the existing example), but routing the name through `shared` adds a dependency to a layer whose only other consumer is `config.ts`; the local duplicate plus the equality test is the smaller change. The duplicate is registered, with its reason, in `docs/architecture/fixed-value-constants.md` (spec `fixed-value-constants` / 寄せない対象を理由付きで公開する), and task 3.3 checks that entry together with the equality test. Withdrawal: replace the duplicate with a shared constant if the registry allows a home both layers may import.

### D7. The set id stays `pi-<version>`

Keep the set id as `pi-${PINNED_PI.version}`. A set installed before this change has a manifest without `bun` and a state without `bunSha256`; D10 keeps it launchable as a set without Bun, and the default launch re-resolves the manifest from the running binary's release and reinstalls the set, which includes Bun.

Alternative: include the Bun version in the set id (`pi-<version>-bun-<bun>`). Rejected because it changes the manifest's `setId` shape and the release directory name for a migration the existing repair and update paths already cover.

### D8. The compatibility runner keeps measuring the host directly

The official-mode runner extracts the Pi tarball and launches the host itself (`scripts/managed-pi-compat/official.ts`); it does not run the managed install, so the new manifest member does not change what it launches. The runner's manifest read stays on `manifest.pi`.

Alternative: have the runner install the set and launch through the managed route. Rejected because it would change the runner's contract and its evidence, which the request keeps intact.

The official mode therefore needs no Bun artifact, because it never runs the managed install. The fixture mode is different: `stageFixtureBundle()` (`scripts/managed-pi-compat/fixture-bundle.ts`) copies only `pi/` and then calls `writeInstalledStateForSet()` and `verifyManagedSet()`, so it must also copy the installed `<set>/bun` into the staged set.

The runner gains no item for the bundled Bun: `verifyManagedSet()` is what reads `<set>/bun` and `bunSha256`, so task 2.3's tests and the `--mode fixture` run of task 5.2 carry the observation the intent asks for.

### D9. The development gate threshold moves to 1.5.0

`RECOMMENDED_BUN_VERSION` in `packages/spirits/bin/bun-gate.ts` becomes `1.5.0`, and `bun-gate.test.ts` uses a version below 1.5.0 for the warning and 1.5.0 for the pass. The minimum (`1.4.0`) is unchanged.

Alternative: leave the gate at 1.4.2 and document 1.5.0 only in the README. Rejected because the request names the spec's warning threshold, and a gate that still recommends 1.4.2 would contradict the pinned set.

### D10. A legacy set runs without Bun until the default route re-installs it

An update run by a pre-change launcher installs the set with the pre-change code, which drops the `bun` member it does not know and writes an `installed.json` without `bunSha256`. The discriminator is therefore that recorded digest, and one install never writes a manifest and a state that disagree about it.

- A set whose `installed.json` has no `bunSha256` is a legacy set. `verifyManagedSet()` skips the Bun check for it, so every launch route - the default route, `launchManagedPi()`, `scripts/self-update-smoke.sh`, and a `--mode fixture` compatibility run - verifies and spawns as it does today, no Bun artifact is fetched, and the cell child stays on `process.execPath` (D5 passes no path).
- A set whose `installed.json` records `bunSha256` keeps the corrupt-set behaviour: a missing or changed `<set>/bun` refuses the launch with the reason and the repair command.
- The default route's first launch is the migration. `requireCurrentSet()` (`default-route.ts:145`) treats the legacy set as not installed and re-resolves the manifest from the running binary's release (`releaseTagForVersion(version)`), which is the same source the set already comes from. No new fetch source and no version drift.

`repair` keeps its existing contract and re-installs the stored manifest alone (`repair.ts:24`; `docs/spirits-managed-pi.md`: repair does not resolve a release), so a legacy set stays outside any re-resolution and is repaired as a set without Bun.

Alternative: treat a set that cannot be read as missing and reinstall it on every route. Rejected because the current spec has the isolated route refuse an absent or damaged set rather than install one, and a user who updates and then runs `spirits managed-pi` would get a download where the route promises a refusal.

Alternative: require one `repair` after updating. Rejected because `repair` re-installs the stored manifest alone and cannot rebuild a member that manifest never named.

## Risks / Trade-offs

- [The Bun artifact is an npm `.tgz`, so the install needs the registry URL and its digest] → Mitigation: derive the URL from the registry origin, verify the SHA256 against the pinned value before extraction, and reuse `extractTarGz()`.
- [An existing managed set has no Bun, so the upgrade leaves a set whose cells run on the old runtime] → Mitigation: D10 keeps such a set verifiable and launchable, and the default route's first launch re-installs the Bun member; the release notes name the reinstall step.
- [The environment variable name is duplicated across the repl and managed-pi layers] → Mitigation: an equality test imports both constants, and the duplication is recorded here.
- [The Bun artifact URL and SHA256 come from the npm registry] → Mitigation: pin them in `PINNED_PI` at implementation time, cross-check the SHA256 against the published `integrity`, and record the registry version and the digest source in the change's evidence.

## Migration Plan

1. Pin the Bun version, artifact name, and SHA256 in `PINNED_PI`; add the `bun` member to the manifest and to `firstSupportedManifest()`.
2. Extend install to download and verify the Bun archive and extract `<set>/bun`; extend `installed.json` with `bunSha256` and `verifyManagedSet()` to check it; repair reinstalls the same manifest.
3. Set the cell-Bun environment variable in `computeManagedEnv()` and read it in `spawnChildProcess()`.
4. Raise the CI `bun-version`, the README recommendations and output examples, the `docs/spirits-design.md` runtime line and development CI baseline, and the gate threshold.
5. An update from a pre-change launcher leaves the legacy set in place: it keeps launching without Bun and its cells run on `process.execPath` until the first default launch re-installs it (D10).
6. Rollback follows `docs/spirits-default-launch.md` (前のリリースへ戻す): the launcher binary and the managed set come back together from the same earlier release, with their SHA256 verified. The set id does not change, so `commitReleaseDir()` replaces the directory rather than leaving the previous set beside it; do not assume an older launcher can keep reading it.

## Open Questions

- The exact npm version, tarball URL, and SHA256 of `@oven/bun-linux-x64` are taken from the npm registry at implementation time, with the SHA256 cross-checked against the published `integrity`.

