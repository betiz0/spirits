# managed-pi Specification

## Purpose

公式 Pi の固定成果物と spirits 拡張 bundle を対応付けて導入し、spirits のただ 1 つの起動経路である managed を起動できるようにする。隔離された明示経路 `spirits managed-pi` は同じ一式を隔離 agent dir で使う。既存データとホストのソースを変更せず、一式の欠落と破損を別のホストへの暗黙の切り替えで隠さない。

## Requirements

### Requirement: managed 一式の Pi の npm 版
システムは、managed 一式の Pi を、spirits のリリース工程で組み立てた npm 版 `@earendil-works/pi-coding-agent` の依存ツリーとして配布しなければならない。(SHALL)
リリース工程は、その Pi 版について Pi 公式インストーラが使う `package.json` と `package-lock.json` を固定的に使い、対応する検証済みの Pi キャッシュを再利用しない場合は `npm ci --ignore-scripts --omit=dev --include=optional` で依存を導入して `node_modules` を tar.gz にする。(MUST)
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
インストール済みの起動役（コンパイル済み・スクリプト形の双方）が同じリリースを取得・導入できる経路では、current の set が動作中の起動役のリリースが導入する set でないとき (id が異なる、または導入時の状態が Bun の digest を記録しない)、未導入として同じリリースから manifest を取り直して導入しなければならない。(MUST) スクリプト形では、検証済みの Bootstrap 手段が既存の準備処理で行う。(MUST)
未コンパイル実行は取得せず、`spirits managed-pi install` または `SPIRITS_MANAGED_PI_MANIFEST_URL` による導入方法を表示して非ゼロで終了しなければならない。(MUST)
現行形式の set が検証を通らない場合は、Pi の起動と自動再導入を拒否する。(MUST)

#### Scenario: set id の区別
- **WHEN** npm 版の managed 一式を導入する
- **THEN** set id はコンパイル済みバイナリを Pi として使っていた set のものとはならず、両者は別のディレクトリに置かれる

#### Scenario: 既定経路の移行
- **WHEN** コンパイル済みバイナリを Pi として使う set が current の状態で既定経路を起動する
- **THEN** その set は未導入として扱われ、動作中の起動役と同じリリースから npm 版の set が導入されてから Pi が起動する

#### Scenario: 隔離経路の移行
- **WHEN** コンパイル済みバイナリを Pi として使う set が current の状態で隔離経路を起動する
- **THEN** 既定経路を起動しなくても、動作中の起動役と同じリリースから npm 版の set が導入されてから Pi が起動する

#### Scenario: スクリプト形起動役の移行
- **WHEN** 公開済み最新リリース `spirits-v0.9.14` が導入した set が current の状態でインストール済みのスクリプト形 `spirits` を既定経路・隔離経路のどちらかで起動する
- **THEN** 検証済みの Bootstrap 手段が動作中のリリースの set を用意してから起動役 JS と Pi が起動し、既定経路を先に通さなくても隔離経路が動く

#### Scenario: 旧形式のスクリプト形起動役の移行
- **WHEN** set id は一致するが Bun の実行ファイル digest を記録しない旧形式の set が current にあり、同じリリースを取得・導入できるインストール済みのスクリプト形 `spirits` を既定経路または隔離経路で起動する
- **THEN** 検証済みの Bootstrap 手段が既存の準備処理で再導入してから起動役 JS と Pi が起動する

#### Scenario: Bun の記録が無い set の再導入
- **WHEN** set id は一致するが導入時の状態が Bun の実行ファイル digest を記録しない set でコンパイル済み起動役を起動する
- **THEN** その set は未導入として扱われ、動作中の起動役と同じリリースから再導入されてから Pi が起動する

#### Scenario: 未コンパイルでの移行しない
- **WHEN** Bun の実行ファイル digest を記録しない旧形式の set が current にあり、ソースから未コンパイル実行で既定経路・隔離経路を起動する
- **THEN** 取得は行われず、導入方法が表示され、終了コードは非ゼロになる

#### Scenario: 取得不能な実行の旧形式拒否
- **WHEN** 旧形式の set が current にあり、同じリリースの manifest を取得できない状態でインストール済み起動役を起動する
- **THEN** 再導入は行われず、理由と明示更新の案内が表示され、終了コードは非ゼロになる

#### Scenario: 検証を通らない set の非起動
- **WHEN** Bun の実行ファイル digest を記録する現行形式で、同じ id の set が検証を通らない状態の隔離経路を通常起動する
- **THEN** Pi は起動せず、ネットワークや helper による自動再導入もせず、理由と復旧手順が表示され、終了コードは非ゼロになる

### Requirement: npm 版 set の起動前の整合性検証
システムは、npm 版 set の起動前に、一式に置いた空の設定ファイルの内容が記録された値と一致することを確認しなければならない。(MUST)
システムは、実行される npm ツリーの整合性を実行前に確認し、実際の読み込み先が改変されているときは Pi を起動してはならない。(MUST)
システムは、npm 版 set の起動時に、Bun の実行ファイル digest の記録と照合を必須とし、ソースからの未コンパイル実行・検証限定・取得不能の経路では記録しない旧形式の set を起動してはならない。(MUST)
起動役 JS を実行する前にも、起動に使う Bun と空の設定ファイルの digest を確認し、現行形式で一致しないときはネットワークや helper 取得を使わずに起動役 JS と Pi の双方を起動してはならない。(MUST) それ以外の破損は起動役 JS 内の既存検証で Pi を起動してはならない。(MUST)

#### Scenario: 空の設定ファイルの内容の照合
- **WHEN** 現行形式の set で、空の設定ファイルの内容が記録された値と異なる状態で managed 経路を起動する
- **THEN** Pi は起動せず、理由と復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: 実際の読み込み先の改変
- **WHEN** 実行される npm ツリーの読み込み先が記録された値と異なる set で managed 経路を起動する
- **THEN** 起動役 JS の既存検証が失敗し、Pi は起動せず、理由と復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: Bun の記録の必須
- **WHEN** ソースからの未コンパイル実行、検証限定の経路、または同じリリースを取得できない状態で、Bun の実行ファイル digest を記録しない旧形式の set で managed 経路を起動する
- **THEN** Pi は起動せず、再導入もせず、明示更新の案内が表示され、終了コードは非ゼロになる

#### Scenario: 起動役 JS の事前検査
- **WHEN** 現行形式で、インストール済みのスクリプト形が起動に使う Bun または空設定が改変された状態で通常起動する
- **THEN** 起動役 JS は実行されず、Pi も起動せず、ネットワークや helper 取得を使わずに理由と復旧手順が表示されて非ゼロで終了する

### Requirement: 実験経路の明示選択
システムは、専用 Pi を使う隔離経路 `spirits managed-pi` を、利用者が明示的に指定した場合だけ起動しなければならない。(SHALL)
隔離経路は、システムの `pi`、PATH 上の `pi`、既定の managed 起動を暗黙に使用してはならない。(MUST)
取得・導入できるインストール済みスクリプト形では、未導入時も検証済みの Bootstrap 手段で専用 Pi を用意して起動する。(MUST) ソースからの未コンパイル実行、検証限定・取得不能の経路では、未導入時に取得せず、導入方法を示して非ゼロで終了する。(MUST)
専用 Pi が破損・非対応の場合は理由と復旧手順を表示して非ゼロで終了し、既定経路へ黙って切り替えてはならない。(MUST)
隔離経路は、起動前に実行プラットフォームが対応表の platform と一致することを確認し、一致しない場合は Pi を spawn せず理由を表示して非ゼロで終了しなければならない。(MUST)
この要件は隔離経路のみを対象とし、既定経路の agent dir と引数の扱いは別の要件が定める。(MUST)

