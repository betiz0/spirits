# Intent: run-launcher-on-bundled-bun

## Anchor

- A1: 段1・段2で、managed 一式の Bun 1.5.0 が Pi・拡張・rlm・tsrepl の子をすべて動かすようになった。
- A2: 段3では、コンパイル済みの単一バイナリの起動役をやめ、起動役も一式の Bun で動かす。
- A3: `~/.spirits/bin/spirits` は、managed 一式の Bun で起動役の JS を実行するシェルの入口にする。
- A4: 起動役の JS には `--no-env-file` と、一式の空の設定ファイルを指す `--config` を付け、利用者のプロジェクトの `.env` と `bunfig.toml` を効かせない。
- A5: 起動役の役目と挙動、インストール直後に使えること、前リリースからの更新後も既定経路・隔離経路・自己更新 smoke が通ることを保つ。
- A6: `spirits --version` の Bun 版は一式の Bun の版にする。リリース工程の通常の起動役コンパイルは、移行に必要なものを除いて外す。

## In and Out of Scope

In scope:

- シェル入口と起動役 JS の配布形式、初回起動時の Bun / managed 一式の用意、旧版からの移行を設計すること。
- managed 一式の導入・検証・repair、自己更新、`openspec install`、host コマンドの拒否、環境変数の既定値、identity、agent dir の保護を維持すること。
- リリース資産・インストーラ・自己更新 smoke・関係文書を新しい起動役形式に合わせること。

Out of scope:

- OpenSpec の同梱（段4）。
- Pi の版（1.10.0）と Bun の版（1.5.0）の変更。
- 対応環境の拡大（Linux x86_64 のみのまま）。
- ブランチ管理・git 操作・archive・sync。
- 既存の spec の約束で必要な確認より多い計測やテスト。

## Completion Criteria

- インストール直後と managed 一式がない初回起動で、release 固定の Bootstrap 手段によって Bun と一式が用意され、既定経路・隔離経路が起動する。
- 起動役の JS が一式の Bun で `--no-env-file` と一式の空設定を指す `--config` 付きで実行され、利用者の `.env` / `bunfig.toml` が効かない。
- 公開済みの最新リリース（spirits-v0.9.14）から `spirits update` した後も既定経路・隔離経路が動き、`scripts/self-update-smoke.sh` が終了コード 0 になる。
- `spirits --version` が spirits の版と一式の Bun 1.5.0 を示し、既存の起動役の役目と host コマンド拒否の挙動が保たれる。
- 通常の起動役をコンパイルする処理がなくなり、移行に必要な Bootstrap 成果物だけが残る。

## Open Questions

- managed 一式がない初回起動で、Bun と一式をどの手順・場所で用意するかを design で決める。
- 前リリースのコンパイル済み起動役からシェル入口へ移行する手順と、更新 smoke を通すための Bootstrap 成果物の扱いを design で決める。

## Original Request

