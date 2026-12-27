## Deep Verification Report: add-complexity-ratchet

- Verification target: eb83845c13784014eb27df52b3451c73818c2379..eb83845c13784014eb27df52b3451c73818c2379 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME で `bash scripts/test-clean-env.sh check test` 経由）
- strict validation: `openspec validate add-complexity-ratchet --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: yes)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/add-complexity-ratchet/d-verify2.md`)

### Verdict
PASS WITH WARNINGS

前回の C-1 は解消。前回の修正対象外だった W-1～W-4 は未解消。CRITICAL 0、SPEC 0、WARNING 4、未検証 0。archive 可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2735 / failure 0（170 ファイル、12423 assertions）。`bun run check` も exit 0 |
| convention check | success 10 / failure 0（すべて SHALL、全件テスト内） |
| unverified | None |
| requirements | as intended 5 / of 5 |
| scenarios | behaviour confirmed 13 / of 13, tests substantive 11 / of 13 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 5 (with Decision 5 / without 0), price unrealized 0 |
| duplication | new duplication 2 |
| tasks | completed 6 / of 6 |

前回も同じ HEAD の未コミット状態で、コミット差分だけでは修正箇所を分離できない。全差分と未追跡の実装を再読し、前回の対象・指摘位置を変更候補として、変更外の結論は引き継いだ。正本の 15・59・54 と実測の一致、件数・最大値それぞれの超過、下回、正本不正、計測失敗、例外記載、専用設定と依存不変、全件テストへの接続と既存検査の維持、両 fixture の結果を確認した。計測失敗と例外記載は今回の直接確認とリポジトリのテストを区別し、後者の実質確認から除いた。既存 9 規約の検査、許可表、基数、テストの緩和はない。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 共通抽出 `extractBlocks<T>` | boundary | `packages/spirits/test/architecture/registry.ts:46` | Decision 1 | ARCH-COMPLEXITY | None |
| N-2 | 専用設定と Biome 出力解析 | boundary | `packages/spirits/test/architecture/complexity.ts:109,171` | Decision 2・3 | ARCH-COMPLEXITY | None |
| N-3 | 独立した検査入口 | boundary | `packages/spirits/test/architecture/complexity.ts:204` | Decision 1・4・5 | ARCH-COMPLEXITY | None |
| N-4 | 違反あり fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-above/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |
| N-5 | 違反なし fixture | boundary | `packages/spirits/test/fixtures/architecture/complexity-clean/packages/spirits/src/complex.ts:1` | Decision 6 | ARCH-COMPLEXITY | None |

### Findings

#### CRITICAL
なし。

前回 C-1 は解消。`packages/spirits/test/architecture/complexity.ts:23,148–167,209–212` で、警告集計がない場合は完了行が 1 行だけあり、stderr が空白のみでなければ正常扱いしない。現行 `parseDiagnostics` から型注釈を除いてメモリ上で合成入力 9 件を実行した。

- 前回の `unreadable diagnostic` と `Found one warning.` の組合せ、または不正な集計行だけでも `Biome did not report the expected summary`。完了行の欠落・重複も同じエラー。
- 完了行だけでも stderr に未知の診断があれば `Biome reported unexpected diagnostics without a warning count`。呼び出し側は計測エラーを返し、正本の引き下げ判定に進まない。
- 正常な `2ms` と `1847µs` の完了行は空または空白のみの stderr で 0 件。空白入りパスの 39 点は集計 1 件なら成功、2 件なら件数不一致で失敗した。

#### WARNING
- **[W-1] 未解消：計測失敗テストは Biome 起動前に終了する**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:109–121`
  - Evidence: 対象ディレクトリがないため `architecture/complexity.ts:172–175` で戻り、診断解析の失敗経路は通らない。
  - Fix target: Implementation
  - Recommendation: 既存の違反 fixture にしきい値が異なる一時正本を渡し、計測失敗時に引き下げ指示が出ないことを確認する（rule 2）。
- **[W-2] 未解消：下回テストは両指標が同時に低下する場合だけ**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:81–91`
  - Evidence: 99/99 → 0/0 の検証だけでは片方だけの低下を見逃す実装でも通る。
  - Fix target: Implementation
  - Recommendation: 実測 1/39 の fixture に正本 2/39 と 1/40 を与え、低下した側だけの指示を確認する（rule 2）。
- **[W-3] 未解消：一時正本に例外条件を複製し、実正本の条件欠落を検出しない**
  - Location: `packages/spirits/test/complexity-ratchet.test.ts:38–44,123–128`、`packages/spirits/test/architecture/registry.ts:79–96`
  - Evidence: 実正本の 169 行には両条件があるが、検査は項目名しか確認しない。一時正本の例外文は実正本から独立している。
  - Fix target: Implementation
  - Recommendation: 一時正本の項目値は規約 ID 参照に留め、実正本の例外欄に修正試行と `design.md` への理由記載の両条件があることを確認する（rule 2）。
- **[W-4] 未解消：正本読込と JSON エラー処理の重複**
  - Location: `packages/spirits/test/architecture/complexity.ts:66–85`、`packages/spirits/test/architecture/registry.ts:108–135`
  - Evidence: ブロック抽出と節検査は共有しているが、ファイル読込、欠落、JSON 解析失敗の処理は二重である。現状の挙動差はない。
  - Fix target: Implementation
  - Recommendation: `registry.ts` で読込から JSON 解析までを共通化し、型検証は各入口に残す（rule 4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: 正本・例外は Anchor 3・4・8、専用設定・集計解析・比較は 1・5・6、抽出共有・独立入口は 2・7、両 fixture は 9 に対応。今回の C-1 修正は計測不能時の誤った引き下げを防ぐもので、Decision 3 とタスク 2.1 に対応する。
- next candidate / out of scope: なし。製品、既存 fixture 正本、ルート設定、依存、同梱スキルは無変更。`openspec/failure-patterns.md` は検証記録、`.bun/` はローカルキャッシュで、検査の挙動変更ではない。
- Lines: 24 / 60、超過なし。

### Comparison with verify1
指定がないため省略。

### Failure Patterns
未認識の診断と正常なゼロ件の混同 | review, apply | 警告集計がないときは正常な完了行だけがあり診断出力が空であることを確認してからゼロ件と判定する。 | C-1

### Next Steps
archive 可。残る 4 件は実装に関する WARNING であり、必須修正ではない。

### Fix Instructions
修正必須項目・ユーザー判断項目ともになし。貼り付け用の修正指示は作成しない。