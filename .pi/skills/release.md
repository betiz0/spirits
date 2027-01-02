---
name: release
description: Prepare, publish, verify, and recover spirits releases. Use for choosing the next version, tagging, watching the release workflow, checking published assets, and failed releases.
---

# Releasing spirits

Run commands from the repo root. A release is one annotated tag, `spirits-v<version>`, on a commit of
`main`. Pushing the tag starts `.github/workflows/spirits-release.yml`, which tests, builds, and
publishes the GitHub Release. There is no npm publish, no `CHANGELOG.md`, and no version bump commit:
the version comes from the tag name, and the `version` fields in `package.json` are not used.

Release only when the user asks. Pushing the tag publishes to every user who runs `spirits update` or
the installer.

`git tag` also lists `v*` tags. Those belong to upstream Pi; never create or use one here. Pass
`-R betiz0/spirits` to every `gh` command, because this checkout also has an `upstream` remote.

## 1. Choose the version

```bash
git fetch origin --tags
git tag -l 'spirits-v*' --sort=-v:refname | head -3
gh release list -R betiz0/spirits --limit 3
```

"Next patch" means the newest stable version with its last number plus one (`0.10.9` to `0.10.10`).
Ask the user before raising the minor or major number. A version containing `-` (`0.11.0-rc.1`) is
published as a prerelease, and the installer and `spirits update` skip it.

## 2. Commit and push

Follow the Git rules in `AGENTS.md`. If the working tree also holds other work, stage only the release
content, and test that content by itself in a temporary clone: a green run of the mixed tree does not
show that the commit works alone.

Before pushing, run every suite (type check, tests, installer, tmux runner):

```bash
bash scripts/test-clean-env.sh
```

Do not run two test suites at once with the same `TMPDIR`. `tools.test.ts` counts directories in the
shared temporary directory, so a concurrent run can make it fail. Give each run its own `TMPDIR`.

If the release changes the pinned host, complete
[docs/spirits-host-upgrade.md](../../docs/spirits-host-upgrade.md) first. If it changes startup or the
interactive UI, check the built launcher with [interactive-testing.md](interactive-testing.md).

```bash
git push origin main
```

## 3. Wait for CI on that commit

```bash
sha=$(git rev-parse HEAD)
gh run list -R betiz0/spirits --workflow "Spirits CI" --commit "$sha"
gh run watch <run-id> -R betiz0/spirits --exit-status
```

Do not tag until CI passes. CI has a path filter, so a commit that only touches other files (most
documentation, `openspec/`) starts no run. In that case, check that the newest commit that did start
one passed.

## 4. Tag and push the tag

```bash
version=<version>
git tag -a "spirits-v$version" -m "spirits $version" "$sha"
git push origin "spirits-v$version"
```

Push the one tag by name, never `git push --tags`.

## 5. Watch the release workflow

```bash
gh run list -R betiz0/spirits --workflow "Spirits Release" --branch "spirits-v$version"
gh run watch <run-id> -R betiz0/spirits --exit-status
```

The workflow runs the tests and type check, builds the managed inputs and the launcher, checks the
version and checksums, installs the result into an isolated `HOME`, and updates the real `0.9.14`
launcher to the new build. Creating the GitHub Release is its last step, so a failure before that
step publishes nothing.

## 6. Verify what was published

```bash
gh release view "spirits-v$version" -R betiz0/spirits
dir=$(mktemp -d)
gh release download "spirits-v$version" -R betiz0/spirits -D "$dir"
(cd "$dir" && sha256sum -c ./*.sha256)
grep '"version"' "$dir/spirits-managed-pi-manifest.json"
```

Check that:

- the release is neither a draft nor, for a stable version, a prerelease, and a stable one is `Latest`;
- it has 16 assets (8 files, each with a `.sha256`) and every checksum passes;
- the manifest contains the new spirits version and the expected Pi version.

The workflow writes only `Embedded Bun: <version>` as the release notes. To add a description, keep
that line and run `gh release edit "spirits-v$version" -R betiz0/spirits --notes-file <file>`.

Report the version, commit, release URL, and the results of these checks.

## If something fails

Read the failed step first: `gh run view <run-id> -R betiz0/spirits --log-failed`.

- **Temporary failure (network, runner), nothing published:** `gh run rerun <run-id> -R betiz0/spirits --failed`.
- **The code or workflow is wrong:** fix it on `main` and release the next patch version. A rerun uses
  the tagged commit, so it cannot pick up the fix. Do not move or reuse a pushed tag.
- **The release step failed partway:** look at the release before rerunning. `gh release create` fails
  if the release already exists. Ask the user before deleting a release or a tag.
- **A published release is broken:** release a fixed patch version. `spirits update` does not install an
  older version on its own; to go back by hand, use the Rollback section of `docs/spirits-host-upgrade.md`.
