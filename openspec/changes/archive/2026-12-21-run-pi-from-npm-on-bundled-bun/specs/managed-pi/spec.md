# Spec Delta

## ADDED Requirements

### Requirement: managed 一式の Pi の npm 版
システムは、managed 一式の Pi を、spirits のリリース工程で組み立てた npm 版 `@earendil-works/pi-coding-agent` の依存ツリーとして配布しなければならない。(SHALL)
リリース工程は、その Pi 版について Pi 公式インストーラが使う `package.json` と `package-lock.json` を固定的に使い、`npm ci --ignore-scripts --omit=dev --include=optional` で依存を導入して `node_modules` を tar.gz にする。(MUST)
manifest はその tar.gz の SHA256 を固定し、導入・起動時の検証・repair は既存の取得・検証・repair の規則で扱わなければならない。(MUST)
利用者の側で npm または registry を使わせてはならない。(MUST NOT)

#### Scenario: 一式の Pi の導入
- **WHEN** managed 一式を導入する
- **THEN** 固定した npm の tar.gz が取得され、その SHA256 が manifest の値と照合され、一式に配置される

#### Scenario: Pi のチェックサム不一致
- **WHEN** 取得した npm の tar.gz の SHA256 が manifest の値と一致しない
- **THEN** 配置は行われず、既存の導入済み一式は変更されず、終了コードは非ゼロになる

#### Scenario: repair が Pi を復旧する
- **WHEN** 一式の Pi が欠落している状態で同じ版を repair する
- **THEN** 固定した npm の tar.gz が再配置され、managed 経路が再び起動できる

#### Scenario: 利用者の npm 非依存
- **WHEN** 利用者が spirits を導入し、managed 経路で起動する
- **THEN** npm も registry も呼ばれず、取得は spirits のリリース資産から行われる

### Requirement: Pi の起動時の環境隔離
システムは、managed 経路で Pi を起動するとき、一式の Bun に `--no-env-file` と、一式に置いた空の設定ファイルを指す `--config` を渡さなければならない。(SHALL)
これにより、利用者のプロジェクトの `.env` と `bunfig.toml` が Pi のプロセスに効かない。(MUST)
この挙動は、Pi をコンパイル済みバイナリとして起動していた頃と同じでなければならない。(MUST)

#### Scenario: プロジェクトの .env を読まない
- **WHEN** 利用者のプロジェクトに `.env` があり、managed 経路で Pi を起動する
- **THEN** Pi のプロセスはその `.env` を読まない

#### Scenario: プロジェクトの bunfig.toml を読まない
- **WHEN** 利用者のプロジェクトに `bunfig.toml` があり、managed 経路で Pi を起動する
- **THEN** Pi のプロセスはその `bunfig.toml` を読まない

#### Scenario: 空の設定ファイルの配置
- **WHEN** managed 一式を導入する
- **THEN** 一式に空の設定ファイルが置かれ、Pi の起動時にそれが `--config` で渡される

### Requirement: npm 版 set の識別と移行
システムは、npm 版 Pi の managed 一式の set id を、コンパイル済みバイナリを Pi として使っていた set のものとは別の値にしなければならない。(SHALL)
コンパイル済み起動役は、current の set が動作中の起動役のリリースが導入する set でないとき (id が異なる、または導入時の状態が Bun の digest を記録しない)、未導入として同じリリースから manifest を取り直して導入しなければならない。(MUST)
未コンパイル実行は取得せず、`spirits managed-pi install` または `SPIRITS_MANAGED_PI_MANIFEST_URL` による導入方法を表示して非ゼロで終了しなければならない。(MUST)
同じ id の set が検証を通らないときは起動せず、理由と復旧手順を表示して非ゼロで終了する。(MUST)

#### Scenario: set id の区別
- **WHEN** npm 版の managed 一式を導入する
- **THEN** set id はコンパイル済みバイナリを Pi として使っていた set のものとはならず、両者は別のディレクトリに置かれる

#### Scenario: 既定経路の移行
- **WHEN** コンパイル済みバイナリを Pi として使う set が current の状態で既定経路を起動する
- **THEN** その set は未導入として扱われ、動作中の起動役と同じリリースから npm 版の set が導入されてから Pi が起動する

#### Scenario: 隔離経路の移行
- **WHEN** コンパイル済みバイナリを Pi として使う set が current の状態で隔離経路を起動する
- **THEN** 既定経路を起動しなくても、動作中の起動役と同じリリースから npm 版の set が導入されてから Pi が起動する

#### Scenario: Bun の記録が無い set の再導入
- **WHEN** set id は一致するが導入時の状態が Bun の実行ファイル digest を記録しない set でコンパイル済み起動役を起動する
- **THEN** その set は未導入として扱われ、動作中の起動役と同じリリースから再導入されてから Pi が起動する

#### Scenario: 未コンパイルでの移行しない
- **WHEN** コンパイル済みバイナリを Pi として使う set が current の状態でソースから起動する
- **THEN** 取得は行われず、導入方法が表示され、終了コードは非ゼロになる

