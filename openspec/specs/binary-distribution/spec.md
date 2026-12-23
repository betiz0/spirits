# binary-distribution Specification

## Purpose

spirits を Linux x86_64 向けの POSIX sh シェル入口と自己完結の起動役 JS payload として提供し、curl ベースのインストーラで導入できるようにする。起動役 JS は、検証済みの managed 一式に同梱する Bun で `--no-env-file` と一式の空設定を指す `--config` を付けて実行し、同じ Bun で公式 Pi と spirits 拡張 bundle を起動する。これにより Bun / Node を持たない環境の利用者が、検証済みの公式 Pi と spirits 拡張 bundle からなる managed 一式をそのまま起動できる。配布するのは起動役、managed 一式、移行専用の Bootstrap 成果物であり、リリースに添付する互換用のテーマ資産は旧版の自己更新が取得するためだけで、新しい起動役・インストーラ・自己更新は使わない。

## Requirements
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

### Requirement: バージョン表示
`spirits --version` と `spirits -v` は、ビルド時に埋め込まれた spirits のバージョンと、起動時に検証した managed 一式の Bun のバージョンを出力し、終了コード 0 で終わらなければならない。(SHALL)
バージョンはビルド元の git tag から導出し、 spirits の版は実行時に外部ファイルを読まずに表示できなければならない。(SHALL) Bun の版は、コンパイラに内包された版ではなく、起動役 JS を実際に実行した一式の Bun が報告する版を使わなければならない。(MUST)

#### Scenario: バージョン出力
- **WHEN** インストール済みの `spirits --version` を実行する
- **THEN** 出力にビルド元タグの spirits の版と、検証した一式の Bun が報告する版が含まれ、終了コードは 0 になる

#### Scenario: 短縮形
- **WHEN** インストール済みの `spirits -v` を実行する
- **THEN** `spirits --version` と同じ出力になり、終了コードは 0 になる

### Requirement: pi の更新通知の抑止
インストール済みの `spirits` は、pi の最新版確認を行ってはならず、pi の更新通知を表示してはならない。(MUST)
インストール済みの `spirits` の help は、pi 本体の更新を案内してはならず、spirits 自身の更新手段を示さなければならない。(SHALL)

#### Scenario: 更新通知が出ない
- **WHEN** ネットワークに接続できる環境でインストール済みの `spirits` を対話モードで起動する
- **THEN** pi の "Update Available" 通知は表示されない

#### Scenario: help に pi 本体の更新を出さない
- **WHEN** `spirits --help` を実行する
- **THEN** 出力に "Update pi" を含む pi 本体の更新案内は表示されない

#### Scenario: update の案内先
- **WHEN** `spirits update` を実行する
- **THEN** `github.com/earendil-works/pi/releases` は案内されず、spirits 自身の更新結果または失敗の理由が表示される

### Requirement: 設定ディレクトリ
インストール済みの `spirits` は、環境変数 `SPIRITS_CODING_AGENT_DIR` が未設定の場合、設定・認証情報・セッション・外部拡張の保存先として `~/.spirits/agent/` を使わなければならない。(SHALL)
`SPIRITS_CODING_AGENT_DIR` が設定済みの場合は、その値を優先しなければならない。(SHALL)
旧名 `PI_CODING_AGENT_DIR` は保存先の指定として読んではならない。(MUST)
`~/.spirits/agent/` は、インストール先 `~/.spirits/bin/` と別のディレクトリでなければならない。(MUST)

#### Scenario: 既定の保存先
- **WHEN** `SPIRITS_CODING_AGENT_DIR` を設定せず、空のホームディレクトリでインストール済みの `spirits` を起動して設定を保存する
- **THEN** 設定ファイルは `~/.spirits/agent/` 配下に作られ、`~/.pi` は作られず、`~/.spirits/bin/spirits` は変更されない

#### Scenario: 環境変数の優先
- **WHEN** `SPIRITS_CODING_AGENT_DIR=/tmp/spirits-agent` を設定してインストール済みの `spirits` を起動し、設定を保存する
- **THEN** 設定ファイルは `/tmp/spirits-agent` 配下に作られ、`~/.spirits/agent/` は作られない

#### Scenario: 旧環境変数名の無視
- **WHEN** `PI_CODING_AGENT_DIR=/tmp/old-agent` を設定してインストール済みの `spirits` を起動し、設定を保存する
- **THEN** 設定ファイルは `/tmp/old-agent` ではなく `~/.spirits/agent/` 配下に作られる

### Requirement: 開発時の Bun バージョンゲート
システムは、コンパイルされていない状態で起動された場合、実行中の Bun が報告する版が 1.4.0 未満なら起動を拒否し、必要な最低バージョンを示すメッセージと非ゼロの終了コードを返さなければならない。(SHALL)
実行中の Bun が報告する版が 1.4.0 以上 1.5.0 未満なら、警告を表示したうえで起動を続けなければならない。(SHALL)
コンパイル済み実行ファイルでは、このゲート判定を行ってはならない。(SHALL)
インストール済みのシェル入口が検証済みの managed 一式の Bun で起動役 JS を実行する場合は、この開発用ゲートを適用しない。(SHALL)

#### Scenario: 下限未満の拒否
- **WHEN** Bun 1.3.x で未コンパイルのエントリを起動する
- **THEN** 起動せず、最低バージョンが 1.4.0 であることを示すメッセージが表示され、終了コードは非ゼロになる

#### Scenario: 推奨未満の警告
- **WHEN** Bun 1.4.9 で未コンパイルのエントリを起動する
- **THEN** 1.5.0 以上を推奨する警告が表示され、起動は続行される

#### Scenario: コンパイル済みでのスキップ
- **WHEN** 起動判定に、コンパイル済みであることと Bun バージョン 1.3.0 を入力する
- **THEN** 拒否も警告も返らず、起動は続行される

