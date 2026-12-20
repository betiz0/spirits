# Apply summary

- Change: reinforce-output-language
- Progress: 7/7

## 1. 出力言語の値と言語名

- Completed tasks: 1.1, 1.2

### Decisions
- `resolveOutputLanguageName` は `LOCALE_TAG_PATTERN` を `config.ts` のファイル内定数のまま使い、値の受理と名前解決を同ファイルに閉じ込めた(design D2 の指定どおり)。
- `en` は `Intl.DisplayNames` の英語名・現地語名がともに `English` なので 1 つに畳まれる。

### Deviations from design
なし。

### Interfaces for later chunks
- 追加: `packages/spirits/src/config.ts` の `resolveOutputLanguageName(language: string): string`。
- 削除: `packages/spirits/src/harness/install.ts` の `isEnglishLanguage` と `BASE_LANGUAGE_ENGLISH`。
- 節 `spirits_output_language` は 5 行・キー不変。2.2 の `context_with_system` は同ファイルに追加。
- 注意: `test/extension-degradation.test.ts` の既存ケース(`en_US`・`en`・`japanese` で節が無い)は今回の挙動変更で失敗する。2.3 の対象。

### Remaining issues
なし。1.1・1.2 は `bun test test/config.test.ts`・`bun test test/harness-install.test.ts` が pass、`bun run check` も 0 件。

## 2. 再掲

- Completed tasks: 2.1, 2.2, 2.3

### Decisions
- `context_with_system` の処理を `appendToLastMessage(messages, text)` に閉じ込めた。本文が `string` でも配列でも同じ複製を作り、`"content" in last` で本文を持たないメッセージ(`bashExecution` など)を落として `undefined` を返す。
- 再掲の言語名は節と同じく `resolveOutputLanguageName` を通し、`ja_JP` → `Japanese (Japan) / 日本語 (日本)` を名乗る。
- テストの境界確認は `SessionManager.open` の実ファイルセッションで組み、`/spirits-clear` の `context` ハンドラの出力をそのまま `context_with_system` に渡した。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/harness/install.ts`: ファイル内関数 `outputLanguageReminder(language)` と `appendToLastMessage(messages, text)`。`registerContinualHarness` は `outputLanguage !== undefined` のときだけ `context_with_system` を登録する。
- `packages/spirits/test/host/fake-pi.ts`: `fakeContextWithSystemEvent(messages, partial)`(`ContextWithSystemEvent` を返す)。
- `packages/spirits/test/harness-install.test.ts`: test-local `FakePi` に `contextHandlers` と `on("context_with_system", ...)` の Overload。

### Remaining issues
なし。検証: `bun run check` 0 件、`bun test test/harness-install.test.ts`(21 pass)・`bun test test/extension-degradation.test.ts`(35 pass)、`bash scripts/test-clean-env.sh check test` 2537 pass / 0 fail。

## 3. 文書と全体確認

- Completed tasks: 3.1, 3.2

### Decisions
- README の `output.language` 行を、任意の空でない文字列の受理、英語でも節と再掲を足すこと、ロケール形式は英語名/現地語名の並べ(同一なら 1 つ)、形式外と名前の無いタグは原文、再掲はセッションに保存しない旨に書き換えた。

### Deviations from design
なし。

### Interfaces for later chunks
なし(文書のみ)。3.2 の検証は `bash scripts/test-clean-env.sh check test`(2537 pass / 0 fail)と `openspec validate reinforce-output-language --strict`(valid)。

### Remaining issues
なし。

## Changed files

- packages/spirits/src/config.ts
- packages/spirits/src/constants.ts
- packages/spirits/test/config.test.ts
- packages/spirits/src/harness/install.ts
- packages/spirits/test/harness-install.test.ts
- openspec/changes/reinforce-output-language/tasks.md
- packages/spirits/test/host/fake-pi.ts
- packages/spirits/test/extension-degradation.test.ts
- packages/spirits/README.md
