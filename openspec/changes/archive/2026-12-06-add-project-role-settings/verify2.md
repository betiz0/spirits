## 検証レポート: add-project-role-settings

- 検証対象: `160778bb9` (HEAD) + 未コミット作業ツリー（38 ファイル）。作業ツリーには別変更 `bound-tsrepl-late-notices` の差分（`src/repl/*`、`openspec/specs/tsrepl/spec.md`、`docs/spirits-m1-repl.md` ほか）が同居しており、d-verify1 と同じ扱いで本変更の差分に帰属させず対象外とした。
- 検証方法: アーティファクト（proposal / specs ×2 / design / tasks）全文読解、実装コードの read による照合、テスト名とテスト本文のカバレッジ照合、検証コマンドの実行。
- 前回レポート: `d-verify1.md`（FAIL/BLOCKED、CRITICAL 6 / WARNING 3 / SPEC 3）。本検証は tasks 7.1〜7.9 の修正の再検証であり、タスク 7 の記載どおり d-verify1 を前回レポートとして扱う。

### サマリー
| 観点 | 状態 |
|---|---|
| 完全性 | 23/23 タスク完了（追跡設定済み、利用不能な追跡ファイルなし）。要件 16 件（ADDED 5 + MODIFIED 11、REMOVED/RENAMED なし）すべてに実装経路あり |
| 正確性 | 16/16 要件が実装と一致。ADDED/MODIFIED の全シナリオに実装とテストの証拠あり |
| 一貫性 | 準拠（設計決定 D1–D8 遵守、S-1〜S-3 解消、新規の層・ディレクトリなし） |

スキップしたチェックなし。未検証のチェックなし。

### 重大
なし。

### 警告
なし。

### 提案
なし。

### d-verify1 指摘の再確認（実装証拠）

**CRITICAL**

- **C-1（7.1）承認と解決が同一読みを使う**: `readProjectContent` が 1 回の読みからハッシュと解析の組を作る（`role-approvals.ts:96`）。`readRoleApproval`（同 `:148`）と overlay はその組だけを受け取り、overlay 側も `approval.state === "approved" && project.state === "content"` のときだけ同一内容を使う（`role-settings.ts:108`）。明示承認も同一読みの内容を検証して記録する（`role-approvals.ts:223`）。テスト: `role-approvals.test.ts:184`（判定は受け取った内容を使う）、`role-approval.test.ts:192`（解決は承認が覆った内容だけ使う）。
- **C-2（7.2）外部リンク拒否の完成**: `landingPath` は lstat で dangling リンク（リンク先未作成）Including を辿り、 deepest の実在エントリから解決する（`settings-store.ts:326`）。`resolvedProjectTarget` はロック取得前に解決先が cwd 外なら拒否し、链のsettling 不了は深さ上限 16 で拒否する（同 `:372`、`MAX_LINK_DEPTH`）。プロジェクト書き込み 3 経路すべてがここを通る。テスト: `managed-commands.test.ts:595`（リンク先実在）、`:632`（リンク先不在の初回作成も拒否）。
- **C-3（7.3）観測した変更の独立永続化**: `unparseable` 状態はハッシュを持ち、承認済み値と違うバイト列を読めれば失効マーカーに上書きされる（`role-approvals.ts:148` 内の分岐）。マーカーは最後の被覆値を保持するため、解析不能 C2 を観測したあと C1 に戻っても `expired === currentValue` で未承認のまま。テスト: `role-approvals.test.ts:156`（C1 承認 → C2 観測 → C1 に戻っても未承認）。
- **C-4（7.4）承認直後の badge**: `model_select` は承認後に badge を描く（`register.ts:388,548-556`）。一覧の閉じ経路も `onClose` で承認してから描き直し、reload しない閉じでも効く（`register.ts:236`、`role-panel.ts:1090`）。テスト: `role-approval.test.ts:128,142`。実機証拠: `tui-verify-77.md` ステップ 7（reload しない閉じで badge 描き直し）。
- **C-5（7.5）編集直後の保存値表示**: `withSavedValues` が着地した編集の値を行の `currentValue` だけに適用し、説明とルーティングは承認済み設定のまま（`role-panel.ts:576` 付近）。テスト: `managed-role-panel.test.ts:2440`（未承認の reader があっても行は保存値、説明は承認済み解決）。
- **C-6（7.6）採用レベルの出どころ**: `levelRow` は実際に採用したレベルと同じキー（`plan.answerRole`）の出どころを出す。strong が normal 走きのとき normal のレベルと出どころを示し、strong のキーは名指さない（`role-panel.ts:808` 付近）。テスト: `managed-role-panel.test.ts:2472`。

