# 検証レポート: add-project-role-settings

検証日: 2026-12-05 / schema: spec-driven / 変更: `openspec/changes/add-project-role-settings/`

## サマリー

| 観点 | 状態 |
|------|------|
| 完全性 | 14/14 タスク完了 (残数 0)。要件 16 件 (ADDED 5 / MODIFIED 11、REMOVED 0・RENAMED 0) すべてに実装の証拠あり |
| 正確性 | 16/16 要件をカバー。シナリオはテストで充足 (直接テストのないシナリオ 1 件は間接充足、提案 1 参照) |
| 一貫性 | 準拠 (design D1–D8 をすべて遵守。コードパターンは既存規約と一致) |

## 検証した証拠

- `openspec status` / `instructions apply`: タスク 14/14、`progress.remaining: 0`、追跡ファイルは利用可能。
- `cd packages/spirits && bun test`: **1775 pass / 0 fail** (134 files, 118.8s)。architecture-conventions 含む。
- `bun run check` (biome + scripts tsc + package tsc): 通過。
- `openspec validate add-project-role-settings --strict`: 有効。
- 実装コードの全ファイル読解 (下表) とテスト名・本文の照合。

## 要件 → 実装マッピング (要点)

| 要件 (delta spec) | 実装 | 主なテスト |
|---|---|---|
| 作成はロック下 / 書き込みは Pi と同じロック手順 (MODIFIED) | `settings-store.ts:159` `mutateUnderLock` (ロック→読み→マージ→書)、`resolvedProjectTarget:312` (リンク_escape 拒否) | `managed-commands.test.ts:370,409,525,545,595,640,731,765` |
| 対象 項目 値の文法 + `global` 語 (MODIFIED) | `role.ts:91,134` `parseRoleCommand` (scope 切替、`global` 単独/`global status` は usage) | `managed-role-command.test.ts:104,131,239,253,278,294` |
| 補完の語彙限定 (MODIFIED) | `register.ts:754` `roleCompletions` (1 語目に `global`、`global` の後は `status` なし) | `managed-role-completion.test.ts:19,36,70` |
| 選んだ値を既定として保存 (MODIFIED) | `role-write.ts:101` `applyRoleSetting` (scope 付き)、reload は書き込み後 1 回 | `managed-role-command.test.ts:441,500,520` |
| status は稼働状況 (MODIFIED) | `register.ts:396` `statusReport` (writeTarget・承認状態・出どころ・スコープ付き ignored) | `managed-role-status.test.ts:769,786,802,821` |
| モデル行の受理集合 / 一覧の説明 / badge (MODIFIED) | `role-panel.ts` `apply` (受理集合・unset は実在キーのみ削除)、`register.ts` `drawBadge` 全状態変更点 | `managed-role-panel.test.ts:605-727,1410`、`routing-integration.test.ts:515` |
| 一覧は保存先を切り替えられる (ADDED) | `role-panel.ts:424` (既定 project)、`:855` `saveRow` (末尾、切替は設定書き込みではない) | `managed-role-panel.test.ts:192,2353,2383` |
| プロジェクト設定の適用には承認 (ADDED) | `register.ts:382` `approveOnRoutingSelection` (TUI + `spirits/auto` + set/cycle)、`role-panel.ts:1015` (クローズ時承認) | `role-approval.test.ts:55,65,76,86,98`、`managed-role-panel.test.ts:2439,2461,2504` |
| 承認記録は不一致で上書き・fail closed (ADDED) | `role-approvals.ts:117` `readRoleApproval` (`{expired: 値}` 上書き、sentinel、読めない記録は未承認) | `role-approvals.test.ts:39,53,65,90,106,127,139,156,186` |
| 既定ロールの読み取り (MODIFIED) | `routing/register.ts:202,236` (session_start も注入された reader 経由) | `routing-resolve.test.ts:181`、`routing-register.test.ts:97,110,242` |
| role 設定は項目単位で優先 (ADDED) | `config.ts:324` `readLayeredRoleSettings` (純粋な重ね合わせ、`commands` を import しない) | `routing-resolve.test.ts:158,196,230`、`routing-step-settings.test.ts:106` |
| 未承認は解決に参加しない (ADDED) | `role-settings.ts:78` (approved のときだけ project を overlay へ)、`index.ts:172` (entry が合成し routing/rlm へ注入) | `routing-resolve.test.ts:181`、`managed-role-status.test.ts:769` |

