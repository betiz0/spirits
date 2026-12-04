## Deep Verification Report: remove-spirits-role-save

### 判定
**FAIL / BLOCKED — アーカイブ不可。** `role lock` の代替モデル表示は直りましたが、振り分け無効時の `strong model` 行とステップ行には、代替経路を断定する文が残っています。テスト・規約検査の失敗はありません。

- 検証対象: `ccfad5892ccacbea452ede64b387d2da7f0b438f..ccfad5892ccacbea452ede64b387d2da7f0b438f`（未コミット変更あり）。再検証対象は指定ファイルと前回の指摘箇所。それ以外は前回の結論を引き継ぎました。
- 前回レポート: `openspec/changes/remove-spirits-role-save/d-verify1.md`。verify1 は指定なしのため照合省略。`intent.md` なし。範囲の基準は proposal の Why / What Changes。
- 以下の `design.md`、`tasks.md`、差分 spec は `openspec/changes/remove-spirits-role-save/` 配下です。

### 検証結果

| 観点 | 結果 |
|---|---|
| strict | `openspec validate remove-spirits-role-save --strict` 成功 |
| 静的・規約検査 | `bash scripts/test-clean-env.sh check` 成功。Biome・型検査 2 本、`architecture-conventions.test.ts` 6 成功・0 失敗。正本 `docs/architecture/convention-registry.md` と検査は基点から変更なし |
| Bun | `bash scripts/test-clean-env.sh -- env -C packages/spirits bun test --test-name-pattern='^(?!.*off blocks nothing and records nothing)'`。1,662 成功・0 失敗、131 ファイル、1 件はログで補完 |
| tmux-verify | Python を使う 2 ケースだけ外した一時コピーを `bash scripts/test-clean-env.sh -- bash <一時コピー>` で実行。115 アサーション成功・0 失敗、残り 10 アサーションはログで補完 |
| install | 現セッションでは未実行。ログで 97 アサーション成功・0 失敗を確認 |
| 要件・シナリオ | MODIFIED 11 / ADDED 1 / REMOVED 5、差分のシナリオ 53 件。MODIFIED の既存シナリオ名に欠落なし。同期後の要件数は 39 → 35。再検証範囲外のケースは再採点していない |
| タスク | 13/13 チェック済み。4.2 は全スイートの証拠あり。1.3 の失敗注入の指定は S-6 |
| 逆方向・重複 | 対象範囲に仕様・設計に紐づかない製品挙動変更なし。追加の製品依存・ホスト変更なし。テスト配線の重複 1 件（W-6） |

Python 依存分の証拠は `openspec/changes/remove-spirits-role-save/suite-run.log` です。指定の計算と同じ入力順（`git diff HEAD` の直後に、除外指定を適用した未追跡ファイルの内容をソート順で連結）で得た SHA-256 は `61c94f6794cca008f1b164ce8ac77ac588878d021a1b1b19c08b8e3be93cdf82`。実行前後でログ先頭と一致しました。同ログで guard の `off blocks nothing and records nothing`、`temp-and-port-released`、`check-port-residue`、install 全体の成功を確認したため、未検証扱いのスイートはありません。Python は現セッションで実行していません。

### 前回指摘の再検証

- **C-1 未解消:** 読めない値の診断に続くモデル名は `would run` になりましたが、その直前に断定形が残ります。下記参照。
- **C-2 解消:** `role-panel.ts:444–460` が解決済みの `targets.normal.target` を使います。固定ホストの `SettingsList` を使った追加の画面プローブで `these requests would run normal on compat-fake/fake-model` を確認しました。コマンド警告の全文は `managed-role-warning.test.ts:201` で従来どおりです。
- **S-1 / S-3 解消（公開案内・差分 spec）:** 起動時のスコープによる選択条件と、「normal がないと初回要求は必ず失敗する」という説明は除かれました。案内は Pi の既定保存、非対話での設定と起動時指定、利用できる normal の事前設定です。ただし設計の Context に矛盾が残ります（S-5）。
- **S-2 解消:** 差分 spec `:331–350` が設定値の行とセッションのロックを区別。`register.ts:366,473–484` と `managed-role-status.test.ts:676–715` で、project 既定が normal でもセッションに保存した strong が再読み込み後の一覧と `status` に戻ることを確認しました。
- **S-4 一部解消:** 画面ドライバー抽出には Decision 7 が追加されました。戻り値の範囲だけ実装と一致していません。
- **W-5 一部解消:** `/model <ref>` が何も保存しないという説明と、再描画失敗時に `status` へ誘導するという説明は除かれました。歴史文書の追加行には過大な断定が残ります。W-1〜W-4・W-6 は指定どおり未解消 WARNING です。

### 指摘

#### CRITICAL

- **C-1 — 振り分け無効の一覧に断定形の応答経路が残る。** `packages/spirits/src/commands/role-panel.ts:652–656,765–766`。物理モデルを選択し、`models.strong: 42` と使用可能な normal を設定して `strong model` 行を表示すると、`these requests run normal` と `would run compat-fake/fake-model` が同じ説明に出ます。strong に設定したステップでも前者と `would answer with …` が混在します。差分 spec `:184–186,200–204` の仮定法の契約に対し、`managed-role-panel.test.ts:292–307` は後者だけを検査しています。**修正先: 実装。** `role lock` と同様に両行の警告にも仮定形を渡し、断定形がないことまで検査してください。対象外にするなら警告文を契約から明示的に除く必要があり、現仕様のままでは FAIL は変わりません。

