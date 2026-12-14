#!/usr/bin/env bash
#
# Tests for scripts/tmux-verify.sh.
#
# Usage: bash scripts/tmux-verify.test.sh
#
# The suite runs against an isolated tmux server (TMUX_TMPDIR) and isolated
# state/config/temp directories. When tmux or strace is missing, the suite is
# skipped locally and fails in CI: a silent skip would hide recovery
# regressions.
#
# Path-dependent cases (records with a dedicated tmux-spawn scope exist only
# when a systemd user session is available) rewrite SCOPE_UNIT in the record to
# force the session-id recovery path. The record is the single source of truth
# for recovery (design D6), so this exercises both paths everywhere.
#
# The runner no longer decides about scopes from its own environment. It writes
# the record, opens the write end of the gate fifo (which blocks until the pane
# side opens it read-write), reads the pane's actual cgroup once that open
# succeeds, and finalises the scope fields before `go` starts the command.
#
# The scope cases compare the record against what the pane reports about itself,
# never against a timing the test measures (task 6.1, d-verify4 C-1). A wrapper
# around the runner makes the pane write its own /proc/self/cgroup as its very
# first instruction, before it opens the gate fifo (pane_report_wrapper). A
# runner that observes after the gate opened has to record exactly that value,
# and a runner that observed earlier cannot make the report agree with it. The
# comparison this replaces ordered the cgroup move against the moment the record
# became final, and that moment is the very artifact the regression moves:
# measured on a systemd host, the runner of dcd8f8a2d and a runner whose
# observation and final write were both moved before the gate open passed it
# with zero failures, and both fail the report comparison.
#
# The expectation comes from the reported path alone (scope_from_path); the
# body's server/runner exclusion is not re-implemented in the test, and a
# divergence between the two shows up as a record/report mismatch or a wrong
# escapee fate (task 4.3). The scope cases carry a setsid escapee next to the
# pane child: its fate discriminates the recovery path (the scope reaper kills
# it, the session-id path cannot reach it and reports it). The pane load string
# is one definition (PANE_LOAD_CMD) so the positive and negative evidence cannot
# drift apart, and it ignores HUP so that the kill-session at the tail of
# recover cannot be what killed the same-session child (d-verify4 W-2).
#
# The hostile-environment case pins both paths with the environment guess
# inverted (task 4.1, task 6.2): a PATH without systemd-run and an empty
# $XDG_RUNTIME_DIR (what the old guess read as "no user manager") against the
# server the suite itself started with its own environment
# (start_scope_server, asserted by assert_scope_server_pinned) must still record
# and reap through the real scope (evidence: the record equals the pane's
# report, the failing systemctl shim was reached, no scope residue, exit 124),
# while a fresh server the same hostile runner starts with the user bus
# unreachable must show an empty record and the session-id path (evidence: a
# process outside the pane's session survives, the same-session child is reaped
# although it ignores HUP, the escapee is reported). Neither run uses
# kill-session: PID death after kill-session does not identify a path. The
# gate-timeout case covers the EPIPE route (task 4.4): a runner copy that pauses
# between the gate open and `go` lets cmd_gate time out and close the fifo read
# end, so `go` fails with EPIPE; the runner must survive it (not exit 141) and
# finish through recover -> finalize_record.
#
# The record is already in its final form before the wait loop starts, so nothing
# rewrites the scope fields while the command runs. `start_run` returns as soon as
# the first record (empty scope fields) exists, which can be before the gate opens
# and therefore before that final write, so a case that blanks SCOPE_UNIT
# (`force_session_path`, to force the session-id recovery path) first waits for a
# file the pane command itself writes into its temp directory: the command runs
# only after `go`, and the record is finalised before `go`, so the rewrite cannot
# be clobbered by it.
#
# Measurement condition (2026-12-09, Ubuntu 26.04 / tmux 3.6a / systemd 259, pane
# cgroup /user.slice/user-1000.slice/user@1000.service/tmux-spawn-<uuid>.scope):
# on a host with a systemd user manager and a tmux build that finishes the cgroup
# move before the pane command runs, the scope case sees a real tmux-spawn scope
# and the current implementation passes it. The previous one (dcd8f8a2d) fails it:
# it read the pane's cgroup before the gate opened and recorded the login session
# path (/user.slice/user-1000.slice/session-N.scope) with an empty SCOPE_UNIT.
# Reverting kill_scope to the file-size test fails the systemctl failure case
# instead: the loop leaves before cgroup.kill is tried, the run reports residue
# (reason=scope-pane and procs-remain) and exits 1 where the current one exits 124
# with nothing reported. Recovery has to be driven by the timeout there, not by
# kill-session: a killed session takes the pane and its child with it, the scope
# is gone before recover looks at it, and no implementation reaches kill_scope.
# On a host without a systemd user manager (for example spirits-sandbox, tmux
# 3.5a) no scope can be observed at any time: the oracle degenerates to empty
# expectations, the systemctl case resolves through its session-path branch
# (exit 1 on the escapee residue, no systemctl call), the hostile case skips its
# positive side, and the timing window only proves the polling is gone.

set -uo pipefail

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
VERIFY="$SCRIPT_DIR/tmux-verify.sh"
SERVE_STATIC="$SCRIPT_DIR/serve-static.ts"

if ! command -v tmux >/dev/null 2>&1 || ! command -v strace >/dev/null 2>&1; then
	if [[ -n ${CI:-} ]]; then
		printf 'not ok - tmux and strace are required in CI\n' >&2
		exit 1
	fi
	printf 'skip - tmux-verify tests require tmux and strace\n'
	exit 0
fi

TEST_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/spirits-verify-test.XXXXXX")
touch "$TEST_ROOT/.spirits-verify-test-owned"
mkdir -p "$TEST_ROOT/tmux"
export TMUX_TMPDIR="$TEST_ROOT/tmux"
unset TMUX

PASS=0
FAIL=0
CASE_NAME=
CASE_DIR=
RECORDS=
RUN_LOG=
RUNNER_PID=
RUNNER_RC=0
SESSION=
CLEANUP_PIDS=()

ok() {
	PASS=$((PASS + 1))
	printf 'ok - %s: %s\n' "$CASE_NAME" "$1"
}

not_ok() {
	FAIL=$((FAIL + 1))
	printf 'not ok - %s: %s\n' "$CASE_NAME" "$1" >&2
}

skip() {
	printf 'skip - %s: %s\n' "$CASE_NAME" "$1"
}

assert_eq() { # description expected actual
	if [[ $2 == "$3" ]]; then ok "$1"; else not_ok "$1 (expected [$2], got [$3])"; fi
}

assert_ne() { # description unexpected actual
	if [[ $2 != "$3" ]]; then ok "$1"; else not_ok "$1 (both [$2])"; fi
}

assert_contains() { # description haystack needle
	if [[ $2 == *"$3"* ]]; then ok "$1"; else not_ok "$1 (missing [$3])"; fi
}

assert_not_contains() { # description haystack needle
	if [[ $2 == *"$3"* ]]; then not_ok "$1 (found [$3])"; else ok "$1"; fi
}

assert_file_exists() { # description path
	if [[ -f $2 ]]; then ok "$1"; else not_ok "$1 (missing: $2)"; fi
}

assert_file_absent() { # description path
	if [[ -e $2 ]]; then not_ok "$1 (exists: $2)"; else ok "$1"; fi
}

assert_dir_exists() { # description path
	if [[ -d $2 ]]; then ok "$1"; else not_ok "$1 (missing: $2)"; fi
}

assert_dir_absent() { # description path
	if [[ -e $2 ]]; then not_ok "$1 (exists: $2)"; else ok "$1"; fi
}

assert_alive() { # description pid
	if kill -0 "$2" 2>/dev/null; then ok "$1"; else not_ok "$1 (not running: $2)"; fi
}

assert_dead() { # description pid
	if kill -0 "$2" 2>/dev/null; then not_ok "$1 (still running: $2)"; else ok "$1"; fi
}

assert_between() { # description low high value
	if [[ $4 -ge $2 && $4 -le $3 ]]; then
		ok "$1"
	else
		not_ok "$1 (expected $2..$3, got $4)"
	fi
}

# --- helpers --------------------------------------------------------------------------------

# Monotonic milliseconds. The stage timers in tmux-verify.sh are armed against elapsed time, and a wall
# clock that steps (or a `date` without a nanosecond field) moves a measurement taken across one of those
# arming points, which is how the stage-1 timing case read short once.
now_ms() {
	local uptime seconds fraction
	read -r uptime _ < /proc/uptime
	seconds=${uptime%%.*}
	fraction=$(printf '%.3s' "${uptime#*.}00")
	printf '%s' "$(( 10#$seconds * 1000 + 10#$fraction ))"
}

