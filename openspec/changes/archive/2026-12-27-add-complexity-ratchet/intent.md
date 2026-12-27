# 意図

## Anchor

1. 関数の複雑さが増え続けるのを止める検査を、アーキテクチャ規約に 1 つ足す。
2. apply の全件テストで増加に気づいて直せるようにし、deep verify は同じ検査の結果をそのまま使う。
3. 規約 ID は `ARCH-COMPLEXITY`、強度は `SHALL`。`docs/architecture/convention-registry.md` に規約の節と機械可読部 `registry:complexity` を足す。
4. `registry:complexity` はしきい値 15、15 を超える関数の件数、最大値の 3 つを持ち、件数と最大値には実装時の実測値を書く(2026-12-27 の main では 59 件、最大 54)。
5. 対象は `packages/spirits/src` の `.ts`。計測は導入済み Biome の `noExcessiveCognitiveComplexity` を使い、この検査専用の設定を置いて整形とほかの lint 規則は切る。ルートの `biome.json` は変えず、依存も足さない。
6. 検査は `packages/spirits` の `bun test` に含める。件数か最大値が正本の値を超えたら失敗し、規約 ID、正本の値と現在の値、15 を超える関数の場所と値を出す。下回ったときは `ARCH-DUP` と同じく、正本の値を下げるよう報告して失敗する。
7. 複雑度は `checkArchitectureConventions` とは別の入口で測り、既存フィクスチャの正本(約 30 個)は書き換えない。
8. 正本の値を上げてよいのは、1 回直しても収まらず、その理由を change の `design.md` に書いたときだけとする。この条件は正本の「例外」に書く。
9. 検査自身のテストは、既存要件どおり、違反ありと違反なしのフィクスチャを 1 つずつにする。

## In and Out of Scope

### In scope

- `docs/architecture/convention-registry.md` への `ARCH-COMPLEXITY` の節(強度・内容・例外・判定方法・根拠)と `json registry:complexity` ブロックの追加。
- この検査専用の Biome 設定ファイル、`noExcessiveCognitiveComplexity` の結果を読み、`registry:complexity` と照合して違反を報告する検査コード、および `packages/spirits` の `bun test` への組み込み。
- 違反あり・違反なしのフィクスチャを 1 つずつ用いる検査自身のテスト。超過時と下回時の両方の報告内容の検証を含む。
- `registry:complexity` の値を上げる条件を正本の「例外」に記載すること。条件の成立可否は規約運用上の判断とし、検査は `design.md` の有無を機械的に検証しない。

### Out of scope

- 既にしきい値 15 を超えている関数の書き直し。
- 同梱スキル、`AGENTS.md`、製品コードの変更。deep verify のスキル本文・手順の変更も含め、全件テストの結果をそのまま使う。
- しきい値や件数を、スキルや `AGENTS.md` に目標として書くこと。
- `packages/spirits` への Biome の整形や推奨 lint の適用、ルートの `biome.json` の変更、依存の追加。
- `checkArchitectureConventions` の拡張、および既存フィクスチャの正本(約 30 個)の書き換え。

## Completion Criteria

- `docs/architecture/convention-registry.md` に `## ARCH-COMPLEXITY:` の節と `json registry:complexity` があり、しきい値 15・件数・最大値の 3 値を持ち、件数と最大値が実装時の実測値である。
- 検査専用の Biome 設定が整形とほかの lint 規則を無効にし、`biome.json` と `bun.lock` が無変更である。
- `cd packages/spirits && bun test` が複雑度検査を含めて成功する。既存の約 30 個のアーキテクチャ fixture の正本は無変更である。
- 違反ありフィクスチャで `ARCH-COMPLEXITY`、正本の値、現在の値、15 を超える関数の場所と値を含む失敗、違反なしフィクスチャで通過を確認するテストが 1 つずつ存在する。下回時の報告もテストされる。
- `bun run check` と `openspec validate add-complexity-ratchet --strict` が exit 0 になる。

## Open Questions

- なし。

## Original Request

````markdown
add-complexity-ratchet 関数の複雑さが増え続けるのを止める検査を、アーキテクチャ規約に1つ足す。 deep verifyより前の、applyの全件テストで増加に気づいて直せるようにする。 deep verifyは、同じ検査の結果をそのまま使う。 決まっていること - 規約IDはARCH-COMPLEXITY、強度はSHALL。docs/architecture/convention-registry.mdに 規約の節と、機械可読部registry:complexityを足す。持つ値は、しきい値15、 15を超える関数の件数、最大値の3つ。 - 対象はpackages/spirits/srcの.ts。件数と最大値には実装時の実測値を書く (2026-12-27のmainでは59件、最大54)。 - 計測には、導入済みのBiomeのnoExcessiveCognitiveComplexityを使う。 この検査専用の設定を置き、整形とほかのlint規則は切る。 ルートのbiome.jsonは変えず、依存も足さない。 - 検査はpackages/spiritsのbun testに含める。件数か最大値が正本の値を超えたら失敗し、 規約ID、正本の値と現在の値、15を超える関数の場所と値を出す。 下回ったときはARCH-DUPと同じく、正本の値を下げるよう報告して失敗する。 - 複雑度はcheckArchitectureConventionsとは別の入口で測り、 既存フィクスチャの正本(約30個)は書き換えない。 - 正本の値を上げてよいのは、1回直しても収まらず、その理由をchangeのdesign.mdに 書いたときだけとする。この条件は正本の「例外」に書く。 - 検査自身のテストは、既存要件どおり、違反ありと違反なしのフィクスチャを1つずつにする。 範囲外 - 既にしきい値を超えている関数の書き直し - 同梱スキル、AGENTS.md、製品コードの変更 - しきい値や件数を、スキルやAGENTS.mdに目標として書くこと - packages/spiritsへのBiomeの整形や推奨lintの適用
````
