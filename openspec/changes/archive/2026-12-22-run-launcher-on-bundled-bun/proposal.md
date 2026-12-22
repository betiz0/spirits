# Proposal

## Why

The managed set now carries Bun 1.5.0 and runs the npm Pi host on it, but the spirits launcher is still a compiled single-file binary with its own embedded runtime. The launcher therefore remains outside the runtime unification achieved by 段1・段2. Running the launcher itself on the set's Bun completes that unification without changing the host, identity, or user data.

## What Changes

- **BREAKING**: Replace the normal compiled launcher with an executable POSIX sh `spirits-linux-x64` entry that carries a self-contained launcher JS payload. The installed path, asset name, checksum sidecar, and old-updater migration remain compatible; the new entry requires the verified managed-set Bun. The shell materializes the payload to a temporary file and runs it with the verified `<current>/bun`, `--no-env-file`, and `--config=<current>/bunfig.toml`, preserving arguments and standard input while keeping the user's project `.env` and `bunfig.toml` out of the process (intent.md Anchor A2–A4).
- Keep a migration-only compiled bootstrap helper as a separate release asset. The installer and the first launch use it only to prepare a missing or old-form managed set and to run an explicit `spirits managed-pi repair`; it never starts Pi or the normal launcher JS. A Bun or empty-config preflight failure prevents launcher JS from starting, while other set corruption is handled by the existing verification in that JS before Pi is spawned. The helper is downloaded and checksum-verified when needed, so no PATH Bun, npm, or registry is required. Normal launcher compilation is removed except for this migration helper (intent.md Anchor A5–A6).
- Preserve `~/.spirits/bin/spirits`, the launcher's command classification and roles, managed install/verify/repair behavior, self-update, `openspec install`, host-command refusal, environment defaults, identity, and agent-dir guards. Self-update replaces the installed shell entry at `~/.spirits/bin/spirits`; an old compiled launcher can replace itself with the new shell asset and continue the existing managed-set migration (intent.md Anchor A5).
- Report the spirits version embedded in the release and the Bun version of the verified set from `spirits --version`. Keep Pi 1.10.0, Bun 1.5.0, the npm set id, and Linux x86_64 support unchanged. Update the installer, release workflow, self-update smoke, and related documents; retain compatibility theme assets for old updaters (intent.md Anchor A6).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `binary-distribution`: the installed launcher is a shell entry with embedded JS running on the set's Bun; first-launch provisioning, runtime version reporting, and release artifacts change accordingly.
- `self-update`: an installed script launcher updates itself atomically, and a previous compiled launcher migrates to it without losing the existing checksum, cleanup, or managed-set behavior.
- `managed-pi`: launcher preflight and first-launch provisioning precede any launcher JS or Pi spawn; existing install, verification, repair, migration, and host-launch contracts remain intact.
- `host-upgrade`: the documented build and verification procedure produces and checks the shell launcher and migration helper instead of the normal compiled launcher.

## Impact

- Host public surface: no new host exports or host-command path are introduced. The existing managed host descriptor, extension API, overlay, and direct-execution guidance remain unchanged. The bootstrap helper uses the existing managed install/verify internals and never dispatches a host command.
- Fixed values and distribution: `spirits-linux-x64` keeps its asset name and checksum sidecar for pre-change updaters. A migration-only bootstrap asset and its sidecar are added; release-generated expected set id and Bun/config digests are embedded in the shell entry. Pi 1.10.0, Bun 1.5.0, `pi-npm-<pi-version>`, and the existing Pi/Bun/extension/overlay manifest members do not change. The bootstrap helper is a release asset, not a new managed host member.
- Affected code and verification: `packages/spirits/bin/`, `packages/spirits/src/version.ts`, the launcher update and managed-route preparation paths, `scripts/build-managed-pi-inputs.ts`, `scripts/build-binaries.ts`, `scripts/install.sh`, `scripts/self-update-smoke.sh`, the CI/release workflows, their existing tests and fixtures, and the distribution/host-upgrade documents. No OpenSpec bundling, Pi/Bun version change, platform expansion, or host source change is included.
