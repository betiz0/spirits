## Deep Verification Report: remove-spirits-role-save

- 検証対象: `ccfad5892ccacbea452ede64b387d2da7f0b438f..ccfad5892ccacbea452ede64b387d2da7f0b438f`（未コミット変更あり）
- モード: 再検証。前回: `openspec/changes/remove-spirits-role-save/d-verify2.md`
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。規約検査にも変更なし）
- verify1 レポート: 指定なし

### 判定

**PASS WITH WARNINGS — アーカイブに進めます。** CRITICAL 0、SPEC 0、WARNING 5。前回の阻害事項と W-5 は解消しました。W-1〜W-4・W-6 は、設計に記録されたとおり未解消です。

### 集計

| 観点 | 結果 |
|---|---|
| strict | `openspec validate remove-spirits-role-save --strict` 成功 |
| 静的・規約検査 | `bash scripts/test-clean-env.sh check` 成功。Biome・型検査 2 本、アーキテクチャ規約検査 6 成功・0 失敗 |
| Bun | 隔離 `HOME` で `bash scripts/test-clean-env.sh -- env -C packages/spirits bun test --test-name-pattern='^(?!.*off blocks nothing and records nothing)'`。131 ファイル、1,663 成功・0 失敗、1 ケースをログで補完。初回に公式 artifact がなく観測を見送った managed-route ケースは、固定 Pi の manifest と tarball を隔離 `HOME` にコピーし、同じ環境で `bun test test/managed-pi-compat-guard.test.ts` を再実行。実経路で成功（1,663 件に重複加算しない） |
| tmux-verify | `bash scripts/test-clean-env.sh -- bash <一時コピー>`。Python を呼ぶ 2 ケースだけ呼び出しを除き、115 アサーション成功・0 失敗。残り 10 アサーションはログで補完 |
| install | 現セッションでは未実行。ログで 97 アサーション成功・0 失敗 |
| 要件・シナリオ | MODIFIED 11、ADDED 1、REMOVED 5。差分シナリオ 53 件。MODIFIED の既存シナリオに欠落なし。仕様同期後の要件数は 39 → 35。再検証対象外の挙動・テスト実質性は前回の結論を引き継ぎ、全件を再採点していない |
| 逆方向・継ぎ目・重複 | 再検証範囲に spec 外の挙動変更・テストや規約検査の弱体化なし。前回から新しい継ぎ目なし。対象 change の継ぎ目 3 件はすべて Decision あり、対価未実現 0 件。テスト配線の重複 1 件（W-6） |
| タスク | 13/13 完了。タスク 1.3 の失敗注入の指定は実装・design と一致し、タスク 4.2 の全スイートは実測とログで確認 |

Python は実行していません。指定のコマンドで作業ツリーの SHA-256 を実行前後に計算し、`openspec/changes/remove-spirits-role-save/suite-run.log:1` の `97bd520d3b09e2b11398aab16f4dd6b927bf39db73405ce5b2390f77cb77def3` と一致しました。同ログの guard `off blocks nothing and records nothing`（1531 行）、tmux `temp-and-port-released` と `check-port-residue`（2247–2251、2282–2286 行）、install の全結果（2062–2160 行）を補完証拠としました。

### 前回指摘の再検証

以下の `design.md`、`tasks.md` は `openspec/changes/remove-spirits-role-save/` 配下です。

| ID | 結果 | 根拠 |
|---|---|---|
| C-1 | 解消 | `packages/spirits/src/commands/role-panel.ts:652–657,771–774` が両方の警告に `would run` を渡し、コマンド通知は従来の `run` のまま。`packages/spirits/test/managed-role-panel.test.ts:1013–1028` は仮定形の存在と断定形の不在を検査。固定ホストの `SettingsList` を駆動する追加プローブでも、strong が読み取れない・解決できない・未設定の各条件で、ロック・strong model・ステップの 3 行を確認した |
| S-4 | 解消 | Decision 7（`design.md:36–37`）が `phase` を公開範囲に含めた。`packages/spirits/test/role-screen.ts:113,185–195` の戻り値と一致。`packages/spirits/test/managed-role-panel.test.ts:2079–2095` は同じ run で内部ロック・行・バッジを読み、記録追記だけが失敗した場合も一致することを検査する |
| S-5 | 解消 | `design.md:7,30` は起動時のスコープ分岐を公開契約に含めない点で一致。固定 Pi 1.6.0 の `dist/main.js:392–442` では明示指定の解決結果、スコープ、既存セッションで分岐が変わる。`dist/modes/interactive/interactive-mode.js:4477–4487,4623–4644` と `dist/core/agent-session.js:2119–2134,2219–2228` で、既定モデルの選択・永続化と既定 thinking の保存が別経路であることも確認した |
| S-6 | 解消 | Decision 2（`design.md:21`）と `tasks.md:9` は、成功後に `fail` で書き込みを拒否するテストを完了条件とし、対象パス限定を後続の W-4 に揃えた。`packages/spirits/test/managed-role-panel.test.ts:816–844` がその失敗注入を行う。追加プローブでは、成功→後続失敗→Esc による閉鎖→reload 1 回まで確認した |
| W-5 | 解消 | `docs/spirits-managed-pi-design.md:15` は歴史本文を変えず、「既定ロールの設定手段は残るが、現在のロックを操作し直さず global に転記する経路は消えた」と区別。基点の `packages/spirits/src/commands/role-write.ts:225–236` は、振り分け用モデルのセッションで現在のロックを global 値と比較し、違えば書いていた |

