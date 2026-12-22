#!/bin/sh
#
# Automated tests for scripts/install.sh.
#
# Serves fixture releases (fake binary + .sha256 + releases JSON) with `bun scripts/serve-static.ts`
# and runs install.sh against them. This tests the installer, not the real binary. Bun is the only
# runtime the suite needs; no case shells out to python.
#
# The runners use util-linux `setsid` so a run has no controlling terminal: the automatic OpenSpec step
# must fetch without one and must ask nothing on one.
#
# Usage: sh scripts/install.test.sh

set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
INSTALL_SH="$SCRIPT_DIR/install.sh"

TEST_ROOT=$(mktemp -d)
SERVER_ROOT="$TEST_ROOT/server"
STUB_DIR="$TEST_ROOT/stub"
DARWIN_STUB_DIR="$TEST_ROOT/stub-darwin"
WORK="$TEST_ROOT/work"
mkdir -p "$SERVER_ROOT/repos/betiz0/spirits" "$STUB_DIR" "$DARWIN_STUB_DIR" "$WORK"

PASS_COUNT=0
FAIL_COUNT=0

pass() {
	PASS_COUNT=$((PASS_COUNT + 1))
	printf 'ok - %s\n' "$1"
}

fail_test() {
	FAIL_COUNT=$((FAIL_COUNT + 1))
	printf 'not ok - %s\n' "$1" >&2
}

assert_eq() { # description expected actual
	if [ "$2" = "$3" ]; then
		pass "$1"
	else
		fail_test "$1 (expected [$2], got [$3])"
	fi
}

assert_contains() { # description haystack needle
	case "$2" in
		*"$3"*) pass "$1" ;;
		*) fail_test "$1 (missing [$3])" ;;
	esac
}

assert_not_contains() { # description haystack needle
	case "$2" in
		*"$3"*) fail_test "$1 (found [$3])" ;;
		*) pass "$1" ;;
	esac
}

assert_file_exists() { # description path
	if [ -f "$2" ]; then pass "$1"; else fail_test "$1 (missing: $2)"; fi
}

assert_file_absent() { # description path
	if [ -e "$2" ]; then fail_test "$1 (exists: $2)"; else pass "$1"; fi
}

assert_executable() { # description path
	if [ -x "$2" ]; then pass "$1"; else fail_test "$1 (not executable: $2)"; fi
}

assert_mode() { # description path expected (octal, e.g. 644)
	if [ ! -e "$2" ]; then
		fail_test "$1 (missing: $2)"
		return
	fi
	assert_eq "$1" "$3" "$(stat -c '%a' "$2")"
}

assert_content_eq() { # description path expected
	if [ ! -f "$2" ]; then
		fail_test "$1 (missing: $2)"
		return
	fi
	assert_eq "$1" "$3" "$(cat "$2")"
}

assert_no_temp_dirs() { # description install_dir
	found=$(find "$2" -maxdepth 1 -name '.spirits-tmp-*' 2>/dev/null | head -n 1)
	if [ -n "$found" ]; then fail_test "$1 (found: $found)"; else pass "$1"; fi
}

# --- Fixtures -------------------------------------------------------------------------------

# One release object in the GitHub pretty-printed shape (2-space object indent, 4-space fields).
release_object() { # tag draft prerelease
	printf '  {\n'
	printf '    "url": "https://api.github.com/repos/betiz0/spirits/releases/1",\n'
	printf '    "assets_url": "https://api.github.com/repos/betiz0/spirits/releases/1/assets",\n'
	printf '    "upload_url": "https://uploads.github.com/repos/betiz0/spirits/releases/1/assets{?name,label}",\n'
	printf '    "html_url": "https://github.com/betiz0/spirits/releases/tag/%s",\n' "$1"
	printf '    "id": 1,\n'
	printf '    "node_id": "RE_1",\n'
	printf '    "tag_name": "%s",\n' "$1"
	printf '    "target_commitish": "main",\n'
	printf '    "name": "%s",\n' "$1"
	printf '    "draft": %s,\n' "$2"
	printf '    "immutable": false,\n'
	printf '    "prerelease": %s,\n' "$3"
	printf '    "created_at": "2026-10-08T00:00:00Z",\n'
	printf '    "published_at": "2026-10-08T00:00:00Z",\n'
	printf '    "assets": []\n'
	printf '  }'
}

# Read "tag draft prerelease" lines on stdin and write the releases JSON newest-first.
write_releases() {
	output="$SERVER_ROOT/repos/betiz0/spirits/releases"
	{
		printf '[\n'
		first=1
		while read -r tag draft prerelease; do
			[ -n "$tag" ] || continue
			if [ "$first" = 1 ]; then
				first=0
			else
				printf ',\n'
			fi
			release_object "$tag" "$draft" "$prerelease"
		done
		printf '\n]\n'
	} >"$output"
}

# The help a launcher prints when it knows nothing about OpenSpec. A case that wants the automatic step
# sets FAKE_SPIRITS_HELP to a help text carrying the dynamic-fetch marker; one that models an older
# launcher leaves it alone.
DEFAULT_HELP="spirits - a coding agent that runs on a pinned official Pi host"

# The installed binary has to be runnable, because install.sh runs it for the managed step:
# `--version` for the re-run check and `managed-pi install` for the managed set. The manifest URL it
# was handed is appended to FAKE_MANAGED_INSTALL_LOG so a case can assert the installer pinned this
# release exactly once per run, and FAKE_MANAGED_INSTALL_RC makes that step fail. A called
# `openspec install` is appended to FAKE_OPENSPEC_INSTALL_LOG (a failed fetch counts), and
# FAKE_OPENSPEC_FAIL makes it fail. The `content` argument is kept as a comment line
# so a case can still tell which release's artifact landed in the install directory.
fake_binary_script() { # version content
	cat <<EOF
#!/bin/sh
# $2
case "\${1:-}" in
  --version|-v) echo "spirits $1 (fake)"; exit 0 ;;
  --help|-h) printf '%s\\n' "\${FAKE_SPIRITS_HELP:-$DEFAULT_HELP}"; exit 0 ;;
  openspec)
    case "\${2:-}" in
      install)
        printf 'openspec install\\n' >> "\${FAKE_OPENSPEC_INSTALL_LOG:-/dev/null}"
        if [ "\${FAKE_OPENSPEC_FAIL:-}" = 1 ]; then
          echo 'spirits: OpenSpec was not installed. Checksum mismatch.' >&2
          exit 1
        fi
        mkdir -p "\$HOME/.spirits/bin"
        printf '#!/bin/sh\\necho openspec\\n' > "\$HOME/.spirits/bin/openspec"
        chmod 755 "\$HOME/.spirits/bin/openspec"
        echo "spirits: OpenSpec was placed at \$HOME/.spirits/bin/openspec."
        exit 0 ;;
      *)
        echo 'Usage: spirits openspec install' >&2
        exit 1 ;;
    esac ;;
  managed-pi)
    printf '%s\n' "\${SPIRITS_MANAGED_PI_MANIFEST_URL:-}" >>"\${FAKE_MANAGED_INSTALL_LOG:-/dev/null}"
    mkdir -p "\$HOME/.spirits/managed-pi/releases/fake"
    rm -f "\$HOME/.spirits/managed-pi/current"
    ln -s releases/fake "\$HOME/.spirits/managed-pi/current"
    exit "\${FAKE_MANAGED_INSTALL_RC:-0}" ;;
