## Deep Verification Report: add-complexity-ratchet

- Verification target: eb83845c13784014eb27df52b3451c73818c2379..eb83845c13784014eb27df52b3451c73818c2379 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（`HOME=/tmp/tmp.VRyTw1Cd6K bash scripts/test-clean-env.sh test` 経由）
- strict validation: `openspec validate add-complexity-ratchet --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: yes)
- verify1 report: None
- Mode: normal

### Verdict
FAIL

全件テストは成功したが、読めない診断を集計から落とす経路と、件数・最大値が逆方向に変動した際の報告漏れがある。CRITICAL 2、SPEC 1（decided）、WARNING 6。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2735 / failure 0（170 ファイル、12423 assertions、複雑度 8 件を含む）。`bun run check` も exit 0 |
| convention check | success 10 / failure 0（全て SHALL、全件テスト内） |
| unverified | None |
| requirements | as intended 4 / of 5 |
| scenarios | behaviour confirmed 11 / of 13, tests substantive 11 / of 13 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 6 (with Decision 5 / without 1), price unrealized 1 |
| duplication | new duplication 2 |
| tasks | completed 6 / of 6 |

専用設定による実測は exit 0、130 ファイル、59 件、最大 54。正本と一致した。シナリオは記載順に、件数超過・最大値超過・一致・正本不正は実装とテストを確認。下回は C-2、計測失敗は C-1 のため振る舞いを未達とした。例外条件は正本 169 行で確認したが、テストは項目名しか検証しない。専用設定・依存不変・全件テストへの接続・既存検査維持は実行結果と差分で確認した。両 fixture は実 Biome を通り 1/39 と 0/0 を検査する。テスト実質確認からは計測失敗と例外条件を除いた。

既存の ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は従来の依存・所属・ホスト境界・循環・重複検査を維持。新設 ARCH-COMPLEXITY は独立して実行された。既存の許可表・除外・基数・テストの緩和なし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | `extractBlocks<T>` の共有 | boundary | `packages/spirits/test/architecture/registry.ts:46` | Decision 1 | ARCH-COMPLEXITY | None |
| N-2 | 専用設定と既設 Biome の呼び出し | boundary | `packages/spirits/test/architecture/complexity.ts:155` | Decision 2・3 | ARCH-COMPLEXITY | C-1 |
| N-3 | 独立した検査モジュールとテスト入口 | boundary | `packages/spirits/test/architecture/complexity.ts:180` | Decision 1・4・5 | ARCH-COMPLEXITY | C-2 |
| N-4 | 違反あり fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-above/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |
| N-5 | 違反なし fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-clean/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |
| N-6 | 内部計測関数と結果型の外部公開 | abstract type | `packages/spirits/test/architecture/complexity.ts:37–57,147` | None | ARCH-COMPLEXITY | S-1 |

### Findings

#### CRITICAL
- **[C-1] 読めなかった診断を正常な測定から区別できない**
  - Location: `packages/spirits/test/architecture/complexity.ts:20,107–143,172`
  - Evidence: `DIAGNOSTIC_LINE` はパスに `\S+` を要求する。例えば `packages/spirits/src/a b.ts:1:17 lint/complexity/noExcessiveCognitiveComplexity` は一致せず、`pending` がないため直後の `Excessive complexity of 39 detected (max: 15).` も捨てる。終了 0 なら stdout の警告数を使わず成功を返す。既存 59 件に未認識の 1 件を加えても 59 件のまま通り、全件未認識なら 0 件への引き下げを促す。これは解析経路の静的追跡であり、実測時の通常出力は `Found 59 warnings.` だった。stdin への補助試行は `stdin` エラーで、空白パスの実地再現には使用していない。
  - Unmet condition: 「Biome が計測を完了できないとき」のシナリオと Decision 3 が求める、全診断を読めた場合に限って正本と照合する条件がない。
  - Fix target: Implementation
  - Recommendation: 空白を含むパスも行・列の区切りまで読み、既定 reporter の集計と解析件数を照合する。集計が読めない、件数不一致、対応しない詳細行などは計測失敗にし、正常な警告なしの場合だけ 0 件を認める（rule 2）。
- **[C-2] 超過と下回が同時に起きると引き下げ指示が消える**
  - Location: `packages/spirits/test/architecture/complexity.ts:195–210`
  - Evidence: 正本 59/54 に対し 58/55 なら最大値超過で最初の `if` に入り、`else if` の件数を 58 に下げる指示が出ない。60/40 では最大値の引き下げが消える。現在値の表示だけでは「該当する値を下げるよう報告」を満たさない。
  - Unmet condition: 各指標の下回判定が他方の超過の有無から独立していない。
  - Fix target: Implementation
  - Recommendation: 下回の `else if` を独立した `if` にし、混在時には超過の全件明細と下回の該当値の引き下げ指示を両方返す（rule 1）。

#### WARNING
- **[W-1] 計測失敗テストが Biome 起動前に終わる**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:109–121`
  - Evidence: 存在しない対象は `complexity.ts:149–151` で戻る。非ゼロ終了と診断解析失敗のどちらも通らない。
  - Fix target: Implementation
  - Recommendation: 既存の違反 fixture にしきい値の異なる一時正本を渡し、診断不一致では引き下げ指示なしの計測失敗となることを確認する（rule 2）。
