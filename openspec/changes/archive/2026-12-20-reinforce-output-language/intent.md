# Intent: reinforce-output-language

## Anchor

1. `output.language` の値は、前後の空白を除いて空でない文字列なら何でも受け付ける。文字列でない値と空の値は未設定のまま、通知は出さない。
2. LLM に渡す言語名は、値がロケール形式なら `_` を `-` に置き換えて `Intl.Locale` で正規化し、`Intl.DisplayNames` の英語名とその言語自身での名前を `<英語名> / <現地語名>` で並べる。2 つが同じなら 1 つにする。`Intl.Locale` が例外を出すとき、英語名が取れないとき、値がロケール形式に合わないときは、書かれた値をそのまま言語名にする。
3. 英語の除外をやめる。出力言語が設定されていれば `en` でも節を足し、再掲も行う。
4. システムプロンプトの節 `spirits_output_language` は名前と置き場所を変えず、中身を 5 行にする。
5. 出力言語が設定されているとき、LLM を呼ぶたびにリクエストの最後のメッセージ本文の末尾へ再掲の文を足す。新しいメッセージは作らず、セッションには保存せず、画面にも出さない。

## In and Out of Scope

In scope:

- `resolveOutputLanguage` を任意の空でない文字列の受理に改める。
- 言語名の解決(ロケール形式は `Intl` で正規化して英語名と現地語名を並べ、そうでなければ原文)。
- 節を足す条件から英語の除外を外す。
- 節 `spirits_output_language` の中身を 5 行に差し替える。
- `context_with_system` で、リクエストの最後のメッセージ本文の末尾に再掲を足す。
- `packages/spirits/README.md` の `output.language` の行を実態に合わせる。
- 上記のテストと `openspec validate reinforce-output-language --strict`。

Out of scope:

- 言語名の対応表、`languageName`・`script` などの設定キー。
- 同梱スキルの本文・出力の型・記入例、OpenSpec 本体のスキル。
- 出力言語を適用する範囲の拡大(最終回答と `intent.md` の本文以外)。
- 出力の言語の判定、作り直し、翻訳。
- spirits の固定文言(通知、HTML のラベル、TODO パネルなど)。
- 設定コマンド、プロジェクトの設定ファイルや環境変数からの読み取り、新しい層、外部依存。
- 出力言語の守られ方を比べる計測、通常の使い方で起きない構成のための仕組みとテスト。
- rlm の子セッションへの節と再掲の到達。これは失敗として扱わない。

## Completion Criteria

- `ja_JP` の節 1 行目が `Japanese (Japan) / 日本語 (日本)`、`en_GB` が `British English`、`yue-Hant-HK` が `Cantonese (Traditional, Hong Kong SAR China) / 粵語 (繁體，中國香港特別行政區)`、`Written Cantonese（書面粵語）` が同値そのまま、`ryu_JP` が `ryu_JP` になる。
- `en` と `en_US` でも節が足される。未設定・空・文字列でない値では節も再掲も無い。
- 出力言語が設定されていると、各リクエストの最後のメッセージ末尾に再掲の文があり、セッションファイルには残らない。
- 再掲を足した後のリクエストに、`/spirits-clear` の境界より前の会話が入らない。
- `packages/spirits/README.md` の `output.language` の行が実態と一致する。
- `bash scripts/test-clean-env.sh check test` と `openspec validate reinforce-output-language --strict` が通る。

## Open Questions

- 無し

## Original Request

````
reinforce-output-language

## 依頼
output.language を設定しても、OpenSpec のスキルや spirits の同梱スキルを使うと、最終回答が英語になる。スキルの本文は全文が英語で、Pi は /skill: の本文を利用者のメッセージとしてそのまま入れる。出力言語の指示はシステムプロンプトの末尾にしか無く、生成の直前にある指示のかたまりは英語のスキル本文になっている。言語の伝え方と指示の置き場所を変えて、設定した言語を保たせる。

## 決めたこと
1. output.language の値は、空でない文字列なら何でも受け付ける(前後の空白は除く)。文字列でない値と空の値は未設定とする。全体の設定ファイルだけから読むこと、/reload で反映すること、通知を出さないことは今のまま。
2. LLM に渡す言語名は次のように決める。対応表は持たない。
   - 値が今のロケール形式(LOCALE_TAG_PATTERN)に合うときは、`_` を `-` に置き換えて Intl.Locale で正規化する。Intl.DisplayNames で、英語での名前(["en"])とその言語自身での名前を `fallback: "none"` で取り、`<英語名> / <現地語名>` の形で並べる。2 つが同じなら 1 つにする(例: `Japanese (Japan) / 日本語 (日本)`、`British English`)。
   - Intl.Locale が例外を出したとき、英語名が取れないとき、値がロケール形式に合わないときは、書かれた値をそのまま言語名にする(例: `Written Cantonese（書面粵語）`)。
