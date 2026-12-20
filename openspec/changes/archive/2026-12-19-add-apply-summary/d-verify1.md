## Deep Verification Report: add-apply-summary

- Verification target: 19f030b53b70e33ffe045d7b9f660bf58174ac9e..19f030b53b70e33ffe045d7b9f660bf58174ac9e (未コミット変更あり。main との merge-base、追跡差分と未追跡ファイルを含む)
- Test command: `HOME=/tmp/spirits-check-add-apply-summary bash scripts/test-clean-env.sh check test`
- strict validation: `openspec validate add-apply-summary --strict` 成功
- Convention registry: `docs/architecture/convention-registry.md`（base から変更なし）
- verify1 report: なし（引数での指定なし）
- Mode: 通常検証（spec-driven）

### Verdict
FAIL

### Totals
| 観点 | 結果 |
|---|---|
| strict validation | 成功 |
| test | 成功 2527 / 失敗 0、168 ファイル。check も終了コード 0 |
| convention check | SHALL 9 件成功 / 失敗 0 |
| 未検証 | なし |
| 要件 | 意図どおり 3 / 5 |
| シナリオ | 振る舞い確認 20 / 23、実質的なテスト 23 / 23（代表入力。下記の境界は未捕捉） |
| 仕様外変更 | 振る舞い変更 0 / 変更なし 0 |
| 継ぎ目 | 追加 2（Decision あり 2 / なし 0）、対価未達 0 |
| 重複 | 新規 2 件（うち 1 件は Decision 7 で明示的に許容） |
| タスク | 完了 13 / 13 |
| 指摘 | CRITICAL 3 / WARNING 1 / SPEC 0 |

### Seams
| # | 継ぎ目 | 種類 | 場所 | 対応する Decision | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | まとめの変換モジュールと入出力型 ApplySummaryInput / ApplySummary | モジュール境界 | `packages/spirits/src/commands/apply-summary.ts:52` | 1 | ARCH-LAYER-UNKNOWN、ARCH-SPIRITS-LAYER | W-1 |
| N-2 | ApplySummaryTranscriptData と表示用 entry の契約 | 型境界 | `packages/spirits/src/commands/apply-summary.ts:78`、`packages/spirits/src/commands/apply-run.ts:248` | 2、3 | ARCH-PI-BOUNDARY | なし |

2 経路が同じ変換を使い、変換と描画を単独で検査できる。データ型は実装を切り替える抽象ではない。レンダラ登録は既存 API の利用、`rewriteFailpoint` は 5.1 で指定した既存の原子書込みテスト用引数の受け渡しであり、新しい登録機構ではない。外部依存、ホスト改変、層追加なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は全て全テスト内の AST・所属・公開面・解決・循環・重複検査で確認。基数・例外・検査コードの変更なし。`apply-chunk.ts:165` の root.path の読取りは `verify/change-root.ts:57` と重なるが、後者だけが旧形式の文字列 root も扱い、兄弟層への依存を避ける判断は Decision 7 にある。

### Findings

#### CRITICAL
- **[C-1] 型が不正なグループの行から変更ファイルが混入する**
  - 場所: `packages/spirits/src/commands/apply-log.ts:89,151`、`packages/spirits/src/commands/apply-summary.ts:96,140`、`openspec/changes/add-apply-summary/specs/spirits-apply/spec.md:89`
  - 根拠: `group: 42, files: ["bad.ts"]` と `group: "2", files: ["ok.ts"]` を実際の buildApplySummary に渡すと両ファイルが載った。数値の group はグループ検索では一致しないのに一覧と件数には入る。読込み側も同じ検査で通し、さらに不正な kind や ts は検査前に既定値へ変える。テスト `spirits-apply-summary.test.ts:180` の 4 フィールド以外が抜けている。
  - 未充足条件: 型の不正な行は出力の一部だけでなく行全体を無視しなければならない。
  - 修正対象: 実装
  - 推奨: 既存の行検査で、既定値を補う前の JSON について group を含む既知フィールドの存在時の型を検査し、不正な行を集計前に除く。省略と型違いを区別する（規則 2、Decision 9）。

- **[C-2] 追加指示だけが記録された完了済み change では再生成されない**
  - 場所: `packages/spirits/src/commands/apply-run.ts:478,620,661`、`packages/spirits/src/commands/apply-summary.ts:96`、`openspec/changes/add-apply-summary/specs/spirits-apply/spec.md:139,151`
  - 根拠: 追加指示の行は最初の送出前に書く。送出が始まらず、利用者が手で全チェックして再投入すると、有効な進行ログと最終 CLI 状態がある。ところが readApplyLog は指示を chunks と別に返し、chunks.length が 0 で終了する。変換単体も指示行だけなら undefined を返すことを実測した。既存ファイルは古いまま、不在なら作成されず、TUI にも出ない。再投入テストの seedCompletedLog は必ず塊行を作る。
  - 未充足条件: 有効な進行ログがある再投入で、塊行が無いことをログ不在と同一視してはならない。
  - 修正対象: 実装
  - 推奨: 有効な指示行の有無もログの存在判定に含め、指示行だけなら最終 CLI の完了タスクを使い、見出し本文と変更ファイルが空のまとめを同じ経路で書く。指示本文は出力に含めない（規則 1、Anchor 4・6）。