**WARNING**

- **W-1（7.7）承認・継承を含む操作の検証**: 実 entry と隔離した両ファイルの分割テストが揃う — `routing-integration.test.ts:550`（承認前の route/badge は user、承認後は project、ファイル変更で失効して復帰、2 サーフェス同一解決）、`managed-role-status.test.ts:840`（別 cwd での global 読み戻しと cwd キーの分離）、`routing-resolve.test.ts:285,305`（既定ロールの優先と失効、`.pi` 形 merge からの models.* 不参照）。実機は `tui-verify-77.md`（tmux、隔離 HOME、bundle sha256 付き）が 6.3 の全観測を外部証拠（status 出力、`role-approvals.json` の失効マーカー、faux provider の受信 JSONL、再起動後の引き継ぎ）で保存。
- **W-2（7.8）重複の除去**: ステップ項目のパーサーは `readStepEntry` 1 本を単一読みと overlay が共有（`config.ts`）。スコープ型は `SettingsScope` を `settings-store.ts` の `SettingsWriteScope` が参照する同一形。承認の失敗通知は 2 回の承認経路が `approveProjectSettings` の 1 callback に集約（`register.ts:396`）。テスト: `role-approval.test.ts:115,167`（モデル選択と一覧閉じの拒否が同じ通知）。
- **W-3（7.9）ロールバックの実行時点**: `README.md:144` と `docs/spirits-managed-pi.md:146` が「再保存はロールバック前（新版が動いているあいだ）に行う。旧版は `global` を解釈しないためロールバック後は使えない。復旧はユーザー設定への手動コピー」と明記。

**SPEC**

- **S-1**: design.md D2 が合成モジュール（`commands/role-settings.ts`）の所有範囲と二系統注入（routing/rlm には `readRouting`、command surface には reader）を残す理由を記述。D4 は閉じ時の承認が呼び出し境界の callback 注入であるRecord。実装（`index.ts:172-238`）と一致。
- **S-2**: status 要件の非変更契約が「（既存承認の失効記録の書き込みのみ例外）」を明示（`specs/managed-commands/spec.md` の `/spirits-role status` 要件本文）。実装の `readRoleApproval` の失効記録書き込みは status 経路でも同じ 1 経路。
- **S-3**: 規範語の反転は解消（`specs/dual-model-routing/spec.md:79-81` の「使ってはならない。(MUST NOT)」等、`specs/managed-commands/spec.md:429-430` の「承認してはならない。(MUST NOT)」）。badge シナリオ見出しは本仕様 `openspec/specs/managed-commands/spec.md:727` のシナリオ名（「手で編集した設定は再読み込みから badge に効く」）と一致して保持されており、tasks.md の OpenSpec シナリオ喪失チェックに関する根拠は成立。

### 要件実装マッピング（16/16）

**managed-commands MODIFIED（10）**: ロック下の作成（`settings-store.ts` `mutateUnderLock`、テスト `managed-commands.test.ts:370,409,525,545`）/ Pi と同じロック手順の書き込み（同一 `settings-store.ts`、スコープ別 writer `register.ts` `writersFor`）/ 対象 項目 値 文法と `global`（`role.ts` `GLOBAL_WORD`、テスト `managed-role-command.test.ts`）/ 補完の語彙限定（`register.ts:761` `roleCompletions`、テスト `managed-role-completion.test.ts`）/ 既定としての保存（`role-write.ts`、reload 末尾、失敗時ロック保持）/ status の稼働状況（`register.ts` `statusReport` + `role.ts` `formatRoleStatus`、保存先・承認状態・出どころ・スコープ付き診断、テスト `managed-role-status.test.ts`）/ モデル行の受理集合（`role-panel.ts` `apply`、テスト `managed-role-panel.test.ts:680,700,1754,1782,1813`）/ 実効状態と保存履歴なし（`role-settings.ts` view、テストに保存履歴不存在の検査）/ 一覧の説明は実際の解決（`role-panel.ts` 各行、仮定法・1 度だけ・読めない値の診断と応答モデル併記）/ badge の描き直し（`register.ts` の 5 イベント + 閉じ経路、テスト `routing-integration.test.ts:130,489,518`）。