#### SPEC

- **S-4 — 共有ドライバーの戻り値が Decision 7 の公開範囲を超える。** `design.md:36–37` に列挙されていない `phase` を `packages/spirits/test/role-screen.ts:113,190–193` が返し、`managed-role-panel.test.ts:1496` などが読みます。**修正先: design。** 残すなら、ロック失敗時に内部状態と表示を照合するため `phase` も返すと明記してください。公開範囲から対象外にして取り除くなら、該当テストを `status` とバッジの観測に置き換えます。製品の挙動は変わりません。
- **S-5 — 起動条件を公開契約から外す決定と Context の結論が逆。** `design.md:7` は「だから文書と仕様は…と書く」、`:30` は「文書と仕様からは外す」としています。固定 Pi 1.6.0 の `dist/main.js:398–433` がスコープ分岐を飛ばす条件は、単に `--model` があることではなく `options.model` が解決済みであることです。**修正先: design。** Context を解決済みの明示指定・既存セッションを区別した観測だけにし、公開契約を指示する文を削ってください。起動の詳細を記録対象外にするなら、その分岐の説明を丸ごと除いても移行手順は変わりません。
- **S-6 — 後続に回した失敗注入が完了済みタスクで必須のまま。** `tasks.md:9` と `design.md:21` は対象パスを名指すとし、`design.md:52` はそれを後続へ送っています。`packages/spirits/test/managed-role-panel.test.ts:816–836` は `fail` にパスではなく時点による拒否を渡しています。W-4 のテスト強化とは別の成果物間の矛盾です。**修正先: tasks / design。** 1.3 の完了条件を実装済みの成功→失敗→reload 1 回に揃え、パス限定はこの変更の完了条件から対象外にしてください。採用後もパス限定の回帰検査は後続に残ります。

#### WARNING

| ID・場所 | 残っている問題と最小修正 |
|---|---|
| W-1 `packages/spirits/test/managed-commands.test.ts:402` | 初回の両キーは検査するが、ロック競合を観測していない。片方のロック保持中にもう片方を進め、競合を観測して解放する。対象外なら順次取得でも緑になる。 |
| W-2 `packages/spirits/test/managed-role-warning.test.ts:164`、`managed-role-panel.test.ts:1375` | 通常編集のモード・スコープ別通知は整形関数中心で、一覧に `status` への誘導がないことの直接検査もない。登録済みモデルを渡してコマンドを実行し、一覧と通知の両面を検査する。対象外なら前回の実機観測はあるが自動回帰検査は部分的。 |
| W-3 `packages/spirits/test/managed-role-status.test.ts:612,655`、`managed-role-command.test.ts:336` | reload 後の設定を注入しており、履歴は `sav` / `history` を主に否定する。実際の `SettingsManager.reload()` の値と旧ハンドル利用の拒否を使い、報告全体を比較する。対象外なら設定の再取り込みや別名の保存履歴をテスト単独では検出できない。 |
| W-4 `packages/spirits/test/managed-role-command.test.ts:149,471`、`managed-role-panel.test.ts:816` | 省略・空参照は parser、print は fake host、後続の失敗は時点で全パスを拒否。通常ハンドラーの無変更、固定ホストの無出力、`models.thinking.strong` だけの失敗を検査する。対象外ならこれらの差は手動確認に残る。 |
| W-5 `docs/spirits-managed-pi-design.md:15` | 「失われる書き込みはない」は広すぎる。基点の旧 `role-write.ts:234–236` は、project 既定や復元ロックと global が違うと、ロックを操作し直さずに転記できた。`models.role` の設定手段は残るが、現在のロックを無操作で転記する旧経路は消えた、と書く。比較を対象外にするなら断定を削除し、歴史本文はそのまま残す。 |
| W-6 `packages/spirits/test/managed-commands.test.ts:95`、`managed-role-status.test.ts:59–65` | 実ファイル向け書き込み配線が二重。`writesTo` に寄せる。対象外なら API 変更時に二箇所の更新が必要。 |

### 継ぎ目一覧

| # | 継ぎ目・場所 | Decision / 規約 | 指摘 |
|---|---|---|---|
| N-1 | テスト用ロック保持プロセス `packages/spirits/test/fixtures/settings-writer-child.ts:32` | 5・6 / 違反なし | なし |
| N-2 | Pi 公開 API を呼ぶ書き手 `packages/spirits/test/fixtures/pi-settings-writer-child.ts:21` | 6 / `ARCH-PI-BOUNDARY` | なし |
| N-3 | テスト共有画面ドライバーと型 `packages/spirits/test/role-screen.ts:38,69` | 7 / `ARCH-SRC-DEV` 違反なし | S-4 |

前回から新しい境界はなく、計画の対価が未実現のものはありません。Decision 6 の根拠は妥当です。固定ホスト `dist/core/settings-manager.js:150–174,449–471` は、既存ファイルをロック下で読みますが、ファイル不在時はロック前に書き込み内容を作って読み直しません。ロック範囲をこの変更で広げない判断に反対はありません。W-1〜W-4・W-6 の延期にも反対はありません。延期の記録と他の成果物を揃える指摘だけを別に計上しました。

### 集計と次の手順

CRITICAL **1**、SPEC **3**、WARNING **6**。判定に数えない指摘、設計判断そのものへの反対はともに 0 件。WARNING を対象外にしても FAIL / BLOCKED は変わりません。C-1 の文言を修正し、S-4〜S-6 の成果物を揃えたうえで再検証してください。