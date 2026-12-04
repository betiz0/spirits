## 検証レポート: remove-spirits-role-save

### サマリー
| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 13/13 タスク完了、MODIFIED 12 要件 + REMOVED 5 要件を実装残存なしで確認 |
| 正確性 | 12/12 要件を実装とテストでカバー（ADDED 0、MODIFIED シナリオ 60 件） |
| 一貫性 | 準拠（design 決定 1〜5 をすべて遵守）、重大な逸脱なし |

未検証のチェックは 0 件。`specs` / `design` / `tasks` はすべて読み取り可能で、意図的なスキップ（`skip_specs` 等）はこの変更に出ていない。

### 完全性

**タスクの完了**: 13/13、`progress.remaining = 0`、`taskTrackingConfigured: true`、`unavailableTrackingFiles` なし。

**仕様範囲**（`specs/managed-commands/spec.md`）: MODIFIED 12 / REMOVED 5 / ADDED 0。

- MODIFIED 12 要件名は本仕様 `openspec/specs/managed-commands/spec.md`（39 要件）にすべて存在し、要件ごとのシナリオ名集合も本仕様と完全一致。アーカイブ同期で意図せず消えるシナリオは 0 件（design 決定 5 の「シナリオ名は維持し本文だけ差し替える」を実測で確認）。
- REMOVED 5 件はすべて振る舞いが消えている（grep 手順 1 本目 = 0 件 / `rg` exit 1 を実測）。
  - `save` の専用解析・`case "save"`・`USAGE` の 1 節・補完語彙 → `commands/role.ts:120-180`、`commands/register.ts:141`、`commands/register.ts:657-676`
  - `applyRoleSave` / `decideSave` / `describeSavePreview` / `saveDeclination` / `SessionSelection` / `SaveDecision` / `RoleWrite.declined` / `.skipped` / `RoleWriteDeps.saveSettings` → `commands/role-write.ts`（373 行削減）
  - `patchGlobalSettingsIfChanged` / `patchSettingsFileIfChanged` / `SettingsPatchDecider` → `commands/settings-store.ts`。共用の `mutateUnderLock`、条件付き `unset`、`readSettingsFile` / `globalSettingsPath`（`src/index.ts:101` と `deleteGlobalSettingsPathIfPresent` が使用）は維持
  - 保存行・区行・`RolePanelList`・`isActionRow` / `isConfirmEnter`・`lastSave` / `runSave` / `saveResult`・`routingOffFact`・`closingNotice`・`globalPreview` / `saveSelection` → `commands/role-panel.ts`、`commands/register.ts`
  - `ModelLookup.getRegisteredProviderIds` と fake の `registeredProviders` → `routing/resolve.ts`、`test/routing/fake-pi.ts`。`defaultProvider` / `defaultModel` は読み取り専用（`config.ts:208-209`、`routing/router.ts:203` は案内文）で書き込み経路は残存なし
  - 専用定数 `ROLE_SAVE_WORD` / `ROLE_SAVE_ROW` / `ROLE_SAVE_SUGGESTION_MAX` → `constants.ts` から削除

### 正確性