設計決定 D1–D8 の遵守も個別に確認した: cwd 基準パス (`projectSettingsPath:292`)、2 ファイル直接読み + entry 合成 (`index.ts:172`、routing/rlm からの `commands` import は grep で 0 件)、agent dir の承認ファイル (`role-approvals.json`)、承認機会の 2 つのみ、解決ごとの内容ハッシュ照合 (キャッシュなし)、`global` 語 + 末尾保存先行、tombstone なしの unset、スコープ付き診断 (`config.ts:412`)。

## 優先度別の問題

### 重大 (アーカイブ前に修正する必要があります)

なし。

### 警告 (修正する必要があります)

なし。

### 提案 (修正すると良いでしょう)

1. **「プロジェクトの既定ロールがユーザーより優先される」シナリオに直接テストがない**
   `specs/dual-model-routing/spec.md` の「既定ロールの読み取り」のこのシナリオは、承認済みプロジェクトの `models.role` がユーザーの `models.role` を打ち消すケースを直接検証するテストがない。同じ重ね合わせ経路は strong/normal で双方向にテスト済み (`test/managed-role-status.test.ts:786`、`test/routing-resolve.test.ts:158`) で、未承認→ユーザーの defaultRole も (`test/routing-resolve.test.ts:181`)、単一ファイル読みも (`test/config.test.ts:188`) カバーされているため実用上のリスクは低い。
   推奨: `test/routing-resolve.test.ts` の overlay 節に 1 ケース追加する — project `{ models: { role: "strong" } }` + user `{ models: { role: "normal" } }` で `defaultRole === "strong"`、`provenance.role === "project"` を確認する。

2. **解決 1 回でプロジェクトファイルが複数回読まれ、overlay の内容と承認照合の内容の間に極めて狭い競合窓がある**
   `role-settings.ts:90` の `read()` は `scanFile` でプロジェクト内容を 1 回読み、`readRoleApproval` 内の `contentState` (`role-approvals.ts:76`) が再度読む (しかも `readFileSync` と `readSettingsFile` で 2 回)。overlay に使うのは scan 時点の内容、承認比較に使うのはその後の再読み getContent のハッシュなので、2 読みのあいだファイルが変わると、理論上は「別の内容の承認」で scan 時点の内容を 1 回だけ解決しうる (次の解決で自動回復し、承認記録は壊れない)。design D5 の「3 回の小さいファイル読み」の記述よりも実読み取りは多い。
   推奨: `readRoleApproval` が reader の読み取り済み内容を (または同じバッファのハッシュを) 受け取る形にして、比較と overlay が同一の内容を使うようにする。

## 限界

- タスク 6.3 (tmux 実機確認) と 6.4 の目的観測は実装セッションの記録として受け入れた (タスク完了チェックは passe)。本検証では対話 tmux セッションを再実行していない。compat runner の `mp-target`/`mp-level` が `/spirits-role global ...` へ切り替わっていることは `scripts/managed-pi-compat/run.ts:1910-1919` で確認した。
- 作業ツリーには本変更以外の未コミット変更が並んでいる (`src/repl/child-entry.ts`、`format.ts`、`metrics.ts`、`openspec/specs/tsrepl/spec.md` など。内容から bound-tsrepl-late-notices 変更のものと判断)。本検証は add-project-role-settings のファイル範囲に限定した。

## 最終評価

重大な問題や警告はありません。検討すべき提案が 2 件あります。アーカイブの準備ができました（改善点の指摘あり）。