esac
echo "spirits $1 (fake)"
EOF
}

# A generated-script release has the same identifying header as the real build.
# Its managed-pi branch is deliberately unusable: the installer must use the
# separate Bootstrap helper instead of delegating to this entry.
fake_script_entry() { # version content
	cat <<EOF
#!/bin/sh
# Generated by scripts/build-binaries.ts. Do not edit.
# $2
SPIRITS_RELEASE_VERSION='$1'
SPIRITS_BOOTSTRAP_ARTIFACT='spirits-bootstrap-linux-x64'
case "\${1:-}" in
  --version|-v) echo "spirits $1 (script fake)"; exit 0 ;;
  --help|-h) printf '%s\\n' "\${FAKE_SPIRITS_HELP:-$DEFAULT_HELP}"; exit 0 ;;
  managed-pi)
    echo "script entry must not run managed-pi install" >&2
    exit 97 ;;
esac
echo "spirits $1 (script fake)"
EOF
}

# The temporary Bootstrap fixture records the operation and manifest URL. A
# requested failure exits before creating or changing the managed set.
fake_bootstrap_script() { # version
	cat <<EOF
#!/bin/sh
printf '%s\\n' "\$*" >"\${FAKE_BOOTSTRAP_LOG:-/dev/null}"
printf '%s\\n' "\${SPIRITS_MANAGED_PI_MANIFEST_URL:-}" >"\${FAKE_BOOTSTRAP_MANIFEST_LOG:-/dev/null}"
if [ "\${FAKE_BOOTSTRAP_RC:-0}" -ne 0 ]; then
  exit "\${FAKE_BOOTSTRAP_RC:-0}"
fi
mkdir -p "\$HOME/.spirits/managed-pi/releases/fake"
rm -f "\$HOME/.spirits/managed-pi/current"
ln -s releases/fake "\$HOME/.spirits/managed-pi/current"
exit 0
EOF
}

make_release() { # version content
	dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v$1"
	mkdir -p "$dir"
	fake_binary_script "$1" "$2" >"$dir/spirits-linux-x64"
	chmod 755 "$dir/spirits-linux-x64"
	(cd "$dir" && sha256sum spirits-linux-x64 >spirits-linux-x64.sha256)
}

make_bootstrap_release() { # version content
	dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v$1"
	mkdir -p "$dir"
	fake_script_entry "$1" "$2" >"$dir/spirits-linux-x64"
	chmod 755 "$dir/spirits-linux-x64"
	(cd "$dir" && sha256sum spirits-linux-x64 >spirits-linux-x64.sha256)
	fake_bootstrap_script "$1" >"$dir/spirits-bootstrap-linux-x64"
	chmod 755 "$dir/spirits-bootstrap-linux-x64"
	(cd "$dir" && sha256sum spirits-bootstrap-linux-x64 >spirits-bootstrap-linux-x64.sha256)
}

# A release that also attaches the assets the pre-managed self-update used to fetch. The installer
# must never request them.
attach_compat_assets() { # version
	dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v$1"
	printf '{"name":"dark","version":"%s"}\n' "$1" >"$dir/dark.json"
	printf '{"name":"light","version":"%s"}\n' "$1" >"$dir/light.json"
	(cd "$dir" && sha256sum dark.json >dark.json.sha256 && sha256sum light.json >light.json.sha256)
}

make_broken_release() { # version content (checksum does not match)
	dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v$1"
	mkdir -p "$dir"
	printf '%s\n' "$2" >"$dir/spirits-linux-x64"
	printf '0000000000000000000000000000000000000000000000000000000000000000  spirits-linux-x64\n' \
		>"$dir/spirits-linux-x64.sha256"
}

# Fake `uname` reporting Darwin for the unsupported-platform case.
cat >"$DARWIN_STUB_DIR/uname" <<'EOF'
#!/bin/sh
case "$1" in
	-m) echo "x86_64" ;;
	*) echo "Darwin" ;;
esac
EOF
chmod +x "$DARWIN_STUB_DIR/uname"

# Fake `bun` used for the success-message case.
cat >"$STUB_DIR/bun" <<'EOF'
#!/bin/sh
echo "9.9.9-test"
EOF
chmod +x "$STUB_DIR/bun"

# Minimal PATH for cases that must not see curl/sha256sum: `sh`, a Linux `uname` stub, and the `setsid` the
# run helpers use. The stubbed checks are only the ones a case models as missing.
MIN_PATH_DIR="$TEST_ROOT/stub-min-path"
mkdir -p "$MIN_PATH_DIR"
ln -s /bin/sh "$MIN_PATH_DIR/sh"
ln -s "$(command -v setsid)" "$MIN_PATH_DIR/setsid"
cat >"$MIN_PATH_DIR/uname" <<'EOF'
#!/bin/sh
case "$1" in
	-m) echo "x86_64" ;;
	*) echo "Linux" ;;
esac
EOF
chmod +x "$MIN_PATH_DIR/uname"

# --- Fixture server -------------------------------------------------------------------------

# The server logs one line per request with its path, which case 16 reads to prove the installer never
# asked for an attached theme asset.
PORT=$(bun "$SCRIPT_DIR/free-port.ts")
bun "$SCRIPT_DIR/serve-static.ts" --port "$PORT" --dir "$SERVER_ROOT" >"$TEST_ROOT/server.log" 2>&1 &
SERVER_PID=$!
BASE_URL="http://127.0.0.1:$PORT"

cleanup() {
	kill "$SERVER_PID" 2>/dev/null || true
	if [ -n "${STALL_PID:-}" ]; then kill "$STALL_PID" 2>/dev/null || true; fi
	rm -rf "$TEST_ROOT"
}
trap cleanup EXIT

i=0
while [ "$i" -lt 50 ]; do
	if curl -fsS "$BASE_URL/repos/betiz0/spirits/releases" >/dev/null 2>&1; then
		break
	fi
	i=$((i + 1))
	sleep 0.1
done

# --- Run helper -----------------------------------------------------------------------------

RUN_OUT="$WORK/out"
RUN_ERR="$WORK/err"
RUN_RC=0

