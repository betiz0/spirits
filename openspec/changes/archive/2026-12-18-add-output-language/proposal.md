# Proposal: add-output-language

## Why

同梱スキル(sprt-opsx-* / sprt-architecture-guards)はモデルにそのまま渡される指示文で、日本語で書かれていると小規模 LLM の精度が落ちる。同時に、スキルが出力させる見出し・項目名・値も日本語で、コードがその文字列を固定して読み取っている(レビュー HTML、要点、intent 編集)。同梱スキルを英語にして機械読み取りの語彙を英語に固定し、さらに利用者の母語での最終出力をシステムプロンプトの 1 節でさせることで、「モデルへの指示は英語、利用者が見る最終文章は母語」を両立する。

## What Changes

- 同梱スキル sprt-opsx-intent・sprt-opsx-review-change・sprt-opsx-verify-deep・sprt-architecture-guards の SKILL.md と references を英語へ翻訳する(sprt-opsx-apply は英語済み)。規則・条件・優先順位・数値・例・手順の順序は変えない。
- コードが読む見出し・項目名・値を対応表の英語に固定する(intent.md の 5 見出し、レビュー報告の節と項目、深い検証報告の節と `- モード:` の値、判断の値)。スキル出力テンプレート・コードの読み取り・テストの見本を同時に入れる。旧い日本語の見出しは読まない(**BREAKING**: 日本語見出しの既存レポートは要点を作らず、`review.html` は書いても Q と機械的な指摘を取り出さない。日本語見出しの `intent.md` は `/spirits-intent-apply` の見出し検査で書き戻さない)。
- 読み取りは見出しの下に続く本文が日本語でも英語でも動くようにする。値の区切りは全角・半角のコロンと「。」「.」の両対応にする(`verify/digest.ts` の `DECISION_FIELD` は現在「。」でしか区切らない)。
- 全体の設定ファイル(`<agentDir>/settings.json`)に `output.language` を追加する(値は `ja_JP` のようなロケール形式)。読み方と反映の時機は `rlm.timeoutMinutes` と同じ:全体設定のみ、セッション起動時の 1 回読み、不正値は未設定扱いで通知なし。
- `output.language` が設定され en / en_* 以外なとき、`before_agent_start` でシステムプロンプトに出力言語の節を 1 つ追加する(中身は 3 点のみ:最終回答と intent.md の本文はその言語、見出し・項目名・ID・パス・コマンド・コードはスキルの英語のまま、依頼の原文は書き換えない)。未設定と en / en_* では節を作らない。rlm の子エージェントは拡張を読み込まないためこの節は子に届かない。
- 本文の言語の規則を 5 つの同梱スキルでそろえる:「出力言語の節があればその言語、無ければ change の文書の言語(intent.md は依頼の原文の言語)」。sprt-opsx-apply の "Write the text under them in the language of the change's documents." もこの形に改める。
- コード内のモデル向け文(ツール説明、プロンプト節、エラー、修正用文テンプレート)は訳さない。スキルの見出し・項目名を名前で挙げる箇所だけ新しい英語名へ合わせる。
- 新しい capability `output-language` に設定・出力言語の節・本文の言語規則・対応表の要件を書く。既存仕様は、見出しや値を文字列で固定している要件だけを MODIFIED にする。
- `sprt-opsx-review-change` の審査基準を実行中の CLI に追従させる。frontmatter の `compatibility` から「OpenSpec 1.11.0 基準」の表記を外し、`openspec status` が返した全成果物について schemaName を問わず `openspec instructions` を取って `instruction` と `rules` を審査基準とし、本文の静的観点 A1〜F6 は追加観点として足す。版違いを総評に出す手順は廃し、総評の未確認事項には `openspec instructions` を取得できなかった成果物を載せる。スキルの `metadata.version` は 1.7。
- 参照: intent.md Anchor 1〜10(この change の範囲基準)。やらないこと(Anchor 8):固定文言(通知、HTML のボタン・ラベル・案内文、レポート表示ブロックの見出し、TODO パネル、install.sh, failure-patterns.md の見出し)の英訳・多言語化、翻訳の仕組み、言語の自動検出、設定コマンド、プロジェクト側設定、旧見出し互換、OpenSpec 成果物の言語指定、常設の日本語混入検査。`openspec/changes/translate-product-text-to-english` は廃棄済みで参照しない。

## Capabilities

