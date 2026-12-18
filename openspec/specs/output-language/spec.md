# output-language Specification

## Purpose

Lets a user choose the language of the model's final answer while the bundled skills and every heading the code reads stay in English, so a small model gets English instructions and the user reads their own language.

## Requirements

### Requirement: 出力言語の設定は全体の設定ファイルだけから読む

システムは、出力言語を全体の設定ファイル (`<agentDir>/settings.json`) の `output.language` から読み、値は `ja_JP` のようなロケール形式でなければならない。(MUST) 読み方と反映の時機は `rlm.timeoutMinutes` と同じとし、プロジェクトの設定ファイルと環境変数を候補にしない。(MUST) 拡張のロード時に 1 回だけ読み、変更は `/reload` で反映する。(MUST)

#### Scenario: 有効な値が読まれる
- **GIVEN** 全体の設定ファイルに `output.language` が `ja_JP` である
- **WHEN** 拡張がロードされる
- **THEN** 出力言語は `ja_JP` として解決される

#### Scenario: 不正な値は未設定として扱う
- **GIVEN** 全体の設定ファイルに `output.language` が `japanese` である
- **WHEN** 拡張がロードされる
- **THEN** 出力言語は未設定として扱われ、通知は出ず、システムプロンプトに節も足されない

#### Scenario: プロジェクトの設定ファイルは候補にしない
- **GIVEN** プロジェクトの設定ファイルだけに `output.language` が `ja_JP` である
- **WHEN** 拡張がロードされる
- **THEN** 出力言語は未設定として扱われる

#### Scenario: 変更は /reload で反映する
- **GIVEN** 出力言語が未設定のままセッションが始まり、その途中で全体の設定ファイルに `output.language` を書き足した
- **WHEN** `/reload` を経ずに次のリクエストを実行する
- **THEN** 出力言語の節は足されず、`/reload` の後のリクエストでは足される

### Requirement: 出力言語の節を足す条件

システムは、出力言語が設定されていてその基底言語が `en` 以外のとき、`before_agent_start` でシステムプロンプトの節を 1 つ足さなければならない。(MUST) 未設定のとき、および `en` または `en_*` のときは、節を足してはならない。(MUST NOT) 足す節は 1 つだけとする。(MUST)

#### Scenario: 日本語の設定で節が 1 つ足される
- **GIVEN** 出力言語が `ja_JP` である
- **WHEN** `before_agent_start` が走る
- **THEN** システムプロンプトに出力言語の節が 1 つだけ現れる

#### Scenario: 未設定では足さない
- **GIVEN** 出力言語が未設定である
- **WHEN** `before_agent_start` が走る
- **THEN** システムプロンプトに出力言語の節は現れない

#### Scenario: 英語のロケールでは足さない
- **GIVEN** 出力言語が `en_US` である
- **WHEN** `before_agent_start` が走る
- **THEN** システムプロンプトに出力言語の節は現れない

#### Scenario: 基底言語だけの en でも足さない
- **GIVEN** 出力言語が `en` である
- **WHEN** `before_agent_start` が走る
- **THEN** システムプロンプトに出力言語の節は現れない

### Requirement: 出力言語の節の中身

節は、run の最終回答と `intent.md` の本文を設定された言語で書くこと、見出し・項目名・ID・パス・コマンド・コードはスキルに書かれたとおり英語のまま残すこと、依頼の原文を書き換えないことの 3 点だけを述べなければならない。(MUST) 3 点以外の指示、言語名の対応表、翻訳の手順を入れてはならない。(MUST NOT)

#### Scenario: 3 点だけを述べる
- **GIVEN** 出力言語が `ja_JP` である
- **WHEN** 出力言語の節を読む
- **THEN** 最終回答と `intent.md` の本文の言語、見出し・項目名・ID・パス・コマンド・コードを英語のまま残すこと、依頼の原文を書き換えないことの 3 点だけが書かれている

#### Scenario: 見出しの言語を変えさせない
- **GIVEN** 出力言語が `ja_JP` である
- **WHEN** スキルがレビュー報告を書く
- **THEN** 節の指示により、見出しと項目名は英語のまま、その下の文だけが日本語になる

### Requirement: 子エージェントには出力言語の節を渡さない

rlm の子セッションは spirits 拡張を読み込まないため、出力言語の節は子のシステムプロンプトに届かない。(SHALL) これは失敗として扱わず、子の出力言語はこの変更の対象にしない。(MUST NOT)

#### Scenario: 子のプロンプトに節が無い
- **GIVEN** 出力言語が `ja_JP` である
- **WHEN** rlm の子セッションを起動する
- **THEN** 子のシステムプロンプトに出力言語の節は現れず、起動は失敗しない

### Requirement: 同梱スキルの本文の言語の規則

同梱スキル `sprt-opsx-intent`・`sprt-opsx-review-change`・`sprt-opsx-verify-deep`・`sprt-opsx-apply`・`sprt-architecture-guards` は、本文の言語を「出力言語の節があればその言語、無ければ change の文書の言語(intent.md は依頼の原文の言語)」とする同じ 1 文を持たなければならない。(MUST) `sprt-opsx-apply` の既存の 1 文もこの形に改める。(MUST)

#### Scenario: 節があるときはその言語
- **GIVEN** 出力言語の節が `ja_JP` を指している
- **WHEN** スキルが報告を書く
- **THEN** 見出しと項目名は英語のまま、その下の文は日本語になる

#### Scenario: 節が無ければ文書の言語
- **GIVEN** 出力言語の節が無く、change の文書が日本語である
- **WHEN** スキルが報告を書く
- **THEN** その下の文は日本語になる