case_dir() { # name
	CASE_NAME=$1
	CASE_DIR="$TEST_ROOT/cases/$1"
	mkdir -p "$CASE_DIR/tmp" "$CASE_DIR/config" "$CASE_DIR/state"
	export SPIRITS_VERIFY_STATE_DIR="$CASE_DIR/state"
	export XDG_CONFIG_HOME="$CASE_DIR/config"
	export TMPDIR="$CASE_DIR/tmp"
	RECORDS="$CASE_DIR/state/records"
}

write_timeout_config() { # seconds
	mkdir -p "$CASE_DIR/config/spirits-verify"
	printf 'TIMEOUT_SECONDS=%s\n' "$1" >"$CASE_DIR/config/spirits-verify/config"
}

start_run() { # log args...
	RUN_LOG=$1
	shift
	bash "$VERIFY" run "$@" >"$RUN_LOG" 2>&1 &
	RUNNER_PID=$!
	CLEANUP_PIDS+=("$RUNNER_PID")
	SESSION=
	local i
	for i in $(seq 1 150); do
		SESSION=$(sed -n 's/^session=//p' "$RUN_LOG" 2>/dev/null | head -n1)
		if [[ -n $SESSION && -f "$RECORDS/$SESSION.env" ]]; then
			return 0
		fi
		if ! kill -0 "$RUNNER_PID" 2>/dev/null; then
			return 1
		fi
		sleep 0.1
	done
	return 1
}

wait_runner() {
	RUNNER_RC=0
	wait "$RUNNER_PID" 2>/dev/null || RUNNER_RC=$?
}

record_value() { # key
	(
		set +u
		# shellcheck disable=SC1090
		. "$RECORDS/$SESSION.env"
		printf '%s' "${!1}"
	)
}

write_fake_record() { # session [KEY='value' ...]
	local session=$1
	shift
	mkdir -p "$RECORDS"
	{
		printf 'SESSION=%q\n' "$session"
		printf 'PANE_PID=%q\n' ''
		printf 'PANE_STARTTIME=%q\n' ''
		printf 'PANE_SESSION_ID=%q\n' ''
		printf 'CGROUP_PATH=%q\n' ''
		printf 'SCOPE_UNIT=%q\n' ''
		printf 'TMUX_SERVER_PID=%q\n' ''
		printf 'TEMP_PATH=%q\n' ''
		printf 'TEMP_OWNED=%q\n' 0
		printf 'PORT=%q\n' ''
		printf 'TIMEOUT_SECONDS=%q\n' 180
		printf 'COMMAND_STR=%q\n' ''
		printf 'STATUS=%q\n' running
		printf 'PHASE=%q\n' stage1
		printf 'STAGE2_SECONDS=%q\n' ''
		printf 'EXTEND_DEADLINE=%q\n' ''
		printf 'STARTED_AT=%q\n' "$(date +%s)"
		printf '%s\n' "$@"
	} >"$RECORDS/$session.env"
}

force_session_path() {
	sed -i "s|^SCOPE_UNIT=.*|SCOPE_UNIT=''|" "$RECORDS/$SESSION.env"
}

# The file a pane writes its own cgroup into, as its very first instruction and
# therefore before it opens the gate fifo. What a runner that observes after the
# gate opened reads has to equal this (task 6.1).
PANE_CGROUP_FILE=pane-cgroup-at-gate

# Wrap the runner so the pane makes that report. The gate command is
# `exec bash <readlink -f $0> __gate <fifo> <command>`, so a wrapper that
# *sources* the runner instead of exec'ing it keeps $0 as the wrapper, and the
# pane starts in the wrapper too. The report is written before the extra lines
# below run, so it describes the server's capability and not the environment the
# runner was given.
pane_report_wrapper() { # path [line ...]
	local path=$1 line
	shift
	{
		printf 'if [[ ${1:-} == __gate ]]; then cat /proc/self/cgroup >"$SPIRITS_VERIFY_TMPDIR/%s" 2>/dev/null || true; fi\n' "$PANE_CGROUP_FILE"
		for line in "$@"; do printf '%s\n' "$line"; done
		printf 'source %q "$@"\n' "$SCRIPT_DIR/tmux-verify.sh"
	} >"$path"
	printf '%s' "$path"
}

# What the pane reported about itself before it opened the gate. Empty means the
# wrapper never ran, which is a broken case rather than a scope-less host.
pane_reported_cgroup() { # temp path
	local reported
	reported=$(cat "$1/$PANE_CGROUP_FILE" 2>/dev/null) || reported=
	printf '%s' "${reported#0::}"
}

# The scope name a cgroup path implies: the basename of a tmux-spawn scope,
# nothing otherwise. The body's server/runner exclusion is deliberately not
# re-implemented here (task 4.3); if the two diverge, the comparison below and
# the escapee's fate catch it. Keeping this independent of the body is the point.
scope_from_path() { # cgroup path
	case $1 in
		*/tmux-spawn-*.scope) printf '%s' "${1##*/}" ;;
	esac
}

# The pane load shared by the scope cases (task 5.1): the setsid escapee and the
# pane child each write their pid into the run temp so cases can wait for them,
# and HUP is ignored before either starts. The ignored disposition is inherited,
# so the kill-session at the tail of recover cannot be what killed the
# same-session child: only the recovery scan can (task 6.3, d-verify4 W-2). One
# definition keeps the four uses (positive and negative evidence) in sync.
PANE_LOAD_CMD='trap "" HUP; setsid sleep 300 & echo $! > "$SPIRITS_VERIFY_TMPDIR/escapee.pid"; sleep 300 & echo $! > "$SPIRITS_VERIFY_TMPDIR/child.pid"; wait'

# A session the suite itself starts with its own environment. tmux reuses the
# server that owns $TMUX_TMPDIR, so the scope cases then talk to a server whose
# ability to make pane scopes was measured here (KEEPER_SCOPED), instead of one
# the case's own hostile environment happened to start (task 6.2, d-verify4 W-1).
KEEPER_SESSION=
KEEPER_SERVER_PID=
KEEPER_SCOPED=0

start_scope_server() { # session name
	KEEPER_SESSION=$1
	tmux new-session -d -s "$KEEPER_SESSION" 'sleep 300' >/dev/null || return 1
	KEEPER_SERVER_PID=$(tmux display-message -p -t "=$KEEPER_SESSION:" '#{pid}') || return 1
	local pane cgroup i
	pane=$(tmux display-message -p -t "=$KEEPER_SESSION:" '#{pane_pid}') || return 1
	KEEPER_SCOPED=0
	for ((i = 0; i < 30; i++)); do
		cgroup=$(cat "/proc/$pane/cgroup" 2>/dev/null) || cgroup=
		case ${cgroup#0::} in
			*/tmux-spawn-*.scope)
				KEEPER_SCOPED=1
				break
				;;
		esac
		sleep 0.1
	done
	return 0
}

stop_scope_server() {
	[[ -n $KEEPER_SESSION ]] || return 0
	tmux kill-session -t "=$KEEPER_SESSION" >/dev/null 2>&1 || true
	KEEPER_SESSION=
	KEEPER_SERVER_PID=
}

