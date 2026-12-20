# Design: reinforce-output-language

## Context

`output.language` は `add-output-language` で入り、`before_agent_start` が `spirits_output_language` 節を 1 つ足す。今の節は 3 行で、値のタグをそのまま書く。`resolveOutputLanguage` はロケール形式(`LOCALE_TAG_PATTERN`)の値だけを受理し、`en` / `en_*` は節を足さない。

問題は、同梱スキルと OpenSpec のスキルが英語で、Pi が `/skill:` の本文を利用者のメッセージとしてそのまま入れるため、生成の直前にある指示のかたまりが英語になることである。システムプロンプトの末尾の節だけでは、直前の英語の指示に押されて最終回答が英語に戻る。

この change は add-output-language の design Decision 5(タグをそのまま渡し、言語名の対応表を持たない)を改める。設定の読み取りは `index.ts` の 1 回の `readGlobalSettings()` を共有する既存経路で、節は同じ `before_agent_start`、再掲は新しい `context_with_system` の登録で足す。`/spirits-clear` の境界は `commands/register.ts` の `context` ハンドラが落とし、Pi は `context` をすべて終えてから `context_with_system` を呼ぶ(Pi 1.10.0 `docs/extensions.md`)。

## Goals / Non-Goals

**Goals:**

- 設定した言語の名前を LLM に正しく伝え、節と再掲の両方で生成直前に言語を示す。
- 英語の値でも節と再掲を足し、英語のスキル本文に押されないようにする。
- 再掲をセッションに残さず、`/spirits-clear` の境界を壊さない。

**Non-Goals:**

- 言語名の対応表、`languageName`・`script` などの設定キー。
- 同梱スキルの本文・出力の型・記入例、OpenSpec 本体のスキル。
- 出力言語を適用する範囲の拡大(最終回答と `intent.md` の本文以外)。
- 言語の判定・作り直し・翻訳、固定文言の変更、設定コマンド、プロジェクト設定・環境変数からの読み取り。
- rlm の子セッションへの節と再掲の到達。

## Decisions

### D1. 値の受理は「前後の空白を除いて空でない文字列なら何でも」

`resolveOutputLanguage` から `LOCALE_TAG_PATTERN` の判定を外し、`typeof raw === "string"` と `trim()` が空でないことだけを見る。ロケール形式でない値(`japanese`、`Written Cantonese（書面粵語）`)も出力言語として解決する。文字列でない値と空は未設定のままで、通知は出さない。

代替案として、ロケール形式の値だけを受理する現行の判定を残す案がある。これは `Written Cantonese（書面粵語）` のような実用的な値を未設定に落とすため採らない。

### D2. 言語名は `Intl.Locale` と `Intl.DisplayNames` で決め、対応表を持たない

`config.ts` に `resolveOutputLanguageName(language: string): string` を足す。値が `LOCALE_TAG_PATTERN` に合うときは `_` を `-` に置き換え、`new Intl.Locale(...)` で正規化する。`Intl.DisplayNames(["en"], { type: "language", fallback: "none" })` で英語名を取り、`new Intl.DisplayNames([正規化したタグ], ...)` でその言語自身での名前を取る。`<英語名> / <現地語名>` で並べ、2 つが同じなら 1 つにする(例: `Japanese (Japan) / 日本語 (日本)`、`British English`)。

`Intl.Locale` が例外を出すとき、英語名が `undefined` のとき、値が `LOCALE_TAG_PATTERN` に合わないときは、書かれた値をそのまま言語名にする(例: `Written Cantonese（書面粵語）`、`ryu_JP`)。

`LOCALE_TAG_PATTERN` は `config.ts` のファイル内定数のままで、名前の解決にだけ使う。代替案はパターンを `constants.ts` へ移して `install.ts` から読む案である。固定値の層が増え、名前の解決が 2 ファイルに分かれるため採らない。

代替案 1 は言語名の対応表(`ja_JP` → `日本語`)である。ロケールすべてに対応できず保守が要るため採らない。代替案 2 はタグをそのまま渡す現行の挙動である。タグだけでは言語名が読めず、スキル本文の英語に押されるため採らない。

Bun は Full-ICU を同梱するため `Intl.DisplayNames` が動く。`ryu_JP` は `Intl.Locale` を受け付けるが英語名を持たないため、値のままになる。

### D3. 節は 5 行にし、英語の除外を外す

`harness/install.ts` の `outputLanguageSection` を次の 5 行に置き換える(`<name>` は D2 の `resolveOutputLanguageName` が返す言語名)。

```
Output language: <name>
Write the run's final answer and the body of `intent.md` in the output language above, including bullet points and table cells.
Follow the structure of the skills' instructions, templates, and examples even when they are in English, and write your own text in the output language.
Keep headings, field names, IDs, paths, commands, and code exactly as the skills write them.
Do not rewrite the Original Request.
```

`isEnglishLanguage` と `BASE_LANGUAGE_ENGLISH` を削除し、`outputLanguage !== undefined` のときだけ節を置く。節キー `spirits_output_language` は変えない(同梱スキル 5 本が名前で指している)。

代替案は、英語の値では節を足さない現行の判定を残す案である。英語のスキル本文に押される原因そのものなので採らない。

### D4. 再掲は `context_with_system` で最後のメッセージの本文末尾に足す

`harness/install.ts` で `outputLanguage !== undefined` のときだけ `context_with_system` を登録する。ハンドラは最後のメッセージが本文(`string` または `TextContent[]`)を持つとき、その種類を問わず、末尾へ次の文を足した複製を返す。

