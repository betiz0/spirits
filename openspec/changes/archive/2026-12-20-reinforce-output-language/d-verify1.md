## Deep Verification Report: reinforce-output-language

- Verification target: 50b051d8bf094042d3b8f52e0fea5a3fa2faebae..50b051d8bf094042d3b8f52e0fea5a3fa2faebae (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.Bv1NxafCzg bash scripts/test-clean-env.sh check test`
- strict validation: `openspec validate reinforce-output-language --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/reinforce-output-language/verify1.md`
- Mode: normal

### Verdict
FAIL

拡張付きの有効なロケールを設定すると、英語名の取得で例外が発生し、拡張の登録が中断する。全テストは成功したが、実際の登録関数で再現した。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2537 / failure 0（168 ファイル、11334 assertions。check も終了コード 0） |
| convention check | success 9 / failure 0（規約 ID 単位） |
| unverified | None |
| requirements | as intended 3 / of 4（名前解決の不備を「出力言語の節の中身」に集約） |
| scenarios | behaviour confirmed 19 / of 19, tests substantive 18 / of 19 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 0 |
| tasks | completed 7 / of 7 |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 設定時のみ Pi のリクエスト変換を購読 | extension point | `packages/spirits/src/harness/install.ts:184` | D4 | ARCH-PI-BOUNDARY, ARCH-SPIRITS-LAYER | None |

Pi の `dist/core/sdk.js:277` から `extensions/runner.js:1021–1079` に入り、複製した会話に対して `context` の絞り込みと system の復元を終えてから N-1 が動く。初回とツール継続で同じ処理を使え、セッション書き込みは不要。`AgentMessage` は既存の shared 層の公開型由来で、harness → shared は既存の向き。新規の層・型境界・外部依存・ホスト改変なし。

`architecture-conventions.test.ts` の実リポジトリ検査で ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP（全て SHALL）を確認。循環と重複の基数はともに 0。許可表・検査・除外条件に変更なし。節と再掲は文面が異なり、言語名の決定は同じ関数を使う。

### Findings

#### CRITICAL
- **[C-1] `Intl.DisplayNames.of` の例外で拡張の登録が中断する**
  - Location: `packages/spirits/src/config.ts:702–710`, `packages/spirits/src/harness/install.ts:90,183`, `packages/spirits/src/index.ts:435`
  - Evidence: `ja-JP-u-ca-japanese` と `en-US-x-test` はパターンと `Intl.Locale` を通るが、実際に `registerContinualHarness` に渡すと両方とも `config.ts:707` で `RangeError: argument is not a language id`。`fallback: "none"` はこの例外を抑えない。`outputLanguageReminder` の生成時に例外が登録元まで伝わり、再掲の購読にも後続の拡張登録にも到達しない。明記された「英語名が取れないとき」の一形態で、未知のタグ `ryu_JP` のように `undefined` が返る場合とは異なる。
  - Unmet condition: 英語名を取得できない場合は例外の有無にかかわらず設定値をそのまま返し、節と再掲を登録できなければならない。
  - Fix target: Implementation
  - Recommendation: `resolveOutputLanguageName` の既存の `try` に英語名・現地語名の取得と結果の組み立てまで含め、例外時は共通の `catch` で `language` を返す。既存の `undefined` と同名の処理は保つ（rule 1、Anchor 2・task 1.1）。

#### WARNING
- **[W-1] 不正値を読み込んだときの無通知をテストしていない**
  - Location: `packages/spirits/test/extension-degradation.test.ts:759–776`, `packages/spirits/test/config.test.ts:223–239`
  - Evidence: 通知の検査対象は現在すべて有効な文字列。未設定ケースは節の有無だけ、不正値の単体テストは解決結果だけを検査する。不正値でも実装は通知しないが、シナリオ「不正な値は未設定として扱う」の通知部分を検出できない。旧 `japanese` の期待値変更自体は D1・task 2.3 が明示している。
  - Fix target: Implementation
  - Recommendation: 既存の未設定の結合テストに空白だけの設定値を含め、節がなく出力言語の通知もないことを同時に検査する（rule 2）。
- **[W-2] D2 が値の受理にも正規表現を使うと記載している**
  - Location: `openspec/changes/reinforce-output-language/design.md:41`
  - Evidence: 「値の受理と名前の解決が同じパターンを共有する」は D1 と `config.ts:684–700` に反する。受理は空でない文字列かどうかだけで決まり、パターンは名前解決にしか使わない。
  - Fix target: Documents only
  - Recommendation: この一文を「`LOCALE_TAG_PATTERN` は `config.ts` のファイル内定数のままで、名前の解決にだけ使う」に置き換える（rule 1）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: `config.ts`・`constants.ts` と設定テストは Anchor 1–2、`harness/install.ts` と harness テストは Anchor 2–5、`host/fake-pi.ts`・`extension-degradation.test.ts` は Anchor 5 と境界・非保存の完了条件、`packages/spirits/README.md:291` は In scope の設定説明に対応。next candidate 0、out of scope 0。スキル・子セッション・固定文言・出力対象の変更なし。
- Lines: 29 / 60。超過なし。
- 設定の5シナリオ: `index.ts:417,435–440` で全体設定を一度だけ渡す。日本語、形式外、不正値、プロジェクト設定の除外、再ロード後だけの反映を確認。通知の検査不足は W-1。
- 節の条件4件と中身5件: `harness/install.ts:74–82,165–176` と `harness-install.test.ts:137–193` で未設定、`ja_JP`、`en_US`、`en`、5行と英語見出しの指示、`en_GB`、形式外、`ryu_JP` を照合。`yue-Hant-HK` も指定どおり。見出しはスキルの英語構造と日本語本文の組み合わせを確認し、モデルの遵守率は測定していない。列挙例以外の名前解決に C-1 がある。
- 再掲5件: `harness/install.ts:101–113,182–188` で末尾だけを複製し、文字列には空行、配列には text 要素を追加。system 末尾・未設定もテスト済み。`commands/register.ts:661–671` の切り落とし後に再掲し、実ファイルに残らないことを `extension-degradation.test.ts:810–851` で確認。追加の直接実行でも `toolResult` の入力配列は長さ1のまま、返却側だけ長さ2で、`custom` の本文にも付加された。共有履歴の書換えや新しい永続状態はない。

### Comparison with verify1
- 「例外時に原文へ戻る」という評価には同意しない。`Intl.Locale` の `catch` と `ryu_JP` の成功例だけでは、その後の `DisplayNames.of` の例外を検出できない。登録中断を実測したため C-1 とし、archive 可の判断を覆す。
- W-1 は設定関数の戻り値を通知まで含む検査とみなした点、W-2 は D2 の方針と本文の一文を区別しなかった点が差分。
- 提案1は不採用。`specs/output-language/spec.md:48,53,62` の旧ラベル維持は D5 の明示的な判断で、要件文と THEN は一致する。既存シナリオを失わず strict に成功している。
- 提案2は追加テストを必須としない。`harness/install.ts:101–104` の実ハンドラに空配列と本文のない `bashExecution` を渡し、どちらも `undefined` を確認した。本文を持つ `custom` は再掲対象であり、本文なしの例ではない。

### Next Steps
- FAIL: archive 不可。C-1 と W-2 だけを apply で直し、この報告を指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change reinforce-output-language
深い検証の次の項目だけを修正してください。記載外の修正・リファクタリング・テスト追加はせず、intent.md は変更しないでください。

## Fix implementation
- [C-1] `packages/spirits/src/config.ts:702–710`: `Intl.Locale` が受理しても `Intl.DisplayNames.of` が例外を出すと登録が中断する。既存の try に両方の表示名の取得と結果の組み立てまで含め、例外時は共通の catch で language を返す。undefined と同名の扱いは保持する（rule 1）。
## Fix documents
- [W-2] `openspec/changes/reinforce-output-language/design.md:41`: D1 と異なり値の受理にもパターンを使うと書かれている。該当文を「`LOCALE_TAG_PATTERN` は `config.ts` のファイル内定数のままで、名前の解決にだけ使う」に置き換える（rule 1）。
## Not Fixing
- Next candidates: W-1
## When done
- `ja-JP-u-ca-japanese` と `en-US-x-test` が原文に戻ることを確認し、`openspec validate reinforce-output-language --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test` を実行して、項目ごとに変更ファイルと結果を報告してください。
- git 操作、openspec archive、openspec sync は実行しないでください。
~~~