#### Scenario: 明示指定による起動
- **WHEN** 利用者が専用 Pi の導入後に `spirits managed-pi -- --help` を実行する
- **THEN** 絶対パスで管理された専用 Pi が起動し、システムの `pi` は使用されない

#### Scenario: 明示指定なしの通常起動
- **WHEN** 利用者が `spirits` を引数なしで実行する
- **THEN** 隔離経路の明示選択は適用されず、既定経路の managed が起動する

#### Scenario: 未導入時の失敗
- **WHEN** ソースからの未コンパイル実行、検証限定の経路、または同じリリースを取得できない状態で、専用 Pi を導入せずに `spirits managed-pi` を実行する
- **THEN** 専用 Pi が未導入である旨と導入コマンドが表示され、取得は行われず、終了コードは非ゼロになり、システムの `pi` は起動しない

#### Scenario: インストール済みスクリプトの初回準備
- **WHEN** 専用 Pi を導入せず、同じリリースを取得・導入できるインストール済みのスクリプト形で `spirits managed-pi` を実行する
- **THEN** 検証済みの Bootstrap 手段が専用 Pi を用意してから隔離経路が起動し、システムの `pi` は使用されない

#### Scenario: 破損時の非 fallback
- **WHEN** 管理された専用 Pi の実行ファイルが改変され、記録されたチェックサムと一致しない状態で `spirits managed-pi` を実行する
- **THEN** 整合性検証の失敗が表示され、終了コードは非ゼロになり、既定経路へ切り替わらない

#### Scenario: 非対応プラットフォーム
- **WHEN** 対応表が `linux-x64` の専用 Pi を別のプラットフォームで起動しようとする
- **THEN** 非対応である旨と復旧手順が表示され、終了コードは非ゼロになり、Pi は spawn されない

### Requirement: 専用成果物の対応付けと導入
システムは、専用 Pi の版、Pi artifact のチェックサム、spirits 拡張 bundle の版とチェックサム、必要なアセット、対象プラットフォームを 1 つの対応表として扱わなければならない。(SHALL)
導入は、実行前にすべての成果物の取得元とチェックサムを検証し、1 つでも不一致または欠落があれば何も配置してはならない。(MUST)
導入先は通常の `~/.spirits/bin` および `~/.spirits/agent` のファイルを置換してはならない。(MUST)

#### Scenario: 対応する組の導入
- **WHEN** 対応表に記録された Pi artifact、拡張 bundle、アセットをすべて取得でき、チェックサムが一致する
- **THEN** 専用経路用の領域に成果物が配置され、導入が成功した旨と Pi と拡張の版が表示される

#### Scenario: チェックサム不一致
- **WHEN** 拡張 bundle のチェックサムが対応表と一致しない
- **THEN** 配置は行われず、既存の導入済み成果物は変更されず、終了コードは非ゼロになる

#### Scenario: 組み合わせの不一致
- **WHEN** 対応表に記録されていない Pi の版を指定して導入する
- **THEN** 未対応の組み合わせである旨が表示され、成果物は配置されない

#### Scenario: 通常配布物の維持
- **WHEN** 専用 Pi を導入する
- **THEN** `~/.spirits/bin/spirits`、`~/.spirits/bin/theme/`、既存の `spirits update` の動作は変更されない

### Requirement: 明示的な更新と復旧
システムは、専用 Pi の更新を明示的な更新操作でのみ行い、実験経路の起動時に最新版の確認や自動更新を行ってはならない。(MUST)
更新に失敗した場合、システムは、同一 set id への配置が成功していない限り、更新前の検証済み成果物が起動可能なまま残ることを保証しなければならない。(SHALL)
同じ set id への配置が成功した後で `current` 切替だけが失敗した場合、システムは配置済みのセットを確定点とし、更新前の成果物を維持しない。(MUST)
再導入は、既存の専用経路用成果物が破損または欠落している場合に、対応表の同じ組へ復旧できなければならない。(SHALL)

#### Scenario: 起動時に更新しない
- **WHEN** 専用 Pi の新しい版が公開された後に `spirits managed-pi` を起動する
- **THEN** ネットワークによる版の確認や自動更新は発生せず、導入済みの版で起動する

#### Scenario: 明示更新
- **WHEN** 利用者が `spirits managed-pi update` を実行し、新しい対応表の取得と検証に成功する
- **THEN** 専用 Pi と拡張 bundle が対応する組に置き換わり、次回の実験経路の起動から新しい組が使われる

#### Scenario: 更新失敗時の維持
- **WHEN** 更新の途中でチェックサム検証または配置が失敗する
- **THEN** 終了コードは非ゼロになり、更新前の専用 Pi と拡張 bundle はそのまま起動できる

#### Scenario: 破損からの復旧
- **WHEN** 専用経路用の拡張 bundle が欠落している状態で同じ版を再導入する
- **THEN** 対応表の検証済み bundle が再配置され、実験経路が再び起動できる

### Requirement: 起動前の保存先の確定
システムは、隔離経路の起動において、`--help`、`--version` を含む Pi の実行前に、専用 Pi のアプリ名を spirits に固定し、保存先を `<managed root>/agent` の隔離 agent dir に確定しなければならない。(SHALL)
隔離経路の未指定時の保存先は `~/.spirits/managed-pi/agent` とし、既存の `~/.spirits/agent` を使ってはならない。(MUST)
隔離経路では `PI_CODING_AGENT_DIR` および旧名の session dir を保存先の指定として読んではならない。(MUST)
`SPIRITS_CODING_AGENT_DIR` が未指定の場合、および wrapper が通常経路向けに注入した既定値だけが存在する場合は、明示指定として扱わず、固定の隔離 agent dir を使わなければならない。(MUST)
この要件は隔離経路にだけ適用し、既定経路の保存先は「既定経路の agent dir」が定める。(MUST)

#### Scenario: 保存先の既定値
- **WHEN** `SPIRITS_CODING_AGENT_DIR` を設定せずに `spirits managed-pi --help` を実行する
- **THEN** 専用 Pi の表示は spirits になり、保存先は `<home>/.spirits/managed-pi/agent` として解決され、既存の `~/.spirits/agent` は作成も変更もされず、通常経路向けの既定注入は明示指定として扱われない

#### Scenario: 明示された保存先
- **WHEN** `SPIRITS_CODING_AGENT_DIR` に `<home>/.spirits/managed-pi/agent` と同じ実体パスを設定して `spirits managed-pi` を起動する
- **THEN** その隔離 agent dir だけが保存先として使われ、既存の `~/.spirits/agent` は使われない

#### Scenario: 旧環境変数の無視
- **WHEN** `PI_CODING_AGENT_DIR=/tmp/old-agent` と旧名の session dir を設定して `spirits managed-pi` を起動する
- **THEN** 保存先は `/tmp/old-agent` ではなく隔離 agent dir になり、session dir もその配下になる

### Requirement: 専用 Pi の package dir の固定
`PI_PACKAGE_DIR` は専用 Pi の package dir に固定するか除去し、外部の値で app 名、版、アセットを差し替えられてはならない。(MUST)
この要件は隔離経路にだけ適用し、既定経路の保存先は「既定経路の agent dir」が定める。(MUST)