### New Capabilities
- `output-language`: `output.language` 設定の読み込みと反映時機、システムプロンプトの出力言語の節の条件と内容、5 同梱スキルの本文の言語規則、機械読み取り語彙の英語固定の境界。

### Modified Capabilities
- `opsx-intent`: intent.md の 5 見出しが英語になり、意図編集 HTML と `/spirits-intent-apply` の読み取りが対応する(「意図ファイルの内容」「意図編集 HTML の編集欄」など)。
- `sprt-opsx-review-change`: レビュー報告の出力形式の節・項目・判断の値が英語になり、「決め方の規則」は sprt-opsx-verify-deep と同一文でそろう。審査基準を実行中の CLI の `openspec instructions` から読む要件を ADDED で足す。
- `opsx-review-digest`: レビュー要点が読む節(総評・指摘・利用者の判断事項)が英語名になる。
- `opsx-review-html`: review.html が切り出す節・項目(`## 利用者の判断事項`、`- 選択肢:` など)が英語名になる。
- `sprt-opsx-verify-deep`: 深い検証報告の出力形式の節(判定・指摘・判定に数えない指摘・未検証の項目・次の手順・修正指示・失敗の型)と `- モード:` の値が英語になり、「決め方の規則」は review と同一文でそろう。
- `verification-report-saving`: 深い検証 run 終端ブロックの要点構成が英語の節名に従う。
- `failure-patterns`: 再検証レポートの `- モード:` 判定と `### 失敗の型` 節の読み取りが英語名になる。
- `spirits-apply`: 「指示文と出力の言語」が「出力言語の節があればその言語、無ければ change の文書の言語」に改まる。

## Impact

- スキル本文: `packages/spirits/src/harness/bundled-skills/`(SKILL.md ×4、sprt-architecture-guards/references/*.md ×3、sprt-opsx-apply の 1 文)。`sprt-opsx-review-change/SKILL.md` は frontmatter の `compatibility`(版指定の除去)と `metadata.version` 1.6→1.7、事前収集 1・3、総評の未確認事項も含む。
- 読み取りコード: `shared/markdown-sections.ts`(`QUESTION_SECTION`/`FINDING_SECTION`/`REVIEW_OVERVIEW_SECTION`、`選択肢` フィールド、判断の値)、`verify/digest.ts`(`DECISION_FIELD` の区切り両対応)、`harness/review/html.ts`、`shared/intent-document.ts` と `constants.ts` の `INTENT_SECTION_HEADINGS`、`shared/failure-patterns.ts`(`- モード:`)、`constants.ts` の `VERIFY_REPORT_HEADING_*`・`SPEC_VERDICT_USER_DECISION` など。
- 設定とプロンプト: `config.ts`(`output.language` の解決、`resolveRlmChildDurationMs` と同じ読み方)、`index.ts`(全体設定の 1 回読みの共有)、`harness/install.ts`(`before_agent_start` への出力言語の節)。
- 文言: 名前を組み立てる箇所は `harness/review/paste.js`(`- 問い:`・`- 選んだ選択肢:`・`- 対象:`・`- 修正の方向性:`)と `harness/review/digest.ts`(`- 問い:`・`- 選択肢:`)、見出し名を列挙する箇所は `constants.ts` の `INTENT_APPLY_HEADINGS_REASON`。固定ラベル(`html.ts` の「推奨」、REVIEW_OWN_IDEA_LABEL、REVIEW_TEMPLATE_CONSTRAINTS)は変えない。
- ドキュメント: `packages/spirits/README.md` の設定の表(todo.toggleKey と同じ表)に `output.language` を追加。
- テスト見本: `review-fixtures.ts`、`verify-digest-fixtures.ts`、`bundled-skills.test.ts`、`harness-intent-*`、`harness-review-*`、`commands-intent-apply`、`verify-report-*`、`shared-failure-patterns`、`constants-verify-report`、`spirits-apply-prompt` ほか日本語見出しを持つ見本。うち `bundled-skills.test.ts` は `sprt-opsx-review-change` の `version: "1.7"` アサーションを含む。
- ホストの公開面への依存: 既存の `before_agent_start` の `systemPromptOptions.sections` と `SettingsManager` が読む全体 settings.json の経路のみ。新しい exports・依存追加なし。
- 固定値・配布物への影響: 同梱スキルの本文が変わるため extension bundle のビルド成果物は変わる。PINNED_PI・ホスト版・checksum は変えない。