前回すでに解消していた C-2・S-1〜S-3 も維持されています。ロック行は代替モデル名を表示し、`role lock` は project 既定ではなくセッション記録が優先します。移行案内は Pi の既定保存、非対話時の永続化と起動時指定、`models.normal` の事前設定を区別しています。

### 継ぎ目一覧

| # | 継ぎ目・場所 | 種別 | Decision / 規約 | 指摘 |
|---|---|---|---|---|
| N-1 | ロックを保持する別プロセス `packages/spirits/test/fixtures/settings-writer-child.ts:32` | テスト境界 | 5・6 / 違反なし | なし |
| N-2 | Pi の公開 API を呼ぶ書き手 `packages/spirits/test/fixtures/pi-settings-writer-child.ts:21` | テスト境界 | 6 / `ARCH-PI-BOUNDARY` 違反なし | なし |
| N-3 | 一覧と status の共有ドライバー `packages/spirits/test/role-screen.ts:38,69` | テスト境界・型 | 7 / `ARCH-SRC-DEV` 違反なし | なし |

Decision 6 の根拠も確認しました。Pi 1.6.0 の `dist/core/settings-manager.js:150–174,448–471` は既存ファイルをロック下で読みますが、不在時は書き込み内容をロック前に作り、取得後に読み直しません。初回作成では先行した spirits のキーを上書きし得るため、その組み合わせだけを保証から外す設計は差分仕様と一致します。判定とは別に記載すべき、設計判断そのものへの反対はありません。

### 指摘

#### CRITICAL / SPEC / SUGGESTION

なし。

#### WARNING

| ID・場所 | 残る検査上の不足と推奨 |
|---|---|
| W-1 `packages/spirits/test/managed-commands.test.ts:402` | 2 プロセスの終了と両キーの保持は確認するが、ロック競合を実際に通ったかは観測しない。一方がロックを保持した状態で他方を進め、競合を確認してから解放する。対象外なら順次取得でもテストは通る |
| W-2 `packages/spirits/test/managed-role-warning.test.ts:164`、`packages/spirits/test/managed-role-panel.test.ts:1397` | モード・スコープ別の案内は整形関数中心で、一覧に `status` への案内がないことの継続的な検査がない。モードとカタログを変えて実ハンドラーを駆動し、行と通知の両方を検査する。対象外なら自動検査は部分的なまま |
| W-3 `packages/spirits/test/managed-role-status.test.ts:612,655`、`packages/spirits/test/managed-role-command.test.ts:336` | 再読み込み後の設定を直接与え、履歴の不在は主に特定の語の否定で検査する。Pi の `SettingsManager.reload()` の結果を渡し、status 全体と旧ハンドル使用の拒否を検査する。対象外なら再取り込みや別名の履歴の回帰を単独では検出できない |
| W-4 `packages/spirits/test/managed-role-command.test.ts:149,471`、`packages/spirits/test/managed-role-panel.test.ts:816–844` | 省略・空参照は parser、print は fake host、後続の失敗は時点に基づいて検査する。まず一覧の結合テストで失敗を確認してから Esc を送り、明示的な閉鎖と reload 1 回を検査する。そのうえで失敗を `models.thinking.strong` に限定し、省略・空参照を実ハンドラー、print を固定ホストで検査する。対象外なら、既存テストは fake `custom()` の戻りを閉鎖として扱い、一部の保証は追加プローブや手動確認に依存する |
| W-6 `packages/spirits/test/managed-commands.test.ts:98`、`packages/spirits/test/managed-role-status.test.ts:59–65` | 実ファイル向けの書き込み配線が二重。`writesTo` に寄せ、status 側は読み取りと表示に絞る。対象外なら、書き込み API が変わったとき二箇所の更新が必要 |

各 WARNING は `design.md:45–53` で延期済みです。この change の対象外にしたままでも、アーカイブ可否は変わりません。

### 判定に数えない指摘

なし。指定された変更候補および前回指摘の範囲外は、前回の結論を引き継ぎました。

### 意図からの照合

`intent.md` なし。proposal の Why / What Changes を基準とし、再検証した差分は通常編集の維持、専用保存の撤去、移行案内に対応します。

### verify1 との突き合わせ

指定がないため省略しました。

### 次の手順

アーカイブに進めます。W-1〜W-4・W-6 は後続のテスト強化として残してください。