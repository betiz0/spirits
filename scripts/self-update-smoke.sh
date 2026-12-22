#!/bin/sh
#
# End-to-end self-update and first-launch smoke test for the compiled-to-shell migration.
#
#   sh scripts/self-update-smoke.sh <old-binary> <new-binary> <expected-version> \
#       [managed-manifest] [managed-bundle]
#
# Serves a fixture release containing the new shell entry, the migration-only Bootstrap helper,
# the managed Pi manifest and bundle, the two tarballs they pin, and compatibility themes when
# present. The old compiled launcher is copied to an isolated HOME's .spirits/bin/spirits and
# updated. Two additional isolated HOMEs receive the new shell entry without a managed set, so the
# first launches also exercise Bootstrap provisioning. Every launcher invocation receives its isolated
# HOME, a temporary directory owned by this smoke, and the fixture API/release URLs.
#
# Before running, the caller must verify the old launcher's version and download origin against
# the publicly released spirits-v0.9.14, the latest public release. Stages 1 and 2 are in main but
# have not been released, so they are not prerequisites for this migration. The only old-to-new
# migration path covered here is spirits-v0.9.14's compiled launcher to this release. A locally
# built or synthetic old binary, or a result from another release, is not a substitute. If the
# real spirits-v0.9.14 release or any target asset cannot be obtained, the migration check
# remains incomplete; do not run this script and present its result as migration evidence.
#
# The fixture also serves a local OpenSpec release (one stable `v*` tag old enough to clear the
# age gate, its `SHA256SUMS`, and its archive) and asserts the migration contract of
# `bundle-latest-openspec`: the first update, run by the old launcher without dynamic-fetch support,
# asks the OpenSpec endpoints nothing and keeps the existing `~/.spirits/bin/openspec`; the next
# update, run by the new launcher, fetches the fixture release and replaces that file with the
# archive's executable.
#
# The fixture needs network access only for assets the caller has not already supplied. The old
# binary, new shell/helper, manifest, bundle, pi-node-modules.tar.gz, and bun.tgz must all exist
# locally before the server starts.
#
# `managed-manifest` defaults to <dir of new-binary>/spirits-managed-pi-manifest.json and
# `managed-bundle` to <dir of new-binary>/spirits-managed-pi-extension.js. The tarballs and the
# Bootstrap helper default to the same directory. Theme assets are served only when
# SPIRITS_SMOKE_THEME_DIR (default <dir of new-binary>/theme) holds them.
#
# Used by the release workflow and for local smoke tests.

set -eu

OLD_BINARY=${1:?usage: self-update-smoke.sh <old-binary> <new-binary> <expected-version> [managed-manifest] [managed-bundle]}
NEW_BINARY=${2:?usage: self-update-smoke.sh <old-binary> <new-binary> <expected-version> [managed-manifest] [managed-bundle]}
EXPECTED_VERSION=${3:?usage: self-update-smoke.sh <old-binary> <new-binary> <expected-version> [managed-manifest] [managed-bundle]}
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
NEW_BINARY_DIR=$(dirname "$NEW_BINARY")
MANAGED_MANIFEST=${4:-$NEW_BINARY_DIR/spirits-managed-pi-manifest.json}
MANAGED_BUNDLE=${5:-$NEW_BINARY_DIR/spirits-managed-pi-extension.js}
THEME_SOURCE_DIR=${SPIRITS_SMOKE_THEME_DIR:-$NEW_BINARY_DIR/theme}

[ -f "$OLD_BINARY" ] || { echo "Error: old binary not found: $OLD_BINARY" >&2; exit 1; }
[ -f "$NEW_BINARY" ] || { echo "Error: new binary not found: $NEW_BINARY" >&2; exit 1; }
[ -f "$MANAGED_MANIFEST" ] ||
	{ echo "Error: managed manifest not found: $MANAGED_MANIFEST" >&2; exit 1; }
[ -f "$MANAGED_BUNDLE" ] || { echo "Error: managed bundle not found: $MANAGED_BUNDLE" >&2; exit 1; }

