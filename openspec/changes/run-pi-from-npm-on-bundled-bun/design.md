# Design

## Context

See proposal.md - Why. Primary references: `docs/spirits-design.md` (runtime and distribution sections), `docs/spirits-managed-pi.md`, `docs/spirits-host-upgrade.md`, and the 段1 change `bundle-bun-in-managed-set` (the set already carries a pinned Bun at `<set>/bun`). The relevant current state:

- The managed set is one directory under `<managed root>/releases/<set-id>/` holding `pi/` (the extracted official tarball, whose `pi` executable is the host), `bun`, `spirits-extension.js`, `manifest.json`, and `installed.json`. `current` is a symlink to the selected set (`managed-pi/layout.ts`).
- The manifest pins each downloadable member (`pi`, `extension`, `overlay`, `bun`, `assets`) with a URL and a SHA256 (`managed-pi/manifest.ts`). `firstSupportedManifest()` builds it from `PINNED_PI` in `constants.ts`.
- Install downloads every member into a temporary directory, verifies the digests, writes `installed.json`, and only then moves the directory into `releases/` and switches `current` (`install.ts`, `verify.ts`). Repair reinstalls the stored manifest (`repair.ts`).
- The host descriptor (`managed-pi/host.ts`) names the package directory (`pi`), the executable (`pi`), the identity overlay (`piConfig.name`), the environment names, and the extension arguments (`-e <bundle>`).
- The managed route spawns `[hostExecutablePath, "-e", bundle, ...args]` (`launch.ts`), and the child environment pins `PI_PACKAGE_DIR` to the package directory (`environment.ts`).
- The compatibility runner's official mode extracts the official tarball, verifies the executable digest, and launches it directly (`scripts/managed-pi-compat/official.ts`, `run.ts`).
- A launcher built before this change installs the `pi` member by extracting it and chmoding `<set>/pi/pi`, then writing the overlay into `<set>/pi/package.json` (`install.ts`, `overlay.ts`). That is the shape the migration in D7 has to satisfy.

The npm package `@earendil-works/pi-coding-agent` 1.10.0 (the pinned devDependency) was inspected: its `package.json` has `piConfig: { configDir: ".pi" }` and `bin.pi = dist/bundle/cli.js`; `dist/config.js` reads `piConfig.name` from the `package.json` that `getPackageDir()` resolves (`PI_PACKAGE_DIR` overrides it, otherwise it walks up from `dist/` to the package root); `dist/core/extensions/loader.js` uses jiti aliases that resolve `@earendil-works/*` from the host's own package, so the extension keeps the host's module instances. `bun --no-env-file` and `bun --config=<file>` were measured on Bun 1.5.0: both are accepted, and the space form `--config <file>` is not (it consumes the next token).

## Goals / Non-Goals

**Goals:**

- Make the managed set's Pi the npm tree, pinned by a SHA256 the release build computes.
- Start Pi on the set's bundled Bun with the npm entry point, with `--no-env-file` and `--config`.
- Keep the identity and overlay effect unchanged.
- Keep the existing spec contracts (host update procedure, compatibility runner, host command refusal) and measure the new set officially.
- Let a launcher built before this change finish `spirits update` with exit code 0 and leave the routes working.

**Non-Goals:**

- Replacing the compiled launcher with a script (段3).
- Bundling OpenSpec (段4).
- Changing the Pi version (1.10.0) or the Bun version (1.5.0).
- Changing the tsrepl cell child's arguments or its standard-input body mechanism.
- Making the user's machine run npm or a registry.

## Decisions

### D1. The Pi member is the npm tree the release builds

The manifest's `pi` member stays `{ version, artifact: { url, sha256 } }`, but the artifact is the release asset `pi-node-modules.tar.gz`: the npm tree built by `npm ci --ignore-scripts --omit=dev --include=optional` from the official installer's per-version `package.json` and `package-lock.json` (`https://pi.dev/api/installer/releases/<version>/`). The tarball's root is `pi/`, holding `pi/package.json` (a copy of the npm package's `package.json`), `pi/pi` (a copy of the npm entry point `dist/bundle/cli.js`), and `pi/node_modules/` (the tree). The release attaches the tarball and a `.sha256` beside it; the manifest pins the tarball's SHA256, and install re-reads the `.sha256` and compares it with the manifest before extracting.

