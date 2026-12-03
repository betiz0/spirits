## 検証レポート: align-role-model-candidates-with-scope

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 18/18 タスク完了（`progress.remaining` 0、未完了チェックボックスなし）、ADDED 2 + MODIFIED 3 要件すべてに実装証拠（REMOVED / RENAMED なし） |
| 正確性 | 5/5 要件をカバー、変更対象シナリオ 28 件のうち 16 を新規/更新テストで直接確認（残り 12 は既存テストが担う未変更の挙動） |
| 一貫性 | 準拠（design 決定 1〜8 に一致、新規ファイルなしで `architecture-conventions` の baseline は不変） |

本検証で再実行した統合確認:

- `bun run check` → exit 0（タスク 4.1）
- `cd packages/spirits && bun test` → 1700 pass / 0 fail / 131 files（タスク 4.2）
- `bash scripts/test-clean-env.sh check test` → exit 0（CI と同じ PI_/SPIRITS_ 無変数環境）
- `openspec validate align-role-model-candidates-with-scope --strict` → exit 0（タスク 4.4）
- **再実行していないもの**: `bash scripts/test-clean-env.sh` の全 4 スイートのうち `install` と `tmux-verify`。両スイートは python3 を起動する（`scripts/install.test.sh:211-212,481-482`、`scripts/tmux-verify.test.sh:225,638`）ため、この検証では実行していない。check / test は同じスクリプトの clean-env 経路で再実行済み。タスク 4.3 の complete 判定は検証済み、install / tmux-verify の緑は `verify1.md` の記録（4 スイート exit 0）に依拠する（本変更は install / tmux-verify の対象外）。

### 実装マッピング（ADDED / MODIFIED ごとに確認）

- `packages/spirits/src/commands/role-panel.ts:356` `modelChoices(models, scope = NO_MODEL_SCOPE)` が `all / display / narrowed / accepted` を返す純関数。母集合は `getAvailable()` から api が `pi-virtual` を除いた物理モデル、scope は交差する側のみ（スコープ内の利用できない名前は候補にならない）。`narrowed` は長比較で、`display` が `all` の部分列であることに依拠する旨を JSDoc に明記（design 決定 1 準拠）。
- `role-panel.ts:95` sentinel `ALL_MODELS = "all models"`（file-local、`/` を含まず `unset` とも別語）、`accepted` には不入。`:98` `NO_MODEL_SCOPE` で空集合＝スコープ未設定。
- `role-panel.ts:232` `RolePanelRow.accepted` を `values`（表示集合）とは別に運ぶ。`:825-828` `modelRow` は `display` + 絞られたときだけ sentinel + 常に `unset`、受理集合は `accepted`。
- `role-panel.ts:652-676` `RolePanel.apply()` の受理判定を `row.values` 基準から受理集合基準へ付替え（sentinel・`spirits/auto`・空文字・カタログに無い名前は書き込まない）。未保存の `unset` は `applyRoleSetting` を呼ばず `changes` にも載せず `saved: true`（design 決定 8）。
- `role-panel.ts:1223,1248-1287` `modelStages` が submenu 内だけで 2 状態を保持し、sentinel を `write` に渡さず stage を切り替え、`render / invalidate / handleInput` に加えて `handleMouse` を内側へ転送（pi-tui 1.6.0 `settings-list.js:117-121` が submenu にだけマウスを渡すことを実際に確認、`stepStages`:1298-1345 の欠落を回避）。閉じて開き直すと scope 準拠の集合で開く。
- `packages/spirits/src/commands/register.ts:712` `modelScopeOf(ctx)` が `ctx.scopedModels` を `formatModelKey` で `provider/id` に直し、`register.ts:468` の `panel()` が描画ごとに読む。scope の流入は `modelChoices` のみで、`resolveRequestPlan`・`applyRoleSetting`・コマンド行の参照解決は scope を読まない（`routingModelOutOfScope` は `status`（`:350`）とステップ開始確認（`:419,628`）専用）。
- 候補が空の案内 `notice`（`role-panel.ts:1332` 付近）は防御として残り、一覧のどの行もそこへは行かない（design 決定 7）。
- 文書: `docs/spirits-managed-pi.md:121`（selector と同じスコープを利用できる物理モデルに適用した集合、**同一集合ではない**と明記）、`:160`（候補はスコープに従う / 切り替え項目は表示が絞られたときだけ / `unset` は常に / 案内を出す画面は無い / 解決とコマンドの参照解決はスコープと独立）、`:164`（一覧の内側の切り替えでホストの操作名を名指さない、診断と手順は `status`）。旧記述 4 文は消滅を確認（`rg -n "モデルスコープで制限しない|0 件の案内部品" docs/spirits-managed-pi.md` → 0 件）。文中のホスト操作名は `~/.spirits/managed-pi/current/pi/docs` に実在（`model selector`: keybindings.md、`/scoped-models`: keybindings / slash-commands / extensions / models、`enabledModels`: extensions / settings、`--models`: cli / models）。

