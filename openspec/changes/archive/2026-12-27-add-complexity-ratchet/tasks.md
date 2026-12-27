# Tasks

## 1. 計測専用の Biome 設定

待つグループ: なし

- [x] 1.1 `packages/spirits/test/architecture/biome-complexity.json` を追加し、`linter.rules.recommended: false`、`formatter.enabled: false`、`complexity.noExcessiveCognitiveComplexity` のみ `level: "warn"` / `maxAllowedComplexity: 15`、`files.includes: ["**/*.ts"]` を設定する。検証: リポジトリルートを cwd にして `bunx biome lint --config-path=<専用設定の絶対パス> --max-diagnostics=none --colors=off packages/spirits/src` を実行し、終了コード 0、stderr が `lint/complexity/noExcessiveCognitiveComplexity` の診断だけを出し、直後の `Excessive complexity of <N> detected (max: 15).` から 130 ファイル・59 件・最大 54 が読めること(Biome 2.3.5、commit `eb83845c1` の実測)。`--config-path` は絶対パスが必要で、リポジトリルートから相対パスで渡すと `Found a nested root configuration` で終了コード 1 になり計測できない。`--max-diagnostics=none` が必要で、既定では 20 件で打ち切られる。`--reporter` は付けず既定出力を使い、診断は stderr、集計は stdout から読む。

## 2. 別入口の複雑度検査とフィクスチャテスト

待つグループ: 1

- [x] 2.1 `packages/spirits/test/architecture/registry.ts` の `extractBlocks` を、取り出すブロック名を引数で受け取る形にして公開し、`loadRegistry` は従来どおり `REGISTRY_BLOCKS` を渡す(`REGISTRY_BLOCKS`、`REPORTABLE_RULE_IDS`、既存フィクスチャは変えない)。`packages/spirits/test/architecture/complexity.ts` に正本読み込みと `checkComplexityRatchet(repoRoot, registryPath)` を実装し、公開した `extractBlocks` を再利用する。`json registry:complexity` の `threshold` / `count` / `max` と `ARCH-COMPLEXITY` の節(5 項目)を検証し、ブロックが無いか値の型が不正なら正本の形式の誤りとして失敗する。専用設定の Biome をリポジトリルートを cwd にして `packages/spirits/src` へ実行し、stderr から `path:line:col` と複雑度を集める。終了コードが 0 以外、想定外の診断カテゴリ、または `(max: 15)` の不一致は計測失敗として扱い、0 件と数えて正本の値を下げるよう報告しない。count・max の一致/超過/下回を判定して `ARCH-COMPLEXITY`・正本と現在の値・15 超の全関数の場所と値、または `ARCH-DUP` と同じ下げるよう報告を返す。検証: 2.3 のテストが通る。
- [x] 2.2 違反ありフィクスチャ `packages/spirits/test/fixtures/architecture/complexity-above/` と違反なしフィクスチャ `packages/spirits/test/fixtures/architecture/complexity-clean/` を 1 つずつ追加する。各々 `packages/spirits/src/` と同じ相対パスに `.ts` を置き、前者は 15 を超える関数を 1 つ、後者は 15 以下の関数だけを含む。検証: 既存フィクスチャの正本(約 30 個)が無変更で、両フィクスチャが既存の `tsconfig.json` / `packages/spirits/tsconfig.json` の `exclude` に入っていること(`bun run check` が exit 0)。
- [x] 2.3 `packages/spirits/test/complexity-ratchet.test.ts` を追加し、違反あり・違反なしのフィクスチャを 1 つずつ使って超過・下回・一致の 3 場合と報告内容(`ARCH-COMPLEXITY`、正本と現在の値、場所と値、下げるよう報告)を検証する。さらに、不正な正本の文字列を与えたときに正本の形式の誤りとして失敗することと、存在しない対象ディレクトリを渡したときに計測の失敗として失敗することを各 1 ケースずつ検証する(フィクスチャは増やさない)。検証: `cd packages/spirits && bun test test/complexity-ratchet.test.ts` が全件成功する。

## 3. 規約正本への追加と全体確認

待つグループ: 1, 2

- [x] 3.1 `docs/architecture/convention-registry.md` に `## ARCH-COMPLEXITY:` の節(強度 `SHALL`、内容、例外、判定方法、根拠)と `json registry:complexity`(しきい値 15、実測の件数、実測の最大値)を追加する。例外には「1 回直しても収まらず、その理由を change の `design.md` に書いたときだけ値を上げてよい」と書く。検証: `cd packages/spirits && bun test` 全体、`bun run check`、`openspec validate add-complexity-ratchet --strict` がいずれも exit 0 で、実リポジトリの複雑度検査が通る。
- [x] 3.2 全体確認をおこなう。検証: `cd packages/spirits && bun test` とルートの `bun run check` がいずれも exit 0 になること。
