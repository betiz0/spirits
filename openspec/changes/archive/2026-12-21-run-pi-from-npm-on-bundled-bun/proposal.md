# Proposal

## Why

The managed set ships the official compiled Pi binary, so Pi itself runs on the runtime that binary embeds (Bun 1.4.4), while only the tsrepl cell child runs on the set's pinned Bun 1.5.0. The runtime is therefore split: the extension, `rlm`, and the cell child do not all run on the version the project treats as current. Replacing the compiled binary with the npm package and starting it on the bundled Bun makes Pi, the extension, `rlm`, and the tsrepl child run on one pinned Bun.

## What Changes

- Replace the managed set's Pi member. The official compiled binary tarball (`pi-linux-x64.tar.gz`) becomes the npm tree of `@earendil-works/pi-coding-agent` 1.10.0, built once by the spirits release from the official installer's per-version `package.json` and `package-lock.json` with `npm ci --ignore-scripts --omit=dev --include=optional`, and shipped as the release asset `pi-node-modules.tar.gz`. The tarball's root is `pi/`, holding `pi/package.json` (a copy of the npm package's `package.json`), `pi/pi` (a copy of the npm entry point `dist/bundle/cli.js`), and `pi/node_modules/` (the tree). The user's machine runs neither npm nor a registry.
- The release attaches each tarball with a `.sha256` sidecar, and the manifest pins the tarball's SHA256. Install re-reads the sidecar and compares it with the manifest before extracting. Install, launch-time verification, repair, and the existing tar extraction handle the members like the other members.
- The pinned Bun tarball is served as a spirits release asset (`bun.tgz`) with the same version and SHA256, so install and repair never reach the npm registry.
- The managed route starts Pi as `<set>/bun --no-env-file --config=<set>/bunfig.toml run <set>/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js …`. The empty `bunfig.toml` in the set and `--no-env-file` keep the user's project `.env` and `bunfig.toml` out of the Pi process, which is what the compiled binary already did.
- The identity overlay is written into the npm package's `package.json`, and `PI_PACKAGE_DIR` is pinned to that package directory. The overlay member is `{ version, sha256 }`. The identity effect (app name `spirits`, agent dir `~/.spirits/agent`, `SPIRITS_CODING_AGENT_DIR`) is unchanged.
- **BREAKING**: the set id becomes `pi-npm-<pi-version>`, so a set installed by a launcher that shipped the compiled binary is a different set. A compiled launcher (the default route and the isolated `spirits managed-pi` route) treats a current set whose id is not the one its release installs as not installed and re-resolves the manifest from its own release; an uncompiled run does not fetch and returns the install guidance. A launcher built before this change installs the npm tarball and finishes `spirits update` with exit code 0.
- The host command refusal guidance becomes the direct-execution command on the bundled Bun and `cli.js` with no extension argument, so the host dispatches the command from its own first argument.
- The compatibility runner's official mode measures the npm host, launched with the bundled Bun, instead of the compiled binary. It requires the verified bundled Bun, matches the Bun and the Pi entry point against the manifest before the first spawn, and refuses to measure on another runtime.
- The host upgrade procedure (`docs/spirits-host-upgrade.md`) and the related documents are updated for the npm artifact.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `managed-pi`: the managed set's Pi member is the npm tree; the launch command, the overlay target, the set id, the migration from a compiled-binary set, and the startup integrity checks.
- `host-upgrade`: the pinned host artifact is the npm tree built from the official installer lockfile, and the update procedure records the built tarball's digest and the measured-versus-old comparison.
- `managed-pi-compatibility`: the official artifact is the npm tree, launched with the bundled Bun, and the official digest is checked against the confirmed value.

## Impact

- Host public surface: no new host export is read. The extension still imports only `@earendil-works/pi-coding-agent`, `@earendil-works/pi-tui`, and `typebox`; the npm tree resolves them from the host's own `node_modules`, and the host's jiti aliases keep the extension on the host's own module instances.
- Fixed values and distribution: `PINNED_PI` keeps the Pi version and the Bun version and package; the Pi and Bun artifact names and digests and the overlay version and digest move into the release manifest, because they are computed by the release build. New release assets `pi-node-modules.tar.gz`, `bun.tgz`, and their `.sha256` files are attached; the set layout gains `pi/package.json`, `pi/pi`, `pi/node_modules/`, and `bunfig.toml`; the host descriptor's package directory becomes the npm package root and gains a launch command.
- Affected code: `packages/spirits/src/constants.ts`, `packages/spirits/src/managed-pi/{host,manifest,install,verify,layout,launch,environment,overlay,default-route,release-assets}.ts`, `packages/spirits/src/update/guards.ts`, `packages/spirits/bin/bootstrap.ts`, `scripts/build-managed-pi-inputs.ts`, `.github/workflows/spirits-release.yml`, `scripts/self-update-smoke.sh`, `scripts/managed-pi-compat/{official,run,fixture-bundle,fit-gate-preconditions,verify-report,verify-report-exit}.ts`, `docs/spirits-managed-pi.md`, `docs/spirits-host-upgrade.md`, `docs/spirits-design.md`, `docs/spirits-default-launch.md`, `README.md`, `packages/spirits/README.md`.
- Tests: the managed-pi fixtures and the compatibility fixtures serve the npm tarball; the release build's npm step is exercised by a fixture that stands in for the registry; the host command refusal test asserts the bundled-Bun and `cli.js` direct-execution command; the launch test asserts the exact prefix and the `.env` / `bunfig.toml` isolation; the default-route and launch tests assert the set-id migration and the refusal of a set without the Bun record.
