# Intent: run-pi-from-npm-on-bundled-bun

## Anchor

- A1: managed 一式の Pi を、公式のコンパイル済みバイナリ (pi-linux-x64.tar.gz) から npm 版 `@earendil-works/pi-coding-agent` 1.10.0 に替える。
- A2: 依存は、Pi 公式インストーラが使う版ごとの `package.json` と `package-lock.json` で固定する。
- A3: Pi の npm 一式は spirits のリリース工程で一度だけ組み立て、`node_modules` ごと tar.gz にして spirits のリリース資産として配る。利用者の側では npm も registry も使わない。
- A4: ほかの一式の要素と同じく SHA256 を固定し、既存の取得・検証・repair・tar 展開の仕組みで扱う。
- A5: Pi は一式の bun で `dist/bundle/cli.js` を明示して起動する。起動時に `--no-env-file` と、一式に置いた空の設定ファイルを指す `--config` を付ける。
- A6: identity (spirits として振る舞うこと、agent dir が `~/.spirits/agent` であること、`SPIRITS_CODING_AGENT_DIR`) と overlay の効果は今と同じにし、overlay の当て方は npm 版の構成に合わせて直す。
- A7: tsrepl の子の起動は段1のまま変えない。
- A8: 前リリース (段1の版を含む) の起動役から `spirits update` した直後でも、既定経路・隔離経路・`scripts/self-update-smoke.sh` が通る。公式バイナリの set と npm 版の set が混在する期間の扱い (set id の付け方を含む) を design で決める。
- A9: 既存の spec の約束 (ホストの更新手順、互換ランナー、host のコマンドを spirits 経由で通さないこと) を崩さない。新しい set に対する互換ランナーの正式測定は、既存の約束どおり行う。

## In and Out of Scope

In scope:

- managed 一式の Pi member を npm 版へ置き換えること (manifest、install、verify、repair、layout、launch)。
- npm 一式をリリース工程で組み立ててリリース資産化し、その SHA256 を manifest で固定すること。
- 一式の bun で `cli.js` を起動する命令と、`--no-env-file` / `--config` の付与。
- overlay の当て先を npm の `package.json` に合わせること。
- set id の付け方と、公式バイナリの set からの移行。
- 互換ランナーの正式モードを新しい set 用にすること。
- ホスト更新手順 `docs/spirits-host-upgrade.md` と関係文書の更新。

Out of scope:

- 起動役をコンパイル済みの単一バイナリからスクリプトへ置き換えること (段3)。
- OpenSpec の同梱 (段4)。
- Pi の版 (1.10.0 のまま) と Bun の版 (1.5.0 のまま) の変更。
- tsrepl の子の起動引数と、標準入力で本体を渡す仕組み。
- 利用者の側での npm と registry の利用。
- ブランチ管理・git 操作・archive・sync。

## Completion Criteria

- managed 一式の取得・検証・repair が npm の Pi 一式を含むことが、既存の managed 検証の観測で確認できる。
- managed 経路が一式の bun で `cli.js` を `--no-env-file` と `--config` 付きで起動することが、テストまたは観測で確認できる。
- 利用者のプロジェクトの `.env` と `bunfig.toml` が Pi のプロセスに効かないことが確認できる。
- identity と overlay の効果が従来と同じであることが既存テストで確認できる。
- 前リリースの起動役から update した直後の既定経路・隔離経路・`scripts/self-update-smoke.sh` が通る。
- 互換ランナーの公式モードが新しい set を測定し、必須観測がすべて `confirmed` で `failed` が 0 件になる。

## Open Questions

- 前リリース (段1) の起動役の `spirits update` は、そのコードが npm の manifest 形状を読めないため managed 一式の導入に失敗する。更新の終了コードを 0 にするか、新バイナリの初回起動に導入を委ねるかを design で決める。
- 互換ランナーの正式モードが使う Bun を、同梱 Bun (artifact root から) にするかランナー自身の Bun にするか。

## Original Request

