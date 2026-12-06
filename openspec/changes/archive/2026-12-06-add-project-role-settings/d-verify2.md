## Deep Verification Report: add-project-role-settings

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（`origin/main` との merge-base）..同 HEAD、未コミット変更あり。開始時と判定前で対象差分は同一。
- モード: `openspec/changes/add-project-role-settings/d-verify1.md` の指摘12件のみ再検証。前回も未コミットのため、前回の指摘と対応する修正に限定した。対象外の箇所は前回の観測を引き継ぎ、全要件の合格には読み替えない。
- テストコマンド: 隔離 HOME で `bash scripts/test-clean-env.sh`。
- strict 検証: `openspec validate add-project-role-settings --strict` 成功。
- 規約正本: `docs/architecture/convention-registry.md`、基点から変更なし。検査の許可表・除外にも差分なし。
- verify1 レポート: 指定なし。突き合わせは省略。

### 判定
**FAIL / BLOCKED — アーカイブ不可。** CRITICAL 2件、WARNING 3件、SPEC 1件。前回の12件は解消6件、部分解消6件。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1786成功 / 0失敗（134ファイル）、install 97 / 0、tmux-verify 125 / 0 |
| 規約検査 | アーキテクチャ6 / 0（Bun 全体に含む）、`bun run check` 成功 |
| 未検証 | 環境による拒否なし。実機は保存済み証拠を照合し、再実行なし。不足は W-1 |
| 要件・シナリオ | 全16要件・93シナリオの再集計は依頼範囲外。残る不一致は下記 |
| spec 外の変更・継ぎ目 | 全差分の棚卸しは対象外。前回 S-1 が指した合成・注入・終了コールバックは D2/D4 と一致 |
| 重複 | 前回 W-2 のうち、スコープ定義と Pi 所有キーの読み取りに重複が残る。完全一致の規約検査は成功 |
| タスク | 23 / 23 チェック済み。7.2、7.3、7.7、7.8 の完了主張には下記の留保あり |

### 指摘

#### CRITICAL
- **[C-2] 検査したパスと実際の書き込み先が固定されていない（部分解消）。** `packages/spirits/src/commands/settings-store.ts:326–380,169–178`。既存・リンク先不在の外向きリンクを拒むテストは追加された。ただし `resolvedProjectTarget` は解決済みパスで境界を判定した後、元のパスを返す。ロック待ちや書き込みまでにリンクが変わると、実際の書き込みに境界判定が引き継がれない。**実装:** cwd 内と確認した書き込み先にロックと書き込みを結び付け、同一対象を保証できなければ拒否する。対象外にすると外部書き込みを防ぐ D1 の保証は満たせず、FAIL は残る。
- **[C-3] 失効の保存に失敗すると旧承認が復活し得る（部分解消）。** `packages/spirits/src/commands/role-approvals.ts:194–211`、`packages/spirits/src/commands/settings-store.ts:174–181`。解析不能な C2 でも保存に成功すれば失効し、C1 に戻しても未承認のまま。だが、内容不一致を観測した後に記録が更新できず旧記録が残ると、その呼び出しだけが未承認になる。書き込み可能に戻った時点でファイルも C1 なら、次の照合で旧承認が有効になる。**実装:** 観測した失効を実行中は保持し、再照合前に記録の更新を再試行する。記録不能のまま終了する場合の再起動時の保証は spec に明記する。対象外にすると観測済みの変更後に旧承認が使われるため、現仕様のままでは FAIL は残る。

