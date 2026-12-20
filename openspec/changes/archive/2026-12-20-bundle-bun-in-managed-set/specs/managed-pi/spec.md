# Spec Delta

## ADDED Requirements

### Requirement: managed 一式の Bun の取得と検証
システムは、managed 一式に、固定した版と SHA256 を持つ Bun を加えなければならない。(SHALL)
Bun の版と SHA256 は、ホストの版と同じ固定値の場所に置き、manifest の生成と検証が同じ値を読まなければならない。(MUST)
導入と repair は、Bun の配布物を取得して固定した SHA256 と照合する。一致しないときは何も配置せず、既存の一式を変更してはならない。(MUST)

#### Scenario: 一式の Bun の導入
- **WHEN** managed 一式を導入する
- **THEN** 固定した Bun の配布物が取得され、その SHA256 が固定値と照合され、一式に配置される

#### Scenario: Bun のチェックサム不一致
- **WHEN** 取得した Bun の SHA256 が固定値と一致しない
- **THEN** 配置は行われず、既存の導入済み一式は変更されず、終了コードは非ゼロになる

#### Scenario: repair が Bun を復旧する
- **WHEN** 一式の Bun が欠落している状態で同じ版を repair する
- **THEN** 固定した Bun が再配置され、managed 経路が再び起動できる

### Requirement: managed 一式の Bun の起動時の検証
システムは、起動時の検証でネットワークを取得せず、展開済みの Bun 実行ファイルの digest を記録された値と照合しなければならない。(MUST)
導入時に Bun の実行ファイル digest を記録した set は、`<set>/bun` の欠落または改変を検出したときに Pi を起動せず、復旧手順を示して非ゼロで終了しなければならない。(MUST)
その digest を記録しない旧形式の set は Bun の検証対象外とし、ネットワークを取得せずに検証を通して起動しなければならない。(SHALL)

#### Scenario: Bun の欠落時の起動拒否
- **WHEN** Bun の実行ファイル digest を記録する set で、`<set>/bun` が欠落しているか改変された状態で起動する
- **THEN** Pi は起動せず、`spirits managed-pi repair` を含む復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: 旧形式の set は Bun 無しで起動する
- **WHEN** Bun の実行ファイル digest を記録しない旧形式の set で `spirits managed-pi -- --version` を起動する
- **THEN** 検証は成功し専用 Pi が起動し、Bun の配布物の取得は発生しない

#### Scenario: 旧形式の保存済み manifest の再導入
- **WHEN** `bun` を持たない保存済み manifest の set で既定経路を起動する
- **THEN** 起動中バイナリのリリースから manifest を取得・検証して再導入し、`<set>/bun` が配置される

### Requirement: managed 経路の tsrepl 子の Bun
システムは、managed 経路で起動した tsrepl の子プロセスを一式の Bun で起動し、managed 一式が無い実行では実行中の Bun (process.execPath) で起動しなければならない。(SHALL)
Bun の実行ファイル digest を記録しない旧形式の set の managed 経路で起動する子も、実行中の Bun (process.execPath) で起動しなければならない。(SHALL)
子の起動引数と、標準入力で本体を渡す仕組みは変えてはならない。(MUST)

#### Scenario: managed 経路の子は一式の Bun
- **WHEN** managed 経路で tsrepl のセルを実行する
- **THEN** セルを実行する子プロセスは一式の Bun で起動する

#### Scenario: 一式が無い実行の子
- **WHEN** managed 一式が無い実行 (開発時の bun test など) で tsrepl のセルを実行する
- **THEN** 子プロセスは実行中の Bun (process.execPath) で起動する

#### Scenario: 旧形式の set の子
- **WHEN** Bun の実行ファイル digest を記録しない旧形式の set の managed 経路で tsrepl のセルを実行する
- **THEN** 子プロセスは実行中の Bun (process.execPath) で起動し、`<set>/bun` の不在を理由に失敗しない