#### Scenario: 5 つのスキルで同じ文
- **WHEN** 5 つの同梱スキルの本文から本文の言語の規則の文を抜き出す
- **THEN** 5 つとも同じ文である

### Requirement: 機械読み取り語彙は英語に固定する

コードが読む見出し・項目名・値は英語だけとし、旧い日本語の見出しは読んではならない。(MUST NOT) 日本語の見出しで書かれた報告は、その構造を持たない文書として扱う。(MUST)

#### Scenario: 旧い日本語の見出しは読まない
- **GIVEN** `## 総評` と `## 指摘` を持つ日本語見出しのレビュー報告
- **WHEN** レビュー要点と `review.html` を作る
- **THEN** 要点は描かれず、Q も機械的な指摘も `review.html` に載らない

#### Scenario: 英語の見出しは読む
- **GIVEN** `## Summary` と `## Findings` を持つレビュー報告
- **WHEN** レビュー要点を作る
- **THEN** `## Summary` の本文が要点の先頭に入る

### Requirement: 本文の言語と値の区切りによらず読む

見出しの下の本文は、日本語でも英語でも読まなければならない。(MUST) 項目の値は、全角と半角のどちらのコロンでも、句点「。」と「.」のどちらでも区切らなければならない。(MUST)

#### Scenario: 日本語の本文を持つ英語見出しの報告
- **GIVEN** `## User Decisions` の下の `### [Q-1] …` が日本語の本文を持つ
- **WHEN** `review.html` を作る
- **THEN** Q の問い・選択肢・判断材料・推奨がページに載る

#### Scenario: 全角と半角のどちらのコロンでも読む
- **GIVEN** `- Question：日本語の問い` と `- Question: 日本語の問い` の 2 つの Q
- **WHEN** 2 つの Q を読む
- **THEN** どちらも同じ問いとして読まれる

#### Scenario: 句点でも読む
- **GIVEN** `- Ruling: needs user decision.` と `- Ruling: needs user decision。` の 2 つの SPEC
- **WHEN** 深い検証の要点を作る
- **THEN** どちらも問いと選択肢ごと要点に引用される

### Requirement: intent.md の見出しは英語

`intent.md` の 5 つの見出しは次の英語でなければならない。(MUST)

| # | 見出し |
|---|---|
| 1 | `## Anchor` |
| 2 | `## In and Out of Scope` |
| 3 | `## Completion Criteria` |
| 4 | `## Open Questions` |
| 5 | `## Original Request` |

#### Scenario: 英語の見出しの intent.md を HTML で読む
- **GIVEN** 上の 5 つの見出しを持つ `intent.md`
- **WHEN** `intent.html` を作る
- **THEN** 4 つの編集欄が `Anchor`・`In and Out of Scope`・`Completion Criteria`・`Open Questions` の本文を初期値に持ち、`Original Request` は表示だけになる

#### Scenario: 書き戻しを受け付ける
- **GIVEN** 上の 5 つの見出しをこの順で持つ貼り付け用の文
- **WHEN** `/spirits-intent-apply` に送る
- **THEN** 見出しの検査を通り、`intent.md` が書き換わる

### Requirement: レビュー報告の節・項目・値は英語

レビュー報告の節・項目・値は次の英語でなければならない。(MUST)

| 種別 | 英語 |
|---|---|
| 節 | `## Findings` / `## Findings Not Counted` / `## User Decisions` / `## Summary` |
| 項目 | `- Target:` / `- Problem:` / `- Ruling:` / `- Fix direction:` / `- Question:` / `- Options:` / `- Facts:` / `- Recommendation:` |
| `- Ruling:` の値 | `mechanical` / `needs decision` |

#### Scenario: Q と機械的な指摘がページに載る
- **GIVEN** `## User Decisions` に `- Question:`・`- Options:`・`- Facts:`・`- Recommendation:` を持つ Q があり、`## Findings` に `- Ruling: mechanical` の R がある
- **WHEN** `review.html` を作る
- **THEN** Q の問いと番号付きの選択肢が載り、機械的な R だけが一覧に載る

#### Scenario: needs decision は一覧に出さない
- **GIVEN** `- Ruling: needs decision` の R と `- Ruling: mechanical` の R が混在する
- **WHEN** `review.html` を作る
- **THEN** `mechanical` の R だけが一覧に載る

### Requirement: 深い検証報告の節・項目・値は英語

深い検証報告の節・項目・値は次の英語でなければならない。(MUST)

| 種別 | 英語 |
|---|---|
| 節 | `### Verdict` / `### Findings` / `### Findings Not Counted` / `### Unverified Items` / `### Next Steps` / `### Fix Instructions` / `### Failure Patterns` |
| 冒頭の項目 | `- Mode:` / `- Mode: normal` / `- Mode: reverification` |
| `- Ruling:` の値 | `decided` / `needs user decision` |

#### Scenario: 要点が英語の節から作られる
- **GIVEN** `### Verdict` と `### Findings` を持ち、`- Ruling: needs user decision。` の SPEC を含む報告
- **WHEN** 深い検証の要点を作る
- **THEN** 判定が先頭に入り、その SPEC が問いと選択肢ごと引用され、`### Fix Instructions` の本文が末尾に入る

#### Scenario: 再検証の報告の型が記録される
- **GIVEN** `- Mode: reverification` とフェンス外の `### Failure Patterns` を持つ保存された報告
- **WHEN** run の完了境界がその保存を記録する
- **THEN** その節の型が保管に記録される

#### Scenario: 通常モードの報告は記録しない
- **GIVEN** `- Mode: normal` の報告
- **WHEN** その保存を記録する
- **THEN** 保管は変わらない