# FAKE_MANAGED_INSTALL_LOG / FAKE_MANAGED_INSTALL_RC and FAKE_OPENSPEC_INSTALL_LOG /
# FAKE_OPENSPEC_FAIL are read by the fake installed binary, which install.sh runs for the managed step
# and the automatic OpenSpec step. `setsid` leaves every run with no controlling terminal: the automatic
# step fetches there too, and asks nothing.
run_install() { # home version path
	: >"$RUN_OUT"
	: >"$RUN_ERR"
	RUN_RC=0
	HOME="$1" VERSION="$2" SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" PATH="$3" \
		FAKE_MANAGED_INSTALL_LOG="${FAKE_MANAGED_INSTALL_LOG:-}" FAKE_MANAGED_INSTALL_RC="${FAKE_MANAGED_INSTALL_RC:-0}" \
		FAKE_BOOTSTRAP_LOG="${FAKE_BOOTSTRAP_LOG:-}" FAKE_BOOTSTRAP_MANIFEST_LOG="${FAKE_BOOTSTRAP_MANIFEST_LOG:-}" \
		FAKE_BOOTSTRAP_RC="${FAKE_BOOTSTRAP_RC:-0}" \
		FAKE_SPIRITS_HELP="${FAKE_SPIRITS_HELP:-}" FAKE_OPENSPEC_FAIL="${FAKE_OPENSPEC_FAIL:-}" \
		FAKE_OPENSPEC_INSTALL_LOG="${FAKE_OPENSPEC_INSTALL_LOG:-}" \
		setsid sh "$INSTALL_SH" </dev/null >"$RUN_OUT" 2>"$RUN_ERR" || RUN_RC=$?
}

# The server log's length at a point in time, and how many lines logged after it name a pattern. Cases
# use the pair to count the requests one installer run made: the executable asset must be asked for
# exactly once even when the OpenSpec fetch failed.
log_snapshot() {
	wc -l <"$TEST_ROOT/server.log"
}
count_new_log() { # snapshot pattern
	tail -n "+$(($1 + 1))" "$TEST_ROOT/server.log" | grep -c "$2" || true
}

run_uninstall() { # home path
	: >"$RUN_OUT"
	: >"$RUN_ERR"
	RUN_RC=0
	HOME="$1" PATH="$2" sh "$INSTALL_SH" --uninstall >"$RUN_OUT" 2>"$RUN_ERR" || RUN_RC=$?
}

# --- Cases ----------------------------------------------------------------------------------

write_releases <<'EOF'
spirits-v0.1.0 false false
EOF

# 1. Unsupported platform: exit 1, error on stderr, nothing installed.
home="$WORK/home-platform"
mkdir -p "$home"
run_install "$home" "" "$DARWIN_STUB_DIR:$PATH"
assert_eq "unsupported platform exits 1" "1" "$RUN_RC"
assert_contains "unsupported platform reports Linux x86_64" "$(cat "$RUN_ERR")" "Linux x86_64"
assert_not_contains "unsupported platform error not on stdout" "$(cat "$RUN_OUT")" "Error:"
assert_file_absent "unsupported platform installs nothing" "$home/.spirits/bin/spirits"

# 1b. Unsupported platform wins over missing helper commands (check_platform runs first).
home="$WORK/home-platform-order"
mkdir -p "$home"
run_install "$home" "" "$DARWIN_STUB_DIR:$MIN_PATH_DIR"
assert_eq "platform check runs before helper checks" "1" "$RUN_RC"
assert_contains "platform check still reports Linux x86_64" "$(cat "$RUN_ERR")" "Linux x86_64"
assert_not_contains "platform check does not report sha256sum" "$(cat "$RUN_ERR")" "sha256sum"
assert_file_absent "platform check with missing helpers installs nothing" "$home/.spirits/bin/spirits"

# 2. VERSION install: downloads the tagged artifact, installs with the exec bit, reports Bun.
make_release 0.1.0 "fake spirits 0.1.0"
home="$WORK/home-version"
mkdir -p "$home"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "VERSION install exits 0" "0" "$RUN_RC"
assert_file_exists "VERSION install places the binary" "$home/.spirits/bin/spirits"
assert_executable "VERSION install sets the exec bit" "$home/.spirits/bin/spirits"
assert_contains "VERSION install downloads spirits-v0.1.0" "$(cat "$home/.spirits/bin/spirits")" "fake spirits 0.1.0"
assert_file_absent "a fresh install creates no theme directory" "$home/.spirits/bin/theme"
assert_contains "VERSION install shows the start command" "$(cat "$RUN_OUT")" "spirits"
assert_contains "VERSION install shows the PATH bun version" "$(cat "$RUN_OUT")" "9.9.9-test"

# 3. Checksum mismatch: exit 1, existing install untouched, no temp directory left.
make_broken_release 0.9.9 "broken spirits 0.9.9"
home="$WORK/home-broken"
mkdir -p "$home/.spirits/bin"
printf 'existing install\n' >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"
run_install "$home" "0.9.9" "$STUB_DIR:$PATH"
assert_eq "checksum mismatch exits 1" "1" "$RUN_RC"
assert_contains "checksum mismatch reports verification" "$(cat "$RUN_ERR")" "Checksum"
assert_not_contains "checksum mismatch error not on stdout" "$(cat "$RUN_OUT")" "Error:"
assert_content_eq "checksum mismatch keeps the existing install" "$home/.spirits/bin/spirits" "existing install"
assert_no_temp_dirs "checksum mismatch leaves no temp directory" "$home/.spirits/bin"

# 4. latest: pi `v*`, draft, and prerelease are ignored; first stable `spirits-v*` wins.
make_release 0.2.0 "fake spirits 0.2.0"
make_release 0.3.0-rc.1 "fake spirits 0.3.0-rc.1"
write_releases <<'EOF'
v9.9.9 false false
spirits-v0.4.0 true false
spirits-v0.3.0-rc.1 false true
spirits-v0.2.0 false false
spirits-v0.1.0 false false
EOF
home="$WORK/home-latest"
mkdir -p "$home"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "latest install exits 0" "0" "$RUN_RC"
assert_contains "latest picks the first stable spirits-v* release" "$(cat "$home/.spirits/bin/spirits")" "fake spirits 0.2.0"

# 5. No stable spirits release: exit 1, nothing installed.
write_releases <<'EOF'
v9.9.9 false false
spirits-v0.4.0 true false
spirits-v0.3.0-rc.1 false true
EOF
home="$WORK/home-none"
mkdir -p "$home/.spirits/bin"
printf 'existing install\n' >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "no spirits release exits 1" "1" "$RUN_RC"
assert_contains "no spirits release reports the failure" "$(cat "$RUN_ERR")" "No stable spirits"
assert_content_eq "no spirits release keeps the existing install" "$home/.spirits/bin/spirits" "existing install"

# 6. Re-run the same version, then a different version.
home="$WORK/home-version"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "re-running the same version exits 0" "0" "$RUN_RC"
assert_executable "re-running the same version keeps the exec bit" "$home/.spirits/bin/spirits"
run_install "$home" "0.2.0" "$STUB_DIR:$PATH"
assert_eq "re-running a different version exits 0" "0" "$RUN_RC"
assert_contains "re-running a different version replaces the binary" "$(cat "$home/.spirits/bin/spirits")" "fake spirits 0.2.0"
assert_executable "re-running a different version keeps the exec bit" "$home/.spirits/bin/spirits"