#### Scenario: コンパイル済みの通常起動
- **WHEN** コンパイル済み `spirits --version` を実行する
- **THEN** 標準エラー出力にバージョンゲートの拒否や警告は含まれない

#### Scenario: インストール済みスクリプトのスキップ
- **WHEN** 検証済みの一式の Bun 1.5.0 でインストール済みの `spirits --version` を実行する
- **THEN** 開発用の拒否や警告は表示されず、終了コード 0 でバージョンが出力される

### Requirement: インストーラのプラットフォーム検査
インストーラは POSIX sh で動作し、`uname -s` が Linux、`uname -m` が x86_64 でなければ、「このバージョンは Linux x86_64 専用」である旨を表示して非ゼロで終了し、ファイルを配置してはならない。(SHALL)
プラットフォーム検査は、`curl` / `sha256sum` などの依存コマンドの検査より先に実行しなければならない。(SHALL)

#### Scenario: 非対応プラットフォーム
- **WHEN** `uname -s` が Darwin を返す環境でインストーラを実行する
- **THEN** Linux x86_64 専用である旨が表示され、終了コードは 1 になり、`~/.spirits/bin/spirits` は作成も変更もされない

#### Scenario: 依存コマンド検査より先のプラットフォーム検査
- **WHEN** `uname -s` が Darwin を返し、`PATH` 上に `sha256sum` が無い環境でインストーラを実行する
- **THEN** Linux x86_64 専用である旨が表示され、終了コードは非ゼロになり、`sha256sum` 不足のメッセージは表示されない

### Requirement: インストーラのバージョン解決
インストーラは、環境変数 `VERSION` が `0.1.0` の形式で指定されていれば、`spirits-v` を前置したタグ(`spirits-v0.1.0`)のリリースを使わなければならない。(SHALL)
`VERSION` の指定がなければ、Releases API が返す作成日時の新しい順の一覧(1 ページ 100 件)から、draft と prerelease を除いた `spirits-v*` タグのリリースの先頭を最新として使わなければならない。(SHALL)
対応するリリースを解決できない場合は、エラーを表示して非ゼロで終了し、ファイルを配置してはならない。(SHALL)

#### Scenario: VERSION 指定
- **WHEN** `VERSION=0.1.0` を設定してインストーラを実行する
- **THEN** タグ `spirits-v0.1.0` の `spirits-linux-x64` と `spirits-linux-x64.sha256` がダウンロード対象になる

#### Scenario: latest 解決
- **WHEN** `VERSION` を設定せず、作成日時の古い順に `spirits-v0.1.0`、`spirits-v0.2.0` のリリースがある環境でインストーラを実行する
- **THEN** `spirits-v0.2.0` の成果物がダウンロード対象になる

#### Scenario: pi のリリースの除外
- **WHEN** `VERSION` を設定せず、`spirits-v0.2.0` より新しい `v1.0.0` の pi リリースがある環境でインストーラを実行する
- **THEN** `spirits-v0.2.0` の成果物がダウンロード対象になる

#### Scenario: draft と prerelease の除外
- **WHEN** `VERSION` を設定せず、`spirits-v0.2.0` より新しい prerelease の `spirits-v0.3.0-rc.1` と draft の `spirits-v0.3.0` がある環境でインストーラを実行する
- **THEN** `spirits-v0.2.0` の成果物がダウンロード対象になる

#### Scenario: リリース未検出
- **WHEN** 通常の(draft でも prerelease でもない)`spirits-v*` のリリースが 1 つも無い状態でインストーラを実行する
- **THEN** 解決に失敗した旨が表示され、終了コードは非ゼロになり、ファイルは配置されない

### Requirement: 配置と冪等性
インストーラは、検証済みの実行ファイルを `~/.spirits/bin/spirits` に配置しなければならない。(SHALL)
インストーラは、配置した実行ファイルに実行ビットを付与しなければならない。(SHALL)
配置先ディレクトリが無い場合は作成しなければならない。(SHALL)
配置には root 権限を要求してはならない。(SHALL)
既存の `~/.spirits/bin/theme/` は削除も変更もしてはならない。(MUST)

#### Scenario: 初回配置
- **WHEN** `~/.spirits/bin` が無い状態でインストーラを実行する
- **THEN** ディレクトリが作成され、`~/.spirits/bin/spirits` が実行可能ファイルとして存在し、`~/.spirits/bin/theme/` は作られない

#### Scenario: 旧版のテーマ資産の残置
- **WHEN** 旧版が配置した `~/.spirits/bin/theme/dark.json` がある状態でインストーラを実行する
- **THEN** そのファイルは元の内容のまま残る

### Requirement: バージョンを明示した再配置
`VERSION` を指定した実行、および異なるバージョンが解決された実行では、既存ファイルを上書きして同じ結果にならなければならない。インストール済みバージョンが解決されたバージョンより新しい場合(prerelease ビルドなど)も上書きする。この点で、置換しない `spirits update` とは挙動が異なる。(SHALL)

#### Scenario: VERSION 明示での再配置
- **WHEN** 0.1.0 がインストール済みの環境で `VERSION=0.1.0` を指定してインストーラを実行する
- **THEN** 成果物がダウンロードされ、`~/.spirits/bin/spirits` は 0.1.0 の実行ファイルで置き換えられる

#### Scenario: 別バージョンへの再実行
- **WHEN** `VERSION=0.1.0` でインストール済みの環境で `VERSION=0.2.0` のインストーラを実行する
- **THEN** 処理は成功し、`~/.spirits/bin/spirits` の内容は 0.2.0 の実行ファイルに置き換わり、実行可能のままになる

