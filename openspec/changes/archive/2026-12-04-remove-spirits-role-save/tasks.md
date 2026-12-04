# Tasks

各タスクは独立に完了できる単位で、終わった時点で `bun run check` の型検査と対象テストが通る順に並べる。専用定数と専用シンボルは「最後の参照を消すタスク」で削除し、参照が残っている段階で消さない。テストの更新は対象コードと同じタスクで行い、実行だけのタスクで検証する。

## 1. コマンド面（文法・実行・使い方・補完）から外す

- [x] 1.1 `commands/role.ts` の `parseRoleCommand` から `ROLE_SAVE_WORD` の分岐と `{ kind: "save" }` を、`commands/register.ts` から `case "save"` とその import を外す。`USAGE`（`commands/register.ts`）は `/spirits-role save (it takes no item or value)` の 1 節だけを消し、引数なしの説明などの新しい文言は足さない。未知の対象に対する理由文も `… is not a role, a step, status, or save` から `save` を外す。補完語彙（`commands/register.ts` の 1 語目候補）からも `ROLE_SAVE_WORD` を除く。`ROLE_SAVE_WORD` 自体は `role-panel.ts` がまだ参照するのでこのタスクでは消さない。同じ変更で `managed-role-command` と `managed-role-completion`、`constants-steps` の期待も更新する。旧 `/spirits-role save` と `/spirits-role save strong` が任意の未知語と同じ経路（`case "usage"` の `ctx.ui.notify`）を通り、設定・ロック・セッション記録・reload を変えず、使い方に `save` が載らず、補完にも出ないことを検証する。対話 TUI・RPC・print のそれぞれで既存の未知語のケースと比較し、print では何も出力しないこと、専用通知を追加しないことを確認する。既存テスト「the usage names save」は「使い方に save が載らない」側へ反転させ、`constants-steps` の予約語テストは `save` 専用の期待だけを外す。
- [x] 1.2 `cd packages/spirits && bun test test/managed-role-command.test.ts test/managed-role-completion.test.ts test/constants-steps.test.ts` を通す。
- [x] 1.3 `commands/role-panel.ts` から `save` 行、直後の区行、`lastSave`、`runSave`、`saveResult`、`markRowsNotRedrawn`、`isActionRow` / `isConfirmEnter` とアクション専用の `RolePanelList` を外し、通常行を既存のホスト公開 `SettingsList` と候補 UI に任せる。閉じるときの再読み込みをホストが拒否したときの警告（`saved, but the reload did not finish: …`）は残し、`closingNotice`（save の結果）を前に付ける部分とその notify だけを削る。一覧が最後の参照元なので `constants.ts` から `ROLE_SAVE_WORD` と `ROLE_SAVE_ROW` を削除する。同じタスクで `managed-role-panel` の save 行を使うテストを除き、先頭が `role lock` で、続いて 2 ロールのモデル・thinking、ステップの順になり、操作行も空の区行もないことを確認するテストに置き換える。既存テスト「a failed save keeps the session and says why on the row」の後半（save 行で作っていた組み合わせ）は、通常行だけで先行編集の成功→後続編集の失敗→閉じるときの再読み込み 1 回を検証するテストに置き換える。後続の失敗は `driveScreen` の既存の `fail` オプション（ある時点以降の書き込みを断つ補助）で起こし、新しい補助は追加しない。失敗を `models.thinking.strong` などの対象パスだけに限ることはこの change の完了条件に含めず、`design.md` の「後続で扱うテストの強化」の W-4 とする。
- [x] 1.4 `cd packages/spirits && bun test test/managed-role-panel.test.ts` を通す。通常のロック・モデル・thinking・ステップの候補選択、候補範囲の切り替え、Esc、書き込み成功・失敗後の描画、編集ごとの即時書き込みと閉じるとき 1 回の reload、編集も反映すべき差分もないときの reload 0 回を、残ったケースで確認する。この時点で `commands/role-panel.ts` は専用の書き込み経路を呼ばないが、`commands/role-write.ts` の専用関数はまだ残っていてよい（参照元を失っても型検査は通る）。

## 2. 専用の書き込み・予告・見送り・検査を撤去する