#### Scenario: 検証を通らない set の非起動
- **WHEN** 同じ id の set が検証を通らない状態で隔離経路を起動する
- **THEN** Pi は起動せず、理由と復旧手順が表示され、終了コードは非ゼロになる

### Requirement: npm 版 set の起動前の整合性検証
システムは、npm 版 set の起動前に、一式に置いた空の設定ファイルの内容が記録された値と一致することを確認しなければならない。(MUST)
システムは、実行される npm ツリーの整合性を実行前に確認し、実際の読み込み先が改変されているときは Pi を起動してはならない。(MUST)
システムは、npm 版 set の起動時に、Bun の実行ファイル digest の記録と照合を必須としなければならない。(MUST)

#### Scenario: 空の設定ファイルの内容の照合
- **WHEN** 空の設定ファイルの内容が記録された値と異なる set で managed 経路を起動する
- **THEN** Pi は起動せず、理由と復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: 実際の読み込み先の改変
- **WHEN** 実行される npm ツリーの読み込み先が記録された値と異なる set で managed 経路を起動する
- **THEN** Pi は起動せず、理由と復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: Bun の記録の必須
- **WHEN** Bun の実行ファイル digest を記録しない set で managed 経路を起動する
- **THEN** Pi は起動せず、明示更新の案内が表示され、終了コードは非ゼロになる

## MODIFIED Requirements

### Requirement: 単一の managed 起動
システムは、コンパイル済み・未コンパイルを問わず、`spirits` の既定の起動経路として managed を起動しなければならない。(SHALL)
managed の起動は、検証済みの一式の Bun で専用 Pi の npm エントリーポイントを起動し、spirits 拡張 bundle をその引数で読み込む。(SHALL)
既定経路は PATH 上の `pi`、システムの `pi`、フォークの実行ファイルを使用してはならない。(MUST)
一式が未導入のときの扱いは「既定経路の一式の欠落と失敗時の挙動」に従う。(SHALL)

#### Scenario: 既定の起動
- **WHEN** `SPIRITS_ROUTE` を設定せずにコンパイル済み `spirits` を起動する
- **THEN** 検証済みの一式の Bun で専用 Pi が spirits 拡張 bundle とともに起動する

#### Scenario: 未コンパイル実行
- **WHEN** managed の一式を導入済みの環境で、ソースから `bun packages/spirits/bin/spirits.ts` を起動する
- **THEN** 導入済みの managed ホストを検証して起動する

### Requirement: managed 一式の Bun の取得と検証
システムは、managed 一式に、固定した版と SHA256 を持つ Bun を加えなければならない。(SHALL)
Bun の版と SHA256 は、ホストの版と同じ固定値の場所に置き、manifest の生成と検証が同じ値を読まなければならない。(MUST)
Bun の配布物は spirits のリリース資産として提供し、導入と repair は npm registry を要求してはならない。(MUST)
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
その digest を記録しない旧形式の set は起動せず、`spirits managed-pi update` を含む明示更新の案内を示して非ゼロで終了しなければならない。(SHALL)

#### Scenario: Bun の欠落時の起動拒否
- **WHEN** Bun の実行ファイル digest を記録する set で、`<set>/bun` が欠落しているか改変された状態で起動する
- **THEN** Pi は起動せず、`spirits managed-pi repair` を含む復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: 旧形式の set は Bun 無しで起動する
- **WHEN** Bun の実行ファイル digest を記録しない旧形式の set で `spirits managed-pi -- --version` を起動する
- **THEN** Pi は起動せず、`spirits managed-pi update` を含む明示更新の案内が表示され、終了コードは非ゼロになる

#### Scenario: 旧形式の保存済み manifest の再導入
- **WHEN** `bun` を持たない保存済み manifest の set で既定経路を起動する
- **THEN** 起動中バイナリのリリースから manifest を取得・検証して再導入し、`<set>/bun` が配置される

### Requirement: managed 経路の tsrepl 子の Bun
システムは、managed 経路で起動した tsrepl の子プロセスを一式の Bun で起動し、managed 一式が無い実行では実行中の Bun (process.execPath) で起動しなければならない。(SHALL)
Bun の実行ファイル digest を記録しない旧形式の set の managed 経路は起動しないため、その set の子は起動しない。(MUST)
子の起動引数と、標準入力で本体を渡す仕組みは変えてはならない。(MUST)

#### Scenario: managed 経路の子は一式の Bun
- **WHEN** managed 経路で tsrepl のセルを実行する
- **THEN** セルを実行する子プロセスは一式の Bun で起動する

#### Scenario: 一式が無い実行の子
- **WHEN** managed 一式が無い実行 (開発時の bun test など) で tsrepl のセルを実行する
- **THEN** 子プロセスは実行中の Bun (process.execPath) で起動する

#### Scenario: 旧形式の set の子
- **WHEN** Bun の実行ファイル digest を記録しない旧形式の set の managed 経路で tsrepl のセルを実行しようとする
- **THEN** managed 経路は起動せず、子プロセスも起動しない
