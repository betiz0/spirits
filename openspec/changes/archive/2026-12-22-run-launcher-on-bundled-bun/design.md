# Design

## Context

See proposal.md - Why. Primary references are `docs/spirits-design.md`, `docs/spirits-m2-distribution.md`, `docs/spirits-managed-pi.md`, `docs/spirits-default-launch.md`, and the 段1・段2 changes.

The current state has four constraints that the design must preserve:

- `scripts/build-binaries.ts` compiles `packages/spirits/bin/spirits.ts` into `spirits-linux-x64`. The managed set already contains `<set>/bun`, an empty `<set>/bunfig.toml`, the npm Pi tree, and the extension bundle. The host launch command already uses the set Bun with `--no-env-file` and `--config=<set>/bunfig.toml`.
- The installed launcher is `~/.spirits/bin/spirits`. `bin/bootstrap.ts` uses `compiled` both to decide whether a missing set may be fetched and whether self-update/OpenSpec placement is allowed. `src/version.ts` infers that flag from the build-time `SPIRITS_VERSION` definition. A JS bundle built with the same define would therefore look compiled even though it is not a compiled executable.
- `src/update/run.ts` uses `process.execPath` as the replacement target. Under a script launcher that is the set Bun, not `~/.spirits/bin/spirits`. The old updater downloads only `spirits-linux-x64` and its `.sha256`, replaces that one file, and then installs the managed set from the same release. It does not download a companion JS file or helper.
- `scripts/install.sh` currently places the executable and then calls that executable to install the managed set. A shell entry cannot do that before a set exists. The installer must not start requiring a PATH Bun, npm, or a registry.

The resulting trace is: a fresh shell entry has no Bun to run its JS; an old updater can replace only the shell asset; and running JS before verifying the set Bun would weaken the existing launch-integrity boundary. The design resolves those three problems separately rather than hiding them in a fallback to PATH Bun.

## Goals / Non-Goals

**Goals:**

- Run the normal launcher and the managed host on the same verified set Bun, while preserving the launcher’s command classification and user-visible behavior.
- Make fresh installation and a first launch with no managed set work without a user-supplied Bun or npm.
- Let the latest published compiled release, `spirits-v0.9.14`, update to the script form, including the default route, isolated route, and `scripts/self-update-smoke.sh`. 段1・段2 are in `main` but have not been released, so they are not a prerequisite for this migration.
- Keep the existing managed install, verification, repair, migration, identity, agent-dir, host-command refusal, checksum, atomic-placement, and cleanup contracts.

**Non-Goals:**

- Changing Pi 1.10.0, Bun 1.5.0, the `pi-npm-<pi-version>` set id, the npm tree layout, or Linux x86_64-only support.
- Bundling OpenSpec (段4), changing the host launch command, or adding a new compatibility-runner measurement requirement.
- Changing host sources, host exports, identity overlays, agent-dir rules, or external-extension behavior.
- Adding branch management, git operations, archive, sync, or measurements/tests beyond the existing contracts. Verification uses the existing launcher/update/managed/installer suites and smoke tests, extended only for the new shell/bootstrap cases; no separate test file or independent measurement is a completion requirement.

## Decisions

### D1. Keep one release asset for the old updater: a shell entry with embedded JS

`spirits-linux-x64` remains the release asset name and remains executable, but it is a POSIX sh entry containing a generated, self-contained launcher JS payload. At runtime the shell writes that payload to a temporary regular file and invokes it with the set Bun. It does not feed the JS through standard input, because standard input must remain available to the interactive host. The shell waits for the child, returns its exit code, and removes the temporary file on normal and signal exits.

The payload is built without compiling the normal launcher and contains no Pi sources or packages. The existing `spirits-linux-x64.sha256` and atomic rename continue to protect the complete entry.

- Alternative: put the JS in a companion file. Rejected because the old updater replaces only `spirits-linux-x64`; it would not install the companion, leaving the new entry unable to run after an old-to-new update.
- Alternative: compile the normal launcher again. Rejected because it defeats the purpose of 段3.
- Alternative: use `bun run -` with the payload on stdin. Rejected because it consumes the host’s standard input.