#### Scenario: 新しい prerelease からの置換
- **WHEN** 0.4.0-rc.1 がインストール済みで最新 stable が 0.3.0 の環境で、`VERSION` を指定せずにインストーラを実行する
- **THEN** 成果物がダウンロードされ、`~/.spirits/bin/spirits` は 0.3.0 の実行ファイルで置き換えられる

### Requirement: 配置の原子的性質と一時ファイルの掃除
配置の途中のどの時点でも、`~/.spirits/bin/spirits` は元の実行ファイル全体か、検証済みの新しい実行ファイル全体のいずれかでなければならない。(SHALL)
インストーラは、失敗した場合、および SIGINT または SIGTERM を受けて中断した場合、自身が作成した一時ファイルを削除しなければならない。(SHALL)
インストーラは、開始時に、配置先ディレクトリに残っている過去のインストーラまたは自己更新の一時ファイルを削除しなければならない。ただし、実行中の別のインストーラまたは自己更新が使用している一時ファイルは削除してはならない。(SHALL)

#### Scenario: 中断時の既存ファイル維持
- **WHEN** 既存の `~/.spirits/bin/spirits` がある状態で、ダウンロード中のインストーラに SIGINT を送る
- **THEN** `~/.spirits/bin/spirits` は元の内容と実行ビットを保ち、インストーラの一時ファイルは残らない

#### Scenario: 残った一時ファイルの削除
- **WHEN** 既に終了したプロセスが残した一時ファイルが `~/.spirits/bin` にある状態でインストーラを実行する
- **THEN** その一時ファイルは削除される

#### Scenario: 実行中の一時ファイルの保護
- **WHEN** 実行中の `spirits update` が使用している一時ファイルが `~/.spirits/bin` にある状態でインストーラを実行する
- **THEN** その一時ファイルは削除されない

### Requirement: PATH 案内と成功メッセージ
インストーラは、`~/.spirits/bin` が `PATH` に含まれていない場合、shell rc へ追記すべき行を案内しなければならない。(SHALL)
インストーラは shell rc を自動編集してはならない。(MUST)
インストーラは、成功時に、利用を開始するコマンドを表示しなければならない。(SHALL)
インストーラは、成功時に、実行環境の `PATH` 上にある `bun` のバージョンを参考情報として表示しなければならない。`bun` が見つからない場合は、拡張の依存解決には別途 Bun が必要である旨を表示しなければならない。(SHALL)
インストーラは、`bun` の有無やバージョンによって、インストールの成否を変えてはならない。(MUST)

#### Scenario: PATH 未通しの案内
- **WHEN** `PATH` に `~/.spirits/bin` を含まない状態でインストーラを実行する
- **THEN** `~/.spirits/bin` を `PATH` に追加する行が表示され、shell rc ファイルの内容は変更されない

#### Scenario: 成功表示(Bun あり)
- **WHEN** `PATH` 上に `bun` 1.4.2 がある環境でインストーラが成功する
- **THEN** 出力に `spirits` の起動コマンドと、`bun` のバージョン 1.4.2 が含まれる

#### Scenario: 成功表示(Bun なし)
- **WHEN** `PATH` 上に `bun` が無い環境でインストーラが成功する
- **THEN** 終了コードは 0 になり、出力に `spirits` の起動コマンドと、拡張の依存解決には別途 Bun が必要である旨が含まれる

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

### Requirement: 外部拡張のロード
ホスト Pi は、`~/.spirits/agent/extensions/` に配置された外部 TypeScript 拡張を、組み込み spirits 拡張 bundle と合わせてロードしなければならない。(SHALL)
外部拡張からホストのパッケージを import できなければならない。(SHALL)
外部拡張が独自の node_modules 依存を要求し、それがホストに存在しない場合、ホストはその拡張のロード失敗を拡張パスを含むエラーとして stderr に報告し、非ゼロの終了コードで終了しなければならない。(SHALL)
`--help` のようにセッションを開始しないコマンドが指定された場合は、外部拡張のロード失敗があっても help の出力を優先し、終了コード 0 で終了しなければならない。(SHALL)
ホストの実行ファイルがパッケージマネージャを内包しないため拡張の依存解決には別途 Bun が必要である旨を、README に記載しなければならない。(SHALL)

#### Scenario: 外部拡張のロード
- **WHEN** `~/.spirits/agent/extensions/` にツールを登録する外部拡張を配置して `spirits` を起動する
- **THEN** そのツールがセッションで利用可能になる

#### Scenario: バンドル済み pi パッケージの import
- **WHEN** 外部拡張が `@earendil-works/pi-coding-agent` を import する
- **THEN** import はホストが提供するパッケージへ解決される

#### Scenario: 依存不足の拡張
- **WHEN** 外部拡張がホストに存在しないベア指定子のパッケージを import する
- **THEN** セッションは起動せず、ロード失敗がその拡張のパスを含むエラーとして stderr に報告され、終了コードは非ゼロになる

#### Scenario: セッションを開始しないコマンドの優先
- **WHEN** 依存不足の外部拡張が存在する状態で `spirits --help` を実行する
- **THEN** help が表示され、ロード失敗のエラーは表示されず、終了コードは 0 になる

#### Scenario: README の案内
- **WHEN** `packages/spirits/README.md` を確認する
- **THEN** 外部拡張の依存解決には別途 Bun が必要である旨が記載されている

### Requirement: リリース成果物
リポジトリは `spirits-v*` 形式のタグ push を契機に、ubuntu ランナーと固定した Bun(1.5.0 以上)で依存導入・テスト・ビルドを実行し、通常の起動役はコンパイルせず、Bootstrap だけをコンパイルして、シェル入口の `spirits-linux-x64` と `spirits-linux-x64.sha256`、および移行に必要な Bootstrap 成果物とその `.sha256` を GitHub Release に添付しなければならない。(SHALL)
互換用テーマ資産とリリースノートの扱いは、この要件の scenario に従う。(SHALL)
タグのバージョン部に `-` を含む場合(例: `spirits-v0.3.0-rc.1`)、リリースは prerelease として公開しなければならない。(SHALL)
テストまたはビルドが失敗した場合、リリースを公開してはならない。(MUST)
`spirits-v*` 以外のタグ push と、タグ以外の手動起動は、このリリース処理を起動してはならない。(SHALL)

