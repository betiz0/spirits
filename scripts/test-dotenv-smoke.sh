#!/usr/bin/env bash
#
# Regression smoke test for the generated spirits shell entry's environment isolation.
#
#   bash scripts/test-dotenv-smoke.sh <binary>
#
# The entry must ignore .env, .env.local, .env.<NODE_ENV>, and the project's
# bunfig.toml preload, while shell environment variables still reach the process.
# A local release fixture supplies the managed set and the migration-only helper;
# every launcher invocation uses an isolated HOME and agent directory.
#
# A probe extension writes process.env as JSON to a record file from the
# session_start event and exits.

set -euo pipefail

BINARY=${1:?usage: test-dotenv-smoke.sh <binary>}

[ -f "$BINARY" ] || {
	echo "Error: binary not found: $BINARY" >&2
	exit 1
}
BINARY=$(cd "$(dirname "$BINARY")" && pwd)/$(basename "$BINARY")
BINARY_DIR=$(dirname "$BINARY")
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
RELEASE_TAG=$(sed -n "s/^SPIRITS_RELEASE_TAG='\\(.*\\)'$/\\1/p" "$BINARY" | head -n 1)
if [ -z "$RELEASE_TAG" ]; then
	echo "Error: $BINARY is not a generated shell entry with release metadata" >&2
	exit 1
fi

WORK_DIR=$(mktemp -d)
SERVER_PID=""
cleanup() {
	if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi
	rm -rf "$WORK_DIR"
}
trap cleanup EXIT INT TERM

RELEASE_DIR="$WORK_DIR/server/betiz0/spirits/releases/download/$RELEASE_TAG"
mkdir -p "$RELEASE_DIR" "$WORK_DIR/home"
for name in \
	spirits-linux-x64 spirits-linux-x64.sha256 \
	spirits-managed-pi-manifest.json spirits-managed-pi-manifest.json.sha256 \
	spirits-managed-pi-extension.js spirits-managed-pi-extension.js.sha256 \
	pi-node-modules.tar.gz pi-node-modules.tar.gz.sha256 \
	bun.tgz bun.tgz.sha256 \
	spirits-bootstrap-linux-x64 spirits-bootstrap-linux-x64.sha256; do
	cp "$BINARY_DIR/$name" "$RELEASE_DIR/$name"
done
PORT=$(bun "$SCRIPT_DIR/free-port.ts")
bun "$SCRIPT_DIR/serve-static.ts" --port "$PORT" --dir "$WORK_DIR/server" >"$WORK_DIR/server.log" 2>&1 &
SERVER_PID=$!
BASE_URL="http://127.0.0.1:$PORT"
MANIFEST_URL="$BASE_URL/betiz0/spirits/releases/download/$RELEASE_TAG/spirits-managed-pi-manifest.json"
i=0
ready=0
while [ "$i" -lt 100 ]; do
	if curl -fsS "$MANIFEST_URL" >/dev/null 2>&1; then
		ready=1
		break
	fi
	i=$((i + 1))
	sleep 0.1
done
if [ "$ready" -ne 1 ]; then
	echo "Error: local release fixture did not start" >&2
	exit 1
fi