| 要件 | 実装 | テスト |
|---|---|---|
| 設定ファイルの作成はロック下で行う | `settings-store.ts:141-176`（`mutateUnderLock` 不変） | `managed-commands.test.ts:355`（保持→失敗→他キー→再実行の 4 手順）、`:391` |
| 設定の書き込みは Pi と同じロック手順で行う | `settings-store.ts:178-298`（`IfChanged` ラッパーのみ削除） | `a settings write keeps the keys it was not told about`、`a step write keeps the sibling steps`、`unset deletes only the named key`、`two processes that write different fields both land` |
| 専用コマンドの表面の違いを文書に残す | `docs/spirits-managed-pi.md:156`、README 4 言語（`README.md:132-136` / `README.ja.md:111-115` / `README.zh.md:106-110` / `README.de-CH.md:106-110`） | 文書が実装。5 facts（`/model` Ctrl+S、`/model <ref>` は保存しない、`/thinking` Ctrl+S 別キー、`enabledModels`、`settings.json` と `--model` の区別）を 5 ファイルすべてで実測。自動テストは無し（タスク 3.3 の前提どおり） |
| `/spirits-role` は対象 項目 値の文法で設定する | `role.ts:120-180`（`save` 分岐削除、理由文を `… is not a role, a step, or status` に更新） | `managed-role-command.test.ts:449`、`:467`（TUI/RPC/print で未知語と同一通知・設定/ロック/記録/reload 不変・stdout 無出力）、`the usage does not name save` |
| `/spirits-role` は選んだ値を既定として保存する | `role-write.ts:84`、`:98` + `register.ts` の reload 経路 | `reloads last`、`keeps the session lock when the settings write fails`、`a saved role target is one string a reloaded read returns` |
| `/spirits-role` は対話端末で設定と稼働の一覧を開く | `role-panel.ts:431-483`（`role lock` 先頭、操作行も区行なし）、`:890`（ホスト `SettingsList` を直接使用） | `managed-role-panel.test.ts:698`（行順＋空行なし＋先頭 Enter でロック候補）、`reloads once on close`、`a browse that changes nothing does not reload`、`shows status outside the tui`、`print prints no status for the argumentless command` |
| 一覧の説明は実際の解決結果を示す | `role-panel.ts` の行説明生成 | 解決結果系テスト約 20 本（`an unusable target row names the model that answers`、`every row leads with the routing being off…` など） |
| 一覧の説明の thinking レベルは要求に載るレベルを示す | 同上 + `routing/plan.ts` | `a step row names the level its requests carry when strong falls back`、`the strong thinking row names the level a fallback carries`、`routing-request-plan.test.ts` 3 本 |
| `/spirits-role status` は稼働状況を出す | `role.ts:365-372`（`formatRoleStatus`） | `managed-role-status.test.ts` 21 本。`:554` の `not.toContain("sav")` で「保存履歴を載せない」を明示 assert |
| 振り分けを有効にする手順は対話端末で実行できるものを名指す | `role.ts:406`、`:419` | `status names the procedure …` 3 本、`names a procedure the session can run` |
| 物理モデルを選択している間の設定変更は振り分けが働いていないことを伝える | `register.ts:237-268`（`warnAfterChange`） | `says routing is off on any setting change while a physical model is selected`、`an unselected model saves a setting without the routing-off warning`、旧 save 入力の混合なしは `managed-role-command.test.ts:467` |
| 入力の補完は語彙を限定する | `register.ts:657-676` | `offers the vocabulary of the first word`（`save` 候補外を assert）、`offers nothing where the grammar has no more words` |

### 一貫性

**設計の遵守**（`design.md` 決定 1〜5）

- 決定 1: 旧入力は既存の不正入力経路のみ（`case "usage"` の `ctx.ui.notify` 1 経路）。代替コマンド・専用警告分岐・print 向け出力なし。`USAGE` は旧文から `/spirits-role save (it takes no item or value)` 節だけを除去 → 遵守。
- 決定 2: 設定行とサブメニューは残し、操作行機構（`RolePanelList` / `isActionRow` / `isConfirmEnter` / `SEPARATOR_ROW` / `SAVE_ROW_VALUE`）のみ削除、`SettingsList` を直接使用（`role-panel.ts:890`）。`getKeybindings` はキャンセル用に維持。再読み込み拒否警告 `saved, but the reload did not finish: …` は残り、`closingNotice` 相当だけを削除 → 遵守。
- 決定 3: 専用の予告・書き込みだけを除き、`mutateUnderLock` / 条件付き `unset` / `routingEnablementLines` / `defaultProvider`・`defaultModel` キー定数は維持。専用定数は「最後の参照を消すタスク」で削除された結果になっている → 遵守。
- 決定 4: 旧検査を移植せず、`routing/router.ts` の `has no normal model` は不変（ファイル未変更）。`models.normal` の事前設定案内は 4 言語 README と運用文書に記載 → 遵守。
- 決定 5: 削除契約は 5 要件、残す保証は通常編集・一覧・`status` に付け替え。`scripts/managed-pi-compat/matrix.ts` とそのテストは未変更。`docs/spirits-managed-pi-design.md` は状態表 1 行の追加のみで §3 と `default-save` の本文は未変更 → 遵守。design の Open Question（旧実測の扱い）も、旧行順の記述が `docs/spirits-host-upgrade.md:474` の `## 実測の記録 (Pi 1.6.0)` 下に残り、現行手順（同 `:222`）だけが新行順になっていることで解消済み。

