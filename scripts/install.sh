#!/bin/sh
#
# spirits installer for Linux x86_64.
#
#   curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
#   VERSION=0.1.0 sh scripts/install.sh
#   curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh -s -- --uninstall
#
# POSIX sh only: no `local`, no `pipefail`. Progress and errors go to stderr; the success
# summary goes to stdout. The shell rc is never edited.

set -eu

# --- Constants ------------------------------------------------------------------------------

# GitHub repository that hosts the release artifacts.
OWNER="betiz0"
REPO="spirits"

# Release artifact name produced by scripts/build-binaries.ts.
ARTIFACT="spirits-linux-x64"

# Release tag prefix; the version in `VERSION` and `spirits --version` is appended to it.
TAG_PREFIX="spirits-v"

# Install location: $HOME/.spirits/bin/spirits. Never requires root.
INSTALL_DIR="$HOME/.spirits/bin"
INSTALLED_BINARY="$INSTALL_DIR/spirits"

# Data directory the default route stores in (packages/spirits/src/env-defaults.ts).
AGENT_DIR="$HOME/.spirits/agent"

# Managed Pi root: the official Pi and the spirits extension bundle the default route launches.
MANAGED_ROOT="$HOME/.spirits/managed-pi"

# Release asset holding the managed set's manifest, and the environment variable the binary reads to
# pin it. The installer pins the manifest of the tag it resolved, so the set always matches the
# binary it is installed next to (packages/spirits/src/constants.ts).
MANAGED_MANIFEST="spirits-managed-pi-manifest.json"
MANAGED_MANIFEST_URL_ENV="SPIRITS_MANAGED_PI_MANIFEST_URL"

# Backups root holding the one-time agent directory backup taken before the first managed launch.
BACKUP_DIR="$HOME/.spirits/backups"

# The OpenSpec CLI this installer can ask to place, next to the spirits binary. The launcher's own
# subcommand does the download, the sha256 check of the archive, and the placement; this script only
# decides whether to ask (design Decision 5).
OPENSPEC_BINARY="$INSTALL_DIR/openspec"

# Text the placed launcher prints when it has the subcommand. A launcher too old for it prints no such
# line, and the step is skipped rather than handing `openspec …` to the host.
OPENSPEC_HELP_MARKER="spirits openspec install"

# The control terminal the question is put on. It is not a parameter: pointing it at a file lets a pipeline
# place a binary nobody agreed to, which is the one thing this step may not do.
INSTALL_TTY="/dev/tty"

# Temporary directory prefix inside INSTALL_DIR. Shared contract with the self-update code
# (packages/spirits/src/constants.ts): `.spirits-tmp-<pid>`.
TMP_PREFIX=".spirits-tmp-"

# The two ways out of a managed install failure, shown together with the reason
# (packages/spirits/src/constants.ts: MANAGED_PI_REPAIR_COMMAND, MANAGED_PI_ROLLBACK_HINT).
REPAIR_COMMAND="spirits managed-pi repair"
FORK_FINAL_TAG="spirits-fork-final"
HOST_UPGRADE_DOC="docs/spirits-host-upgrade.md"

# Base URLs. Overridable for tests (fixture server).
API_BASE_URL="${SPIRITS_API_BASE_URL:-https://api.github.com}"
RELEASE_BASE_URL="${SPIRITS_RELEASE_BASE_URL:-https://github.com}"

# --- Helpers --------------------------------------------------------------------------------

log() {
	printf '%s\n' "$*" >&2
}

fail() {
	printf 'Error: %s\n' "$*" >&2
	exit 1
}

