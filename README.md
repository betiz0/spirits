# spirits

**English** | [日本語](README.ja.md) | [简体中文](README.zh.md) | [Deutsch (Schweiz)](README.de-CH.md)

spirits is an extension bundle plus a thin launcher for the official [Pi](https://github.com/earendil-works/pi) artifact. It reimplements the execution model of Prime Intellect's [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) in TypeScript/Bun, and it carries no Pi sources: `~/.spirits/managed-pi` holds a pinned set whose Pi is the official npm package's dependency tree (`pi-node-modules.tar.gz`), started by the set's own bundled Bun (`bun.tgz`) with `--no-env-file` and an empty `--config`. The installed POSIX sh launcher carries a self-contained JS payload, verifies that set, and runs the payload on the same Bun with the spirits extension loaded.

Instead of driving the model through a loop of individual tool calls, spirits gives it a persistent TypeScript REPL (`tsrepl`) as its main interface: the model writes TypeScript cells, keeps state across cells, calls host functions, and can start child agents recursively. Agents can also maintain their own memory, skills, and code-mode prompt across sessions (a "continual harness").

> **Status:** milestones M1–M4 are implemented: the persistent REPL, shell-launcher distribution, synchronous `rlm`, and the continual harness. M5 (Phase 2 enhancements) is closed: the dogfooding-based Go/No-Go gate rejected both candidates (see docs/decisions/m5-gate.md). Releases are tagged `spirits-v*`; only Linux x86_64 is supported.

## Features

- **Persistent TypeScript REPL** — `tsrepl` is the main tool. Cells are transpiled with `Bun.Transpiler` and executed in a `node:vm` context; assignments to `globalThis` persist across cells. `return` / `out()` set the cell value, `print()` output is captured, errors are formatted with the failing line and an actionable hint, `use()` imports `node:` / `bun:` builtins and cwd-relative modules, and `tool()` calls other tools through the host pipeline.
- **Recursive child agents** — `await rlm("prompt")` runs a child agent in-process and returns its final answer as a string. Depth is capped (default 2), calls from one REPL are serialized, aborts propagate to the child, and every call records an `rlm_usage` entry for token and cost accounting.
- **Continual harness** — `note()` appends cross-session memory to `memory/notes.md` as `- <ISO 8601> [<name>] <text>` lines (the name is the last element of the session's working directory), `goal()` tracks the goal of the current branch, codemode tools manage skills (`spirits_skill_*`), and the agent can override its own code-mode prompt (`spirits_prompt_set`). A TUI session start that finds `memory/notes.md` past twice the excerpt length compacts it in the background: the original text is stored under `memory/archive/`, and the result is one line.
- **Session TODO and non-destructive clear** — `manage_todos` keeps a TODO list bound to the current session branch, shown as a panel between the editor and footer; `/spirits-clear` starts a fresh conversation branch while keeping the model, thinking level, and extension state.
- **Change-name completion** — in the input field, `%` opens pi's completion list of the un-archived OpenSpec change names (`openspec list --json` in the session's directory, read afresh for every completion request — nothing is held between keystrokes), narrows as you type, and replaces only that `%` word when you choose — Tab and Enter insert there, they do not submit the line. Leaving a naturally opened `%` word closes the list, and a confirmation writes only at the place the list was offered for; a list opened with Tab is the exception — pi re-asks it as forced, so past the word it can hand over to pi's file list and the next Enter inserts. A `%` counts only at a word boundary, so `100%` and `変更%` stay prose, a `%` inside an unterminated `@"…"` attachment stays pi's file path, and `@` / `/` completion is untouched; file names that begin with `%` are reached with `@`. When `openspec` is missing or the directory has no OpenSpec root, nothing is offered.
- **Chunked apply** — `/spirits-apply [change] [instructions]` works an OpenSpec change through one `## N.` task group at a time, cutting the conversation between chunks with the same boundary `/spirits-clear` writes; the change name comes from the `%` completion above, an unknown name starts nothing, and every chunk runs on the `opsx-apply` step's role. It needs the bundled skill, so `SPIRITS_BUNDLED_SKILLS=0` disables it.
- **Dual model routing** — `/model spirits/auto` keeps one selection while every request is routed to a normal or a strong model. The two OpenSpec review and verify skills get the strong one (`models.strong` in settings), everything else the default model.
- **Shell launcher** — the installed `spirits` is a POSIX sh entry with an embedded JS payload and no Pi sources. It verifies the pinned host set, prepares a missing or old-form set with the checksum-verified migration Bootstrap, and runs the payload on the set's Bun; no user-supplied Bun, Node, or npm is needed.

## Install

Linux x86_64 (glibc) only. The installer verifies the SHA256 checksum before placing anything.

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

The launcher is installed to `~/.spirits/bin/spirits`. Add it to `PATH` if needed:

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

Pin a version with `VERSION=0.1.0 sh ...`, check it with `spirits --version` (prints the spirits version and the verified managed set's Bun version), and uninstall with `... | sh -s -- --uninstall` (the installer prints the `rm` commands; nothing is deleted automatically).

For a new shell-form release, the installer downloads and verifies `spirits-bootstrap-linux-x64` and its sidecar into a temporary directory before atomically placing the launcher, then uses its `prepare --install-current` operation to install the managed set from the same tag. The helper is not retained, and no PATH Bun, npm, or registry is required. An explicit `VERSION` for an older compiled, managed-capable release (for example 0.8.14) keeps that release's verified `managed-pi install` path and does not require the helper; a new-form helper failure never falls back to an older release.

Update an installed launcher with `spirits update`:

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
B=~/.spirits/managed-pi/current
$B/bun --no-env-file --config=$B/bunfig.toml run \
  $B/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js update --extensions
```

The second command runs the host directly: the set's bundled Bun, the npm entry point, no extension argument. It has to: the launcher always loads the spirits bundle before your arguments, so `spirits -- update ...` is a prompt to the model, not a host command. The same applies to the host's other commands (`install`, `remove`, `uninstall`, `list`, `config`, `auth`, `mcp`): `spirits <command>` refuses them and prints that direct-execution command, which is why the empty `bunfig.toml` in the set matters — the user's project `.env` and `bunfig.toml` never reach the host process.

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
  - `sprt-opsx-intent` writes `intent.md` inside a propose run, after it creates a new change and before the proposal. Started manually, it only reads. At the end of the propose run, the full `intent.md` is drawn once into the terminal transcript as a Markdown entry (terminal only, once per propose). After a propose run ends cleanly, `intent.html` is written next to `intent.md`, and `/spirits-intent-apply` writes the text you edit in that page back to `intent.md` without an LLM in between. In a TUI session, spirits serves the page at the `http://<ip>:4738/<change>/intent.html` URL shown in the write notice; `SPIRITS_INTENT_HTML_ADDRESS` and `SPIRITS_INTENT_HTML_PORT` set the listen address and port (defaults: `0.0.0.0` and `4738`). In a container, the shown IP is the container's address; publishing the port to the host is a podman setting.
  - `sprt-opsx-apply` implements one `## N.` task group of a change and reports its result; `/spirits-apply` starts it once per group with a conversation boundary between the chunks, and the change's own documents and the earlier chunks' summaries arrive as a system prompt section rather than being re-read.
  - `sprt-opsx-verify-deep` verifies an OpenSpec change deeply, independently of the default verification (verify2). In re-verification mode its report carries a `### 失敗の型` section: only the previous CRITICAL findings whose criticism was confirmed correct this time, one per line as name, stages, one avoidance sentence, and the previous report's ID (` | `-separated), `なし` when none, and normal-mode reports hold no such section; a save of such a report updates the project's pattern store (see OpenSpec).
  - `sprt-opsx-review-change` reviews an OpenSpec change before `/opsx-apply` and returns a YES/NO verdict on starting implementation. After a review run ends cleanly, spirits writes `review.html` in that change's directory (interactive terminal only, and only when the skill call named the change as its first argument): the page shows the current `intent.md` with a link to `intent.html`, offers each decision question as radio choices plus a free-text own proposal, lists the mechanical findings, and builds a copyable fix instruction starting with `/skill:openspec-update-change <change>`. The next review overwrites the same file. When the intent page's listener is already running, the page is served at `/<change>/review.html` and the write notice carries that URL; otherwise the notice carries the path alone.
- Start a bundled skill explicitly, for example with `/skill:sprt-architecture-guards`. Most bundled skills carry `disable-model-invocation: true`, so the model never selects them automatically; `sprt-opsx-review-change` is an exception and may be selected by the model.
- A user skill with the same name in `<agentDir>/skills/<name>/` always wins. pi keeps the user version and prints a collision warning; the bundled copy is skipped.
- Disable all bundled skills with `SPIRITS_BUNDLED_SKILLS=0` (unset or any other value keeps them enabled). Nothing is written and no skill path is supplied.
- After a spirits update, start spirits again to get the new contents: the bundled contents are embedded in the managed extension bundle (`spirits-managed-pi-extension.js`), not in the thin launcher payload, so `/reload` only rewrites the tree of the version that is already running. A previous version directory is removed on write only after it has not been used for 7 days.
- `bundled-skills/` is managed by spirits. Do not edit files there; keep your own skills in `<agentDir>/skills/`.

## OpenSpec

spirits does not ship OpenSpec. It reads what is already on the machine and, with your consent, places the standalone CLI next to itself.

- **Install it**: `spirits openspec install` downloads the pinned standalone archive, verifies its SHA256, and places `~/.spirits/bin/openspec`. The installer asks about this once, at the end, and only when a control terminal is available and the placed launcher carries the subcommand. `spirits openspec <anything else>` prints the usage line and runs nothing.
- **Detection**: `openspec --version` is run once per spirits process. A missing CLI, a failed run, an unreadable version, and anything below 2.1.0 all read as not installed.
- **Supply**: with OpenSpec installed, the step starters (`/opsx-propose`, `/opsx-apply`, …) are supplied as prompt templates written under `<agentDir>/bundled-prompts/<set>/`. Only the steps whose `openspec-*` skill this session loaded appear. Nothing is written into the project's `.pi/prompts`, and a name an existing prompt already holds is skipped.
- **Project setup**: in a directory with no `openspec/` root, the first interactive start asks once whether to run `openspec init --scope global --tools pi`. A directory that already has an `openspec/` root is left alone: `init` and `update` reconcile generated files there, so nothing runs and nothing is asked. If such a project offers no `/opsx-*` starters, place the step skills yourself — a `SKILL.md` per step in `<agentDir>/skills/<name>/`, or the shared `~/.agents/skills/` other agent products read — and run `/reload`; your own settings and generated files stay where they are. That writes skills under `~/.agents/skills`, which other agent products on the machine also read. A refusal and an unanswered dialog are recorded per directory, so the question does not come back. Where your existing files cannot be confirmed unchanged — a generated `opsx-*` prompt or command file in the project, OpenSpec-shaped skills already in a shared or agent-specific skills directory, a directory that cannot be read — spirits does not run it and shows these steps instead. Run `/reload` after an init to pick up what was written.
- **Turn it off**: `SPIRITS_OPENSPEC=0` stops detection, prompt supply, and the setup question. Any other value keeps them enabled.
- **Telemetry**: the three `openspec` commands spirits runs itself — version detection, the root listing, and a consented `init` — run with `OPENSPEC_TELEMETRY=0`. Commands another layer starts, such as the change-name completion through the host's own `exec`, are outside that rule. spirits' own environment and OpenSpec's user settings are not changed.
- **Argument change (breaking)**: a leading `openspec` is now the launcher's own subcommand. To hand that word to the host, use the separator: `spirits -- openspec ...`.
- **Failure patterns**: a project may keep `openspec/failure-patterns.md`, one pattern per line in five ` | `-separated fields — name, stages (propose / review / apply), one avoidance sentence, the change names that produced it, and the last date; lines that do not parse are skipped without disturbing their neighbours. When a re-verification report's save succeeds, spirits updates that store at the run's completion boundary from the report's real `### 失敗の型` section: a new name gains a line, an existing row of the same name moves only its change set and its date, every other line stays as it was. Neither the skill nor the model writes the file, and a failed update is one notice that never costs the saved report or the verdict. While the `opsx-propose`, `sprt-opsx-review-change`, and `opsx-apply` steps run, their system prompt carries the stage's pick (the newest ten by date, at most five of those by count) as names, avoidances, and three cautions; a `/spirits-apply` chunk holds the same pick in an English `Failure patterns` block inside its fixed part instead. The deep verification gets only the names of every stored line, to reuse existing pattern names. Without the file every prompt stays exactly as it was, and there is no setting for any of this.

## Verification reports

`/opsx-verify` and `/skill:sprt-opsx-verify-deep` leave their final reports on disk as evidence for the archive decision. The report is saved **first**: the model passes only the report body, through the `spirits_verify_report_save` tool, which the model sees for the whole **verification** it opened — not merely while that step is open — so a report can still be saved after its run settled, after an empty answer, and after an interrupt; spirits decides the destination and the file name, and the screen's verification report is the saved body itself — the model is not asked to re-output it. A deep verification whose run ended with an answer and no save is saved by spirits itself, **at `agent_end`** — the last point the answer exists and the process is known to be running — while the boundary that ends the run (`agent_before_settle`, or `agent_settled(aborted)` for a run the user stopped) is what announces the destination. The layer is registered as `spirits:verify` in [`docs/architecture/convention-registry.md`](docs/architecture/convention-registry.md). The verdict rules, the severities, and what may archive are unchanged by all of this.

- The destination is the change the **verification pinned**. An explicit name typed with `/opsx-verify <name>` takes by exact match only. When the name is omitted, a single active change is auto-selected without a confirmation round and the choice is displayed once (`spirits: verifying "<name>" (auto-selected: …)`; on stderr in `print`/`json`). With several active changes spirits picks nothing: it shows the candidates (`spirits: which change should this verification target? …`) **before** the run's body starts, the verification starts on none of them, and the target stays un-pinned until an exact answer — an answer pins it only while the verification step is still open, which is `/opsx-verify` in a routed (`spirits/auto`) session. A `--store`-only opening line is a name omission inside that store's change set. An unresolvable target (invalid explicit name, a reference that no longer resolves, a failed CLI read) stops without switching to another candidate, and the reason is shown the same way. The target is never inferred from the conversation. The name is resolved through the openspec CLI and the report is saved directly in that change's directory. A model cannot point a save at another change, and a save while no target is pinned is refused before anything is written.
- The same decision is handed to the verification itself: while a verification step is open, the run's system prompt carries a section naming the pinned target ("this verification's report goes to that change"), or the candidates / the reason with "do not start the verification body until the target is fixed". It is an instruction to the model, not a hard stop — what holds without it is the pin, the save refusals, and the display above.
- File names are sequential per verification type — `verify1.md`, `verify2.md`, … and `d-verify1.md`, … (highest existing number plus one; a gap is not filled). An existing report is never overwritten, and a saved file is either complete or absent. **Two saves that pick the same number at the same moment both keep their file**: the name is taken with an exclusive `link`, and a save that loses re-numbers *past every number it lost* rather than back into the same crowd (measured with eight simultaneous writers into one directory: before that rule seven landed and the eighth came back `EEXIST` with its report lost). Past the retry limit a save is refused with a reason, and an existing file is still left alone.
- The display is mode-split: a run whose save succeeded shows its report at the run's end as a session block outside the model's context — the deep series (`d-verify<N>.md`) draws a mechanically extracted digest while folded and the whole saved file under the expand operation (Ctrl+O; a block created while already expanded starts with the full text), and the default `verify<N>.md` series keeps the full body in every expansion state. A report with no readable verdict or findings section is shown as full text whatever the series. A cleanly finished `sprt-opsx-review-change` run gets one further digest block behind its final answer — the overview, the decision questions with their options, and one line per finding — also for runs that wrote no `review.html`, and only when that answer holds an overview and a findings section. RPC and JSON modes carry the body and the destination path in the `tool_execution_end` tool result event. `print` mode saves only — its stdout keeps its shape and carries no display guarantee.
- A save that failed shows the failure reason and the body the model prepared, unsaved, and never reports the report as saved; in `print` / `json`, where no one can answer the session, that same text also goes to stderr so stdout's shape does not change. The body that failed is refused **for the model's own save** for the rest of that verification — the verification, not its step, so closing the step does not let the same body through, and its refusal says no file was written (the reason comes back, nothing is written, and it is not printed a second time). The refused body is not thrown away: at the end of that run spirits saves it as the verification's report (the deep verification; the default `/opsx-verify` is the model's to save), so a failed write costs the verification nothing but a retry of the same body through the tool.
- A verification run that ends with no report on disk is not treated as complete. For the **deep** verification spirits writes the report itself, at `agent_end`: the body is the report a failed save refused when there is one and otherwise the run's final answer text and nothing else (no date, no verdict line, no note that spirits saved it), the destination follows the pinned target and the deep series' numbering, and the destination is announced the same way a save is — a notice in the TUI and RPC, stderr in `print` / `json`. That run is then not nudged and never reported unsaved, and a report written from a settled run's answer comes at most once per verification. **A change that will not hold the report (a read-only tree, a full disk) does not cost the report either: it goes to `~/.spirits/agent/verify-reports/<change>/`, outside every change, one directory per change so each change's fallback reports number from 1 and the path says whose they are, and the notice names that path together with the reason the change refused it. When neither place takes it, the notice says the report is not on disk and why, and nothing is pretended.** **A run that did not finish is saved too, and "did not finish" is the host's own verdict, not the abort flag: the host builds `completed` / `aborted` / `error` from the final assistant message's `stopReason` and hands it to `agent_before_settle` as `outcome`, while `agent_settled` carries only `aborted: boolean`.** A run stopped by the user never reaches the settle boundary (measured: `agent_end` and `agent_settled(aborted)`, no `agent_before_settle`), so its notice — "the verification run was interrupted" — is spoken when the abort is settled. A run whose provider retries were exhausted *does* settle, and `agent_settled` there says `aborted: false`, so it is read from the message and the outcome instead, and its notice says the run **did not complete** and that the file holds the version it reached. Either way the file holds the answer alone, with nothing added about how the run ended. A run whose final answer carries no text and no refused body has nothing to write and is not auto-saved. Neither is the default `/opsx-verify`, which keeps its nudge exactly as it was.
- **A deep verification whose run did not finish marks itself as waiting for the continuation**, whether or not that run answered, and the mark covers the Ctrl-C path whose automatic retries were exhausted (`agent_settled` reporting `aborted: false` there — the shape that lost the completed report before this rule). The next run that ends in the same window — the plain "続けて" that starts no new workflow — has its answer filed as the next number even though the deep verification's step closed long before it, and the mark comes down; if that run is unfinished too, its answer is filed and the mark stays. So the completed report reaches the disk after a stop instead of only the partial version. **The mark is written to the session, not only to memory, so `/reload` does not lose it: a runtime that comes back into the conversation takes it back on a `session_start` whose reason is `reload`, restores the save tool and the pinned target, and says the verification is still waiting — on the input that continues it, because a notice spoken while the TUI is rebuilding its chat at session start is never drawn (measured in `evidence/tmux/ctrlc3.json`).** No other start takes it back (a new session, a resume, a fork never ran that verification), and a mark the new runtime cannot act on is announced as lost rather than dropped in silence** — the silent loss is exactly what left `/reload` users with a partial file and no word. The cost is accepted: an unrelated question typed while the mark stands gets its answer saved as a report too, before and after a `/reload`. The mark is lost with the window — an input that starts another workflow, a session start, or a branch move — and by the save of the finished report; a run that fails *after* the verification already has its finished report marks nothing, so a later unrelated failure stays out of the series. A report the model saved itself is never written a second time.
- **The limit is the process, not the boundary.** Writing at `agent_end` is what makes a session that dies just after its answer keep the report: measured on the official host, a deep run killed by `SIGINT`, `SIGTERM`, `SIGHUP`, or `SIGKILL` right after `agent_end` leaves the file on disk, whole (`evidence/process-exit.json` and the compat runner's `report-file-survived-*` keys). What is not promised: a `SIGKILL` or a power loss that lands **inside** the write leaves nothing (a file is still complete-or-absent, never half-written), and a process that dies between the write and the boundary leaves the file **without** its notice. A death before `agent_end` leaves nothing, because there is no answer to file yet.
- Otherwise a verification run that ends unsaved is asked to save **once**: an interactive or RPC session gets the continuation, and if that ends unsaved too a warning says so and nothing is asked again. A save that was attempted and failed spends the obligation instead: no nudge and no retry follow it. An aborted run is never asked, and a verification step restored by `/reload` is never asked.
- A verification whose target was never pinned ends with no report to show for it. That is said **once** — the report is not on disk, and reopening with the change named (`/opsx-verify <change>`, `/skill:sprt-opsx-verify-deep <change>`) is how to get one — because no later answer can pin it: the deep verification closes its step at its own settle, and a session on a physical model closes it at the answer itself. The closed step costs the *target* its mobility, not the save: a verification that pinned its change before its step ended keeps that destination, and a save in a later run still lands there as the next number of the verification's own series.
- What opens and closes the verification is its **starting input**, not its step: it opens on `/opsx-verify …` or `/skill:sprt-opsx-verify-deep …` and closes when an input starts a different workflow (`/opsx-apply …`, another skill) or at a session start or branch move. The tool is out of the model's reach only for a session that opened no verification at all: a call with no verification open is refused before anything is written (`no verification is open in this session; …`).
- The same save applies in `print` / `json` modes — same tool, same rules — where the unsaved notice goes to stderr instead of an extra request, so stdout and the JSON event stream keep their shape.
- The enforcement uses host extension API only, not the OpenSpec-generated prompt files, so regenerating `.pi/prompts/opsx-verify.md` does not lose it. On hosts without the tool (a skill copied to another pi), the skills fall back to plain output.

## Model routing

Only two OpenSpec workflow steps ask for a stronger model: the change review skill `sprt-opsx-review-change` and the deep verification skill `sprt-opsx-verify-deep`. Instead of switching models by hand and forgetting to switch back, select one model and let spirits route each request.

- Select the routing model with `/model spirits/auto`. Nothing else changes: the default model settings, `--model`, and the behaviour of `/model` stay as they are, and a session with a physical model selected is never routed.
- Under `spirits/auto`, the host's own `model` section in the system prompt would name the virtual selection (`Auto`) rather than what answers. Spirits overwrites that one section with the physical model the run starts on, in the host's own sentence form, read from the same resolution the route uses. It is decided once at the run start and does not follow a mid-run role change; a session on a physical model and a run whose route resolves nothing keep the host's section.
- Configure the strong target in the role settings file. The default write target is the **project** file `<cwd>/.spirits/settings.json` (the session's working directory; neither the Git root nor a parent is searched); prefix a command with `global`, or choose the user in the list's `save to` row, to write the **user** file `~/.spirits/agent/settings.json` instead:

  ```json
  { "models": { "strong": "anthropic/claude-opus-4-7" } }
  ```

  A bare model id (`"claude-opus-4-7"`) resolves against the current default provider. Write `models.strong` as `provider/id` anyway: saving a default model in Pi (`/model`, then Ctrl+S) can move the default provider to `spirits`, and a provider-less strong then resolves to nothing. `models` is a spirits key, and pi keeps it when it saves other settings.
- **The project file takes part only after an approval.** Its content is approved by closing the `/spirits-role` list on a terminal, or by choosing `spirits/auto` with `/model` (or the cycle key) on one — the two moments you asked for the resolution the file feeds. The approval is the pair of the working directory and the sha256 of the file's content, kept in `~/.spirits/agent/role-approvals.json`, and it lasts until the file's content changes: a format-only edit (a reordered key) revokes it too, and going back to the approved content does not. Until then the project's `models.*` take no part in resolution and every row and `status` says so. An unapproved project settings file is not read from `.pi/settings.json` either: **`.pi`'s `models.*` are never read**, trusted project or not, and nothing migrates or deletes them.
- Role settings resolve item by item: an approved project file's value for a key, else the user file's, else Pi's default (or unset). `/spirits-role status` names where each effective value came from (project / user / Pi default / the last successful response), the write target, and the approval state. Pi's own keys (`defaultProvider` / `defaultModel`, compaction) stay where Pi keeps them.
- propose, apply, verify, and archive run as **normal** on the default provider and model. If the default cannot be resolved, the model of the latest successful response takes over with one notice. Requests made while `sprt-opsx-review-change` or `sprt-opsx-verify-deep` runs go as **strong**, and the role returns to the locked role when the run settles, including after an Escape abort or an error.
- Lock a role with `/spirits-role <normal|strong>`: the lock holds for later prompts and releases when you lock the other role; a `/reload` and a reopen read the session's own role record back, so a lock pressed in the session survives both, and `models.role` is the default only for a session that has recorded no lock — read as the approved project file's value first, then the user file's. While a physical model is selected there is no routing and the badge reads `[off]` (`/spirits-role status` names the model it is off because of); the lock takes effect from the requests made after switching back to `spirits/auto`. Selecting that model is the host's own operation — `/model`, whose scope may first have to be switched to all models, or `/scoped-models` — because a session limited to a list of its own does not offer anything outside it. `/spirits-role status` names whichever of those your session can run, or the reason it can run none of them — a session whose catalog never registered `spirits/auto` has no operation to be handed.
- The settings list (`/spirits-role` with no arguments) opens with `role lock`, then both roles' model and thinking, then the steps, and closes with the `save to` row. There is no action row and no blank separator in front of the settings: every row is a setting, and pressing Enter on one opens its candidates. Every ordinary edit writes to the **write target the `save to` row names** — the project's `.spirits/settings.json` by default, the user's global settings once you choose them there — the moment you confirm it, and to nothing else; no session record. The `save to` row itself writes no setting, moves no lock, and ends no step, and reopening the list starts on the project again. The `role lock` row is the exception on the session side: it changes the session's lock, records that lock in the session as `spirits_role`, and writes `models.role` to the write target. Closing the list approves the project file's content at that moment — edits included, failed edits excluded, no further question — so the next resolution reads what you just looked at. The list reloads once when it closes, and only when a write actually reached a settings file: a list you only looked through, and an edit the file never took, cost no reload. That reload is what makes the writes effective on Pi's own keys; `models.*` is read from the files at every resolution, so a hand edit of either file reaches the badge and the routing without one. If the host refuses that reload the notice says the settings landed and the reload did not finish. A file that refuses an edit leaves the list open with the reason on that row, and a project write whose resolved path (symlinks included) leaves the working directory is refused with the reason. Setting rows name where their effective values come from and the project's approval state.
- Defaults are Pi's own operation, not a spirits one. To save the **default model**, run `/model` with no arguments, pick a candidate, and press Ctrl+S (`app.models.save`); the line under the selector says `set as default`.
- The **default thinking level** is saved separately, on `/thinking`'s selection screen with Ctrl+S (`app.thinking.save`). Saving a model does not change the thinking default, and saving a thinking level does not change the model.
- Before making `spirits/auto` the saved default, set a `models.normal` that a new session can resolve — for example `/spirits-role normal model <provider/id>`, which writes it to the project file immediately (approve the project, or write it with `global` to the user file). Keep a physical model in `defaultProvider` / `defaultModel` if you want a new session to answer without routing.
- Outside a terminal there is no selector to press: persistence goes through `settings.json` directly, and the model a session starts on goes through `--model`. `--model` changes the selection and writes nothing, and `defaultProvider` / `defaultModel` are read only at startup, so the way to check an edit is the file or `/spirits-role status` in a session that reloads it.
- Without `models.strong` everything stays normal in silence. A configured strong target that cannot be used (unknown id, provider without credentials) falls back to normal and says so once per run.
- The extension's status line shows what the **next** request would run on, not what the last one did. It is redrawn whenever the state behind it can have changed: at a session start, when you send input, when you move between branches, when you lock a role, when a run settles, and when the host's model or thinking level selection changes. The states are `[normal]` or `[strong]` with the thinking level the request asks for when one resolves (`[strong high]`), `[off]` while a physical model is selected, and `[!]` when the routing is in force and nothing resolves to a model at all.
- Beside the role, on its own status key, the footer names the physical model that would answer, as its id without the provider and cut to 24 characters (`abcdefghijklmnopqrstuvw…`). Nothing is named there while the routing is off or when no model resolves, because the host's own stats line already names the model a session sits on.
- A step that continues past its run comes back when you reopen the session that was in one (`--resume`, a fork, or a start at the end of the branch), and the badge is drawn from it, so the first prompt after the reopen runs on the role that step set. Hand-edits to either role settings file reach the badge and the routing at the next draw, because `models.*` is read from the files every time; a hand edit of Pi's own keys (`defaultProvider` / `defaultModel`) still needs a reload (`/reload`), because Pi reads those once when it loads.
- Lock a role with `/spirits-role <normal|strong>`, and inspect the whole picture with `/spirits-role status`, which prints the routing state, the lock, the write target and the project's approval state, the running step, the last request, and the resolved `normal` / `strong` targets with where each came from.
- **BREAKING** (since the project-scope role settings): the default write target of `/spirits-role` and the list is the project's `.spirits/settings.json`, not the user's global settings, and `.pi/settings.json`'s `models.*` are no longer read. Old user settings keep working as the user layer; nothing migrates or deletes anything. A project file needs an approval (close the list, or choose `spirits/auto`) before it takes part. Rolling back to an older release means the project file is not read at all. Re-save with `/spirits-role global ...` **before** rolling back, while the new version still runs: the older release does not read `global`, so `/spirits-role global ...` is unusable after the rollback, and recovery there is a manual copy of the keys into `~/.spirits/agent/settings.json`.

## Known limitations

- A synchronous loop that starts after an `await` cannot be interrupted: timeout does not fire and the whole process stops responding (restart required).
- Linux x86_64 only.
- The role badge is drawn on the extension's own status line, not inside the host's footer, so it sits on its own line under the model line and shares neither the host's position nor its clearing. Role commands are `/spirits-role ...` (the host's `/model` takes no role argument); `/spirits-role status` reports the routing, the model the session holds, the lock, the running step, the last request, and the resolved targets.
- Starting a step that expects a role, on a session that holds a physical model, asks first: the dialog says the role will not be used and how to put the routing back in force, and waits 10 seconds. Letting it run out, or choosing to continue, sends the input; choosing to stop it, or pressing Escape, sends nothing and puts the step back where the input found it. The ask is on an interactive terminal only, and never for input another extension sent, so a scripted session is not held up.
- The host's model list carries the routing model as `spirits  auto` (`--list-models` shows it with a zero context window, because it resolves per request).
- The host's own commands are not reachable through `spirits`: `spirits update <other args>`, `spirits install`, `spirits list`, and the rest are refused with the direct-execution command on the set's bundled Bun and the npm entry point (no extension argument), because the launcher loads the spirits bundle first and the host dispatches a command only from its own first argument.
- Updates replace the launcher in place (`spirits update`) or via the installer; there is no background or startup update check.
- `rlm` is synchronous and serialized. Async fan-out was ruled No-Go at the M5 gate (docs/decisions/m5-gate.md) and stays out of scope.
- Each `rlm` call caps one child run at 10 minutes by default; `rlm.timeoutMinutes` (a positive integer, in minutes) in the agent directory's `settings.json` changes the cap, and an unset or invalid value keeps the default.
- Configuration, sessions, and auth live in `~/.spirits/agent/` (or `SPIRITS_CODING_AGENT_DIR`, which must name that directory). External extensions go to `~/.spirits/agent/extensions/`.
- **BREAKING**: the old `PI_CODING_AGENT_DIR` variable is no longer read. The default `~/.spirits/agent/` is unchanged, so existing data keeps working.
- **BREAKING**: the installed launcher and host do not read `.env`, `.env.local`, `.env.<NODE_ENV>`, or the project's `bunfig.toml` preload from the start directory. Set API keys and other variables in the shell (`export ANTHROPIC_API_KEY=...` or `export SPIRITS_...`) or inline before the command instead.
- Install telemetry and Pi-attributed provider headers are off by default. `settings.json` cannot enable them; use `PI_TELEMETRY=1` to opt in.
- The first launch needs network access once: it downloads the pinned Pi npm tree (`pi-node-modules.tar.gz`), the bundled Bun (`bun.tgz`), and the spirits bundle into `~/.spirits/managed-pi`. The set keeps both tarballs beside the extracted tree, so it is larger than the extracted tree alone; the release records the sizes in `docs/spirits-host-upgrade.md`. Later launches verify the set locally, and `spirits managed-pi repair` rebuilds it. `PI_OFFLINE=1` applies to `spirits update`, not to the managed set.

## Security

Model-generated code runs with the same OS user privileges as the spirits process. The vm context and `node:vm` are not a security boundary. For untrusted repositories or automation, run spirits in an isolated environment, following Pi's containerization guidance. Remote imports through `use()` are rejected by default.

## Development

Source runs require Bun >= 1.4.0 (1.5.0 or newer recommended); the installed launcher uses the verified set's Bun. Node.js is used only by the lockfile gate and a few scripts.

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

The host types come from the pinned `@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui` devDependencies, so `tsc` checks the extension against the same declarations the host ships. Building the launcher needs no Pi sources: first run `bun scripts/build-managed-pi-inputs.ts --version <version> --out dist`, then `bun scripts/build-binaries.ts --version <version> --inputs dist`. The normal entry is shell plus JS; only the migration Bootstrap is compiled.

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
