# Proposal

## Why

関数の認知的複雑度は、1 つずつの変更では目立たず増え続ける。`ARCH-DUP` と同じく ratchet で正本の実測値を固定すれば、deep verify を待たず apply の全件テストで増加を検知し、その場で直せる。deep verify は全件テストの結果をそのまま使うため、別の検査を追加する必要はない。

## What Changes

- `docs/architecture/convention-registry.md` に規約 `ARCH-COMPLEXITY`(強度 `SHALL`)の節と、機械可読部 `json registry:complexity`(しきい値 15、15 を超える関数の件数、最大値)を追加する。件数と最大値には実装時の実測値(2026-12-27 の main で 59 件、最大 54)を書く。
- 正本の「例外」に、これらの値を上げてよいのは 1 回直しても収まらず理由を change の `design.md` に書いたときだけ、と記載する。
- `packages/spirits/src` の `.ts` を対象に、導入済み Biome 2.3.5 の `noExcessiveCognitiveComplexity` で計測する検査専用の Biome 設定を追加する。整形とほかの lint 規則は切り、ルートの `biome.json` と依存は変えない。
- 複雑度を `checkArchitectureConventions` とは別の入口で測り、`packages/spirits` の `bun test` に含める。件数または最大値が正本を超えたら失敗し、`ARCH-COMPLEXITY`、正本の値と現在の値、15 を超える関数の場所と値を報告する。下回ったときは `ARCH-DUP` と同じく正本の値を下げるよう報告して失敗する。
- 検査自身のテストを、違反ありと違反なしのフィクスチャを 1 つずつ置いて追加する。既存フィクスチャの正本(約 30 個)は書き換えない。

## Capabilities

### New Capabilities

- (なし)

### Modified Capabilities

- `architecture-conventions`: 関数の認知的複雑度の ratchet 規約 `ARCH-COMPLEXITY` と、その検査・フィクスチャ検証を追加する。

## Impact

- 正本: `docs/architecture/convention-registry.md`(`ARCH-COMPLEXITY` の節と `registry:complexity`)。
- 検査: `packages/spirits/test/` 配下の新しい入口・テスト・2 つのフィクスチャと、検査専用の Biome 設定ファイル。`checkArchitectureConventions` と既存フィクスチャの正本、ルートの `biome.json` は変更しない。
- 実行: `cd packages/spirits && bun test` に組み込まれるため、apply の全件テストと deep verify の B-1 で同じ結果が使われる。
- ホストの公開面への依存(使う exports): 変更なし。 `@earendil-works/*` の import は追加せず、既存の固定ホスト依存のバージョンも変えない。
- 固定値・配布物への影響: しきい値 15・件数・最大値は `registry:complexity` に置き、計測用のしきい値 15 は検査専用の Biome 設定に置く。検査は Biome が報告する上限と正本のしきい値を照合し、`packages/spirits/src/constants.ts` や配布スクリプトには複製しない。依存(`bun.lock`)、バンドル、バイナリへの影響はなし。