#### Scenario: package dir の差し替え防止
- **WHEN** `PI_PACKAGE_DIR` に別の package.json を持つディレクトリを指定して `spirits managed-pi --version` を実行する
- **THEN** app 名、版、アセットは専用 Pi の対応表の値のままで、指定した package の値にはならない

### Requirement: 隔離 agent dir のパス安全性
システムは、隔離経路の隔離 agent dir を起動前に解決し、既存 agent dir との一致・包含、symlink、managed root 外への解決、ディレクトリ以外の実体を検出した場合、Pi を spawn せず理由付きで非ゼロ終了し、既定経路へ fallback してはならない。(MUST)
隔離 agent dir は実ディレクトリとして必要な場合だけ作成し、所有者だけが読み書きできる権限にしなければならない。(SHALL)
パス判定は正規化と実体パスで行い、OS レベルのサンドボックスを提供するものではない。(MUST)
この検査を既定経路に適用してはならない。(MUST)

#### Scenario: 既存 agent dir との一致
- **WHEN** 隔離 agent dir の実体パスが既存 `~/.spirits/agent` と一致する、または一方が他方を包含する
- **THEN** 隔離経路の起動は拒否され、既存 agent dir は変更されず、理由と安全な実験開始手順が表示される

#### Scenario: symlink の拒否
- **WHEN** `<managed root>/agent` またはその既存の構成要素が symlink で、既存 agent dir や managed root 外を指す
- **THEN** 隔離経路の起動は拒否され、Pi は spawn されず、既存 agent dir は変更されない

#### Scenario: 安全な隔離ディレクトリの作成
- **WHEN** 一時 HOME の managed root に symlink のない隔離 agent dir がまだ存在しない
- **THEN** 起動前に実ディレクトリが所有者のみ読み書き可能な権限で作成され、子プロセスの保存先はそのディレクトリになる

#### Scenario: ディレクトリ以外の実体
- **WHEN** `<managed root>/agent` が通常ファイルまたは managed root 外を指すパスとして存在する
- **THEN** 隔離経路の起動は拒否され、Pi は spawn されない

#### Scenario: 既定経路には適用しない
- **WHEN** 既定経路で `~/.spirits/agent` を agent dir として managed を起動する
- **THEN** 隔離 agent dir のパス安全性の検査は行われず、起動は拒否されない

### Requirement: 隔離保存先の明示指定
システムは、隔離経路において `SPIRITS_CODING_AGENT_DIR` が利用者により明示された場合、正規化とパス安全性の検査の後に隔離 agent dir と一致するときだけ受け付けなければならない。(SHALL)
一致しない指定、相対パス、`~` 指定、managed root 外を指す指定は、Pi を spawn せず理由付きで非ゼロ終了しなければならない。(MUST)
拒否時は隔離 agent dir を作成してはならない。(MUST)
警告の承認や force でこの判定を解除する機能を提供してはならない。(MUST)
この要件は隔離経路にだけ適用し、既定経路は agent dir を任意の場所に許す。(MUST)

#### Scenario: 一致しない明示指定
- **WHEN** `SPIRITS_CODING_AGENT_DIR=~/.spirits/agent` または任意の `/tmp/agent` を設定して `spirits managed-pi` を起動する
- **THEN** 起動は拒否され、指定されたパスは使われず、既存 agent dir も隔離 agent dir も作成・変更されない

#### Scenario: 相対パスと managed root 外
- **WHEN** `SPIRITS_CODING_AGENT_DIR` に相対パス、`~` を含むパス、または managed root 外へ解決されるパスを設定して隔離経路を起動する
- **THEN** 起動は拒否され、Pi は spawn されず、理由と固定された隔離 agent dir が表示される

#### Scenario: force の不在
- **WHEN** 利用者が拒否を回避するための追加オプションや環境変数を探す
- **THEN** 警告の承認や force で隔離判定を解除する機能は存在しない

#### Scenario: 既定経路では受理する
- **WHEN** 同じ `SPIRITS_CODING_AGENT_DIR=/tmp/agent` を設定して既定経路を起動する
- **THEN** 拒否せず、そのパスが agent dir として専用 Pi に渡る

### Requirement: 継承環境と session dir の sanitize
システムは、隔離経路の managed Pi の起動時に、identity と保存先を変える継承環境変数を固定または除去しなければならない。(MUST)
app 名と project config dir は managed bundle の `package.json` overlay だけで決め、子プロセスの環境変数としては立てない。(MUST) overlay 以外の経路で app 名や config dir を差し替えてはならない。(MUST)
隔離経路では `SPIRITS_CODING_AGENT_SESSION_DIR` を隔離 agent dir 配下に固定し、旧名の session dir および `PI_CODING_AGENT_DIR` は除去しなければならない。(MUST)
API キー、proxy、provider 設定など、保存先と identity 以外の変数は保持しなければならない。(MUST)

#### Scenario: identity の overlay 一本化
- **WHEN** managed 起動で子プロセスに渡す環境を組み立てる
- **THEN** app 名と config dir を指定する環境変数は含まれず、identity は overlay の `package.json` からのみ決まる

#### Scenario: identity の継承値
- **WHEN** 親環境に異なる app 名指定や config dir 指定、`PI_CODING_AGENT_DIR` が設定されている
- **THEN** 子プロセスではそれらが除去または無視され、identity は overlay の `package.json` からのみ決まり、既存 agent dir は使われない

#### Scenario: session dir の固定
- **WHEN** 親環境に `SPIRITS_CODING_AGENT_SESSION_DIR` または旧名の session dir が設定されている
- **THEN** 隔離経路の子プロセスの session dir は隔離 agent dir 配下になり、親の指定した外部 session dir は使われない

#### Scenario: 必要な環境変数の保持
- **WHEN** API キー、proxy、provider 設定を設定して managed 起動を行う
- **THEN** それらの値は子プロセスに引き継がれ、保存先と identity の sanitize だけが行われる

### Requirement: managed 起動のパス指定引数の制限
システムは、隔離経路の起動引数のうち、既存データや外部 session、隔離 agent dir の外の設定・認証を指せる `--session`、`--fork`、`--session-dir`、`--export`、`--agent-dir` を拒否しなければならない。(MUST)
`--continue`、`--resume`、`--session-id` は固定された隔離 session dir の範囲で許可しなければならない。(SHALL)
拒否時は Pi を spawn せず、引数名と安全な代替を表示して非ゼロ終了しなければならない。(MUST)
この制限を既定経路に適用してはならない。(MUST)

#### Scenario: 外部 session dir の拒否
- **WHEN** `spirits managed-pi --session-dir ~/.spirits/agent/sessions` を実行する
- **THEN** 起動は拒否され、Pi は spawn されず、固定された隔離 session dir を使う案内が表示される

#### Scenario: 外部 session ファイルの拒否
- **WHEN** `spirits managed-pi` の `--session`、`--fork`、`--export` に既存 agent dir 配下のパスを指定する
- **THEN** 起動は拒否され、既存 session は読まれず、Pi は spawn されない

#### Scenario: 外部 agent dir の拒否
- **WHEN** `spirits managed-pi --agent-dir /tmp/agent` を実行する
- **THEN** 起動は拒否され、Pi は spawn されず、固定の隔離 agent dir と、`SPIRITS_CODING_AGENT_DIR` を使った安全な開始手順が表示される