# Line count of the shared systemctl shim marker, or a distinct token when the
# file is missing or unreadable: a missing baseline must never be confused
# with zero calls (task 5.3, d-verify3 W-2).
shim_marker_count() { # path
	if [[ -e $1 ]]; then
		local n
		n=$(wc -l <"$1" 2>/dev/null) || n=
		n=${n//[[:space:]]/}
		printf '%s' "${n:-unreadable}"
	else
		printf 'absent'
	fi
}

# The single comparison of a scope case (task 6.1, d-verify4 C-1): the record
# against what the pane reported about itself before it opened the gate. The
# report is not an artifact of the runner, so an implementation that reads the
# cgroup earlier, or that finalises the record earlier, cannot satisfy it:
#   - the pane reported a dedicated scope: the record has to hold exactly that
#     path and scope, empty included. This is the outcome the old timing
#     comparison accepted as a late arrival;
#   - the pane reported no dedicated scope: nothing can be claimed about a scope
#     here. The record still has to hold the reported path, or a scope that
#     landed between the report and the runner's read (design Decision 2), and
#     the case goes on to assert the session-id path consequences.
# A missing report is a broken case, not a scope-less host.
assert_scope_record_against_pane_report() { # temp rec_cgroup rec_scope
	local reported rec_cg=$2 rec_scope=$3 expected
	reported=$(pane_reported_cgroup "$1")
	if [[ -z $reported ]]; then
		not_ok "the pane reported its cgroup before opening the gate (missing: $1/$PANE_CGROUP_FILE)"
		return 0
	fi
	expected=$(scope_from_path "$reported")
	if [[ -n $expected ]]; then
		assert_eq "CGROUP_PATH is the cgroup the pane reported at the gate" "$reported" "$rec_cg"
		assert_eq "SCOPE_UNIT is the scope the pane reported" "$expected" "$rec_scope"
	elif [[ $rec_cg == "$reported" ]]; then
		assert_eq "CGROUP_PATH is the cgroup the pane reported" "$reported" "$rec_cg"
		assert_eq "SCOPE_UNIT is empty because the pane reported no scope" "" "$rec_scope"
	elif [[ $rec_cg == */tmux-spawn-*.scope ]]; then
		ok "CGROUP_PATH holds a scope that landed after the pane reported it"
		assert_eq "SCOPE_UNIT matches the scope the record holds" "$(scope_from_path "$rec_cg")" "$rec_scope"
	else
		not_ok "CGROUP_PATH is the reported cgroup or a later scope (reported [$reported], recorded [$rec_cg])"
	fi
}

# A scope case only proves something about the scope path when the server it
# talks to can make scopes. That is asserted against the server the suite started
# with its own environment, so a positive run cannot fall back to a server its
# own hostile environment started and skip instead of verify (task 6.2).
assert_scope_server_pinned() {
	if [[ $KEEPER_SCOPED == 1 ]]; then
		assert_eq "the run joined the server the suite started" "$KEEPER_SERVER_PID" "$(record_value TMUX_SERVER_PID)"
	else
		skip "the server the suite started made no pane scope, so this host cannot claim the scope path"
	fi
}



wait_output() { # file pattern ticks(0.1s)
	local i
	for ((i = 0; i < $3; i++)); do
		if grep -q -- "$2" "$1" 2>/dev/null; then return 0; fi
		sleep 0.1
	done
	return 1
}

wait_file() { # path ticks(0.1s)
	local i
	for ((i = 0; i < $2; i++)); do
		[[ -e $1 ]] && return 0
		sleep 0.1
	done
	return 1
}

kill_all_session_members() { # pane pid
	local members
	members=$(ps -eo pid=,sid= | awk -v s="$1" '$2==s{print $1}')
	if [[ -n $members ]]; then
		# shellcheck disable=SC2086
		kill -9 $members 2>/dev/null || true
	fi
	kill -9 "$1" 2>/dev/null || true
}

free_port() {
	bun "$SCRIPT_DIR/free-port.ts"
}

test_port_listening() { # port
	local hex file local_addr state
	hex=$(printf '%04X' "$1")
	for file in /proc/net/tcp /proc/net/tcp6; do
		[[ -r $file ]] || continue
		while read -r _ local_addr _ state _; do
			[[ ${local_addr##*:} == "$hex" && $state == 0A ]] && return 0
		done <"$file"
	done
	return 1
}

is_self_ancestor() { # pid
	local target=$1 cur=$$
	while [[ $cur -gt 1 ]]; do
		[[ $cur == "$target" ]] && return 0
		cur=$(ps -o ppid= -p "$cur" 2>/dev/null | tr -d ' ')
		[[ -n $cur ]] || break
	done
	return 1
}

sweep_test_processes() {
	local d pid
	for d in /proc/[0-9]*; do
		pid=${d#/proc/}
		[[ $pid == "$$" || $pid == "$PPID" ]] && continue
		is_self_ancestor "$pid" && continue
		[[ -r $d/environ ]] || continue
		if tr '\0' '\n' 2>/dev/null <"$d/environ" | grep -Fq "$TEST_ROOT"; then
			kill -9 "$pid" 2>/dev/null || true
		fi
	done
}

cleanup() {
	local status=$?
	trap - EXIT
	tmux kill-server >/dev/null 2>&1 || true
	local pid
	if [[ ${#CLEANUP_PIDS[@]} -gt 0 ]]; then
		for pid in "${CLEANUP_PIDS[@]}"; do
			kill -9 "$pid" >/dev/null 2>&1 || true
		done
	fi
	sweep_test_processes
	case "$TEST_ROOT" in
		*/spirits-verify-test.*)
			if [[ -d $TEST_ROOT && ! -L $TEST_ROOT && -f $TEST_ROOT/.spirits-verify-test-owned ]]; then
				rm -rf -- "$TEST_ROOT"
			else
				printf 'Refusing to remove unverified test directory: %s\n' "$TEST_ROOT" >&2
			fi
			;;
		*)
			printf 'Refusing to remove unexpected test directory: %s\n' "$TEST_ROOT" >&2
			;;
	esac
	exit "$status"
}
trap cleanup EXIT

# --- cases ----------------------------------------------------------------------------------

case_usage_and_env() {
	case_dir usage-and-env
	local bin="$CASE_DIR/bin"
	local out="$CASE_DIR/out.log"
	mkdir -p "$bin"
	ln -s "$BASH" "$bin/bash"

	PATH="$bin" "$BASH" "$VERIFY" run --session notmux -- sleep 1 >"$out" 2>&1
	assert_eq "tmux-less PATH exits 2" 2 "$?"
	assert_contains "tmux-less PATH explains tmux" "$(cat "$out")" "tmux"
	assert_eq "tmux-less PATH creates no record" "" "$(ls -A "$RECORDS" 2>/dev/null)"
	assert_eq "tmux-less PATH leaves no session" "" "$(tmux list-sessions 2>/dev/null)"

	write_timeout_config 0
	bash "$VERIFY" run --session zero -- sleep 1 >"$out" 2>&1
	assert_eq "TIMEOUT_SECONDS=0 exits 2" 2 "$?"
	assert_eq "TIMEOUT_SECONDS=0 creates no record" "" "$(ls -A "$RECORDS" 2>/dev/null)"

	write_timeout_config abc
	bash "$VERIFY" run --session abc -- sleep 1 >"$out" 2>&1
	assert_eq "TIMEOUT_SECONDS=abc exits 2" 2 "$?"

	bash "$VERIFY" run --session 'bad.name' -- sleep 1 >"$out" 2>&1
	assert_eq "invalid session name exits 2" 2 "$?"
	assert_eq "invalid inputs leave no session" "" "$(tmux list-sessions 2>/dev/null)"
	assert_eq "invalid inputs leave no record" "" "$(ls -A "$RECORDS" 2>/dev/null)"
}

case_records_before_command() {
	case_dir records-before-command
	local temp="$CASE_DIR/temp"
	mkdir -p "$temp"
	cat >"$CASE_DIR/check-record.sh" <<'SH'
#!/usr/bin/env bash
set -u
rec="$SPIRITS_VERIFY_STATE_DIR/records/$SPIRITS_VERIFY_SESSION.env"
out="$SPIRITS_VERIFY_TMPDIR/record-check.txt"
fail=""
if [ ! -f "$rec" ]; then
	fail="missing-record"
else
	. "$rec"
	for name in SESSION PANE_PID PANE_STARTTIME PANE_SESSION_ID CGROUP_PATH TMUX_SERVER_PID TEMP_PATH TIMEOUT_SECONDS COMMAND_STR STATUS PHASE; do
		[ -n "${!name-}" ] || fail="$fail empty:$name"
	done
	[ "${SCOPE_UNIT+x}" = x ] || fail="$fail missing:SCOPE_UNIT"
	[ "${PORT+x}" = x ] || fail="$fail missing:PORT"
	[ "$SESSION" = "$SPIRITS_VERIFY_SESSION" ] || fail="$fail session-mismatch"
	[ "$PANE_PID" = "$$" ] || fail="$fail pane-pid:$PANE_PID:$$"
	[ "$STATUS" = running ] || fail="$fail status:$STATUS"
	[ "$PHASE" = stage1 ] || fail="$fail phase:$PHASE"
fi
if [ -z "$fail" ]; then
	printf 'pass\n' >"$out"
else
	printf 'fail:%s\n' "$fail" >"$out"
fi
sleep 300
SH
	start_run "$CASE_DIR/run.log" --session records --temp "$temp" -- bash "$CASE_DIR/check-record.sh"
	assert_eq "run announces the session" 0 "$?"
	wait_file "$temp/record-check.txt" 100
	assert_file_exists "the command sees its own record" "$temp/record-check.txt"
	assert_eq "the record has every field before the command runs" "pass" "$(cat "$temp/record-check.txt" 2>/dev/null)"
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "explicit temp run exits 0" 0 "$RUNNER_RC"
	assert_dir_exists "explicit temp is kept" "$temp"
}

case_unique_session_name() {
	case_dir unique-session-name
	mkdir -p "$CASE_DIR/t1" "$CASE_DIR/t2"
	start_run "$CASE_DIR/r1.log" --session same --temp "$CASE_DIR/t1" -- sleep 1
	assert_eq "first run starts" 0 "$?"
	local first=$SESSION
	wait_runner
	assert_eq "first run exits 0" 0 "$RUNNER_RC"
	start_run "$CASE_DIR/r2.log" --session same --temp "$CASE_DIR/t2" -- sleep 1
	assert_eq "second run starts" 0 "$?"
	local second=$SESSION
	wait_runner
	assert_eq "second run exits 0" 0 "$RUNNER_RC"
	assert_ne "session names differ" "$first" "$second"
	assert_file_exists "first record exists" "$RECORDS/$first.env"
	assert_file_exists "second record exists" "$RECORDS/$second.env"
}

case_reap_signal_ignoring() {
	case_dir reap-signal-ignoring
	start_run "$CASE_DIR/run.log" --session reap -- bash -c 'exec strace -f -o "$SPIRITS_VERIFY_TMPDIR/trace" sleep 300'
	assert_eq "run starts" 0 "$?"
	sleep 1
	local pane
	pane=$(record_value PANE_PID)
	local child
	child=$(pgrep -P "$pane" sleep 2>/dev/null | head -n1)
	assert_ne "the pane command is running" "" "$pane"
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0 after kill-session" 0 "$RUNNER_RC"
	assert_dead "strace was recovered" "$pane"
	if [[ -n $child ]]; then
		assert_dead "the traced sleep was recovered" "$child"
	else
		not_ok "the traced sleep was found before recovery (pane=$pane)"
	fi
	local scope cgroup
	scope=$(record_value SCOPE_UNIT)
	cgroup=$(record_value CGROUP_PATH)
	if [[ -n $scope ]]; then
		assert_eq "the pane scope is empty" "" "$(cat "/sys/fs/cgroup$cgroup/cgroup.procs" 2>/dev/null)"
	fi
}

case_reap_on_interrupt() {
	case_dir reap-on-interrupt
	start_run "$CASE_DIR/run.log" --session interrupt -- bash -c 'trap "" HUP; exec sleep 300'
	assert_eq "run starts" 0 "$?"
	sleep 0.5
	local pane
	pane=$(record_value PANE_PID)
	kill -TERM "$RUNNER_PID"
	wait_runner
	assert_eq "SIGTERM exit code is 143" 143 "$RUNNER_RC"
	assert_dead "the pane process was recovered" "$pane"
	assert_eq "the session is gone" "" "$(tmux list-sessions 2>/dev/null)"
}

case_keep_preexisting() {
	case_dir keep-preexisting
	sleep 300 &
	local pre=$!
	CLEANUP_PIDS+=("$pre")
	start_run "$CASE_DIR/run.log" --session keep -- bash -c \
		': > "$SPIRITS_VERIFY_TMPDIR/started"; trap "" HUP; exec sleep 300'
	assert_eq "run starts" 0 "$?"
	# The rewrite has to land after the record the runner finalises before `go`,
	# so it waits for the marker the pane command writes (header comment above).
	# The case still runs to its end when the marker is missing, so the session is
	# reaped and later cases are not left with a stray session.
	local temp pane
	temp=$(record_value TEMP_PATH)
	pane=$(record_value PANE_PID)
	assert_ne "the pane process is not the preexisting process" "$pre" "$pane"
	if ! wait_file "$temp/started" 50; then
		not_ok "the pane command started (no marker in $temp after 5s)"
	fi
	force_session_path
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0" 0 "$RUNNER_RC"
	assert_alive "the preexisting process survives" "$pre"
	assert_dead "the pane process was recovered" "$pane"
	kill -9 "$pre" 2>/dev/null || true
	wait "$pre" 2>/dev/null
}

case_pid_reuse_not_killed() {
	case_dir pid-reuse-not-killed
	start_run "$CASE_DIR/run.log" --session reuse -- bash -c \
		': > "$SPIRITS_VERIFY_TMPDIR/started"; trap "" HUP; exec sleep 300'
	assert_eq "run starts" 0 "$?"
	# Same ordering rule as keep-preexisting: both rewrites below have to land
	# after the record the runner finalises before `go`.
	local temp pane start
	temp=$(record_value TEMP_PATH)
	pane=$(record_value PANE_PID)
	start=$(record_value PANE_STARTTIME)
	if ! wait_file "$temp/started" 50; then
		not_ok "the pane command started (no marker in $temp after 5s)"
	fi
	force_session_path
	sed -i "s|^PANE_STARTTIME=.*|PANE_STARTTIME=$((start + 1))|" "$RECORDS/$SESSION.env"
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0 when the pid was reused" 0 "$RUNNER_RC"
	assert_contains "the reused pid is reported" "$(cat "$RUN_LOG")" "reused pid=$pane"
	assert_alive "the unrelated process survives" "$pane"
	kill -9 "$pane" 2>/dev/null || true
}

case_setsid_escapee_reported() {
	case_dir setsid-escapee-reported
	mkdir -p "$CASE_DIR/temp"
	start_run "$CASE_DIR/run.log" --session escapee --temp "$CASE_DIR/temp" \
		-- bash -c 'setsid sleep 300 & echo $! > "$SPIRITS_VERIFY_TMPDIR/escapee.pid"; wait'
	assert_eq "run starts" 0 "$?"
	wait_file "$CASE_DIR/temp/escapee.pid" 50
	local escapee
	escapee=$(cat "$CASE_DIR/temp/escapee.pid" 2>/dev/null)
	assert_ne "the escapee started" "" "$escapee"
	force_session_path
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 1 on residue" 1 "$RUNNER_RC"
	assert_contains "the escapee is reported" "$(cat "$RUN_LOG")" "kind=process id=$escapee reason=escapee"
	assert_alive "the escapee is not killed" "$escapee"
	kill -9 "$escapee" 2>/dev/null || true
}

case_timeout_stage1_notice() {
	case_dir timeout-stage1-notice
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session notice -- sleep 300
	assert_eq "run starts" 0 "$?"
	# Measured from the start gate `start_run` waits for, not from before the runner was spawned: the spawn
	# and session setup in front of that gate are what moved this measurement around once.
	local t0
	t0=$(now_ms)
	wait_output "$RUN_LOG" "timeout-stage1" 60
	local elapsed
	elapsed=$(($(now_ms) - t0))
	local out
	out=$(cat "$RUN_LOG")
	assert_contains "the notice includes nproc" "$out" "nproc="
	assert_contains "the notice includes loadavg" "$out" "loadavg="
	assert_contains "the notice includes mem_available_kb" "$out" "mem_available_kb="
	assert_contains "the notice includes extend_deadline" "$out" "extend_deadline="
	# The elapsed field came out of `$((...)...)`, which bash reads as a command substitution, so the
	# notice printed an empty elapsed and a syntax error. A number here is the whole assertion.
	local notice_elapsed
	notice_elapsed=$(printf '%s\n' "$out" | grep -o 'elapsed=[0-9][0-9]*' | head -n 1 | cut -d= -f2)
	assert_between "the notice reports elapsed seconds as a number" 1 60 "$notice_elapsed"
	assert_between "the notice arrives after the first stage" 1500 4000 "$elapsed"
	local pane
	pane=$(record_value PANE_PID)
	assert_alive "the pane survives the first stage" "$pane"
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0 after kill-session" 0 "$RUNNER_RC"
}

case_scope_detection_matches_observed_cgroup() {
	case_dir scope-detection-observed
	write_timeout_config 2
	# The server whose scope capability matters is started here, with the suite's
	# own environment, and the run below has to join it (task 6.2).
	local server_rc=0
	start_scope_server scopekeeper || server_rc=$?
	assert_eq "the server the suite started is up" 0 "$server_rc"
	# Keep the runner environment hostile: with XDG_RUNTIME_DIR pointed at an empty
	# directory neither $XDG_RUNTIME_DIR/bus nor systemd/private is a socket. The
	# runner does not read its own environment any more, so this must not change
	# what the record says.
	local runtime="$CASE_DIR/runtime"
	mkdir -p "$runtime"
	local saved_xdg_runtime=${XDG_RUNTIME_DIR-}
	export XDG_RUNTIME_DIR="$runtime"

	local t0
	t0=$(now_ms)
	local saved_verify=$VERIFY
	VERIFY=$(pane_report_wrapper "$CASE_DIR/pane-report.sh")
	start_run "$CASE_DIR/run.log" --session scopeobs --temp "$CASE_DIR/keep" -- bash -c "$PANE_LOAD_CMD"
	assert_eq "run starts" 0 "$?"
	VERIFY="$saved_verify"
	assert_scope_server_pinned
	wait_output "$RUN_LOG" "timeout-stage1" 60
	local elapsed
	elapsed=$(($(now_ms) - t0))
	# TIMEOUT_SECONDS is 2, so the notice is due at ~2000ms. The polling the runner
	# used to do would have pushed it out by up to SCOPE_WAIT_SECONDS; the window
	# keeps both margins.
	assert_between "the first stage is not delayed by a scope wait" 1500 3500 "$elapsed"

	# The pane is alive here (the runner is waiting for an extension). The record
	# holds what the runner read after the gate opened; the pane wrote its own
	# cgroup before it opened the gate. Whenever that report shows a dedicated
	# scope the record has to show the same one, so a runner that looked earlier
	# cannot pass (task 6.1).
	local pane rec_cgroup rec_scope escapee child
	pane=$(record_value PANE_PID)
	assert_ne "the pane is alive for the report" "" "$pane"
	rec_cgroup=$(record_value CGROUP_PATH)
	rec_scope=$(record_value SCOPE_UNIT)
	assert_scope_record_against_pane_report "$CASE_DIR/keep" "$rec_cgroup" "$rec_scope"

	wait_file "$CASE_DIR/keep/child.pid" 50
	child=$(cat "$CASE_DIR/keep/child.pid" 2>/dev/null)
	assert_ne "the pane child started" "" "$child"
	wait_file "$CASE_DIR/keep/escapee.pid" 50
	escapee=$(cat "$CASE_DIR/keep/escapee.pid" 2>/dev/null)
	assert_ne "the setsid escapee started" "" "$escapee"
	# Recovery follows the record: an observed scope is reaped through it, and the
	# setsid escapee does not leave the cgroup, so it dies too. An empty one falls
	# back to the session id and the start time, which cannot reach the escapee
	# and reports it as residue. Either way the pane and its child have to be gone.
	tmux kill-session -t "=$SESSION"
	wait_runner
	local out
	out=$(cat "$RUN_LOG")
	if [[ -n $rec_scope ]]; then
		assert_eq "run exits 0 after kill-session" 0 "$RUNNER_RC"
		assert_not_contains "no residue is reported" "$out" "residue"
		assert_dead "the setsid escapee was reaped through the scope" "$escapee"
	else
		assert_eq "run exits 1 on the escapee residue" 1 "$RUNNER_RC"
		assert_contains "the escapee is reported" "$out" "kind=process id=$escapee reason=escapee"
		assert_alive "the escapee is not killed" "$escapee"
		kill -9 "$escapee" 2>/dev/null || true
	fi
	assert_dead "the pane was recovered" "$pane"
	assert_dead "the pane child was recovered" "$child"

	if [[ -n $saved_xdg_runtime ]]; then
		export XDG_RUNTIME_DIR=$saved_xdg_runtime
	else
		unset XDG_RUNTIME_DIR
	fi
}

case_systemctl_failure_still_reaps() {
	case_dir systemctl-failure
	write_timeout_config 2
	# A systemctl that always fails. cgroupfs reports a size of 0 for
	# cgroup.procs, so a loop that tested the file size left without ever trying
	# cgroup.kill and left the scope unobserved. This case pins the fallback.
	#
	# Recovery is driven by the two-stage timeout, not by kill-session. A killed
	# session takes the pane and its child with it, so the scope is already gone
	# when recover runs and every implementation falls back to the session id
	# without calling systemctl (measured: current, dcd8f8a2d and the file-size
	# variant all left the marker empty). On a timeout the pane is still alive,
	# which is the only state in which kill_scope is reached.
	local bin="$CASE_DIR/bin"
	local marker="$CASE_DIR/systemctl-called"
	mkdir -p "$bin"
	printf '#!/usr/bin/env bash\necho called >>%q\nexit 1\n' "$marker" >"$bin/systemctl"
	chmod +x "$bin/systemctl"
	local saved_path=$PATH
	export PATH="$bin:$PATH"
	local saved_verify=$VERIFY
	VERIFY=$(pane_report_wrapper "$CASE_DIR/pane-report.sh")

	start_run "$CASE_DIR/run.log" --session sysfail --temp "$CASE_DIR/keep" -- bash -c "$PANE_LOAD_CMD"
	assert_eq "run starts" 0 "$?"
	VERIFY="$saved_verify"
	assert_scope_server_pinned

	local pane child escapee scope cgroup out
	pane=$(record_value PANE_PID)
	wait_file "$CASE_DIR/keep/child.pid" 50
	child=$(cat "$CASE_DIR/keep/child.pid" 2>/dev/null)
	assert_ne "the pane child started" "" "$child"
	wait_file "$CASE_DIR/keep/escapee.pid" 50
	escapee=$(cat "$CASE_DIR/keep/escapee.pid" 2>/dev/null)
	assert_ne "the setsid escapee started" "" "$escapee"

	scope=$(record_value SCOPE_UNIT)
	cgroup=$(record_value CGROUP_PATH)
	# Same single comparison as the report case (task 6.1).
	assert_scope_record_against_pane_report "$CASE_DIR/keep" "$cgroup" "$scope"
	if [[ -n $scope && -n $cgroup ]]; then
		# The pane has to still hold the scope when recover runs; otherwise
		# nothing here can tell the scope reaper from the session id path.
		assert_ne "the scope still holds a pid before recovery" "" \
			"$(cat "/sys/fs/cgroup$cgroup/cgroup.procs" 2>/dev/null)"
	fi

	# TIMEOUT_SECONDS is 2 and nothing extends it, so the runner recovers on its own
	# while the pane is still alive. No kill-session here.
	wait_runner
	out=$(cat "$RUN_LOG")
	if [[ -n $scope ]]; then
		# The scope reaper drained the scope, so there is nothing left to report and
		# the failing systemctl was reached. The file-size variant instead reports
		# both residue kinds and exits 1. The setsid escapee does not leave the
		# cgroup, so it is reaped through the scope too.
		assert_eq "run exits 124 on the two-stage timeout" 124 "$RUNNER_RC"
		assert_not_contains "no scope residue is reported" "$out" "procs-remain"
		assert_not_contains "no scope-pane residue is reported" "$out" "reason=scope-pane"
		assert_file_exists "the failing systemctl was called" "$marker"
		assert_dead "the setsid escapee was reaped through the scope" "$escapee"
	else
		# The record held no scope (no user manager on this host, or a late move):
		# recovery took the session id path, which never calls systemctl and
		# cannot reach the setsid escapee, so the escapee is reported.
		assert_file_absent "the failing systemctl was not called" "$marker"
		assert_eq "run exits 1 on the escapee residue" 1 "$RUNNER_RC"
		assert_contains "the escapee is reported" "$out" "kind=process id=$escapee reason=escapee"
		assert_alive "the escapee is not killed" "$escapee"
		kill -9 "$escapee" 2>/dev/null || true
	fi

	# Not evidence of which path reaped what: the tail of recover kills the session
	# either way. Kept as a check that nothing is left behind.
	assert_dead "the pane child is gone" "$child"
	assert_dead "the pane is gone" "$pane"

	kill -9 "$child" 2>/dev/null || true
	kill -9 "$pane" 2>/dev/null || true
	export PATH=$saved_path
}

case_hostile_environment_recovery_paths() {
	case_dir hostile-env-paths
	write_timeout_config 2
	# The runner's environment says "no systemd user manager" (no systemd-run on
	# the PATH, no socket under an empty $XDG_RUNTIME_DIR) while the tmux server
	# it talks to can and does create real pane scopes. That is exactly the
	# environment mismatch the old guess got wrong: it dropped such a scope and
	# fell back to session-id recovery. One case identifies both recovery paths
	# with the guess inverted (task 4.1, task 6.2). The positive run has to talk to
	# the server the suite started with its own environment, which is the server
	# whose scope capability was measured when it was created; a run that joined a
	# server its own hostile environment started would skip instead of verify. It
	# must be recorded and reaped through the real scope. The negative run talks to
	# a fresh server the same hostile runner starts with the user bus unreachable
	# (no scope can exist there) and must show an empty record plus the session-id
	# path. Neither run sends kill-session: PID death after kill-session does not
	# identify a path.
	local farm="$CASE_DIR/farm"
	local marker="$CASE_DIR/systemctl-called"
	local runtime="$CASE_DIR/runtime"
	mkdir -p "$farm" "$runtime"
	local name src
	# awk stays in the farm: the runner's timeout notice reads MemAvailable
	# through it, and a missing awk would silently empty mem_available_kb
	# (task 5.2, d-verify3 W-4). systemd-run stays out on purpose.
	for name in bash awk cat chmod cut date env find grep head mkdir mkfifo mktemp mv nproc readlink rm sed setsid sha256sum sleep sort tmux tr wc; do
		src=$(command -v "$name" 2>/dev/null) && ln -s "$src" "$farm/$name"
	done
	printf '#!/usr/bin/env bash\necho called >>%q\nexit 1\n' "$marker" >"$farm/systemctl"
	chmod +x "$farm/systemctl"
	assert_eq "the hostile PATH has no systemd-run" "" "$(PATH="$farm" command -v systemd-run 2>/dev/null)"
	assert_ne "the hostile PATH has tmux" "" "$(PATH="$farm" command -v tmux 2>/dev/null)"

	local pos_lines=(
		"$(printf 'export PATH=%q' "$farm")"
		"$(printf 'export XDG_RUNTIME_DIR=%q' "$runtime")"
	)
	local saved_verify=$VERIFY
	VERIFY=$(pane_report_wrapper "$CASE_DIR/hostile-pos.sh" "${pos_lines[@]}")
	start_run "$CASE_DIR/run-pos.log" --session hostpos --temp "$CASE_DIR/keep-pos" -- bash -c "$PANE_LOAD_CMD"
	assert_eq "the hostile run starts" 0 "$?"
	assert_scope_server_pinned
	local pane pos_scope pos_cgroup escapee child
	pane=$(record_value PANE_PID)
	assert_ne "the pane is alive for the report" "" "$pane"
	wait_file "$CASE_DIR/keep-pos/child.pid" 50
	child=$(cat "$CASE_DIR/keep-pos/child.pid" 2>/dev/null)
	wait_file "$CASE_DIR/keep-pos/escapee.pid" 50
	escapee=$(cat "$CASE_DIR/keep-pos/escapee.pid" 2>/dev/null)
	assert_ne "the pane child started" "" "$child"
	assert_ne "the setsid escapee started" "" "$escapee"
	pos_scope=$(record_value SCOPE_UNIT)
	pos_cgroup=$(record_value CGROUP_PATH)
	# (a) The record matches what the pane reported before it opened the gate
	# (task 6.1). On the pinned scope-capable server the pane reports a dedicated
	# scope, so an empty record fails here instead of skipping.
	assert_scope_record_against_pane_report "$CASE_DIR/keep-pos" "$pos_cgroup" "$pos_scope"
	# (b)+(c) Recovery on the two-stage timeout while the pane is alive: the
	# scope path is identified by the shim marker plus the absence of scope
	# residue and the 124 exit.
	wait_runner
	local posout pos_mem
	posout=$(cat "$CASE_DIR/run-pos.log")
	# The hostile PATH keeps awk, so the timeout notice really read
	# MemAvailable: an empty mem value would slip through the exit-code, shim
	# and residue checks (task 5.2, d-verify3 W-4).
	pos_mem=$(printf '%s\n' "$posout" | grep -o 'mem_available_kb=[0-9][0-9]*' | head -n 1 | cut -d= -f2)
	assert_ne "the hostile timeout notice reports mem_available_kb as a number" "" "$pos_mem"
	if [[ -n $pos_scope ]]; then
		assert_file_exists "the failing systemctl was reached from the hostile run" "$marker"
		assert_eq "the hostile run exits 124" 124 "$RUNNER_RC"
		assert_not_contains "no procs-remain is reported" "$posout" "procs-remain"
		assert_not_contains "no scope-pane residue is reported" "$posout" "reason=scope-pane"
		assert_dead "the setsid escapee was reaped through the scope" "$escapee"
		assert_dead "the pane child was reaped" "$child"
	else
		skip "no tmux-spawn scope observed under the hostile runner, so the scope path cannot be identified"
		assert_dead "the pane child was reaped" "$child"
		kill -9 "$escapee" 2>/dev/null || true
	fi

	# The negative run: a fresh tmux server the hostile runner starts itself. The
	# user bus must be unreachable there for the server to be scope-less:
	# libsystemd falls back to $DBUS_SESSION_BUS_ADDRESS, so it is unset for this
	# run only (measured on a systemd host: with it unset and $XDG_RUNTIME_DIR
	# empty the pane stays in the server cgroup; with the bus reachable the pane
	# lands in tmux-spawn-*.scope).
	local negtmux="$CASE_DIR/tmux-neg"
	mkdir -p "$negtmux"
	local neg_lines=(
		"$(printf 'export PATH=%q' "$farm")"
		"$(printf 'export XDG_RUNTIME_DIR=%q' "$runtime")"
		"$(printf 'export TMUX_TMPDIR=%q' "$negtmux")"
		'unset DBUS_SESSION_BUS_ADDRESS'
	)
	local neg_wrapper
	neg_wrapper=$(pane_report_wrapper "$CASE_DIR/hostile-neg.sh" "${neg_lines[@]}")

	sleep 300 &
	local pre=$!
	CLEANUP_PIDS+=("$pre")

	# The shim baseline is read before the negative run starts, and a missing
	# marker file stays distinct from zero calls (task 5.3, d-verify3 W-2):
	# the positive run either created the marker (scope hosts) or never will
	# (scope-less hosts), and the negative run must not change it either way.
	local marker_before marker_after
	marker_before=$(shim_marker_count "$marker")

	VERIFY="$neg_wrapper"
	start_run "$CASE_DIR/run-neg.log" --session hostneg --temp "$CASE_DIR/keep-neg" -- bash -c "$PANE_LOAD_CMD"
	assert_eq "the negative run starts" 0 "$?"
	local negpane neg_scope neg_cgroup
	negpane=$(record_value PANE_PID)
	wait_file "$CASE_DIR/keep-neg/child.pid" 50
	child=$(cat "$CASE_DIR/keep-neg/child.pid" 2>/dev/null)
	wait_file "$CASE_DIR/keep-neg/escapee.pid" 50
	escapee=$(cat "$CASE_DIR/keep-neg/escapee.pid" 2>/dev/null)
	neg_scope=$(record_value SCOPE_UNIT)
	neg_cgroup=$(record_value CGROUP_PATH)
	# This run has to be on its own server, not on the one the suite started;
	# otherwise the empty record would only show that no server was reached.
	assert_ne "the negative run joined a server of its own" "$KEEPER_SERVER_PID" "$(record_value TMUX_SERVER_PID)"
	# The record against the pane's own report (task 6.1): the pane of this server
	# reports no dedicated scope, so the record must hold exactly what it reported
	# and stay empty in SCOPE_UNIT.
	assert_scope_record_against_pane_report "$CASE_DIR/keep-neg" "$neg_cgroup" "$neg_scope"

	# The session-id path, asserted on its own: recovery on the two-stage timeout
	# while the pane is alive (no kill-session). The pane is its own session leader,
	# so what keeps the pre-pane process alive is the session match: it is not a
	# member of the pane's session. The pane child ignores HUP (PANE_LOAD_CMD), so
	# the kill-session at the tail of recover could not have killed it either; only
	# the session scan can. The setsid escapee is out of reach and reported.
	# kill_scope is never entered, so the shim marker does not grow.
	#
	# What this case cannot show: a process that is inside the pane's session and
	# started before the pane cannot exist, so the start-time half of the recovery
	# condition is not reachable here. It is covered by case_pid_reuse_not_killed
	# and case_check_pid_reuse_not_residue, which shift the recorded start time
	# (task 6.3, d-verify4 W-2).
	wait_runner
	local negout
	negout=$(cat "$CASE_DIR/run-neg.log")
	assert_eq "the negative run exits 1 on the escapee residue" 1 "$RUNNER_RC"
	assert_alive "the pre-pane process survives (outside the pane's session)" "$pre"
	assert_dead "the same-session child was reaped although it ignores HUP" "$child"
	assert_dead "the pane was reaped" "$negpane"
	assert_contains "the escapee is reported" "$negout" "kind=process id=$escapee reason=escapee"
	marker_after=$(shim_marker_count "$marker")
	assert_eq "the negative run never reached kill_scope" "$marker_before" "$marker_after"

	kill -9 "$escapee" 2>/dev/null || true
	kill -9 "$pre" 2>/dev/null || true
	wait "$pre" 2>/dev/null
	TMUX_TMPDIR="$negtmux" tmux kill-server >/dev/null 2>&1 || true
	VERIFY="$saved_verify"
	stop_scope_server
}

case_gate_timeout_epipe() {
	case_dir gate-timeout-epipe
	write_timeout_config 2
	# EPIPE regression (task 4.4): the pane side (cmd_gate) gives up after
	# GATE_TIMEOUT_SECONDS=10 and exits, closing the fifo read end. A runner copy
	# that pauses between the gate open and `go` then writes `go` into a fifo
	# with no reader. The runner must not die from SIGPIPE (exit 141): the PIPE
	# trap keeps it alive, `|| gate_open=0` keeps `set -e` away, and the run ends
	# through recover -> finalize_record with the clean classification.
	local runner="$CASE_DIR/runner-slow-gate.sh"
	awk '{print} index($0, "exec 4>\"$FIFO_PATH\"") {print "\tsleep 11"}' "$VERIFY" >"$runner"
	assert_eq "the runner copy has exactly one injected pause" 1 "$(grep -c 'sleep 11' "$runner")"
	local saved_verify=$VERIFY
	VERIFY="$runner"
	start_run "$CASE_DIR/run.log" --session epiper -- sleep 300
	assert_eq "the slow-gate run starts" 0 "$?"
	VERIFY="$saved_verify"
	wait_runner
	# If `go` had reached a live gate, the command would run and the two-stage
	# timeout would exit 124; without the PIPE trap the runner would die with
	# 141. Neither happened: the run ended clean through the recovery path.
	assert_ne "the runner did not die from SIGPIPE" 141 "$RUNNER_RC"
	assert_eq "the run ends with the clean classification" 0 "$RUNNER_RC"
	assert_eq "the record is finalised (STATUS)" "clean" "$(record_value STATUS)"
	assert_eq "the record is finalised (PHASE)" "done" "$(record_value PHASE)"
}

case_timeout_no_extension() {
	case_dir timeout-no-extension
	write_timeout_config 2
	local t0
	t0=$(now_ms)
	start_run "$CASE_DIR/run.log" --session noext -- sleep 300
	assert_eq "run starts" 0 "$?"
	wait_runner
	local elapsed
	elapsed=$(($(now_ms) - t0))
	assert_eq "run exits 124" 124 "$RUNNER_RC"
	assert_contains "the timeout names stage 1" "$(cat "$RUN_LOG")" "stage=1"
	assert_between "recovery happens after the extension wait" 3500 7500 "$elapsed"
}

case_timeout_extended() {
	case_dir timeout-extended
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session ext -- sleep 300
	assert_eq "run starts" 0 "$?"
	wait_output "$RUN_LOG" "timeout-stage1" 60
	bash "$VERIFY" extend --session "$SESSION" --seconds 3 >"$CASE_DIR/extend.log" 2>&1
	local extend_rc=$?
	local t_accepted
	t_accepted=$(now_ms)
	assert_eq "extend is accepted" 0 "$extend_rc"
	wait_runner
	local elapsed
	elapsed=$(($(now_ms) - t_accepted))
	assert_eq "run exits 124" 124 "$RUNNER_RC"
	assert_contains "the timeout names stage 2" "$(cat "$RUN_LOG")" "stage=2"
	assert_between "recovery happens after the extended timeout" 2500 5500 "$elapsed"
}

case_extend_rejected() {
	case_dir extend-rejected
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session rejected -- sleep 300
	assert_eq "run starts" 0 "$?"
	bash "$VERIFY" extend --session "$SESSION" --seconds 3 >"$CASE_DIR/early.log" 2>&1
	local early_rc=$?
	assert_ne "extend before the wait is rejected" 0 "$early_rc"
	wait_output "$RUN_LOG" "timeout-stage1" 60
	bash "$VERIFY" extend --session "$SESSION" --seconds 3 >"$CASE_DIR/accept.log" 2>&1
	assert_eq "extend during the wait is accepted" 0 "$?"
	bash "$VERIFY" extend --session "$SESSION" --seconds 5 >"$CASE_DIR/again.log" 2>&1
	local again_rc=$?
	assert_ne "a second extend is rejected" 0 "$again_rc"
	assert_eq "the accepted stage-2 seconds are unchanged" 3 "$(record_value STAGE2_SECONDS)"
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0 after kill-session" 0 "$RUNNER_RC"
}

case_kill_session_during_wait() {
	case_dir kill-session-during-wait
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session killd -- sleep 300
	assert_eq "run starts" 0 "$?"
	wait_output "$RUN_LOG" "timeout-stage1" 60
	local t0
	t0=$(now_ms)
	tmux kill-session -t "=$SESSION"
	wait_runner
	local elapsed
	elapsed=$(($(now_ms) - t0))
	assert_eq "run exits 0" 0 "$RUNNER_RC"
	assert_between "recovery is quick during the wait" 0 2000 "$elapsed"
}

case_timeout_with_residue() {
	case_dir timeout-with-residue
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session timeoutres -- bash -c \
		'setsid sleep 300 & echo $! > "$SPIRITS_VERIFY_TMPDIR/escapee.pid"; sleep 300'
	assert_eq "run starts" 0 "$?"
	local temp escapee
	temp=$(record_value TEMP_PATH)
	wait_file "$temp/escapee.pid" 50
	escapee=$(cat "$temp/escapee.pid" 2>/dev/null)
	assert_ne "the escapee started" "" "$escapee"
	# The scope path would also kill the setsid process through the cgroup, so
	# force the session-id path to exercise the residue report. escapee.pid is
	# written by the pane command, so this rewrite lands after the record the
	# runner finalises before `go` and is not overwritten by it.
	force_session_path
	wait_runner
	assert_eq "run exits 1 on residue" 1 "$RUNNER_RC"
	local out
	out=$(cat "$RUN_LOG")
	assert_contains "the timeout is reported" "$out" "timeout session=$SESSION"
	assert_contains "stage 1 is reported" "$out" "stage=1"
	assert_contains "the residue is reported" "$out" "residue session=$SESSION"
	kill -9 "$escapee" 2>/dev/null || true
}

case_extend_after_deadline() {
	case_dir extend-after-deadline
	write_timeout_config 2
	start_run "$CASE_DIR/run.log" --session lateext -- sleep 300
	assert_eq "run starts" 0 "$?"
	wait_output "$RUN_LOG" "timeout-stage1" 60
	# The record is the single source of truth, so age the recorded deadline to
	# test the extend-side check deterministically (design D6).
	local past
	past=$(($(date +%s) - 1))
	sed -i "s|^EXTEND_DEADLINE=.*|EXTEND_DEADLINE='$past'|" "$RECORDS/$SESSION.env"
	bash "$VERIFY" extend --session "$SESSION" --seconds 3 >"$CASE_DIR/extend.log" 2>&1
	local extend_rc=$?
	assert_ne "extend after the deadline is rejected" 0 "$extend_rc"
	assert_eq "no second stage was accepted" "" "$(record_value STAGE2_SECONDS)"
	wait_runner
	assert_eq "run exits 124" 124 "$RUNNER_RC"
	assert_contains "the timeout names stage 1" "$(cat "$RUN_LOG")" "stage=1"
}

case_temp_and_port_released() {
	case_dir temp-and-port-released
	local port
	port=$(free_port)
	start_run "$CASE_DIR/run.log" --session port --port "$port" \
		-- bun "$SERVE_STATIC" --port "$port"
	assert_eq "run starts" 0 "$?"
	local i
	for ((i = 0; i < 50; i++)); do
		test_port_listening "$port" && break
		sleep 0.1
	done
	if test_port_listening "$port"; then ok "the declared port is listening"; else not_ok "the declared port is listening"; fi
	local temp
	temp=$(record_value TEMP_PATH)
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 0" 0 "$RUNNER_RC"
	if test_port_listening "$port"; then not_ok "the declared port is released"; else ok "the declared port is released"; fi
	assert_dir_absent "the automatic temporary directory is removed" "$temp"
}

case_explicit_temp_kept() {
	case_dir explicit-temp-kept
	mkdir -p "$CASE_DIR/keep"
	start_run "$CASE_DIR/run.log" --session explicit --temp "$CASE_DIR/keep" \
		-- bash -c 'printf hi > "$SPIRITS_VERIFY_TMPDIR/file"; sleep 1'
	assert_eq "run starts" 0 "$?"
	wait_runner
	assert_eq "run exits 0" 0 "$RUNNER_RC"
	assert_file_exists "the file in the explicit temp remains" "$CASE_DIR/keep/file"
	assert_dir_exists "the explicit temp remains" "$CASE_DIR/keep"
}

case_held_temp_kept() {
	case_dir held-temp-kept
	cat >"$CASE_DIR/hold.sh" <<'SH'
#!/usr/bin/env bash
: > "$SPIRITS_VERIFY_TMPDIR/hold"
setsid bash -c 'exec 9<"$SPIRITS_VERIFY_TMPDIR/hold"; sleep 300' &
echo $! > "$SPIRITS_VERIFY_TMPDIR/holder.pid"
wait
SH
	start_run "$CASE_DIR/run.log" --session held -- bash "$CASE_DIR/hold.sh"
	assert_eq "run starts" 0 "$?"
	local temp
	temp=$(record_value TEMP_PATH)
	wait_file "$temp/holder.pid" 50
	local holder
	holder=$(cat "$temp/holder.pid" 2>/dev/null)
	assert_ne "the holder started" "" "$holder"
	force_session_path
	tmux kill-session -t "=$SESSION"
	wait_runner
	assert_eq "run exits 1 on residue" 1 "$RUNNER_RC"
	assert_contains "the open temp file is reported" "$(cat "$RUN_LOG")" "kind=temp"
	assert_dir_exists "the held temporary directory is kept" "$temp"
	kill -9 "$holder" 2>/dev/null || true
	rm -rf -- "$temp"
}

case_check_after_runner_kill() {
	case_dir check-after-runner-kill
	start_run "$CASE_DIR/run.log" --session killed -- sleep 300
	assert_eq "run starts" 0 "$?"
	sleep 0.5
	local pane temp
	pane=$(record_value PANE_PID)
	temp=$(record_value TEMP_PATH)
	kill -9 "$RUNNER_PID" 2>/dev/null || true
	wait "$RUNNER_PID" 2>/dev/null
	bash "$VERIFY" check --session "$SESSION" >"$CASE_DIR/check1.log" 2>&1
	assert_eq "check finds residue" 1 "$?"
	assert_contains "check reports the pane pid" "$(cat "$CASE_DIR/check1.log")" "id=$pane"
	tmux kill-session -t "=$SESSION" 2>/dev/null || true
	kill_all_session_members "$pane"
	rm -rf -- "$temp"
	sleep 0.3
	bash "$VERIFY" check --session "$SESSION" >"$CASE_DIR/check2.log" 2>&1
	assert_eq "check is clean after manual recovery" 0 "$?"
	assert_contains "check prints the clean line" "$(cat "$CASE_DIR/check2.log")" "clean session=$SESSION"
}

case_check_skips_clean() {
	case_dir check-skips-clean
	start_run "$CASE_DIR/run.log" --session cleanrec -- sleep 1
	assert_eq "run starts" 0 "$?"
	wait_runner
	assert_eq "run exits 0" 0 "$RUNNER_RC"
	bash "$VERIFY" check >"$CASE_DIR/check1.log" 2>&1
	assert_eq "check without arguments exits 0" 0 "$?"
	assert_eq "clean records are not reported" "clean" "$(cat "$CASE_DIR/check1.log")"
	bash "$VERIFY" check --session "$SESSION" >"$CASE_DIR/check2.log" 2>&1
	assert_eq "check with the session exits 0" 0 "$?"
	assert_eq "check prints the clean line" "clean session=$SESSION" "$(cat "$CASE_DIR/check2.log")"
}

case_check_prune() {
	case_dir check-prune
	start_run "$CASE_DIR/clean.log" --session pruneclean -- sleep 1
	assert_eq "clean run starts" 0 "$?"
	wait_runner
	local clean_rec="$RECORDS/$SESSION.env"
	start_run "$CASE_DIR/dirty.log" --session prunedirty -- sleep 300
	assert_eq "dirty run starts" 0 "$?"
	sleep 0.5
	local dirty_rec="$RECORDS/$SESSION.env"
	local pane temp
	pane=$(record_value PANE_PID)
	temp=$(record_value TEMP_PATH)
	kill -9 "$RUNNER_PID" 2>/dev/null || true
	wait "$RUNNER_PID" 2>/dev/null
	bash "$VERIFY" check --prune >"$CASE_DIR/prune.log" 2>&1
	assert_eq "check --prune exits 1 while residue remains" 1 "$?"
	assert_file_absent "the clean record is pruned" "$clean_rec"
	assert_file_exists "the residue record remains" "$dirty_rec"
	tmux kill-session -t "=$SESSION" 2>/dev/null || true
	kill_all_session_members "$pane"
	rm -rf -- "$temp"
}

case_check_pid_reuse_not_residue() {
	case_dir check-pid-reuse-not-residue
	setsid sleep 300 &
	local leader=$!
	CLEANUP_PIDS+=("$leader")
	sleep 0.2
	if ! kill -0 "$leader" 2>/dev/null; then
		not_ok "the session leader did not stay alive"
		return 0
	fi
	local start
	start=$(awk '{print $22}' "/proc/$leader/stat" 2>/dev/null)
	if [[ -z $start ]]; then
		not_ok "the session leader start time is readable"
		return 0
	fi
	ok "the session leader start time is readable"
	write_fake_record reuse "PANE_PID='$leader'" "PANE_SESSION_ID='$leader'" "PANE_STARTTIME='$((start + 1))'"
	bash "$VERIFY" check --session reuse >"$CASE_DIR/check.log" 2>&1
	assert_eq "check exits 0 when the pid was reused" 0 "$?"
	local out
	out=$(cat "$CASE_DIR/check.log")
	assert_contains "the reused pid is reported" "$out" "reused pid=$leader"
	assert_not_contains "the reused process is not residue" "$out" "residue"
	kill -9 "$leader" 2>/dev/null || true
}

case_check_port_residue() {
	case_dir check-port-residue
	local port
	port=$(free_port)
	start_run "$CASE_DIR/run.log" --session portres --port "$port" \
		-- bun "$SERVE_STATIC" --port "$port"
	assert_eq "run starts" 0 "$?"
	local i
	for ((i = 0; i < 50; i++)); do
		test_port_listening "$port" && break
		sleep 0.1
	done
	if test_port_listening "$port"; then ok "the declared port is listening"; else not_ok "the declared port is listening"; fi
	kill -9 "$RUNNER_PID" 2>/dev/null || true
	wait "$RUNNER_PID" 2>/dev/null
	bash "$VERIFY" check --session "$SESSION" >"$CASE_DIR/check.log" 2>&1
	assert_eq "check finds residue" 1 "$?"
	local out
	out=$(cat "$CASE_DIR/check.log")
	assert_contains "the port residue is reported" "$out" "kind=port id=$port"
	assert_contains "the port residue has a reason" "$out" "reason=listen"
	local pane temp
	pane=$(record_value PANE_PID)
	temp=$(record_value TEMP_PATH)
	tmux kill-session -t "=$SESSION" 2>/dev/null || true
	kill_all_session_members "$pane"
	rm -rf -- "$temp"
}

case_check_dir_fail_closed() {
	case_dir check-dir-fail-closed
	mkdir -p "$CASE_DIR/elsewhere"
	ln -s "$CASE_DIR/elsewhere" "$RECORDS"
	bash "$VERIFY" check >"$CASE_DIR/check-symlink.log" 2>&1
	assert_eq "a symlinked records directory exits 2" 2 "$?"
	rm -f "$RECORDS"
	export SPIRITS_VERIFY_STATE_DIR="$CASE_DIR/state-link"
	ln -s "$CASE_DIR/elsewhere" "$CASE_DIR/state-link"
	bash "$VERIFY" check >"$CASE_DIR/check-state.log" 2>&1
	local rc=$?
	export SPIRITS_VERIFY_STATE_DIR="$CASE_DIR/state"
	assert_eq "a symlinked state directory exits 2" 2 "$rc"
}

# --- run ------------------------------------------------------------------------------------

run_case() {
	local fn=$1
	"$fn"
}

run_case case_usage_and_env
run_case case_records_before_command
run_case case_unique_session_name
run_case case_reap_signal_ignoring
run_case case_reap_on_interrupt
run_case case_keep_preexisting
run_case case_pid_reuse_not_killed
run_case case_setsid_escapee_reported
run_case case_timeout_stage1_notice
run_case case_scope_detection_matches_observed_cgroup
run_case case_systemctl_failure_still_reaps
run_case case_hostile_environment_recovery_paths
run_case case_gate_timeout_epipe
run_case case_timeout_no_extension
run_case case_timeout_extended
run_case case_extend_rejected
run_case case_kill_session_during_wait
run_case case_timeout_with_residue
run_case case_extend_after_deadline
run_case case_temp_and_port_released
run_case case_explicit_temp_kept
run_case case_held_temp_kept
run_case case_check_after_runner_kill
run_case case_check_skips_clean
run_case case_check_prune
run_case case_check_pid_reuse_not_residue
run_case case_check_port_residue
run_case case_check_dir_fail_closed

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
if [[ $FAIL -ne 0 ]]; then
	exit 1
fi
