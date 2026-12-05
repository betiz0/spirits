# spirits

**English** | [日本語](README.ja.md) | [简体中文](README.zh.md) | [Deutsch (Schweiz)](README.de-CH.md)

spirits is an extension bundle plus a thin launcher for the official [Pi](https://github.com/earendil-works/pi) artifact. It reimplements the execution model of Prime Intellect's [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) in TypeScript/Bun, and it carries no Pi sources: `~/.spirits/managed-pi` holds the pinned official Pi release, and the compiled `spirits` binary verifies that set and starts it with the spirits extension loaded.

Instead of driving the model through a loop of individual tool calls, spirits gives it a persistent TypeScript REPL (`tsrepl`) as its main interface: the model writes TypeScript cells, keeps state across cells, calls host functions, and can start child agents recursively. Agents can also maintain their own memory, skills, and code-mode prompt across sessions (a "continual harness").

> **Status:** milestones M1–M4 are implemented: the persistent REPL, single-binary distribution, synchronous `rlm`, and the continual harness. M5 (Phase 2 enhancements) is decided by a dogfooding-based Go/No-Go gate. Releases are tagged `spirits-v*`; only Linux x86_64 is supported.

## Features

- **Persistent TypeScript REPL** — `tsrepl` is the main tool. Cells are transpiled with `Bun.Transpiler` and executed in a `node:vm` context; assignments to `globalThis` persist across cells. `return` / `out()` set the cell value, `print()` output is captured, errors are formatted with the failing line and an actionable hint, `use()` imports `node:` / `bun:` builtins and cwd-relative modules, and `tool()` calls other tools through the host pipeline.
- **Recursive child agents** — `await rlm("prompt")` runs a child agent in-process and returns its final answer as a string. Depth is capped (default 2), calls from one REPL are serialized, aborts propagate to the child, and every call records an `rlm_usage` entry for token and cost accounting.
- **Continual harness** — `note()` appends cross-session memory, `goal()` tracks the goal of the current branch, codemode tools manage skills (`spirits_skill_*`), and the agent can override its own code-mode prompt (`spirits_prompt_set`).
- **Session TODO and non-destructive clear** — `manage_todos` keeps a TODO list bound to the current session branch, shown as a panel between the editor and footer; `/spirits-clear` starts a fresh conversation branch while keeping the model, thinking level, and extension state.
- **Change-name completion** — in the input field, `%` opens pi's completion list of the un-archived OpenSpec change names (`openspec list --json` in the session's directory, read afresh for every completion request — nothing is held between keystrokes), narrows as you type, and replaces only that `%` word when you choose — Tab and Enter insert there, they do not submit the line. Leaving a naturally opened `%` word closes the list, and a confirmation writes only at the place the list was offered for; a list opened with Tab is the exception — pi re-asks it as forced, so past the word it can hand over to pi's file list and the next Enter inserts. A `%` counts only at a word boundary, so `100%` and `変更%` stay prose, a `%` inside an unterminated `@"…"` attachment stays pi's file path, and `@` / `/` completion is untouched; file names that begin with `%` are reached with `@`. When `openspec` is missing or the directory has no OpenSpec root, nothing is offered.
- **Dual model routing** — `/model spirits/auto` keeps one selection while every request is routed to a normal or a strong model. The two OpenSpec review and verify skills get the strong one (`models.strong` in settings), everything else the default model.
- **Single binary** — the launcher is compiled with `bun build --compile` and carries no Pi sources. It downloads the pinned host set on first launch, verifies every checksum, and then starts it; the machine needs neither Bun nor Node to run it.

## Install

Linux x86_64 (glibc) only. The installer verifies the SHA256 checksum before placing anything.

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

The binary is installed to `~/.spirits/bin/spirits`. Add it to `PATH` if needed:

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

Pin a version with `VERSION=0.1.0 sh ...`, check it with `spirits --version` (prints the spirits version and the embedded Bun version), and uninstall with `... | sh -s -- --uninstall` (the installer prints the `rm` commands; nothing is deleted automatically).

Update an installed binary with `spirits update`:

```sh
spirits update           # replace with the latest stable release, then install its managed set
spirits update self      # same thing, spelled explicitly
spirits update --force   # re-download even when already latest
```

`spirits update` verifies the SHA256 checksum and replaces `~/.spirits/bin/spirits` with an atomic rename, then installs the managed set of the release it updated to. It prints `spirits <version> is already up to date` when the installed version already matches the latest stable release (or is newer, e.g. a prerelease), and still re-installs the managed set. `PI_OFFLINE=1` (also `true` / `yes`) makes it refuse without network access. Update requests fail after 10 seconds without received data; set `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` (positive integer seconds) to override.