The `pi/` root is what lets a launcher built before this change install the set: its install extracts the tarball and chmods `<set>/pi/pi`, then writes the overlay into `<set>/pi/package.json`. Both files exist, so its `spirits update` finishes with exit code 0 and installs the npm set (D7). The new launcher extracts the same tarball into `<set>/` and reads the tree at `<set>/pi/node_modules/...` (D2).

The Bun tarball is a spirits release asset too (`bun.tgz` beside `pi-node-modules.tar.gz`), not an npm registry URL: the manifest's `bun.artifact.url` is release-relative like the extension's, and the release attaches `bun.tgz` and its `.sha256`. The pinned version and SHA256 do not change; only the source does. A user's install and repair therefore never reach a registry.

The compatibility runner's official digest check compares the manifest's `pi.artifact.sha256` against the value confirmed for the target release or approved build, independent of the measurement input, so replacing both the manifest and the tarball with an unofficial pair is still rejected (D8).

`firstSupportedManifest()` takes the Pi artifact's `{ url, sha256 }`, the Bun artifact's `{ url, sha256 }`, and the overlay's `{ version, sha256 }` as parameters, because all three are computed from the built tree. `PINNED_PI` keeps `version`, `bunVersion`, and `bunNpmPackage`; it drops `artifactName`, `artifactSha256`, `bunArtifactSha256`, `overlayVersion`, and `overlaySha256`. The Pi and Bun artifact SHA256s are properties of the release build, and the release manifest is their trust root, exactly as the extension bundle's SHA256 already is.

**Seams.** N-1 is the npm tree as the Pi member: a new external dependency (the release-time registry fetch) and a new release asset. The alternative that adds no seam is to keep the official compiled binary as the `pi` member and add the npm tree beside it; rejected because the request replaces the binary and the set would carry an artifact the launcher never runs. The cost is one build step and one more release asset; the duplication it removes is the compiled binary's ~50 MB. It comes back out when no release that a pre-段2 launcher still needs is supported. N-2 is the empty `bunfig.toml` set member: the alternative that adds no seam is to pass `--no-env-file` alone and let the user's `bunfig.toml` reach Pi, which the request forbids; the cost is one more set member and one more `--config` argument, and it comes back out if Bun stops reading the user's `bunfig.toml`.

Alternative: keep the official compiled binary as the `pi` member. Rejected because the request replaces the binary.
Alternative: pin the built tarball's SHA256 in `PINNED_PI`. Rejected because the source is committed before the release build runs, so the value cannot be known when the launcher is built.
Alternative: lay the tarball out as a plain `node_modules/` tree. Rejected because a pre-段2 launcher's install then fails on `<set>/pi/pi` and its `spirits update` exits non-zero (D7).

Cost: the fixed-value discipline (`docs/architecture/fixed-value-constants.md`) records that the Pi and Bun artifact SHA256s live in the release manifest rather than in `PINNED_PI`, with the reason.

### D2. The set layout keeps the npm tree under `<set>/pi/`

```text
<set>/
  pi/package.json            # copy of the npm package's package.json (the pre-段2 overlay target)
  pi/pi                      # copy of the npm entry point (the pre-段2 chmod target)
  pi/node_modules/...        # the npm tree; the package root is pi/node_modules/@earendil-works/pi-coding-agent
  bun                        # the bundled Bun (段1)
  bunfig.toml                # empty config passed to --config
  spirits-extension.js
  manifest.json
  installed.json
```

The tarball's root is `pi/`, so install extracts it into `<set>/` and the tree lands at `<set>/pi/node_modules/`. The host descriptor's `packageDirName` becomes `packageDir`, a path relative to the set directory (`pi/node_modules/@earendil-works/pi-coding-agent`), and `executableName` becomes `dist/bundle/cli.js`. `hostPackageDir()` and `hostExecutablePath()` keep working because `join` accepts the relative path. The empty `bunfig.toml` is written at install time and its content is verified before every launch (D8, R-9).

