# Intent: add-output-language

## Anchor

1. 同梱スキルを英語にして、利用者が設定した言語で最終出力を書かせ、画面に出る LLM の最終出力を利用者の母語にする。
2. 決めたこと 1: 4 スキルの SKILL.md と references を訳すだけ。規則、条件、優先順位、数値、例、手順の順序は変えない。足さず、省かない。
3. 決めたこと 2・3: コードが読む見出し・項目名・値を対応表の英語に固定し、出力テンプレート・読み取り・テストの見本を同時に変える。旧い日本語の見出しは読まない。読み取りは本文が日本語でも英語でも動く。値は全角と半角のコロン、「。」と「.」のどちらでも区切る。
4. 決めたこと 4: output.language を全体の設定ファイルに足す。ロケール形式。読み方と反映の時機は rlm.timeoutMinutes と同じ(全体のみ・/reload・不正は未設定で通知なし)。
5. 決めたこと 5: 設定があり en / en_* 以外のとき、before_agent_start でシステムプロンプトに出力言語の節を 1 つ足す(中身は 3 点だけ)。未設定と en / en_* では足さない。
6. 決めたこと 6: 本文の言語の規則を 5 つの同梱スキルでそろえる。「出力言語の節があればその言語、無ければ change の文書の言語」。sprt-opsx-apply の 1 文もこの形に改める。
7. 決めたこと 7・8: コード内のモデル向け文は訳さない(スキルの見出し・項目名の名称だけ新英語へ)。capability output-language を新規仕様とし、既存仕様は文字列固定の要件だけを MODIFIED にする。
8. やらないこと: 固定文言の英訳と多言語化(通知、HTML のボタン・ラベル・案内文、レポート表示ブロックの見出し、TODO パネル、install.sh、failure-patterns.md の見出し)、翻訳の仕組み、自動検出、設定コマンド、プロジェクト側設定、旧見出し互換、openspec 成果物の言語指定、常設検査。
9. タスクの書き方: 見出し・項目名を変えるグループは定数・読み取り・スキル本文・テスト見本を一緒に入れる。review と verify-deep の「決め方の規則」は同一グループで訳す。git・archive・sync・レビュー/深い検証の実行はタスクに入れない。
10. 審査基準は実行中の CLI の openspec instructions から読む。frontmatter に版を固定せず、審査基準と CLI の版を比べた報告も出さない。

## やること・やらないこと

やらないこと(以下は Anchor・やること・完了条件のすべてに優先する):
- 固定文言の英訳と多言語化: 通知、HTML のボタン・ラベル・案内文、要点や検証レポートの表示ブロックの見出し、TODO パネル、install.sh、openspec/failure-patterns.md の見出し(Anchor 8)
- 決めたこと 7 を超えるコード内の文の英訳(Anchor 7)
- 翻訳の仕組み、言語の自動検出、設定用のコマンド、プロジェクト側の設定ファイルでの指定(Anchor 8)
- OpenSpec の成果物(proposal・specs・design・tasks)の言語の指定(Anchor 8)
- 旧い日本語の見出しとの互換の仕組み(Anchor 3・8)
- openspec/ の既存文書、docs/、ソースのコメント、テスト名の英訳。変える見出しを引用している箇所だけ直す(Anchor 8)
- 日本語の混入を見張る常設の検査(Anchor 8)
- openspec/changes/translate-product-text-to-english の参照(廃棄済み)

やること:
- sprt-opsx-intent・sprt-opsx-review-change・sprt-opsx-verify-deep・sprt-architecture-guards の SKILL.md と references を英語に訳す(Anchor 2)
- コードが読む見出し・項目名・値を対応表の英語に固定し、スキル出力テンプレート・コードの読み取り・テストの見本を同時に変える(Anchor 3)
- 読み取りを日本語・英語どちらの本文でも動くようにし、値の区切りを全角/半角コロンと「。」/「.」両対応にする(Anchor 3)
- output.language を全体の設定ファイルから読む。不正値は未設定扱いで通知しない(Anchor 4)
- 設定があり en / en_* 以外のとき before_agent_start で出力言語の節を 1 つ足す(Anchor 5)
- 本文の言語の規則を 5 スキルでそろえ、sprt-opsx-apply の 1 文を改め、spirits-apply の「指示文と出力の言語」を MODIFIED にする(Anchor 6)
- capability output-language の新規仕様と、既存仕様の MODIFIED(Anchor 7)