# 6b. Assets an older release left in the install directory are left alone.
write_releases <<'EOF'
spirits-v0.2.0 false false
spirits-v0.1.0 false false
EOF
printf 'left behind by an old release\n' >"$home/.spirits/bin/dark.json"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "same-version run with leftovers exits 0" "0" "$RUN_RC"
assert_content_eq "the installer leaves an old leftover asset alone" "$home/.spirits/bin/dark.json" "left behind by an old release"

# 7. Success without bun on PATH: still exits 0 and points at Bun for extension dependencies.
NO_BUN_PATH="/usr/bin:/bin"
home="$WORK/home-nobun"
mkdir -p "$home"
if PATH="$NO_BUN_PATH" command -v bun >/dev/null 2>&1; then
	fail_test "bun-absent case (bun unexpectedly found in $NO_BUN_PATH)"
else
	run_install "$home" "0.1.0" "$NO_BUN_PATH"
	assert_eq "install without bun exits 0" "0" "$RUN_RC"
	assert_contains "install without bun mentions the separate Bun requirement" "$(cat "$RUN_OUT")" "Bun was not found"
fi

# 8. PATH guidance: the suggestion is printed and the shell rc is not touched.
home="$WORK/home-path"
mkdir -p "$home"
printf 'original rc\n' >"$home/.bashrc"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "PATH guidance install exits 0" "0" "$RUN_RC"
assert_contains "PATH guidance prints the export line" "$(cat "$RUN_OUT")" "export PATH="
assert_contains "PATH guidance names the install dir" "$(cat "$RUN_OUT")" "$home/.spirits/bin"
assert_content_eq "PATH guidance leaves the shell rc unchanged" "$home/.bashrc" "original rc"

# 9. Uninstall guidance: prints removal commands, changes nothing, needs no curl/sha256sum.
home="$WORK/home-uninstall"
mkdir -p "$home/.spirits/agent"
printf 'settings\n' >"$home/.spirits/agent/settings.json"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "uninstall setup install exits 0" "0" "$RUN_RC"
run_uninstall "$home" "$MIN_PATH_DIR"
assert_eq "uninstall exits 0" "0" "$RUN_RC"
assert_contains "uninstall names the binary path" "$(cat "$RUN_OUT")" "$home/.spirits/bin/spirits"
assert_contains "uninstall names the data directory" "$(cat "$RUN_OUT")" "$home/.spirits/agent"
assert_contains "uninstall names the managed Pi root" "$(cat "$RUN_OUT")" "$home/.spirits/managed-pi"
assert_contains "uninstall prints a remove command" "$(cat "$RUN_OUT")" "rm"
assert_file_exists "uninstall keeps the installed binary" "$home/.spirits/bin/spirits"
assert_content_eq "uninstall keeps the data directory" "$home/.spirits/agent/settings.json" "settings"

# 10. Uninstall without an installation: still exits 0 with guidance.
home="$WORK/home-uninstall-none"
mkdir -p "$home"
run_uninstall "$home" "$MIN_PATH_DIR"
assert_eq "uninstall without an install exits 0" "0" "$RUN_RC"
assert_contains "uninstall without an install still prints guidance" "$(cat "$RUN_OUT")" "$home/.spirits/agent"

# 11. Stale temp directory of an exited process is removed.
write_releases <<'EOF'
spirits-v0.1.0 false false
EOF
sh -c 'exit 0' &
dead_pid=$!
wait "$dead_pid" || true
home="$WORK/home-stale"
mkdir -p "$home/.spirits/bin/.spirits-tmp-$dead_pid"
printf 'leftover\n' >"$home/.spirits/bin/.spirits-tmp-$dead_pid/junk"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "stale temp cleanup install exits 0" "0" "$RUN_RC"
assert_file_absent "stale temp dir of an exited process is removed" "$home/.spirits/bin/.spirits-tmp-$dead_pid"

# 12. Temp directory of a running process is kept.
sleep 30 &
alive_pid=$!
home="$WORK/home-alive"
mkdir -p "$home/.spirits/bin/.spirits-tmp-$alive_pid"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "running temp dir install exits 0" "0" "$RUN_RC"
if [ -d "$home/.spirits/bin/.spirits-tmp-$alive_pid" ]; then
	pass "temp dir of a running process is kept"
else
	fail_test "temp dir of a running process is kept (missing)"
fi
kill "$alive_pid" 2>/dev/null || true
wait "$alive_pid" 2>/dev/null || true

# 13. --uninstall does not clean stale temp directories.
home="$WORK/home-uninstall-stale"
mkdir -p "$home/.spirits/bin/.spirits-tmp-999999"
run_uninstall "$home" "$PATH"
assert_eq "uninstall with stale temp dir exits 0" "0" "$RUN_RC"
if [ -d "$home/.spirits/bin/.spirits-tmp-999999" ]; then
	pass "uninstall leaves stale temp dirs alone"
else
	fail_test "uninstall leaves stale temp dirs alone (removed)"
fi

# 14. SIGINT during the download keeps the existing install and removes the temp directory.
STALL_DIR="$TEST_ROOT/stall"
mkdir -p "$STALL_DIR"
cat >"$STALL_DIR/server.ts" <<'TSEOF'
// The three answers of the SIGINT fixture, on the loopback:
//   - a checksum that verifies anything (all zeros, so the installer's own check is what stops it)
//   - a releases list naming one release, for the readiness poll and for the version resolution
//   - everything else: a 1 MB response that sends its first bytes and then goes silent for a minute,
//     which is where the installer is sitting when the case sends SIGINT
import { createServer } from "node:http";

const port = Number(process.argv[2]);

createServer((request, response) => {
	const path = request.url ?? "";
	if (path.endsWith(".sha256")) {
		const body = `${"0".repeat(64)}  spirits-linux-x64\n`;
		response.writeHead(200, { "Content-Length": String(Buffer.byteLength(body)) });
		response.end(body);
		return;
	}
	if (path.startsWith("/repos/")) {
		const body = JSON.stringify([{ tag_name: "spirits-v0.5.0", draft: false, prerelease: false }]);
		response.writeHead(200, { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) });
		response.end(body);
		return;
	}
	response.writeHead(200, { "Content-Length": "1000000" });
	response.write("start");
	// The held connection must not keep the process alive past its purpose, and must not block the
	// other two answers while it waits.
	setTimeout(() => response.destroy(), 60_000).unref();
}).listen(port, "127.0.0.1");
TSEOF
STALL_PORT=$(bun "$SCRIPT_DIR/free-port.ts")
bun "$STALL_DIR/server.ts" "$STALL_PORT" >"$STALL_DIR/server.log" 2>&1 &
STALL_PID=$!
STALL_BASE="http://127.0.0.1:$STALL_PORT"
i=0
while [ "$i" -lt 50 ]; do
	if curl -fsS "$STALL_BASE/repos/betiz0/spirits/releases" >/dev/null 2>&1; then
		break
	fi
	i=$((i + 1))
	sleep 0.1
done

home="$WORK/home-signal"
mkdir -p "$home/.spirits/bin"
printf 'existing install\n' >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"