# Install the generated entry through the real installer into the isolated home. The installer
# verifies and runs the temporary Bootstrap helper; no PATH Bun, npm, registry, or caller agent
# directory is allowed to participate. setsid also keeps the optional OpenSpec prompt away.
install_home="$WORK_DIR/home"
install_version=${RELEASE_TAG#spirits-v}
if ! setsid env -i PATH="/usr/bin:/bin" HOME="$install_home" VERSION="$install_version" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	sh "$SCRIPT_DIR/install.sh" </dev/null >"$WORK_DIR/install.out" 2>"$WORK_DIR/install.err"; then
	echo "Error: installer could not place the generated entry" >&2
	tail -n 20 "$WORK_DIR/install.err" >&2
	exit 1
fi
BINARY="$install_home/.spirits/bin/spirits"

# assert_no_new_requests <label> <request-count-before>
assert_no_new_requests() {
	local label="$1" before="$2" after
	after=$(wc -l <"$WORK_DIR/server.log")
	if [ "$before" -ne "$after" ]; then
		echo "FAIL ($label): unexpected release request(s)" >&2
		tail -n 5 "$WORK_DIR/server.log" >&2
		exit 1
	fi
	echo "PASS ($label): no release request"
}

# (e) An offline self-update with no set refuses before helper acquisition or release resolution.
offline_home="$WORK_DIR/offline-home"
mkdir -p "$offline_home"
offline_before=$(wc -l <"$WORK_DIR/server.log")
offline_rc=0
env -i PATH="/usr/bin:/bin" HOME="$offline_home" PI_OFFLINE=1 \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" update >"$WORK_DIR/offline.out" 2>"$WORK_DIR/offline.err" || offline_rc=$?
if [ "$offline_rc" -eq 0 ] || ! grep -q "Unset PI_OFFLINE" "$WORK_DIR/offline.err"; then
	echo "FAIL (offline): expected the PI_OFFLINE refusal" >&2
	exit 1
fi
assert_no_new_requests offline "$offline_before"

# (e2) A self-update with no set and an unwritable install directory is refused before
# helper acquisition or release resolution, with the existing installer guidance.
unwritable_home="$WORK_DIR/unwritable-home"
mkdir -p "$unwritable_home/.spirits/bin"
chmod 500 "$unwritable_home/.spirits/bin"
unwritable_before=$(wc -l <"$WORK_DIR/server.log")
unwritable_rc=0
env -i PATH="/usr/bin:/bin" HOME="$unwritable_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" update >"$WORK_DIR/unwritable.out" 2>"$WORK_DIR/unwritable.err" || unwritable_rc=$?
chmod 700 "$unwritable_home/.spirits/bin"
if [ "$unwritable_rc" -eq 0 ] || ! grep -q "not writable" "$WORK_DIR/unwritable.err" || \
	! grep -q "Re-run the installer" "$WORK_DIR/unwritable.err"; then
	echo "FAIL (unwritable): expected the pre-bootstrap writable refusal" >&2
	exit 1
fi
assert_no_new_requests unwritable "$unwritable_before"

# (f) An update refusal form never enters missing-set preparation or helper acquisition.
refusal_before=$(wc -l <"$WORK_DIR/server.log")
refusal_rc=0
env -i PATH="/usr/bin:/bin" HOME="$offline_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" update --extensions >"$WORK_DIR/refusal.out" 2>"$WORK_DIR/refusal.err" || refusal_rc=$?
if [ "$refusal_rc" -eq 0 ] || ! grep -q "spirits managed-pi update" "$WORK_DIR/refusal.err"; then
	echo "FAIL (refusal): expected the update refusal" >&2
	exit 1
fi
assert_no_new_requests refusal "$refusal_before"

# (g) A leading separator stays a host launch, not an update or repair operation.
passthrough_before=$(wc -l <"$WORK_DIR/server.log")
passthrough_rc=0
env -i PATH="/usr/bin:/bin" HOME="$install_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" -- --version >"$WORK_DIR/passthrough.out" 2>"$WORK_DIR/passthrough.err" || passthrough_rc=$?
if [ "$passthrough_rc" -ne 0 ]; then
	echo "FAIL (passthrough): host --version did not run" >&2
	tail -n 5 "$WORK_DIR/passthrough.err" >&2
	exit 1
fi
assert_no_new_requests passthrough "$passthrough_before"

# (h) Extra arguments do not turn managed-pi repair into the helper's exact repair operation.
repair_before=$(wc -l <"$WORK_DIR/server.log")
repair_rc=0
env -i PATH="/usr/bin:/bin" HOME="$install_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" managed-pi repair extra >"$WORK_DIR/repair-extra.out" 2>"$WORK_DIR/repair-extra.err" || repair_rc=$?
if [ "$repair_rc" -eq 0 ] || ! grep -q "managed-pi repair takes no arguments" "$WORK_DIR/repair-extra.err"; then
	echo "FAIL (repair-extra): expected the argument refusal" >&2
	exit 1
fi
assert_no_new_requests repair-extra "$repair_before"

# (i) A current-form runtime alteration is refused locally, without helper download or JS/Pi.
corrupt_home="$WORK_DIR/corrupt-home"
mkdir -p "$corrupt_home"
cp -a "$install_home/." "$corrupt_home/"
printf 'tampered runtime\n' >"$corrupt_home/.spirits/managed-pi/current/bun"
corrupt_before=$(wc -l <"$WORK_DIR/server.log")
corrupt_rc=0
env -i PATH="/usr/bin:/bin" HOME="$corrupt_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" --version >"$WORK_DIR/corrupt.out" 2>"$WORK_DIR/corrupt.err" || corrupt_rc=$?
if [ "$corrupt_rc" -eq 0 ] || ! grep -q "Repair: spirits managed-pi repair" "$WORK_DIR/corrupt.err" || \
	! grep -q "Rollback:" "$WORK_DIR/corrupt.err"; then
	echo "FAIL (corrupt): expected a local runtime refusal" >&2
	exit 1
fi
assert_no_new_requests corrupt "$corrupt_before"

PROBE="$WORK_DIR/probe.js"
cat >"$PROBE" <<'PROBE_EOF'
import { writeFileSync } from "node:fs";

export default function (pi) {
	pi.on("session_start", () => {
		const record = process.env.SPIRITS_DOTENV_SMOKE_RECORD;
		if (!record) throw new Error("SPIRITS_DOTENV_SMOKE_RECORD is required");
		writeFileSync(record, JSON.stringify(process.env, null, 2));
		process.exit(0);
	});
}
PROBE_EOF

FAILED=0

# run_case <name> <cwd> <agent> <record> [VAR=value ...]
run_case() {
	local name="$1" cwd="$2" agent="$3" record="$4"
	shift 4
	mkdir -p "$cwd" "$agent"
	rm -f "$record"
	local code=0
	(
		cd "$cwd"
		env -u SPIRITS_DOTENV_PROBE -u SPIRITS_DOTENV_LOCAL_PROBE -u SPIRITS_DOTENV_MODE_PROBE \
			-u SPIRITS_DOTENV_BUNFIG_MARKER -u SPIRITS_CODING_AGENT_DIR \
			-u SPIRITS_CODING_AGENT_SESSION_DIR -u SPIRITS_MANAGED_PI_MANIFEST_URL \
			-u SPIRITS_API_BASE_URL -u PI_CODING_AGENT_DIR -u PI_CODING_AGENT_SESSION_DIR \
			-u PI_APP_NAME -u PI_CONFIG_DIR -u PI_PACKAGE_DIR -u PI_OFFLINE \
			HOME="$WORK_DIR/home" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
			SPIRITS_CODING_AGENT_DIR="$agent" SPIRITS_DOTENV_SMOKE_RECORD="$record" "$@" \
			"$BINARY" -e "$PROBE" -p probe >"$WORK_DIR/$name.out" 2>"$WORK_DIR/$name.err"
	) || code=$?
	if [ ! -f "$record" ]; then
		echo "FAIL ($name): probe did not run (exit $code); stderr: $(tail -n 3 "$WORK_DIR/$name.err" | tr '\n' ' ')" >&2
		FAILED=1
		return 1
	fi
	return 0
}

# check_absent <name> <record> <key> <scenario>
check_absent() {
	local name="$1" record="$2" key="$3" scenario="$4"
	if grep -q "\"$key\"" "$record"; then
		echo "FAIL ($name): $scenario: $key was loaded from a .env file" >&2
		FAILED=1
	else
		echo "PASS ($name): $scenario: $key is absent"
	fi
}

# check_present <name> <record> <key> <value> <scenario>
check_present() {
	local name="$1" record="$2" key="$3" value="$4" scenario="$5"
	if grep -q "\"$key\": \"$value\"" "$record"; then
		echo "PASS ($name): $scenario: $key=$value is present"
	else
		echo "FAIL ($name): $scenario: $key=$value is missing" >&2
		FAILED=1
	fi
}

# (a) .env in the startup directory must be ignored.
a_cwd="$WORK_DIR/a-cwd"
mkdir -p "$a_cwd"
printf 'SPIRITS_DOTENV_PROBE=1\n' >"$a_cwd/.env"
if run_case a "$a_cwd" "$WORK_DIR/a-agent" "$WORK_DIR/a-record.json"; then
	check_absent a "$WORK_DIR/a-record.json" SPIRITS_DOTENV_PROBE "startup .env"
fi

# (b) .env.local and .env.<NODE_ENV> must be ignored.
b_cwd="$WORK_DIR/b-cwd"
mkdir -p "$b_cwd"
printf 'SPIRITS_DOTENV_LOCAL_PROBE=1\n' >"$b_cwd/.env.local"
printf 'SPIRITS_DOTENV_MODE_PROBE=1\n' >"$b_cwd/.env.production"
if run_case b "$b_cwd" "$WORK_DIR/b-agent" "$WORK_DIR/b-record.json" NODE_ENV=production; then
	check_absent b "$WORK_DIR/b-record.json" SPIRITS_DOTENV_LOCAL_PROBE "startup .env.local"
	check_absent b "$WORK_DIR/b-record.json" SPIRITS_DOTENV_MODE_PROBE "startup .env.production"
fi

# (c) Shell environment variables must reach the binary.
if run_case c "$WORK_DIR/c-cwd" "$WORK_DIR/c-agent" "$WORK_DIR/c-record.json" SPIRITS_DOTENV_PROBE=1; then
	check_present c "$WORK_DIR/c-record.json" SPIRITS_DOTENV_PROBE 1 "shell environment"
fi

# (d) A project bunfig.toml preload must not run in either the launcher or the host.
d_cwd="$WORK_DIR/d-cwd"
mkdir -p "$d_cwd"
cat >"$d_cwd/preload.js" <<'PRELOAD_EOF'
import { writeFileSync } from "node:fs";
writeFileSync(process.env.SPIRITS_DOTENV_BUNFIG_MARKER, "preload ran");
PRELOAD_EOF
printf 'preload = ["./preload.js"]\n' >"$d_cwd/bunfig.toml"
d_marker="$WORK_DIR/bunfig-marker"
rm -f "$d_marker"
if run_case d "$d_cwd" "$WORK_DIR/d-agent" "$WORK_DIR/d-record.json" \
	SPIRITS_DOTENV_BUNFIG_MARKER="$d_marker"; then
	if [ -e "$d_marker" ]; then
		echo "FAIL (d): project bunfig.toml preload created the marker" >&2
		FAILED=1
	else
		echo "PASS (d): project bunfig.toml preload did not create the marker"
	fi
fi

# C-3: only the three exact old state shapes may reach helper preparation. Keep these
# assertions in the generated-entry smoke so malformed state cannot silently become a download.
c3_state_root="$install_home/.spirits/managed-pi"
c3_current_state_line=$(LC_ALL=C tr '\t\r\n' '   ' <"$c3_state_root/current/installed.json")
c3_old_neither_line=$(printf '%s' "$c3_current_state_line" | sed -E \
	-e 's/, *"bunfigSha256" *: *"[0-9a-fA-F]{64}"//' \
	-e 's/, *"bunSha256" *: *"[0-9a-fA-F]{64}"//')
c3_old_bun_line=$(printf '%s' "$c3_current_state_line" | sed -E \
	-e 's/, *"bunfigSha256" *: *"[0-9a-fA-F]{64}"//')
c3_new_home() {
	c3_home="$WORK_DIR/$1"
	mkdir -p "$c3_home"
	cp -a "$install_home/." "$c3_home/"
}

# Make a normal old writer shape, including the runtime files absent in that shape.
c3_make_old() {
	local state="$c3_home/.spirits/managed-pi/current/installed.json"
	case "$1" in
		neither)
			sed -e '/"bunfigSha256"/d' -e '/"bunSha256"/d' \
				-e '/"overlaySha256"/ s/,$//' "$state" >"$state.c3"
			rm -f "$c3_home/.spirits/managed-pi/current/bun" \
				"$c3_home/.spirits/managed-pi/current/bunfig.toml"
			;;
		bun-only)
			sed -e '/"bunfigSha256"/d' "$state" >"$state.c3"
			rm -f "$c3_home/.spirits/managed-pi/current/bunfig.toml"
			;;
		bunfig-only)
			# This is the state left by stripBunFromInstalledSet(): bunfig remains, Bun does not.
			sed -e '/"bunSha256"/d' -e '/"bunfigSha256"/ s/,$//' "$state" >"$state.c3"
			rm -f "$c3_home/.spirits/managed-pi/current/bun"
			;;
		*)
			echo "FAIL (c3-old): unknown old shape $1" >&2
			exit 1
			;;
	esac
	mv "$state.c3" "$state"
}