# Release contract shared with install.sh and the updater.
OWNER="betiz0"
REPO="spirits"
ARTIFACT="spirits-linux-x64"
TAG_PREFIX="spirits-v"
NEW_TAG="$TAG_PREFIX$EXPECTED_VERSION"
BOOTSTRAP_ARTIFACT="spirits-bootstrap-linux-x64"
BOOTSTRAP_BINARY=${SPIRITS_SMOKE_BOOTSTRAP:-$NEW_BINARY_DIR/$BOOTSTRAP_ARTIFACT}

# The updater asks for the release asset by name, so the served file has to carry that name.
[ "$(basename "$NEW_BINARY")" = "$ARTIFACT" ] || {
	echo "Error: the new binary must be named $ARTIFACT, the release asset name: $NEW_BINARY" >&2
	exit 1
}
[ -f "$BOOTSTRAP_BINARY" ] || {
	echo "Error: Bootstrap helper not found: $BOOTSTRAP_BINARY" >&2
	exit 1
}
[ "$(basename "$BOOTSTRAP_BINARY")" = "$BOOTSTRAP_ARTIFACT" ] || {
	echo "Error: the Bootstrap helper must be named $BOOTSTRAP_ARTIFACT: $BOOTSTRAP_BINARY" >&2
	exit 1
}

# Managed release asset names, the same contract as install.sh and spirits-release.yml.
MANIFEST_ASSET="spirits-managed-pi-manifest.json"
BUNDLE_ASSET="spirits-managed-pi-extension.js"
PI_TARBALL_ASSET="pi-node-modules.tar.gz"
BUN_TARBALL_ASSET="bun.tgz"
PI_TARBALL=${SPIRITS_SMOKE_PI_TARBALL:-$NEW_BINARY_DIR/$PI_TARBALL_ASSET}
BUN_TARBALL=${SPIRITS_SMOKE_BUN_TARBALL:-$NEW_BINARY_DIR/$BUN_TARBALL_ASSET}
[ -f "$PI_TARBALL" ] || { echo "Error: Pi npm tarball not found: $PI_TARBALL" >&2; exit 1; }
[ -f "$BUN_TARBALL" ] || { echo "Error: bundled Bun tarball not found: $BUN_TARBALL" >&2; exit 1; }
[ "$(basename "$PI_TARBALL")" = "$PI_TARBALL_ASSET" ] || {
	echo "Error: the Pi tarball must be named $PI_TARBALL_ASSET: $PI_TARBALL" >&2
	exit 1
}
[ "$(basename "$BUN_TARBALL")" = "$BUN_TARBALL_ASSET" ] || {
	echo "Error: the Bun tarball must be named $BUN_TARBALL_ASSET: $BUN_TARBALL" >&2
	exit 1
}

# These are the assets a pre-managed updater fetched. Releases keep attaching them for those
# binaries; nothing from this change onward asks for them.
COMPAT_ASSETS="dark.json light.json"

# The local OpenSpec release the launcher's automatic fetch resolves: one stable `v*` entry whose
# published date clears the age gate, plus the archive and `SHA256SUMS` of that same tag. The
# repository, tag prefix, and asset names are the contract in
# packages/spirits/src/constants.ts (OPENSPEC_RELEASE_REPOSITORY and the asset names).
OPENSPEC_RELEASE_PATH="repos/Fission-AI/OpenSpec/releases"
OPENSPEC_DOWNLOAD_DIR="Fission-AI/OpenSpec/releases/download/v9.9.9"
OPENSPEC_ARCHIVE="openspec-linux-x64.tar.gz"