`spirits update` takes only those forms. `--all`, `--extensions`, `--models`, `-h`, an unknown option, and any positional other than `self` / `pi` are refused with a message and a non-zero exit code, because silently forwarding them would make an unhandled flag look like a finished update. **If you come from 0.7.x, use `spirits update`**: `spirits update --all` is no longer a self-update form.

The host and the spirits extension bundle follow the `spirits` release, so `spirits update` is also how you update them. Two things live outside it:

```sh
spirits managed-pi update                # the pinned host set, without touching the binary
~/.spirits/managed-pi/current/pi/pi update --extensions   # host packages and model catalogs
```

The second command runs on the host executable, and it has to: the launcher always loads the spirits bundle before your arguments, so `spirits -- update ...` is a prompt to the model, not a host command. The same applies to the host's other commands (`install`, `remove`, `uninstall`, `list`, `config`, `auth`, `mcp`): `spirits <command>` refuses them and prints the host path to run them on.

Re-running `install.sh` still works: with latest resolution it skips the download when the installed version matches, and prints `spirits <version> is already up to date`. Use `VERSION=x.y.z` to force a re-download and placement. The 0.1.0 binary predates self-update, so upgrading from 0.1.0 requires one `install.sh` run; after that, `spirits update` works.

Themes come from the host artifact. The launcher no longer places `~/.spirits/bin/theme/`; a directory left there by an older release is unused and can be removed.