HOME="$home" VERSION="" SPIRITS_API_BASE_URL="$STALL_BASE" SPIRITS_RELEASE_BASE_URL="$STALL_BASE" \
	setsid sh "$INSTALL_SH" >"$WORK/signal.out" 2>"$WORK/signal.err" </dev/null &
signal_pid=$!

i=0
while [ "$i" -lt 100 ]; do
	if [ -d "$home/.spirits/bin/.spirits-tmp-$signal_pid" ]; then
		break
	fi
	i=$((i + 1))
	sleep 0.1
done

kill -INT "-$signal_pid" 2>/dev/null || true
signal_rc=0
wait "$signal_pid" || signal_rc=$?
if [ "$signal_rc" -ne 0 ]; then
	pass "SIGINT during the download exits non-zero"
else
	fail_test "SIGINT during the download exits non-zero (got 0)"
fi
assert_content_eq "SIGINT keeps the existing install" "$home/.spirits/bin/spirits" "existing install"
assert_no_temp_dirs "SIGINT leaves no temporary directory" "$home/.spirits/bin"

# 15. Latest resolution skips a same-version install without downloading.
write_releases <<'EOF'
spirits-v0.1.0 false false
EOF
TAG_PREFIX="spirits-v"
make_script_release() { # version
	dir="$SERVER_ROOT/betiz0/spirits/releases/download/"$TAG_PREFIX"$1"
	mkdir -p "$dir"
	printf '#!/bin/sh\necho "spirits %s (fake)"\n' "$1" >"$dir/spirits-linux-x64"
	chmod 755 "$dir/spirits-linux-x64"
	(cd "$dir" && sha256sum spirits-linux-x64 >spirits-linux-x64.sha256)
}
make_script_release 0.1.0
home="$WORK/home-uptodate"
mkdir -p "$home"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "up-to-date setup exits 0" "0" "$RUN_RC"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "same-version latest run exits 0" "0" "$RUN_RC"
assert_contains "same-version latest run reports up to date" "$(cat "$RUN_OUT")" "already up to date"
make_broken_release 0.1.0 "tampered"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "same-version latest run skips the download" "0" "$RUN_RC"
assert_contains "same-version latest run keeps the binary" "$("$home/.spirits/bin/spirits" --version)" "0.1.0"

# 16. VERSION re-places even when the version matches.
mkdir -p "$SERVER_ROOT/betiz0/spirits/releases/download/"$TAG_PREFIX"0.1.0"
printf '#!/bin/sh\necho "spirits 0.1.0 (repaired)"\n' \
	>"$SERVER_ROOT/betiz0/spirits/releases/download/"$TAG_PREFIX"0.1.0/spirits-linux-x64"
chmod 755 "$SERVER_ROOT/betiz0/spirits/releases/download/"$TAG_PREFIX"0.1.0/spirits-linux-x64"
(cd "$SERVER_ROOT/betiz0/spirits/releases/download/"$TAG_PREFIX"0.1.0" && sha256sum spirits-linux-x64 >spirits-linux-x64.sha256)
mkdir -p "$home/.spirits/bin/theme"
printf 'old dark\n' >"$home/.spirits/bin/theme/dark.json"
printf 'old light\n' >"$home/.spirits/bin/theme/light.json"
run_install "$home" "0.1.0" "$STUB_DIR:$PATH"
assert_eq "VERSION same-version run exits 0" "0" "$RUN_RC"
assert_contains "VERSION same-version run re-places the binary" "$("$home/.spirits/bin/spirits" --version)" "repaired"
assert_content_eq "VERSION re-place keeps the old theme directory content" "$home/.spirits/bin/theme/dark.json" "old dark"
assert_content_eq "VERSION re-place keeps the old theme directory content (light)" "$home/.spirits/bin/theme/light.json" "old light"
assert_contains "VERSION same-version run reports the transition" "$(cat "$RUN_OUT")" "0.1.0 -> 0.1.0"

# 17. A different latest version replaces the installed binary.
write_releases <<'EOF'
spirits-v0.2.0 false false
spirits-v0.1.0 false false
EOF
make_script_release 0.2.0
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "different latest version exits 0" "0" "$RUN_RC"
assert_contains "different latest version reports the transition" "$(cat "$RUN_OUT")" "0.1.0 -> 0.2.0"
assert_contains "different latest version replaces the binary" "$("$home/.spirits/bin/spirits" --version)" "0.2.0"

# 18. A newer installed prerelease is replaced by the latest stable.
write_releases <<'EOF'
spirits-v0.1.0 false false
EOF
home="$WORK/home-prerelease"
mkdir -p "$home/.spirits/bin"
printf '#!/bin/sh\necho "spirits 0.4.0-rc.1 (fake)"\n' >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "prerelease replacement exits 0" "0" "$RUN_RC"
assert_contains "prerelease replacement reports the transition" "$(cat "$RUN_OUT")" "0.4.0-rc.1 -> 0.1.0"
assert_contains "prerelease replacement installs the stable version" "$("$home/.spirits/bin/spirits" --version)" "0.1.0"

# 19. A failing --version falls through to the download.
home="$WORK/home-versionfail"
mkdir -p "$home/.spirits/bin"
printf '#!/bin/sh\nexit 1\n' >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"
run_install "$home" "" "$STUB_DIR:$PATH"
assert_eq "unreadable --version exits 0" "0" "$RUN_RC"
assert_not_contains "unreadable --version shows no transition" "$(cat "$RUN_OUT")" " -> "
assert_contains "unreadable --version installs the latest" "$("$home/.spirits/bin/spirits" --version)" "0.1.0"

# 20. A release that still attaches the old self-update assets: the installer never asks for them,
#     and never creates the directory the old releases placed there.
make_release 0.9.0 "fake spirits 0.9.0"
attach_compat_assets 0.9.0
write_releases <<'EOF'
spirits-v0.9.0 false false
EOF
home="$WORK/home-attached-assets"
mkdir -p "$home"
run_install "$home" "0.9.0" "$STUB_DIR:$PATH"
assert_eq "install with the attached assets exits 0" "0" "$RUN_RC"
assert_file_absent "the installer creates no theme directory" "$home/.spirits/bin/theme"
assert_not_contains "the installer never requests the attached assets" "$(cat "$TEST_ROOT/server.log")" "dark.json"
assert_no_temp_dirs "install with the attached assets leaves no temp directory" "$home/.spirits/bin"
# 21. The managed step runs the installed binary with this release's manifest pinned.
make_release 0.8.0 "fake spirits 0.8.0"
write_releases <<'EOF'
spirits-v0.8.0 false false
spirits-v0.1.0 false false
EOF
home="$WORK/home-managed"
mkdir -p "$home"
FAKE_MANAGED_INSTALL_LOG="$WORK/managed-080.log"
run_install "$home" "0.8.0" "$STUB_DIR:$PATH"
FAKE_MANAGED_INSTALL_LOG=""
assert_eq "managed install exits 0" "0" "$RUN_RC"
assert_contains "managed install pins this release's manifest" "$(cat "$WORK/managed-080.log")" \
	"/betiz0/spirits/releases/download/spirits-v0.8.0/spirits-managed-pi-manifest.json"