- [x] 2.1 `commands/role-write.ts` から `applyRoleSave` / `decideSave` / `describeSavePreview` / `saveDeclination` / `SessionSelection` / `SaveDecision` と専用補助、`RoleWrite.declined` / `skipped`、`RoleWriteDeps.saveSettings`、`ROLE_SAVE_SUGGESTION_MAX`（このファイルが最後の参照元）を削除する。`commands/register.ts` の `selectionOf` / `globalPreview` と注入点 `readGlobalSettings` / `saveSettings`、一覧スナップショットの予告用フィールドも外す。`commands/settings-store.ts` から旧条件付き保存のラッパーと型（`patchGlobalSettingsIfChanged` / `patchSettingsFileIfChanged` / `SettingsPatchDecider`）を外すが、共用の `mutateUnderLock`、条件付き `unset`、通常の読み取りとパッチは維持する。`routing/resolve.ts` の `ModelLookup.getRegisteredProviderIds` と、`test/routing/fake-pi.ts` の `registeredProviders` など専用注入も除く（ホスト API は変更しない）。`defaultProvider` / `defaultModel` のキー定数、ルーティング解決、`routingEnablementLines` を含む `status`・警告の共用経路は残す。
- [x] 2.2 同じタスクで `managed-commands` の専用保存テストを置き換える。初回書き込みのロック失敗は、`save` ではなく通常のロール編集（`/spirits-role normal thinking high` 相当）で、(1) global ファイルが無い状態で別プロセスが `acquireLockWithRetry` の最大回数がすべて失敗するまでロックを保持する、(2) 書き込みは失敗として通知されファイルは作られない、(3) 別プロセスが別のキーを書き込んで解放する、(4) 同じコマンドの再実行でそのキーを残したまま書き込める、の順で検証する。他プロセスのキー保持、同時初回作成、`unset`、Pi の設定との共存も通常の書き込み経路を通じて確認する。
- [x] 2.3 `managed-role-status` と `managed-role-warning` の見送り専用ケースを外し、兼用ケースは残す。`status` のファイル値／実効値のテストは、一覧から編集して閉じる経路（`driveScreen`）と project 設定の優先関係を通じて確認し、新設要件「一覧の行と status は実効状態を示し、保存履歴を持たない」どおり、閉じる前の行は書き込んだ global の値、再読み込みのあとの行と `status` は project 優先の実効値とし、`status` に保存履歴を出さないことを振り分けの有効・無効の両方で確かめる。TUI／RPC の `status` と設定変更時の警告について、スコープ外、未登録、同名の物理モデル、操作案内のモード差を保持する。`applyRoleLock`、`routingEnablementLines`、通常の失敗理由・警告、既存のルーティング解決（`has no normal model` を含む）は変えない。
- [x] 2.4 `cd packages/spirits && bun test test/managed-role-command.test.ts test/managed-role-panel.test.ts test/managed-commands.test.ts test/managed-role-status.test.ts test/managed-role-warning.test.ts test/routing-request-plan.test.ts` で 2.1–2.3 を確認する。

## 3. 移行案内と文書を更新する

- [x] 3.1 `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md` と `docs/spirits-managed-pi.md` から旧操作と旧行順の説明を除く。通常編集は即時に保存すること、一覧は `role lock` から始まること（区行も操作行もないこと）を書く。Pi 1.6.0 の挙動として次を 4 言語と運用文書に書く。
  - 既定のモデルは引数なしの `/model` で候補を選んで Ctrl+S（`app.models.save`）を押す。既定の thinking レベルは `/thinking` の選択画面の Ctrl+S（`app.thinking.save`）で別に保存し、モデルを保存しても thinking の既定は変わらない。
  - RPC・print では、永続化に `settings.json` を直接編集するか、起動時のモデル選択に `--model` を使う。
  - `spirits/auto` を既定にする場合は、先に利用できる `models.normal` を設定しておく（`/spirits-role normal model <provider/id>`）。
  - 移行案内はこの 3 点だけに限る。スコープ（解決後の候補）による起動時の条件、`models.normal` が無いときのエラー、`/model <ref>` が何を記録するか、保存時に `enabledModels` へ追記されることは、4 言語と運用文書から外す（根拠は `design.md` の決定 5）。