The installer resolves the newest `spirits-v*` release. If no release is published yet, build from source (see [Development](#development)).

## Quick start

```sh
spirits
```

Ask the model to solve a task; it works through `tsrepl` cells:

```ts
// cells persist state through globalThis
globalThis.rows = await (await use("./load.ts")).load();

// delegate: the child runs its own REPL session
return await rlm("Summarize the rows and return JSON.");
```

Details, limits, and constraints are in [`packages/spirits/README.md`](packages/spirits/README.md).

## 実行面の振り分けとガード

モデルは 4 つの実行面のどれかを選ぶ。ファイルは `read` / `edit` / `write`、1 回の起動で終わり出力をそのまま読むコマンドは `bash`、出力をコードで扱う処理と使い捨てのコードは `tsrepl` のセル、そして `python` は実行面として置かない。選び方の基準はシステムプロンプトの規則に、遮られたときの行き先はガードのブロック理由に書く。

- 実装が python を通じて行われることを避ける。ここで禁じるのは実行方法としての python で、python で書かれたライブラリを使うことまで禁じない。実行者として `python` / `python3` / `pip` / `uv` / `pytest` を呼ぶのは対象プロジェクト自身の実行・テストでも止まり(`P3`)、他のランタイムから呼ばれる処理の中身は検査しない。ビルドもテストも python 実行になるプロジェクトでは、spirits は推奨しない。
- ガードは `bash` の呼び出しを `tool_call` で分類し、該当があれば block と 1 文の書き換え先を返すだけで、プロンプトへの注入・メッセージの破棄・後続ツールの取り下げはしない。利用者は `SPIRITS_ACTION_GUARD=warn`(記録だけ)または `off` で切り替える。
- この振り分けは実測に基づいている。直近 7 日のセッションログ 22 本・5,393 回の bash 呼び出しを数え、ガードを追加したときと同じ条件で分類し直して、見逃し・過検出・モデルの修正行動を測った結果を反映している。追加したもの: python 実行の禁止(`P3`)、`sed -n '<範囲>p'` による行範囲の表示を通し、シェルの `-c` と `eval` の中身の再分類、コマンド名と `nohup` のようなラッパの読み飛ばし。修正したもの: ブロック理由が行き先(read / edit / write / bash / tsrepl)を 1 文で言うようにした。

判定の条件と分類表は [`packages/spirits/README.md`](packages/spirits/README.md) のガードの節に置く。

## Bundled skills

spirits ships with skills that are available right after install. They are written at startup to `<agentDir>/bundled-skills/<spirits version>/` and handed to pi's skill search; they are never placed in `<agentDir>/skills/`.

- The bundled skills are:
  - `sprt-architecture-guards` measures a TypeScript repository and generates the convention source of truth plus checks that run in that repository's test runner.
  - `sprt-opsx-intent` writes `intent.md` inside a propose run, after it creates a new change and before the proposal. Started manually, it only reads.
  - `sprt-opsx-verify-deep` verifies an OpenSpec change deeply, independently of the default verification (verify2).
  - `sprt-opsx-review-change` reviews an OpenSpec change before `/opsx-apply` and returns a YES/NO verdict on starting implementation.
- Start a bundled skill explicitly, for example with `/skill:sprt-architecture-guards`. Most bundled skills carry `disable-model-invocation: true`, so the model never selects them automatically; `sprt-opsx-review-change` is an exception and may be selected by the model.
- A user skill with the same name in `<agentDir>/skills/<name>/` always wins. pi keeps the user version and prints a collision warning; the bundled copy is skipped.
- Disable all bundled skills with `SPIRITS_BUNDLED_SKILLS=0` (unset or any other value keeps them enabled). Nothing is written and no skill path is supplied.
- After a spirits update, start spirits again to get the new contents: the bundled contents are embedded in the running binary, so `/reload` only rewrites the tree of the version that is already running. A previous version directory is removed on write only after it has not been used for 7 days.
- `bundled-skills/` is managed by spirits. Do not edit files there; keep your own skills in `<agentDir>/skills/`.

## Verification reports

`/opsx-verify` and `/skill:sprt-opsx-verify-deep` leave their final reports on disk as evidence for the archive decision. The model passes only the report body, through the `spirits_verify_report_save` tool, which the model sees only while one of those verification steps is open; spirits decides the destination and the file name. The layer is registered as `spirits:verify` in [`docs/architecture/convention-registry.md`](architecture/convention-registry.md).

- The destination is the change the **verification pinned**: the name typed with `/opsx-verify <name>`, or answered exactly when the verification asks which change — an answer pins it only while the verification step is still open, which is `/opsx-verify` in a routed (`spirits/auto`) session. The deep verification (`continuing: false`) and any session on a physical model need the change name on the opening line. The name is resolved through the openspec CLI and the report is saved directly in that change's directory. A model cannot point a save at another change, and a save while no target is pinned is refused before anything is written.
- File names are sequential per verification type — `verify1.md`, `verify2.md`, … and `d-verify1.md`, … (highest existing number plus one; a gap is not filled). An existing report is never overwritten, and a saved file is either complete or absent.
- A verification run that ends without a save is not treated as complete: an interactive or RPC session is asked to save **once**, and if that ends unsaved too a warning says so and nothing is asked again. An aborted run is never asked, and a verification step restored by `/reload` is never asked.
- A verification whose target was never pinned ends with no report to show for it. That is said **once** — the report is not on disk, and reopening with the change named (`/opsx-verify <change>`, `/skill:sprt-opsx-verify-deep <change>`) is how to get one — because no later answer can pin it: the deep verification closes its step at its own settle, and a session on a physical model closes it at the answer itself.
- The same save applies in `print` / `json` modes — same tool, same rules — where the unsaved notice goes to stderr instead of an extra request, so stdout and the JSON event stream keep their shape.
- The enforcement uses host extension API only, not the OpenSpec-generated prompt files, so regenerating `.pi/prompts/opsx-verify.md` does not lose it. On hosts without the tool (a skill copied to another pi), the skills fall back to plain output.

## Model routing

Only two OpenSpec workflow steps ask for a stronger model: the change review skill `sprt-opsx-review-change` and the deep verification skill `sprt-opsx-verify-deep`. Instead of switching models by hand and forgetting to switch back, select one model and let spirits route each request.

- Select the routing model with `/model spirits/auto`. Nothing else changes: the default model settings, `--model`, and the behaviour of `/model` stay as they are, and a session with a physical model selected is never routed.
- Configure the strong target in `settings.json` (`~/.spirits/agent/settings.json`, or `.pi/settings.json` in the project):

  ```json
  { "models": { "strong": "anthropic/claude-opus-4-7" } }
  ```

  A bare model id (`"claude-opus-4-7"`) resolves against the current default provider. Write `models.strong` as `provider/id` anyway: saving a default model in Pi (`/model`, then Ctrl+S) can move the default provider to `spirits`, and a provider-less strong then resolves to nothing. `models` is a spirits key, and pi keeps it when it saves other settings.
- propose, apply, verify, and archive run as **normal** on the default provider and model. If the default cannot be resolved, the model of the latest successful response takes over with one notice. Requests made while `sprt-opsx-review-change` or `sprt-opsx-verify-deep` runs go as **strong**, and the role returns to the locked role when the run settles, including after an Escape abort or an error.
- Lock a role with `/spirits-role <normal|strong>`: the lock holds for later prompts and releases when you lock the other role; a `/reload` and a reopen read the session's own role record back, so a lock pressed in the session survives both, and `models.role` is the default only for a session that has recorded no lock. While a physical model is selected there is no routing and the badge reads `[off]` (`/spirits-role status` names the model it is off because of); the lock takes effect from the requests made after switching back to `spirits/auto`. Selecting that model is the host's own operation — `/model`, whose scope may first have to be switched to all models, or `/scoped-models` — because a session limited to a list of its own does not offer anything outside it. `/spirits-role status` names whichever of those your session can run, or the reason it can run none of them — a session whose catalog never registered `spirits/auto` has no operation to be handed.
- The settings list (`/spirits-role` with no arguments) opens with `role lock`, then both roles' model and thinking, then the steps. There is no action row and no blank separator in front of the settings: every row is a setting, and pressing Enter on one opens its candidates. Every ordinary edit writes to **pi's global settings file** (`~/.spirits/agent/settings.json`) the moment you confirm it, and to nothing else — no project file, no session record. The `role lock` row is the exception: it changes the session's lock, records that lock in the session as `spirits_role`, and writes `models.role` to the same global file. The list reloads once when it closes, and only when a write actually reached the settings file: a list you only looked through, and an edit the file never took, cost no reload. That reload is what makes the writes effective. If the host refuses that reload the notice says the settings landed and the reload did not finish. A file that refuses an edit leaves the list open with the reason on that row. Until the list closes, a row shows the global value you just wrote, and the reload at close is what makes it effective: where a trusted project's `.pi/settings.json` sets the same key, the rows and `/spirits-role status` go back to the project's value after that reload.
- Defaults are Pi's own operation, not a spirits one. To save the **default model**, run `/model` with no arguments, pick a candidate, and press Ctrl+S (`app.models.save`); the line under the selector says `set as default`.
- The **default thinking level** is saved separately, on `/thinking`'s selection screen with Ctrl+S (`app.thinking.save`). Saving a model does not change the thinking default, and saving a thinking level does not change the model.
- Before making `spirits/auto` the saved default, set a `models.normal` that a new session can resolve from the global settings alone — for example `/spirits-role normal model <provider/id>`, which writes it immediately. Keep a physical model in `defaultProvider` / `defaultModel` if you want a new session to answer without routing.
- Outside a terminal there is no selector to press: persistence goes through `settings.json` directly, and the model a session starts on goes through `--model`. `--model` changes the selection and writes nothing, and `defaultProvider` / `defaultModel` are read only at startup, so the way to check an edit is the file or `/spirits-role status` in a session that reloads it.
- Without `models.strong` everything stays normal in silence. A configured strong target that cannot be used (unknown id, provider without credentials) falls back to normal and says so once per run.
- The extension's status line shows what the **next** request would run on, not what the last one did. It is redrawn whenever the state behind it can have changed: at a session start, when you send input, when you move between branches, when you lock a role, when a run settles, and when the host's model or thinking level selection changes. The states are `[normal]` or `[strong]` with the thinking level the request asks for when one resolves (`[strong high]`), `[off]` while a physical model is selected, and `[!]` when the routing is in force and nothing resolves to a model at all.
- Beside the role, on its own status key, the footer names the physical model that would answer, as its id without the provider and cut to 24 characters (`abcdefghijklmnopqrstuvw…`). Nothing is named there while the routing is off or when no model resolves, because the host's own stats line already names the model a session sits on.
- A step that continues past its run comes back when you reopen the session that was in one (`--resume`, a fork, or a start at the end of the branch), and the badge is drawn from it, so the first prompt after the reopen runs on the role that step set. Hand-edits to `settings.json` reach the badge and the routing through a reload (`/reload`), because the running extension reads the settings once when it loads.
- Lock a role with `/spirits-role <normal|strong>`, and inspect the whole picture with `/spirits-role status`, which prints the routing state, the lock, the running step, the last request, and the resolved `normal` / `strong` targets.

## Known limitations

- A synchronous loop that starts after an `await` cannot be interrupted: timeout does not fire and the whole process stops responding (restart required).
- Linux x86_64 only.
- The role badge is drawn on the extension's own status line, not inside the host's footer, so it sits on its own line under the model line and shares neither the host's position nor its clearing. Role commands are `/spirits-role ...` (the host's `/model` takes no role argument); `/spirits-role status` reports the routing, the model the session holds, the lock, the running step, the last request, and the resolved targets.
- Starting a step that expects a role, on a session that holds a physical model, asks first: the dialog says the role will not be used and how to put the routing back in force, and waits 10 seconds. Letting it run out, or choosing to continue, sends the input; choosing to stop it, or pressing Escape, sends nothing and puts the step back where the input found it. The ask is on an interactive terminal only, and never for input another extension sent, so a scripted session is not held up.
- The host's model list carries the routing model as `spirits  auto` (`--list-models` shows it with a zero context window, because it resolves per request).
- The host's own commands are not reachable through `spirits`: `spirits update <other args>`, `spirits install`, `spirits list`, and the rest are refused with the host executable path, because the launcher loads the spirits bundle first and the host dispatches a command only from its own first argument.
- Updates replace the binary in place (`spirits update`) or via the installer; there is no background or startup update check.
- `rlm` is synchronous and serialized. Async fan-out is evaluated in M5.
- Configuration, sessions, and auth live in `~/.spirits/agent/` (or `SPIRITS_CODING_AGENT_DIR`, which must name that directory). External extensions go to `~/.spirits/agent/extensions/`.
- **BREAKING**: the old `PI_CODING_AGENT_DIR` variable is no longer read. The default `~/.spirits/agent/` is unchanged, so existing data keeps working.
- **BREAKING**: the compiled binary no longer reads `.env`, `.env.local`, or `.env.<NODE_ENV>` files from the start directory. Set API keys and other variables in the shell (`export ANTHROPIC_API_KEY=...` or `export SPIRITS_...`) or inline before the command instead.
- Install telemetry and Pi-attributed provider headers are off by default. `settings.json` cannot enable them; use `PI_TELEMETRY=1` to opt in.
- The first launch needs network access once: it downloads the pinned host tarball (58,977,130 bytes for Pi 1.6.0) and the spirits bundle into `~/.spirits/managed-pi`, which takes 182 MB on disk afterwards. Later launches verify the set locally, and `spirits managed-pi repair` rebuilds it. `PI_OFFLINE=1` applies to `spirits update`, not to the managed set.

## Security

Model-generated code runs with the same OS user privileges as the spirits process. The vm context and `node:vm` are not a security boundary. For untrusted repositories or automation, run spirits in an isolated environment, following Pi's containerization guidance. Remote imports through `use()` are rejected by default.

## Development

Requirements: Bun >= 1.4.0 (1.4.2 or newer recommended). Node.js is used only by the lockfile gate and a few scripts.

```sh
git clone https://github.com/betiz0/spirits.git
cd spirits
bun install --frozen-lockfile   # one workspace, one bun.lock
bun run check                   # biome + scripts tsc + packages/spirits tsc, never rewrites
bun run fix                     # the rewriting variant
cd packages/spirits && bun test
```

Run the development build:

```sh
# from the repository root
bun packages/spirits/bin/spirits.ts
```

A source run does not fetch anything, so it needs a managed set first:

```sh
bun packages/spirits/bin/spirits.ts managed-pi install
# or point at a local build of the two inputs
SPIRITS_MANAGED_PI_MANIFEST_URL=http://host/manifest.json bun packages/spirits/bin/spirits.ts -- --version
```

The host types come from the pinned `@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui` devDependencies, so `tsc` checks the extension against the same declarations the host ships. Building the launcher needs no Pi sources: `bun scripts/build-binaries.ts --version <version>` compiles only `packages/spirits/bin/spirits.ts`.

Set `SPIRITS_DEV=1` to log each cell's description, duration, and result kind to stderr.

## Documentation

- Overall design: [`docs/spirits-design.md`](docs/spirits-design.md)
- Launch routes and the managed set: [`docs/spirits-default-launch.md`](docs/spirits-default-launch.md), [`docs/spirits-managed-pi.md`](docs/spirits-managed-pi.md)
- Host version upgrades and rollback: [`docs/spirits-host-upgrade.md`](docs/spirits-host-upgrade.md)
- Phase designs: [`docs/spirits-m1-repl.md`](docs/spirits-m1-repl.md), [`docs/spirits-m2-distribution.md`](docs/spirits-m2-distribution.md), [`docs/spirits-m3-rlm.md`](docs/spirits-m3-rlm.md), [`docs/spirits-m4-harness.md`](docs/spirits-m4-harness.md), [`docs/spirits-m5-phase2.md`](docs/spirits-m5-phase2.md)
- Package details: [`packages/spirits/README.md`](packages/spirits/README.md)
- The host: [pi.dev](https://pi.dev), [earendil-works/pi](https://github.com/earendil-works/pi)

## License

MIT. The upstream Pi copyright notice is retained in [`LICENSE`](LICENSE), which also records that spirits is an independent work that runs on top of Pi rather than a derivative of its sources. Prime Agent is an architectural reference only; no code is copied from it.

## Acknowledgments

- [Pi](https://github.com/earendil-works/pi) by Mario Zechner and contributors — upstream agent harness.
- [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) by Prime Intellect — reference architecture for the RLM-style execution model.