# Read the versions from the served manifest so the assertions do not duplicate the pins.
SET_ID=$(sed -n 's/^[[:space:]]*"setId": "\([^"]*\)".*/\1/p' "$MANAGED_MANIFEST" | head -n 1)
PI_VERSION=$(sed -n '/"pi"[[:space:]]*:/,/"extension"[[:space:]]*:/s/^[[:space:]]*"version": "\([^"]*\)".*/\1/p' "$MANAGED_MANIFEST" | head -n 1)
BUN_VERSION=$(sed -n '/"bun"[[:space:]]*:/,$s/^[[:space:]]*"version": "\([^"]*\)".*/\1/p' "$MANAGED_MANIFEST" | head -n 1)
[ -n "$SET_ID" ] || { echo "Error: could not read setId from $MANAGED_MANIFEST" >&2; exit 1; }
[ -n "$PI_VERSION" ] || { echo "Error: could not read pi.version from $MANAGED_MANIFEST" >&2; exit 1; }
[ -n "$BUN_VERSION" ] || { echo "Error: could not read bun.version from $MANAGED_MANIFEST" >&2; exit 1; }

WORK_DIR=$(mktemp -d)
SERVER_ROOT="$WORK_DIR/server"
SERVE_DIR="$SERVER_ROOT/$OWNER/$REPO/releases/download/$NEW_TAG"
# Both the old-to-new update and the no-set first launch use the real installed path.
FAKE_HOME="$WORK_DIR/home"
FRESH_DEFAULT_HOME="$WORK_DIR/fresh-default-home"
FRESH_ISOLATED_HOME="$WORK_DIR/fresh-isolated-home"
INSTALL_DIR="$FAKE_HOME/.spirits/bin"
FRESH_DEFAULT_INSTALL_DIR="$FRESH_DEFAULT_HOME/.spirits/bin"
FRESH_ISOLATED_INSTALL_DIR="$FRESH_ISOLATED_HOME/.spirits/bin"
TMP_DIR="$WORK_DIR/tmp"
MANAGED_ROOT="$FAKE_HOME/.spirits/managed-pi"
MANAGED_SET_DIR="$MANAGED_ROOT/releases/$SET_ID"
mkdir -p "$SERVER_ROOT/repos/$OWNER/$REPO" "$SERVE_DIR" "$INSTALL_DIR" \
	"$FRESH_DEFAULT_INSTALL_DIR" "$FRESH_ISOLATED_INSTALL_DIR" "$TMP_DIR" "$FAKE_HOME"

SERVER_PID=""
cleanup() {
	if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi
	rm -rf "$WORK_DIR"
}
trap cleanup EXIT INT TERM

serve_with_checksum() { # path
	cp "$1" "$SERVE_DIR/$(basename "$1")"
	(cd "$SERVE_DIR" && sha256sum "$(basename "$1")" >"$(basename "$1").sha256")
}

# Fixture release: the new shell entry is the only stable spirits-v* release.
printf '[{"tag_name":"%s","draft":false,"prerelease":false}]\n' "$NEW_TAG" \
	>"$SERVER_ROOT/repos/$OWNER/$REPO/releases"
serve_with_checksum "$NEW_BINARY"
serve_with_checksum "$BOOTSTRAP_BINARY"
serve_with_checksum "$MANAGED_MANIFEST"
serve_with_checksum "$MANAGED_BUNDLE"
# The manifest names both tarballs relative to the release directory, so serve them under their
# asset names and with the sidecars the installer reads before extracting.
serve_with_checksum "$PI_TARBALL"
serve_with_checksum "$BUN_TARBALL"
compat_assets_served=no
for name in $COMPAT_ASSETS; do
	if [ -f "$THEME_SOURCE_DIR/$name" ]; then
		compat_assets_served=yes
		serve_with_checksum "$THEME_SOURCE_DIR/$name"
	fi
done

