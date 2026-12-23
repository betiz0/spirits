# Spec Delta

## MODIFIED Requirements

### Requirement: コンパイル済み spirits の起動
システムは、インストール済みの `spirits`（シェル入口と起動役 JS）の既定経路で、検証済みのホスト Pi 一式を起動し、 spirits 拡張 bundle を読み込まなければならない。ただし host コマンド語の起動はその読み込み引数を付けない。(SHALL)
起動役のシェル入口と JS payload にホストのソースやパッケージを内包してはならない。(MUST)
起動役が処理する `update`、`spirits managed-pi`、`spirits openspec`、`--version` / `-v`、`--help` / `-h`、拒否する update 引数を除き、`spirits` の CLI 引数を `--` なしでホストへそのまま渡さなければならない。(SHALL)
除去するのは起動役自身の第一引数の `--` だけで、他の `--` は除去せずにホストへ渡す。その後の引数は解釈・分類せず、自己更新・host コマンド起動も行わない。(SHALL)
`SPIRITS_ROUTE=fork` の扱いは「既定経路の起動役の分岐」に従う。(SHALL)

#### Scenario: 引数なし起動
- **WHEN** インストール済みの `spirits` を引数なしで起動する
- **THEN** 検証済みのホスト Pi が起動し、セッションで `tsrepl` が有効なツールとして登録されている

#### Scenario: 起動役はホストを内包しない
- **WHEN** インストール済みの `spirits` のシェル入口と埋め込まれた JS payload を調べる
- **THEN** ホストのソースやパッケージは含まれず、ホストは managed root の固定 artifact から起動される

#### Scenario: CLI 引数の透過
- **WHEN** `spirits --continue` を実行する
- **THEN** `--continue` が書き換えられずにホストの CLI 解釈へ渡る

#### Scenario: 起動役の help
- **WHEN** `spirits --help` を実行する
- **THEN** 起動役自身の help が表示され、終了コード 0 で終わる

#### Scenario: Pi の引数の透過
- **WHEN** `spirits -- --continue` および `spirits -- --session <file>` を実行する
- **THEN** `--` より後がホストへそのまま渡る

#### Scenario: 追加拡張の指定
- **WHEN** ツールを登録する拡張を指定して `spirits -- -e <拡張パス>` を実行する
- **THEN** ホストがその拡張を読み込み、組み込み spirits 拡張のツールに加えてセッションで利用可能になる

#### Scenario: openspec は起動役が受け付ける
- **WHEN** `spirits openspec install` および `spirits -- openspec --help` を実行する
- **THEN** 前者は起動役の OpenSpec 導入が走り、後者は `openspec` と `--help` をその順のまま書き換えずにホストへ渡す

#### Scenario: host コマンド語の拒否
- **WHEN** `spirits install <source>` を実行する
- **THEN** 起動役はコマンド語を理由にホストの起動を拒否しない。ホストは拡張 bundle の読み込み引数を付けずに起動し、`install <source>` がそのまま渡り、成功でも失敗でも終了コードはホストの終了コードになる
- **AND** `spirits mcp add <name> -- <command> <引数>` では第一引数だけを分類し、コマンド語以降の `--` と後続引数は除去されずにホストへ渡る

#### Scenario: bundle 引数が付く起動は従来のまま
- **WHEN** `spirits`、`spirits --continue`、`spirits -- list` を実行する
- **THEN** いずれも拡張 bundle の読み込み引数を付けてホストを起動する

#### Scenario: 区切り後の update は透過
- **WHEN** `spirits -- update --extensions` を実行する
- **THEN** 起動役の自己更新分類を行わず、`--` を除いた引数がホストへ渡る