**Seam and cost:** the shell entry is a distribution wrapper, not a second launcher implementation. The no-seam alternative is to keep the existing compiled launcher (the alternative to compile the normal launcher again); it is rejected because it preserves the runtime split this change removes and cannot provide the new script entry. The wrapper adds only temporary-file, argument, stdin, exit-code, and signal handling. It reuses the existing launcher command classification, update path, and smoke coverage instead of duplicating them. Withdraw the wrapper when the existing distribution can deliver one verified executable with the same old-updater contract without a second runtime.

### D2. Verify the runtime before executing launcher JS

The shell entry performs only the runtime preflight and the minimum argument/state classification needed to route the operation before starting JS. It resolves the managed `current` link and checks the release's expected id and the `<set>/bun` and `<set>/bunfig.toml` digests. It does not run `verifyManagedSet()` or make a new full-set reinstall policy. To distinguish an old-form set from a current-form set when a runtime file is missing or altered, it may inspect only the recorded Bun/config digest presence needed for that distinction; ambiguous state is not a new helper-download trigger. The release build computes the Bun executable digest from the same `bun.tgz` member that installation extracts, and computes the empty-config digest from the same empty content. These values are embedded in the generated shell entry; they are not new source-level host pins.

The preflight has distinct outcomes:

- A missing set, or a confirmed old-form set on an installed launcher that can acquire the same release, is handed to the verified bootstrap helper described in D3.
- A current-form set with an altered or missing `<set>/bun` or empty config is refused locally, without network access or helper download, and without starting launcher JS or Pi.
- Other set corruption is not a reason to prevent launcher JS. The verified Bun and empty config start the existing launcher JS, whose full verification refuses Pi before spawn.

Before any helper download or JS launch, the shell classifies only the arguments that affect that routing: a leading `--` is pass-through for command classification and is never reinterpreted as `update` or `repair` (runtime preflight and missing-set preparation still apply); the exact self-update forms are distinguished from update-refusal forms; and only an exact `managed-pi repair` with no extra arguments can be intercepted for repair. `PI_OFFLINE` self-update refusal is decided before release or helper download. This small duplication is necessary because the shell cannot execute the existing JS classifier before a verified runtime exists; it does not add an independent classification layer or change the existing messages and dispatch behavior.

On a match, the command is:

```text
<current>/bun --no-env-file --config=<current>/bunfig.toml run <temporary-launcher.js> <original args...>
```

The full managed-set verification still runs in the launcher JS before Pi is spawned. The shell check is only the earlier guard needed to avoid executing a tampered runtime; it does not replace `verifyManagedSet()` or the agent-dir guards. An explicit `spirits managed-pi repair` with no extra arguments is intercepted before this JS preflight so it can use the verified helper even when `<set>/bun` is damaged; an ordinary launch never automatically repairs a corrupt current set.

- Alternative: execute JS first and verify the set afterward. Rejected because a modified Bun could already run arbitrary code before the check.
- Alternative: parse `installed.json` in the shell for full state validation. Rejected because it duplicates JSON and state validation in a security-sensitive path and can drift from `verifyManagedSet()`; only the minimal old/current marker inspection described above is allowed.
- Alternative: use a PATH Bun. Rejected because it reintroduces the runtime dependency that the managed set was created to remove.
- Alternative: download the helper for every preflight failure. Rejected because a current-form runtime alteration must be refused locally without network access.

**Seam and cost:** the no-seam alternative is to keep all verification in the existing launcher JS (the first alternative above), but a modified Bun could execute that JS before the check. The shell duplicates only the routing classification and the two runtime digest comparisons; it does not duplicate JSON state validation, `verifyManagedSet()`, or repair logic. Withdraw the preflight when a trusted verified entry point can start the existing launcher without executing an unverified runtime.

### D3. Use a migration-only compiled bootstrap helper, never as a normal launcher

A separate release asset, `spirits-bootstrap-linux-x64` with its `.sha256`, is compiled only for migration/bootstrap. It is not `spirits-linux-x64`, is not installed as the user-facing launcher, and never starts Pi or the normal launcher JS. It performs only the existing managed-set preparation for a missing set or a confirmed old-form set, and the existing stored-manifest repair for an exact `spirits managed-pi repair` with no extra arguments. It does not turn a current-form runtime alteration into an automatic repair. It reuses `managedSetIsCurrent()`, `installManagedSetFromRelease()`, `verifyManagedSet()`, and `repairManagedSet()` rather than introducing a third set-classification policy.

