## 検証レポート: remove-spirits-role-save

### サマリー
| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 13/13 タスク完了（`remaining: 0`）、MODIFIED 12 / REMOVED 5 / ADDED 0。削除対象の実装残存 0 件 |
| 正確性 | 12 要件を実装とテストで確認。1 シナリオの分岐（物理モデル側の `status`）は未検証 |
| 一貫性 | design 決定 1〜5 をすべて遵守。ただし新規コメント 2 箇所が実在しない仕様名を参照 |

未検証として明示するのは「一覧と status が信頼済み project の上書きを反映する」保証の仕様上の受け皿（下記 警告 2）と、シナリオ `実効状態だけを出し保存履歴は出さない` の物理モデル側（警告 3）。`specs` / `design` / `tasks` はすべて読み取り可能で、`skip_specs` 等の意図的なスキップは無し。

### 完全性

**タスクの完了**: 13/13。`openspec status` は `4/4 artifacts`、`openspec instructions apply` は `progress: 13/13 / remaining: 0`、`taskTrackingConfigured: true`、`unavailableTrackingFiles: []`。

**仕様範囲**（`specs/managed-commands/spec.md`、ADDED 0 / MODIFIED 12 / REMOVED 5）

- REMOVED 5 要件名はすべて本仕様 `openspec/specs/managed-commands/spec.md`（39 要件）に存在し、振る舞いが消えていることを grep で実測:
  - `case "save"` と `ROLE_SAVE_WORD` 分岐 → `src/commands/role.ts` の解析は `<role>|<step>|status` と `usage` のみ。`USAGE` の `save` 節も無し（`rg 'ROLE_SAVE|declined|skipped' src` は exit 1）
  - `applyRoleSave` / `decideSave` / `describeSavePreview` / `saveDeclination` / `RoleWriteDeps.saveSettings` → `src/commands/role-write.ts` から削除（`RoleWrite` は `saved` / `failure` のみ）
  - `patchGlobalSettingsIfChanged` / `patchSettingsFileIfChanged` / `SettingsPatchDecider` → `src/commands/settings-store.ts` から削除。共用の `mutateUnderLock`、条件付き `unset`、`readSettingsFile` / `globalSettingsPath` は維持（`src/index.ts:101` と削除経路が使用）
  - 保存行・区行・`RolePanelList`・`isActionRow` / `isConfirmEnter`・`lastSave` / `runSave` / `saveResult`・`routingOffFact`・`closingNotice`・`globalPreview` / `saveSelection` → `src/commands/role-panel.ts` と `src/commands/register.ts` から削除。一覧はホストの `SettingsList` を直接使い、`row.id === "lock"` は判定として残る
  - `ModelLookup.getRegisteredProviderIds` と fake の `registeredProviders` → `src/routing/resolve.ts`、`test/routing/fake-pi.ts` から削除。`defaultProvider` / `defaultModel` は読み取り専用（`src/config.ts:208-209`、`src/routing/router.ts:203` は案内文）で書き込み経路は残存なし
  - 専用定数 `ROLE_SAVE_WORD` / `ROLE_SAVE_ROW` / `ROLE_SAVE_SUGGESTION_MAX` は `src/constants.ts` の `// command words` / `// settings list rows` 群から削除。`src/managed-pi/prompt.ts` の `saveMemoryUsage` は無関係（実在キー `memoryUsage.save` を使用）
- MODIFIED 12 要件名は本仕様と完全一致。要件ごとのシナリオ名集合を機械照合し、**本仕様側で消えるシナリオは 0 件**、差分側で増えるのは意図的な追加 `実効状態だけを出し保存履歴は出さない` の 1 件のみ（design 決定 5 の「本文だけ差し替え」を実測で確認）
- 実装差分は 24 files / +583 / -2986。テスト本数 1703 → 1657（専用保存系を削除し、初回書き込み・ロック・`status` 実効値のケースを通常の編集経路へ付け替えた結果でタスク 2.2 / 2.3 の意図どおり）

### 正確性