- **[C-3] グループを移動した完了タスクが二重に掲載される**
  - 場所: `packages/spirits/src/commands/apply-summary.ts:122-134`、`openspec/changes/add-apply-summary/specs/spirits-apply/spec.md:63,83`
  - 根拠: グループ 1 の過去行に `doneInChunk: ["1.1"]` を残し、最終 tasks.md では同じラベルをグループ 2 に移して完了させた。実際の buildApplySummary は `Progress: 1/1` に対し、両グループに `Completed tasks: 1.1` を出した。各グループの Set に過去行を無条件で入れた後、最終状態からもう一度補うため。実行途中の所属変更は design の Risks に明記されている。
  - 未充足条件: 最終状態の完了ラベルはまとめ全体で一度だけ、所属グループに載らなければならない。
  - 修正対象: 実装
  - 推奨: 過去の doneInChunk を Set に入れるときに、最終 state.tasks で完了かつ state.groupOf が当該グループのラベルだけを行順に採用し、残りを現行どおり最終状態から補う（規則 2、Decision 5）。

#### WARNING
- **[W-1] 確定済みのタスク対応をまとめ側で再構築している**
  - 場所: `packages/spirits/src/commands/apply-run.ts:375-397,480`、`packages/spirits/src/commands/apply-summary.ts:99-105`
  - 根拠: readChange が layout、対象ファイルの絞込み、readTracked の結果を保持しているのに、同じ Markdown と JSON も保持して変換側で再度同じ照合を行う。今は同じ入力なので差異はないが、対象ファイルの判定を片方だけ変えると完了を選べてもまとめが undefined になり得る。ARCH-DUP の同一本体検査とは別の処理の重複。
  - 修正対象: 実装
  - 推奨: 既存の layout と state および読み取った root を変換に渡し、照合を readChange に限定する（規則 4）。

#### SPEC
なし。

#### SUGGESTION
なし。

### Findings Not Counted
なし。

### Unverified Items
なし。過去の実行ログは使っていない。差分確定時と判定前の fingerprint はともに `eae70cdb8fabed6ac076be7f86ad2e82c15a766363ab32a63eae2e37e55d9066`。

### Intent Comparison
- 追跡可能: Anchor 5 は apply-log の全文保存・停止理由上限と apply-run の節用 capItem。Anchor 1・2 は apply-chunk の root、constants の共通見出し、apply-summary のファイル変換。Anchor 3・4・6 は advance/start の共通出力、TUI 限定 entry、ログなし通知。テストと `docs/spirits-design.md:242` は各経路とタスク 4.3 に対応。doneOutside の問いは Decision 5 で決定済み。次候補・範囲外の振る舞いなし。
- 行数: 4 項目の本文 26 行。60 行以内。
- シナリオ照合（行番号は delta spec）: 9–31 の 5 件は成功ツール結果、2 種の申告、CLI 判定、待機復帰と複数応答、通常・再開の 4 項目上限を log/run テストで確認。43–55 の 3 件は最終行追記後の生成、待機復帰、ログ不在時の通知を run/command テストで確認。65–89 は 4 見出しの結合・内外パス・塊外完了を確認し、83 と 89 は C-3、C-1。99–129 の 6 件は entry 1 件、空・複数行・複数レコードの除外、非 TUI 3 モード、実 SessionManager の投影で確認。固定ホストの agent-session.js:2940 と interactive-mode.js:2966 で entry_appended から custom 描画に進む。139–157 は通常再生成、手動補完、初回作成、ログ不在を検査。139 の既存ファイルと 151 の初回作成に共通する指示行のみの境界は C-2（集計では再投入の共通条件を 139 で 1 件計上）。
- 書込みは同一セッションの占有中に既存の原子作成・置換を使用し、失敗時に成功 entry を出さない。`spirits-apply-run.test.ts:433` は一時ファイル書込みを失敗させ元の内容と entry 数を確認。表示は制御文字を無害化し、ログの再書込み、追加のモデル呼出し、依存更新はない。テストの削除・緩和やガード除外なし。

### Comparison with verify1
パス指定がないため比較を省略。未追跡の verify1.md は根拠にしていない。

### Next Steps
アーカイブ不可。以下だけを apply で修正し、このレポートを前回結果として再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change add-apply-summary
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加はしない。intent.md は変更しない。

## 実装修正
- [C-1] packages/spirits/src/commands/apply-log.ts:89,151、apply-summary.ts:96: 既定値を補う前に既知のログフィールドの存在時の型を検証し、不正な行全体を除外する。group: 42 の行のファイルが有効行の一覧・件数に混入しないことを確認する（規則 2）。
- [C-2] packages/spirits/src/commands/apply-run.ts:478、apply-summary.ts:96: 有効な追加指示行だけのログを不在扱いせず、最終 CLI 状態からまとめを作成・再生成する。指示本文を出さず、ログなしでは通知だけを維持する。指示行のみでの再投入を確認する（規則 1）。
- [C-3] packages/spirits/src/commands/apply-summary.ts:122: doneInChunk は最終状態で完了かつ当該グループ所属のラベルに絞ってから補完する。グループ移動後のラベルが最終所属にだけ 1 回載ることを確認する（規則 2）。

## 修正しないもの
- 次候補: W-1

## 完了時
- openspec validate add-apply-summary --strict と隔離 HOME で bash scripts/test-clean-env.sh check test を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~