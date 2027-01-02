# fast-type-check Specification

## Purpose

ローカル開発で型検査を速く回すための入口と、CI・リリースの正本の型検査との関係、Bun の版による制限を定める。速い入口を追加しても、正本の `bun run check` とその検査範囲・終了コードの契約は変えない。

## Requirements

### Requirement: 高速な型チェック入口を提供する
リポジトリはローカル開発用の `bun run check:fast` を提供しなければならない。(SHALL) 対応版では正本と同じく警告も失敗とする Biome 検査、`tsconfig.scripts.json` および `packages/spirits/tsconfig.json` の 2 プロジェクトの型検査をこの順で行い、最初の失敗で停止し、ソースファイルを書き換えてはならない。(MUST) すべての検査に成功した場合だけ終了コード 0 を返し、いずれかが失敗した場合は非ゼロで終了しなければならない。(MUST)

#### Scenario: 型エラーもフォーマット違反もない
- **WHEN** 対応版で型エラーも Biome の警告・違反もないリポジトリで `bun run check:fast` を実行する
- **THEN** 2 プロジェクトの型検査と Biome の検査が実行され、終了コードは 0 になる

#### Scenario: scripts の型エラーを検出する
- **WHEN** 対応版で Biome を通過し、scripts プロジェクト内だけに `string` への数値代入がある状態で `bun run check:fast` を実行する
- **THEN** 入口は非ゼロで終了し、scripts プロジェクトの型エラーが出力に現れ、後続の検査は始まらない

#### Scenario: spirits の型エラーを検出する
- **WHEN** 対応版で先行検査を通過し、spirits プロジェクト内だけに `string` への数値代入がある状態で `bun run check:fast` を実行する
- **THEN** 入口は非ゼロで終了し、spirits プロジェクトの型エラーが出力に現れる

#### Scenario: フォーマット違反を検出する
- **WHEN** 対応版で Biome のフォーマット違反または警告のみがある状態で `bun run check:fast` を実行する
- **THEN** ソースを変更せず、型検査を始めずに非ゼロで終了する

### Requirement: 正本の検査と CI を置き換えない
既存の `bun run check` は Biome と `tsc` による 2 プロジェクトの検査を維持しなければならない。(MUST) CI とリリースの検査は `check:fast` ではなく正本の検査を使わなければならない。(MUST) `check:fast` の追加は正本の検査の対象・終了コードの規則を変えてはならない。(MUST NOT)

#### Scenario: CI は正本の検査を使う
- **WHEN** CI とリリースの workflow の検査手順を調べる
- **THEN** どちらも `bun run check` を使い、`check:fast` では実行されない

#### Scenario: 正本の検査の範囲は変わらない
- **WHEN** ルートで `bun run check` を実行する
- **THEN** 従来どおり Biome、scripts プロジェクト、spirits プロジェクトの順に検査され、失敗時は非ゼロで終了する

### Requirement: Bun の版による入口の制限
`check:fast` は実行中の Bun が 1.5.0 以上の場合に利用できなければならない。(SHALL) Bun 1.5.0 未満では検査を開始せず、必要な Bun の版を示して非ゼロで終了しなければならない。(MUST) 正本の `bun run check` は `package.json` の `engines.bun` が許す下限の Bun 1.4.0 でも引き続き利用できなければならない。(SHALL)

#### Scenario: Bun 1.5.0 以上で利用できる
- **WHEN** Bun 1.5.0 または 1.5.1 で `bun run check:fast` を実行する
- **THEN** 全検査成功なら 0、いずれかの失敗なら非ゼロで終了する

#### Scenario: Bun 1.4.x と下限のプレリリースでは明確に拒否する
- **WHEN** Bun 1.4.0、1.4.99 または 1.5.0-beta.1 で `bun run check:fast` を実行する
- **THEN** Biome も型チェッカーも起動せず、Bun 1.5.0 以上が必要である旨を表示して非ゼロで終了する

#### Scenario: 下限の Bun でも正本の検査は使える
- **WHEN** Bun 1.4.0 で `bun run check` を実行する
- **THEN** 従来の Biome と `tsc` の検査が実行される