#### Scenario: タグ push によるリリース
- **WHEN** `spirits-v0.1.0` タグを push する
- **THEN** 専用の GitHub Release が作成され、シェル入口・Bootstrap 成果物とそれぞれのチェックサムが添付され、リリースノートに一式が使う Bun の版が含まれる

#### Scenario: 公開前の版確認
- **WHEN** 公開前のリリースでローカル成果物を隔離 HOME に導入し `spirits-linux-x64 --version` を実行する
- **THEN** managed 入力を先に生成し同じ `bun.tgz` から digest を計算したうえで、未公開 Release を取得せずに spirits の版と一式の Bun の版を確認できる

#### Scenario: テーマ資産の添付
- **WHEN** `spirits-v0.1.0` タグを push してリリースが作成される
- **THEN** `dark.json`、`light.json` とそれぞれの `.sha256` が互換用として添付され、`sha256sum -c` で検証でき、どちらも JSON として解析できる
- **AND** 新しい起動役・インストーラ・自己更新はこれらのテーマ資産を取得しない

#### Scenario: prerelease の公開
- **WHEN** `spirits-v0.0.0-test` タグを push する
- **THEN** 作成される Release は prerelease として公開される

#### Scenario: 検証失敗時の非公開
- **WHEN** リリースビルドのテストが失敗する
- **THEN** 起動役を含む Release は公開されない

#### Scenario: 既存 pi リリースとの分離
- **WHEN** `v1.0.0` のように `spirits-` で始まらないタグを push する
- **THEN** spirits のリリース処理は起動しない

### Requirement: 依存導入の再現性
リポジトリは root に `bun.lock` を持ち、リリースビルドは `bun install --frozen-lockfile` を成功させなければならない。(SHALL)
`--frozen-lockfile` は lockfile を書き換えてはならず、lockfile と `package.json` 群が不整合な場合は非ゼロで終了しなければならない。(SHALL)

#### Scenario: クリーンチェックアウトでの依存導入
- **WHEN** クリーンなチェックアウトで `bun install --frozen-lockfile` を実行する
- **THEN** コマンドは成功し、`bun.lock` に差分が生じない

#### Scenario: lockfile 不整合の検出
- **WHEN** lockfile と一致しない依存を `package.json` に追加した状態で `bun install --frozen-lockfile` を実行する
- **THEN** コマンドは非ゼロで終了する

### Requirement: 後段フェーズ機能への非依存
起動役の JS エントリとインストーラは、M3 以降の機能(rlm、Continual Harness、Phase 2)を import・参照してはならない。(MUST)
起動役の JS エントリは、「起動役の版と自己更新を処理する」責務、「ホスト一式の導入状態を確認し、検証して起動する」責務、「OpenSpec の実行ファイルを配置する」責務、「`--help` / `-h` の help を出す」責務だけを持ち、拡張内にどのツールが登録されているかを知ってはならない。(MUST)
インストーラは、起動役の内部構成や同梱機能に依存してはならず、リリース成果物の名前とチェックサム、配布形式を識別する先頭行のマーカー、起動役に埋め込まれた spirits の版、`--version` の表示結果、および配置した起動役の公開 `--help` に動的取得対応を識別する表示にだけ依存しなければならない。(SHALL)
形式識別子と埋め込み版は配布メタデータとしてだけ読み、起動役 JS の内部構成や登録内容には依存してはならない。(MUST)

#### Scenario: 後段機能の非参照
- **WHEN** 起動役の JS エントリとインストーラの参照を列挙する
- **THEN** rlm / harness / phase2 のモジュールやコマンドへの参照が存在しない

#### Scenario: 登録内容に依存しない起動
- **WHEN** 起動役の JS エントリのソースを確認する
- **THEN** 登録済みツールの名前・一覧を参照する記述が存在しない

#### Scenario: 導入確認は起動役の表示で判断する
- **WHEN** インストーラが OpenSpec の自動取得を試みるかどうかを判定する
- **THEN** 配置した起動役の公開 `--help` に動的取得対応を識別する表示がある場合だけ自動取得し、表示が無ければ確認も取得もせず、managed の中身や拡張の登録を読まない

### Requirement: 起動ディレクトリの .env の読み込み禁止
コンパイル済み・インストール済みのいずれの `spirits` も、起動ディレクトリにある `.env`、`.env.local`、および `NODE_ENV` の値に対応する `.env.<NODE_ENV>` (`.env.development`、`.env.production`、`.env.test`) の値を、自身の環境へ読み込んではならない。(MUST)
インストール済みの起動役 JS を実行するときは、一式の Bun に `--no-env-file` と一式の空の設定ファイルを指す `--config` を付け、利用者のプロジェクトの `bunfig.toml` も読み込ませない。(MUST)
起動したシェルから受け取った環境変数を、引き続き自身の環境として扱わなければならない。(SHALL)

#### Scenario: 起動ディレクトリの .env を無視する
- **WHEN** 起動ディレクトリの `.env` に `SPIRITS_DOTENV_PROBE=1` を定義し、環境変数を読み出して記録する拡張を指定してインストール済みの `spirits` を起動する
- **THEN** 記録された環境に `SPIRITS_DOTENV_PROBE` は存在しない