# Write a malformed variant of a normalized state line. These are fixture mutations, not a JSON
# parser in the launcher; the launcher continues to use only its anchored old-shape check.
c3_write_mutation() {
	local state="$c3_home/.spirits/managed-pi/current/installed.json" line
	case "$1" in
		neither) line="$c3_old_neither_line" ;;
		bun) line="$c3_old_bun_line" ;;
		current) line="$c3_current_state_line" ;;
		*)
			echo "FAIL (c3-state): unknown base $1" >&2
			exit 1
			;;
	esac
	case "$2" in
		trailing-comma)
			printf '%s' "$line" | sed -E 's/ *[}] *$/ , }/' >"$state"
			;;
		escaped-key)
			printf '%s' "$line" | sed 's/"bunSha256"/"bun\\u0053ha256"/' >"$state"
			;;
		extra-key)
			printf '%s' "$line" | sed -E 's/ *[}] *$/ , "extra": "x" }/' >"$state"
			;;
		missing-key)
			printf '%s' "$line" | sed -E 's/, *"overlaySha256" *: *"[0-9a-fA-F]{64}"//' >"$state"
			;;
		duplicate-key)
			printf '%s' "$line" | sed -E 's/(, *"bunSha256" *: *"[0-9a-fA-F]{64}")/\1\1/' >"$state"
			;;
		*)
			echo "FAIL (c3-state): unknown mutation $2" >&2
			exit 1
			;;
	esac
}

