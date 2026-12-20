## Deep Verification Report: reinforce-output-language

- Verification target: 50b051d8bf094042d3b8f52e0fea5a3fa2faebae..50b051d8bf094042d3b8f52e0fea5a3fa2faebae (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.IuCy0jxe7T bash scripts/test-clean-env.sh check test`
- strict validation: `openspec validate reinforce-output-language --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/reinforce-output-language/d-verify1.md`)

### Verdict
PASS WITH WARNINGS

前回の登録中断 C-1 と設計の誤記 W-2 は解消した。前回の修正対象外だった W-1 は未解消。実装の不具合ではなく、無通知を保証するテストの不足であり、archive を妨げない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2537 / failure 0（168 ファイル、11334 assertions、check も終了コード 0） |
| convention check | success 9 / failure 0（規約 ID 単位） |
| unverified | None |
| requirements | as intended 4 / of 4 |
| scenarios | behaviour confirmed 19 / of 19, tests substantive 18 / of 19 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 0 |
| tasks | completed 7 / of 7 |

前回も未コミットで HEAD が同一のため、前回時点との差分だけを Git から復元できない。現行の全差分と未追跡の成果物を確認し、前回の対象・指摘位置を再判定の基準とした。変更のない部分は前回の結論を引き継いだ。今回の検証前後の作業ツリー指紋は `5b93968d3589dd33bef33c52fe8c2402ca08576fe00aa22573769de531249be5` で一致。過去の実行ログは使用していない。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 言語設定時の `context_with_system` 購読 | extension point | `packages/spirits/src/harness/install.ts:184` | D4 | ARCH-PI-BOUNDARY, ARCH-SPIRITS-LAYER | None |

Pi の `dist/core/extensions/runner.js:1021–1079` は複製に `context` の処理と system の復元を適用してから N-1 を呼ぶ。初回・ツール継続で同じ処理を使い、履歴に書き込まない。今回の修正は既存の例外処理の範囲を広げただけで、新しい購読・依存・層は増えていない。

`architecture-conventions.test.ts` で SHALL の ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP を検査。規約・許可表・検査の変更なし。言語名の解決は節と再掲で共通、循環の許可と重複の基数はともに 0。

### Findings

#### CRITICAL
None

- **[C-1] resolved** — `packages/spirits/src/config.ts:699–710` の `try` は `Intl.Locale` だけでなく、英語名・現地語名の取得と結合まで含む。`ja-JP-u-ca-japanese` と `en-US-x-test` は今も `Intl.DisplayNames.of` 単体では `argument is not a language id` になる。旧モジュールを保持していた REPL のキャッシュを破棄し、現行ソースを読み直して `registerContinualHarness` を実行した。両方とも登録が完了し、`before_agent_start` の節の先頭と `context_with_system` の toolResult 末尾にそれぞれ元のタグが入った。元配列は長さ 1 のまま。`ja-a` の正規化例外、`ryu_JP` の英語名なしも原文になり、`ja_JP` の二言語併記と `en_GB` の同名集約も維持された。

#### WARNING
- **[W-1] unresolved — 不正値の無通知をテストしていない**
  - Location: `packages/spirits/test/extension-degradation.test.ts:759–776`, `packages/spirits/test/config.test.ts:223–239`
  - Evidence: 通知の検査対象はすべて有効な文字列。設定なしのケースは節だけを、不正値の単体テストは戻り値だけを検査する。実装は空白・数値・真偽値・配列を無通知で未設定にし、直接実行でも節・再掲ともになかった。前回の Not Fixing に指定されたテスト不足だけが残る。
  - Fix target: Implementation
  - Recommendation: 既存の未設定の結合テストに空白だけの設定値を含め、節がなく出力言語の通知もないことを同時に検査する（rule 2）。

- **[W-2] resolved** — `openspec/changes/reinforce-output-language/design.md:41` は `LOCALE_TAG_PATTERN` を名前の解決にだけ使うと明記した。`packages/spirits/src/config.ts:684–688,699–700` の受理と名前解決の分離、D1、Anchor 1–2 と一致する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: `config.ts`・`constants.ts`・`config.test.ts` は Anchor 1–2 と task 1.1。`harness/install.ts`・`harness-install.test.ts` は Anchor 2–5 と tasks 1.2、2.2。`host/fake-pi.ts`・`extension-degradation.test.ts` は tasks 2.1、2.3 と非保存・境界維持の完了条件。`packages/spirits/README.md:291` は In scope と task 3.1。task 3.2 は今回再実行した。next candidate 0、out of scope 0。
- Lines: 29 / 60。超過なし。
- 設定5件は `index.ts:417,435–440` のロード時の全体設定だけを使い、形式外の名前も受理する。プロジェクト設定除外と再ロードを結合テストで確認。通知の検査不足は W-1。
- 節の条件4件と内容5件は `harness/install.ts:74–82,165–176` と `harness-install.test.ts:137–193` で確認。英語も含む設定時のみ1節、指示5行、各言語名、英語見出しと日本語本文の扱いは前回の確認と一致。D5 に従い旧ラベルではなく THEN を照合した。
- 再掲5件は `harness/install.ts:101–113,182–188` で末尾だけを複製。文字列・配列・system パッチ・未設定、`commands/register.ts:661–671` の切り落とし後の結果とセッション非保存を `extension-degradation.test.ts:810–851` ほかで確認。セッションや依頼原文を変更する経路、追加の永続状態、移行の必要はない。D6・D7 の範囲を越えた変更や説明のない検査緩和はない。

### Comparison with verify1
今回は前回の深い検証レポートのみが指定されたため、verify1 との再比較は省略した。

### Failure Patterns
外部 API の例外範囲 | review, apply | 正規化後の表示名取得も例外を投げるため、代替値を返す処理は変換の全段階を覆うことを確認する。 | C-1

### Next Steps
- PASS WITH WARNINGS: archive 可能。未解消の W-1 は前回と同じく修正指示の対象外。

### Fix Instructions
修正必須の項目、文書のみの未解消項目、ユーザー判断が必要な項目はいずれもないため、貼り付け用の指示は作成しない。