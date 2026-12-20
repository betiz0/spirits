## Deep Verification Report: add-apply-summary

- Verification target: 19f030b53b70e33ffe045d7b9f660bf58174ac9e..19f030b53b70e33ffe045d7b9f660bf58174ac9e（未コミット変更あり）
- Test command: `HOME=/tmp/spirits-apply-reverify-6521 bash scripts/test-clean-env.sh check test`
- strict validation: `openspec validate add-apply-summary --strict` 成功
- Convention registry: `docs/architecture/convention-registry.md`（base から変更なし）
- verify1 report: なし
- Mode: 再検証（前回: `openspec/changes/add-apply-summary/d-verify1.md`、spec-driven）

### Verdict
PASS WITH WARNINGS

前回の CRITICAL 3 件はすべて解消。修正対象外だった W-1 は未解消。アーカイブ可。

### Totals
| 観点 | 結果 |
|---|---|
| strict validation | 成功 |
| テスト | 成功 2530 / 失敗 0（168 ファイル）、check 終了コード 0 |
| 規約検査 | SHALL 9 件成功 / 失敗 0 |
| 未検証 | なし |
| 要件 | 意図どおり 5 / 5 |
| シナリオ | 振る舞い確認 23 / 23、実質的なテスト 23 / 23 |
| 仕様外変更 | 振る舞い変更 0 / 変更なし 0 |
| 継ぎ目 | 追加 2（Decision あり 2 / なし 0）、対価未達 0 |
| 重複 | base 比 2 件（Decision 7 の許容分と W-1）、前回から追加なし |
| タスク | 完了 13 / 13 |
| 指摘 | CRITICAL 0 / WARNING 1 / SPEC 0 |

前回も同じ HEAD 上の未コミット変更のため、前回時点との差分だけは復元できない。main との merge-base からの差分と未追跡実装・テストを確認し、前回の対象・指摘箇所以外は前回の結論を引き継いだ。差分確定時と判定前の fingerprint は `8c351d33e4cad3214c4dbf340163d7cafb9e918dba8696628f8de818e65596f6` で一致。過去の実行ログは使っていない。

### Seams
| # | 継ぎ目 | 種類 | 場所 | 対応する Decision | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 変換モジュールと入出力型 | モジュール境界 | `packages/spirits/src/commands/apply-summary.ts:52` | 1 | ARCH-LAYER-UNKNOWN、ARCH-SPIRITS-LAYER | W-1 |
| N-2 | 表示専用 entry のデータ型 | 型境界 | `packages/spirits/src/commands/apply-summary.ts:78`、`packages/spirits/src/commands/apply-run.ts:248` | 2、3 | ARCH-PI-BOUNDARY | なし |

完了と再投入で変換を共有し、描画と変換を単独で検査できる。修正は既存の検査関数、ログ行、最終状態を利用し、新しい依存や登録機構を増やしていない。`apply-chunk.ts:165` と `verify/change-root.ts:57` の root 読取りの重複は兄弟層の制約による Decision 7 の選択。全テスト内で ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属・依存・公開面・解決・循環・重複検査が成功。規約、基数、許可表、既存の assertion の緩和なし。

### Findings

#### CRITICAL
現存なし。前回の各指摘を以下のとおり確認した。

- **[C-1] 解消：型の不正な行の除外**。`packages/spirits/src/commands/apply-log.ts:71-120,176` で kind と ts の既定値を補う前に、既知の文字列、配列、blocked の各要素、summary の全項目を検査する。`apply-summary.ts:96` でも集計前に行全体を除外する。`packages/spirits/test/spirits-apply-log.test.ts:68` の実ファイル読込みと `spirits-apply-summary.test.ts:220` 付近の混在入力で、数値 group、不正な kind・ts 等の行が残らず、一覧が valid.ts だけになることを確認した。
- **[C-2] 解消：指示行だけのログからの再生成**。`packages/spirits/src/commands/apply-run.ts:478-490,626` で追加指示の存在を変換に渡し、`apply-summary.ts:96-98` は有効行の有無を判定してから塊行に絞る。指示本文はグループやファイルに流れない。`packages/spirits/test/spirits-apply-run.test.ts:394` で不在時の新規作成、既存内容の置換、進捗 3/3、指示本文の除外、entry 1 件を確認。ログなしでは従来どおり生成しない。
- **[C-3] 解消：移動したタスクの二重掲載**。`packages/spirits/src/commands/apply-summary.ts:123-136` で履歴のラベルを最終完了かつ当該グループ所属に絞ってから、最終タスクで補完する。`packages/spirits/test/spirits-apply-summary.test.ts:124` 付近の移動ケースでは、旧グループに移動済み・未完了の両ラベルがなく、新グループに 1.1 が一度だけ載り、進捗は 1/3。