#### Scenario: .env.local と .env.<NODE_ENV> を無視する
- **WHEN** `NODE_ENV=production` を設定し、起動ディレクトリの `.env.local` に `SPIRITS_DOTENV_LOCAL_PROBE=1`、`.env.production` に `SPIRITS_DOTENV_MODE_PROBE=1` を定義して、環境変数を読み出して記録する拡張を指定してインストール済みの `spirits` を起動する
- **THEN** 記録された環境に `SPIRITS_DOTENV_LOCAL_PROBE` と `SPIRITS_DOTENV_MODE_PROBE` はどちらも存在しない

#### Scenario: シェルの環境変数は反映される
- **WHEN** シェルで `SPIRITS_DOTENV_PROBE=1` を設定し、環境変数を読み出して記録する拡張を指定してインストール済みの `spirits` を起動する
- **THEN** 記録された環境に `SPIRITS_DOTENV_PROBE=1` が存在する

#### Scenario: プロジェクトの bunfig.toml を無視する
- **WHEN** 利用者のプロジェクトに `preload` などを記した `bunfig.toml` がある状態でインストール済みの `spirits` を起動する
- **THEN** 起動役 JS のプロセスにその `bunfig.toml` は読み込まれない

### Requirement: 既定経路の起動役の分岐
`spirits` は、起動時に経路を選ばず、常に検証済みの managed ホストを起動しなければならない。(SHALL) 未コンパイルの実行も managed ホストを起動する。(SHALL)
managed の一式が未導入のとき、インストール済みの起動役は同じリリースの検証済み Bootstrap 手段で一式を用意して起動し、ソースからの未コンパイル実行は導入方法を表示して非ゼロで終了しなければならない。(SHALL) 詳細は managed-pi の「既定経路の一式の欠落と失敗時の挙動」に従う。
SPIRITS_ROUTE=fork の扱いは、この要件の scenario に従う。(SHALL)

#### Scenario: 既定で managed
- **WHEN** `SPIRITS_ROUTE` を設定せずにインストール済みの `spirits` を起動する
- **THEN** 検証済みのホストが起動する

#### Scenario: SPIRITS_ROUTE=fork
- **WHEN** `SPIRITS_ROUTE=fork` を設定してインストール済みの `spirits` を起動する
- **THEN** フォークもホストも起動せず、廃止された理由、`unset SPIRITS_ROUTE`、旧版への戻し方が表示され、終了コードは非ゼロになる

#### Scenario: SPIRITS_ROUTE=fork でもサブコマンドは動く
- **WHEN** `SPIRITS_ROUTE=fork` を設定して `spirits --version`、`spirits --help`、`spirits update`、`spirits managed-pi help` を実行する
- **THEN** それぞれ設定が無い場合と同じ出力と終了コードになり、`SPIRITS_ROUTE` の廃止エラーは出ない

#### Scenario: 未コンパイル実行
- **WHEN** managed の一式を導入済みの環境で、ソースからエントリを実行する
- **THEN** 導入済みの managed ホストが検証されて起動する

#### Scenario: その他の値は managed
- **WHEN** `SPIRITS_ROUTE` に `fork` 以外の値を設定して起動する
- **THEN** managed が起動し、不明な値であることを理由に失敗しない

#### Scenario: ホスト未導入
- **WHEN** managed ホストが未導入の状態で、ソースからエントリを実行する
- **THEN** `spirits managed-pi install` またはマニフェスト URL の指定方法が表示され、終了コードは非ゼロになる

#### Scenario: インストール済みスクリプトのホスト未導入
- **WHEN** managed ホストが未導入の状態で、インストール済みの `spirits` を起動する
- **THEN** 同じリリースの検証済み Bootstrap 手段で一式が用意されてからホストが起動し、PATH の Bun や npm は使われない

### Requirement: managed 一式のリリース成果物
リリースは、起動役の実行ファイルに加えて、managed の一式の取得元となる manifest と spirits 拡張 bundle、およびそれぞれの `.sha256` を GitHub Release に添付しなければならない。(SHALL)
manifest が記録する拡張 bundle の版は、リリースタグの版と一致しなければならない。(SHALL)

#### Scenario: 一式の添付
- **WHEN** `spirits-v0.7.0` タグを push してリリースが作成される
- **THEN** manifest、拡張 bundle、それぞれの `.sha256` が添付され、manifest の拡張の版は `0.7.0` である

#### Scenario: 起動役と同じリリースから取得できる
- **WHEN** `spirits-v0.7.0` のリリースから manifest と bundle を取得する
- **THEN** 起動役の実行ファイルと同じタグの成果物が得られる

### Requirement: bundle へ埋め込む版
拡張 bundle のビルドは、manifest に記録する版を `SPIRITS_VERSION` として bundle に埋め込まなければならない。(SHALL)
埋め込まれた版は、起動ヘッダーの表示と、同梱スキルの版ディレクトリ名に使われる。(SHALL)

#### Scenario: 版が埋め込まれる
- **WHEN** 版 `0.7.0` で拡張 bundle をビルドする
- **THEN** bundle は `0.7.0` を埋め込み、開発用のフォールバック値を含まない

#### Scenario: 同梱スキルのディレクトリ名
- **WHEN** 埋め込み版 `0.7.0` の bundle をもつ managed 起動で同梱スキルを書き出す
- **THEN** 書き出し先は `<agent dir>/bundled-skills/0.7.0/` になる

### Requirement: リリースでの版の一致確認
リリース処理は、ビルドした拡張 bundle に埋め込まれた版と、タグから導出した `--version` の版が一致することを確認し、一致しない場合はリリースを公開してはならない。(MUST)

#### Scenario: 一致しない場合の非公開
- **WHEN** タグの版と bundle に埋め込んだ版が異なる状態でリリース処理が実行される
- **THEN** 確認手順が失敗し、リリースは公開されない

#### Scenario: 一致する場合
- **WHEN** タグの版と bundle に埋め込んだ版が一致する
- **THEN** 確認手順は成功し、後続の公開処理が進む

