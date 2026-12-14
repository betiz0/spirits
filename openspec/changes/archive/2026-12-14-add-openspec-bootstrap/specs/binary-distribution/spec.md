# Spec Delta

## ADDED Requirements

### Requirement: インストーラによる OpenSpec の導入

インストーラは、OpenSpec の実行ファイルが既に無いと確認できた場合に限り、導入するかを 1 回だけ尋ねなければならない。(SHALL)
確認は、実行ファイルを配置した経路と、配置をやめて修復・既存維持で終わる経路のどちらでも行わなければならない。(SHALL)
インストーラが使う起動役が `openspec` のサブコマンドを持つこと、および制御端末が利用できることを確認できたときだけ尋ね、どちらかが確認できなければ尋ねない。(MUST NOT)
同意が得られたときに限って、インストール済みの起動役の OpenSpec 導入サブコマンドを呼び出して配置しなければならない。(SHALL)
同意が無い場合、インストーラは OpenSpec を配置してはならない。(MUST NOT)
OpenSpec の導入が失敗しても、インストーラの終了コードと `~/.spirits/bin/spirits` と managed の一式を変えてはならない。(MUST)

#### Scenario: 同意したときだけ配置する

- **WHEN** 対話端末がある環境でインストーラを実行し、OpenSpec の導入に同意する
- **THEN** 起動役のサブコマンドが呼ばれ、`~/.spirits/bin/openspec` が実行ファイルとして存在し、インストールは成功して終わる

#### Scenario: 最新のため配置しない実行でも確認する

- **WHEN** `VERSION` を指定せず、インストール済み版が最新なので配置を行わない実行を対話端末で実行する
- **THEN** 導入の確認は表示され、同意すれば配置が起き、インストールは成功して終わる

#### Scenario: 導入済みなら聞かない

- **WHEN** `~/.spirits/bin/openspec` が存在する環境でインストーラを実行する
- **THEN** 導入の確認は表示されず、既存の `~/.spirits/bin/openspec` は変更されない

#### Scenario: 起動役がサブコマンドを持たない場合は聞かない

- **WHEN** 配置された起動役の help が `openspec install` を示さない環境でインストーラを実行する
- **THEN** 導入の確認は表示されず、`~/.spirits/bin/openspec` は作られない

#### Scenario: 拒否すれば配置しない

- **WHEN** 対話端末がある環境でインストーラを実行し、OpenSpec の導入に同意しない
- **THEN** `~/.spirits/bin/openspec` は作られず、インストールは成功して終わる

#### Scenario: 非対話では聞かない

- **WHEN** 標準入力が端末でなく `/dev/tty` も使えない環境でインストーラを実行する
- **THEN** 導入の確認は表示されず、`~/.spirits/bin/openspec` は作られず、終了コードは 0 である

#### Scenario: 導入の失敗は本体に影響しない

- **WHEN** 同意したが OpenSpec のダウンロードまたは検証が失敗する
- **THEN** 理由が表示され、`~/.spirits/bin/spirits` と `~/.spirits/managed-pi` は有効なまま残り、実行ファイルの配置と managed の導入はやり直されていない

### Requirement: 起動役による OpenSpec 実行ファイルの配置

起動役は、`spirits openspec install` の指定を受けて、固定した URL の standalone アーカイブをダウンロードし、そのアーカイブのバイト列を固定した sha256 と検証した場合に限り、中身の `openspec` を `~/.spirits/bin/openspec` へ配置しなければならない。(SHALL)
検証に失敗した場合、起動役は非ゼロで終了し、既存ファイルを作成・変更してはならない。(MUST)
このサブコマンドをホストの CLI 解釈へ透過してはならない。(MUST NOT)
配置に成功した場合、起動役は次の 3 つを別の事実として案内に表示しなければならない。(SHALL) 配置した実行ファイルの場所、`PATH` 上で配置先より先に解決される別の `openspec` があればその場所、および OpenSpec ではなくホストへ入力を渡すには `spirits -- openspec …` を使うこと。前者を後者の代わりに提示しない。

#### Scenario: 検証成功で配置

- **WHEN** `spirits openspec install` を実行し、ダウンロードしたアーカイブが固定した sha256 と一致する
- **THEN** `~/.spirits/bin/openspec` が実行可能ファイルとして存在し、終了コードは 0 である

#### Scenario: 検証失敗では配置しない

- **WHEN** ダウンロードしたアーカイブが固定した sha256 と一致しない状態で `spirits openspec install` を実行する
- **THEN** 終了コードは非ゼロになり、`~/.spirits/bin/openspec` は作成されず、既存があれば元の内容のまま残る

#### Scenario: 未知のサブコマンドを拒否する

- **WHEN** `spirits openspec list` を実行する
- **THEN** 使い方を示すメッセージが出て終了コードは非ゼロになり、ファイルは作られない

#### Scenario: ほかの場所の openspec との関係を案内する

- **WHEN** `PATH` の先に spirits の配置先より先に解決される `openspec` がある環境で `spirits openspec install` が成功する
- **THEN** 案内は配置した実行ファイルの場所と先に解決される別の `openspec` の場所をそれぞれ示し、ホストへ入力を渡す手段として `spirits -- openspec …` を別に挙げる

