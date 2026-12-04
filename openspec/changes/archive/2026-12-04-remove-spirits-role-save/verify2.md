# 検証レポート: remove-spirits-role-save

## サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 13/13 タスク完了、MODIFIED 12 要件すべてに実装の証拠 / REMOVED 5 要件は実装残骸 0 件 |
| 正確性 | 12/12 要件をカバー。変更された 22 シナリオ（追加 1・書き換え 21）を確認、警告 2 |
| 一貫性 | design 決定 1〜6 すべて準拠、コードパターンの逸脱なし。警告 1（テストの spec 参照） |

ADDED / RENAMED 要件は 0、本仕様から落ちたシナリオは 0 件（delta の 61 シナリオのうち 39 は本仕様と同一文のまま = 本変更の再検証対象外、22 が差分で変化したシナリオ）。

## 確認した証拠

- `openspec instructions apply`: `taskTrackingConfigured: true`、`progress` 13/13、`remaining: 0`、`unavailableTrackingFiles` なし。
- タスク 4.1 の grep 手順をリポジトリルートで再実行。専用シンボル 1 本目（`ROLE_SAVE_|applyRoleSave|decideSave|…|registeredProviders`）は **0 件（exit 1）**。2 本目・3 本目・4 本目のヒットはすべてタスクの許容区分 (a) Pi の `/model`・`/thinking` の Ctrl+S、(b) verify レポート保存、(c) 歴史記録、(d) `matrix.ts` の `default-save`、(e) 削除を記述する文。コマンド 5 ファイル側の `save` ヒット 3 件（`packages/spirits/src/commands/role-panel.ts:857`、`packages/spirits/src/commands/register.ts:397`、`packages/spirits/src/commands/role-write.ts:79`）は一般的な動詞としての `save` で、廃止操作への参照ではない。
- タスク 4.2 は検証側で再実行した。最終記録 `bash scripts/test-clean-env.sh` → `/tmp/spirits-verify-clean-env.log`（`/tmp/spirits-clean-env7.log` 以降に src/test の更新があったため）: check = biome `Checked 29 files … No fixes applied` + `tsc -p tsconfig.scripts.json` + `tsc --noEmit` 無エラー、test = `1657 pass / 0 fail / 7244 expect() calls`（131 files、111.14s）、install = `97 passed, 0 failed`、tmux-verify = `125 passed, 0 failed`、summary = `ok - all suites passed…`。skip / todo 0 件。
- `openspec validate remove-spirits-role-save --strict` → 有効。

## 重大

なし。

- REMOVED 5 要件（`save` の保存・見送り・行と通知・normal 解決検査・ディスク値と実効値の区別）は実装から消えていることを確認: `RoleWrite` から `declined` / `skipped` が消え（`packages/spirits/src/commands/role-write.ts:30-47`）、`RoleWriteDeps.saveSettings` も消え、一覧の `save` 行・`SEPARATOR_ROW`・`RolePanelList`・`isActionRow` / `isConfirmEnter`・`routingOffFact` は `packages/spirits/src/commands/role-panel.ts` から削除済みで、通常行はホスト公開の `SettingsList` に直接任せている（`role-panel.ts:884`）。`patchGlobalSettingsIfChanged` / `patchSettingsFileIfChanged` / `SettingsPatchDecider` は `settings-store.ts` から削除、共用の `mutateUnderLock` と条件付き `unset`（`deleteGlobalSettingsPathIfPresent`）は残存。`ModelLookup` は `Pick<…, "getAvailable" | "hasConfiguredAuth">` のみ（`packages/spirits/src/routing/resolve.ts:19`）。
- 廃止した要件名（`save はディスク上の結果と実効状態を区別する` など 5 件＋`save はモデルスコープを変更しない`）への参照は src / test / docs / scripts に 0 件。

## 警告

1. **テストの spec 参照が実在しない要件名を指している** — `packages/spirits/test/managed-role-status.test.ts:537` のコメントが `spec "managed-commands / status は設定の実効値とファイルの値を区別する"` と引くが、その要件名は本仕様（`openspec/specs/managed-commands/spec.md`、39 要件）にも仕様差分にも存在しない。design 決定 5 が移し替えた先は「`/spirits-role status` は稼働状況を出す」のシナリオ「実効状態だけを出し保存履歴は出さない」で、実装とテスト本体はその期待どおり（`managed-role-status.test.ts:543`、末尾の `expect(report).not.toContain("sav")`）。
   推奨: 当該コメントの参照を 「`/spirits-role status` は稼働状況を出す / 実効状態だけを出し保存履歴は出さない」 に修正する（従来引用していた「save はディスク上の結果と実効状態を区別する」は REMOVED なので、そのままではアーカイブ後に必ず宙に浮く）。
