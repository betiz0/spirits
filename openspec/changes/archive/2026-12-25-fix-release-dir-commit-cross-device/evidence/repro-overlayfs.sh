#!/bin/sh
# Reproduction for fix-release-dir-commit-cross-device (tasks 2.2).
#
# The container root is a rootless Podman overlayfs (`userxattr`). A set baked into a lower
# layer cannot be renamed aside (EXDEV), which is the failure this change fixes. This container
# has no CAP_SYS_ADMIN, so it cannot launch a sibling container; instead it mounts the same
# overlayfs (same options as the root) in a user+mount namespace and runs the real, freshly
# built launcher and Bootstrap helper against a HOME on that overlay.
#
#   unshare -rm sh openspec/changes/fix-release-dir-commit-cross-device/evidence/repro-overlayfs.sh
#
# Logs and the filtered strace land next to this script (evidence/).
set -eu

EVIDENCE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO=${REPO:-/home/betiz/projects/spirits}
WORK=${WORK:-/tmp/spirits-xdev-repro}
VERSION=${VERSION:-0.10.3-xdev.1}
TAG="spirits-v$VERSION"
OWNER=betiz0
NAME=spirits
PORT=${PORT:-8731}
BASE="http://127.0.0.1:$PORT"
SET_ID=pi-npm-1.10.0

SERVE="$WORK/serve"
REL="$SERVE/$OWNER/$NAME/releases/download/$TAG"
DIST="$WORK/dist"
LAUNCHER="$DIST/spirits-linux-x64"

rm -rf "$WORK"
mkdir -p "$REL" "$DIST"

echo "== build the fixed launcher and Bootstrap helper =="
( cd "$REPO" && bun scripts/build-binaries.ts --version "$VERSION" --inputs dist --out "$DIST" )

echo "== serve the release tree =="
for f in spirits-managed-pi-manifest.json spirits-managed-pi-manifest.json.sha256 \
	pi-node-modules.tar.gz pi-node-modules.tar.gz.sha256 \
	bun.tgz bun.tgz.sha256 \
	spirits-managed-pi-extension.js spirits-managed-pi-extension.js.sha256; do
	cp "$REPO/dist/$f" "$REL/$f"
done
cp "$DIST/spirits-linux-x64" "$DIST/spirits-linux-x64.sha256" \
	"$DIST/spirits-bootstrap-linux-x64" "$DIST/spirits-bootstrap-linux-x64.sha256" "$REL/"

bun "$REPO/scripts/serve-static.ts" --port "$PORT" --dir "$SERVE" >"$WORK/server.log" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM
i=0
until grep -q listening "$WORK/server.log" 2>/dev/null; do
	i=$((i + 1))
	if [ "$i" -gt 100 ]; then
		echo "the static server did not start"
		exit 1
	fi
	sleep 0.1
done

echo "== bake a set into the lower layer =="
BAKED="$WORK/baked"
mkdir -p "$BAKED"
HOME="$BAKED" SPIRITS_RELEASE_BASE_URL="$BASE" "$LAUNCHER" --version >"$WORK/bake.log" 2>&1
cat "$WORK/bake.log"

for scenario in update repair; do
	cp -a "$BAKED" "$WORK/lower-$scenario"
	printf 'old\n' >"$WORK/lower-$scenario/.spirits/managed-pi/releases/$SET_ID/old-marker.txt"
done

run_scenario() {
	scenario=$1
	shift
	lower="$WORK/lower-$scenario"
	upper="$WORK/upper-$scenario"
	work="$WORK/work-$scenario"
	merged="$WORK/merged-$scenario"
	mkdir -p "$upper" "$work" "$merged"
	mount -t overlay overlay -o "lowerdir=$lower,upperdir=$upper,workdir=$work" "$merged"
	mount_line=$(mount | grep -F " $merged " | head -1)
	echo "== $scenario: $mount_line =="
	status=0
	HOME="$merged" SPIRITS_RELEASE_BASE_URL="$BASE" strace -f -y \
		-e trace=rename,renameat,renameat2,unlink,unlinkat,rmdir,mkdir,mkdirat \
		-o "$WORK/strace-$scenario.log" \
		"$LAUNCHER" "$@" >"$EVIDENCE/$scenario-run.log" 2>&1 || status=$?
	printf 'exit=%s\n' "$status" >>"$EVIDENCE/$scenario-run.log"
	echo "-- $scenario run --"
	cat "$EVIDENCE/$scenario-run.log"
	{
		printf 'current -> %s\n' "$(readlink "$merged/.spirits/managed-pi/current")"
		printf 'current resolves to %s\n' "$(readlink -f "$merged/.spirits/managed-pi/current")"
		if [ -e "$merged/.spirits/managed-pi/current/old-marker.txt" ]; then
			echo "old marker: PRESENT (unexpected)"
		else
			echo "old marker: absent"
		fi
		if [ -f "$merged/.spirits/managed-pi/current/manifest.json" ]; then
			echo "manifest.json: present"
		else
			echo "manifest.json: missing"
		fi
	} | tee "$EVIDENCE/$scenario-final-state.txt"
	umount "$merged"
	# Keep only the lines that carry the measurement: the failing rename, the old-set delete,
	# the placement rename, and the `current` switch. The full log stays in $WORK.
	{
		echo "# mount"
		echo "$mount_line"
		echo "# syscalls that failed for a reason other than ENOENT"
		grep -E '= -1 ' "$WORK/strace-$scenario.log" | grep -v ENOENT | sort | uniq -c
		echo "# retreat rename (the lower-layer directory cannot be renamed aside)"
		grep -E '= -1 EXDEV' "$WORK/strace-$scenario.log"
		echo "# old-set delete (recursive delete of the lower-layer directory)"
		grep -E "unlinkat\(AT_FDCWD.*, \"/.*/releases/$SET_ID\", AT_REMOVEDIR\)" "$WORK/strace-$scenario.log"
		echo "# placement rename (prepared set -> releases/<set id>)"
		grep -E 'rename\(".*/\.spirits-tmp-[^"]*", ".*/releases/' "$WORK/strace-$scenario.log"
		echo "# current switch (the old current is a lower-layer symlink)"
		grep -E 'rename\(".*/\.current-[^"]*", ".*/managed-pi/current"\)' "$WORK/strace-$scenario.log"
	} >"$EVIDENCE/strace-$scenario-excerpt.log"
	return "$status"
}

update_status=0
run_scenario update managed-pi update || update_status=$?
repair_status=0
run_scenario repair managed-pi repair || repair_status=$?

{
	echo "spirits version: $VERSION (tag $TAG)"
	echo "launcher sha256: $(sha256sum "$LAUNCHER" | cut -d' ' -f1)"
	echo "bootstrap helper sha256: $(sha256sum "$DIST/spirits-bootstrap-linux-x64" | cut -d' ' -f1)"
	echo "update exit=$update_status"
	echo "repair exit=$repair_status"
	echo "update final: $(tr '\n' ' ' <"$EVIDENCE/update-final-state.txt")"
	echo "repair final: $(tr '\n' ' ' <"$EVIDENCE/repair-final-state.txt")"
} | tee "$EVIDENCE/summary.txt"

if [ "$update_status" -ne 0 ] || [ "$repair_status" -ne 0 ]; then
	echo "reproduction failed"
	exit 1
fi
echo "reproduction ok"