## 完了条件

- 4 スキルに日本語の文が残っていない(使い捨ての確認で 1 回確かめる)
- output.language が ja_JP のときシステムプロンプトに出力言語の節があり、未設定と en_US のときは無い
- 英語の見出しと日本語の本文を持つレビュー報告から、review.html に Q・選択肢・機械的な指摘が載り、要点が出る
- 英語の見出しと日本語の本文を持つ深い検証の報告から要点が出て、needs user decision の SPEC が問いと選択肢ごと載る。再検証の報告の Failure Patterns が保管に記録される
- 新しい見出しの intent.md を intent.html で編集し、/spirits-intent-apply で書き戻せる
- output.language の説明が packages/spirits/README.md の todo.toggleKey を載せている設定の表にある
- bash scripts/test-clean-env.sh check test と openspec validate add-output-language --strict が通る

## 未決事項

- 対応表に無い見出し・項目名(収集ログ、validate結果、意図からの照合、継ぎ目一覧、観点チェック、集計、verify1 との突き合わせ、修正指示の小節、スキル自身の役割などの各見出し)の訳は design で 1 つに決めて全体でそろえる
- この change 自身の intent.md は旧い日本語見出しで書く。実装後の新しい読み取りでは解析されないため、そのままにするか新見出しへ書き換えるかは未決

## 依頼の原文