assert_eq "managed install selects a set" "present" "$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"
assert_contains "managed install reports the managed root" "$(cat "$RUN_OUT")" "$home/.spirits/managed-pi"

# 22. A failing managed install exits non-zero, keeps the placed binary, and shows the way back.
make_release 0.8.1 "fake spirits 0.8.1"
write_releases <<'EOF'
spirits-v0.8.1 false false
EOF
home="$WORK/home-managed-fail"
mkdir -p "$home"
FAKE_MANAGED_INSTALL_RC=1
run_install "$home" "0.8.1" "$STUB_DIR:$PATH"
FAKE_MANAGED_INSTALL_RC=0
assert_eq "failed managed install exits 1" "1" "$RUN_RC"
assert_contains "failed managed install shows the repair command" "$(cat "$RUN_ERR")" "spirits managed-pi repair"
assert_contains "failed managed install shows the rollback" "$(cat "$RUN_ERR")" "move $home/.spirits/bin aside"
assert_contains "failed managed install names the rollback tag" "$(cat "$RUN_ERR")" "spirits-fork-final"
assert_contains "failed managed install points at the steps" "$(cat "$RUN_ERR")" "docs/spirits-host-upgrade.md"
assert_not_contains "failed managed install shows no removed route" "$(cat "$RUN_ERR")" "SPIRITS_ROUTE"
assert_executable "failed managed install keeps the binary" "$home/.spirits/bin/spirits"
assert_no_temp_dirs "failed managed install leaves no temp directory" "$home/.spirits/bin"

# 23. A same-version run installs the managed set when it is missing.
write_releases <<'EOF'
spirits-v0.8.0 false false
EOF
home="$WORK/home-managed-missing"
mkdir -p "$home"
run_install "$home" "0.8.0" "$STUB_DIR:$PATH"
assert_eq "managed setup install exits 0" "0" "$RUN_RC"
rm -rf "$home/.spirits/managed-pi"
FAKE_MANAGED_INSTALL_LOG="$WORK/managed-missing.log"
run_install "$home" "" "$STUB_DIR:$PATH"
FAKE_MANAGED_INSTALL_LOG=""
assert_eq "same-version run with a missing managed set exits 0" "0" "$RUN_RC"
assert_contains "same-version run still reports up to date" "$(cat "$RUN_OUT")" "already up to date"
assert_eq "same-version run installs the missing managed set" "present" \
	"$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"
assert_contains "same-version managed install pins the same release" "$(cat "$WORK/managed-missing.log")" \
	"/betiz0/spirits/releases/download/spirits-v0.8.0/spirits-managed-pi-manifest.json"

# 24. A generated-script release uses a verified temporary Bootstrap helper, even
# without a Bun on PATH. The helper is removed with the rest of the temporary directory.
make_bootstrap_release 0.10.0 "new script form"
write_releases <<'EOF'
spirits-v0.10.0 false false
EOF
home="$WORK/home-bootstrap"
mkdir -p "$home"
FAKE_BOOTSTRAP_LOG="$WORK/bootstrap-100.log"
FAKE_BOOTSTRAP_MANIFEST_LOG="$WORK/bootstrap-manifest-100.log"
run_install "$home" "0.10.0" "$NO_BUN_PATH"
FAKE_BOOTSTRAP_LOG=""
FAKE_BOOTSTRAP_MANIFEST_LOG=""
assert_eq "Bootstrap install without PATH Bun exits 0" "0" "$RUN_RC"
assert_content_eq "Bootstrap receives the explicit install operation" "$WORK/bootstrap-100.log" "prepare --install-current"
assert_contains "Bootstrap receives the resolved release manifest" "$(cat "$WORK/bootstrap-manifest-100.log")" \
	"/betiz0/spirits/releases/download/spirits-v0.10.0/spirits-managed-pi-manifest.json"
assert_eq "Bootstrap install selects a managed set" "present" \
	"$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"
assert_contains "Bootstrap install places the generated script entry" \
	"$(cat "$home/.spirits/bin/spirits")" "# Generated by scripts/build-binaries.ts. Do not edit."
assert_no_temp_dirs "Bootstrap install leaves no temporary directory" "$home/.spirits/bin"

# The same-version path reads the script's embedded version without launching it,
# then uses the helper again when the managed set is missing.
rm -rf "$home/.spirits/managed-pi"
FAKE_BOOTSTRAP_LOG="$WORK/bootstrap-missing.log"
run_install "$home" "" "$NO_BUN_PATH"
FAKE_BOOTSTRAP_LOG=""
assert_eq "same-version Bootstrap install exits 0" "0" "$RUN_RC"
assert_contains "same-version Bootstrap run stays up to date" "$(cat "$RUN_OUT")" "already up to date"
assert_content_eq "same-version missing set uses Bootstrap explicit install" "$WORK/bootstrap-missing.log" "prepare --install-current"
assert_eq "same-version Bootstrap restores the managed set" "present" \
	"$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"
assert_no_temp_dirs "same-version Bootstrap leaves no temporary directory" "$home/.spirits/bin"

# 25. A helper checksum failure happens before placement and never falls back to
# the old compiled launcher path.
make_bootstrap_release 0.10.1 "bad helper checksum"
bootstrap_dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v0.10.1"
printf '%s  spirits-bootstrap-linux-x64\n' \
	"0000000000000000000000000000000000000000000000000000000000000000" \
	>"$bootstrap_dir/spirits-bootstrap-linux-x64.sha256"
home="$WORK/home-bootstrap-bad-checksum"
mkdir -p "$home/.spirits/bin"
fake_binary_script 0.9.0 "existing old launcher" >"$home/.spirits/bin/spirits"
chmod 755 "$home/.spirits/bin/spirits"
FAKE_MANAGED_INSTALL_LOG="$WORK/bootstrap-bad-checksum-old-path.log"
run_install "$home" "0.10.1" "$NO_BUN_PATH"
FAKE_MANAGED_INSTALL_LOG=""
assert_eq "Bootstrap checksum failure exits 1" "1" "$RUN_RC"
assert_contains "Bootstrap checksum failure reports verification" "$(cat "$RUN_ERR")" "Checksum"
assert_contains "Bootstrap checksum failure shows repair" "$(cat "$RUN_ERR")" "spirits managed-pi repair"
assert_contains "Bootstrap checksum failure keeps the old launcher" \
	"$(cat "$home/.spirits/bin/spirits")" "existing old launcher"
assert_file_absent "Bootstrap checksum failure does not use the old managed path" \
	"$WORK/bootstrap-bad-checksum-old-path.log"
assert_file_absent "Bootstrap checksum failure creates no managed set" "$home/.spirits/managed-pi/current"
assert_no_temp_dirs "Bootstrap checksum failure leaves no temporary directory" "$home/.spirits/bin"