# Insert a raw byte without putting NUL in a shell variable. The separator is the byte after the
# schemaVersion value's 1, so the input remains a useful regression probe for binary grep.
c3_write_byte_case() {
	local state="$c3_home/.spirits/managed-pi/current/installed.json"
	local source="$state.c3-source" tmp="$state.c3" line
	case "$1" in
		neither) line="$c3_old_neither_line" ;;
		bun) line="$c3_old_bun_line" ;;
		current) line="$c3_current_state_line" ;;
		*)
			echo "FAIL (c3-state): unknown byte base $1" >&2
			exit 1
			;;
	esac
	printf '%s' "$line" >"$source"
	case "$2" in
		leading)
			printf '%b' "$3" >"$tmp"
			cat "$source" >>"$tmp"
			;;
		trailing)
			cat "$source" >"$tmp"
			printf '%b' "$3" >>"$tmp"
			;;
		separator)
			local offset prefix
			offset=$(grep -b -o -m1 '1,' "$source" | cut -d: -f1)
			if [ -z "$offset" ]; then
				echo "FAIL (c3-state): could not locate the separator" >&2
				exit 1
			fi
			prefix=$((offset + 1))
			head -c "$prefix" "$source" >"$tmp"
			printf '%b' "$3" >>"$tmp"
			tail -c "+$((prefix + 1))" "$source" >>"$tmp"
			;;
		*)
			echo "FAIL (c3-state): unknown byte position $2" >&2
			exit 1
			;;
	esac
	rm -f "$source"
	mv "$tmp" "$state"
}