| 要件 | 実装 | テスト |
|---|---|---|
| 設定ファイルの作成はロック下で行う | `settings-store.ts:141`（`mutateUnderLock` 不変） | `managed-commands.test.ts:356`（保持→失敗→他キー→再実行の 4 手順）、`:394` |
| 設定の書き込みは Pi と同じロック手順で行う | `settings-store.ts:178`（`IfChanged` ラッパーのみ削除） | `a settings write keeps the keys it was not told about`、`a step write keeps the sibling steps`、`unset deletes only the named key`、`two processes that write different fields both land` |
| 専用コマンドの表面の違いを文書に残す | `docs/spirits-managed-pi.md:127`、README 4 言語（`README.md:132-136` / `README.ja.md:111-115` / `README.zh.md:106-110` / `README.de-CH.md:106-110`） | 文書が実装。5 facts（`app.models.save`、`app.thinking.save`、`buildSessionOptions`、`spirits/auto has no normal model`、`settings.json` と `--model` の区別、`role lock` 先頭、`/model <provider/…` は保存しない）を 5 ファイルすべてで機械照合し全件一致。自動テストは無し（タスク 3.3 の前提どおり） |
| `/spirits-role` は対象 項目 値の文法で設定する | `role.ts:120-176`（`save` 分岐削除、理由文を `… is not a role, a step, or status` に更新） | `managed-role-command.test.ts:355` の旧入力 4 系統表、`:422`（TUI/RPC/print で未知語と同一通知・設定/ロック/記録/reload 不変・stdout 無出力）、`:303`（usage に `save` が載らない） |
| `/spirits-role` は選んだ値を既定として保存する | `role-write.ts:84`、`:98` | `managed-commands.test.ts:274`、`managed-role-command.test.ts:241`、`managed-role-panel.test.ts:2158`、`managed-commands.test.ts:506` |
| `/spirits-role` は対話端末で設定と稼働の一覧を開く | `role-panel.ts:275-318`、`:344`（`SettingsList` を直接使用） | `managed-role-panel.test.ts:698`（行順＋空行なし＋先頭 Enter でロック候補）、`:2272`、`:2225`、`:2288` |
| 一覧の説明は実際の解決結果を示す | 行説明生成（`role-panel.ts`） | `managed-role-panel.test.ts:282`、`:417`、`:642`、`:672`、`:709`、`:730` |
| 一覧の説明の thinking レベルは要求に載るレベルを示す | 同上 + `routing/plan.ts` | `managed-role-panel.test.ts:349`、`:379`、`routing-request-plan.test.ts` 3 本 |
| `/spirits-role status` は稼働状況を出す | `role.ts:352`（`formatRoleStatus`） | `managed-role-status.test.ts:543`（`not.toContain("sav")` で保存履歴を明示 assert）。**物理モデルセッション側は未検証**（警告 3） |
| 振り分けを有効にする手順は対話端末で実行できるものを名指す | `role.ts:372` | `managed-role-status.test.ts:232`、`:259`、`:291`、`:364` |
| 物理モデルを選択している間の設定変更は振り分けが働いていないことを伝える | `register.ts`（`warnAfterChange`、`register.ts:288` の `changed` は 1 箇所のみ） | `managed-role-warning.test.ts:143`、`:165`、`managed-role-panel.test.ts:1965`、`managed-role-command.test.ts:407` |
| 入力の補完は語彙を限定する | `register.ts`（`role.ts:62` の `words` は 4 語） | `managed-commands.test.ts:136`（`save` 候補外を assert）、`:156` |

### 一貫性

**設計の遵守**（`design.md` 決定 1〜5）

- 決定 1: 旧入力は既存の不正入力経路（`case "usage"` の `ctx.ui.notify` 1 経路）にのみ落ちる。代替コマンド・専用警告・print 向け出力なし。`USAGE` は `sprt-opsx-review-change` 節と `<step> role|thinking …` / `status` を保持 → 遵守
- 決定 2: 設定行とサブメニューは残し、操作行機構（`RolePanelList` / `isActionRow` / `isConfirmEnter` / `SEPARATOR_ROW` / `SAVE_ROW_VALUE`）だけ削除。`getKeybindings` はサブメニューの Esc に必要なため維持（`role-panel.ts` の `import {type Key} from "@earendil-works/pi-tui"`）し、`settingsListCancelAction` を候補から除く方針の再導入は無し（`rg settingsListCancelAction` は `docs/spirits-managed-pi-design.md:113` の歴史記述のみ）。`role lock` は Enter/Space/クリック同一（`managed-role-panel.test.ts:730`）。再読み込み拒否警告 `saved, but the reload did not finish: …` は残り、一覧から閉じる経路 1 本（`:2303`）で検証 → 遵守
- 決定 3: 専用の予告・条件付き書き込みだけを除き、`mutateUnderLock` / 条件付き `unset` / 案内生成 / `DEFAULT_PROVIDER_KEY`・`DEFAULT_MODEL_KEY`（読み取り専用）を維持。専用定数は削除済み → 遵守
- 決定 4: 旧検査（既定プロバイダの登録確認、`defaultModel` のスコープ検査、virtual 限定）を移植せず。`src/routing/router.ts` の `spirits/auto has no normal model` は不変。`models.normal` 事前設定の案内は 4 言語 README と運用文書に記載済み → 遵守
- 決定 5: 削除契約 5 要件、残す保証は通常編集 4 要件と `status` に付け替え（追加シナリオ 1 件のみ）。一覧の空欄を禁じる要求は作らずテストのみ（`managed-role-panel.test.ts:712` の「操作行そのものを定義しない」コメント）→ 遵守。`scripts/managed-pi-compat/matrix.ts` とそのテストは未変更で `docs/spirits-managed-pi.md:190` の `default-save` 契約行も残る（変更計画の外）