- [x] 3.2 `docs/spirits-host-upgrade.md` の現行検証手順に旧行順・旧操作が残っていれば新しい行順に更新する。旧版の実測値はそのときの観測として書き換えない。`docs/spirits-managed-pi-design.md` は冒頭で本文の書き換えを禁じているため、「書かれた時点からの状態」表にこの change の行を 1 行足すだけにし、`default-save` と旧保存の設計説明の本文は変えない。`scripts/managed-pi-compat/matrix.ts` の `default-save` は Pi 自身の既定保存を観測する行なので変更しない。
- [x] 3.3 4 言語の README と `docs/spirits-managed-pi.md` で、同じ手順が同じ条件で書かれていることを照合する（この repo には文書を assert するテストがないため、照合は目視と grep で行う）。Pi 内部の関数名 `buildSessionOptions` は照合項目に含めない。起動時の条件を 4 言語と運用文書から外したので、その関数名を名指すのは `design.md` の Context だけである。

## 4. 残存参照と全体を確認する

- [x] 4.1 リポジトリルートで下記の grep 手順を実行し、廃止した操作の実装・公開案内・肯定テストが残っていないことを確認する。本仕様の同期とアーカイブはこの実装タスクに含めない。
- [x] 4.2 リポジトリルートで `bun run check`、続いて `bash scripts/test-clean-env.sh` を実行して既存の全スイートを通す。失敗時はそこで止め、失敗したスイート名、該当する出力、原因の見立てを報告する（緑が出るまで回し直さない）。実装後にも `openspec validate remove-spirits-role-save --strict` を実行する。

### grep 手順（リポジトリルート）

```sh
rg -n 'ROLE_SAVE_|applyRoleSave|decideSave|describeSavePreview|saveDeclination|SessionSelection|SaveDecision|SettingsPatchDecider|patch(GlobalSettings|SettingsFile)IfChanged|save:selection|saveSelection|lastSave|runSave|routingOffFact|RolePanelList|SEPARATOR_ROW|isActionRow|isConfirmEnter|globalPreview|getRegisteredProviderIds|registeredProviders' packages/spirits/src packages/spirits/test scripts
rg -n '\bsave\b|saveSettings|readGlobalSettings|\.declined\b|\.skipped\b|区行|保存行' packages/spirits/src/commands/{role,role-write,role-panel,register,settings-store}.ts
rg -n '\bsave\b' README.md README.ja.md README.zh.md README.de-CH.md docs/spirits-managed-pi.md docs/spirits-host-upgrade.md
rg -ni 'spirits-role.{0,30}save|save (row|declined|takes no item|行|の行)|save:selection|default-save|区行' README.md README.ja.md README.zh.md README.de-CH.md docs scripts packages/spirits/test --glob '!*.json'
```

1 本目の専用シンボルは 0 件（`rg` の終了コード 1）でなければならない。2 本目と 3 本目はヒットする方なので、各ヒットを文脈で確認する。3 本目の README と `docs/spirits-managed-pi.md` および `docs/spirits-host-upgrade.md` の単独 `save` は、主語が spirits の操作になっていないかを見る。たとえば README.md の `save` can move the default provider to `spirits`（README.ja.md・README.zh.md・README.de-CH.md の対応する文を含む）は、主語を Pi の `/model` の Ctrl+S に書き換えて残す。許容するのは (a) Pi の `/model` と `/thinking` の Ctrl+S 保存を主語にした記述、(b) verify レポート保存（`src/verify/save.ts` と bundled-skills の仕様）に関する記述、(c) `docs/spirits-managed-pi-design.md` の本文や archive 済み変更、旧版の実測記録のような歴史記録、(d) 互換性マトリクス（`scripts/managed-pi-compat/matrix.ts`）の `default-save` など Pi 自身の既定保存を扱う行、(e) 旧 `save` を肯定せず削除したことを書く記述、までとする。4 本目も (a)–(e) 以外に残ったものは旧操作の肯定なので消す。未同期の本仕様と差分はこの検索の対象外。