The shell entry downloads and verifies this helper into a temporary directory only when the set is absent, a confirmed old-form set is being prepared by an installed launcher that can acquire the same release, or an exact repair is requested. A current-form Bun or empty-config alteration is refused locally without network access. Other corruption is left to the existing launcher JS verification. For a self-update, all existing refusal guards, including `PI_OFFLINE`, run before any helper download; update-refusal and leading-`--` pass-through forms do not trigger update/repair helper acquisition. The installer also uses a temporary helper to install the set. The helper is not retained as a companion that updates must manage. A checksum mismatch prevents execution and leaves the existing entry and set untouched.

The helper shares the existing set-preparation policy with the normal route: a missing set or an old id/shape may be installed from the launcher’s own release; a set with the current id that fails verification is refused with the existing repair guidance and is not silently reinstalled during an ordinary launch. An exact explicit repair calls the existing stored-manifest repair operation and preserves its existing limits; it is not an automatic reinstall. It does not perform the default route’s agent-dir backup or create an isolated agent dir.

- Alternative: bootstrap with a downloaded Bun and a second JS installer. Rejected because it duplicates managed install/verification and requires a bootstrap config outside the set, weakening the requirement that launcher JS always uses the set’s empty config.
- Alternative: keep the existing compiled launcher for preparation and do not add a helper. Rejected because a shell entry with no set cannot execute its JS or repair a damaged set Bun.
- Alternative: keep a persistent helper beside `spirits`. Rejected because the old updater cannot update that companion and it adds another update/atomicity surface.
- Alternative: embed the helper in the shell asset. Rejected because it duplicates a compiled runtime in the distribution and makes the asset unnecessarily large.

**Seam and cost:** one compiled helper remains, explicitly as the migration/bootstrap exception. The no-seam alternative is the no-helper alternative above; it cannot provision a fresh shell entry or repair a damaged set Bun. The helper reuses the existing managed install, verification, and repair paths and adds no third set-state policy. It can be removed when no pre-段3 launcher needs migration support and a trusted verified Bun can provision a missing set without it. The helper is a release asset, not a new managed manifest member, because it is needed before a set exists.

### D4. Installer and first-launch provisioning use the same verified path

For a new shell-form release, `install.sh` downloads and verifies the shell entry, the temporary bootstrap helper, and the existing managed assets. It atomically places `~/.spirits/bin/spirits`, then invokes the temporary helper with the manifest URL of the resolved tag to install the managed set. If managed installation fails, the verified shell entry remains in place and the existing repair/rollback guidance and non-zero result are preserved. The same helper path is used when an up-to-date installation is missing its set. When `VERSION` explicitly selects a real old compiled release that already supports managed installation (the compatibility example is 0.8.14, subject to the release check in `tasks.md`), the installer instead uses that release's existing verified executable path for managed installation; it does not require a Bootstrap asset that the old release does not contain. New-form and old-form selection is independent of helper download or verification failure, and a new-form helper failure never switches to an old-form release.

On a later first launch with no managed set or a confirmed old-form set, the shell entry derives the release tag and release base URL from its embedded release metadata (including the existing fixture override), downloads and verifies the helper, runs the preparation operation, and then re-enters the normal D2 path. An exact `managed-pi repair` with no extra arguments uses the same helper path before launcher JS when the set Bun is unusable. A current-form runtime alteration is refused locally without network access; other corruption is handled by the existing launcher JS verification. Source, verification-only, and acquisition-impossible routes refuse an old-form set instead of fetching it. Bootstrap network access is limited to missing/old-form preparation or exact repair; a normal verified launch and a current-form runtime refusal do not need it. For self-update, the `PI_OFFLINE` refusal runs before this download. The existing installer prerequisites `curl` and `sha256sum` are used only for this bootstrap download, and failures produce the existing repair guidance rather than a PATH-Bun fallback.