# Extract the scalar after `"key": ` on a pretty-printed JSON line, dropping a trailing comma.
json_scalar() {
	value=${1#*: }
	value=${value%,}
	value=${value#\"}
	value=${value%\"}
	printf '%s' "$value"
}

# Read a pretty-printed GitHub releases array on stdin and print the first stable `spirits-v*`
# tag (draft and prerelease entries excluded). The API returns releases newest first.
first_stable_spirits_tag() {
	in_release=0
	tag=""
	draft=""
	prerelease=""
	while IFS= read -r line; do
		case "$line" in
			"  {"*)
				if [ "$in_release" = 1 ] && [ "$draft" = "false" ] && [ "$prerelease" = "false" ]; then
					case "$tag" in
						"$TAG_PREFIX"*)
							printf '%s\n' "$tag"
							return 0
							;;
					esac
				fi
				in_release=1
				tag=""
				draft=""
				prerelease=""
				;;
			'    "tag_name": '*)
				tag=$(json_scalar "$line")
				;;
			'    "draft": '*)
				draft=$(json_scalar "$line")
				;;
			'    "prerelease": '*)
				prerelease=$(json_scalar "$line")
				;;
		esac
	done
	if [ "$in_release" = 1 ] && [ "$draft" = "false" ] && [ "$prerelease" = "false" ]; then
		case "$tag" in
			"$TAG_PREFIX"*)
				printf '%s\n' "$tag"
				return 0
				;;
		esac
	fi
	return 1
}

resolve_tag() {
	if [ -n "${VERSION:-}" ]; then
		printf '%s%s\n' "$TAG_PREFIX" "$VERSION"
		return 0
	fi
	log "Resolving the latest spirits release..."
	releases=$(curl -fsSL "$API_BASE_URL/repos/$OWNER/$REPO/releases?per_page=100") ||
		fail "Failed to fetch releases from $API_BASE_URL."
	tag=$(printf '%s\n' "$releases" | first_stable_spirits_tag) || tag=""
	if [ -z "$tag" ]; then
		fail "No stable spirits-v* release found. Retry with VERSION=<x.y.z>."
	fi
	printf '%s\n' "$tag"
}

check_platform() {
	os=$(uname -s)
	arch=$(uname -m)
	if [ "$os" != "Linux" ] || [ "$arch" != "x86_64" ]; then
		fail "このバージョンは Linux x86_64 専用です (検出: $os/$arch)。"
	fi
}

# Remove `.spirits-tmp-<pid>` directories whose owner process is gone. A live PID (including
# another user's; `kill -0` fails with EPERM there) is left alone. Runs after the platform and
# dependency checks and before version resolution, so `--uninstall` never touches the directory.
cleanup_stale_tmpdirs() {
	[ -d "$INSTALL_DIR" ] || return 0
	for entry in "$INSTALL_DIR"/"$TMP_PREFIX"*; do
		[ -e "$entry" ] || continue
		name=${entry##*/}
		pid=${name#"$TMP_PREFIX"}
		case "$pid" in
			''|0|*[!0-9]*) continue ;;
		esac
		if kill -0 "$pid" 2>/dev/null; then
			continue
		fi
		rm -rf "$entry" 2>/dev/null || true
	done
}

# Print the version from the installed binary's `--version` first line (`spirits <version> ...`).
# Returns non-zero when the binary is missing, exits non-zero, or prints an unexpected shape.
installed_version() {
	[ -x "$INSTALLED_BINARY" ] || return 1
	output=$("$INSTALLED_BINARY" --version 2>/dev/null) || return 1
	first_line=$(printf '%s\n' "$output" | head -n 1)
	case "$first_line" in
		'spirits '*) ;;
		*) return 1 ;;
	esac
	version=${first_line#spirits }
	version=${version%% *}
	[ -n "$version" ] || return 1
	printf '%s\n' "$version"
}

# True when a managed set is already selected. The `current` link is the only thing that makes a set
# startable, so it is what the same-version paths check.
managed_set_present() {
	[ -e "$MANAGED_ROOT/current" ]
}