verify1.md の警告 2 件と提案 3 件はいずれも解消済み: scope 外に保存済みの strong を作るケースが増え（`managed-role-panel.test.ts:2080`）、候補を開き全候補へ切り替える前後で `resolveRequestPlan` の応答先が `compat-fake/fake-strong` のままであることを assert、タスク 2.7 は `registered` + `authed: ["compat-fake"]` で「カタログに載るが資格情報の無い」構成そのものになり（`:2054`）、広げた一覧は `candidateSet` の集合一致なので `spirits/auto` の非出現も構文ではなく検査で決まる。

### シナリオ → 検証（変更した要件のみ、新規/更新 16 件）

ADDED「ロールのモデルの候補はセッションのモデルスコープに従う」（9/9）

- スコープ内の物理モデルだけが候補に出る → `managed-role-panel.test.ts:1756`（`:1857` は集合一致でも検査）
- 切り替えの項目で全候補へ変わる → `:1805`, `:1857`（`candidateSet` 完全一致、書き込み 0 回）
- 開き直すとスコープに従った候補に戻る → `:1901`（`written` 0・`reload` 0・開き直しの集合一致）
- スコープが利用できる物理モデルすべてを覆うなら切り替えの項目は出ない → `:1736`
- スコープ内に利用できる物理モデルが無ければ候補は切り替えと解除だけになる → `:1779`（その画面からの切り替えも含む）
- スコープが設定されていなければ従来どおりの全候補 → `:1716`
- スコープ内の対象で利用できないものは候補に出ない → `:2033`（カタログ外）と `:2054`（`getAll()` に載り `getAvailable()` に載らない `unauth/unused`）
- 候補の切り替えはホストの操作を名指さない → `:2123`（`model selector` / `selector` / `scoped` / `scope` / `enabledModels` / `--models` / `Enter` / `Tab` / `Space` / `click` を狭めた画面と広げた画面の両方で不一致）
- スコープ設定下の候補と切り替えは Esc で閉じられる → `:1901`

ADDED「一覧のロールのモデルの行が受け付ける値」（5/5）

- 切り替えた先のモデルを選ぶとコマンドと同じ書き込みになる → `:1835`（`["models","strong"] = compat-fake/fake-strong`、閉じるとき reload 1 回）と `:1857`（行の値列まで検査）
- 受理集合にない値では設定を書かない → `:606`, `:1857`（`all models` / `spirits/auto` / 空文字 / 存在しない名前）
- 利用できる物理モデルが 0 件でも解除は選べる → `:2615`（削除 1 回 + reload 1 回、候補は `unset` のみ）
- 未設定のままで解除を選ぶと設定は変わらない → `:2646`（書き込み**試行** 0 回・reload 0 回・`not saved:` が出ない。成功しか積まない `written` ではなく `fail()` の試行カウントで測っている）
- 候補の集合と切り替えは解決の規則を変えない → `:2080`（`resolveRequestPlan` を切り替え前後で読み、応答先が同一）

MODIFIED のうち書き換えた 2 シナリオ

- 一覧の候補はセッションのスコープで制限しない → `:1716`（GIVEN をスコープ未設定へ差し替え、旧名のまま新規則と矛盾しない）
- 候補が空の案内を Esc で閉じる → `:2593`（案内ではなく `unset` だけの候補一覧、`no choices to offer` が出ないことを同時に検査）
- 保存済みの対象がスコープ外でも説明に診断を出さない → `:2080`（行の値が保存値、`model scope` / `/scoped-models` / `enabledModels` / `model selector` が画面に出ない）
- 利用できるモデルが無ければ書き込まない → `:606`, `:2615`

### 重大

なし。

### 警告