**managed-commands ADDED（3）**: 保存先の切り替え（`role-panel.ts` `saveRow`/`SAVE_ROW`、既定 project、開き直し復帰、テスト `managed-role-panel.test.ts:2353,2384,2562`）/ 承認を要する適用（`role-approvals.ts` + `approveOnRoutingSelection`（`set`/`cycle`・TUI 限定）+ 閉じ時承認、テスト `role-approval.test.ts` 全件・`managed-role-panel.test.ts:2499,2521`）/ 承認記録の上書きと fail closed（`role-approvals.ts`、テスト `role-approvals.test.ts:133,201,213,230,260`）。

**dual-model-routing MODIFIED（1）**: 既定ロールの読み取り（`config.ts` overlay + `routing/register.ts:236` の session_start が注入済み `readSettings` 経由、テスト `routing-resolve.test.ts:285`、`routing-register.test.ts:97,110,242`）。

**dual-model-routing ADDED（2）**: 項目単位の優先（`config.ts` `readLayeredRoleSettings` と出どころ・スコープ付き診断、テスト `routing-resolve.test.ts:164,202,222,236`、`routing-step-settings.test.ts:106`）/ 未承認の非参加（`role-settings.ts:108` の承認済み内容限定、テスト `routing-resolve.test.ts:187`、`routing-integration.test.ts:550`、RPC 非承認 `role-approval.test.ts:103`）。

### シナリオのカバーについて

ADDED/MODIFIED の全シナリオに実装とテストの対応を確認した。2 点は証拠の種類を明記する:

- 「同じモデルの再選択ではイベントは発火せず、再承認できない」の「イベント発火なし」はホスト挙動（`modelsAreEqual` の早期 return）であり、design.md D4 が固定ホストの実測証拠を記録（d-verify1 が `agent-session.js` で確認）。spirits 側の承認機会は完全実装・テスト済みで、失効の半边は `role-approvals.test.ts:133,156` と `tui-verify-77.md` で Tested。
- 実機（tmux）の承認・失効・引き継ぎ・global 読み戻しは `tui-verify-77.md` の外部証拠（status 出力、承認記録 JSON、provider 受信ログ）で確認。本検証では再実行していないが、成果物内の証拠として整合。

### 検証コマンド

- `openspec validate add-project-role-settings --strict`: 有効
- `bun run check`（biome + scripts tsc + package tsc）: 通過
- `bun test`: 1786 pass / 0 fail / 134 files / 7867 expect / 119.0s
- `bash scripts/test-clean-env.sh`: 全スイート成功（install shell スイート、tmux-verify 125 assertion ほか、環境変数なしで）

### 備考

- 作業ツリーの別変更（`bound-tsrepl-late-notices`、アーカイブ済み・未コミット）の差分は本変更の検証対象外。アーキテクチャ規約テストは全スイートに含む形で pass。
- コードコメントの `d-verify2`/`d-verify4`/`d-verify5` 引用は他変更のアーカイ브済みレポート（`align-role-model-candidates-with-scope`、`unify-spirits-role-command`）を指しており、対応する指摘事項を確認した。誤帰属ではない。
- `intent.md` はスキーマの計画アーティファクト外（contextFiles に無し）のため判定には使っていない。

### 最終評価

すべてのチェックに合格しました。重大・警告・提案はいずれも 0 件で、スキップしたチェックも未検証のチェックもありません。アーカイブの準備ができました。