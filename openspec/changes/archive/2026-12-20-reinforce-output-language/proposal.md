# Proposal

## Why

`output.language` を設定しても、OpenSpec のスキルや spirits の同梱スキルを使うと最終回答が英語になる。スキル本文は全文が英語で、Pi は `/skill:` の本文を利用者のメッセージとしてそのまま入れるため、生成の直前にある指示のかたまりが英語になる。出力言語の指示はシステムプロンプトの末尾にしか無い。言語名の伝え方と指示の置き場所を変え、設定した言語を保つ。

## What Changes

- `output.language` の値を受け付け方を、ロケール形式だけでなく空でない文字列なら何でも受け付ける形に変える(文字列でない値と空は未設定のまま)。
- LLM に渡す言語名を、ロケール形式の値は `Intl.Locale` と `Intl.DisplayNames` で `<英語名> / <現地語名>` に決め、そうでない値は書かれた値をそのまま使う形に変える。言語名の対応表は持たない。
- 出力言語の節を足す条件から英語の除外を外す(`en` でも節を足す)。
- システムプロンプトの節 `spirits_output_language` の中身を 5 行に差し替える。名前と置き場所は変えない。
- `context_with_system` で、出力言語が設定されているときだけ、リクエストの最後のメッセージ本文の末尾に再掲の文を足す。新しいメッセージは作らず、セッションには保存せず、画面にも出さない。
- `packages/spirits/README.md` の `output.language` の行を実態に合わせる。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `output-language`: 「出力言語の設定は全体の設定ファイルだけから読む」の値の受理範囲、「出力言語の節を足す条件」の英語の除外、「出力言語の節の中身」を改め、再掲の Requirement を足す。

## Impact

- 変更するコード: `packages/spirits/src/config.ts`(`resolveOutputLanguage` と `resolveOutputLanguageName`)、`packages/spirits/src/constants.ts`(doc comment のみ)、`packages/spirits/src/harness/install.ts`(節の文言・追加条件・`context_with_system` の再掲)。テストは `packages/spirits/test/config.test.ts`・`harness-install.test.ts`・`extension-degradation.test.ts` と `host/fake-pi.ts`。文書は `packages/spirits/README.md`。
- ホストの公開面への依存: `@earendil-works/pi-coding-agent` の `ExtensionAPI.on("context_with_system")`(Pi 1.10.0)と `before_agent_start`。メッセージ型は `@earendil-works/pi-coding-agent` が公開する `AgentMessage`(user / toolResult / custom)。deep import は足さない。
- 固定値・配布物への影響: なし。`PINNED_PI`・`managed-pi/host.ts`・`install.sh`・manifest は変えない。新しい依存は足さない。
- 既存の同梱スキル 5 本と `openspec/specs/output-language` 以外の spec は変えない。
