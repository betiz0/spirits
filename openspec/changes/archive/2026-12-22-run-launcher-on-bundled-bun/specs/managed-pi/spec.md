# Spec Delta

## MODIFIED Requirements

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

### Requirement: 単一の managed 起動
システムは、コンパイル済み・スクリプト形・未コンパイルを問わず、`spirits` の既定の起動経路として managed を起動しなければならない。(SHALL)
インストール済みのシェル入口は、検証済みの一式の Bun で起動役 JS を `--no-env-file` と一式の空設定を指す `--config` 付きで実行し、その JS が検証済みの一式の Bun で専用 Pi の npm エントリーポイントを起動して spirits 拡張 bundle を読み込む。(SHALL)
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