# Ask about OpenSpec, and place it only on a yes. Every gate that fails ends the step in silence: anything
# already at the placement path (the spec's "already installed" case, which must not be asked again or
# overwritten, whatever its mode bits), a launcher without the subcommand, and a run with no controlling
# terminal to ask on. A failed placement is reported and dropped: the spirits binary and the managed set this
# run placed stay as they are, and the exit code stays 0.
#
# The placement path counts as taken by a link too, including one whose target is gone: the placement would
# rename over it and take whatever it points at with it, and `test -e` alone cannot see a link that is.
offer_openspec() {
	if [ -e "$OPENSPEC_BINARY" ] || [ -L "$OPENSPEC_BINARY" ]; then
		return 0
	fi
	help=$("$INSTALLED_BINARY" --help 2>/dev/null) || return 0
	case "$help" in
		*"$OPENSPEC_HELP_MARKER"*) ;;
		*) return 0 ;;
	esac
	# Is the terminal there at all? A run with no controlling terminal ends here, so nothing is printed about
	# a question nobody can answer. The check runs in a subshell: on a failed redirection, `exec` would end
	# the shell that attempts it.
	if ! (: <"$INSTALL_TTY") 2>/dev/null; then
		return 0
	fi
	# Asked before being read: nobody waits behind a question they have not seen.
	log "Install the OpenSpec CLI next to spirits? [y/N]"
	answer=$(head -n 1 "$INSTALL_TTY" 2>/dev/null) || answer=""
	case "$answer" in
		[yY]*) ;;
		*)
			log "OpenSpec was not installed. Run \`spirits openspec install\` later."
			return 0
			;;
	esac
	rc=0
	output=$("$INSTALLED_BINARY" openspec install 2>&1) || rc=$?
	if [ "$rc" -ne 0 ]; then
		log "OpenSpec was not installed; spirits and its managed set were left as they are."
		printf '%s\n' "$output" >&2
		return 0
	fi
	printf '%s\n' "$output" >&2
	return 0
}

# Install the managed Pi set of the tag this run resolved. Placement is delegated to the binary this
# run just installed: it verifies the manifest's checksums, extracts the official Pi, writes the
# overlay and the installed state, and switches `current`. The installer keeps the release pinned by
# handing over the manifest URL of this tag, so the set can never come from a different release than
# the binary next to it.
install_managed_set() {
	log "Installing the managed Pi set for $tag..."
	if env "$MANAGED_MANIFEST_URL_ENV=$RELEASE_BASE_URL/$OWNER/$REPO/releases/download/$tag/$MANAGED_MANIFEST" \
		"$INSTALLED_BINARY" managed-pi install >&2; then
		return 0
	fi
	printf 'Error: spirits %s is installed, but the managed Pi set is not.\n' "$new_version" >&2
	printf 'Repair it with:\n  %s\n' "$REPAIR_COMMAND" >&2
	printf 'To go back to a previous spirits: move %s aside and restore a saved binary, or rebuild it from the %s tag.\n' \
		"$INSTALL_DIR" "$FORK_FINAL_TAG" >&2
	printf 'Steps: %s\n' "$HOST_UPGRADE_DOC" >&2
	printf 'The installed binary was left in place.\n' >&2
	return 1
}

# --- Main -----------------------------------------------------------------------------------

# Fail on an unsupported platform before reporting missing helper commands.
check_platform

if [ "${1:-}" = "--uninstall" ]; then
	printf 'To remove the spirits binary:\n  rm -f %s\n' "$INSTALLED_BINARY"
	printf 'To remove the managed Pi set the default route launches:\n  rm -rf %s\n' "$MANAGED_ROOT"
	printf 'To remove the agent directory backups:\n  rm -rf %s\n' "$BACKUP_DIR"
	printf 'To remove the data directory (settings, sessions, extensions):\n  rm -rf %s\n' "$AGENT_DIR"
	# The shared skills OpenSpec may have written belong to every agent product on this machine, so they
	# are named and never removed here.
	if [ -e "$OPENSPEC_BINARY" ] || [ -L "$OPENSPEC_BINARY" ]; then
		printf 'To remove the OpenSpec CLI:\n  rm -f %s\n' "$OPENSPEC_BINARY"
	fi
	printf 'If you added %s to your PATH, remove that line from your shell rc.\n' "$INSTALL_DIR"
	exit 0