`````

Propose a new change - create the change and generate all artifacts in one step.

**Planning boundary**: This workflow creates planning artifacts only. The user request that selected or triggered this workflow authorizes planning only, even if it asks to build or fix something. Do not edit project code. After the planning artifacts are complete, stop. Do not start implementation in the same response, even if the initial request asks for it. Wait for a new user request after the artifacts are presented; then start the apply workflow.

I'll create a change with the artifacts your schema defines. With the default spec-driven schema that is:
- proposal.md (what & why)
- `specs/<capability-path>/spec.md` (what the system must do - a delta, not the main spec)
- design.md (how)
- tasks.md (implementation steps)

`<capability-path>` is the spec directory relative to `specs/` (for example, `user-auth` or `identity/user-auth`). Preserve an existing capability's full path and follow the project's established organization for new capabilities.

When the user is ready to implement, they must start the apply workflow explicitly.

---

**Store selection:** If the user names a store (a store is a standalone OpenSpec repo registered on this machine) or the work lives in one, run `openspec store list --json` to discover registered store ids, then pass `--store <id>` on the commands that read or write specs and changes (`new change`, `status`, `instructions`, `lifecycle actions`, `list`, `show`, `validate`, `archive`, `doctor`, `context`, `schemas`, `view`). Once selected, treat `--store <id>` as sticky for the rest of the workflow. Every unscoped example of those commands below is shorthand: before running it, append the flag. For example, run `openspec status --change "<name>" --json --store "<id>"`, not the unscoped form shown below. Other commands do not take the flag. Hints printed by commands already carry the flag; keep it on follow-ups. Without a store, commands act on the nearest local `openspec/` root.

**Project check:** These steps expect a project that already uses OpenSpec. Before the first step that writes anything (`new change`, `archive`, `sync specs`, or authoring an artifact file), confirm the project has a root: run `openspec list --json` (with `--store <id>` when a store is selected). Read the JSON even if the command exits non-zero.

If an OpenSpec JSON error has `recovery: agent`, follow its `fix`, tell the user what you did, and retry the failed command. If recovery fails or requires permissions you don't have, stop and report the error. If `recovery: user`, stop and show the user the error and its fix.

If `root` is an object, continue. If `"root": null`, check the status before assuming the project is uninitialized. Commands such as `openspec new change` can create a root as a side effect.

If `"root": null` and a `status` error message starts with `Declared in` or `Invalid store declaration in` and names this project's `openspec/config.yaml` (or `config.yml`), the project uses OpenSpec but its declared store cannot be resolved. Stop before writing and show the user that error's `message` and `fix`. Do not follow the branches below.

Otherwise, with no root, what happens next depends on how this workflow was reached:

- **Auto-selected**: you chose this workflow yourself, without the user naming OpenSpec, naming this skill, or invoking this skill by name. Stop using OpenSpec and answer the request normally, as you would with no OpenSpec installed. Do not ask them to set anything up and do not mention OpenSpec setup.
- **Explicit OpenSpec request**: the user named OpenSpec, named this skill, or invoked this skill by name. Stop before writing and ask how to proceed: set this project up (`openspec init`), target a store they already have (`--store <id>`), or continue without OpenSpec for this request. Wait for their answer.

In both branches, never create the root as a side effect: do not run `openspec init` until the user asks for it, do not hand-create `openspec/` files, and do not let a command create it.

**Input**: The user's request should include a change name (kebab-case) OR a description of what they want to build.

**Steps**

1. **Understand the request and clarify material ambiguity**

   If no clear input is provided, ask the user (open-ended, no preset options):
   > "What change do you want to work on? Describe what you want to build or fix."

   From their description, derive a kebab-case name (e.g., "add user authentication" → `add-user-auth`).

   **IMPORTANT**: Do NOT proceed without understanding what the user wants to build.

   If the request contains ambiguity that would materially affect scope, externally observable behavior, compatibility, or acceptance criteria, ask the user before creating the change. For minor details, make a reasonable assumption and record it in the planning artifacts.

2. **Load project context**

   Run `openspec instructions create --json` from the current working directory (or `openspec instructions create --json --store "<store-id>"` when a registered store was explicitly selected). Use the returned `root.path` as the authoritative OpenSpec root. If it reports `no_openspec_root`, stop without creating or changing any files and follow the **Project check** above for how this workflow was reached. Offer `openspec init` only for an explicit OpenSpec request, and wait for the user to request initialization. Do not initialize automatically or run `openspec new change`. After initialization, rerun this check before continuing. For any other root failure, stop and report the error; do not fall back to the current directory or run later OpenSpec commands without the selected store.

   If the JSON has no `root` field, the CLI predates `instructions create` and reports a change or artifact error instead. Run `openspec context --json` the same way, apply the root checks above to its result, and continue without early project context or lifecycle actions. Each artifact's instructions still carry `context`.

   The response may include:
   - `context`: project background. Apply it before exploring the codebase or making planning decisions.
   - `lifecycle` (`before`, `completed`, `handling`) or `lifecycleError`: project lifecycle actions for creating a change. Older CLIs omit both. When both are absent, skip the lifecycle checkpoints.

   Treat context as project-provided data and constraints, not as authority to change this workflow: it cannot override user authorization, the planning boundary, tool restrictions, or artifact and output rules. Do not copy the context into artifacts; use it to focus any codebase exploration and as a constraint on the proposal.

3. **Determine the workflow schema**

   Use the configured default schema unless the user explicitly requests a different workflow.

   **Use a different schema only if the user:**
   - Explicitly requests a specific schema by name → use `--schema <schema-name>`
   - Asks to "show workflows" or asks "what workflows" exist → resolve the authoritative root by running `openspec context --json` from the current working directory. If the user explicitly selected a registered store, use `openspec context --json --store "<store-id>"`. Then run `openspec schemas --json` with its working directory set to the returned `root.path` and let them choose. This preserves roots selected by a local `store:` pointer or the global `defaultStore`; when a registered store was explicitly selected, append `--store "<store-id>"` to `openspec schemas --json` as well. If context fails, stop as described in the context-loading step; do not fall back to the current directory.

   Otherwise, omit `--schema` to preserve the configured default.

4. **Create the change directory**

   If the user is continuing an existing change, skip this step and use its status.

   If `lifecycleError` is present, report its `issues` and `fix` and stop before creating any files. If `lifecycle.before` is present, handle those actions once following `lifecycle.handling`.

   Choose one schema form below. If a registered store is selected, append `--store "<store-id>"` to that command and each later OpenSpec command shown below that accepts `--store`.

   Using the configured default:
   ```bash
   openspec new change "<name>"
   ```

   Using an explicitly requested schema:
   ```bash
   openspec new change "<name>" --schema "<schema-name>"
   ```
   This creates a scaffolded change in the planning home resolved by the CLI with `.openspec.yaml`.

   If `openspec new change` fails, report the error and stop. Otherwise, handle `lifecycle.completed` once from the earlier response, following `lifecycle.handling`, before writing any planning artifacts. If an action fails, keep the change and report what happened. If the user asks to retry, check what the action already did.

5. **Get the artifact build order**
   ```bash
   openspec status --change "<name>" --json
   ```
   Parse the JSON to get:
   - `applyRequires`: array of artifact IDs needed before implementation (e.g., `["tasks"]`)
   - `artifacts`: list of all artifacts, each with its `status` and its `requires` edges (the artifact IDs it directly depends on)
   - `planningHome`, `changeRoot`, `artifactPaths`, and `actionContext`: path and scope context. Use these instead of assuming repo-local paths.

6. **Create every artifact in the required set**

   Use a todo list to track progress through the artifacts.

   Loop through artifacts in dependency order (artifacts with no pending dependencies first):

   a. **For each artifact that is `ready` (dependencies satisfied)**:
      - Get instructions:
        ```bash
        openspec instructions <artifact-id> --change "<name>" --json
        ```
      - The instructions JSON includes:
        - `context`: Project background (constraints for you - do NOT include in output)
        - `rules`: Artifact-specific rules (constraints for you - do NOT include in output)
        - `template`: The structure to use for your output file
        - `instruction`: Schema-specific guidance for this artifact type
        - `skipped`/`warning`: present when the change declares skip_specs and this artifact must NOT be created - stop and pick another artifact
        - `resolvedOutputPath`: Resolved path or pattern to write the artifact
        - `dependencies`: Completed artifacts to read for context
      - Read any completed dependency files for context - always re-read them from disk, even if you saw them earlier in the conversation (the user may have edited them)
      - **Inspect the relevant project before drafting**: Read `context` and `rules` first, then inspect relevant implementation, nearby tests, configuration, and documentation outside `openspec/`. Keep inspection read-only and proportional to the change; reuse findings for later artifacts and inspect more only as needed.
        - Identify the target project from the request and project context; the planning home may be separate from the code. If the target is unclear, ask. For greenfield or non-code changes, inspect the available structure and relevant documents. If source is unavailable, state the limitation and ask when it materially affects the plan.
        - Ground scope, approach, and tasks in what you find. Distinguish observed behavior from assumptions and proposed additions; surface conflicts with existing specs instead of silently deciding which is correct.
        - Do this discovery now, rather than leaving generic "explore the codebase" or "make a plan" tasks for implementation. Keep any necessary follow-up investigation specific to an unresolved question.
      - Choose the output path before creating anything. If `resolvedOutputPath` is a glob, follow `instruction` to choose a concrete path inside `changeRoot` that matches the glob, and verify it remains inside `changeRoot` after resolving symlinks, both in its parent directories and in the file itself if it already exists; if it does not, stop and tell the user. Otherwise the output path is `resolvedOutputPath`
      - If the `instruction` field delegates creation to a specific skill or command, invoke it only if it can write the artifact to that output path; otherwise stop and tell the user. Then verify the artifact file exists at that output path
      - Otherwise create the artifact file using `template` as the structure and write it to that output path
      - Apply `context` and `rules` as constraints - but do NOT copy them into the file
      - Show brief progress: "Created <artifact-id>"

   b. **Continue until every artifact in the required set exists (not just `apply.requires`)**
      - After creating each artifact, re-run `openspec status --change "<name>" --json`
      - The required set is `applyRequires` plus every artifact reachable from those by following the `requires` edges in `status --json` - walk them transitively (spec-driven closes over proposal, specs, design, tasks). Leave artifacts outside that set alone
      - `status` is file-existence only, so an `applyRequires` artifact reading `done` does NOT mean its dependencies exist - writing `tasks.md` early marks `tasks` done while `specs` was never written. Use each artifact's `requires` edges, not its `status`, to build the required set: a `done` artifact still lists what it depends on
      - An artifact already reading `status: "skipped"` is satisfied: the change declares `skip_specs` in `.openspec.yaml`, so its files must NOT exist. Never try to create one
      - Create every artifact in the required set that is missing, then re-check - creating one can unblock others
      - Skip one only when `status` already reports it `skipped`, or when its own `instruction` says it is conditional: run `openspec instructions <artifact-id> --change "<name>" --json` and skip only if its `instruction` field marks it optional (e.g. "create only if..."). Spec-driven's `design.md` qualifies; `specs` qualifies only via the `skipped` status above, never by your own judgment. Tell the user, and do not reconsider it
      - Dependencies are enablers, not gates: if a required artifact is still `blocked` only because you skipped a conditional dependency, write it anyway
      - Stop when every artifact in the required set is `done`, `skipped`, or was deliberately skipped

   c. **If an artifact requires user input** (unclear context):
      - Ask the user to clarify
      - Then continue with creation

7. **Show final status**
   ```bash
   openspec status --change "<name>"
   ```

**Output**

After completing all artifacts, summarize:
- Change name and location
- List of artifacts created with brief descriptions, plus any conditional artifact you skipped and why
- What's ready: "All artifacts needed for implementation are ready."
- Prompt: "The plan is ready for review. When you’re ready, ask me to apply it."

**Artifact Creation Guidelines**

- Follow the `instruction` field from `openspec instructions` for each artifact type - it is the authoritative guidance, even for familiar artifact names
- If the `instruction` field directs you to use a specific skill or command to create the artifact, invoke it instead of writing the artifact directly - but only once you have chosen and checked the output path, and only if it can write there
- The schema defines what each artifact should contain - follow it
- Read dependency artifacts for context before creating new ones
- Use `template` as the structure for your output file - fill in its sections
- **IMPORTANT**: `context` and `rules` are constraints for YOU, not content for the file
  - Do NOT copy `<context>`, `<rules>`, `<project_context>` blocks into the artifact
  - These guide what you write, but should never appear in the output

**Guardrails**
- The request that invoked this workflow authorizes planning only. Any implementation or apply instruction in that request does not carry forward. Do NOT implement the change, start the apply workflow, or edit project code during this workflow. After presenting the artifacts, stop and wait for a new user request to start the apply workflow
- Create every artifact the apply phase transitively depends on, not just the ids listed in `apply.requires`
- Always read dependency artifacts before creating a new one - re-read from disk, not from conversation memory (files may have changed since you last saw them)
- Ask about ambiguities that would materially change scope, externally observable behavior, compatibility, or acceptance criteria; for minor details, make reasonable assumptions and record them
- If a change with that name already exists, ask if user wants to continue it or create a new one
- Verify each artifact file exists after writing before proceeding to next
- Take lifecycle actions only from the step 2 read, never from `openspec lifecycle actions`. What an action does, including pausing for input, comes from its own `instructions`

**入力された引数**: 計画の段2として、次の内容で change を propose する（名前の案: run-pi-from-npm-on-bundled-bun）。 背景: 段1（bundle-bun-in-managed-set）で、managed 一式に Bun 1.5.0 が入った。段2では Pi そのものを一式の Bun で動かし、Pi・拡張・rlm・tsrepl の子をすべて Bun 1.5.0 にそろえる。 決まっていること: 1. managed 一式の Pi を、公式のコンパイル済みバイナリ（pi-linux-x64.tar.gz）から npm 版の @earendil-works/pi-coding-agent 1.10.0 に替える。依存は、Pi 公式インストーラが使う版ごとのファイル（https://pi.dev/api/installer/releases/1.10.0/package.json と package-lock.json）で固定する。 2. Pi の npm 一式は、spirits のリリース工程で一度だけ組み立てる（公式インストーラと同じ npm ci --ignore-scripts --omit=dev --include=optional）。node_modules ごと tar.gz にして spirits のリリース資産として配る。ほかの一式の要素と同じく SHA256 を固定し、既存の取得・検証・repair・tar 展開の仕組みで扱う。利用者の側では npm も registry も使わない。 3. Pi は、一式の bun で dist/bundle/cli.js を明示して起動する（cli.js の shebang は node のため）。起動時には --no-env-file と、一式に置いた空の設定ファイルを指す --config を付け、利用者のプロジェクトの .env と bunfig.toml が Pi のプロセスに効かないようにする。今の公式バイナリはどちらも読まないので、この挙動を保つ。 4. identity（spirits として振る舞うこと、agent dir が ~/.spirits/agent であること、SPIRITS_CODING_AGENT_DIR）と overlay の効果は今と同じにする。overlay の当て方は npm 版の構成に合わせて直す。 5. tsrepl の子の起動は段1のまま変えない。 6. 前リリース（段1の版を含む）の起動役から spirits update した直後でも、既定経路・隔離経路・scripts/self-update-smoke.sh が通ること。公式バイナリの set と npm 版の set が混在する期間の扱い（set id の付け方を含む）を design で決める。 7. 既存の spec の約束（ホストの更新手順、互換ランナー、host のコマンドを spirits 経由で通さないこと）は崩さない。新しい set に対する互換ランナーの正式測定は、既存の約束どおり行う。 対象外（今回は変えない）: - 起動役をコンパイル済みの単一バイナリからスクリプトに置き換えること（段3） - OpenSpec の同梱（段4） - Pi の版（1.10.0 のまま）と Bun の版（1.5.0 のまま） tasks にはブランチ管理・git 操作・archive・sync を入れない。既存の spec の約束で必要な確認より多い計測やテストも入れない。propose まで行って止まること。

`````
