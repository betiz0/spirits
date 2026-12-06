## Deep Verification Report: add-project-role-settings

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（`origin/main` との merge-base）..同 HEAD、未コミット変更あり。差分には別変更 `bound-tsrepl-late-notices` の変更（repl/child-entry.ts 等）を含むが、前回と同じく本変更の差分には帰属させない。
- テストコマンド: `bash scripts/test-clean-env.sh`（隔離 HOME、check / test / install / tmux-verify の 4 スイート）、`cd packages/spirits && bun test`（全量）、architecture 規約スイートは個別実行
- strict 検証: `openspec validate add-project-role-settings --strict`（成功、警告なし）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし）
- verify1 レポート: なし（Phase C 省略）
- モード: 再検証（前回レポート: `openspec/changes/add-project-role-settings/d-verify2.md`）

### 判定
**PASS — アーカイブ可能。** 前回の CRITICAL 2・WARNING 3・SPEC 1 はすべて解消。新規の CRITICAL・WARNING・SPEC なし。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1790 成功 / 0 失敗（134 ファイル）、install 97 / 0、tmux-verify 125 / 0、規約スイート 83 / 0 |
| 規約検査 | 成功（ARCH-DUP 基数 0 維持） |
| 未検証 | なし |
| 要件 | 前回指摘に関わる 6 要件を再確認、挙動確認 6/6（全 16 要件の再集計は依頼範囲外、前回と同じ） |
| シナリオ | 前回指摘対応のシナリオ 6 件を挙動確認（「プロジェクトのパスが作業ディレクトリの外を指けば書かない」「失効後に元の内容へ戻っても再承認が要る」「記録できなかった失効は実行中に保持され再試行される」「spirits/auto の明示的な選択で承認される」「一覧を見て戻れば承認される」、badge の描画時点）。全 93 の再集計は依頼範囲外 |
| spec 外の変更 | 挙動変化あり 0 / なし 0 |
| 継ぎ目 | 追加 0 件（修正は既存継ぎ目の範囲内。`planProjectWriteTarget` / `ProjectWriteTarget` は `settings-store.ts` 内のモジュール export で新ディレクトリ・層間依存・拡張点・外部依存なし） |
| 重複 | 新たな重複 0 件（`RoleSettingsScope` 削除、Pi 所有キー読みは `readPiOwnedSettings` に統一） |
| タスク | 完了 24 / 全 24 |

### 継ぎ目一覧
なし。修正は既存継ぎ目の拡張: `confirmUnderLock` は `settings-store.ts` の既存ロック付き経路（前回报告の N-1）の引数追加、`pendingRevocations` は `role-approvals.ts`（N-2）のモジュール内部状態。どちらも D1・D3 の範囲。

### 指摘

#### CRITICAL
なし。

#### WARNING
なし。

#### SPEC
なし。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] ロック下再検査と `writeFileSync` の間の最終窗口**（参考: SUGGESTION / 置き理由: まれな構成）
  - 場所: `packages/spirits/src/commands/settings-store.ts:415-421`（`confirmUnchanged`）、`:186-193`（`mutateUnderLock` の検査〜書き込み）
  - 理由: 再検査と書き込みは非アトミック（Node に `openat(2)` / `O_NOFOLLOW` 相当の API がない）。同一ユーザ権限の敵対プロセスが窗口中に symlink を差し替えて初めて境界外への書き込みが成立し、これは通常の使い方でも specs/design のいずれのシナリオでもない（脅威モデルはリポジトリが同梱する静的な symlink。同一権限の並行プロセスは既にユーザの書ける任意のファイルを直接書ける）。検査時とロック下の 2 点で拒否しており、シナリオ「プロジェクトのパスが作業ディレクトリの外を指けば書かない」は満たされる。

### 未検証の項目
なし。実機の tmux run は本検証では再実行せず、`tui-verify-77-w1.md` の保存済み証拠を独立照合した（前回の「実機は保存済み証拠を照合し、再実行なし」と同じ方式）: bundle sha256 `4e0e1b0eaecd1c2007a8ab7978145923f45440d004c7123b680ba4cbeee59e7b` 一致、provider JSONL の fake-strong 2 件（23:50:15Z / 23:52:41Z）一致、承認記録とプロジェクトファイルの sha256 `8c094bb0ab4d4093b838d5b5d451896dfeaf3337639fa4bc219452e502996791` 一致、`scripts/tmux-verify.sh check` 再実行 → clean。