# Build and serve the OpenSpec release: an archive whose `openspec` is a distinguishable script,
# the `SHA256SUMS` entry for it, and the release list the age gate accepts.
mkdir -p "$SERVER_ROOT/repos/Fission-AI/OpenSpec" "$SERVER_ROOT/$OPENSPEC_DOWNLOAD_DIR" "$WORK_DIR/openspec-src"
printf '#!/bin/sh\necho openspec 9.9.9 fixture\n' >"$WORK_DIR/openspec-src/openspec"
chmod 755 "$WORK_DIR/openspec-src/openspec"
tar -czf "$SERVER_ROOT/$OPENSPEC_DOWNLOAD_DIR/$OPENSPEC_ARCHIVE" -C "$WORK_DIR/openspec-src" openspec
(cd "$SERVER_ROOT/$OPENSPEC_DOWNLOAD_DIR" && sha256sum "$OPENSPEC_ARCHIVE" >SHA256SUMS)
printf '[{"tag_name":"v9.9.9","draft":false,"prerelease":false,"published_at":"2020-01-01T00:00:00Z"}]\n' \
	>"$SERVER_ROOT/$OPENSPEC_RELEASE_PATH"

PORT=$(bun "$SCRIPT_DIR/free-port.ts")
bun "$SCRIPT_DIR/serve-static.ts" --port "$PORT" --dir "$SERVER_ROOT" >"$WORK_DIR/server.log" 2>&1 &
SERVER_PID=$!
BASE_URL="http://127.0.0.1:$PORT"

ready=0
i=0
while [ "$i" -lt 100 ]; do
	if curl -fsS "$BASE_URL/repos/$OWNER/$REPO/releases" >/dev/null 2>&1; then
		ready=1
		break
	fi
	i=$((i + 1))
	sleep 0.1
done
if [ "$ready" -ne 1 ]; then
	echo "Error: fixture release server did not start" >&2
	exit 1
fi

# Every run sees only its isolated HOME. Agent-directory redirects and release overrides from an
# interactive spirits session are removed before the fixture values are supplied. TMPDIR makes the
# shell entry's temporary JS/helper directory observable and guarantees cleanup can be checked.
run_isolated() { # home command [args...]
	isolated_home=$1
	shift
	env \
		-u SPIRITS_CODING_AGENT_DIR -u SPIRITS_CODING_AGENT_SESSION_DIR \
		-u PI_CODING_AGENT_DIR -u PI_CODING_AGENT_SESSION_DIR \
		-u PI_APP_NAME -u PI_CONFIG_DIR -u PI_PACKAGE_DIR \
		-u SPIRITS_ROUTE -u PI_OFFLINE -u SPIRITS_VERSION \
		-u SPIRITS_API_BASE_URL -u SPIRITS_RELEASE_BASE_URL \
		-u SPIRITS_MANAGED_PI_MANIFEST_URL \
		HOME="$isolated_home" TMPDIR="$TMP_DIR" \
		SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
		"$@"
}

fail_with_output() { # label out-file err-file
	echo "Error [$1]:" >&2
	cat "$2" >&2 || true
	cat "$3" >&2 || true
	exit 1
}

assert_no_temp_dirs() { # label home
	temp_label=$1
	temp_home=$2
	leftover=$(find "$temp_home/.spirits/bin" -maxdepth 1 -name '.spirits-tmp-*' | head -n 1)
	if [ -n "$leftover" ]; then
		echo "Error [$temp_label]: temporary directory left behind: $leftover" >&2
		exit 1
	fi
	leftover=$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -name 'spirits-launcher.*' -print | head -n 1)
	if [ -n "$leftover" ]; then
		echo "Error [$temp_label]: launcher temporary directory left behind: $leftover" >&2
		exit 1
	fi
}

