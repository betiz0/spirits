## Deep Verification Report: align-role-model-candidates-with-scope

- 検証対象: 基点 `a536ebefd`(= HEAD = `origin/main`)..`a536ebefd`（未コミット変更: あり。`docs/spirits-managed-pi.md`、`packages/spirits/src/commands/register.ts`、`packages/spirits/src/commands/role-panel.ts`、`packages/spirits/test/managed-role-panel.test.ts`）
- テストコマンド: `bun run check` / `cd packages/spirits && bun test` / `bash scripts/test-clean-env.sh check test`。`install` と `tmux-verify` は `python3` を起動するため本検証では未実行（`scripts/install.test.sh:211-212,481-482`、`scripts/tmux-verify.test.sh:225,638`）
- strict 検証: `openspec validate align-role-model-candidates-with-scope --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし）
- verify1 レポート: 未指定（変更ディレクトリに `verify1.md` があるが、Phase C は省略）
- モード: 再検証（前回レポート: `openspec/changes/align-role-model-candidates-with-scope/verify2.md`）。前回レポートに HEAD の記載が無いため差分の基点は取れず、前回の指摘と `file:line` を前回以降に変えた箇所の候補とした。候補に上がらない箇所の新指摘は判定に数えない欄に置いた
- 実測の手順: 隔離 HOME での再実行、固定ホスト `@earendil-works/pi-tui@1.6.0` の `SettingsList` を通した画面操作、同じ配線でのコマンド行との比較。コード・成果物・テストは変更していない

### 判定

FAIL（CRITICAL 1件）。archive 不可。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（実行済み） |
| テスト | `bun run check` exit 0。`bun test` 1700 pass / 0 fail / 131 files。clean-env の check と test も exit 0 |
| 規約検査 | 83 pass / 0 fail（`architecture-conventions.test.ts` 6、`architecture-conventions.fixtures.test.ts` 77）。`registry:*` と正本は基点から不変、許可表・例外・強度の緩和なし |
| 未実行 | clean-env の `install` と `tmux-verify`。全4スイートの exit 0 は再確認していない（前回の緑の引き継ぎも本検証では行わない） |
| 要件 | 5要件すべてを読んだ。C-1 は「一覧のロールのモデルの行が受け付ける値」と「一覧の説明は実際の解決結果を示す」の組み合わせで意図から外れる |
| シナリオ | 28件。新規・更新の16件は対応テストで期待結果を検証済み。C-1 の境界（読める値・未保存・プロジェクト側だけ）はテストが無い |
| spec 外の変更 | 挙動変化あり 0件 / なし 0件（差分の4ファイルはすべて新要件・タスクに紐づく） |
| 継ぎ目 | 追加 5件（Decision あり 4 / 形が違う 1）、対価が未実現 0件 |
| 重複 | `ARCH-DUP` の基数は 0 で一致（新たなコードの重複は検査が検出していない）。文書に規則の重複 1件（X-4） |
| タスク | 18/18 チェック済み。2.9 の解除判定に C-1 の不備。4.3 の全スイート成功は本検証では再確認していない |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `ModelChoices` を `export` した | 抽象型 | `packages/spirits/src/commands/role-panel.ts:334` | 決定1（戻り値の型は file-local に保ち `export` しないと記載） | ARCH-LAYER | X-1 |
| N-2 | `RolePanelRow.accepted`（表示集合と受理集合を分けて運ぶ公開型のフィールド） | 抽象型 | `packages/spirits/src/commands/role-panel.ts:232` | 決定1 | ARCH-LAYER | なし |
| N-3 | `modelStages`（submenu 内に 2 状態を持つ stage ラッパー。`handleMouse` を内側へ転送する） | 拡張点 | `packages/spirits/src/commands/role-panel.ts:1248,1285` | 決定5（転送まで含む） | ARCH-LAYER | なし |
| N-4 | `modelScopeOf(ctx)` による `ctx.scopedModels` の読み取り | 外部依存（ホストの公開面） | `packages/spirits/src/commands/register.ts:712`、呼び出しは `:468` | 決定1 | ARCH-PI-BOUNDARY | なし |
| N-5 | sentinel `ALL_MODELS` と sentinel の interception | file-local の値 | `packages/spirits/src/commands/role-panel.ts:95`、`:652-676` | 決定4 | なし | なし |

### 指摘

#### CRITICAL

- **[C-1] 一覧の `unset` が「書き込み先にキーが実在するか」を判定していない（前回の警告 1 は未解消、提案 1 も未解消）**
  - 場所: `packages/spirits/src/commands/role-panel.ts:672-675`、`packages/spirits/src/commands/register.ts:446-447`
  - 根拠: ガードは `readRoutingSettings(pi.getSettings())` の読めた値（`packages/spirits/src/config.ts:204`）だけを見る。一覧の書き込み先はグローバルファイルのみ（`packages/spirits/src/commands/settings-store.ts:252`）で、`pi.getSettings()` は信頼済みプロジェクトファイルをマージする（`register.ts:470` 付近のコメント自身がその事実を書いている）。実測は固定ホストの `SettingsList` を実際のキー操作で駆動し、`patchSettingsPath` の試行回数と `ctx.reload()` の回数を数えた。
    - グローバルに `models.normal: 42` が実在し、物理モデルが利用できる一覧で `normal model` 行の `unset` を選ぶと、書き込みの試行 0 回・reload 0 回で `models.normal: 42` が残り、行の診断 `models.normal not a provider/id or model id` も消えない。`models.strong: false` でも同じ。
    - 同じ初期状態のセッションで `/spirits-role normal model unset` は書き込み 1 回・reload 1 回でキーを削除する。一覧だけが解除できず、しかも何も表示されない（`closingNotice` は `save` 専用）。一覧の解除は従来この削除を行っていたので、今回の変更による後退。
    - 逆方向: `models.normal` がプロジェクト側にだけあってグローバルに無いとき、一覧の `unset` はグローバルへの削除を 1 回試み、値が変わらないのに閉じるときの reload が走る。design 決定 8 が避けたいコスト（mtime が動いて直近のリクエストの情報が消える）が残る。
  - 既存テストとの関係: 追加された 2 件（`packages/spirits/test/managed-role-panel.test.ts:2615` の保存済み削除、`:2646` の未保存の no-op）はどちらも読める保存値とキーの不在しか作っておらず、`readRoutingSettings` が落とす値を跨いでいない。テストの弱体化ではなく境界の未カバー。
  - 修正先: 実装
  - 推奨: 一覧の解除経路に限り、`patchSettingsPath` と同じファイルロックの下でグローバルファイルのキーの実在を見て、読めない値も含めてキーが実在するときだけ削除し `changes` に載せて閉じるときの reload を走らせる。キーが実在しないときだけ現状どおり `saved: true, wrote: []` を返す。テストは `driveScreen({ settings: { models: { normal: 42 } }, fail: (path) => (attempts.push(path), false) })` で `attempts` が `models, normal` の 1 件になり、閉じたあと診断が消えること、プロジェクト側のみのキーで書き込み 0 回・reload 0 回になることを追加する。コマンド行 `/spirits-role <role> model unset` の応答文と反映は変えない。この最適化を意図的な境界として撤回するなら design 決定 8 とタスク 2.9 を同じ変更で撤回し、従来の削除経路に戻す（その場合は未設定の解除で差分ゼロの書き込みと reload が走ることを Risks に残す）。現行実装を残したまま対象外と記すだけでは C-1 は消えない。

#### WARNING

なし。前回レポートの WARNING は 1 件（上記の解除の後退）だけで、C-1 に取り込んで下記に解消状況を記す。

#### SPEC

判定に数える SPEC はなし。差分 spec の MODIFIED 3要件（一覧の説明は実際の解決結果を示す / 一覧での編集はコマンドと同じ書き込みを行う / 一覧の候補は Esc で閉じられる）は本仕様の同名要件に対応し、既存シナリオ名は 7 / 5 / 2 のままで失われていないことを機械的に確認した。ADDED 2要件は本仕様に同名が無く、アーカイブ時にそのまま増える。C-1 はアーティファクト側の矛盾ではなく実装側の境界なので SPEC には数えない。

#### SUGGESTION

なし（前回の提案 2 件は下記の判定に数えない指摘へ引き継いだ）。

### 前回指摘の解消状況

| 前回 | 状態 | 根拠 |
|---|---|---|
| 警告 1: 保存済みだが読めない値の解除ができなくなった | 未解消（C-1 に格上げ） | 実装は前回レポートが指した `role-panel.ts:672` のまま。実測で一覧は解除せずコマンド行は解除した |
| 提案 1: プロジェクトファイルにだけキーがある状態ではガードが発火しない | 未解消（C-1 の後半として数える） | 実測でグローバルへの削除 1 回と reload 1 回 |
| 提案 2: `stepStages` だけがマウスを転送しない | 未変更（X-2） | `role-panel.ts:1341-1345` のラッパーは `render`・`invalidate`・`handleInput` のみ。`modelStages` は `:1285` で転送する |
| 再実行していなかった `install` と `tmux-verify` | 本検証でも未実行 | 両スイートは `python3` を起動する。前回の緑の引き継ぎはしない |

### 実測した挙動（前回の記録を独立に確かめた部分）

- 候補の集合: スコープ未設定とスコープが全カバーのときは全候補が出て切り替えの項目は出ない。真部分集合ではスコープ内 1 件・切り替え・`unset`。`spirits/auto` のみのスコープではモデル 0 件で切り替えと `unset` だけ。スコープ内の未認証 provider の名前は候補に出ない（`getAll()` に載り `getAvailable()` に載らない構成でも確認）。
- 切り替えの実効性（固定ホストの `SettingsList` 経由）: クリックで全候補への切り替えを選ぶと候補が `compat-fake/fake-model`・`compat-fake/fake-strong`・`other/unused`・`unset` に広がり、書き込みの試行 0 回・reload 0 回・行の表示は不変。Esc で戻り開き直すとスコープ内の集合に戻る。
- 解決の規則: 同じセッション・同じ配線で `createRoutingRoute` を切り替えの前後に呼ぶと、strong の応答先は前後とも `compat-fake/fake-strong` のまま。候補の集合とその切り替えは解決に効かない。
- 文書: 旧い記述の 2 熟語（モデルスコープで制限しない / 0 件の案内部品）は `docs/spirits-managed-pi.md` から消滅。新記述は候補がスコープに従うこと、切り替えはスコープの外に利用できる物理モデルが残るときだけ出ること、利用できる物理モデルが 0 件のときの候補が `unset` だけであること、host の model selector と同一集合ではないことを書いている。文中のホスト操作名は固定ホストの docs に実在（model selector は keybindings.md、/scoped-models は slash-commands.md と keybindings.md、enabledModels は settings.md）。
- `git diff --check` はクリーン。

### 判定に数えない指摘

- **[X-1] `ModelChoices` を `export` している**（参考: SPEC / 置き理由: 再検証の対象外）
  - 場所: `packages/spirits/src/commands/role-panel.ts:334`
  - 理由: design 決定 1 は戻り値の型を `role-panel.ts` の file-local に保ち `export` しない、`export` するのは `modelChoices` 関数だけにする、と明記しており、実装は Decision と形が違う。前回レポートはこの型を見ておらず前回の検証対象でも無いため、再検証モードでは判定に数えない。
  - 推奨: `export` を外して file-local にし、`RolePanelSnapshot.modelChoices` と `modelChoices()` の戻り値の型注釈から名前を外すか推論に任せる（同ファイル内でしか使わない）。design に追記して残すなら、テストが直接ケースを呼ぶため公開が必要という現状の理由を決定 1 に書き足す。対象外にするなら決定 1 の記述が実装と食い違ったまま残り、次の変更が file-local を前提にして壊れる余地が残る（判定は変わらない）。
- **[X-2] ステップ行の 2 段の候補だけがマウスを受け付けない**（参考: WARNING / 置き理由: 前回レポートで提案扱いで前回の判定にも数えていない）
  - 場所: `packages/spirits/src/commands/role-panel.ts:1341-1345`
  - 理由: 固定ホストは submenu を開いている間マウスを submenu にしか渡さない（`node_modules/@earendil-works/pi-tui/dist/components/settings-list.js:117-121`）。`stepStages` は `handleMouse` を持たないのでステップの候補はクリックできない。今回の後退ではなく変更前の挙動のまま。
  - 推奨: 別変更で `stepStages` のラッパーに `handleMouse` の転送を 1 行足す。対象外にするなら `stepStages` のコメントにマウスを受けつけないのが意図だと明記する（対象外でも挙動・スコープ・残る重複は変わらず、判定も変わらない）。
- **[X-3] 候補の集合と切り替えは解決の規則を変えないのテストが同じ固定入力を 2 回解決している**（参考: WARNING / 置き理由: 再検証の対象外）
  - 場所: `packages/spirits/test/managed-role-panel.test.ts:2080`（`resolveRequestPlan` を開く前と切り替え後に呼ぶが、入力になる `settings` と `lookup` は画面の外で用意した固定値）
  - 理由: 同じ配線であることを示すには弱い。ただし本検証で同じ配線の実ルートを切り替え前後で呼び、応答先が変わらないことを確認したので、挙動自体は破綻していない。
  - 推奨: 画面を駆動しているのと同じ `pi` と `ctx` を通してルートを呼ぶ形にするか、テストのコメントで解決の入力は固定であり配線は検証の実測で確認したと範囲を書く（対象外でも挙動・判定は変わらない）。
- **[X-4] 候補のスコープ規則が `docs/spirits-managed-pi.md` の 3 か所に重複して書かれている**（参考: WARNING / 置き理由: 再検証の対象外）
  - 場所: `docs/spirits-managed-pi.md:121`（一覧と model selector の選択範囲）、`:160`（一覧の段落）、`:164`（専用コマンドの表面の違い）
  - 理由: 同じ規則（スコープに従う・切り替えの条件・`unset` を常に足す・selector と同一集合ではない）が 3 か所に並ぶ。片方だけ直すと文書内で食い違う。検査は文書の重複を見ていない。
  - 推奨: 規則は `:160` の一覧の段落に置き、`:121` と `:164` はその規則への参照に縮める（対象外なら規則変更時に 3 か所の同期が必要であることが残る。判定は変わらない）。

### 意図からの照合

- 辿れる: 候補をセッションのモデルスコープに従わせる初期表示は A1 とやることの 1 項目目。全候補への切り替えを残すことは A2 とやることの 2 項目目。`unset` を常に選べることはやることの 3 項目目。一覧の説明文にスコープの診断と有効化の手順を増やさないことはやることの 4 項目目。`/spirits-role <role> model <ref>` の参照解決、リクエストの振り分け、`save`・`status`・badge・他の行を変えないというやらないことはいずれも守られている（実測で振り分けの応答先とコマンド行の挙動は不変）。
- 意図から辿れるが破綻している挙動: C-1 の一覧の解除の後退。意図は表示の整理に限定されており（A2 の表示だけ整理したい）、解除が選べることをやることに挙げているため、範囲内の不具合として CRITICAL のまま残す。
- 行数: 4 項目の合計 27 行（Anchor 3、やること・やらないこと 12、完了条件 8、未決事項 4）、上限 60 行以内。

### verify1 との突き合わせ

verify1 のレポートは渡されていないため Phase C は省略した。変更ディレクトリに `verify1.md` が存在するが、前回 verify2 との独立性を壊さないため開いていない。

### 次の手順

- FAIL: C-1 を apply で修正する（一覧の解除はグローバルファイルのキーの実在で判定し、読めない値も解除できるようにする）。読める保存値・未保存・プロジェクト側だけのキー・読めない値の 4 通りを回帰テストに追加する。
- 修正後は `bash scripts/test-clean-env.sh` の全 4 スイートを実行できる環境で再検証モードを回す。`install` と `tmux-verify` は `python3` を起動するため、この環境では緑を主張できない（タスク 4.3 はその点でも未再確認）。
- X-1 は design 決定 1 と実装のどちらを直すか人間の判断が要る。archive 可否には影響しない。

### 検証の完了度

Phase A、B-0、B-1（実行可能な範囲）、B-2 から B-7 は完了し、判定 FAIL を出した。未完了は clean-env の `install` と `tmux-verify` の再実行のみで、両スイートはこの環境で実行できない（プロジェクトの規約により `python3` を起動しない）。本レポートは実行していない検証を通ったとは書かない。