#### Scenario: 隔離 session dir 内の再開
- **WHEN** `--continue`、`--resume`、`--session-id` を指定して隔離経路を起動する
- **THEN** session の探索と保存は隔離 agent dir 配下の session dir に限定される

#### Scenario: 区切りより後ろに置いても拒否する
- **WHEN** `spirits managed-pi -- --agent-dir /tmp/agent` を実行する
- **THEN** 起動は拒否され、Pi は spawn されない (走査は専用 Pi に渡す引数列全体で行い、`--` の前後を問わない。既存の `--session-dir` と同じ規則)

#### Scenario: 既定経路では拒否しない
- **WHEN** 既定経路で `--session`、`--fork`、`--session-dir`、`--export`、`--agent-dir` を指定する
- **THEN** 引数はそのまま専用 Pi へ渡り、拒否メッセージは出ない

### Requirement: 必要な環境変数の保持
システムは、identity と保存先の確定のために干渉する変数だけを処理し、API キー、proxy、認証情報など Pi の実行に必要な環境変数を一律に削除してはならない。(MUST)
作業ディレクトリは Pi の project 探索にだけ使い、システム Pi の agent dir や設定を読んではならない。(MUST)

#### Scenario: API キーと proxy の保持
- **WHEN** `ANTHROPIC_API_KEY` と `HTTPS_PROXY` を設定して `spirits managed-pi` を起動する
- **THEN** 専用 Pi のプロセス環境に両方の値が引き継がれる

#### Scenario: システム Pi の設定を読まない
- **WHEN** 実 HOME に `~/.pi/agent/settings.json` があり、隔離した HOME で `spirits managed-pi --help` を実行する
- **THEN** 専用経路は実 HOME の `~/.pi` を読み書きせず、隔離した保存先だけを使う

### Requirement: 拡張 bundle とホスト SDK の一体性
システムは、専用 Pi に読み込む spirits 拡張を、Markdown などのアセットを文字列として埋め込んだ事前 bundle として配布しなければならない。(SHALL)
bundle は Pi が提供する host module を external に保ち、Pi SDK、TUI、typebox の別実体を内包してはならない。(MUST)
専用 Pi 上で rlm の子セッションを生成する場合、親と同じホスト実体の SDK を使わなければならない。(SHALL)

#### Scenario: Markdown アセットの保持
- **WHEN** 専用 Pi で bundle 済み拡張をロードし、同梱スキルを書き出す
- **THEN** 書き出された `SKILL.md` は raw Markdown であり、HTML 化された内容ではない

#### Scenario: host module の同一性
- **WHEN** 専用 Pi で bundle 済み拡張をロードし、拡張が参照する Pi の版を確認する
- **THEN** 参照される版は専用 Pi artifact の版と一致し、bundle 内の別の Pi SDK の版にはならない

### Requirement: 既存データの非破壊な利用
隔離経路は、実験期間中、既存の `~/.spirits/agent` を直接利用してはならない。(MUST)
隔離経路は、既存 agent dir の自動コピー、移行、同期、削除、バックアップ作成を行ってはならない。(MUST)
既定経路は既存の agent dir を利用し、初回起動前のバックアップだけが「初回起動前の agent dir バックアップ」の要件に従って行われる。(SHALL)
通常の `spirits` 起動は既定経路の managed であり、その保存先は agent dir の要件が定める。(SHALL)

#### Scenario: 既存設定の読み取り
- **WHEN** 既存 `~/.spirits/agent` に settings、auth、sessions、extensions がある状態で隔離経路を起動する
- **THEN** 隔離経路はそれらを自分の agent dir として読み込まず、隔離 agent dir を使い、既存ファイルを変更しない

#### Scenario: 既存 agent dir の不変
- **WHEN** 一時 HOME の `~/.spirits/agent` に settings、auth、sessions、extensions の fixture を置き、その HOME で隔離経路の install、update、repair、help、version、起動を行う
- **THEN** 既存 agent dir の内容と更新時刻は操作の前後で変わらない

#### Scenario: 自動移行をしない
- **WHEN** 隔離経路を初めて起動する
- **THEN** 既存データの自動コピー、自動変換、バックアップの自動作成、旧ディレクトリの削除は行われず、隔離 agent dir だけが使われる

#### Scenario: 変換が必要な操作の記録
- **WHEN** 互換性ランナーの書き込み互換判定に、変換を必要とする操作を渡す
- **THEN** 結果は成功ではなく `limited` と `aborted` の理由を含み、隔離経路が触れた agent dir の fixture は変更されず、書き込み互換は未確認であることを記録に残す

#### Scenario: 書き込み互換の未確認表示
- **WHEN** managed 経路の利用者向け文書 (`docs/spirits-managed-pi.md`、`packages/spirits/README.md`) と実測記録を確認する
- **THEN** 既存データの書き込み互換について `docs/agent-data-compat` の実測範囲とその未確認部分を区別して示し、実測していない範囲を実証済みとして記載しない

#### Scenario: 通常経路の維持
- **WHEN** 同じ HOME で既定経路の `spirits` を起動する
- **THEN** 保存先は `~/.spirits/agent` になり、`~/.spirits/managed-pi/agent` は使わない

### Requirement: managed コマンドの副作用
システムは、`install`、`update`、`repair`、wrapper `help` が既存 agent dir と隔離 agent dir を作成・変更してはならない。(MUST)
隔離経路の `--help`、`--version`、通常起動は、Pi の起動前に隔離 agent dir を確定し、既存 agent dir を作成・変更してはならない。(MUST)
隔離 agent dir の作成は隔離経路の起動時にだけ行い、既存データのコピーや移行を含んではならない。(SHALL)
初回起動前の agent dir バックアップは既定経路の起動時にだけ行う。(MUST)

#### Scenario: 導入と復旧の副作用
- **WHEN** `spirits managed-pi install`、`update`、`repair`、または wrapper の `help` を実行する
- **THEN** 既存 agent dir と隔離 agent dir のどちらも作成・変更されず、`~/.spirits/backups` にも何も作られない

#### Scenario: Pi の help と version
- **WHEN** `spirits managed-pi --help` または `spirits managed-pi --version` を実行する
- **THEN** Pi の起動前に隔離 agent dir が確定し、既存 agent dir は作成・変更されない

#### Scenario: 通常 managed 起動
- **WHEN** 引数なしの `spirits managed-pi` を実行する
- **THEN** 隔離 agent dir が保存先になり、既存 agent dir のコピー、移行、同期は行われない

### Requirement: 専用経路の非依存性
専用経路の起動と互換性テストは、M3 以降の機能(rlm、Continual Harness、Phase 2)の存在を前提に、通常起動や配布の既定経路を変更してはならない。(MUST)
専用経路の起動は、Pi の更新確認、既定経路の自己更新、テレメトリの既定動作を変更してはならない。(MUST)

#### Scenario: 既定経路の非変更
- **WHEN** 専用経路を導入した後に通常の `spirits` と `spirits update` を実行する
- **THEN** それぞれの出力、保存先、終了コードは専用経路の導入前と同じである

#### Scenario: 更新通知の非変更
- **WHEN** 専用経路を起動する
- **THEN** 既存の `PI_SKIP_VERSION_CHECK` とテレメトリの既定値が通常起動と異なる扱いを受けない