```
Reminder: write the final answer and the body of `intent.md` in <name>. Keep headings, field names, IDs, paths, commands, and code as the skills write them.
```

本文が `string` のときは `\n\n` で区切って連結し、`TextContent[]` のときは `{ type: "text", text: <文> }` を末尾に足す。最後以外のメッセージは受け取ったとおりに返し、新しいメッセージは作らない。返す配列を変えないときは `undefined` を返す。

`context` は使わない。`context` のハンドラが変更したリストを返すと、Pi は現在の中継のシステムメッセージとツール宣言を 1 つの先頭システムメッセージにまとめ直す(Pi 1.10.0 `docs/extensions.md` の `context` の項)。すると `/spirits-clear` の境界処理のあとに再掲を足した時点で、境界より前の会話が先頭に戻る恐れがある。`context_with_system` は `context` の処理後に走り、返したメッセージをそのまま送るため、境界のスライスを保ったまま末尾だけを足せる。

`context_with_system` は LLM を呼ぶたび(初回とツール結果の継続を含む)に走る。再掲はリクエストにだけ足し、セッションには保存しない。ハンドラは `event.messages` を複製して足すので、セッションの原文は変わらない。

対象は最後のメッセージの種類を問わない。末尾がシステムメッセージの中継のパッチでも、本文を持つなら同じように足す(利用者の決定)。system メッセージの本文はそのリクエストの中継のプロンプト状態を表すが、`context_with_system` は返したメッセージをそのまま送るので、このリクエストだけの変更として扱える。代替案は、末尾が system のときは足さない案である。足すか足さないかの分岐を増やすため採らない。

代替案として、`appendEntry` で新しいメッセージを足す案、`before_agent_start` の節だけに頼る案がある。前者はセッションに保存され、画面にも出るため採らない。後者は生成直前の英語の指示に押される既存の問題を解かない。

### D5. MODIFIED のシナリオ名は現行の名前を残す

`openspec validate --strict` は、MODIFIED のブロックが現行 spec のシナリオ名を落とすと ERROR になる(現行 spec が持つシナリオはすべて MODIFIED に載せなければならない)。REMOVED と ADDED を同じ要件名で併記することも同じ名前の衝突で ERROR になる。そこで `output-language` の 3 要件は、現行のシナリオ名(`不正な値は未設定として扱う`、`英語のロケールでは足さない`、`基底言語だけの en でも足さない`、`3 点だけを述べる`)を残し、本文だけを新しい挙動に書き換える。名前は現行のラベルで、本文が正規の振る舞いを表す。

代替案として、シナリオ名を新しい挙動に合わせて変える案がある。`openspec validate reinforce-output-language --strict` が落として完了条件を満たさないため採らない。

### D6. テストの置き場所

- `config.test.ts`: `resolveOutputLanguage` が任意の空でない文字列を通り、数値・真偽値・配列・空・空白だけを undefined にすること。`resolveOutputLanguageName` が `ja_JP`・`en_GB`・`yue-Hant-HK`・`Written Cantonese（書面粵語）`・`ryu_JP` で D2 の名前を返すこと。
- `harness-install.test.ts`: 節の 5 行、`ja_JP`・`en_GB`・`en_US`・`en`・`yue-Hant-HK`・`Written Cantonese（書面粵語）`・`ryu_JP` の 1 行目の言語名、未設定で節が無いこと、`context_with_system` の再掲(文字列の本文・配列の本文に足される、未設定では変わらない、末尾が system の中継パッチでも足される)。
- `extension-degradation.test.ts`: 全体設定だけを読み、`/reload` で反映し、プロジェクト設定では節が足されないこと。
- `host/fake-pi.ts`: `fakeContextWithSystemEvent` を足す(`fakeContextEvent` の姉妹)。
- 再掲がセッションに残らないことと、`/spirits-clear` の境界を壊さないことは、`context` ハンドラの境界処理のあとに `context_with_system` のハンドラを通したリクエストで確かめる。

### D7. 文章だけを直す。スキルと型は変えない

同梱スキル 5 本は節を `spirits_output_language` で名前参照しているだけで、節の中身は変えない。出力の型・記入例・`intent.md` の見出しも変えない。`packages/spirits/README.md` の `output.language` の行だけ、任意の空でない文字列を受理し、英語でも節を足し、再掲を足す実態に合わせる。

## Risks / Trade-offs

- [再掲が rlm の子セッションに届かない] → 仕様の既知の範囲とする。子の resourceLoader は `noExtensions: true` で、節と同じく失敗として扱わない。
- [英語の値でも節が増え、システムプロンプトが少し長くなる] → 5 行と 1 文の固定分で、トークンの増え方は小さく収まる。節の追加条件を値の言語で分ける複雑さを捨てる見返りとする。
- [環境によって `Intl.DisplayNames` の英語名が変わる] → Bun の Full-ICU に依存する。名前が取れない値は書かれた値に落とすので、落ち着かない環境でも指示は失われない。
- [MODIFIED のシナリオ名が本文と食い違う(`足さない` の名前に `現れる` の本文)] → D5 の制約による。本文が正規の振る舞いで、レビューと深い検証は本文を根拠にする。
- [末尾のメッセージの種類によって本文の足し方が変わる] → 本文(`string` または `TextContent[]`)を持つ最後のメッセージなら種類を問わず同じように足す。システムメッセージの中継パッチもこのリクエストだけの変更で、セッションには残らない。

## Migration Plan

なし。設定は任意で、未設定のときの節と再掲の有無は今と同じ(どちらも無い)。既存のセッションや設定ファイルの移行は要らない。

## Open Questions

なし。