assert_managed_set() { # label home
	managed_label=$1
	managed_home=$2
	managed_root="$managed_home/.spirits/managed-pi"
	managed_set_dir="$managed_root/releases/$SET_ID"
	[ -L "$managed_root/current" ] || {
		echo "Error [$managed_label]: $managed_root/current is not a symlink." >&2
		exit 1
	}
	current_target=$(readlink "$managed_root/current")
	[ "$current_target" = "releases/$SET_ID" ] || {
		echo "Error [$managed_label]: current points at [$current_target], expected [releases/$SET_ID]." >&2
		exit 1
	}
	# Check the npm layout, the empty config, the bundled Bun, and the persisted state that the
	# next launch verifies. These files also prove that acquisition completed and was saved.
	[ -x "$managed_set_dir/pi/pi" ] || {
		echo "Error [$managed_label]: managed host executable missing or not executable: $managed_set_dir/pi/pi" >&2
		exit 1
	}
	cli="$managed_set_dir/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"
	[ -f "$cli" ] && [ -x "$cli" ] || {
		echo "Error [$managed_label]: managed host entry point missing or not executable: $cli" >&2
		exit 1
	}
	[ -f "$managed_set_dir/bunfig.toml" ] && [ ! -s "$managed_set_dir/bunfig.toml" ] || {
		echo "Error [$managed_label]: managed Bun config file is missing or not empty." >&2
		exit 1
	}
	[ -x "$managed_set_dir/bun" ] || {
		echo "Error [$managed_label]: bundled Bun missing or not executable: $managed_set_dir/bun" >&2
		exit 1
	}
	cmp -s "$MANAGED_BUNDLE" "$managed_set_dir/spirits-extension.js" || {
		echo "Error [$managed_label]: installed bundle differs from the release bundle." >&2
		exit 1
	}
	[ -f "$managed_set_dir/installed.json" ] || {
		echo "Error [$managed_label]: no installed state: $managed_set_dir/installed.json" >&2
		exit 1
	}
	grep -q '"bunSha256"[[:space:]]*:' "$managed_set_dir/installed.json" || {
		echo "Error [$managed_label]: installed state has no Bun digest." >&2
		exit 1
	}
	grep -q '"bunfigSha256"[[:space:]]*:' "$managed_set_dir/installed.json" || {
		echo "Error [$managed_label]: installed state has no empty-config digest." >&2
		exit 1
	}
	if ! run_isolated "$managed_home" "$managed_set_dir/bun" --version \
		>"$WORK_DIR/bun-$managed_label.out" 2>"$WORK_DIR/bun-$managed_label.err"; then
		fail_with_output "$managed_label: bundled Bun version failed" \
			"$WORK_DIR/bun-$managed_label.out" "$WORK_DIR/bun-$managed_label.err"
	fi
	[ "$(head -n 1 "$WORK_DIR/bun-$managed_label.out")" = "$BUN_VERSION" ] || {
		echo "Error [$managed_label]: bundled Bun reports $(head -n 1 "$WORK_DIR/bun-$managed_label.out"), expected $BUN_VERSION." >&2
		exit 1
	}
	echo "Managed set verified [$managed_label]: current -> releases/$SET_ID, Bun $BUN_VERSION" >&2
}

assert_version() { # label home
	version_label=$1
	version_home=$2
	if ! run_isolated "$version_home" "$version_home/.spirits/bin/spirits" --version \
		>"$WORK_DIR/version-$version_label.out" 2>"$WORK_DIR/version-$version_label.err"; then
		fail_with_output "$version_label: version check failed" \
			"$WORK_DIR/version-$version_label.out" "$WORK_DIR/version-$version_label.err"
	fi
	# Bootstrap preparation can print an informational line before the version. Select the actual
	# version line rather than assuming it is the first line of stdout.
	version_line=$(grep -F "spirits $EXPECTED_VERSION" "$WORK_DIR/version-$version_label.out" | grep -F "Bun $BUN_VERSION" | head -n 1)
	if [ -z "$version_line" ]; then
		echo "Error [$version_label]: no version line for spirits $EXPECTED_VERSION (Bun $BUN_VERSION)." >&2
		cat "$WORK_DIR/version-$version_label.out" >&2
		exit 1
	fi
}