### Requirement: 中核でない機能の失敗は中核に伝播しない
Pi は拡張の初期化関数が例外を出したとき、その拡張が登録したものを全て取り捨てる。managed 経路は、中核(`tsrepl`、`rlm`、memory / goal / skills / prompts、同梱 OpenSpec skill、session TODO)以外機能の登録失敗で中核まで利用不可にしてはならない。(MUST)
失敗した機能は起動時の通知で 1 回だけ名指しし、同じ失敗を繰り返し通知してはならない。(MUST) 中核の登録失敗は、引き続きロード失敗として扱う。
routing が登録できない場合でも `rlm` は動作を保つ。(MUST) 親が物理モデルを選ぶ場合はそのままそのモデルを子に渡し、親が `spirits/auto` を選ぶ場合は保存済みの既定 role で強弱を決める。
route の途中で role badge の更新が失敗しても、そのリクエストを止めてはならない。(MUST)

#### Scenario: 仮想モデルを受け取れない host
- **WHEN** `registerVirtualModel` が例外を出す host で spirits 拡張を起動する
- **THEN** `tsrepl`、`rlm`、harness のツール、session TODO は登録されており、routing が使えない旨が 1 回だけ伝えられる

#### Scenario: コマンドを受け取れない host
- **WHEN** `registerCommand` が例外を出す公式 Pi で spirits 拡張を起動する
- **THEN** 中核は登録されており、専用コマンドが使えない旨が 1 回だけ伝えられる

#### Scenario: footer が書けない host
- **WHEN** route が role を決めた後、role badge の status 行の書き込みが例外を出す
- **THEN** そのリクエストは route の選んだモデルで返り、例外は利用者に届かない

### Requirement: 既定経路の agent dir
既定経路の managed は、host の起動引数 `--agent-dir <dir>` が指定済みならその値を、次に `SPIRITS_CODING_AGENT_DIR` が設定済みならその値を、どちらも無い場合は `~/.spirits/agent` を agent dir に使う。(SHALL) 旧名 `PI_CODING_AGENT_DIR` は保存先の指定として読まない。(MUST)
`--agent-dir` と環境変数の値の解決は host と同じ規則で行い、走査は専用 Pi に渡す引数列 (起動役自身の先頭の `--` を除いたうしろの列) に対して行い、その列の中の最初の `--` で止める。(MUST) 複数の指定は最後の値が勝つ。(MUST) 値を伴わない `--agent-dir` と `--agent-dir=<dir>` の形は保存先として読まず、起動役は host のエラー文を再現しない。(MUST)
既定経路は agent dir のコピー、移行、同期を行ってはならない。(MUST)

#### Scenario: 既定の保存先
- **WHEN** `--agent-dir` をも指定せず `SPIRITS_CODING_AGENT_DIR` も設定せずに既定経路で managed を起動する
- **THEN** 子プロセスの agent dir は `~/.spirits/agent` になり、`~/.spirits/managed-pi/agent` は使われない

#### Scenario: 明示された保存先
- **WHEN** `SPIRITS_CODING_AGENT_DIR=/tmp/spirits-agent` を設定して既定経路で managed を起動する
- **THEN** 子プロセスの agent dir は `/tmp/spirits-agent` になる

#### Scenario: 旧環境変数の無視
- **WHEN** `PI_CODING_AGENT_DIR=/tmp/old-agent` だけを設定して既定経路で managed を起動する
- **THEN** agent dir は `/tmp/old-agent` ではなく `~/.spirits/agent` になる

#### Scenario: 起動引数が環境変数に勝つ
- **WHEN** `SPIRITS_CODING_AGENT_DIR=/tmp/from-env` を設定したうえで `spirits --agent-dir /tmp/from-flag` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/from-flag` になり、環境変数の値は保存先として使われない

#### Scenario: 最後の指定が勝つ
- **WHEN** `spirits --agent-dir /tmp/first --agent-dir /tmp/second` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/second` になる

#### Scenario: 起動役の区切りを通した指定は host も読む
- **WHEN** `spirits -- --agent-dir /tmp/passed-agent` を実行する
- **THEN** 起動役が扱う agent dir は `/tmp/passed-agent` になる。起動役自身の先頭の `--` は除かれて host に渡るため、host も同じ値を保存先として読む

#### Scenario: 二重の区切りより後ろは引数として読まない
- **WHEN** `spirits -- -- --agent-dir /tmp/not-an-option` を実行する
- **THEN** 起動役は agent dir として `/tmp/not-an-option` を使わず、`SPIRITS_CODING_AGENT_DIR` または `~/.spirits/agent` を使う。引数はそのまま host へ渡り、host も走査を止めて model への prompt として扱う

#### Scenario: 区切りを通した通常の引数は現行どおり
- **WHEN** `spirits -- --version` を実行する
- **THEN** 起動役の agent dir は `~/.spirits/agent` のままで、`--version` はそのまま host に渡る

#### Scenario: 値を伴わない指定と `=` 形式は読まない
- **WHEN** 値を伴わない `spirits --agent-dir` および `spirits --agent-dir=/tmp/eq-agent` を実行する
- **THEN** どちらも保存先として読まず、`SPIRITS_CODING_AGENT_DIR` または `~/.spirits/agent` を使い、引数はそのまま host へ渡す。起動役は host のエラー文を出力しない
- **AND** 「値を伴わない」は引数列の末尾にある `--agent-dir` と空値 `--agent-dir ""` を指す。直後に別の語が在るときは host と同じくその語を値として読む (`spirits --agent-dir --continue` の保存先は `<作業ディレクトリ>/--continue`。対象版 host 実体でも exit 0 で同じディレクトリを使い、`--continue` を旗としては適用しないことを実測した)

#### Scenario: 展開と絶対化
- **WHEN** home 配下を指す `spirits --agent-dir ~/work/agent`、作業ディレクトリからの相対指定 `spirits --agent-dir rel-agent`、URL 指定 `spirits --agent-dir file:///tmp/url-agent` を実行する
- **THEN** 起動役が扱う agent dir はそれぞれ home 配下の絶対パス、作業ディレクトリから解決した絶対パス、`/tmp/url-agent` になり、host が実際に使うディレクトリと一致する

#### Scenario: 環境変数の値も同じ規則で展開する
- **WHEN** `SPIRITS_CODING_AGENT_DIR=~/from-env-agent` を設定した場合と `SPIRITS_CODING_AGENT_DIR=file:///tmp/from-url-agent` を設定した場合に既定経路で起動する
- **THEN** 起動役が扱う agent dir はそれぞれ home 配下の絶対パスと `/tmp/from-url-agent` になり、host が実際に使うディレクトリと一致する

#### Scenario: 環境変数の相対指定は絶対化しない
- **WHEN** `SPIRITS_CODING_AGENT_DIR=rel-agent` (相対指定) を設定して既定経路で起動する
- **THEN** 起動役が扱う agent dir はその相対指定のままで、`~/.spirits/agent` や絶対パスへは置き換えない (host の `getAgentDir()` も相対を絶対化しないため、host が実際に使うディレクトリと一致する)

#### Scenario: 読み取っても引数は書き換えない
- **WHEN** 既定経路で `spirits --agent-dir /tmp/spirits-agent` を実行する
- **THEN** 専用 Pi へ渡す引数に `--agent-dir` とその値がそのまま残り、削除も複製も並び替えも起きていない

#### Scenario: 解決した値を子プロセスの環境に先行注入しない
- **WHEN** `--agent-dir /tmp/spirits-agent` を付けた既定経路の起動で子プロセスを立てる
- **THEN** 子プロセスの環境に入れる agent dir は現行どおり環境変数か既定の値で、`--agent-dir` から解決した値は注入しない。保存先は host がその引数から決める