# 26. A helper execution failure happens after the verified shell placement. The
# entry remains, while the existing repair and rollback guidance is preserved.
make_bootstrap_release 0.10.2 "helper execution failure"
home="$WORK/home-bootstrap-failure"
mkdir -p "$home"
FAKE_BOOTSTRAP_RC=1
run_install "$home" "0.10.2" "$NO_BUN_PATH"
FAKE_BOOTSTRAP_RC=0
assert_eq "Bootstrap execution failure exits 1" "1" "$RUN_RC"
assert_executable "Bootstrap execution failure keeps the shell entry" "$home/.spirits/bin/spirits"
assert_contains "Bootstrap execution failure shows repair" "$(cat "$RUN_ERR")" "spirits managed-pi repair"
assert_contains "Bootstrap execution failure shows rollback" "$(cat "$RUN_ERR")" "move $home/.spirits/bin aside"
assert_file_absent "Bootstrap execution failure creates no managed set" "$home/.spirits/managed-pi/current"
assert_no_temp_dirs "Bootstrap execution failure leaves no temporary directory" "$home/.spirits/bin"

# 26b. A missing helper asset fails before placement and never falls back to the old launcher.
make_bootstrap_release 0.10.3 "helper download failure"
bootstrap_dir="$SERVER_ROOT/betiz0/spirits/releases/download/spirits-v0.10.3"
rm "$bootstrap_dir/spirits-bootstrap-linux-x64"
home="$WORK/home-bootstrap-download-failure"
mkdir -p "$home"
run_install "$home" "0.10.3" "$NO_BUN_PATH"
assert_eq "Bootstrap download failure exits 1" "1" "$RUN_RC"
assert_contains "Bootstrap download failure reports the download" "$(cat "$RUN_ERR")" "Failed to download"
assert_file_absent "Bootstrap download failure keeps no new launcher" "$home/.spirits/bin/spirits"
assert_file_absent "Bootstrap download failure creates no managed set" "$home/.spirits/managed-pi/current"
assert_no_temp_dirs "Bootstrap download failure leaves no temporary directory" "$home/.spirits/bin"

# 27. An explicitly selected old release keeps its own verified executable path
# and does not require a Bootstrap asset.
make_release 0.8.14 "old compiled-form fixture"
home="$WORK/home-old-explicit"
mkdir -p "$home"
FAKE_MANAGED_INSTALL_LOG="$WORK/old-explicit.log"
run_install "$home" "0.8.14" "$NO_BUN_PATH"
FAKE_MANAGED_INSTALL_LOG=""
assert_eq "old explicit VERSION install exits 0" "0" "$RUN_RC"
assert_contains "old explicit VERSION uses its managed install" "$(cat "$WORK/old-explicit.log")" \
	"/betiz0/spirits/releases/download/spirits-v0.8.14/spirits-managed-pi-manifest.json"
assert_not_contains "old explicit VERSION does not request Bootstrap" \
	"$(cat "$TEST_ROOT/server.log")" "spirits-v0.8.14/spirits-bootstrap-linux-x64"
assert_eq "old explicit VERSION selects a managed set" "present" \
	"$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"

# 28. The automatic OpenSpec step. A launcher whose help carries the dynamic-fetch marker is called
# without a question, on a terminal or without one; every gate that fails asks nothing and keeps
# whatever the placement path holds. The fixture marker is the same display the real launcher's
# `--help` prints, and the suite pins both ends of that contract: the installer's grep string and the
# constant behind the real help line.
OPENSPEC_DYNAMIC_HELP_MARKER="latest stable OpenSpec"
OPENSPEC_HELP="$DEFAULT_HELP
  spirits openspec install                   fetch the latest stable OpenSpec CLI here"
# The help of a launcher that knows only the old `spirits openspec install` marker: the fixed-version
# fetch, with no dynamic release resolution.
OPENSPEC_STATIC_HELP="$DEFAULT_HELP
  spirits openspec install                    place the standalone OpenSpec CLI here"
# The content the fake launcher's successful fetch places: the stand-in for the selected version. The
# stand-in for a previously installed one too; both go through `printf` so the expectation carries a
# real newline like the placed file does.
OPENSPEC_PLACED_CONTENT=$(printf '#!/bin/sh\necho openspec')
OLDER_OPENSPEC=$(printf '#!/bin/sh\necho an older openspec')

assert_contains "the installer marker is the real launcher's help marker" \
	"$(cat "$SCRIPT_DIR/../packages/spirits/src/constants.ts")" \
	"OPENSPEC_DYNAMIC_HELP_MARKER = \"$OPENSPEC_DYNAMIC_HELP_MARKER\""
assert_contains "the fixture help carries the marker" "$OPENSPEC_HELP" "$OPENSPEC_DYNAMIC_HELP_MARKER"
assert_not_contains "the fixed-version fixture help does not carry the marker" "$OPENSPEC_STATIC_HELP" \
	"$OPENSPEC_DYNAMIC_HELP_MARKER"

# 28a. A fresh install on a run with no controlling terminal fetches: the subcommand is called exactly
# once and the CLI appears with the selected version's content.
make_release 0.6.0 "fake spirits 0.6.0"
write_releases <<'EOF'
spirits-v0.6.0 false false
EOF
home="$WORK/home-openspec-auto"
mkdir -p "$home"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-auto.log"
run_install "$home" "0.6.0" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
assert_eq "the automatic step exits 0" "0" "$RUN_RC"
assert_file_exists "the automatic step places the OpenSpec CLI" "$home/.spirits/bin/openspec"
assert_executable "the placed OpenSpec CLI is executable" "$home/.spirits/bin/openspec"
assert_content_eq "the automatic step places the selected version's content" \
	"$home/.spirits/bin/openspec" "$OPENSPEC_PLACED_CONTENT"
assert_eq "the automatic step calls the subcommand exactly once" "1" "$(wc -l <"$WORK/openspec-auto.log")"
assert_contains "the automatic step reports the placement" "$(cat "$RUN_ERR")" ".spirits/bin/openspec"
assert_not_contains "the automatic step asks nothing" "$(cat "$RUN_ERR")" "[y/N]"

# 28b. An executable existing CLI whose content differs from the selected version is replaced on a
# successful fetch.
home="$WORK/home-openspec-replace"
mkdir -p "$home/.spirits/bin"
printf '#!/bin/sh\necho an older openspec\n' >"$home/.spirits/bin/openspec"
chmod 755 "$home/.spirits/bin/openspec"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-replace.log"
run_install "$home" "0.6.0" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
assert_eq "a replacing fetch exits 0" "0" "$RUN_RC"
assert_content_eq "a successful fetch replaces the existing CLI with the selected version" \
	"$home/.spirits/bin/openspec" "$OPENSPEC_PLACED_CONTENT"
assert_eq "a replacing fetch calls the subcommand exactly once" "1" "$(wc -l <"$WORK/openspec-replace.log")"