### Requirement: インストーラによる managed 一式の導入
インストーラは、起動役の実行ファイルを配置した後、同じリリースの manifest から managed の一式を取得し、検証して導入しなければならない。(SHALL)
導入は検証済みのバイナリを配置した後に実行し、配置済みの実行ファイルを取り替えてはならない。(MUST)
managed の一式の取得または導入に失敗した場合、インストーラは理由と修復コマンド `spirits managed-pi repair`、および旧版への戻し方を表示して非ゼロで終了しなければならない。(MUST)

#### Scenario: 同じリリースの導入
- **WHEN** `VERSION=0.7.0` を指定してインストーラを実行する
- **THEN** `spirits-v0.7.0` の manifest と bundle が使われ、`~/.spirits/managed-pi` に一式が導入される

#### Scenario: managed 導入失敗時の非ゼロ
- **WHEN** 実行ファイルの配置に成功したが managed の manifest の取得に失敗する
- **THEN** 終了コードは非ゼロになり、理由と `spirits managed-pi repair` と旧版への戻し方が表示される

#### Scenario: 実行ファイルは保持される
- **WHEN** managed の導入に失敗する
- **THEN** 配置済みの実行ファイルは検証済みの新しい内容のまま残る

### Requirement: 実行ファイルのチェックサム検証
インストーラは、ダウンロードした実行ファイルを、その `.sha256` とともに一時ディレクトリで `sha256sum -c` により検証しなければならない。(SHALL)
検証に失敗した場合、一時ファイルを削除して非ゼロで終了し、`~/.spirits/bin/spirits` を作成・変更してはならない。(MUST)
検証に成功した場合に限り、配置処理へ進まなければならない。(SHALL)
インストーラは、リリースに添付されたテーマ資産を取得してはならない。(MUST)

#### Scenario: 検証失敗時に配置しない
- **WHEN** ダウンロードした実行ファイルを改変し、`.sha256` と一致しない状態でインストーラを実行する
- **THEN** 終了コードは非ゼロになり、`~/.spirits/bin/spirits` は作成されず、既存ファイルがあれば元の内容のまま残る

#### Scenario: 検証成功
- **WHEN** 実行ファイルと `.sha256` が一致する状態でインストーラを実行する
- **THEN** 配置処理が実行される

#### Scenario: テーマ資産を取得しない
- **WHEN** テーマ資産を添付したリリースを指定してインストーラを実行する
- **THEN** `dark.json` と `light.json` はダウンロードされず、`~/.spirits/bin/theme/` は作成も変更もされない

### Requirement: 再実行時の版の判定
`VERSION` を指定しない実行では、インストール済みの実行ファイルの `--version` 出力の先頭行 `spirits <version>` から取り出したバージョンが、最新として解決されたバージョンと等しい場合、実行ファイルのダウンロードと配置を行わず、インストール済みバージョンが最新である旨を表示しなければならない。(SHALL)
インストール済みの実行ファイルが無い場合、その `--version` が非ゼロで終了した場合、または出力からバージョンを取り出せない場合、インストーラはダウンロードと配置へ進まなければならない。(SHALL)

#### Scenario: 再実行
- **WHEN** `VERSION` を指定せず、インストール済みと同じバージョンが最新として解決された状態でインストーラを実行する
- **THEN** 処理は成功し、`~/.spirits/bin/spirits` の内容は変更されず、インストール済みバージョンが最新である旨が表示される

#### Scenario: バージョンを判定できない場合の配置
- **WHEN** インストール済みの `~/.spirits/bin/spirits --version` が非ゼロで終了する環境で、`VERSION` を指定せずにインストーラを実行する
- **THEN** 成果物がダウンロードされ、`~/.spirits/bin/spirits` は最新版の実行ファイルで置き換えられる

### Requirement: 起動役による OpenSpec 実行ファイルの配置
起動役は、`spirits openspec install` または自動呼び出しを受け、「OpenSpec のリリース解決と archive 検証」で選んだ release の archive を、同じ release の `SHA256SUMS` の該当 digest と照合した場合に限り、`openspec` を `~/.spirits/bin/openspec` へ配置しなければならない。(SHALL)
起動役は、動的取得対応を識別する表示を公開 `--help` に含めなければならない。(SHALL)
手動コマンドの取得・検証・配置の失敗時は非ゼロで終了し、既存ファイルを変えない。(MUST) 自動呼び出しの失敗処理は、インストーラと自己更新の要件に従う。(SHALL)
このサブコマンドをホストの CLI 解釈へ透過してはならない。(MUST NOT)
成功時は配置先、`PATH` で先に解決される別の CLI（あれば）、および `spirits -- openspec …` を別々に案内しなければならない。(SHALL)

#### Scenario: 検証成功で配置
- **WHEN** `spirits openspec install` を実行し、選択した release の archive が同じ release の `SHA256SUMS` に該当する digest と一致する
- **THEN** `~/.spirits/bin/openspec` が実行可能ファイルとして存在し、終了コードは 0 で、配置先を案内する

#### Scenario: 公開 help に動的取得対応の表示がある
- **WHEN** 新起動役の `spirits --help` を実行する
- **THEN** `openspec install` と動的取得対応を識別する表示が含まれ、手動の OpenSpec 取得を受け付ける

#### Scenario: ほかの場所の openspec との関係を案内する
- **WHEN** `PATH` の先に spirits の配置先より先に解決される `openspec` があり、`spirits openspec install` が成功する
- **THEN** 案内は配置した実行ファイルの場所と先に解決される別の `openspec` の場所をそれぞれ示し、ホストへ入力を渡す手段として `spirits -- openspec …` を別に挙げる

#### Scenario: 検証失敗では配置しない
- **WHEN** ダウンロードした archive が `SHA256SUMS` の該当 asset の digest と一致しない状態で `spirits openspec install` を実行する
- **THEN** 終了コードは非ゼロになり、`~/.spirits/bin/openspec` は作成されず、既存があれば元の内容のまま残る