### Requirement: 既定経路の引数透過
既定経路は、ホストの CLI 引数を `--` なしでそのまま受け付け、専用 Pi へ渡さなければならない。(SHALL)
`--continue`、`--resume`、`--session`、`--fork`、`--session-dir`、`--export` を含むホストの引数を既定経路で拒否してはならない。(MUST)
spirits のサブコマンド (`update`、`managed-pi`)、`--version` / `-v`、`--help` / `-h` の扱いは起動役が定める。(SHALL)
第一引数が host 自身の第一引数でのみ dispatch されるコマンド語 (`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`) の起動は拒否してはならず (MUST NOT)、起動役は拡張 bundle の読み込み引数を付けない host を既定経路で起動し、語とその以降の引数を途中の `--` を含めて書き換えずに渡して、host の終了コードをそのまま返さなければならない。(SHALL) `--` の後ろに置いた語は host への透過扱いとする。(SHALL) コマンド語の一覧は host descriptor が持つ。

#### Scenario: 既存 session の指定
- **WHEN** 既定経路で `spirits --session <file>` を実行する
- **THEN** 引数を書き換えずに専用 Pi へ渡し、拒否メッセージを出さない

#### Scenario: 継続と再開
- **WHEN** 既定経路で `spirits --continue` および `spirits --resume` を実行する
- **THEN** 専用 Pi にそのまま渡り、起動は拒否されない

#### Scenario: サブコマンドは従来のまま
- **WHEN** 既定経路化後に `spirits update` と `spirits managed-pi help` を実行する
- **THEN** それぞれ自己更新と managed wrapper help が従来どおり実行される

#### Scenario: host のコマンド語は拒否する
- **WHEN** 既定経路で `spirits install <source>` を実行する
- **THEN** 起動役はコマンド語を理由に起動を拒否しない。host は拡張 bundle の読み込み引数を付けずに spawn され、`install <source>` がそのまま渡り、成功でも失敗でも終了コードは host の終了コードになる
- **AND** 保存先は「既定経路の agent dir」の優先に従い、`--agent-dir` と `SPIRITS_CODING_AGENT_DIR` による明示指定が無ければ `~/.spirits/agent` になり、`~/.pi/agent` には書き込まれない

#### Scenario: コマンド語の起動が bundle 引数なしである実測記録
- **WHEN** コマンド語の起動コマンドを確認する
- **THEN** 語に拡張 bundle の読み込み引数を付けるとコマンドとして実行されないことを、公式 Pi の固定 host 実測 (Pi 1.5.0 で `-e <bundle> list` は prompt 扱い、`<host> list -e <bundle>` は `Unknown option -e for "list"`) に基づいて記録したままにしている

#### Scenario: コマンド語の以降の引数とセパレータが保たれる
- **WHEN** 既定経路で `spirits mcp add <name> -- <command> <引数>` を実行する
- **THEN** host へ渡すコマンドは `mcp add <name> -- <command> <引数>` の順と値がそのまま保たれる

#### Scenario: host のコマンドが失敗した終了コードがそのまま返る
- **WHEN** 既定経路で存在しない対象を `spirits remove <source>` 実行し、host が非ゼロで終わる
- **THEN** spirits も同じ非ゼロの終了コードで終わる

#### Scenario: 第一引数でない host コマンドは透過する
- **WHEN** 既定経路で `spirits -- list` を実行する
- **THEN** 引数を書き換えずに拡張 bundle の読み込み引数を付けた専用 Pi へ渡す (host は prompt として扱う)

#### Scenario: 第一引数が語でない起動は従来のまま
- **WHEN** 既定経路で `spirits --agent-dir <dir> list` を実行する
- **THEN** 拡張 bundle の読み込み引数を付けて `--agent-dir <dir> list` をそのまま渡し、コマンド語起動の扱いにはしない

### Requirement: 初回起動前の agent dir バックアップ
システムは、既定経路で managed を初めて起動する前に、その agent dir のバックアップを 1 回だけ取得しなければならない。(SHALL)
対象は「その起動で host が実際に使う agent dir」とし、`--agent-dir` 指定時はそのディレクトリを指す。(MUST)
保存先は `~/.spirits/backups/agent-<UTC 時刻>/` とし、ファイルとディレクトリのパーミッションを保ち、実行済みであることを managed root に agent dir ごとに記録して、記録済みの agent dir では 2 回目以降取得しない。(SHALL)
コピーするルートと実行済み記録のキーは同じ実体とし、保存先が決まらない指定と存在しない agent dir では何もコピーしない。(MUST) 存在しない agent dir では実行済みだけを記録し、保存先が決まらない指定では記録も増やさない。(SHALL)
バックアップの保存先とサイズ、およびシンボリックリンクとその参照先を表示しなければならない。(SHALL)

#### Scenario: 1 回だけの取得
- **WHEN** 既存 agent dir がある環境で既定経路の managed を 2 回起動する
- **THEN** バックアップは 1 回目だけ取得され、2 回目は `~/.spirits/backups` に新しいディレクトリが増えない

#### Scenario: シンボリックリンクはリンクのまま
- **WHEN** agent dir に `skills -> ~/.pi/agent/skills` のシンボリックリンクがある状態でバックアップを取る
- **THEN** 保存先でもそれはシンボリックリンクであり参照先の内容はコピーされず、リンクと参照先が表示される

#### Scenario: 保存先とサイズ
- **WHEN** バックアップが完了する
- **THEN** 保存先のパスとコピーしたサイズが表示される

#### Scenario: 失敗時は起動しない
- **WHEN** バックアップの取得中に書き込みエラーが起こる
- **THEN** 専用 Pi は spawn されず、理由が表示され、終了コードは非ゼロになる

#### Scenario: 起動引数で変えた保存先がバックアップ対象
- **WHEN** `~/.spirits/agent` が在る環境で `spirits --agent-dir /tmp/other-agent` を初めて起動する
- **THEN** コピーされるのは `/tmp/other-agent` であり、`~/.spirits/agent` はコピーされない

#### Scenario: agent dir ごとの実行済み記録
- **WHEN** `/tmp/other-agent` のバックアップが記録済みの環境で、`--agent-dir` を付けない既定経路の起動を行う
- **THEN** `~/.spirits/agent` のバックアップが取得される (別ディレクトリの実行済み記録でスキップされない)

#### Scenario: 選択先がシンボリックリンクの実体
- **WHEN** `/tmp/link-agent` が `/tmp/real-agent` へのシンボリックリンクである環境で `spirits --agent-dir /tmp/link-agent` を初めて起動する
- **THEN** コピーされるのは実体 `/tmp/real-agent` の中身で、実行済み記録のキーも `/tmp/real-agent` である。同じ実体を指す別の指定 (別のリンクを含む) では 2 回目は取得しない。実体の配下に `skills -> ~/.pi/agent/skills` のリンクが在れば、保存先でもそれはリンクのままで参照先の内容はコピーされない

#### Scenario: 保存先が決まらない起動では退避しない
- **WHEN** 値を伴わない `--agent-dir` を付けた既定経路の起動を行う
- **THEN** バックアップは取得されず、実行済み記録も増えない。専用 Pi は spawn され、host が値を要求するエラーで終了する

### Requirement: 一式の取得元は起動役のリリース
システムは、managed の一式（公式 Pi artifact と spirits 拡張 bundle）の取得元を、動作中の起動役バイナリと同じリリースの manifest から決めなければならない。(SHALL)
最新リリースの manifest を既定として使用してはならない。(MUST)