### 意図からの照合
`intent.md` あり。対象 4 項目の合計 20 行 / 上限 60 行（超過なし）。
- C-2 → A2・完了条件 1（他プロジェクトやユーザー既定を汚さない）: 書き込み先を検査済み着地パスに結び、外向きリンクを拒否。辿れる。
- C-3・W-4 → A7（内容別・次回起動にも残る承認、ファイル変更時は再承認）: 失効の実行中保持とバイト列レベルの指紋。辿れる。
- W-1 → A5・A6（承認の機会と適用）: 選択による承認→配送、一覧の承認→切替→配送の実機証拠。辿れる。
- W-2・S-3 → 一貫性（挙動の新設なし）: 型・パーサーの統一と文言整理。辿れる。
意図から辿れない挙動変更なし。「やらないこと」に反する変更なし。

### verify1 との突き合わせ
省略（verify1 レポートは渡されていない）。

### 前回指摘の解消状況（d-verify2.md）
- **C-2 解消**: `planProjectWriteTarget`（`settings-store.ts:400`）が検査済み着地パスを返し、ロックと書き込みをそのパス上使用。`confirmUnchanged` がロック下で解決を再実行し、一致しなければ拒否（`:415-421`）。テスト: `managed-commands.test.ts:664`（着地パスへの実書き込みとリンク移動後の拒否）、`:700` 以降（cwd 内 dangling リンクの初回作成が検査済み着地に実着地）。
- **C-3 解消**: `pendingRevocations` + `retryHeldRevocation`（`role-approvals.ts:143-172`）が記録失敗した失効をプロセス中に保持し、再照合前に再試行。承認成功で保持を解除（`:317`）。spec に新規 ADDED 要件「観測した失効は記録の更新に失敗しても実行中は保持される」（`managed-commands/spec.md:485`、再起動時の保証の境界を含む）。テスト: `role-approvals.test.ts:187`（chmod 0444 による書き込み拒否 → 保持 → 回復 → 失効の記録 → 再承認）。
- **W-1 解消**: badge テストが本番と同じ `readSettings: reader.readRouting` に接続（`role-approval.test.ts:161`、本番配線 `index.ts:217`）。承認前の描画は解決対象が無く `[!]` になるため描画順の回帰が判定を検出できる。実機: `tui-verify-77-w1.md` — run A（一覧を一切開かず `/model` 選択のみで承認記録と fake-strong 配送を確認）、run B（一覧承認 → バイト同一のロック切替（プロジェクトファイル sha256 不変・承認維持）→ fake-strong 配送、途中で再承認なし）。
- **W-2 解消**: `RoleSettingsScope` を削除し `config.ts` は `constants.ts` の `SettingsScope` を参照（`config.ts:42,280-286` 等）。`readRoutingSettings` の Pi 所有 2 キーは `readPiOwnedSettings` 経由（`config.ts:245`）。`role.ts:50` も `SettingsScope` へ。src / test への残存参照なし。
- **W-4 解消**: `readProjectContent` は読み取った Buffer をそのままハッシュし（`role-approvals.ts:115`）、同一バイト列を 1 回デコードして解析。テスト: `role-approvals.test.ts:235`（単独継続バイト 0x80 と有効な U+FFFD が同一文字列にデコードするバイト列で承認・失効判定が分かれることを確認）。
- **S-3 解消**: badge シナリオ見出しは本仕様名を保持し、直下に旧称である旨と反映時点の注意書き（`managed-commands/spec.md:405`）。tasks.md 7.3 の文言は「解析不能でも失効を記録する」に修正済み（`tasks.md:43`）。

### 検証後の状態に関する備考
- 検証の実行中、ツリーの指紋は `c62134d5a5b1c2e200c9eca505d25918040b7362a68c8d8e3e88c5fe5ec7f8f8`（HEAD + 追跡差分 + 非 verify レポートの追跡外ファイル、実行前後で一致を確認）。
- 検証後に利用者の指示により tasks.md のチェックボックス 5 件を一時的に未完了へ戻し、再度完了へ戻した（`tasks.md` のみ変化、コード・テスト・成果物の変化なし）。本レポート保存時点の進捗は 24/24。
- 本レポートは `spirits_verify_report_save` がこのセッションで利用不可だったため、利用者の指示により `d-verify3.md` として直接保存した。

### 次の手順
- PASS: アーカイブに進める（`/opsx-archive`）。差分 spec の本仕様への反映はアーカイブ時に行われる。