```text
/skill:openspec-propose add-output-language

## 依頼
小規模 LLM の精度を上げるため、spirits がモデルに渡す同梱スキルを英語にする。そのうえで、利用者が設定した言語で最終出力を書かせ、画面に出る LLM の最終出力を利用者の母語にする。

## 決めたこと
1. 同梱スキル sprt-opsx-intent・sprt-opsx-review-change・sprt-opsx-verify-deep・sprt-architecture-guards の SKILL.md と references を英語に訳す(sprt-opsx-apply は英語済み)。訳すだけにして、規則、条件、優先順位、数値、例、手順の順序は変えない。足さず、省かない。
2. コードが読む見出し・項目名・値は、下の対応表の英語に固定する。スキルの出力テンプレート、コードの読み取り、テストの見本を同時に変える。旧い日本語の見出しは読まない。
3. 読み取りは、見出しの下の本文が日本語でも英語でも動くようにする。値は全角と半角のコロン、「。」と「.」のどちらでも区切る(verify/digest.ts の DECISION_FIELD は今「。」でしか区切らない)。
4. 出力言語の設定を足す。キーは全体の設定ファイル(~/.spirits/agent/settings.json)の output.language で、値は ja_JP のようなロケール形式とする。読み方と反映の時機は rlm.timeoutMinutes と同じにする(全体の設定ファイルだけを読む、/reload で反映する、不正な値は未設定として扱い通知しない)。
5. output.language が設定されていて en / en_* 以外のとき、spirits は before_agent_start でシステムプロンプトに出力言語の節を 1 つ足す。中身は次の 3 点だけとする。
   - run の最終回答と intent.md の本文は、その言語で書く
   - 見出し・項目名・ID・パス・コマンド・コードは、スキルに書かれたとおり英語のまま残す
   - 依頼の原文は書き換えない
   未設定、または en / en_* のときは節を足さない。
6. 本文の言語の規則を 5 つの同梱スキルでそろえる。規則は「出力言語の節があればその言語、無ければ change の文書の言語(intent.md は依頼の原文の言語)」とする。sprt-opsx-apply の「Write the text under them in the language of the change's documents.」もこの形に改め、spirits-apply の「指示文と出力の言語」を MODIFIED にする。
7. コード内のモデル向けの文(ツールの説明、プロンプトの節、エラー、修正用の文のテンプレート)は訳さない。ただし、スキルの見出し・項目名を名前で挙げている箇所は、その名前だけを新しい英語に合わせる。
8. 仕様には新しい capability output-language を作り、決めたこと 4〜6 と対応表を要件として置く。既存の仕様は、見出しや値を文字列で固定している要件だけを MODIFIED にする。

## 対応表
- intent.md: やること・やらないこと → In and Out of Scope / 完了条件 → Completion Criteria / 未決事項 → Open Questions / 依頼の原文 → Original Request / Anchor は変えない
- レビューの節: 指摘 → Findings / 判定に数えない指摘 → Findings Not Counted / 利用者の判断事項 → User Decisions / 総評 → Summary
- レビューの項目: 対象 → Target / 問題 → Problem / 判断 → Ruling / 修正の方向性 → Fix direction / 問い → Question / 選択肢 → Options / 判断材料 → Facts / 推奨 → Recommendation
- 判断の値: 機械的 → mechanical / 要判断 → needs decision / 決定 → decided / 利用者の判断が要る → needs user decision
- 深い検証の節: 判定 → Verdict / 指摘 → Findings / 判定に数えない指摘 → Findings Not Counted / 未検証の項目 → Unverified Items / 次の手順 → Next Steps / 修正指示 → Fix Instructions / 失敗の型 → Failure Patterns
- 深い検証の冒頭の項目: モード → Mode、値は 通常 → normal / 再検証 → reverification
表に無い見出しと項目名は、design で訳を 1 つに決めて全体でそろえる。

## やらないこと
- spirits の固定文言の英訳と多言語化。通知、HTML のボタン・ラベル・案内文、要点や検証レポートの表示ブロックの見出し、TODO パネル、install.sh、openspec/failure-patterns.md の見出しが該当する。今後別に検討する
- 決めたこと 7 以外のコード内の文の英訳
- 翻訳の仕組み、言語の自動検出、設定用のコマンド、プロジェクト側の設定ファイルでの指定
- OpenSpec の成果物(proposal・specs・design・tasks)の言語の指定
- 旧い日本語の見出しとの互換の仕組み
- openspec/ の既存文書、docs/、ソースのコメント、テスト名の英訳。変える見出しを引用している箇所だけ直す
- 日本語の混入を見張る常設の検査
- openspec/changes/translate-product-text-to-english の参照。廃棄済みとする

## 既にあるもの
- 見出しの読み取り: shared/markdown-sections.ts(レビュー)、verify/digest.ts(深い検証の要点)、harness/review/html.ts、shared/intent-document.ts と constants.ts の INTENT_SECTION_HEADINGS(intent.md)、shared/failure-patterns.ts(失敗の型の節と「- モード:」)
- 全体の設定の読み取り: index.ts の readGlobalSettings、config.ts の resolveRlmChildDurationMs
- システムプロンプトの節の追加: harness/install.ts
- rlm の子エージェントは spirits 拡張を読み込まないので、出力言語の節は子に届かない

## 完了条件
- 4 つのスキルに日本語の文が残っていない。使い捨ての確認で 1 回確かめる
- output.language が ja_JP のときシステムプロンプトに出力言語の節があり、未設定と en_US のときは無い
- 英語の見出しと日本語の本文を持つレビュー報告から、review.html に Q・選択肢・機械的な指摘が載り、要点が出る
- 英語の見出しと日本語の本文を持つ深い検証の報告から要点が出て、needs user decision の SPEC が問いと選択肢ごと載る。再検証の報告の Failure Patterns が保管に記録される
- 新しい見出しの intent.md を intent.html で編集し、/spirits-intent-apply で書き戻せる
- output.language の説明が、todo.toggleKey を載せている packages/spirits/README.md の設定の表にある
- bash scripts/test-clean-env.sh check test と openspec validate add-output-language --strict が通る

## タスクの書き方
- 見出しと項目名を変えるグループには、定数、読み取り、スキル本文、テストの見本を一緒に入れる。sprt-opsx-review-change と sprt-opsx-verify-deep の「決め方の規則」は、テストが 2 つの文の一致を求めているので、同じグループで訳す。
- git 操作、archive、sync、レビューや深い検証の実行をタスクに入れない。
```
