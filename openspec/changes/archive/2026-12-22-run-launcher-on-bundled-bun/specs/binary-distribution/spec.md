# Spec Delta

## MODIFIED Requirements

### Requirement: コンパイル済み spirits の起動
システムは、インストール済みの `spirits`（シェル入口と起動役 JS）の既定経路で、検証済みのホスト Pi 一式を起動し、 spirits 拡張 bundle を読み込まなければならない。(SHALL)
起動役のシェル入口と JS payload にホストのソースやパッケージを内包してはならない。(MUST)
起動役が処理する `update`、`spirits managed-pi`、`spirits openspec`、`--version` / `-v`、`--help` / `-h`、拒否する update 引数、および host コマンド語を除き、`spirits` の CLI 引数を `--` なしでホストへそのまま渡さなければならない。(SHALL)
`--` を指定した場合、起動役は `--` より後の引数を解釈せず、自己更新・host コマンド分類も行わず、`--` を除いてホストへ渡さなければならない。(SHALL)
`SPIRITS_ROUTE=fork` が設定されている場合の扱いは「既定経路の起動役の分岐」に従う。(SHALL)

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
- **THEN** ホストは起動せず、導入済みの host 実行ファイルでの実行方法が表示され、終了コードは非ゼロになる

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

### Requirement: 後段フェーズ機能への非依存
起動役の JS エントリとインストーラは、M3 以降の機能(rlm、Continual Harness、Phase 2)を import・参照してはならない。(MUST)
起動役の JS エントリは、「起動役の版と自己更新を処理する」責務、「ホスト一式の導入状態を確認し、検証して起動する」責務、「OpenSpec の実行ファイルを配置する」責務、「`--help` / `-h` の help を出す」責務だけを持ち、拡張内にどのツールが登録されているかを知ってはならない。(MUST)
インストーラは、起動役の内部構成や同梱機能に依存してはならず、リリース成果物の名前とチェックサム、配布形式を識別する先頭行のマーカー、起動役に埋め込まれた spirits の版、`--version` の表示結果、および配置した起動役が受け付けるサブコマンドの表示 (`--help`) にだけ依存しなければならない。(SHALL)
形式識別子と埋め込み版は配布メタデータとしてだけ読み、起動役 JS の内部構成や登録内容には依存してはならない。(MUST)

#### Scenario: 後段機能の非参照
- **WHEN** 起動役の JS エントリとインストーラの参照を列挙する
- **THEN** rlm / harness / phase2 のモジュールやコマンドへの参照が存在しない

#### Scenario: 登録内容に依存しない起動
- **WHEN** 起動役の JS エントリのソースを確認する
- **THEN** 登録済みツールの名前・一覧を参照する記述が存在しない

#### Scenario: 導入確認は起動役の表示で判断する
- **WHEN** インストーラが OpenSpec の導入確認を出すかどうかを判定する箇所を確認する
- **THEN** 配置先に `openspec` が無いこと、配置した起動役の `--help` がサブコマンドを示すこと、`/dev/tty` が開けることを確認して決め、managed の中身や拡張の登録を読まない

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

## ADDED Requirements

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