#### WARNING
- **[W-1] 承認を起こした操作と配送を結ぶ証拠が不足（部分解消）。** `openspec/changes/add-project-role-settings/tui-verify-77.md:26–55` は `[off]` 中の一覧承認と再起動後の引き継ぎを示す。一方 `/model` 選択時点ではすでに承認済みで、strong の初回配送は別の一覧再承認の後。`packages/spirits/test/routing-integration.test.ts:581–599` は承認関数を直接呼ぶ。`packages/spirits/test/role-approval.test.ts:142–161` の badge テストは、承認状態に依存する `readRouting` をコマンド側の `readSettings` に渡しておらず、既定モデルで期待値を満たす。**テスト:** 未承認から `/model` の選択だけで承認記録と配送が変わる証拠を保存し、一覧からの承認→切り替え→配送は途中で再承認せず別に観測する。badge テストには承認前後で解決が変わる reader を接続する。対象外にすると操作と配送の因果、および描画順序の回帰が十分には検証されない。
- **[W-2] 読み書きスコープと Pi 所有キーの定義が二重（部分解消）。** `packages/spirits/src/config.ts:216–244,269`、`packages/spirits/src/constants.ts:332`。ステップのパーサーと承認失敗通知は共有済み。一方 `RoleSettingsScope` は `SettingsScope` の別定義で、Pi 所有の2キーは単一読みと重ね合わせで同じ処理を別々に持つ。**実装:** `SettingsScope` を共通の型として参照し、単一読みも `readPiOwnedSettings` を使う。対象外にすると片側だけの変更で読み書きや旧経路と新経路が食い違い得る。
- **[W-4] C-1 の単一読みは成立するが、指紋がファイルの生バイトを表さない。** `packages/spirits/src/commands/role-approvals.ts:96–108`。UTF-8 の復号後にハッシュするため、復号で同じ文字列になる異なるバイト列を区別できない。別々の読みを突き合わせる元の不具合は解消済み。**実装:** 一度読んだバイト列をそのままハッシュし、同じバイト列を復号して解析する。対象外にすると内容一致は生バイトではなく復号後の文字列についての保証になる。

#### SPEC
- **[S-3] 承認・失効の本文は修正されたが、見出しとタスクに逆の文言が残る（部分解消）。** `openspec/changes/add-project-role-settings/specs/managed-commands/spec.md:403–407` の見出しは「再読み込みから」、本文は「再読み込みを待たず」。`openspec/changes/add-project-role-settings/tasks.md:41` も「不正 JSON を観測しても承認が失効しない」と書くが、同じ行の期待値は逆。**成果物:** シナリオ名の保持が必要なら直下に旧見出しである旨と反映時点を記し、7.3 を「解析不能でも失効を記録する」に直す。対象外にすると矛盾が残り、BLOCKED は変わらない。

#### SUGGESTION
なし。

### 解消した前回指摘
- **C-1:** 承認判定と overlay が同じ読みの解析結果を使う（`packages/spirits/src/commands/role-settings.ts:101–115`）。指紋の別問題は W-4。
- **C-4:** モデル選択・一覧閉じとも承認後に描画し、reload がない閉じ方も通る（`packages/spirits/src/commands/register.ts:236,548–555`、`packages/spirits/src/commands/role-panel.ts:1087–1096`）。
- **C-5:** 書き込んだ値は行だけに反映し、説明は承認済みの解決を示す（`packages/spirits/src/commands/role-panel.ts:562–596`）。
- **C-6:** strong が normal にフォールバックすると、採用レベルと出どころがともに normal を指す（`packages/spirits/src/commands/role-panel.ts:803–816`）。
- **W-3:** 新版の `global` はロールバック前、後は手動コピーと明記（`README.md:144`、`docs/spirits-managed-pi.md:146`）。
- **S-1 / S-2:** D2/D4 が実装の責任分界を説明。`status` には既存承認の失効記録だけを例外とする契約を追加（`openspec/changes/add-project-role-settings/specs/managed-commands/spec.md:195`）。

### 判定に数えない指摘
なし。別変更 `bound-tsrepl-late-notices` はテストには含むが、本変更の差分には帰属させない。

### 意図からの照合
`intent.md` の対象4項目は20行 / 上限60行。再確認した修正は A1–A7 および完了条件に辿れる。範囲外の機能追加は、この再確認範囲では指摘なし。

### 次の手順
C-2 と C-3 を apply で修正し、S-3 の文言を揃えてから再検証する。W-1 の証拠追加と W-2・W-4 の修正も推奨する。