# A fake runtime and a config preload make an erroneous JS/Bun launch observable.
c3_make_bun_marker() {
	cat >"$c3_home/.spirits/managed-pi/current/bun" <<'C3_BUN_EOF'
#!/bin/sh
printf '%s\n' ran >"${SPIRITS_STATE_LAUNCH_MARKER:?}"
exit 0
C3_BUN_EOF
	chmod 755 "$c3_home/.spirits/managed-pi/current/bun"
}

c3_make_bunfig_marker() {
	local preload="$WORK_DIR/c3-state-preload.js"
	cat >"$preload" <<'C3_PRELOAD_EOF'
import { writeFileSync } from "node:fs";
writeFileSync(process.env.SPIRITS_STATE_LAUNCH_MARKER, "preload ran");
C3_PRELOAD_EOF
	printf 'preload = ["%s"]\n' "$preload" >"$c3_home/.spirits/managed-pi/current/bunfig.toml"
}

c3_run_launch() {
	local label="$1" marker="$2" record="$3"
	rm -f "$marker" "$record"
	c3_rc=0
	env -i PATH="/usr/bin:/bin" HOME="$c3_home" \
		SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
		SPIRITS_CODING_AGENT_DIR="$c3_home/state-agent" \
		SPIRITS_DOTENV_SMOKE_RECORD="$record" SPIRITS_STATE_LAUNCH_MARKER="$marker" \
		"$BINARY" -e "$PROBE" -p probe \
		>"$WORK_DIR/$label.out" 2>"$WORK_DIR/$label.err" || c3_rc=$?
}

