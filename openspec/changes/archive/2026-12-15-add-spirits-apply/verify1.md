# Verification Report: add-spirits-apply

検証日: 2026-12-14。検証環境: リポジトリ `/home/betiz/projects/spirits` (branch `main`)、`openspec` ローカル root (`source: nearest`)。検証は読み取りのみ (実装・計画成果物は変更していない)。

## Summary

| Dimension | Status |
|---|---|
| Completeness | 23/23 タスク完了、ADDED 9 + MODIFIED 1 の要件がすべて実装箇所あり |
| Correctness | 10/10 要件が実装に対応。47 シナリオ (41+6) のうち検証済 46、既存機構の再利用で間接検証 1 |
| Coherence | design Decision 1〜9 すべて追従。逸脱なし。軽微な指摘 5 件 (SUGGESTION) |

- 判定: **PASS (_critical なし、warning なし、suggestion 5 件_)**。アーカイブ可能な状態。
- REMOVED / RENAMED 要件はこの変更の delta に存在しない (`## ADDED` が `specs/spirits-apply`、`## MODIFIED Requirements` が `specs/dual-model-routing`) ため、削除・改名の照合は **Not applicable**。
- 検証ゲートの実測結果: `bun run check` (repo root) 終了コード 0 / `bun test`(apply 6 ファイル 74 pass・既存 6 ファイル 149 pass)/ `bash scripts/test-clean-env.sh` 全スイート `ok - all suites passed` / `openspec validate add-spirits-apply --strict` 終了コード 0・警告なし。

## 根拠とした成果物

- `openspec/changes/add-spirits-apply/proposal.md` / `design.md` (Decisions 1〜9) / `tasks.md` / `specs/spirits-apply/spec.md` / `specs/dual-model-routing/spec.md` / `evidence/tmux/2026-12-14-sprt-opsx-apply.md`

## Completeness

### Task Completion — 完了 (23/23)

`openspec instructions apply --change add-spirits-apply --json` の `progress` は `{ total: 23, complete: 23, remaining: 0 }`、`state: "all_done"`。`unavailableTrackingFiles` なし。全タスクに検証方法が明記され、対応する実装・テストが存在する。

| タスク群 | 実装 | 検証 |
|---|---|---|
| 1.1 / 1.2 / 1.3 固定値・starter 末尾追加・追記関数 | `constants.ts` (`COMMAND_SPIRITS_APPLY`、`STEP_NAME_OPSX_APPLY`、`APPLY_*`)、`STEP_DEFINITIONS.opsx-apply.starters` 末尾、`shared/regular-file.ts:appendRegularFileLine` | `bun run check` 0、`constants-steps.test.ts` に新規固定テスト |
| 2.1 同梱スキル | `harness/bundled-skills/sprt-opsx-apply/SKILL.md` + `definition.ts` 登録 | `bundled-skills.test.ts` (書き出し・一覧・`disableModelInvocation`・本文 assertions) |
| 3.x 入力解釈と change 解決 | `commands/apply/resolve.ts`、`change-completion.ts` の `readChangeList` / `ChangeList` を export 化して共用 | `spirits-apply-resolve.test.ts` (12 ケース) |
| 4.x 塊の組み立て | `commands/apply/chunk.ts` | `spirits-apply-chunk.test.ts` (10 ケース) |
| 5.x 進行ログ | `commands/apply/log.ts` + `appendRegularFileLine` | `spirits-apply-log.test.ts` (12 ケース) |
| 6.x / 7.x ループ・待機・解除 | `commands/apply/run.ts` | `spirits-apply-run.test.ts` (19 ケース) |
| 8.x 節注入 | `commands/apply/prompt.ts` | `spirits-apply-prompt.test.ts` (7 ケース) |
| 9.x コマンド登録と配線 | `commands/register.ts` (`registerCommand` + `/spirits-clear` からの `release`)、`index.ts` | `spirits-apply-command.test.ts` (12)、`managed-commands.test.ts` 4 コマンド化、`extension-degradation.test.ts` 購読数と理由コメント |
| 10.x 文書・実測・ゲート | `docs/spirits-design.md` §4.9 + ツリー、README / README.ja、`evidence/tmux/…` | 上記の全スイート |

### Spec Coverage — 完了

ADDED 9 要件 (spirits-apply) / MODIFIED 1 要件 (dual-model-routing) がすべて対応実装を持つ。MOFIED 側の基準 (`openspec/specs/dual-model-routing/spec.md:50` 「ワークフローのステップ別ロール」) は存在し、delta はその表をシナリオへ移して `opsx-apply` の開始コマンド末尾に `/skill:sprt-opsx-apply` を足す形になっている。`test/constants-steps.test.ts` の镜像と `keeps the supplied prompt body on the first skill starter` がそれを固定している。