- Alternative: let the installer skip managed installation and always require a first-launch download. Rejected because it changes the installer’s current observable behavior and makes a failed install less predictable.
- Alternative: require the user to run `spirits managed-pi install` before the first launch. Rejected because it violates install-and-use-immediately.
- Alternative: silently reinstall every corrupt current set. Rejected because the existing contract requires refusal and explicit repair for a damaged current set.
- Alternative: treat every preflight failure as a helper-download trigger. Rejected because it would make a corrupt current set require network access and conflict with local verification.

**Seam and cost:** the no-seam alternative is to let the installer skip managed installation and require a later first-launch download (the first alternative above), but that changes the installer's observable behavior. The shared helper path adds only download, checksum, and temporary-directory handling; it reuses the existing managed installation and repair commands. Withdraw it when the installer and first launch can use the existing verified executable path for every supported release, including a missing set.

### D5. Separate “installed release launcher” from “compiled binary”

The build-time `SPIRITS_VERSION` definition remains useful for the spirits version, but it must no longer be the sole test for compiled-only behavior. The launcher receives an explicit installed-release/runtime context from its entry point. A source run (`bun packages/spirits/bin/spirits.ts`) remains uncompiled: it does not auto-fetch a missing set and refuses self-update/OpenSpec placement as before. An installed shell launcher has a release identity and can perform the existing release-scoped operations. The migration helper is an internal compiled context, not a third user-facing mode.

The development Bun gate applies to source/unmanaged execution. The installed shell launcher skips it because its runtime has already been verified as the set Bun. `spirits --version` prints the embedded spirits version and the actual `Bun.version` of that verified set runtime; it does not print a compiler-embedded Bun version.

- Alternative: treat every JS bundle with `SPIRITS_VERSION` as compiled. Rejected because it would incorrectly enable source-like bundles to auto-fetch and self-update.
- Alternative: apply the development gate to the installed script’s set Bun. Rejected because the set Bun is pinned and verified, and the gate is for development runtimes.
- Alternative: pass a new public environment variable for the mode. Rejected because it adds a fixed-value and child-environment surface; the entry point can supply the internal context directly.

### D6. Self-update replaces the shell entry, not `process.execPath`

The update target is the installed `~/.spirits/bin/spirits` path resolved from the existing home and install-directory constants, not the runtime executable (`process.execPath`). The shell's pre-JS routing classification distinguishes exact self-update forms from update-refusal forms and a leading `--` pass-through before any helper acquisition; this is the limited duplication described in D2, not an independent classifier. The current JS downloads the same named `spirits-linux-x64` asset, verifies its sidecar, atomically renames it into place, and then installs the managed set from the resolved release using the existing post-update path. The subsequent managed-set installation follows that existing contract; the Bun non-replacement guarantee applies only to the launcher download/replacement step. The JS payload is embedded in that asset, so no companion JS update is needed. The bootstrap helper is fetched from the new release only after the existing update refusal guards pass and only if a later launch needs it. In particular, `PI_OFFLINE` refusal for a valid self-update happens before release resolution, artifact download, or helper download; with no managed set, an offline update makes zero network requests and retains the existing unset-`PI_OFFLINE` guidance.

The self-update smoke installs into the isolated home's `~/.spirits/bin/spirits`, and every invocation—including the immediate post-update version check—receives that isolated `HOME` and the fixture release URLs. The old binary must be the actual publicly released `spirits-v0.9.14` compiled launcher, the latest public release and the only compiled-launcher-to-script migration path for this change. 段1・段2 are in `main` but have not been released, so they are not a prerequisite and a build containing them is not required. Before running, record and verify its version, download origin, and published assets, and confirm that the old launcher, new shell/helper, and managed inputs are obtainable. If the target artifacts cannot be obtained, the corresponding migration check remains incomplete; a synthetic old binary or a result from another release is not a substitute. The smoke verifies the old set's migration, the resulting set id and recorded state, and both default and isolated routes.

This also makes the old-to-new direction work: the old compiled updater can replace its own path with the new executable shell asset, install the managed set, and the next invocation uses the embedded JS on the set Bun. Existing update-form classification, refusal messages, offline handling, idle timeouts, temporary-directory cleanup, and managed-install failure reporting remain unchanged.

