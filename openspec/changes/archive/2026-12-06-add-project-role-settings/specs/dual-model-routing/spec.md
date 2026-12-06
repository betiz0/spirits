# Spec Delta

## MODIFIED Requirements

### Requirement: 既定ロールの読み取り
システムは、既定ロールを、承認済みのプロジェクト設定に `models.role` が読めるときはそれを、無ければユーザー設定の `models.role` から、大文字小文字を区別せずに `normal` または `strong` に解決できるときだけそれを使わなければならない。(SHALL) プロジェクトの role 設定の読み取りは `.pi/settings.json` を参照してはならない。(MUST NOT) 設定が無い、空である、文字列でない、またはどちらでもない場合、システムは既定ロールを未設定として扱い、初期ロールは normal とし、その理由を通知してはならない。(SHALL)
既定ロールの読み取りは、セッションの開始時（起動、`/new`、復帰、分岐作成、再読み込み）にだけ行い、分岐間の移動では行ってはならない。(SHALL)

#### Scenario: strong の既定ロールを読み取る
- **GIVEN** 解決対象の設定（承認済みのプロジェクト設定またはユーザー設定）の既定ロールが `strong` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが strong になる

#### Scenario: 大文字小文字を区別しない
- **GIVEN** 解決対象の設定の既定ロールが `STRONG` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが strong になる

#### Scenario: プロジェクトの既定ロールがユーザーより優先される
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.role` が strong に、ユーザー設定の `models.role` が normal である
- **WHEN** セッションを開始する
- **THEN** 初期ロールは strong になる

#### Scenario: プロジェクト設定が未承認ならユーザー設定から読む
- **GIVEN** プロジェクトの `.spirits/settings.json` に `models.role` が strong と書かれているが、その内容は未承認であり、ユーザー設定の `models.role` が normal である
- **WHEN** セッションを開始する
- **THEN** 初期ロールは normal になり、プロジェクトの strong は適用されない

#### Scenario: pi の models 配下は読まない
- **GIVEN** 信頼済みプロジェクトの `.pi/settings.json` に `models.role` が strong と書かれ、プロジェクトとユーザーの `.spirits` 側の設定に `models.role` が無い
- **WHEN** セッションを開始する
- **THEN** 初期ロールは normal になり、`.pi/settings.json` の strong は適用されない

#### Scenario: 設定が無い
- **GIVEN** 解決対象のいずれの設定にも既定ロールの設定がない
- **WHEN** セッションを開始する
- **THEN** 初期ロールが normal になり、通知は表示されない

#### Scenario: 不正な値は未設定扱い
- **GIVEN** 解決対象の設定の既定ロールが `banana` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが normal になり、通知は表示されない
- **AND** 設定ファイルは変更されない

#### Scenario: 設定の編集は次の開始から効く
- **GIVEN** セッションが実行中で、既定ロールが normal である
- **WHEN** 解決対象の設定の既定ロールを strong に編集し、分岐間を移動する
- **THEN** 実行中のセッションのロールは変わらない
- **AND** 次に開始するセッションの初期ロールは strong になる

## ADDED Requirements

### Requirement: role 設定はプロジェクトを項目単位で優先する
システムは、role 永続設定（`models.role`、`models.normal`、`models.strong`、`models.thinking` 配下、`models.steps` 配下）の各項目を、承認済みのプロジェクト設定にその項目のキーが読めるときはプロジェクトの値で、無ければユーザー設定の値で、どちらも無ければ未設定として解決しなければならない。(SHALL) キーが実在しても値を読めないときは、その項目を未設定としてユーザー設定に寄せ、診断はスコープ付きで別途報告する。(SHALL) プロジェクトの role 設定の読み取りは `.pi/settings.json` を参照してはならない。(MUST NOT)
プロジェクト設定の承認状態の判定は、作業ディレクトリとファイルの内容の組に対するものであり、項目ごとに分けてはならない。(MUST)

#### Scenario: 項目単位でユーザー設定を継承する
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.normal` だけが設定され、`models.thinking.normal` はユーザー設定に high とある
- **WHEN** normal のリクエストを解決する
- **THEN** normal のモデルはプロジェクトの値、thinking レベルはユーザー設定の high から解決される