`````
Revise a change's existing planning artifacts and keep them coherent. Never edit code.

**Store selection:** If the user names a store (a store is a standalone OpenSpec repo registered on this machine) or the work lives in one, run `openspec store list --json` to discover registered store ids, then pass `--store <id>` on the commands that read or write specs and changes (`new change`, `status`, `instructions`, `lifecycle actions`, `list`, `show`, `validate`, `archive`, `doctor`, `context`, `schemas`, `view`). Once selected, treat `--store <id>` as sticky for the rest of the workflow. Every unscoped example of those commands below is shorthand: before running it, append the flag. For example, run `openspec status --change "<name>" --json --store "<id>"`, not the unscoped form shown below. Other commands do not take the flag. Hints printed by commands already carry the flag; keep it on follow-ups. Without a store, commands act on the nearest local `openspec/` root.

**Project check:** These steps expect a project that already uses OpenSpec. Before the first step that writes anything (`new change`, `archive`, `sync specs`, or authoring an artifact file), confirm the project has a root: run `openspec list --json` (with `--store <id>` when a store is selected). Read the JSON even if the command exits non-zero.

If an OpenSpec JSON error has `recovery: agent`, follow its `fix`, tell the user what you did, and retry the failed command. If recovery fails or requires permissions you don't have, stop and report the error. If `recovery: user`, stop and show the user the error and its fix.

If `root` is an object, continue. If `"root": null`, check the status before assuming the project is uninitialized. Commands such as `openspec new change` can create a root as a side effect.

If `root` is `null` and a `status` error message starts with `Declared in` or `Invalid store declaration in` and names this project's `openspec/config.yaml` (or `config.yml`), the project uses OpenSpec but its declared store cannot be resolved. Stop before writing and show the user that error's `message` and `fix`. Do not follow the branches below.

Otherwise, with no root, what happens next depends on how this workflow was reached:

- **Auto-selected**: you chose this workflow yourself, without the user naming OpenSpec, naming this skill, or invoking this skill by name. Stop using OpenSpec and answer the request normally, as you would with no OpenSpec installed. Do not ask them to set anything up and do not mention OpenSpec setup.
- **Explicit OpenSpec request**: the user named OpenSpec, named this skill, or invoked this skill by name. Stop before writing and ask how to proceed: set this project up (`openspec init`), target a store they already have (`--store <id>`), or continue without OpenSpec for this request. Wait for their answer.

In both branches, never create the root as a side effect: do not run `openspec init` until the user asks for it, do not hand-create `openspec/` files, and do not let a command create it.

**Input**: Optionally specify a change name. If omitted, check if it can be inferred from conversation context. If vague or ambiguous you MUST prompt for available changes.

Revise existing artifacts. If an artifact is missing, identify it and show the next ready artifact from `openspec status --change "<name>" --json`.

**Steps**

1. **Select the change**

   If a name is provided, use it. Otherwise:
   - Infer from conversation context if the user mentioned a change
   - Auto-select if only one active change exists
   - If ambiguous, run `openspec list --json` to get available changes sorted by most recently modified, and ask the user to select one

   When prompting, present the top 3-4 most recently modified changes as options, showing:
   - Change name
   - Status (e.g., "0/5 tasks", "complete", "no tasks")
   - How recently it was modified (from `lastModified` field)

   Mark the most recently modified change as "(Recommended)" since it's likely what the user wants to update.

   Always announce: "Using change: <name>" and how to override (e.g., `openspec-update-change <other>`).

2. **Get the change's artifacts**
   ```bash
   openspec status --change "<name>" --json
   ```
   Parse the JSON to understand current state. The response includes:
   - `schemaName`: The workflow schema being used (e.g., "spec-driven")
   - `artifacts`: Array of artifacts with their status ("done", "skipped", "ready", "blocked")
   - `isPlanningComplete`: Boolean indicating if all planning artifacts are complete. Older CLI versions expose the same value as `isComplete`.
   - `planningHome`, `changeRoot`, `artifactPaths`, and `actionContext`: path and scope context. Use these instead of assuming repo-local paths.

   The artifact ids and paths come from the active schema - do NOT assume them, and do NOT branch on hardcoded artifact names. Custom schemas must work unchanged.

   The files to edit are `artifactPaths.<id>.existingOutputPaths` - the concrete files that exist on disk, already glob-expanded for glob artifacts (e.g. `specs/**/*.md`), plus any confirmed concrete path allowed under a partly populated glob artifact (step 4). Do NOT write to `resolvedOutputPath`: for a glob artifact it is still the glob pattern, not a real file.

3. **Understand the request**
   - If the user asked for a specific revision ("the design now uses X"), that is the starting edit.
   - If they only said "update" / "make this coherent", treat it as a coherence review: read the existing artifacts and check them against each other for contradictions, gaps, and duplication.

4. **Read and reconcile**
   - Read the artifact(s) the request touches and the change's other existing artifacts.
   - Draft the requested edit in the conversation, not in files. Work out exactly what it changes; step 5 owns every write. Then check every other existing artifact against the drafted edit - in ANY direction: an edit to a later artifact may require revising an earlier one, not only the other way around. Build order is a useful reading order, not a constraint on which artifacts may be revised.
   - Note everything that is now inconsistent, missing, or contradictory.
   - Propose revisions to files that already exist (`existingOutputPaths`). If an artifact has no existing output files and status `ready` or `blocked`, note it and show how to create the next ready artifact with `openspec instructions "<artifact-id>" --change "<name>" --json`. Leave `skipped` artifacts untouched; do not treat them as missing or defer them to the continue workflow.
   - A glob artifact (e.g. `specs/**/*.md`) is marked `done` after at least one file matches, and the continue workflow only handles `ready` artifacts. When reconciliation identifies a missing file for a glob artifact whose `existingOutputPaths` is non-empty:
     1. Run `openspec instructions "<artifact-id>" --change "<name>" --json` and use its `instruction` and `template`. Treat `context` and `rules` as constraints; do not copy them into the file. If instructions report `skipped: true`, do not create the file. Read current dependency files from disk; if a required non-skipped dependency is missing, stop and ask the user to restore it first.
     2. Choose a concrete path inside `changeRoot` that matches `artifactPaths.<id>.outputPath` and does not already exist. Verify it remains inside `changeRoot` after resolving any symlinked parent directories. The glob `resolvedOutputPath` is not a valid target.
     3. Include the new file in step 5's proposed revisions and create it only after the user confirms.
     4. After confirmation, immediately before creation, refresh status and instructions. Verify the artifact is still in scope, not skipped, and partially populated; repeat the concrete-path checks above.
     5. Use a create operation that fails if the target already exists. If `instruction` delegates creation to another skill or command, invoke it only if it can honor the confirmed path and these guardrails; otherwise stop. If any check fails or the confirmed draft is no longer valid, stop and reconcile with the user rather than replacing existing content or choosing a different path.
   - If the change is already coherent, say so and propose no revisions.

5. **Confirm and apply, one artifact at a time**
   - This step performs every artifact write in this workflow; no earlier step edits an artifact.
   - Show each proposed revision and why - including the requested edit drafted in step 4. Write only after the user confirms.
   - If the user rejects a revision, do not write it - leave that artifact unchanged.
   - When a substantial rewrite is needed, get that artifact's rules and template first:
     ```bash
     openspec instructions "<artifact-id>" --change "<name>" --json
     ```

6. **Point to the next step (guidance only - NEVER act on it)**
   - Artifacts with empty `existingOutputPaths` and status `ready` or `blocked` -> give the CLI command for the next ready artifact.
   - Change already implemented (tasks checked off / already applied) -> the code may no longer match the revised plan; tell the user which implementation tasks need revisiting.
   - Everything done and implemented -> Review the completed work, then ask to archive this change.

**Output**

After each invocation, show:
- Which artifacts were revised (and which proposed revisions were rejected)
- Any file created under a glob artifact that was already partially populated
- Missing artifacts deferred to a separate step (ready or blocked, excluding skipped artifacts)
- Where the change stands and the recommended next skill

**Guardrails**
- Planning artifacts only - NEVER edit implementation code. If the revised plan implies code changes, stop after revising the plan and identify any code changes it calls for.
- Use the artifact ids and paths reported by `openspec status`; never branch on hardcoded artifact names.
- Edit only the concrete files in `existingOutputPaths`, plus any confirmed concrete path allowed under a partly populated glob artifact (step 4); never write to a glob `resolvedOutputPath`.
- Do not advance the build frontier: if an artifact has empty `existingOutputPaths` and status `ready` or `blocked`, create missing artifacts in a separate step. Leave `skipped` artifacts untouched. The only new-file scope is a confirmed concrete path under a glob artifact whose `existingOutputPaths` is non-empty.
- Confirm every edit with the user before writing.
- If the request changes the change's *intent* rather than refining it, ask for a distinct unused name and recommend `openspec new change "<new-change-name>"`.

**入力された引数**: 計画の段3として、次の内容で change を propose する（名前の案: run-launcher-on-bundled-bun）。 背景: 段1・段2で、managed 一式の Bun 1.5.0 が Pi・拡張・rlm・tsrepl の子をすべて動かすようになった。段3では、コンパイル済みの単一バイナリの起動役をやめ、起動役も一式の Bun で動かす。 決まっていること: 1. ~/.spirits/bin/spirits は、managed 一式の bun で起動役の JS を実行するシェルの入口にする。起動役の JS を実行するときも、Pi と同じく --no-env-file と、一式に置いた空の設定ファイルを指す --config を付け、利用者のプロジェクトの .env と bunfig.toml を効かせない。 2. 起動役の役目（managed 一式の導入・検証・repair、自己更新、openspec install、host のコマンドを通さないこと、環境変数の既定値、identity、agent dir の保護）と、その挙動は変えない。 3. インストールしてすぐ使えることを保つ。managed 一式がまだ無い状態の初回起動（インストール直後を含む）でどこが Bun と一式を用意するかを、design で決める。 4. 前リリース（コンパイル済みの起動役。段1・段2の版を含む）から spirits update した後に、スクリプトの形で既定経路・隔離経路が動き、scripts/self-update-smoke.sh が通ること。移行の仕方を design で決める。 5. spirits --version が示す Bun の版は、一式の Bun の版にする。 6. リリース工程で起動役をコンパイルする処理は、上の移行に要るものを除いて外す。 対象外（今回は変えない）: - OpenSpec の同梱（段4） - Pi の版（1.10.0）と Bun の版（1.5.0） - 対応環境（Linux x86_64 のみ） tasks にはブランチ管理・git 操作・archive・sync を入れない。既存の spec の約束で必要な確認より多い計測やテストも入れない。propose まで行って止まること。

`````