#### Scenario: 同じリリースの manifest
- **WHEN** 0.7.0 の起動役バイナリが `spirits-v0.7.0` のリリースを解決して managed の一式を取得する
- **THEN** manifest、bundle、公式 Pi artifact はすべて `spirits-v0.7.0` から取得される

#### Scenario: 後から出た最新版を取らない
- **WHEN** 0.7.0 の起動役バイナリが動作し、`spirits-v0.8.0` が公開済みである
- **THEN** 0.7.0 のバイナリが取得する manifest は `spirits-v0.7.0` のものである

### Requirement: 既定経路の一式の欠落と失敗時の挙動
システムは、インストール済みの `spirits` の既定経路の起動時に managed の一式が未導入の場合、起動役と同じリリースから同じ規則で取得して導入し、続いて専用 Pi を起動しなければならない。(SHALL) スクリプト形では、この取得・導入を検証済みの Bootstrap 手段で行う。(MUST)
未コンパイルの実行で managed の一式が未導入の場合は、取得を行わず、`spirits managed-pi install` または `SPIRITS_MANAGED_PI_MANIFEST_URL` を使った導入方法を表示して非ゼロで終了しなければならない。(MUST)
取得に失敗した場合、および導入済みの一式が破損して検証を通らない場合は、専用 Pi を spawn せず、理由、修復コマンド `spirits managed-pi repair`、および旧版への戻し方を表示して非ゼロで終了しなければならない。(MUST)
失敗を理由に黙ってフォークや別ホストへ切り替えてはならない。(MUST)

#### Scenario: 未導入時の自動取得
- **WHEN** managed の一式が未導入の環境でコンパイル済み `spirits` を起動する
- **THEN** 起動役と同じリリースの一式を取得・検証して導入し、続いて専用 Pi を起動する

#### Scenario: インストール済みスクリプトの未導入
- **WHEN** managed の一式が未導入の環境でインストール済みのスクリプト形 `spirits` を起動する
- **THEN** 同じリリースの検証済み Bootstrap 手段が一式を導入し、起動役 JS と専用 Pi が起動する

#### Scenario: 未コンパイルでの未導入
- **WHEN** managed の一式が未導入の環境で `bun packages/spirits/bin/spirits.ts` を起動する
- **THEN** 一式は取得されず、`spirits managed-pi install` またはマニフェスト URL の指定方法が表示され、終了コードは非ゼロになる

#### Scenario: 破損時の非 fallback
- **WHEN** 導入済みの拡張 bundle が記録されたチェックサムと一致しない状態で既定経路の managed を起動する
- **THEN** 起動役 JS の既存検証が失敗し、専用 Pi は spawn されず、理由と `spirits managed-pi repair` と旧版への戻し方が表示され、終了コードは非ゼロになる

#### Scenario: 取得失敗時の非 fallback
- **WHEN** 一式の取得中にネットワークエラーが起こる
- **THEN** 理由と修復コマンドと旧版への戻し方が表示され、終了コードは非ゼロになり、フォークは起動しない

### Requirement: ホスト API の限定互換モード
システムは、ホストに spirits が必要とする任意 API が無い場合、拡張全体のロードを失敗させず、文書化された限定互換モードでロードしなければならない。(SHALL)
限定互換モードでは、利用できない機能を起動時に明示し、利用可能であるかのように表示してはならない。(MUST)
固定したホストに API が無いことは限定互換モードの通常の状態である。(SHALL)

#### Scenario: role API が無い場合のロード
- **WHEN** role 登録 API が無いホストで spirits 拡張を起動する
- **THEN** spirits 拡張はロードされ、`tsrepl` と TODO と harness のツールが登録され、role 関連機能が `/spirits-role` で提供される旨が表示される

#### Scenario: API が利用できる場合の通常動作
- **WHEN** 必要な API がすべて利用できるホストで spirits 拡張を起動する
- **THEN** 限定互換モードの通知は出さず、通常の登録が行われる

### Requirement: 単一の managed 起動
システムは、コンパイル済み・スクリプト形・未コンパイルを問わず、`spirits` の既定の起動経路として managed を起動しなければならない。(SHALL)
インストール済みのシェル入口は、検証済みの一式の Bun で起動役 JS を `--no-env-file` と一式の空設定を指す `--config` 付きで実行し、その JS が検証済みの一式の Bun で専用 Pi の npm エントリーポイントを起動して spirits 拡張 bundle を読み込む。ただし第一引数が host コマンド語の起動は、「既定経路の引数透過」に従い、拡張 bundle の読み込み引数を付けないで host を起動する。(SHALL)
既定経路は PATH 上の `pi`、システムの `pi`、フォークの実行ファイルを使用してはならない。(MUST)
一式が未導入のときの扱いは「既定経路の一式の欠落と失敗時の挙動」に従う。(SHALL)

#### Scenario: 既定の起動
- **WHEN** `SPIRITS_ROUTE` を設定せずにコンパイル済み `spirits` を起動する
- **THEN** 検証済みの一式の Bun で専用 Pi が spirits 拡張 bundle とともに起動する

#### Scenario: スクリプト形の既定起動
- **WHEN** `SPIRITS_ROUTE` を設定せずにインストール済みのスクリプト形 `spirits` を起動する
- **THEN** 一式の Bun で起動役 JS が実行され、同じ一式の Bun で専用 Pi と spirits 拡張 bundle が起動する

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
現行形式の set は、通常起動時の Bun/空設定の改変をネットワークや helper 取得を使わず拒否し、自動で再導入・ repair しない。(MUST)
取得・導入できるインストール済み起動役の通常起動では旧形式を再導入でき、ソース実行・検証限定・取得不能の経路では旧形式を起動せず、`spirits managed-pi update` の案内を非ゼロで示す。(SHALL)
余分な引数を付けない明示的な `spirits managed-pi repair` は、検証済みの Bootstrap 手段で既存の repair を実行できる。(MUST)

#### Scenario: Bun の欠落時の起動拒否
- **WHEN** Bun の実行ファイル digest を記録する現行形式の set で、通常起動時に `<set>/bun` が欠落しているか改変された状態で起動する
- **THEN** 起動役 JS と Pi は起動せず、ネットワークや helper 取得、自動で再導入・ repair も行わず、`spirits managed-pi repair` を含む復旧手順が表示され、終了コードは非ゼロになる

#### Scenario: スクリプト形の Bun 改変時の起動拒否
- **WHEN** 現行形式で、インストール済みのスクリプト形が通常起動時に使う `<set>/bun` または空設定が改変されている
- **THEN** 起動役 JS は実行されず、Pi も起動せず、ネットワークや helper 取得を使わずに理由と復旧手順が表示されて非ゼロで終了する

#### Scenario: 破損した Bun での明示 repair
- **WHEN** Bun の実行ファイル digest を記録した set で `<set>/bun` が改変され、保存済み manifest の取得と検証が成功する状態で余分な引数を付けずに `spirits managed-pi repair` を実行する
- **THEN** 検証済みの Bootstrap 手段が既存の repair を実行し、保存済み manifest から固定した Bun が再配置され、終了コードは 0 になる