#### Scenario: プロジェクトの unset はユーザー設定を打ち消さない
- **GIVEN** ユーザー設定に `models.normal` があり、プロジェクトの `.spirits/settings.json` にはそのキーが無い
- **WHEN** normal のリクエストを解決する
- **THEN** normal のモデルはユーザー設定の値から解決される

#### Scenario: プロジェクトの不正な値はユーザー設定に寄せられる
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.strong` が数値で書かれ、ユーザー設定の `models.strong` が `compat-fake/fake-strong` である
- **WHEN** strong のリクエストを解決し、続けて `/spirits-role status` を実行する
- **THEN** strong はユーザー設定の `compat-fake/fake-strong` から解決され、プロジェクトの不正な値はそれを隠さない
- **AND** status はプロジェクトの `models.strong` が読めないことを、ユーザー設定の strong とは別に報告する

#### Scenario: pi の models 配下は解決にも出ない
- **GIVEN** 信頼済みプロジェクトの `.pi/settings.json` に `models.steps.opsx-propose.role` があり、`.spirits` 側の設定には無い
- **WHEN** `/opsx-propose` のリクエストを解決する
- **THEN** ステップのロールはステップの既定ロールまたはロックから決まり、`.pi` の設定は使われない

### Requirement: 未承認のプロジェクト設定は振り分けの解決に参加しない
システムは、プロジェクトの `.spirits/settings.json` の内容が承認されていないあいだ、そのファイルの role 設定を、既定ロール・モデル・thinking・ステップ設定のいずれの解決にも使ってはならない。(MUST NOT) そのあいだの解決は、ユーザー設定と Pi の既定から行わなければならない。(SHALL)
承認の機会は、対話 TUI で `/spirits-role` の一覧を閉じることと、`/model` などによる利用者の明示的な操作で `spirits/auto` を選択することとし、起動・復帰・分岐間の移動・起動時のモデル復元だけでは承認してはならない。(MUST NOT)
振り分けの解決は、承認された内容のプロジェクト設定を、そのファイルの内容と一括して使わなければならない。(MUST) 承認後にファイルの内容が変わったときは、再承認されるまでそのプロジェクト設定を使ってはならない。(MUST NOT) プロジェクト設定ファイルを読めないときは未承認として扱い、解決に使ってはならない。(MUST)

#### Scenario: 未承認のあいだはユーザー設定で応答する
- **GIVEN** プロジェクトの `.spirits/settings.json` に strong の対象が書かれているが未承認であり、ユーザー設定の normal の対象が `compat-fake/fake-model` である
- **WHEN** `spirits/auto` を選択したセッションで normal のリクエストを送る
- **THEN** リクエストは `compat-fake/fake-model` へルートされ、プロジェクトの strong は使われない

#### Scenario: 承認の同時点は内容全体である
- **GIVEN** プロジェクト設定の内容 C1 が承認されている
- **WHEN** プロジェクト設定の内容が外部から C2 に変わった後にリクエストを解決する
- **THEN** C2 は失効扱いとなり、C1 の値も C2 の値もプロジェクト設定から使われず、ユーザー設定または Pi の既定から解決される
- **AND** `/spirits-role` の一覧を閉じて C2 を承認すると、そのあとのリクエストは C2 から解決される

#### Scenario: 物理モデル選択中の承認は後から効く
- **GIVEN** プロジェクトの `.spirits/settings.json` に strong の対象が書かれており、現在のモデルが物理モデルである
- **WHEN** 対話 TUI の利用者が `/model` で `spirits/auto` を選ぶ
- **THEN** その選択は承認として記録され、振り分けが有効になり、リクエストは strong の対象へルートされる