# 28c. A failed fetch on the placement path: the reason is shown, the installer warns and still
# succeeds, the existing CLI keeps its content, and neither the executable placement nor the managed
# install is retried (each asked exactly once for this run).
make_release 0.6.2 "fake spirits 0.6.2"
write_releases <<'EOF'
spirits-v0.6.2 false false
EOF
home="$WORK/home-openspec-failed"
mkdir -p "$home/.spirits/bin"
printf '#!/bin/sh\necho an older openspec\n' >"$home/.spirits/bin/openspec"
chmod 755 "$home/.spirits/bin/openspec"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_FAIL=1
FAKE_MANAGED_INSTALL_LOG="$WORK/managed-failed-openspec.log"
log_at=$(log_snapshot)
run_install "$home" "0.6.2" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_FAIL=""
assert_eq "a failed OpenSpec fetch exits 0" "0" "$RUN_RC"
assert_content_eq "a failed fetch keeps the existing CLI's content" "$home/.spirits/bin/openspec" \
	"$OLDER_OPENSPEC"
assert_contains "a failed fetch reports its reason" "$(cat "$RUN_ERR")" "Checksum mismatch"
assert_contains "a failed fetch warns that the run continues" "$(cat "$RUN_ERR")" \
	"spirits and its managed set were left as they are"
assert_executable "a failed fetch keeps the spirits binary" "$home/.spirits/bin/spirits"
assert_eq "a failed fetch keeps the managed set" "present" \
	"$([ -e "$home/.spirits/managed-pi/current" ] && echo present || echo missing)"
assert_eq "a failed fetch does not re-request the executable asset" "1" \
	"$(count_new_log "$log_at" "spirits-v0.6.2/spirits-linux-x64 200")"
assert_eq "a failed fetch does not re-run the managed install" "1" \
	"$(wc -l <"$WORK/managed-failed-openspec.log")"
FAKE_MANAGED_INSTALL_LOG=""
FAKE_SPIRITS_HELP=""

# 28d. A failed fetch on the same-version path that places nothing at all: the run stays successful,
# places nothing, and the next run's binary still works.
home="$WORK/home-openspec-fail-uptodate"
mkdir -p "$home"
run_install "$home" "0.6.2" "$STUB_DIR:$PATH"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_FAIL=1
run_install "$home" "" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_FAIL=""
FAKE_SPIRITS_HELP=""
assert_eq "the up-to-date run with a failed fetch exits 0" "0" "$RUN_RC"
assert_contains "the up-to-date run still reports the version" "$(cat "$RUN_OUT")" "already up to date"
assert_contains "the up-to-date failed fetch reports its reason" "$(cat "$RUN_ERR")" "Checksum mismatch"
assert_file_absent "the up-to-date failed fetch places no OpenSpec CLI" "$home/.spirits/bin/openspec"
assert_executable "the up-to-date failed fetch keeps the binary" "$home/.spirits/bin/spirits"

# 28e. A launcher without the subcommand at all is never called, so nothing reaches the host either.
home="$WORK/home-openspec-oldlauncher"
mkdir -p "$home"
FAKE_SPIRITS_HELP="$DEFAULT_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-old.log"
run_install "$home" "0.6.0" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
FAKE_SPIRITS_HELP=""
assert_eq "an old launcher exits 0" "0" "$RUN_RC"
assert_file_absent "an old launcher places no OpenSpec CLI" "$home/.spirits/bin/openspec"
assert_file_absent "an old launcher's subcommand is never called" "$WORK/openspec-old.log"

# 28f. A launcher that carries only the old fixed-version marker: no fetch, and an existing executable
# CLI keeps its contents (spec 旧版の起動役では確認も取得もしない).
home="$WORK/home-openspec-static-marker"
mkdir -p "$home/.spirits/bin"
printf '#!/bin/sh\necho the fixed-version openspec\n' >"$home/.spirits/bin/openspec"
chmod 755 "$home/.spirits/bin/openspec"
FAKE_SPIRITS_HELP="$OPENSPEC_STATIC_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-static.log"
run_install "$home" "0.6.0" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
FAKE_SPIRITS_HELP=""
assert_eq "a fixed-version-marker launcher exits 0" "0" "$RUN_RC"
assert_file_absent "a fixed-version-marker launcher's subcommand is never called" "$WORK/openspec-static.log"
assert_content_eq "a fixed-version-marker launcher keeps the existing CLI's contents" \
	"$home/.spirits/bin/openspec" "$(printf '#!/bin/sh\necho the fixed-version openspec')"

# 28g. A regular file without an executable bit is kept without a request, whatever the help says.
not_exec_home="$WORK/home-openspec-not-exec"
mkdir -p "$not_exec_home/.spirits/bin"
printf 'a file that is not runnable\n' >"$not_exec_home/.spirits/bin/openspec"
chmod 644 "$not_exec_home/.spirits/bin/openspec"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-not-exec.log"
run_install "$not_exec_home" "0.6.2" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
FAKE_SPIRITS_HELP=""
assert_eq "a non-executable existing file install exits 0" "0" "$RUN_RC"
assert_file_absent "a non-executable existing file means zero fetch calls" "$WORK/openspec-not-exec.log"
assert_content_eq "a non-executable existing file keeps its contents" \
	"$not_exec_home/.spirits/bin/openspec" "a file that is not runnable"

# 28h. A link whose target is gone still holds the placement path: `test -e` cannot see it, and a
# placement would rename onto it and take whatever it points at along. Zero calls, link unchanged.
dangling_home="$WORK/home-openspec-dangling"
mkdir -p "$dangling_home/.spirits/bin"
ln -s "$dangling_home/nowhere/openspec" "$dangling_home/.spirits/bin/openspec"
FAKE_SPIRITS_HELP="$OPENSPEC_HELP"
FAKE_OPENSPEC_INSTALL_LOG="$WORK/openspec-dangling.log"
run_install "$dangling_home" "0.6.2" "$STUB_DIR:$PATH"
FAKE_OPENSPEC_INSTALL_LOG=""
FAKE_SPIRITS_HELP=""
assert_eq "a dangling link install exits 0" "0" "$RUN_RC"
assert_file_absent "a dangling link means zero fetch calls" "$WORK/openspec-dangling.log"
assert_eq "a dangling link keeps the path it points at" \
	"$(readlink "$dangling_home/.spirits/bin/openspec")" "$dangling_home/nowhere/openspec"

# 28i. Uninstall names the placed CLI only when it is there, and never the shared skills.
run_uninstall "$WORK/home-openspec-replace" "$MIN_PATH_DIR"
assert_contains "uninstall names the placed OpenSpec CLI" "$(cat "$RUN_OUT")" "To remove the OpenSpec CLI"
assert_not_contains "uninstall never names the shared skills" "$(cat "$RUN_OUT")" ".agents/skills"
run_uninstall "$WORK/home-openspec-oldlauncher" "$MIN_PATH_DIR"
assert_not_contains "uninstall without a placed CLI names no OpenSpec line" "$(cat "$RUN_OUT")" "To remove the OpenSpec CLI"

# --- Summary --------------------------------------------------------------------------------

printf '\n%s passed, %s failed\n' "$PASS_COUNT" "$FAIL_COUNT"
if [ "$FAIL_COUNT" -ne 0 ]; then
	exit 1
fi