#### Scenario: 旧形式の set は Bun 無しで起動する
- **WHEN** ソースからの未コンパイル実行、検証限定の経路、または同じリリースを取得できない状態で、Bun の実行ファイル digest を記録しない旧形式の set で `spirits managed-pi -- --version` を起動する
- **THEN** Pi は起動せず、`spirits managed-pi update` を含む明示更新の案内が表示され、終了コードは非ゼロになる

#### Scenario: 旧形式の保存済み manifest の再導入
- **WHEN** 同じリリースを取得・導入できるインストール済みのスクリプト形が、`bun` を持たない保存済み manifest の set で既定経路を起動する
- **THEN** 検証済みの Bootstrap 手段が起動中バイナリのリリースから manifest を取得・検証して再導入し、`<set>/bun` が配置される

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

### Requirement: クロスデバイスファイルシステム上での再導入
同じ set id の再導入において、旧セットのディレクトリを退避先への rename で移動できない場合、旧セットの保全と削除、準備済みの新セットの配置、および `current` の切替がすべて成功したとき、システムは旧セットを新セットへ置き換えて再導入を完了しなければならない。(MUST) 削除の対象は releases 直下の同じ set id のディレクトリに限定しなければならない。(MUST)
新セットの配置が成功する前に再導入が失敗した場合 (旧セットの削除の途中の失敗を含む)、システムは旧セットを処理開始前の状態に維持しなければならない。(MUST)
配置または `current` 切替が失敗した場合、システムは別のホストへ黙ってフォールバックしてはならず、実際の失敗理由を表示しなければならない。(MUST)

#### Scenario: クロスデバイスファイルシステムでの再導入
- **WHEN** 旧セットのディレクトリがファイルシステム上の制約 (例えば overlayfs の下位層) で退避先への rename により移動できず (退避不能)、旧セットの保全、旧セットの削除、準備済みの新セットの配置、`current` の切替がいずれも成功する構成で、同じ set id の再導入を `spirits managed-pi update`・`spirits managed-pi repair`・明示的な `spirits managed-pi install`・現行規則が再導入を許す場合の自動再導入のどれかで行う
- **THEN** 旧セットは削除され、新セットが配置され、`current` は新セットを指し、旧セットの内容は残らない
- **AND** `update`・`repair`・明示 install の終了コードはゼロになる。自動再導入では起動役は新セットでの起動を継続し、起動した host の終了コードをそのまま返す。自動再導入の成功後に host が非ゼロで終了することもあり得、その場合も spirits はその非ゼロの終了コードを返す

#### Scenario: 退避不能後に旧セットを保全できなかった場合
- **WHEN** 旧セットの退避 rename が失敗した後に、旧セットを退避先へ保全する処理が失敗する
- **THEN** システムは旧セットの内容を変更せず、終了コードは非ゼロになり、元の退避の実際の失敗理由が表示される

#### Scenario: クロスデバイス再導入の削除後の配置失敗
- **WHEN** 退避不能の再導入で、旧セットの保全と削除は成功したが、新セットの配置が失敗する
- **THEN** システムは旧セットを処理開始前の状態に戻し、終了コードは非ゼロになり、配置の実際の失敗理由が表示される
- **AND** 旧セットが処理開始前に起動可能だった場合、復元後もそのまま起動できる。処理開始前に既に破損または欠落していた repair 対象には、起動可能性ではなく処理開始前の状態への復帰のみを保証する

#### Scenario: クロスデバイス再導入の配置成功後の切替失敗
- **WHEN** 退避不能の再導入で、旧セットの保全・削除・配置は成功したが、`current` リンクの切り替えが失敗する
- **THEN** 終了コードは非ゼロになり、切替の実際の失敗理由が表示され、別のホストへ黙ってフォールバックしない
- **AND** 配置済みのセットを指すリンクは dangling を生じない。処理開始前に `current` が再導入の対象である同じ set id を指していた場合、そのリンクは配置済みのセットを解決する
- **AND** 次回の起動が配置済みのセットを使えるかは保証しない。起動時の形式判定・整合性検証・既存の再導入規則に従う。同じリリースを取得・導入できる起動役では、Bun digest を記録しない旧形式の set (repair の配置後に切替が失敗した場合を含む) も既存の再導入規則で再導入してから起動する。取得・導入できない経路 (ソースからの未コンパイル実行や検証限定の経路など) では、既存どおり明示更新の案内を示して非ゼロで終了する
- **AND** 同一 set id への配置が成功した後は、切替が失敗しても配置済みのセットを確定点とし、更新前の成果物を維持しない。これは「明示的な更新と復旧」の維持保証の例外であり、破壊的変更として扱う

#### Scenario: 不在以外の退避失敗を握り潰さない
- **WHEN** 旧セットの退避 rename が「セットディレクトリが存在しない」以外のエラー (例えば EXDEV) で失敗し、旧セットの保全は成功したが削除が失敗する
- **THEN** 終了コードは非ゼロになり、退避の実際の失敗理由が表示される。非空の旧ディレクトリへの rename のエラー (ENOTEMPTY) にはならない
- **AND** 旧セットは処理開始前の状態に維持され、部分的に削除された状態を残さない

### Requirement: Pi npm 依存ツリーのビルドキャッシュ再利用
リリース工程は明示指定された信頼済みローカルキャッシュを `build-input-cache` に従い成果物別に検証し、一致する Pi は依存導入・アーカイブ作成を、一致する Bun は取得を省略して再利用しなければならない。(SHALL) 未指定または検証できない成果物だけを既存手順で生成する。(MUST)

#### Scenario: 片側だけ再利用できる
- **WHEN** Pi の lockfile だけが変わり Bun は検証に通る
- **THEN** Pi だけを再生成し、Bun は再取得しない

#### Scenario: Bun だけを再取得する
- **WHEN** Bun tarball だけが破損し Pi は検証に通る
- **THEN** Bun だけを取得し、Pi の依存導入とアーカイブ作成を省略する

#### Scenario: 一致するキャッシュをリリースビルドで使う
- **WHEN** 固定した Pi 版と Bun 版に対応する両方の検証済みキャッシュを指定して、リリース工程が managed inputs をビルドする
- **THEN** Pi の npm 依存ツリーと Bun tarball はキャッシュから再利用され、manifest は既存の手順で生成した場合と同じ digest を記録する

#### Scenario: キャッシュがなければ既存手順で生成する
- **WHEN** キャッシュを指定しない、または両方とも一致するキャッシュがない状態でリリース工程が managed inputs をビルドする
- **THEN** Pi 公式 installer の package.json と package-lock.json を使った npm ci とアーカイブ作成、および Bun tarball の取得が実行される

#### Scenario: 破損したキャッシュでは既存手順に戻る
- **WHEN** キャッシュされた tarball の digest が記録と一致しない状態で managed inputs をビルドする
- **THEN** そのキャッシュは再利用されず、既存の要件の手順で成果物が生成される

### Requirement: キャッシュは配布契約を変えない
キャッシュの利用は、リリースに添付する成果物の名前、manifest の形式と digest の決め方、起動時の検証、インストール手順を変えてはならない。(MUST NOT) リリース工程はキャッシュのメタデータとキャッシュディレクトリのパスを配布物に含めてはならない。(MUST NOT)

#### Scenario: キャッシュありでも配布物の契約が同じ
- **WHEN** 同じ固定入力でキャッシュありとなしの managed inputs ビルドを行い、出力される配布物を比べる
- **THEN** 成果物の名前、manifest の形式、overlay の版と digest、全成果物の digest、`.sha256` の内容は同じであり、キャッシュのメタデータやパスは含まれない