- Alternative: retain `process.execPath` as the target. Rejected because it would replace the set Bun rather than the launcher.
- Alternative: distribute separate JS and persistent helper assets and update all of them. Rejected because the old updater cannot perform that multi-asset update and it weakens the single-asset migration path.
- Alternative: update only the JS and leave the shell entry unchanged. Rejected because the shell entry also carries the release-generated preflight metadata and must change atomically with the JS.

### D7. Keep the managed set and host contracts unchanged

The set id remains `pi-npm-1.10.0`; Pi remains 1.10.0 and Bun remains 1.5.0. The npm tree, overlay, extension bundle, `bunfig.toml`, host launch command, identity, agent-dir protection, host-command refusal, and compatibility runner are not redesigned. The bootstrap helper does not add a member to the managed manifest. Existing set-id migration from compiled-Pi sets continues through the same preparation policy, now reachable from the script launcher as well.

Release-generated expected set id and runtime digests are recorded in the fixed-value/distribution documentation with their reason. They are build products of the pinned `bun.tgz` and empty config, not independent source-of-truth copies.

- Alternative: create a new set id for the script launcher. Rejected because the Pi/Bun set has not changed and a new id would add an unnecessary migration.
- Alternative: add the bootstrap helper to the managed manifest. Rejected because the helper is required before the set can be installed and does not belong to the running set.
- Alternative: change the host launch prefix to accommodate the launcher. Rejected because the existing prefix already has the required Bun and isolation flags.

### D8. Build, verify, and document the new distribution without expanding verification scope

`scripts/build-managed-pi-inputs.ts` generates the managed inputs, including `bun.tgz`, before `scripts/build-binaries.ts` generates the shell entry, embedded JS, migration helper, checksums, and existing compatibility theme assets. The Bun and empty-config digests come from that same `bun.tgz` and empty content. The CI and release workflows verify shell syntax, artifact presence, checksums, version output, and the existing self-update smoke. Pre-publication version checks install the local artifacts into an isolated `HOME`; they do not depend on an unpublished release. `scripts/install.sh` and `scripts/self-update-smoke.sh` serve the helper as well as the existing managed assets. The distribution, default-launch, managed-pi, host-upgrade, README, and fixed-value documents are updated to the new form.

The existing `binary-distribution` capability Purpose cannot be changed by a delta; the implementation must update that main-spec Purpose directly, as the earlier distribution changes did. This is a planning task for the implementation, not an archive or sync operation in this change.

Verification is limited to the existing launcher/update/managed/installer suites, `bun run check`, `bun test`, the clean-environment suite, the Bash dotenv smoke with the generated entry, and the required self-update smoke cases for fresh install, no-set first launch, old compiled-to-script update, and isolated route. The smoke uses the isolated home's `~/.spirits/bin/spirits` and fixture release URLs for every invocation.

The existing Bash dotenv smoke is extended in place so that a project-level `bunfig.toml` preload writes a marker which must not appear after the generated entry runs. The smoke installs a verified local managed set into an isolated `HOME` and runs the generated entry there. Existing launcher/update/managed fixtures are also extended in place to exercise the generated entry for self-update forms, refusal forms, `--` pass-through, and repair with extra arguments. No separate test file or independent measurement is a completion condition. No new official compatibility matrix or additional tmux matrix is introduced for a change that does not change the Pi artifact or host version.

- Alternative: add a new standalone launcher build system. Rejected because it creates another build boundary for one distribution path; the existing build script is the right place.
- Alternative: require a new full compatibility run for every launcher-only change. Rejected because it exceeds the existing host-upgrade contract and adds cost without measuring a new host behavior.
- Alternative: leave the old compiled build in the normal release path for safety. Rejected because it preserves the exact runtime split this change is meant to remove.

## Risks / Trade-offs