**コードパターンの一貫性**: 新規ファイルは `test/fixtures/settings-writer-child.ts`（Pi 側子プロセスの挟み込み用 fixture）のみで、既存の削除系 fixture を踏襲した形。追加差分に `any`・動的 import・`require` なし。ホストは `@earendil-works/pi-tui` / `pi-coding-agent` の公開エントリのみ。変更ファイルは proposal Impact の範囲に収まる。

**実行した確認（実測）**

- `openspec validate remove-spirits-role-save --strict` → `変更 'remove-spirits-role-save' は有効です`
- タスク 4.1 の grep 手順 1 本目 `rg 'ROLE_SAVE|applyRoleSave|decideSave|describeSavePreview|saveDeclination|patchGlobalSettingsIfChanged|patchSettingsFileIfChanged|SettingsPatchDecider|RolePanelList|isActionRow|isConfirmEnter' packages/spirits/src` → 0 件（`rg` exit 1）
- `bash scripts/test-clean-env.sh` → 最終行 `ok - all suites passed with no spirits or pi variables in the environment`（記録: `/tmp/verify3-clean-env.log`）。`== check ==` biome `Checked 29 files … No fixes applied.` + `tsc -p tsconfig.scripts.json` + `packages/spirits` の `tsc` が無エラー、`== test ==` `1657 pass` / `0 fail` / `7244 expect() calls` / `Ran 1657 tests across 131 files. [111.94s]`、`== install ==` `97 passed, 0 failed`、`== tmux-verify ==` `125 passed, 0 failed`。ランナー水準の skip / todo は 0 件（`skipped` の語が出た 2 件はいずれも `(pass)` のテスト名）
- verify1 で指摘した宙に浮く仕様参照 3 件（`managed-role-panel.test.ts` の `先行する編集の成功は save の失敗で取り消されない`、`managed-commands.test.ts` の `他のプロセスがロックを持つ` / `同時の初回作成で両方のキーが残る`）は修正済み。`saveFile` の `applied` 空配列分岐も `applied: string` 引数に変わり解消済み

### 重大

なし。

### 警告

1. **新規コメントが実在しない仕様名を根拠にしている**（2 箇所、どちらも今回追加された行）
   - `packages/spirits/test/managed-role-status.test.ts:537`: `spec "managed-commands / status は設定の実効値とファイルの値を区別する"` と書くが、その要件名は差分にも本仕様にも存在しない。実在するのは REMOVED 要件 `save はディスク上の結果と実効状態を区別する` で、その保証の移し先は差分の `status` 要件のシナリオ `実効状態だけを出し保存履歴は出さない`。参照を実名に直す
   - `packages/spirits/test/managed-role-panel.test.ts:794`: `spec scenario "信頼済み project が global を上書きする"` はどの仕様にも存在しない（実名は REMOVED 要件側の `global と project が異なる`）。REMOVED なのでアーカイブ後は锚が完全に消える。`一覧の説明は実際の解決結果を示す` の要求本文か `status` 要件の `設定はマージした実効値を出す` に読み替える
