## Deep Verification Report: add-complexity-ratchet

- Verification target: eb83845c13784014eb27df52b3451c73818c2379..eb83845c13784014eb27df52b3451c73818c2379 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME、agent ディレクトリ指定を解除）
- strict validation: `openspec validate add-complexity-ratchet --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: yes)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/add-complexity-ratchet/d-verify1.md`)

### Verdict
FAIL

前回の C-1 は部分修正に留まる。C-2、S-1、W-5、W-6 は解消。前回の修正対象外だった W-1～W-4 は未解消。CRITICAL 1、WARNING 4、SPEC 0。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2735 / failure 0（170 ファイル、12423 assertions）。`bun run check` も exit 0 |
| convention check | success 10 / failure 0（すべて SHALL、全件テスト内） |
| unverified | None |
| requirements | as intended 4 / of 5 |
| scenarios | behaviour confirmed 12 / of 13, tests substantive 11 / of 13 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 5 (with Decision 5 / without 0), price unrealized 0 |
| duplication | new duplication 2 |
| tasks | completed 6 / of 6 |

前回も同一 HEAD の未コミット状態のため、前回の対象と指摘位置を変更候補として全差分を読み直し、変更外は前回結論を引き継いだ。専用設定で実測した結果は exit 0、130 ファイル、59 件、最大 54。件数・最大値の増加、下回、一致、正本不正を確認。計測不能だけは C-1 のため未達。例外は正本 169 行にあり、設計書は検査しない。専用設定、依存不変、全件テストへの接続、既存検査の維持、違反あり・なしの実 Biome 測定も確認。テスト実質確認から計測不能と例外文を除いた。既存の層・所属・REPL・spirits 層・ホスト境界・src/dev・解決・循環・重複の検査と許可表に緩和なし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 共通抽出 `extractBlocks<T>` | boundary | `packages/spirits/test/architecture/registry.ts:46` | Decision 1 | ARCH-COMPLEXITY | None |
| N-2 | 専用設定と Biome 出力解析 | boundary | `packages/spirits/test/architecture/complexity.ts:109,164` | Decision 2・3 | ARCH-COMPLEXITY | C-1 |
| N-3 | 独立した検査入口 | boundary | `packages/spirits/test/architecture/complexity.ts:197` | Decision 1・4・5 | ARCH-COMPLEXITY | None |
| N-4 | 違反あり fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-above/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |
| N-5 | 違反なし fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-clean/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |

### Findings

#### CRITICAL
- **[C-1] 未解消：警告集計が読めない場合に、警告なしとして正本と照合する**
  - Location: `packages/spirits/test/architecture/complexity.ts:109–161,202–225`
  - Evidence: 空白入り `a b.ts:1:17` の 39 点は取得でき、集計 2 件に対して解析 1 件なら計測失敗になった。一方、型注釈を除いた現行 `parseDiagnostics` をメモリ上で実行し、stderr が `unreadable diagnostic`、stdout が `Checked 1 file in 2ms. No fixes applied.` と `Found one warning.` の合成入力では、正常な警告なしと同じ `{ findings: [] }` を返した。これは実 Biome で観測した出力ではなく、Decision 3 と「想定した形で診断を読めない」シナリオの入力試験。152–153 行で警告行の不在と形式不正がともに 0 になり、未認識の stderr が残っても正本 59/54 に対し両方を 0 へ下げるよう促す。
  - Unmet condition: 正常な警告なしの出力を確認したときに限り、0 件として照合する必要がある。
  - Fix target: Implementation
  - Recommendation: 警告集計を取得できない場合、空白を除く stderr が空で、stdout が既定 reporter の正常な検査完了行だけの場合に限り 0 件とし、それ以外は計測失敗を返す（rule 2）。

前回 C-2 は解消。`packages/spirits/test/architecture/complexity.ts:212–229` の独立した二つの `if` を確認。比較部分をメモリ上で実行し、実測 1/39 に対して正本 2/38 と 0/40 の両方向で、超過の明細と他方の引き下げ指示が各 1 件返った。

