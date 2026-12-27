# Spec Delta

## ADDED Requirements

### Requirement: 関数の認知的複雑度の増加を ratchet する

システムは、`packages/spirits/src` 配下の `.ts` の関数について、しきい値 15 を超える認知的複雑度の件数と最大値を数え、しきい値・件数・最大値の 3 値を規約正本の `registry:complexity` に置かなければならない。(SHALL) 件数または最大値が正本の値と一致しないとき失敗しなければならない。(SHALL) 超過時は規約 ID `ARCH-COMPLEXITY`、正本の値と現在の値、および 15 を超える全関数の場所と値を報告し、下回時は `ARCH-DUP` と同じく正本の値を下げるよう報告しなければならない。(SHALL)

#### Scenario: 件数が正本を超えると失敗する
- **WHEN** `registry:complexity` の件数が 59 で、15 を超える関数が 60 件に増えた
- **THEN** 検査は `ARCH-COMPLEXITY`、正本の件数 59 と現在の件数 60、および 15 を超える全関数の場所と値を含めて失敗する

#### Scenario: 最大値が正本を超えると失敗する
- **WHEN** `registry:complexity` の最大値が 54 で、件数は 59 のまま最大値が 55 になった
- **THEN** 検査は `ARCH-COMPLEXITY`、正本の最大値 54 と現在の最大値 55、および 15 を超える全関数の場所と値を含めて失敗する

#### Scenario: 件数または最大値が正本を下回ると失敗する
- **WHEN** 15 を超える関数が 55 件に減った、または最大値が 40 に下がった
- **THEN** 検査は `ARCH-DUP` と同じく `registry:complexity` の該当する値を下げるよう報告して失敗する

#### Scenario: 正本の 3 値と一致すれば通る
- **WHEN** しきい値 15、件数 59、最大値 54 が `registry:complexity` にあり、実測も同じである
- **THEN** 検査は `ARCH-COMPLEXITY` の違反を報告しない

#### Scenario: 正本の registry:complexity が無いか値の型が正しくないと失敗する
- **WHEN** `registry:complexity` が無い、または `threshold` / `count` / `max` の値の型が正しくない
- **THEN** 検査は実測値と照合せず、正本の形式の誤りとして失敗する

#### Scenario: Biome が計測を完了できないときは計測の失敗として失敗する
- **WHEN** Biome が終了コード 0 以外で終わる、または想定した形で診断を読めない
- **THEN** 検査は 0 件と数えず「正本の値を下げる」と報告せず、計測の失敗として失敗する

### Requirement: 正本の値を上げる条件を例外として記録する

規約正本の `ARCH-COMPLEXITY` の「例外」には、件数・最大値を上げてよいのは 1 回直しても収まらず、その理由を change の `design.md` に書いたときだけであることを書かなければならない。(SHALL) この条件は規約の運用上の例外とし、検査は設計書の有無や内容を機械的に検証してはならない。(MUST NOT)

#### Scenario: 値を上げる条件が正本の例外に書かれている
- **WHEN** 規約正本の `ARCH-COMPLEXITY` の節を読む
- **THEN** 「例外」に、1 回直しても収まらず理由を change の `design.md` に書いた場合に限り値を上げてよいことが記載されている

### Requirement: 認知的複雑度だけを測る

システムは、認知的複雑度だけをしきい値 15 で測り、整形とほかの lint 規則の結果を報告してはならない。(SHALL) 計測対象は `packages/spirits/src` 配下の `.ts` に限る。(MUST) ルートの `biome.json` と依存は変更してはならない。(MUST NOT)

#### Scenario: ほかの lint 規則や整形の結果は報告されない
- **WHEN** 対象ファイルを計測する
- **THEN** 認知的複雑度以外の診断や整形の差分は報告されない

#### Scenario: ルート設定と依存を変えずに計測できる
- **WHEN** `packages/spirits` のテストから複雑度の検査を実行する
- **THEN** ルートの `biome.json` と `bun.lock` は変更されず、追加の依存も必要としない

### Requirement: 全件テストに含まれ既存の規約検査とは独立に動く

システムは、複雑度の検査を `cd packages/spirits && bun test` に含めなければならない。(SHALL) 複雑度は既存の規約検査とは独立に動く別の入口で測り、既存フィクスチャの正本は書き換えてはならない。(MUST NOT) deep verify は全件テストの同じ結果をそのまま使う。(SHALL)

#### Scenario: apply の全件テストで増加に気づいて直せる
- **WHEN** 変更によって 15 を超える関数が 1 件増え、`cd packages/spirits && bun test` を実行した
- **THEN** `ARCH-COMPLEXITY` の失敗が全件テストに現れ、deep verify も追加の検査なしに同じ失敗を記録する

#### Scenario: 既存の規約検査とフィクスチャの正本は変わらない
- **WHEN** 複雑度の検査を追加した後に既存のアーキテクチャ規約検査を実行する
- **THEN** 既存の規約検査の入口と既存フィクスチャの正本は変更されず、同じ結果を返す

### Requirement: 検査自身の検出能力を 1 つずつのフィクスチャで検証する

システムは、複雑度の検査自身のテストを、15 を超える関数を含む違反フィクスチャ 1 つと、含まない違反なしフィクスチャ 1 つで構成しなければならない。(SHALL)

#### Scenario: 違反を含むフィクスチャは ARCH-COMPLEXITY で失敗する
- **WHEN** しきい値 15 を超える関数を含むフィクスチャを複雑度の検査に与える
- **THEN** 検査は `ARCH-COMPLEXITY` の違反を報告する

#### Scenario: 違反を含まないフィクスチャは通る
- **WHEN** しきい値 15 を超える関数を含まないフィクスチャを複雑度の検査に与える
- **THEN** 検査は違反を報告しない
