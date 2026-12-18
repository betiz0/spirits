## Deep Verification Report: add-output-language

- 検証対象: 8fdf63e1c3803f2e1785029bf7c6bbf92a807d15..8fdf63e1c3803f2e1785029bf7c6bbf92a807d15（未コミット変更: あり、main 基点、追跡差分39ファイルと未追跡の変更成果物）
- テストコマンド: `HOME=/tmp/tmp.MCy4efTjAC bash scripts/test-clean-env.sh`（check、test、install、tmux-verify）
- strict 検証: `openspec validate add-output-language --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし、git show と全文一致）
- verify1 レポート: なし（独立した軽量検証の指定なし）
- モード: 再検証（前回レポート: `openspec/changes/add-output-language/verify1.md`。本文が深い検証・通常モードと明記）

### 判定
FAIL

前回 W-1 は未解消。前回は優先順位の記述だけを問題にしたが、同じ事前収集手順で CLI 指示を取得できない場合に E・F を除外する明示的な指示がある。指定シナリオを満たさないため今回 C-1 とする。コードの悪化ではなく、前回指摘の影響評価の訂正である。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 成功 2405 / 失敗 0（160ファイル、10882 assertions）、install 132 / 0、tmux-verify 185 / 0。全体 exit 0、ログ補完なし |
| 規約検査 | SHALL 9 ID 成功 / 失敗 0。全テストに含む。Biome・両 tsc も成功 |
| 未検証 | なし |
| 要件 | 意図どおり 45 / 全 46（前回結果から1件訂正） |
| シナリオ | 挙動を確認 179 / 全 180、テストが実質的 63 / 全 180（前回集計を継承。本文実装117件中1件不一致） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 0 件（Decision あり 0 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件 |
| タスク | チェック完了 21 / 全 21。3.3 の実装は存在するが C-1 が残る |

前回も未コミットのため、HEAD 間の差分から前回の作業ツリーは復元できない。前回記載は38ファイル、今回は39ファイルで、件数だけから追加ファイルは特定できない。前回の具体的な指摘箇所と対応する事前収集3を再確認し、他の箇所の結論は引き継いだ。今回の全テスト、strict、規約検査は新規実行。規約・許可表・依存定義の差分、skip/only の追加はない。MODIFIED 35件の要件名は本仕様と一致し、既存のシナリオ見出し150件を保持している。

### 継ぎ目一覧
なし。D4・D5 は既存設定とプロンプト節、D9 は既存の読み取りコマンドの使用。新しい実装選択機構・外部依存はない。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は全テストで検査した。

### 指摘

#### CRITICAL
- **[C-1] 前回 W-1 未解消：CLI 指示の取得成否どちらでも静的観点の指定が A〜D に狭まる**
  - 場所: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:103-108`、同 `:228-277,378,387-388`。`openspec/changes/add-output-language/specs/sprt-opsx-review-change/spec.md:261-279`、design D9、tasks 3.3。
  - 根拠: 107行は追加適用と CLI 優先を `A to D` に限定し、108行は指示を取得できなかった成果物を `with A to D only` で審査するよう命じる。例えば design の指示だけ取得できず、新設する継ぎ目に判断記録がない場合、この指示に従うと F2 の確認を省く。378行の「指摘がなかった観点」の列挙は、審査から明示的に除いた観点を復活させない。未取得の記録先は正しい。実機では proposal・specs・design・tasks の `openspec instructions` がすべて exit 0、instruction は順に3017・6765・1709・2803文字、rules は4・4・4・2件。取得失敗時の不一致は、失敗を実測したという意味ではなく、モデルが実行する明文とシナリオ「取得できない成果物は静的観点だけで審査する」の比較による。
  - 満たされていない条件: 静的観点の対象は取得成否を問わず A1〜F6 全体であり、取得時は競合する CLI 指示を優先し、未取得時はその静的観点だけで審査する必要がある。
  - 修正先: 実装（同梱スキル本文）
  - 推奨: 事前収集3の107・108行の `A to D` をともに `A1 to F6` に置換し、既存の優先順と未取得の記録指示を維持する（規則2、D9）。

#### WARNING
なし。前回 W-1 は C-1 に集約した。

#### SPEC
なし。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。

### 未検証の項目
なし。

### 意図からの照合
- 辿れる: 設定・節は Anchor 4〜5、翻訳・英語の機械語彙・見本は2〜3・6〜7、CLI 追従は10。C-1 は Anchor 10 の実装内の不一致。README と検査は完了条件に対応する。
- 次の候補・範囲外: なし。対象外の結論は前回から継承。
- 行数: 10 + 17 + 7 + 2 = 36 行、上限60行以内。

### verify1 との突き合わせ
独立した軽量検証レポートの指定がないため省略。指定ファイルは前回の深い検証として使用。前回 CRITICAL・SPEC はなし、WARNING 1件は未解消。前回は107行と一覧表示を根拠に WARNING としたが、同じ指摘の条件を108行の未取得分岐まで追うと明示的な除外があるため C-1 とした。

### 失敗の型
なし

### 次の手順
archive 不可。C-1 だけを apply で修正し、このレポートを指定して再検証する。

### 修正指示
~~~text
/skill:openspec-apply-change add-output-language
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 実装を直す
- [C-1] `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:107-108`：CLI 指示の取得時・未取得時とも静的観点の範囲が A〜D に限定されている。事前収集3の両方の `A to D` を `A1 to F6` に置換し、CLI 優先と未取得の記録指示は維持する（規則2、D9）。
## 完了したら
- `openspec validate add-output-language --strict` と隔離 HOME で `bash scripts/test-clean-env.sh` を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~