1. **実装は仕様と異なる可能性があります: 「保存されているが読めない値」の解除ができなくなった**（ADDED「一覧のロールのモデルの行が受け付ける値」の「設定の解除を選んでその項目がまだ保存されていないときは、その設定項目への書き込みを試みず」。MODIFIED「一覧の説明は実際の解決結果を示す」の「読めない設定値の診断は、その設定が使えない理由として示す」と組み合わさって効く）。
   `packages/spirits/src/commands/role-panel.ts:672` の未保存判定は `current.settings.strong / .normal` を見るが、それは `readRoutingSettings(pi.getSettings())` の**読めた値**で、読めない値は silently に落ちる（実測: `readRoutingSettings({models:{normal:42}})` → `{}`、`readIgnoredSettings(...)` → `{path: "models.normal", reason: "not a provider/id or model id"}`）。よって `models.normal: 42` が実在するファイルで `normal model` 行から `unset` を選ぶと `apply()` は `saved: true, wrote: []` を返して**削除を試みず**、一覧を閉じても `models.normal: 42` とその診断が行に残る（変更前はこの操作で削除されていた＝今回の後退）。ユーザーには何も出ない（`closingNotice` は `save` 専用のため）ので、静かな no-op になる。`status` の ignored 一覧には出るので救出筋は残るが、一覧からの解消手段は失われている。
   推奨: 判定を「ファイルにキーが実在するか」寄りにする。スナップショットには既に `ignored`（path + reason）が来ているので、`role-panel.ts:672` の条件を「解決値が undefined **かつ** `current.ignored` がその path を挙げない」にするか、`register.ts:447` で `raw` から直接キーの存在を見て「保存済み」の事実を運ぶ。テストは `driveScreen({ settings: { models: { normal: 42 } }, fail: (p) => (attempts.push(p), false) })` で `attempts` が `[["models","normal"]]` になり、閉じたあと診断が消えることを追加する。

### 提案

1. **同じガードが「プロジェクトファイルにだけキーがある」状態では発火しない**（design 決定 8 が避けたいコストが残る）。一覧の書き込み先はグローバルファイルだけ（`packages/spirits/src/commands/settings-store.ts:252`）なのに、ガードが読む `pi.getSettings()` は信頼済みプロジェクトファイルをマージする（`register.ts:470` のコメント自身がその事実を書いている）。`models.normal` がプロジェクト側にだけあると「保存済み」に見えて、差分ゼロのグローバル削除＋閉じるときの `ctx.reload()` が起きてしまう。
   推奨: 決定 8 の趣旨を厳密に取るなら、`save` 行と同じ「変わる時だけ書く」判定（`settings-store.ts:262` `patchGlobalSettingsIfChanged`）を解除経路にも使う。対象外と決めるなら design の `## Risks / Trade-offs` に「プロジェクトファイル由来のキーは解除時に書き込みが消える」と 1 行残す。
2. **`stepStages` だけが依然としてマウスを転送しない**。`role-panel.ts:1341-1345` のラッパーは `render / invalidate / handleInput` だけで、`modelStages`（`:1285`）が転送したので同じ submenu 内で挙動が不揃いになった（pi-tui 1.6.0 は submenu にしかマウスを渡さないので、ステップ行の 2 段の候補はクリックできない。既存の挙動で今回の後退ではない）。
   推奨: 別変更で `stepStages` にも `handleMouse: (event) => stage.handleMouse?.(event)` を 1 行足すか、`stepStages` のコメントに「マウスを受けつけないのは意図」と明記する（次の人が `modelStages` と見比べて迷う場所）。

### 最終評価

実行したチェックでは重大な問題は見つかりませんでした。警告 1 件（読めない設定値の解除が効かない後退）と提案 2 件があります。

未検証として残るもの: タスク 4.3 のうち `install` / `tmux-verify` の 2 スイートは本検証で再実行していません（両スイートが python3 を起動するため。check / test は同じ clean-env 経路で exit 0 を確認済み、`verify1.md` に 4 スイート exit 0 の記録あり）。このため「アーカイブの準備ができた」とは報告しません。警告 1 はアーティファクト（仕様・タスク・設計）の不整合ではなく実装側の境界条件なので、修正して緑を取り直すか、意図した境界として design の Risks に 1 行追記して `specs` の「まだ保存されていない」の意味を確定させれば、次の検証で警告は消えます。