- [The migration helper is still a compiled executable] → Mitigation: it is a separate, checksum-verified asset used only for missing/old-form set preparation and exact explicit repair; it never launches the normal launcher JS or Pi, and it is removable when old-launcher migration support ends and a trusted verified Bun can provision a missing set.
- [A runtime digest mismatch can be either an old set or a corrupt current set] → Mitigation: a confirmed current-form runtime alteration is refused locally without network access or helper download; only missing/old-form preparation on an acquisition-capable installed launcher and exact explicit repair use the helper. Other corruption is handled by the existing launcher JS verification, and the existing managed repair/launch/installer suites cover the branches.
- [The shell entry’s temporary JS file can disturb stdin, signals, or cleanup] → Mitigation: use a regular temporary file rather than stdin, preserve the original argument vector and child exit code, and test normal, argument, and signal exits.
- [The old updater knows only one launcher asset] → Mitigation: embed the JS in `spirits-linux-x64` and fetch the helper only on demand; the smoke test uses the real publicly released `spirits-v0.9.14` compiled launcher rather than a synthetic old binary. Its version, origin, and published assets are checked before the run; 段1・段2 are not release prerequisites because they have not been released. An unavailable target leaves that migration check incomplete.
- [Bootstrap needs network and shell download tools when the set is absent] → Mitigation: restrict that path to missing/old-form preparation and exact explicit repair, verify the helper sidecar before execution, retain the existing installer prerequisites and repair guidance, and do not require them on a normal verified launch or a current-form runtime refusal. Other corruption remains in launcher JS verification. The self-update `PI_OFFLINE` guard runs before any helper download.
- [Release-generated runtime digests can drift from the installed set] → Mitigation: compute them from the same Bun archive and empty config used by installation and compare them in build/install tests.
- [The existing capability Purpose cannot be carried by a delta] → Mitigation: update the main `binary-distribution` Purpose directly during implementation and keep the delta’s requirements aligned with it.
- [Source and installed launchers can be confused by the old compiled flag] → Mitigation: use an explicit installed-release context and test source refusal, installed auto-provisioning, and installed self-update separately.

## Migration Plan

1. Generate the managed inputs, including `bun.tgz`, first; then generate the shell entry with embedded JS and the migration-only helper. Compute the expected set id and Bun/config digests from that same `bun.tgz` and the empty config. Keep the existing managed manifest’s Pi, Bun, extension, and overlay members unchanged.
2. Update the launcher’s runtime context, preflight, minimum pre-JS routing classification, version reporting, and self-update target while preserving the existing argument classification, environment defaults, identity, and agent-dir behavior. Extend the existing generated-entry fixtures for self-update forms, refusal forms, `--` pass-through, and repair with extra arguments without adding an independent classifier.
3. Update the installer and first-launch path to use the verified temporary helper for missing or confirmed old-form sets on acquisition-capable installed launchers, preserving current-set runtime refusal without network access, other-corruption handling in launcher JS, and exact repair behavior. For an explicit `VERSION` selection of a real managed-capable old compiled release (the example is 0.8.14), retain that release's existing verified executable installation path; do not treat a new-form helper failure as a reason to switch forms. Route only an exact explicit repair through the helper without requiring a working set Bun, and never automatically repair during an ordinary launch.
4. Update the release/CI workflows and `scripts/self-update-smoke.sh` for the shell asset, helper asset, fresh install, old compiled-to-script update, default route, and isolated route. Before the smoke, record and verify the actual publicly released `spirits-v0.9.14` launcher's version, origin, and published assets, and confirm that the target artifacts are obtainable. If they cannot be obtained, leave the corresponding migration check incomplete; do not substitute a synthetic old binary or a result from another release. 段1・段2 are in `main` but have not been released and are not required for this migration. Use an isolated `HOME` whose installed entry is `~/.spirits/bin/spirits`; pass the isolated home and fixture release URLs to every invocation, including the post-update version check.
5. Update the distribution, default-launch, managed-pi, host-upgrade, fixed-value, and README documents in the implementation groups assigned by `tasks.md`. Update the existing `binary-distribution` main-spec Purpose directly during implementation; do not include archive or sync operations in this change.
6. Rollback restores the previous compiled launcher and the managed set from the same previous release with SHA256 verification, as the existing rollback documents require. It does not delete agent data or isolated agent data, and temporary bootstrap files are cleaned up.

## Open Questions

None for this change. The first-launch provisioning and old-launcher migration questions in `intent.md` are resolved by D3, D4, and D6. Removing the migration helper after old-launcher support ends is a later lifecycle decision, not an unresolved part of this plan.