assert_routes() { # label home
	route_label=$1
	route_home=$2
	route_installed="$route_home/.spirits/bin/spirits"
	if ! run_isolated "$route_home" "$route_installed" -- --version \
		>"$WORK_DIR/default-$route_label.out" 2>"$WORK_DIR/default-$route_label.err"; then
		fail_with_output "$route_label: default route failed" \
			"$WORK_DIR/default-$route_label.out" "$WORK_DIR/default-$route_label.err"
	fi
	grep -q "$PI_VERSION" "$WORK_DIR/default-$route_label.out" || {
		echo "Error [$route_label]: default route did not report Pi $PI_VERSION." >&2
		exit 1
	}
	if ! run_isolated "$route_home" "$route_installed" managed-pi -- --version \
		>"$WORK_DIR/isolated-$route_label.out" 2>"$WORK_DIR/isolated-$route_label.err"; then
		fail_with_output "$route_label: isolated route failed" \
			"$WORK_DIR/isolated-$route_label.out" "$WORK_DIR/isolated-$route_label.err"
	fi
	grep -q "$PI_VERSION" "$WORK_DIR/isolated-$route_label.out" || {
		echo "Error [$route_label]: isolated route did not report Pi $PI_VERSION." >&2
		exit 1
	}
	echo "Default and isolated routes verified [$route_label]: Pi $PI_VERSION" >&2
}

run_fresh_case() { # label home route-arg...
	fresh_label=$1
	fresh_home=$2
	shift 2
	fresh_installed="$fresh_home/.spirits/bin/spirits"
	[ ! -e "$fresh_home/.spirits/managed-pi/current" ] || {
		echo "Error [$fresh_label]: fresh home already has a managed set." >&2
		exit 1
	}
	if ! run_isolated "$fresh_home" "$fresh_installed" "$@" \
		>"$WORK_DIR/fresh-$fresh_label.out" 2>"$WORK_DIR/fresh-$fresh_label.err"; then
		fail_with_output "$fresh_label: no-set first launch failed" \
			"$WORK_DIR/fresh-$fresh_label.out" "$WORK_DIR/fresh-$fresh_label.err"
	fi
	assert_managed_set "$fresh_label" "$fresh_home"
	assert_version "$fresh_label" "$fresh_home"
	assert_no_temp_dirs "$fresh_label" "$fresh_home"
	echo "No-set first launch verified [$fresh_label]" >&2
}

# Place the real old compiled launcher at the same path the installer and updater use, next to an
# OpenSpec CLI an earlier placement left there. The first update must keep that file byte for byte.
cp "$OLD_BINARY" "$INSTALL_DIR/spirits"
chmod 755 "$INSTALL_DIR/spirits"
printf 'the openspec from before the update\n' >"$INSTALL_DIR/openspec"
chmod 755 "$INSTALL_DIR/openspec"
cp "$INSTALL_DIR/openspec" "$WORK_DIR/openspec-before"
if ! run_isolated "$FAKE_HOME" "$INSTALL_DIR/spirits" --version \
	>"$WORK_DIR/old-version.out" 2>"$WORK_DIR/old-version.err"; then
	fail_with_output "old launcher version check failed" "$WORK_DIR/old-version.out" "$WORK_DIR/old-version.err"
fi
printf 'Old launcher reports: %s\n' "$(head -n 1 "$WORK_DIR/old-version.out")" >&2
grep -q "spirits 0.9.14" "$WORK_DIR/old-version.out" || {
	echo "Error: the old launcher is not the real spirits-v0.9.14 migration source." >&2
	exit 1
}

echo "Running self-update from $OLD_BINARY to spirits $EXPECTED_VERSION..." >&2
if ! run_isolated "$FAKE_HOME" "$INSTALL_DIR/spirits" update \
	>"$WORK_DIR/update.out" 2>"$WORK_DIR/update.err"; then
	fail_with_output "self-update exited non-zero" "$WORK_DIR/update.out" "$WORK_DIR/update.err"
fi
cmp -s "$INSTALL_DIR/spirits" "$NEW_BINARY" || {
	echo "Error: self-update did not replace the installed entry with the new shell asset." >&2
	exit 1
}
assert_version after-update "$FAKE_HOME"
update_version_line=$version_line
assert_no_temp_dirs after-update "$FAKE_HOME"
assert_managed_set after-update "$FAKE_HOME"
assert_routes after-update "$FAKE_HOME"