fi

command -v curl >/dev/null 2>&1 || fail "curl is required."
command -v sha256sum >/dev/null 2>&1 || fail "sha256sum is required."

cleanup_stale_tmpdirs

tag=$(resolve_tag)
new_version=${tag#"$TAG_PREFIX"}

# `VERSION` requests an explicit placement (repair/reinstall) and always downloads. Without it, an
# install that is already current places nothing; an unreadable `--version` falls through to the
# download.
version_specified=0
if [ -n "${VERSION:-}" ]; then version_specified=1; fi
old_version=$(installed_version) || old_version=""
if [ "$version_specified" = 0 ] && [ -n "$old_version" ] && [ "$old_version" = "$new_version" ]; then
	# The default route needs the managed set. Fetch it here when it is missing so an install that
	# predates the default switch does not turn the next launch into an unannounced download.
	managed_set_present || install_managed_set || exit 1
	printf 'spirits %s is already up to date\n' "$new_version"
	offer_openspec
	exit 0
fi

mkdir -p "$INSTALL_DIR" || fail "Failed to create $INSTALL_DIR."
tmpdir="$INSTALL_DIR/$TMP_PREFIX$$"
mkdir -p "$tmpdir" || fail "Failed to create $tmpdir."
on_interrupt() {
	rm -rf "$tmpdir"
	exit 130
}
on_terminate() {
	rm -rf "$tmpdir"
	exit 143
}
trap 'rm -rf "$tmpdir"' EXIT
trap on_interrupt INT
trap on_terminate TERM

binary_url="$RELEASE_BASE_URL/$OWNER/$REPO/releases/download/$tag/$ARTIFACT"
checksum_url="$binary_url.sha256"
log "Downloading $tag from $binary_url..."
curl -fsSL -o "$tmpdir/$ARTIFACT" "$binary_url" || fail "Failed to download $binary_url."
curl -fsSL -o "$tmpdir/$ARTIFACT.sha256" "$checksum_url" || fail "Failed to download $checksum_url."

log "Verifying checksums..."
(cd "$tmpdir" && sha256sum -c "$ARTIFACT.sha256" >&2) ||
	fail "Checksum verification failed; nothing was installed."

# The binary is the only placement this script makes, and it is a rename of a complete file: a
# failure above leaves the installed executable in place.
chmod 755 "$tmpdir/$ARTIFACT" || fail "Failed to mark $tmpdir/$ARTIFACT executable."
mv -f "$tmpdir/$ARTIFACT" "$INSTALLED_BINARY" || fail "Failed to install $INSTALLED_BINARY."
rm -rf "$tmpdir"
trap - EXIT INT TERM

# The managed set follows the binary and is placed after it: a failure here costs the managed route,
# not the executable this run already verified and placed.
install_managed_set || exit 1

if [ -n "$old_version" ]; then
	printf '%s -> %s\n' "$old_version" "$new_version"
else
	printf 'Installed spirits %s\n' "$new_version"
fi
printf 'Installed to %s\n' "$INSTALLED_BINARY"
printf 'Installed the managed Pi set to %s\n' "$MANAGED_ROOT"
printf 'Start it with:\n  %s\n' "$INSTALLED_BINARY"

case ":$PATH:" in
	*":$INSTALL_DIR:"*)
		;;
	*)
		printf 'Add it to your PATH (append to your shell rc; the installer does not edit it):\n  export PATH="%s:$PATH"\n' "$INSTALL_DIR"
		;;
esac

if command -v bun >/dev/null 2>&1; then
	printf 'Bun %s found on PATH (extensions can resolve their dependencies).\n' "$(bun --version 2>/dev/null || printf '?')"
else
	printf 'Bun was not found on PATH. Bun is required separately for extension dependency resolution.\n'
fi

# The optional step runs last: nothing here can change what this run placed above it.
offer_openspec