## Correctness

### Requirement Implementation Mapping — 10/10

| 要件 | 実装 | 主な確認点 |
|---|---|---|
| /spirits-apply の入力文法 | `resolve.ts:parseApplyArguments` / `chooseChange` | 分類は `CHANGE_COMPLETION_WORD_CHARS` を共用。`Fix_v2` は一覧に無くても他の 1 件を adoption しない (`kind:"not-found"`) |
| change 名は openspec CLI で解決する | `resolve.changeListReader` → `change-completion.ts:readChangeList`、所在は entry 注入の `resolveChangeRoot` | 一覧読取の再実装なし (`ARCH-DUP`)。読み取り失敗は `unavailable` (=「実在しない」ではなく「分からない」) |
| 塊は tasks.md のグループ 1 つ | `chunk.ts:readTaskLayout` / `selectChunk` | 完了判定は CLI の追跡タスク + `line` → 見出しの対応付け。読み取れない・対応付けられないは `unreadable` / `unmatched` として停止 |
| 区切りの記入 | `run.ts:launch` が塊ごとに `appendEntry(CLEAR_ENTRY_TYPE)` | 2 塊で 2 本をテスト。境界の意味 (境界前を応答に含めない / compaction で持ち戻さない) は既存 `spirits-clear` 機構のまま |
| 塊は同梱スキル sprt-opsx-apply の起動で実行する | `run.ts:bundledSkillLoaded` + `sendUserMessage(…, { expandPromptTemplates: true })` | `source === "skill"` かつ `bundledSkillsRoot` 配下。不在・同名の利用者版では起動しない。スキルへ渡るのは change 名と当該グループの行のみ |
| システムプロンプトの節としての本文供給 | `prompt.ts:registerApplyPrompt` | gate は orchestrator の状態 (step 名ではない)。固定分 intent → proposal → design → specs、可変分が後ろ。読めない文書はその分だけ除外 |
| 塊の終わりの要約 | `log.ts:readChunkReport` / `capItem` + `run.ts:buildLine` | ハーネス分 (doneInChunk / doneOutside / files) とモデル分 (4 見出し) が分離。申告行は 2 形のみ。チェック済みのタスクの申告は除外 |
| 進行ログ 1 ファイル | `log.ts` + `shared/regular-file.ts:appendRegularFileLine` | `O_APPEND`+`O_NOFOLLOW`、末尾が改行で無ければ区切りを補う、読み直しは全行走査。symlink 置き場は書かず通知して送出停止 |
| 次塊への進行と待機 | `run.ts` (launch → confirm → answer → settle → branch) | 中断/エラーで進まない、未完了申告で待機、別入口の開始・`/spirits-clear`・session 境界で解除、再投入は対象解決前に拒否 |
| ワークフローのステップ別ロール (MODIFIED) | `constants.ts:STEP_DEFINITIONS` 末尾追加 | 先頭ではないことを専用テストで固定。run 側も routing の `handleInput` 経由で step が開くことを検証 |

### Scenario Coverage — 46/47 直接、1 間接

- 直接テスト済み: 入力文法 6、CLI 解決 1、塊 6、同梱スキル 4、節 3、要約 4、進行ログ 5、次塊への進行と待機 10、dual-model-routing 6。
- 間接 (既存機構の再利用): `区切りの記入 / 境界を跨いだ compaction が消した会話を持ち戻さない` は apply のテストではなく `test/managed-commands-clear.test.ts`(境界の除去と compaction 引継ぎ) と compat ハーネス (`scripts/managed-pi-compat/clear-boundary.ts`)、加えて `evidence/tmux/2026-12-14-sprt-opsx-apply.md` の実測 (chunk 2 で messages がリセット、節と要約は残る) で担保されている。新規テスト追加は不要と判断。
- 製品実測 (`tasks.md` 10.2): pinned Pi 1.8.0 + 隔離 HOME の 2 run で (a) 本文節を既知として振る舞う、(b) 検証で確認した項目だけ `- [x]`、(c) 4 見出しと申告行の形、が観測され `check` は両 run `clean`。

## Coherence

### Design Adherence — 追従 (逸脱なし)

