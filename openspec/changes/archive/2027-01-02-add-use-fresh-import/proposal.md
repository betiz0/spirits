# Proposal

## Why

`use()` は `import(target)` をするだけで、一度読んだモジュールは子プロセスのモジュールキャッシュに残る。セルで `./x.ts` を直して再度 `use("./x.ts")` しても古い値が返り、直したにもかかわらず古い結果を見て誤判断する。Bun 1.5.0 の単体スクリプトで、同じ URL の再 import は古い値、`?x=1` を付けると本体だけが新しくなり依存先は古いままであることを確認した。

## What Changes

- `use(spec, options?)` に `fresh: true` を追加する。指定したときだけ、指定子本体と、相対 import で直接または間接にたどれる依存先をディスクから読み直す。`node_modules` 配下のモジュールが import する先は読み直さない。
- オプションなしの `use(spec)` は、セルの終了後に完了する場合も含めて従来どおりで、モジュールキャッシュを使い回す。`fresh` の結果はこのキャッシュを置き換えないため、編集後は毎回 `fresh: true` を付ける。
- `fresh` は `node:` / `bun:` の組込には効果を持たない(組込は再評価できないため、通常の import と同じ結果を返す)。
- `resolveImportTarget` の許可範囲は変えない。`fresh` は許可済みの指定子に対してのみ効き、依存先をたどるかどうかも通常の import と同じ解決結果に留まる。
- `globalThis` と `_` など、セル間で既に保持されている状態は `fresh` でも初期化しない。
- tsrepl のツール説明に、編集後は `fresh: true` を使うことを追記し、`use()` を説明する文書も合わせる。
- まず、実際の子プロセス内で「編集しても古い値が返る」現状を再現するテストを置き、次に `fresh` の振る舞いを同一の子プロセスで検証する。

対象外: ファイル監視による自動再読み込み、`use()` の許可範囲の拡大。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `tsrepl`: `use()` の要求に `fresh: true` による再読み込みを追加し、ツール説明に編集後の `fresh` の案内を追加する。

## Impact

- `packages/spirits/src/repl/hostfns.ts`: `use` の第 2 引数を扱い、cwd 相対の import を新規ファイルに渡す。
- `packages/spirits/src/repl/` 配下に `fresh` 用のモジュール解決と import の排他を置く(新規ファイル 1 つ。`spirits:repl` 層に属する)。
- `packages/spirits/src/tools.ts`: `TSREPL_DESCRIPTION` に編集後の `fresh` 案内を追記する。
- `packages/spirits/test/child-entry.test.ts`: 実際の子プロセスで現状のキャッシュ挙動を再現するテストと、`fresh` のテストを追加する。
- `packages/spirits/test/hostfns.test.ts`: `use()` の引数扱いと `resolveImportTarget` の既存挙動を確認する。
- `packages/spirits/test/fresh-import.test.ts` (新規): 読み直す範囲と import の排他を単体で確認する。
- `packages/spirits/test/tools.test.ts`: ツール説明の案内を確認する。
- `docs/spirits-m1-repl.md` §3・§5、`packages/spirits/README.md` の「既知の制約」: `fresh` の書き方と範囲を追記する。
- アーキテクチャ規約: 新規ファイルは `packages/spirits/src/repl/` に置くため `registry:layer-members` は変更しない。`registry:complexity` と `registry:duplication` も変更しない見込みとする。検査は `bun test` の規約テスト(`architecture-conventions.test.ts` と `complexity-ratchet.test.ts`)で行う。
- ホストの公開面への依存: `@earendil-works/pi-coding-agent`、`@earendil-works/pi-tui` のどの exports も追加で使わない。deep import も行わない。
- 固定値・配布物: `src/managed-pi/host.ts`、`src/constants.ts` の `PINNED_PI`、`dist` の生成物、インストール手順には影響しない。追加の外部依存もしない。