- **[W-2] 下回テストが両指標同時の低下だけを扱う**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:81–91`
  - Evidence: 99/99 → 0/0 だけなので下回条件を論理積に変えても通る。
  - Fix target: Implementation
  - Recommendation: 同じ違反 fixture の 1/39 に対して正本 2/39、1/40 の場合に該当指標だけを下げる指示を検証する（rule 2）。
- **[W-3] 一時正本が運用条件を複製し、本物の条件の欠落を検出しない**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:38–44,123–128`
  - Evidence: 一時正本は例外文を独自に持ち、`architecture/registry.ts:79–96` は「例外」という項目名しか見ない。正本から「1 回直しても収まらず」を消しても成功する。
  - Fix target: Implementation
  - Recommendation: 一時正本の項目値は規約 ID の参照に留め、実正本の例外欄で修正試行と `design.md` への理由記載の両条件を確認する。個々の変更の設計書は検査しない（rule 2）。
- **[W-4] 正本読み出し・欠落・JSON エラー処理が二重化している**
  - Location: `packages/spirits/test/architecture/complexity.ts:65–84`、`packages/spirits/test/architecture/registry.ts:108–134`
  - Evidence: ブロック抽出と節検査は共通だが、ファイル読込、欠落、解析失敗のメッセージを別々に構成している。現在の挙動差はない。
  - Fix target: Implementation
  - Recommendation: 既存の `registry.ts` で両入口に共通する読み出しから JSON 解析までをまとめ、値の型検証だけを各入口に残す（rule 4）。
- **[W-5] Decision 6 の超過テストの期待値が古い**
  - Location: `openspec/changes/add-complexity-ratchet/design.md:58`
  - Evidence: 記載は 0/0 だが、`complexity-ratchet.test.ts:57,70` の正本は件数用 0/39、最大値用 1/38。実装の方が各判定を独立に検証できる。
  - Fix target: Documents only
  - Recommendation: 超過時は件数と最大値を分け、上記の各正本と実測 1/39 を比較すると記載する（rule 4）。
- **[W-6] しきい値の設定箇所に関する説明が実装と異なる**
  - Location: `openspec/changes/add-complexity-ratchet/proposal.md:31`
  - Evidence: 3 値を 1 か所に置くとあるが、Decision 2 と `packages/spirits/test/architecture/biome-complexity.json:11` は計測用の 15 も固定し、診断の上限と正本を照合する。
  - Fix target: Documents only
  - Recommendation: 正本に 3 値、専用設定に計測用のしきい値を持ち、診断の上限を正本と照合すると明記する（rule 2）。

#### SPEC
- **[S-1] 設計した検査入口とは別に内部計測 API が公開されている**
  - Location: `packages/spirits/test/architecture/complexity.ts:16,37–57,147`
  - Evidence: N-6。Decision 5 の入口を使う外部テストの import は `checkComplexityRatchet`、`COMPLEXITY_RULE_ID`、`ComplexityRegistry` のみ。`measureComplexity`、`COMPLEXITY_TARGET`、`ComplexityFinding`、`ComplexityLoad`、`ComplexityMeasurement`、`ComplexityReport` の公開には利用者も Decision もない。
  - Fix target: Implementation
  - Recommendation: 列挙した内部専用の 6 宣言から `export` だけを外し、検査入口と実装を維持する（rule 4）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: 正本追加は Anchor 3・4・8、専用設定と計測・比較は 1・5・6、共有抽出と独立入口は 2・7、二つの fixture とテストは 9 および完了条件に対応。ルート設定・依存・既存 fixture・製品・スキルは無変更。未追跡の `.bun/install/cache/@t@/` は Bun のバイナリキャッシュで、検査に組み込まれる差分ではない。
- next candidate / out of scope: なし。
- Lines: 24 / 60、超過なし。

### Comparison with verify1
引数でレポートの指定がないため比較を省略。判定には使用していない。

### Next Steps
FAIL。以下の対象だけを apply で修正し、本レポートを前回レポートに指定して再検証する。現状では archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change add-complexity-ratchet
深い検証の指摘のうち以下だけを修正する。記載のない修正・リファクタリング・テスト追加は行わない。intent.md は変更しない。

## Decisions
- [S-1] packages/spirits/test/architecture/complexity.ts:16,37–57,147: 設計にない内部公開をなくす。COMPLEXITY_TARGET、measureComplexity、ComplexityFinding、ComplexityLoad、ComplexityMeasurement、ComplexityReport の export だけを外す（rule 4）。
## Fix implementation
- [C-1] packages/spirits/test/architecture/complexity.ts:20,107–143,172: 全診断の読取成功を確認してから照合する。空白を含むパスも行・列まで読み、既定 reporter の集計と解析件数を照合し、集計不能・件数不一致・対応しない詳細行は計測失敗にする。正常な警告なしの場合だけ 0 件を認める（rule 2）。
- [C-2] packages/spirits/test/architecture/complexity.ts:203: 下回の else if を独立した if にし、逆方向の変動でも超過の全件明細と下回の該当値の引き下げ指示を両方返す（rule 1）。
## Fix documents
- [W-5] openspec/changes/add-complexity-ratchet/design.md:58: 超過の正本 0/0 を、件数用 0/39・最大値用 1/38 と実測 1/39 の比較に訂正する。
- [W-6] openspec/changes/add-complexity-ratchet/proposal.md:31: 正本が 3 値を持ち、専用設定にも計測用しきい値があり、診断の上限を正本と照合すると訂正する。
## Not Fixing
- Next candidates: W-1, W-2, W-3, W-4
## When done
- openspec validate add-complexity-ratchet --strict、bun run check、cd packages/spirits && bun test を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~