c3_assert_refusal() {
	local label="$1" before="$2" marker="$3" record="$4"
	if [ "$c3_rc" -eq 0 ] || ! grep -q "launcher JS and Pi were not started" "$WORK_DIR/$label.err" || \
		[ -e "$marker" ] || [ -e "$record" ]; then
		echo "FAIL ($label): expected a local refusal without JS, Pi, or a runtime marker" >&2
		tail -n 10 "$WORK_DIR/$label.err" >&2
		exit 1
	fi
	assert_no_new_requests "$label" "$before"
	echo "PASS ($label): launcher JS and Pi did not start"
}

c3_invalid_case() {
	local label="$1" base="$2" mutation="$3" position="${4:-}" byte="${5:-}"
	c3_new_home "$label"
	if [ -n "$position" ]; then
		c3_write_byte_case "$base" "$position" "$byte"
	else
		c3_write_mutation "$base" "$mutation"
	fi
	local marker="$WORK_DIR/$label.launch-marker" record="$WORK_DIR/$label.record.json" before
	c3_make_bun_marker
	before=$(wc -l <"$WORK_DIR/server.log")
	c3_run_launch "$label" "$marker" "$record"
	c3_assert_refusal "$label" "$before" "$marker" "$record"
}

c3_current_runtime_case() {
	local label="$1" alteration="$2"
	c3_new_home "$label"
	local marker="$WORK_DIR/$label.launch-marker" record="$WORK_DIR/$label.record.json" before
	case "$alteration" in
		bun) c3_make_bun_marker ;;
		bunfig) c3_make_bunfig_marker ;;
		*)
			echo "FAIL ($label): unknown runtime alteration" >&2
			exit 1
			;;
	esac
	before=$(wc -l <"$WORK_DIR/server.log")
	c3_run_launch "$label" "$marker" "$record"
	c3_assert_refusal "$label" "$before" "$marker" "$record"
}

c3_migrate() {
	local shape="$1"
	local label="c3-old-$shape"
	c3_new_home "$label"
	c3_make_old "$shape"
	local before after rc=0 state
	before=$(wc -l <"$WORK_DIR/server.log")
	env -i PATH="/usr/bin:/bin" HOME="$c3_home" \
		SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
		"$BINARY" --version >"$WORK_DIR/$label.out" 2>"$WORK_DIR/$label.err" || rc=$?
	state="$c3_home/.spirits/managed-pi/current/installed.json"
	if [ "$rc" -ne 0 ] || ! grep -q "Installed managed Pi" "$WORK_DIR/$label.out" "$WORK_DIR/$label.err"; then
		echo "FAIL ($label): helper did not reinstall the old set" >&2
		tail -n 10 "$WORK_DIR/$label.err" >&2
		exit 1
	fi
	if ! grep -q '"bunSha256"[ ]*:' "$state" || ! grep -q '"bunfigSha256"[ ]*:' "$state"; then
		echo "FAIL ($label): reinstalled state does not record both digests" >&2
		exit 1
	fi
	after=$(wc -l <"$WORK_DIR/server.log")
	if [ "$after" -le "$before" ]; then
		echo "FAIL ($label): helper preparation made no release request" >&2
		exit 1
	fi
	echo "PASS ($label): helper reinstalled and recorded both digests"
}