#### WARNING
- **[W-1] 未解消：計測失敗テストが Biome 起動前に終わる**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:109–121`
  - Evidence: 対象なしでは `architecture/complexity.ts:165–168` で戻り、診断の読取失敗を検証しない。
  - Fix target: Implementation
  - Recommendation: 既存の違反 fixture と異なるしきい値の一時正本で、計測失敗に引き下げ指示が含まれないことを確認する（rule 2）。
- **[W-2] 未解消：下回のテストは両指標同時の低下だけ**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:81–91`
  - Evidence: 99/99 → 0/0 だけでは片方だけ下がった場合の判定漏れを検出しない。
  - Fix target: Implementation
  - Recommendation: 既存の実測 1/39 に正本 2/39 と 1/40 を与え、下がった側だけの指示を確認する（rule 2）。
- **[W-3] 未解消：一時正本に運用条件が複製され、実正本の例外文の欠落を検出しない**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:38–44,123–128`
  - Evidence: `architecture/registry.ts:79–96` は項目名だけを照合し、実正本から修正試行の条件が消えても通る。
  - Fix target: Implementation
  - Recommendation: 一時正本は規約 ID 参照に留め、実正本の例外欄で修正試行と `design.md` への理由記載の両条件を確認する（rule 2）。
- **[W-4] 未解消：正本読込と JSON エラー処理の重複**
  - Location: `packages/spirits/test/architecture/complexity.ts:66–85`、`packages/spirits/test/architecture/registry.ts:108–135`
  - Evidence: 抽出と節検査は共有するが、読込・欠落・JSON 解析失敗の処理は二重。現状の挙動差はない。
  - Fix target: Implementation
  - Recommendation: `registry.ts` で読込から JSON 解析までを共通化し、型検証は各入口に残す（rule 4）。

前回 W-5 は解消。`openspec/changes/add-complexity-ratchet/design.md:58` が件数用 0/39、最大値用 1/38、実測 1/39 に一致。W-6 も解消。`openspec/changes/add-complexity-ratchet/proposal.md:31` が正本の 3 値と専用設定の計測用上限、診断との照合を区別した。

#### SPEC
なし。前回 S-1 は解消。`packages/spirits/test/architecture/complexity.ts:15–57,164,197` で内部 6 宣言は非公開となり、前回 N-6 は消滅。公開は検査入口、規約 ID、正本型だけになった。

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: 正本と例外は Anchor 3・4・8、専用設定・診断解析・両方向の報告は 1・5・6、独立入口と抽出共有は 2・7、2 fixture は 9 に対応。製品・既存 fixture 正本・ルート設定・依存・スキルの変更なし。未追跡の `.bun/install/cache/@t@/` は前回同様 Bun のキャッシュで実装外。
- next candidate / out of scope: なし。
- Lines: 24 / 60、超過なし。

### Comparison with verify1
指定がないため省略。

### Failure Patterns
未認識の診断と正常なゼロ件の混同 | review, apply | 解析できた件数がゼロでも診断と集計が正常な無警告出力かを確認してから比較する。 | C-1
複数指標の逆方向変動時の報告漏れ | review, apply | 指標ごとの増減を独立に判定し、一方の超過が他方の引き下げ指示を消さないことを確かめる。 | C-2

### Next Steps
FAIL。C-1 の残件だけを修正し、本レポートを指定して再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change add-complexity-ratchet
深い検証の指摘のうち以下だけを修正する。記載のない修正・リファクタリング・テスト追加は行わない。intent.md は変更しない。

## Fix implementation
- [C-1] packages/spirits/test/architecture/complexity.ts:109–161: 警告集計を取得できないとき、空白を除く stderr が空で stdout が既定 reporter の正常な検査完了行だけの場合に限り 0 件を認める。それ以外は計測失敗とし、正本との比較に進めない（rule 2）。
## Not Fixing
- Next candidates: W-1, W-2, W-3, W-4
## When done
- openspec validate add-complexity-ratchet --strict、bun run check、cd packages/spirits && bun test を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~