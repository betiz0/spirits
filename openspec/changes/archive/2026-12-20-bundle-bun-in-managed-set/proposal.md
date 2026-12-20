# Proposal

## Why

The tsrepl cell child runs on `process.execPath`, so in production it runs on whatever Bun the managed host ships. Pi 1.10.0 ships Bun 1.4.4, while the repository pins its CI to Bun 1.4.2 and documents 1.4.2 as the recommendation; the recorded tsrepl-child flake was fixed on Bun 1.5.0. The runtime that actually runs cells is therefore unpinned and behind the version the project treats as current. Pinning Bun 1.5.0 into the managed set and running the cell child on it removes the drift, and raising the repository baseline to 1.5.0 makes the development environment match it.

## What Changes

- Add Bun 1.5.0 (the npm-distributed Linux x64 build, `@oven/bun-linux-x64`) to the managed set. Its version and SHA256 are fixed in the same place as the host version, and install, verification, and repair cover it like the other set members.
- **BREAKING**: the release manifest requires the `bun` member, so `spirits managed-pi install` and `update` refuse a manifest of the old shape. A set stored before this change keeps launching as a set without Bun, and the default route's first launch re-installs it (design D10).
- Make the tsrepl cell child run on the managed set's Bun when the set is present, and keep `process.execPath` when it is not (development `bun test` and similar). The child's arguments (`--no-env-file`, `run -`) and the standard-input body mechanism stay unchanged.
- Raise the Bun baseline to 1.5.0: the `bun-version` of `.github/workflows/spirits-ci.yml` and `spirits-release.yml`, the recommendation and output examples in the README files (`README.md`, `README.ja.md`, `README.zh.md`, `README.de-CH.md`, `packages/spirits/README.md`), the runtime line and development CI baseline in `docs/spirits-design.md`, and the development gate's warning threshold in the `binary-distribution` spec and its implementation.
- Keep the existing spec contracts intact: self-update from an older launcher, manifest loading, and the compatibility runner.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `managed-pi`: the managed set gains a pinned Bun member (version, artifact, SHA256); install, verification, and repair cover it; the managed route starts the cell child on it.
- `binary-distribution`: the development-time Bun version gate warns below 1.5.0 instead of 1.4.2.

## Impact

- Host public surface: no new host export is read. The change reuses the existing managed set mechanism (manifest, verified download, layout, child environment) and the existing extension API.
- Fixed values and distribution: `PINNED_PI` in `packages/spirits/src/constants.ts` gains the Bun version and SHA256; the manifest schema gains a `bun` member; the managed layout gains the Bun location; the managed child environment gains the Bun path; the release manifest points at the pinned Bun artifact. The duplicated cell-Bun environment name is registered, with its reason, in `docs/architecture/fixed-value-constants.md`.
- Affected code: `packages/spirits/src/managed-pi/{manifest,install,verify,layout,environment,repair,release-assets,default-route}.ts`, `packages/spirits/src/repl/supervisor.ts`, `packages/spirits/bin/bun-gate.ts`, `scripts/build-managed-pi-inputs.ts`, `.github/workflows/spirits-ci.yml`, `.github/workflows/spirits-release.yml`, the README files, `docs/spirits-design.md`, `docs/spirits-managed-pi.md` (the manifest field list, the set layout, and the repair description), and `openspec/specs/binary-distribution/spec.md`.
- Test fixtures: `packages/spirits/test/managed-pi-fixtures.ts` and `managed-pi-release-fixtures.ts` serve a local Bun `.tgz`, and `scripts/managed-pi-compat/fixture-bundle.ts` carries the installed Bun into a staged set.