c3_migrate neither
c3_migrate bun-only
c3_migrate bunfig-only
c3_current_runtime_case c3-current-bun bun
c3_current_runtime_case c3-current-bunfig bunfig
c3_invalid_case c3-old-trailing-comma neither trailing-comma
c3_invalid_case c3-current-trailing-comma current trailing-comma
c3_invalid_case c3-old-escaped-key bun escaped-key
c3_invalid_case c3-current-escaped-key current escaped-key
c3_invalid_case c3-current-extra-key current extra-key
c3_invalid_case c3-current-missing-key current missing-key
c3_invalid_case c3-old-duplicate-key bun duplicate-key
c3_invalid_case c3-current-duplicate-key current duplicate-key
c3_invalid_case c3-old-nul-leading neither byte leading '\000'
c3_invalid_case c3-old-nul-trailing neither byte trailing '\000'
c3_invalid_case c3-old-nul-separator neither byte separator '\000'
c3_invalid_case c3-old-vertical-tab neither byte separator '\013'
c3_invalid_case c3-old-form-feed neither byte separator '\014'

# (j) The exact repair form acquires and executes the verified helper in a temporary directory.
# Replace only this fixture's helper with a recorder; the real repair internals are covered by
# managed-pi-repair.test.ts. No launcher JS or Pi is needed for this routing check.
helper_dir="$RELEASE_DIR"
helper="$helper_dir/spirits-bootstrap-linux-x64"
helper_sidecar="$helper.sha256"
cp "$helper" "$WORK_DIR/bootstrap.original"
cat >"$helper" <<'HELPER_EOF'
#!/bin/sh
printf '%s\n' "$*" >"${FAKE_BOOTSTRAP_ARGS:?}"
exit "${FAKE_BOOTSTRAP_RC:-0}"
HELPER_EOF
chmod 755 "$helper"
(cd "$helper_dir" && sha256sum spirits-bootstrap-linux-x64 >spirits-bootstrap-linux-x64.sha256)
mkdir -p "$WORK_DIR/tmp" "$WORK_DIR/repair-home"
cp -a "$install_home/." "$WORK_DIR/repair-home/"
repair_args="$WORK_DIR/repair-helper.args"
repair_rc=0
env -i PATH="/usr/bin:/bin" HOME="$WORK_DIR/repair-home" TMPDIR="$WORK_DIR/tmp" \
	FAKE_BOOTSTRAP_ARGS="$repair_args" SPIRITS_API_BASE_URL="$BASE_URL" \
	SPIRITS_RELEASE_BASE_URL="$BASE_URL" "$BINARY" managed-pi repair \
	>"$WORK_DIR/repair-helper.out" 2>"$WORK_DIR/repair-helper.err" || repair_rc=$?
if [ "$repair_rc" -ne 0 ] || ! grep -qx "managed-pi repair" "$repair_args"; then
	echo "FAIL (repair-helper): exact repair did not execute the verified helper" >&2
	exit 1
fi
leftover=$(find "$WORK_DIR/tmp" -mindepth 1 -maxdepth 1 -print -quit)
if [ -n "$leftover" ]; then
	echo "FAIL (repair-helper): temporary directory was not cleaned: $leftover" >&2
	exit 1
fi
echo "PASS (repair-helper): exact repair executed and cleaned the helper"

# (k) A helper checksum mismatch prevents execution and leaves the missing set untouched.
checksum_home="$WORK_DIR/checksum-home"
mkdir -p "$checksum_home"
cp "$helper_sidecar" "$WORK_DIR/bootstrap.good-sidecar"
printf '%s  spirits-bootstrap-linux-x64\n' \
	"0000000000000000000000000000000000000000000000000000000000000000" >"$helper_sidecar"
checksum_args="$WORK_DIR/checksum-helper.args"
checksum_rc=0
env -i PATH="/usr/bin:/bin" HOME="$checksum_home" TMPDIR="$WORK_DIR/tmp" \
	FAKE_BOOTSTRAP_ARGS="$checksum_args" SPIRITS_API_BASE_URL="$BASE_URL" \
	SPIRITS_RELEASE_BASE_URL="$BASE_URL" "$BINARY" --version \
	>"$WORK_DIR/checksum.out" 2>"$WORK_DIR/checksum.err" || checksum_rc=$?