**コードパターンの一貫性**: 新規ファイルなし、既存モジュール内の編集のみ。追加差分に `any`・動的 import・`require` なし。テストは既製の `driveScreen` の `fail` オプション（HEAD 時点から存在）を再利用し新しい補助は増やしていない。変更ファイルは proposal の Impact 範囲に収まる。

**実行した確認（実測）**

- `openspec validate remove-spirits-role-save --strict` → `変更 'remove-spirits-role-save' は有効です`（issues 0）
- タスク 4.1 の grep 手順 1 本目 → 0 件（`rg` exit 1）。2〜4 本目のヒットはすべて許容 (a)〜(e) に分類（Pi の `/model`・`/thinking` の Ctrl+S、verify レポート保存、歴史記録、互換マトリクスの `default-save`、旧 `save` を否定する記述）
- `bash scripts/test-clean-env.sh` → exit 0。`== check ==` biome `Checked 29 files … No fixes applied.` + `tsc` 2 本無エラー、`== test ==` `1651 pass` / `0 fail` / `7163 expect() calls` / `Ran 1651 tests across 131 files. [109.94s]`、`== install ==` `97 passed, 0 failed`、`== tmux-verify ==` `125 passed, 0 failed`、`== summary ==` `ok - all suites passed with no spirits or pi variables in the environment`。ランナー水準の skip / todo / fail は 0 件（`skip` の語が出た 2 件はいずれも `(pass)` のテスト名）

### 重大

なし。

### 警告

なし。

### 提案

1. `packages/spirits/test/managed-role-panel.test.ts:728` の spec 参照 `先行する編集の成功は後続の失敗で取り消されない` は現存するどのシナリオ名とも一致しない。同名系譜の `先行する編集の成功は save の失敗で取り消されない` は REMOVED 要件 `save はディスク上の結果と実効状態を区別する` 側にあるため、アーカイブ後に参照が宙に浮く。残す要件（`/spirits-role` は選んだ値を既定として保存する / 設定の書き込みが失敗する、または 一覧を開く 要件）へ読み替える。
2. `packages/spirits/test/managed-commands.test.ts:352` の spec 参照 `他のプロセスがロックを持つ` は、差分のシナリオ名 `ロックがない状態から初回保存する` に合わせる。
3. `packages/spirits/test/managed-commands.test.ts:389` の spec 参照 `同時の初回作成で両方のキーが残る` は、差分の `同時の初回保存で両方のキーが残る` と 1 語違う（`作成` → `保存`）。
4. `packages/spirits/src/commands/role-write.ts:124-131` の `saveFile` は `applied` が空のときに先頭 `"; "` を省いていた分岐を廃止した。現呼び出し 2 件（`:84`、`:98`）は常に非空なので実害はないが、空を渡す呼び出しが増えると `"; the setting was not saved: …"` になる。非空を型またはガードで担保する。
5. `docs/spirits-managed-pi-design.md:15` の新行は `実装 (…)` とだけ書き、同じ表の他行が持つ commit / archive 参照を欠く。コミット後に hash を追記して揃える。

### 最終評価

重大な問題や警告はありません。検討すべき提案は 5 件あります。アーカイブの準備ができました（改善点の指摘あり）。

補足（判定には含めない）:
- 実装はすべて未コミット（HEAD は design の基点 `ccfad58` のまま、`24 files changed, 390 insertions(+), 2968 deletions(-)`）。本仕様の同期とアーカイブはタスク 4.1 の対象外で、`openspec/specs/managed-commands/spec.md` は 39 要件のまま（REMOVED 5 要件はまだ本仕様側にあり、アーカイブ時に差分どおり削除されることを事前確認済み）。
- テスト本数は 1703 → 1651。専用保存系を削除し、初回書き込み・ロック・候補選択・`status` 実効値のケースを通常の編集経路へ付け替えた結果で、タスク 2.2 / 2.3 の意図どおり。