Alternative: extract the tarball so the package root is `<set>/pi/` (the package's own files at `<set>/pi/`, its dependencies at `<set>/pi/node_modules/`). Rejected because the package would then exist twice — once as the package root and once inside `node_modules/` for the extension's resolution — and the tarball would no longer be the plain `node_modules/` tree the request names.

### D3. The launch command is the bundled Bun plus the npm entry point

`spawnManagedSet()` builds the command from the host descriptor's new `launchCommand(paths)`:

```text
[<set>/bun, "--no-env-file", "--config=<set>/bunfig.toml", "run", <cli.js>, "-e", <bundle>, ...args]
```

The empty `bunfig.toml` is written into the set at install time, and its content is part of the launch contract: the launch verifies it before the spawn (D2, D8). `--config=<path>` is the measured form; the space form is not accepted by Bun 1.5.0. The host's own first-argument command dispatch is unaffected: the host sees `-e` as its first argument, exactly as it does today.

The same `launchCommand(paths)` is the single source of the launch prefix. The managed launch adds `-e <bundle>` and the caller's arguments; the direct-execution guidance for a refused host command (R-7) adds only the host command word and its arguments, with no extension argument, so the host dispatches it from its own first argument; the compatibility runner adds `--mode rpc` and its probe extensions. No caller builds the prefix itself.

**Seams.** N-3 is `launchCommand()` on the host descriptor: a newly published interface. The alternative that adds no seam is to keep building the command in `launch.ts` and let the guidance and the runner copy it; rejected because three callers would then drift apart, which is the duplication the interface removes. The cost is one method on the descriptor; it comes back out if only one caller remains.

Alternative: `--config <path>`. Rejected because it was measured not to work (Bun consumes the next token).
Alternative: a wrapper script in the set that execs the Bun. Rejected because it adds a moving part the request does not ask for, and 段3 is where the launcher becomes a script.

### D4. The overlay targets the npm package's `package.json`

`writeOverlayPackage()` writes `piConfig.name = "spirits"` into `<set>/pi/node_modules/@earendil-works/pi-coding-agent/package.json`, and `computeManagedEnv()` pins `PI_PACKAGE_DIR` to that directory. The host reads the identity from that `package.json` (`APP_NAME = piConfigName || "pi"`), so the identity effect is unchanged. The overlay member is `{ version, sha256 }`: the version is the overlay version and the SHA256 is computed by the release build from the npm `package.json` and recorded in the manifest.

Alternative: overlay a `package.json` at `<set>/pi/` and point `PI_PACKAGE_DIR` there. Rejected because the host's asset paths (`dist/modes/interactive/theme`, `dist/core/export-html`, `dist/modes/interactive/assets`) are resolved relative to `getPackageDir()`, so the package directory must be the npm package root.

### D5. The set id becomes `pi-npm-<pi-version>`

`managedSetId()` in `constants.ts` returns `pi-npm-${PINNED_PI.version}` (for example `pi-npm-1.10.0`). The compiled-binary set id was `pi-<pi-version>`, so the two never collide and the old set directory is left in place.

Alternative: keep `pi-<pi-version>`. Rejected because the new launcher would then find the old set under the same id and could not tell the two shapes apart without reading the manifest, and a set installed by the old launcher would be reused for a host it does not contain.

Alternative: include the spirits version in the set id. Rejected because the set is the Pi/Bun pair, not the spirits build; the launcher already knows the Pi version from `PINNED_PI`.

### D6. A compiled launcher migrates by set id; an uncompiled run does not

`requireCurrentSet()` (`default-route.ts`) compares the current set id with `managedSetId()`. A mismatch — the compiled-binary set, or any other id — is treated as not installed, and the manifest is re-resolved from the running binary's release, exactly as a missing set is. This is the same migration shape as 段1's D10, with the set id as the discriminator instead of the stored manifest's shape.

The isolated route (`spirits managed-pi --`) is a compiled launcher too, so it takes the same migration: a set whose id is not `managedSetId()` is re-resolved from the running binary's release and reinstalled before the launch. It still never checks for a newer release and never updates to one; the migration only installs the set the running binary's own release ships. A set that is present under the right id but fails verification is left alone and refused, as today.

An uncompiled run (source) has no release to fetch from, so it does not migrate: it keeps the existing install guidance (`spirits managed-pi install`, or `SPIRITS_MANAGED_PI_MANIFEST_URL`) and exits non-zero.

Alternative: let the isolated route refuse a set-id mismatch and name the default launch. Rejected because the request requires the isolated route to work right after a pre-段2 launcher's update, without launching the default route first (D7).
Alternative: keep the old set launchable by verifying it as the compiled-binary shape. Rejected because the launcher would then start a host the release no longer ships.

### D7. A pre-段2 launcher's update installs the npm set and exits 0

A launcher built from 段1 has the compiled-binary host descriptor (`pi`/`pi`), so its `installManagedSet()` extracts the `pi` member and chmods `<temp>/pi/pi`, then writes the overlay into `<temp>/pi/package.json`. D1 builds the npm tarball with exactly those two files at its root, so the pre-段2 install succeeds: the binary is replaced, the npm set is installed under the old id `pi-<version>`, and `spirits update` exits 0.

The new launcher then takes the migration in D6. Its default route and its isolated route both see the id mismatch and reinstall the set under `pi-npm-<version>` from their own release, so the isolated route works without the default route being launched first.

`scripts/self-update-smoke.sh` keeps its success conditions: the update exits 0, `--version` reports the expected version, the managed set is installed and passes launch-time verification (`spirits managed-pi -- --version`), `<set>/pi/pi` is executable, the installed bundle matches the release bundle, and no temporary directory is left. Its "old" binary is the real previous release's binary fetched from GitHub, not a binary built from the current source, so the smoke exercises the migration the release actually ships.

Alternative: keep the official binary in the manifest for one transition release so the pre-段2 launcher can install it. Rejected because the request replaces the binary, and the set would carry an artifact the launcher never runs.
Alternative: make the pre-段2 launcher's install succeed by adding a `pi/pi` entry to a plain `node_modules/` tarball. Rejected because the tarball would then not be the tree the request names; the `pi/` root in D1 carries the same two files without changing the tree's shape.

### D8. The compatibility runner's official mode measures the npm host on the bundled Bun

`loadOfficialArtifact()` extracts the npm tarball, treats the package root as the package directory and `dist/bundle/cli.js` as the launch target, and verifies the tarball digest against the manifest's `pi.artifact.sha256`. The digest it compares against is the value confirmed for the target release or approved build, independent of the measurement input: the runner reads the manifest that pairs the artifact with the measured bundle and refuses a manifest whose `pi.artifact.sha256` is not the confirmed value, so replacing both the manifest and the tarball with an unofficial pair is still rejected, exactly as the current check against `MANAGED_PI_FIRST_ARTIFACT_SHA256` does. The launch target's digest is recomputed before every spawn, as today.

The official mode requires the verified bundled Bun from `<artifact-root>/bun`; it does not fall back to the runner's own Bun. Immediately before the first spawn it matches the bundled Bun's version and the Pi entry point against the manifest, and on a mismatch it neither spawns nor writes an official result. The `LaunchContext` carries the command prefix from D3, and the identity records the Bun version and the entry point digest.

The staged set the fixture route builds keeps the whole `pi/node_modules/` tree, the bundled Bun, and the empty `bunfig.toml`, and the direct-launch sites in `run.ts`, `fit-gate-preconditions.ts`, `verify-report.ts`, and `verify-report-exit.ts` reuse D3's `launchCommand()` instead of building the command themselves. The substituted-host route is unchanged.

Alternative: keep measuring the official compiled binary. Rejected because the request asks for the official measurement of the new set, and the compiled binary is no longer what spirits ships.
Alternative: have the official mode install the managed set and launch through the managed route. Rejected because it changes the runner's contract and its evidence, which the request keeps intact.
Alternative: fall back to the runner's own Bun when the artifact root has none. Rejected because a result measured on another runtime would be recorded as the bundled-Bun measurement.

### D9. The host update procedure builds the npm tree

`docs/spirits-host-upgrade.md` gains the npm build step between the type check and the manifest rebuild: fetch the official installer's `package.json` and `package-lock.json` for the pinned version, run `npm ci --ignore-scripts --omit=dev --include=optional` in a temporary directory, tar the `pi/` tree, compute its SHA256, and pass it to `build-managed-pi-inputs.ts`. The build is folded into the existing build processing rather than a new standalone script. The procedure keeps its order, its failure rule, and its two-pass compatibility measurement.

The procedure distinguishes the primary verification (run in the working tree) from the official measurement (regenerated from an approved commit's concrete identifier). The official measurement's completion conditions are: exit code 0, every required observation `confirmed`, and `failed` 0. The procedure's verification steps are checked for order, for commands that run as written, and for the abort condition on failure. The host-upgrade delta's requirements are the completion conditions: a missing official dependency file rejects the candidate, adopting a version records its digest, and the measured value is compared with the recorded old value.

**Seams.** N-4 is the npm build step in the release and host-update processing. The alternative that adds no seam is to keep it inline in `build-managed-pi-inputs.ts`; that is the chosen form, so no new module boundary is added. The cost is one more step in the existing build; it comes back out if the npm tree stops being a release asset.

Alternative: build the npm tree in the release workflow only, with no local procedure. Rejected because the host update procedure is the reproducible contract the host-upgrade spec requires.
Alternative: add a standalone `scripts/build-pi-npm-artifact.ts`. Rejected because it is a new module boundary for one call site; the step belongs in the existing build processing.

## Risks / Trade-offs

- [The npm tree is large, and the set already carries the Bun] → Mitigation: the tree is the same dependency set the official installer installs; the release records its size, and the set layout is unchanged otherwise.
- [The Pi artifact's SHA256 is not a source fixed value] → Mitigation: the release manifest is the trust root, the same way the extension bundle's SHA256 already is; the release workflow computes it from the pinned installer lockfile and the install verifies it.
- [A pre-段2 launcher's `spirits update` installs a set under the old id] → Mitigation: the new launcher's compiled routes migrate by set id (D6), so the isolated route works without the default route; the release notes name the step.
- [The npm tree's `node_modules` resolution depends on the host's jiti aliases] → Mitigation: the pinned host was inspected (D-context), and the compatibility runner's official mode measures the npm host before a release.
- [`--config` has a measured `=`-only form] → Mitigation: the launch command uses `--config=<path>`, and a test asserts the exact command.
- [The official mode's digest check depends on the confirmed value] → Mitigation: the runner reads the manifest that pairs the artifact with the bundle and refuses any other digest, so an unofficial manifest-and-tarball pair is still rejected.

## Migration Plan

1. Add the npm build to the release workflow and the host update procedure; the release attaches `pi-node-modules.tar.gz`, `bun.tgz`, and their `.sha256` files.
2. Change the manifest, the host descriptor, install, verify, layout, and launch to the npm tree and the bundled Bun.
3. Change the set id to `pi-npm-<version>` and add the compiled routes' set-id migration.
4. Move the overlay to the npm package root and pin `PI_PACKAGE_DIR` there.
5. Move the compatibility runner's official mode to the npm host and the bundled Bun.
6. Update the smoke script, the documents, and the fixed-value record.
7. Rollback: restore the previous release's launcher and set together, as `docs/spirits-default-launch.md` already describes. The set id differs, so the old set directory is still present; `current` is switched back by reinstalling the previous release's set.

## Open Questions

- Whether a pre-段2 launcher's `spirits update` should exit 0. D7 makes it exit 0 by building the npm tarball with the two files the pre-段2 install touches, so the migration needs no change to the pre-段2 binary.
- Whether the compatibility runner's official mode should require the bundled Bun. D8 requires it and refuses to measure on another runtime.