| Decision | 実装 |
|---|---|
| 1 配置 + entry 注入 | `commands/apply/` の 5 モジュール。新規レイヤなし (`convention-registry.md` の `spirits:commands` glob 内で検査は通る)。共有状態は entry が 1 個作って両方に渡す |
| 2 塊起動と生命 5 段階 |送出 → 起動確認 (内容含有) → 回答蓄積 → settle 終端 (`agent_before_settle.outcome` / `agent_settled.aborted`) → 分岐。starter は末尾追加。`getCommands()` で同梱版を確認 |
| 3 節の gate は状態 | prompt.ts は step 名を見ず orchestrator 参照のみ。他 step 開始で破棄 |
| 4 JSONL 1 ファイル | 追記のみ、指示行は最初の塊より前、全行走査で復元 |
| 5 完了算出 | CLI の追跡タスク + `line` 対応付け。三級 (done / waiting / 読み取り不能・対応付け不能)。編集ファイルは成功した `edit`/`write` の `tool_result.input` |
| 6 モデル分 | 4 見出し + 申告 2 形 + 項目上限 (`APPLY_SUMMARY_ITEM_MAX_CHARS`) |
| 7 待機と解除 | `input` で結果を返すハンドラなし。(a) 他入口の開始 (b) clear (c) 再投入の前置拒否。session 境界で破棄 |
| 8 change 解決 | 一覧は補完と共用、語の分類も同一文字級、登録名スラッシュ無し、所在は既存 `resolveChangeRoot` |
| 9 グループ無し change | `no-groups` 種別で断る (`APPLY_NO_GROUPS_NOTICE`) |

### Code Pattern Consistency — 追従

フェイク host への追加は `FakePi.sent` / `refuseSend` の最小限。doc-comment で隣接層との関係 (`ARCH-SPIRITS-LAYER`, `ARCH-DUP`, `ARCH-SPIRITS-LAYER` の entry 注入) を説明する既存スタイルに沿う。`any`・inline import なし (`bun run check` が tsc ごと通る)。テストはフェイク host とフェイク provider のみで実 `openspec` / 実 API を呼ばない。

## Issues

### CRITICAL

なし。

### WARNING

なし。

### SUGGESTION

1. **`chunk.ts:tasksOfSource` が `sourcePath` 欠落のタスクを通す** (`packages/spirits/src/commands/apply/chunk.ts:150` 付近)。要件「完了に数えるのは、選択した change の tasks.md に対応づけられたタスクだけ」に照らすと、`sourcePath === undefined` を許すのは緩い。行番号がこの `tasks.md` の見出し射影に入るものだけなので实际の影響は小さい (未完了の它在タスクは待機か停止側に倒れる) が、完全一致に変更するか、緩さをコメントで明記する。
2. **`index.ts:339-341` のコメントが実配置と食い違う**。「It registers after the command surface」とあるが `registerApplyPrompt` は `registerManagedCommands` (index.ts:346) より前Registration されている (`extension-degradation.test.ts` の並び記述「…the chunked apply loop, the commands, verify」とも不整合)。コメントを実態に合わせる。
3. **orchestrator の通知 severity が常に `warning`** (`packages/spirits/src/index.ts:334-336`)。完了報告 `APPLY_COMPLETED_NOTICE` も警告として出る (evidence 側でも cosmetic 所見として記録済み、コマンド経路は `"info"` を渡している)。もう一方の cosmetic: `prompt.ts:variablePart` の「### 前の塊 1 1. 定数」でグループ番号が二重 (`groupHeading` 自体が番号付き)。
4. **`run.ts:opensOtherStep` が `pi.getCommands()` を見ない** (`packages/spirits/src/commands/apply/run.ts:470` 付近)。routing は `routing/phase.ts:408` で `getCommands()` の実在を照合しているため、未ロードの starter でも orchestration を終える方向に効く。既存の全 starter が同梱なので実害は出ていないが、判定元を揃えると分岐が消える。
5. **作業ツリーにこの変更の Impact 外の改修が混在している**: `.pi/prompts/opsx-*.md` (12) と `.pi/skills/openspec-*` (12) の削除、`.agents/` の新規、`openspec/config.yaml` の文字列折返し + `skillsScope: project`。いずれも proposal.md / design.md の Impact に現れない (他セッションの作業とみられる)。アーカイブ前に、この change の範囲ではないことを確認しておく。

## Final Assessment

**No critical issues or warnings. 5 suggestion(s) to consider. Ready for archive (with noted improvements).**

- 全タスク完了、ADDED/MODIFIED 10 要件すべてに実装とテストがある。REMOVED/RENAMED はこの変更には無く、その照合は Not applicable。
- 検証ゲート (`bun run check`、適用・既存テスト、`scripts/test-clean-env.sh` 全スイート、`openspec validate --strict`) はすべて終了コード 0。
- SUGGESTION 1〜4 は実装の小さな整備、5 は作業ツリーの切り分けの確認。アーカイブの前提ではない。