2. **シナリオ「実効状態だけを出し保存履歴は出さない」の GIVEN が半分のセッションでしか検証されていない** — 仕様は「`spirits/auto` を選んで振り分けが有効なセッションと、物理モデルを選んで振り分けが無効なセッションの両方」で保存履歴を出さないことを求めるが、`managed-role-status.test.ts:543` の `status()` は既定が `model: AUTO`（`managed-role-status.test.ts:78`）で有効側のみの検証。物理モデル側は `managed-role-status.test.ts:124`（`reports routing disabled on a physical model`）が別にあるが、保存履歴を出さないことの assert を持たない。
   推奨: 同じ編集のあとの `status(...)` を `{ model: FAKE_MODEL }` でもう 1 回呼び、`expect(report).not.toContain("sav")` を追加する。

## 提案

1. **シナリオ「Pi の書き込みと交互に書く」の THEN が名指すキーと実テストのキーが違う** — THEN は「spirits が書いた role」だが、`packages/spirits/test/managed-commands.test.ts:556` は `normal thinking high`（`models.thinking.normal`）を書く。Pi 側は `packages/spirits/test/fixtures/pi-settings-writer-child.ts:24` の `setDefaultThinkingLevel` で仕様どおり。マージ保持の性質は同じキー経路だが、コマンドを `"normal"`（role lock → `models.role`）にすると THEN のキー名と一致する。
2. **`docs/spirits-host-upgrade.md:474` の旧行順の実測に时代の注記が無い** — 現行手順（`:222`）は「操作行も空の区行も無いこと」に更新済みだが、`## 実測の記録 (Pi 1.6.0)` の `save` / 空行 / `role lock` … という行はそのまま。セクション内の tmux 記録が「起動役 0.8.99 + Pi 1.6.0」を名乗るので帰属は取れるが、design.md の Open Question が実装判断に委ねたとおり、「`remove-spirits-role-save` 前の行順」の一言を足すと次の検証者が現行手順と取り違えない。
3. **旧 `save` を残すシナリオ名が本文と反対の意味で読める** — 「引数誤りの使い方に save が載る」「save は確認 Enter だけで作動する」「物理モデル選択中の save はこの警告ではない」は本文が廃止後の期待に差し替わっており、design 決定 5（意図しない欠落検出のため名前を維持）の範囲内。次にこれらの要件を触る変更が来たら、反転したことを示す名前への改名を検討する（今回の改名は MODIFIED の照合を壊すので不可）。
4. **`hold` モードのシグナル待ちがスリープ無し** — `packages/spirits/test/fixtures/settings-writer-child.ts:40` の `while (!existsSync(signal))` は 5 秒上限で空き CPUs を回す。spirit 側の再試行予算が 10 回 × 20ms ≈ 180ms（`packages/spirits/src/commands/settings-store.ts:27-28`）なので時間は十分で flaky ではないが、ループ内に 1 回の short sleep があると竞速テストの CPU に優しい。

## 設計の遵守（参考）

- 決定 1: 旧入力は `commands/register.ts:173` の `case "usage"` の `ctx.ui.notify` 1 経路のみ。`USAGE`（`register.ts:141`）は `save` 節だけ削除し新文言は無し。理由文は `… is not a role, a step, or status`（`commands/role.ts:180`）。補完 1 語目からも `ROLE_SAVE_WORD` を除去（`register.ts:670`）。専用 print 出力は追加していない。
- 決定 2: 一覧は `role lock` 先頭、操作行・区行なし（`packages/spirits/test/managed-role-panel.test.ts:732`、`:156`）。`closingNotice` は消し、`saved, but the reload did not finish: …` 警告は残した（`role-panel.ts:896`）。`getKeybindings` は cancel 用に維持（`role-panel.ts:1086`）。置き換えテストは既存 `driveScreen` の `fail` オプションのみ使用（HEAD から有る補助、新規補助なし）。
- 決定 3: 専用予告・書き込み系を削除、`ROLE_SAVE_WORD` / `ROLE_SAVE_ROW`（一覧参照を消すタスク）と `ROLE_SAVE_SUGGESTION_MAX`（`role-write.ts` が最後の参照元）を規定どおりの順で削除。`defaultProvider` / `defaultModel` のキー定数と `routingEnablementLines` を含む `status`・警告の共用経路は維持。
- 決定 4: `routing/router.ts:203` の `has no normal model` は無変更、4 言語 README と `docs/spirits-managed-pi.md:156` に `models.normal` 事前設定の案内。
- 決定 5: `scripts/managed-pi-compat/matrix.ts` は無変更、`docs/spirits-managed-pi-design.md` は状態表に 1 行追加のみ（`:15`）。
- 決定 6: 初回作成の保証は spirits 同士（`managed-commands.test.ts:356`、`:395`）、Pi との共存は公開 API を呼ぶ別プロセスの実書き手（`test/fixtures/pi-settings-writer-child.ts`）で検証し、Pi 1.6.0 の初回作成競合は既知の制約として仕様と design に明記。

## 最終評価

重大な問題はありません。考慮すべき警告は 2 つあります（テストの spec 参照 1 件、シナリオ「実効状態だけを出し保存履歴は出さない」の物理モデル側の assert 欠落）。検討すると良い提案は 4 件です。アーカイブの準備ができました（改善点が指摘されています）。本仕様の同期とアーカイブはタスク 4.1 のとおりこの実装タスクに含まれていないため、アーカイブ時に別途行ってください。