#### Scenario: checksum list に該当 asset が無い
- **WHEN** 選択した release の `SHA256SUMS` に `openspec-linux-x64.tar.gz` の entry が無い
- **THEN** archive を展開・配置せず、手動コマンドは非ゼロで終わり、既存ファイルは変わらない

#### Scenario: 未知のサブコマンドを拒否する
- **WHEN** `spirits openspec list` を実行する
- **THEN** 使い方を示すメッセージが出て終了コードは非ゼロになり、ファイルは作られない

### Requirement: 移行用 Bootstrap 成果物と初回起動
インストーラと managed 一式がない初回起動、または旧形式の set の再導入は、同じリリースの検証済み Bootstrap 成果物を使って Bun と一式を用意しなければならない。(SHALL)
Bootstrap は起動役の JS や Pi を起動せず、PATH の Bun・npm・registry に依存してはならない。(MUST)
Bun・空設定の事前検査失敗では起動役 JS と Pi を起動せず、現行形式の runtime 改変はネットワークを使わずに拒否する。その他の破損は起動役 JS 内の既存検証で Pi を拒否する。(MUST)
`VERSION` で managed 導入を備えた実在の旧コンパイル済みリリースを明示した再配置では、そのリリースの検証済み実行ファイルによる managed 導入を維持する。新形式と旧形式の判定は helper 取得・検証失敗とは独立する。(MUST)
明示的な `spirits managed-pi repair` は、検証済みの Bootstrap 手段で既存の repair を実行できる。(MUST)

#### Scenario: インストール直後の初回起動
- **WHEN** managed 一式がない状態でインストール済みの `spirits` を最初に起動する
- **THEN** 検証済みの Bootstrap 成果物が一式を用意し、既定経路または隔離経路が起動する

#### Scenario: Bootstrap のチェックサム不一致
- **WHEN** Bootstrap 成果物の `.sha256` と実際の内容が一致しない
- **THEN** Bootstrap は実行されず、一式と既存の起動役は変更されず、理由と修復手段が表示されて非ゼロで終了する

#### Scenario: 現行形式の runtime 破損
- **WHEN** Bun の実行ファイル digest を記録する現行形式の set で、通常起動時に `<set>/bun` または空設定が改変されている
- **THEN** 起動役 JS と Pi は起動せず、ネットワークや helper による自動再導入も行わず、理由と repair の案内が表示され、終了コードは非ゼロになる

#### Scenario: runtime 外の破損
- **WHEN** Bun と空設定は一致するが拡張 bundle など runtime 外のファイルが改変されている
- **THEN** 起動役 JS は既存検証を実行し、Pi は起動せず、自動再導入もせず、理由と repair の案内が表示され、終了コードは非ゼロになる

#### Scenario: 旧リリースの明示再配置
- **WHEN** `VERSION=0.8.14` で managed 導入を備えた実在の旧コンパイル済みリリースを再配置する
- **THEN** そのリリースの検証済み実行ファイルが managed 一式を導入し、Bootstrap 資産の有無で失敗しない

#### Scenario: 新形式の Bootstrap 失敗で旧形式へ切り替えない
- **WHEN** 新形式リリースで Bootstrap 成果物の取得または checksum 検証に失敗する
- **THEN** 旧コンパイル済みリリースへ切り替えず、既存の起動役と一式を変更せず、理由を表示して非ゼロで終了する

#### Scenario: 明示 repair
- **WHEN** 現行形式の set が破損し、保存済み manifest の取得・検証が成功する状態で余分な引数を付けずに `spirits managed-pi repair` を実行する
- **THEN** 検証済みの Bootstrap 手段が既存の repair を実行し、終了コードは 0 になる

### Requirement: インストーラによる OpenSpec の自動取得
インストーラは、OpenSpec の有無や対話端末の有無によらず、 spirits 本体と managed 一式の導入を完了した経路、および spirits が最新で本体の配置を省略した経路で、配置済みの起動役の公開 `--help` に動的取得対応を識別する表示があり、かつ配置先が「自動取得が置換する既存ファイルの範囲」の取得前の除外条件に当たらない場合だけ、その起動役の OpenSpec サブコマンドを自動で呼び出し、`~/.spirits/bin/openspec` への取得を試みなければならない。(SHALL)
動的取得対応の表示が無い起動役では、既存の `openspec install` marker だけがあっても確認も取得も置換もせず、既存ファイルを変えない。(SHALL)
取得失敗時は失敗の理由を表示して処理を継続し、インストーラは成功して終了する。(SHALL) そのため終了コード、spirits、managed 一式を変えてはならず、取得失敗によって実行ファイルの配置と managed の導入を再実行してはならない。(MUST)

#### Scenario: 新規インストールで自動配置する
- **WHEN** OpenSpec が無く対話端末も無い環境で、配置した起動役の公開 help に動的取得対応の表示がある状態でインストーラを実行し、取得が成功する
- **THEN** 起動役の OpenSpec サブコマンドが自動で呼ばれ、`~/.spirits/bin/openspec` が実行可能ファイルとして存在し、インストールは成功して終わる

#### Scenario: 最新のため本体を配置しない実行でも自動取得する
- **WHEN** `VERSION` を指定せずインストール済み spirits が最新で、配置済みの起動役の公開 help に動的取得対応の表示があり、OpenSpec の取得が成功する
- **THEN** 本体を置き換えずに OpenSpec の取得を試み、`~/.spirits/bin/openspec` へ配置する

#### Scenario: 既存 CLI は成功時だけ置換する
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、動的取得対応の表示がある起動役で取得が成功する
- **THEN** 選択した最新 stable の実行ファイルへ置換する