# spec `self-update` / 非対応旧版からの初回更新では取得しない: the update ran on the old launcher, so
# the OpenSpec endpoints were never asked and the existing CLI is the file that was already there.
openspec_asks=$(grep -c 'Fission-AI/OpenSpec' "$WORK_DIR/server.log" || true)
if [ "$openspec_asks" != 0 ]; then
	echo "Error: the first update from the unsupported launcher requested OpenSpec $openspec_asks times." >&2
	exit 1
fi
if ! cmp -s "$INSTALL_DIR/openspec" "$WORK_DIR/openspec-before"; then
	echo "Error: the first update changed the existing OpenSpec CLI." >&2
	exit 1
fi
echo "OpenSpec kept across the first update [$EXPECTED_VERSION migration]: 0 requests, file unchanged" >&2

# The state a pre-managed release leaves behind: theme assets next to the executable. The updated
# shell neither reads nor re-fetches them, so the fixture drops them and the run stays zero.
rm -rf "$INSTALL_DIR/theme"
if [ "$compat_assets_served" = yes ]; then
	for name in $COMPAT_ASSETS; do
		rm -f "$SERVE_DIR/$name" "$SERVE_DIR/$name.sha256"
	done
fi

echo "Running self-update again on the current version with an executable-only release..." >&2
if ! run_isolated "$FAKE_HOME" "$INSTALL_DIR/spirits" update \
	>"$WORK_DIR/repair.out" 2>"$WORK_DIR/repair.err"; then
	fail_with_output "the current-version run exited non-zero" "$WORK_DIR/repair.out" "$WORK_DIR/repair.err"
fi
grep -q "already up to date" "$WORK_DIR/repair.out" || {
	echo "Error: the current-version run did not report the install as current." >&2
	cat "$WORK_DIR/repair.out" >&2
	exit 1
}

# spec `self-update` / 置換なしの自己更新でも自動取得する and 既存 CLI は成功時だけ置換する: this run
# executes the new launcher, so the fixture release is fetched and the kept CLI is replaced by the
# archive's executable.
if ! grep -q "$OPENSPEC_RELEASE_PATH" "$WORK_DIR/server.log"; then
	echo "Error: the second update did not resolve the OpenSpec release." >&2
	exit 1
fi
if ! cmp -s "$INSTALL_DIR/openspec" "$WORK_DIR/openspec-src/openspec"; then
	echo "Error: the second update did not replace the OpenSpec CLI with the selected version." >&2
	exit 1
fi
[ -x "$INSTALL_DIR/openspec" ] || {
	echo "Error: the fetched OpenSpec CLI is not executable." >&2
	exit 1
}
echo "OpenSpec fetched on the second update: replaced with the fixture release's executable" >&2
if [ -e "$INSTALL_DIR/theme" ]; then
	echo "Error: the current-version run placed theme assets: $INSTALL_DIR/theme" >&2
	exit 1
fi
assert_no_temp_dirs after-current-version-run "$FAKE_HOME"
assert_managed_set after-current-version-run "$FAKE_HOME"
assert_routes after-current-version-run "$FAKE_HOME"

# Place only the new shell entry in two empty homes. The first launch of each route must acquire
# and verify the Bootstrap helper and managed inputs before starting the host.
cp "$NEW_BINARY" "$FRESH_DEFAULT_INSTALL_DIR/spirits"
cp "$NEW_BINARY" "$FRESH_ISOLATED_INSTALL_DIR/spirits"
chmod 755 "$FRESH_DEFAULT_INSTALL_DIR/spirits" "$FRESH_ISOLATED_INSTALL_DIR/spirits"
run_fresh_case fresh-default "$FRESH_DEFAULT_HOME" -- --version
run_fresh_case fresh-isolated "$FRESH_ISOLATED_HOME" managed-pi -- --version

echo "Self-update and first-launch smoke passed: $update_version_line" >&2