2. **`status` の新規シナリオの物理モデル側が未検証**: `実効状態だけを出し保存履歴は出さない` の GIVEN は「振り分けが有効なセッションと物理モデルを選んでいるセッションの両方」を要求するが、`managed-role-status.test.ts:543` は `routedSession()`（`spirits/auto`）のみ。「保存履歴を出さない」は session ファイルに由来するので物理側ではほぼ自明だが、要求文に対してテストが片方の分岐しか回していない。物理モデルセッションでの 1 本を足すか、シナリオの GIVEN を振り分け有効側に絞る
3. **「project の上書きを一覧と status が反映する」保証の仕様上の受け皿が無い**: `packages/spirits/test/managed-role-panel.test.ts:797`（`a trusted project still answers before and after the reload`）は有効な挙動を検証し続けているが、それを名指していたシナリオ `global と project が異なる` は REMOVED 5 要件に含まれ、差分側に同等のシナリオは無い。design 決定 5 は「一覧と status は実効状態を示す」を `status` 要件へ付け替えるとしており、`status` 要件の要求本文には `project の上書き` が現れない（`設定はマージした実効値を出す` が出ているので意図的な集約と読める）。アーカイブ時に本仕様側へ 1 シナリオ残すか、`status` 要件本文の `出どころ` の語に project 優先が含まれることをdesign に 1 行明記する
4. **一覧に書き込み失敗ケースが無い**: design 決定 2 は失敗を「既存の書き込み失敗の保証と同じ」に委ね、`managed-role-panel.test.ts:1943` はサブメニュー内のみ。一覧レベルでは「書き込みが失敗したときに一覧がどうなるか（開いたままか、行説明に理由が残るか）」の回帰テストが存在しない。仕様は通常編集の要件側で振る舞いを規定済みなので、`driveScreen` の `fail` を使った 1 本を画面レベルで追加すると決定 2 の意図が固定される

### 提案

1. **シナリオ `Pi の書き込みと交互に書く` とキーがずれている**: THEN は `spirits は既定の role を書く`だが、`packages/spirits/test/managed-commands.test.ts:556` が書くのは `models.thinking.normal`（`models.role` は `:544` の fixture 側で先に seeding）。交替の機構は同じで意図は満たすが、要求文のキーと揃えた方が読み違えない
2. **`docs/spirits-host-upgrade.md:474` の旧行順が歴史記録だと分からない**: `## 実測の記録 (Pi 1.6.0)` 節に `save` / 空行 入りの行順が残る。design の Open Question は「現行手順と混同させるなら 1 行注記」という判断残しで、現行手順（`:222`）は更新済み。旧行頭に「`save` 削除前の実測」の注記を足すと確定する
3. **温存した 3 シナリオの名前が本文と逆を向いている**: `引数誤りの使い方に save が載る`（実際は「載らない」）、`save は確認 Enter だけで作動する`（`row.id === "lock"`）、`物理モデル選択中の save はこの警告ではない`。design 決定 5 で許可した処置で、diff の読みやすさへの便宜は分かる。次に触るときに実態どおりへリネームする
4. **`hold` モードが sleep なしのビジーウェイト**: `packages/spirits/test/fixtures/settings-writer-child.ts:40` の `while ((await stat(path)).mtimeMs < startedAtMs) {}` はループ本体が非同期 stat で詰まるが、10 秒上限まで CPU を回す。`await setTimeout(20)` を挟む
5. **`docs/spirits-managed-pi-design.md:15` の新行が commit / archive 参照を持たない**（verify1 提案 5 から未解消）: 同じ表の他行は `archive 済み (<hash>)` の形式。コミット後に hash を追記して揃える

### 最終評価

**アーカイブの準備ができました**（改善点の指摘あり）。

重大な問題はありません。タスクは 13/13、`openspec validate --strict` は成功、クリーン環境の全スイート（check / 1657 テスト / install 97 / tmux-verify 125）が緑、REMOVED 5 要件の振る舞い削除と MODIFIED 12 要件のシナリオ一貫（本仕様側のシナリオ欠落 0 件）を実測しました。実装着手前に消えた 2 機能（`--model` と `status` の読みやすさ）は、現行コードで要求どおり動いていてテストも通っていることを確認済みで、本変更の作業項目ではありません。

警告 1（実在しない仕様名の参照 2 箇所）はアーカイブ後に参照が完全に宙に浮くので、同期前に対処するのが安全です。警告 2 と 3 は仕様とテストの粒度のズレで、実装上の欠陥ではありません。

補足（判定には含めない）:
- 実装はすべて未コミット（HEAD は基点 `ccfad584`、`24 files changed, 583 insertions(+), 2986 deletions(-)`）。
- 本仕様の同期とアーカイブはタスク 4.1 の対象外。`openspec/specs/managed-commands/spec.md` は 39 要件のまま（REMOVED 5 要件はまだ本仕様側にあり、アーカイブ時に差分どおり削除されることを機械照合で確認済み）。
- 過去の検証レポートは同じ変更ディレクトリの `verify1.md` / `verify2.md`。verify1 の提案のうち宙に浮く仕様参照 3 件と `saveFile` の空配列分岐は修正済みで、今回その修正に新規の参照ミス 1 件（警告 1）が混んでいた。