3. 英語の除外をやめる。出力言語が設定されていれば、英語の値でも節を足し、5 の再掲も行う。
4. システムプロンプトの節 spirits_output_language は、名前と置き場所を変えず、中身を次の 5 行にする。<name> は 2 で決めた言語名。
   ```
   Output language: <name>
   Write the run's final answer and the body of `intent.md` in the output language above, including bullet points and table cells.
   Follow the structure of the skills' instructions, templates, and examples even when they are in English, and write your own text in the output language.
   Keep headings, field names, IDs, paths, commands, and code exactly as the skills write them.
   Do not rewrite the Original Request.
   ```
5. 出力言語が設定されているときは、LLM を呼ぶたびに、リクエストの末尾に次の文を足す(再掲)。
   ```
   Reminder: write the final answer and the body of `intent.md` in <name>. Keep headings, field names, IDs, paths, commands, and code as the skills write them.
   ```
   - 足す場所は、リクエストの最後のメッセージ(利用者の入力、ツールの結果、拡張のメッセージのいずれか)の本文の末尾とする。新しいメッセージは作らない。
   - Pi の context_with_system で足し、ほかのメッセージ(システムメッセージを含む)は受け取ったまま返す。context で足すと途中のシステムメッセージが先頭にまとめ直されるため、context は使わない。
   - その呼び出しだけに足し、セッションには保存しない。画面にも出さず、依頼の原文も変えない。
   - rlm の子セッションは拡張を読み込まないので、再掲も届かない。節と同じく、これは失敗として扱わない。

これは、add-output-language の design Decision 5(タグをそのまま渡し、言語名の対応表は持たない)を改める変更である。本仕様 output-language の「出力言語の設定は全体の設定ファイルだけから読む」「出力言語の節を足す条件」「出力言語の節の中身」を MODIFIED で改め、再掲の Requirement を ADDED で足す。

## やらないこと
- 言語名の対応表と、languageName・script などの設定キーは足さない
- 同梱スキルの本文・出力の型・記入例は変えない。OpenSpec 本体のスキルにも手を入れない
- 出力言語を適用する範囲(最終回答と intent.md の本文)は広げない。proposal.md・design.md・tasks.md・spec.md・レポートは対象外のまま
- 出力の言語の判定、作り直し、翻訳はしない
- spirits の固定文言(通知、HTML のラベル、TODO パネルなど)は変えない
- 設定コマンド、プロジェクトの設定ファイルや環境変数からの読み取り、新しい層、外部依存は足さない
- 出力言語の守られ方を比べる計測はしない。通常の使い方で起きない構成のための仕組みとテストは足さない

## 既にあるもの
- 設定の読み取り: packages/spirits/src/config.ts(resolveOutputLanguage、LOCALE_TAG_PATTERN)
- 節の追加と英語の判定: packages/spirits/src/harness/install.ts(outputLanguageSection、isEnglishLanguage、before_agent_start)
- /spirits-clear の境界より前を落とす context の処理: packages/spirits/src/commands/register.ts。Pi は context の処理をすべて終えてから context_with_system を呼ぶ
- 節を名前で指している同梱スキル 5 本: sprt-opsx-intent、sprt-opsx-apply、sprt-opsx-review-change、sprt-opsx-verify-deep、sprt-architecture-guards
- フックの説明: Pi 1.10.0 の docs/extensions.md(context、context_with_system)

## 完了条件
- ja_JP、en_GB、yue-Hant-HK、ロケール形式に合わない値(例: Written Cantonese（書面粵語）)、Intl が名前を持たないタグ(例: ryu_JP)のそれぞれで、節の 1 行目の言語名が決めたこと 2 のとおりになる
- en と en_US でも節が足される。未設定・空・文字列でない値では、節も再掲も無い
- 出力言語が設定されていると、LLM への各リクエストの最後のメッセージの末尾に再掲の文があり、セッションファイルには残らない
- 再掲を足した後のリクエストにも、/spirits-clear の境界より前の会話が入らない
- packages/spirits/README.md の output.language の行が実態と一致する
- bash scripts/test-clean-env.sh check test と openspec validate reinforce-output-language --strict が通る

## タスクの書き方
git 操作、openspec の archive・sync、レビューや深い検証の実行をタスクに入れない。
````