## MODIFIED Requirements

### Requirement: コンパイル済み spirits の起動

システムは、コンパイル済み `spirits` の既定の起動経路で、検証済みのホスト Pi 一式を起動し、そのホストが spirits 拡張 bundle を読み込まなければならない。(SHALL)
起動役はホストのソースやパッケージを実行ファイルに内包してはならない。(MUST)
システムは、自己更新として処理する `update`、`spirits managed-pi`、`spirits openspec`、`--version` / `-v`、`--help` / `-h` を除き、`spirits` に渡された CLI 引数を `--` なしでそのままホストの CLI 解釈へ渡さなければならない。(SHALL)
`--` を指定した場合、起動役は `--` より後の引数を解釈せず、`--` を除いてホストへ渡さなければならない。(SHALL)
`SPIRITS_ROUTE=fork` が設定されている場合の扱いは「既定経路の起動役の分岐」に従う。(SHALL)

#### Scenario: 引数なし起動
- **WHEN** コンパイル済み `spirits` を引数なしで起動する
- **THEN** 検証済みのホスト Pi が起動し、セッションで `tsrepl` が有効なツールとして登録されている

#### Scenario: 起動役はホストを内包しない
- **WHEN** コンパイル済み `spirits` の実行ファイルを調べる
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

### Requirement: 後段フェーズ機能への非依存

コンパイル用エントリとインストーラは、M3 以降の機能(rlm、Continual Harness、Phase 2)を import・参照してはならない。(MUST)
コンパイル用エントリは、「起動役の版と自己更新を処理する」責務、「ホスト一式の導入状態を確認し、検証して起動する」、「OpenSpec の実行ファイルを配置する」、「`--help` / `-h` の help を出す」責務だけを持ち、拡張内にどのツールが登録されているかを知ってはならない。(MUST)
インストーラは、バイナリの内部構成や同梱機能に依存してはならず、リリース成果物の名前とチェックサム、`--version` の表示結果、および配置した起動役が受け付けるサブコマンドの表示 (`--help`) にだけ依存しなければならない。(SHALL)

#### Scenario: 後段機能の非参照
- **WHEN** コンパイル用エントリとインストーラの参照を列挙する
- **THEN** rlm / harness / phase2 のモジュールやコマンドへの参照が存在しない

#### Scenario: 登録内容に依存しない起動
- **WHEN** コンパイル用エントリのソースを確認する
- **THEN** 登録済みツールの名前・一覧を参照する記述が存在しない

#### Scenario: 導入確認は起動役の表示で判断する
- **WHEN** インストーラが OpenSpec の導入確認を出すかどうかを判定する箇所を確認する
- **THEN** 配置先に `openspec` が無いこと、配置した起動役の `--help` がサブコマンドを示すこと、`/dev/tty` が開けることを確認して決め、managed の中身や拡張の登録を読まない

### Requirement: アンインストールの案内

インストーラは、`--uninstall` 指定時に、`~/.spirits/bin/spirits`、`~/.spirits/managed-pi`、`~/.spirits/agent/`、および導入済みなら `~/.spirits/bin/openspec` を削除するコマンドを標準出力へ案内しなければならない。(SHALL)
共有領域 (`~/.agents/skills/` など) は削除対象に加えたり、その一括削除を案内してはならない。(MUST NOT)
`--uninstall` 指定時、インストーラはファイルとディレクトリを変更してはならず、shell rc を編集してはならず、ネットワークアクセスを行わず、`curl` / `sha256sum` を要求してはならない。(MUST)
`--uninstall` は、対象が存在しない場合も終了コード 0 で終わらなければならない。(SHALL)

#### Scenario: 削除案内の出力
- **WHEN** `--uninstall` を指定してインストーラを実行する
- **THEN** `~/.spirits/bin/spirits`、`~/.spirits/managed-pi`、`~/.spirits/agent/` を削除するコマンドが出力され、終了コードは 0 になり、インストール済みファイルとデータディレクトリは変更されない

#### Scenario: OpenSpec を導入している場合の案内
- **WHEN** `~/.spirits/bin/openspec` が存在する環境で `--uninstall` を実行する
- **THEN** そのファイルを削除するコマンドが出力に含まれ、`~/.agents/skills/openspec-*` を消すような行は含まれない

#### Scenario: OpenSpec を導入していない場合の案内
- **WHEN** `~/.spirits/bin/openspec` が存在しない環境で `--uninstall` を実行する
- **THEN** OpenSpec に関する行は出力に含まれず、終了コードは 0 になる

#### Scenario: 未インストールでの案内
- **WHEN** `spirits` が配置されていない環境で `--uninstall` を実行する
- **THEN** 案内が表示され、終了コードは 0 になる

#### Scenario: 依存コマンドなしでの案内
- **WHEN** `PATH` 上に `curl` も `sha256sum` も無い Linux x86_64 環境で `--uninstall` を実行する
- **THEN** 案内が表示され、終了コードは 0 になる