補助観測の永続 REPL の `use()` はリセット後もディスク上と異なる旧関数本体（`chunks.length === 0` で終了）を返したため、現行実装の証拠から除外した。隔離 HOME の新しい Bun プロセスで `spirits-apply-{log,run,summary}.test.ts` を再実行し、上記の回帰ケースを含む 65 件成功、失敗 0。全体件数には加算していない。

#### WARNING
- **[W-1] 未解消：確定済みのタスク対応を再構築している**
  - 場所: `packages/spirits/src/commands/apply-run.ts:375-397,484-490`、`packages/spirits/src/commands/apply-summary.ts:100-106`
  - 根拠: readChange で layout と state を確定後、変換側でも同じ Markdown と CLI 応答から対象ファイルの絞込みと readTracked を繰り返す。現在は同じ結果だが、片方だけ絞込みを変更すると完了判定に成功してもまとめを作れなくなる。前回の修正指示では対象外。
  - 修正対象: 実装
  - 推奨: readChange の layout、state と読み取った root を変換に渡し、照合を readChange に限定する（規則 4）。

#### SPEC
なし。前回もなし。

#### SUGGESTION
なし。

### Findings Not Counted
なし。

### Unverified Items
なし。

### Intent Comparison
- 追跡可能。Anchor 5 はログ全文保存・停止理由の上限維持・通常と再開の節での 320 字制限。Anchor 1・2 と In scope は共通見出し、最終状態による所属・進捗、ログの検査、パス相対化と重複除去。Anchor 3・4・6 は完了・再投入の共通処理、TUI 限定 entry、ログ不在時の通知。テストと `docs/spirits-design.md:242` はこれらの検証とタスク 4.3 に対応。次候補・範囲外の変更なし。
- 行数: 4 項目本文 26 行、60 行以内。
- delta spec の順に、塊末 5 件はハーネスと応答の分離、申告 2 形式、CLI 判定、会話での追記、全文と節の上限。完了時 3 件は通常・待機復帰・ログなし。内容 5 件は同一グループの結合、相対化、塊外完了、手動補完、不正行。表示 6 件は 1 回の entry、空項目・複数行・複数レコードの除去、非 TUI 3 モード、SessionManager の文脈投影。再投入 4 件は再生成、手動完了、初回生成、ログなし。前回未達の境界は C-1～C-3 の回帰検査で補完した。
- 書込み中は同一セッションの占有を維持し、原子作成・置換に失敗した場合は成功 entry を出さない。表示前の制御文字処理、既存ログの非改変、追加のモデル呼出しなしという前回の判断も維持する。

### Comparison with verify1
verify1 のパス指定がないため省略。指定された `d-verify1.md` は前回の深い検証として比較した。

### Failure Patterns
既定値補完前の入力検証 | review, apply | 既定値を適用する前に省略と型違いを区別し、不正なレコードが集計に混ざらないことを確認する。 | C-1
抽出後の空集合と入力不在の混同 | propose, review, apply | 有効な入力が集計対象外の種類だけの場合も、入力自体がない場合と分けて検証する。 | C-2
履歴と最終所属の不一致 | review, apply | 履歴を最終状態へ統合するときは所属変更後の旧所属と新所属をまたいで一意性を確認する。 | C-3

### Next Steps
アーカイブ可。W-1 は今回の修正対象外であり、アーカイブの前提ではない。

### Fix Instructions
修正必須項目・利用者判断項目なし。W-1 は今回修正しない。