#### Scenario: 既存 CLI は失敗時も残す
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、動的取得対応の表示がある起動役でリリース解決・ダウンロード・検証・展開・配置のいずれかが失敗する
- **THEN** 元のファイルの内容は変わらず、失敗の理由が表示され、インストーラは処理を継続して成功して終わり、spirits と managed 一式も変わらない

#### Scenario: 検証済み archive の展開・配置失敗でも既存 CLI を保持する
- **WHEN** 実行可能な通常ファイルとして既存の `~/.spirits/bin/openspec` があり、同じ release の `SHA256SUMS` と一致する archive の展開または配置が失敗する
- **THEN** 元の `~/.spirits/bin/openspec` の内容は変わらず、失敗の理由が表示され、インストーラは処理を継続して成功して終わり、spirits と managed 一式も変わらない

#### Scenario: 旧版の起動役では確認も取得もしない
- **WHEN** 既存の `~/.spirits/bin/openspec` がある環境で、配置された起動役の公開 help が既存の `openspec install` marker だけを示し、動的取得対応の表示が無い
- **THEN** 確認を表示せず、OpenSpec の取得も既存 CLI の置換も行わず、元ファイルを変えずにインストールを完了する

#### Scenario: 取得失敗でも本体と managed 一式は有効なまま
- **WHEN** OpenSpec が無く、動的取得対応の表示がある起動役で取得が失敗する
- **THEN** `~/.spirits/bin/openspec` は作られず、失敗の理由が表示され、`~/.spirits/bin/spirits` と managed 一式は有効なままで、実行ファイルの配置と managed の導入はやり直されておらず、インストーラは処理を継続して成功して終わる

### Requirement: 自動取得が置換する既存ファイルの範囲
インストーラと自己更新の自動取得が `~/.spirits/bin/openspec` を置換してよいのは、その場所にある実行可能な通常ファイルだけである。(SHALL)
その場所が実行不可能な通常ファイル、またはシンボリックリンク（リンク先が消えているものを含む）の場合は OpenSpec の取得を呼び出さず、そのファイルの内容とリンクの指す先を保持しなければならない。(MUST NOT)
手動の `spirits openspec install` の既存の失敗契約と置換の挙動は変えない。(SHALL)

#### Scenario: 実行不可能な通常ファイルは自動取得しない
- **WHEN** `~/.spirits/bin/openspec` に実行ビットの無い通常ファイルがある状態で、動的取得対応の表示がある起動役を置くインストーラを実行する
- **THEN** 起動役の OpenSpec サブコマンドは呼ばれず、そのファイルの内容は変わらず、インストーラは成功して終わる

#### Scenario: シンボリックリンクは自動取得で失わない
- **WHEN** `~/.spirits/bin/openspec` がシンボリックリンク（リンク先が消えているものを含む）である状態で、動的取得対応の表示がある起動役を置くインストーラを実行する
- **THEN** 起動役の OpenSpec サブコマンドは呼ばれず、リンクの指す先は変わらず、インストーラは成功して終わる

### Requirement: OpenSpec のリリース解決と archive 検証
システムは、公式 `Fission-AI/OpenSpec` の `v*` release から draft と prerelease を除き、公開日時が現在より 172800 秒以上前の最新 stable を選ばなければならない。(SHALL) メジャー版の上昇を制限してはならない。(MUST)
archive は選択した release の `openspec-linux-x64.tar.gz` と同じ release の `SHA256SUMS` を使い、該当 asset の digest と archive のバイト列を照合しなければならない。(SHALL)

#### Scenario: newest が年齢門を通らない
- **WHEN** 最も新しい stable release の公開から 172800 秒未満で、その前の stable release は 172800 秒以上経過している
- **THEN** newest ではなく、その前の適格な stable release を選択する

#### Scenario: 年齢門の境界
- **WHEN** 公開からちょうど 172800 秒経過した stable release と、それより新しい release がある
- **THEN** ちょうど 172800 秒経過した release を適格として扱い、新しい release は選択しない

#### Scenario: draft・prerelease を除外しメジャー更新も許す
- **WHEN** 新しい draft・prerelease と、古いメジャー版の stable release が混在する
- **THEN** draft と prerelease を除いた中で最新の適格 stable release を選択する

#### Scenario: checksum list の該当 entry を使う
- **WHEN** `SHA256SUMS` に複数の asset の digest が載っている
- **THEN** `openspec-linux-x64.tar.gz` に対応する entry の digest だけを archive の検証に使う

#### Scenario: 公開日時が読めない release は選択しない
- **WHEN** release の `published_at` が無い、または解析できない
- **THEN** その release を適格とせず、適格な release が無ければ取得を失敗させる

#### Scenario: 適格な release や checksum が得られない
- **WHEN** Releases API、archive、または `SHA256SUMS` の取得に失敗する、または適格な release が無い
- **THEN** 取得を失敗として扱い、既存の OpenSpec ファイルを変更しない

### Requirement: 検証済み archive のリンクを配置しない
「起動役による OpenSpec 実行ファイルの配置」について、digest と照合できた archive の中身の `openspec` がシンボリックリンク（リンク先が消えているものを含む）である場合、起動役はそれを `~/.spirits/bin/openspec` へ配置してはならず、そのリンクの指す先およびその先の実行権限を変更してはならない。(MUST NOT) 手動コマンドはこの場合に非ゼロで終わり、配置先の既存ファイルを変えない。(SHALL)

#### Scenario: 検証済みでも openspec がシンボリックリンクなら配置しない
- **WHEN** 同じ release の `SHA256SUMS` と一致する archive の中身の `openspec` が、実行権限の無い通常ファイル（0o600）を指すシンボリックリンクである状態で `spirits openspec install` を実行し、配置先に実行可能な既存の `openspec` がある
- **THEN** 終了コードは非ゼロになり、配置先の内容は変わらず、リンク先の内容と 0o600 の権限は変わらない