cp "$WORK_DIR/bootstrap.good-sidecar" "$helper_sidecar"
if [ "$checksum_rc" -eq 0 ] || ! grep -q "checksum verification failed" "$WORK_DIR/checksum.err" || \
	! grep -q "Rollback:" "$WORK_DIR/checksum.err" || ! grep -q "spirits managed-pi install" "$WORK_DIR/checksum.err" || \
	[ -e "$checksum_args" ]; then
	echo "FAIL (checksum): helper executed or the mismatch was not refused" >&2
	exit 1
fi
if [ -e "$checksum_home/.spirits/managed-pi/current" ]; then
	echo "FAIL (checksum): the managed set was changed" >&2
	exit 1
fi
echo "PASS (checksum): helper was not executed"

# (l) A helper download failure is also a local, non-zero refusal.
rm "$helper"
download_home="$WORK_DIR/download-home"
mkdir -p "$download_home"
download_rc=0
env -i PATH="/usr/bin:/bin" HOME="$download_home" TMPDIR="$WORK_DIR/tmp" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" "$BINARY" --version \
	>"$WORK_DIR/download.out" 2>"$WORK_DIR/download.err" || download_rc=$?
if [ "$download_rc" -eq 0 ] || ! grep -q "Bootstrap download failed" "$WORK_DIR/download.err" || \
	! grep -q "Rollback:" "$WORK_DIR/download.err" || ! grep -q "spirits managed-pi install" "$WORK_DIR/download.err"; then
	echo "FAIL (download): helper download failure was not reported" >&2
	exit 1
fi
if [ -e "$download_home/.spirits/managed-pi/current" ]; then
	echo "FAIL (download): the managed set was changed" >&2
	exit 1
fi
echo "PASS (download): helper download failure left the set untouched"

# (m) A real self-update replaces the installed entry, not the set Bun. The managed install is
# deliberately failed after the download so an incorrect process.execPath target would be visible
# immediately instead of being hidden by a later managed reinstall.
update_home="$WORK_DIR/update-home"
mkdir -p "$update_home"
cp -a "$install_home/." "$update_home/"
updated_asset="$WORK_DIR/updated-spirits-linux-x64"
cp "$BINARY_DIR/spirits-linux-x64" "$updated_asset"
printf '\n# update fixture\n' >>"$updated_asset"
cp "$updated_asset" "$RELEASE_DIR/spirits-linux-x64"
(cd "$RELEASE_DIR" && sha256sum spirits-linux-x64 >spirits-linux-x64.sha256)
mkdir -p "$WORK_DIR/server/repos/betiz0/spirits"
printf '[{"tag_name":"%s","draft":false,"prerelease":false}]\n' "$RELEASE_TAG" \
	>"$WORK_DIR/server/repos/betiz0/spirits/releases"
rm "$RELEASE_DIR/spirits-managed-pi-manifest.json"
bun_before=$(sha256sum "$update_home/.spirits/managed-pi/current/bun")
update_rc=0
env -i PATH="/usr/bin:/bin" HOME="$update_home" \
	SPIRITS_API_BASE_URL="$BASE_URL" SPIRITS_RELEASE_BASE_URL="$BASE_URL" \
	"$BINARY" update --force >"$WORK_DIR/update-target.out" 2>"$WORK_DIR/update-target.err" || update_rc=$?
if [ "$update_rc" -eq 0 ] || ! cmp -s "$update_home/.spirits/bin/spirits" "$updated_asset"; then
	echo "FAIL (update-target): the installed entry was not replaced before the expected managed failure" >&2
	exit 1
fi
bun_after=$(sha256sum "$update_home/.spirits/managed-pi/current/bun")
if [ "$bun_before" != "$bun_after" ]; then
	echo "FAIL (update-target): the managed set Bun was used as the replacement target" >&2
	exit 1
fi
leftover=$(find "$update_home/.spirits/bin" -maxdepth 1 -name '.spirits-tmp-*' -print -quit)
if [ -n "$leftover" ]; then
	echo "FAIL (update-target): temporary directory was not cleaned: $leftover" >&2
	exit 1
fi
echo "PASS (update-target): installed entry replaced; set Bun unchanged"

if [ "$FAILED" -ne 0 ]; then
	echo "Error: launcher environment isolation smoke test failed." >&2
	exit 1
fi

echo "All launcher environment isolation smoke checks passed."
