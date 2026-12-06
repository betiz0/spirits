# Spec Delta

## MODIFIED Requirements

### Requirement: 設定ファイルの作成はロック下で行う
システムは、書き込み先の settings ファイル（プロジェクトまたはユーザーのいずれも）が存在しないときも、同じパスのファイルロックを先に取得し、ロック下で現在の内容を読んでから、書き込む内容がある場合だけファイルを作成しなければならない。(MUST) 書き込む内容がないときは、ファイルが無くても作成してはならない。(MUST NOT) ロックを取得できなかったときは、ファイルを作成してはならない。(MUST NOT) 存在確認とロック取得の間に別の spirits の書き手が作った内容を、空の設定で上書きしてはならない。(MUST NOT)
この作成の保証は spirits の書き手同士の初回作成に及ぶ。Pi の設定保存と同じファイルを初めて作る競合は保証に含めない。

#### Scenario: ロックがない状態から初回保存する
- **GIVEN** 書き込み先の settings ファイルが存在しない
- **AND** 別プロセスが同じパスのロックを、同じパスのファイルロックの再試行がすべて失敗するまで保持している
- **AND** その別プロセスは、この書き込みが失敗したことが観測されるまでロックを持ち続ける
- **WHEN** 対話 TUI で `/spirits-role normal thinking high` を実行する
- **THEN** 書き込みは失敗として通知され、ファイルは作成されない
- **AND** 別プロセスはロックを持ったまま別のキーを書き込んでから解放する
- **AND** 同じコマンドを再実行すると、別プロセスが書いたキーを残したまま書き込める

#### Scenario: 同時の初回保存で両方のキーが残る
- **GIVEN** 書き込み先の settings ファイルが存在しない
- **WHEN** 2 つの spirits の書き手プロセスが同時に異なるキーを書き込む
- **THEN** ファイルは解析でき、両方のキーが残り、ロックの残骸も残らない

### Requirement: 設定の書き込みは Pi と同じロック手順で行う
システムは、spirits の設定キーを、その操作の書き込み先に書き込まなければならない。(SHALL) 既定の書き込み先はプロジェクトの `.spirits/settings.json` で、明示的に選ばれたときだけユーザーの global settings である。(SHALL) `.pi/settings.json` には書き込まない。(MUST NOT)
書き込みは、Pi の設定保存と同じ手続きに従わなければならない。(MUST) 同じパスのロックを競合時は再試行付きで取り、ロック下で読んで変更する経路だけを反映し、書き、解放する。マージされていないフィールドと未知のキーは保持しなければならない。(MUST)
入れ子のキーの反映は指定した経路だけを変え、ほかのステップと兄弟キーはそのまま残らなければならない。(MUST) 未設定へ戻す指定は、対象のキーを削除する。(SHALL)
同時書き込みでどちらの側の変更も失われず、ファイルは解析できる状態でなければならない。(MUST) 片方のスコープへの書き込みは、もう片方のファイルを変更してはならない。(MUST NOT)

#### Scenario: Pi の書き込みと交互に書く
- **GIVEN** ユーザーの global settings がすでに存在する
- **WHEN** Pi の設定保存 API が既定 thinking レベルを保存した直後に、書き込み先をユーザーとした spirits が既定 role だけを書き込む
- **THEN** ファイルには Pi が保存した thinking レベルと、spirits が書いた role と、Pi が知らない spirits 独自キーが同時に残る

#### Scenario: ステップ 1 件の変更でほかのステップが残る
- **GIVEN** 書き込み先の settings ファイルに 2 つのステップ設定がある
- **WHEN** うち 1 つの thinking レベルだけを変更する設定を書く
- **THEN** 変更したステップのキーだけが変わり、もう 1 つのステップ設定と `models` のほかのキーはそのまま残る

#### Scenario: 未設定へ戻すとキーが消える
- **GIVEN** あるステップのロールが書き込み先の settings ファイルに設定されている
- **WHEN** その項目を未設定へ戻す設定を書く
- **THEN** ファイルからそのキーだけが削除され、同じオブジェクトのほかのキーは残る

#### Scenario: 別プロセスとの同時書き込み
- **GIVEN** ユーザーの global settings ファイルがすでに存在する
- **WHEN** Pi の設定保存を呼ぶ別プロセスと同じユーザーの global settings ファイルに対して同時に書き込む
- **THEN** 内容は解析できる形で残り、両側が書いたキーが失われない。ロックの残骸も残らない

#### Scenario: プロジェクトのパスが作業ディレクトリの外を指けば書かない
- **GIVEN** セッションの作業ディレクトリの `.spirits` ディレクトリまたは `settings.json` が、作業ディレクトリの外へのリンクである
- **WHEN** 既定の書き込み先で `/spirits-role strong model compat-fake/fake-strong` を実行する
- **THEN** 書き込みは行われず、プロジェクトの書き込み先が作業ディレクトリの外であることが伝わり、プロジェクトもユーザーもファイルは変わらない

#### Scenario: プロジェクト保存はユーザーファイルを変えない
- **WHEN** 既定の書き込み先で `/spirits-role strong model compat-fake/fake-strong` を実行する
- **THEN** 変更はセッションの作業ディレクトリの `.spirits/settings.json` だけに書かれ、ユーザーの global settings は変わらない

### Requirement: `/spirits-role` は対象 項目 値の文法で設定する

システムは `/spirits-role` の引数を、対象、項目、値の順として解釈しなければならない。(SHALL) 対象はロール名、ステップ名、`status`、および引数なしの 4 通りとする。項目はロールに対して `model` と `thinking`、ステップに対して `role` と `thinking` とする。`unset` はその項目を未設定に戻す。(SHALL)
先頭語 `global` は書き込み先をユーザーの global settings に切り替え、あとの解釈は `global` の無いときと同じとする。(SHALL) 既定の書き込み先はプロジェクトの `.spirits/settings.json` である。(SHALL)
ロールのモデルの値は行末までの全体を参照とする。(MUST)
語の照合は大文字小文字を区別しない。(SHALL)
解釈できない入力や必要な項目・値の省略では、設定、セッションのロック、記録のいずれも変更してはならない。(MUST) 使い方は TUI と RPC では通知で、print では出力せず、有効な対象だけを載せる。(MUST)

#### Scenario: ロールのモデルを設定する

- **WHEN** 利用者が `/spirits-role strong model compat-fake/fake-strong` を送る
- **THEN** strong の対象がプロジェクトの `.spirits/settings.json` に `compat-fake/fake-strong` として保存され、ロックとステップは変わらない

#### Scenario: global 語でユーザー設定に保存する

- **WHEN** 利用者が `/spirits-role global strong model compat-fake/fake-strong` を送る
- **THEN** strong の対象がユーザーの global settings に保存され、プロジェクトの `.spirits/settings.json` は変わらない

#### Scenario: global 単独と status への global は誤り

- **WHEN** `/spirits-role global` または `/spirits-role global status` を送る
- **THEN** 設定、ロック、記録はいずれも変わらず、使い方が伝えられる

#### Scenario: 空白を含むモデル参照

- **GIVEN** ID に空白を含む物理モデル(provider `Local`、ID `Qwen3.8 Flash Next`)が 1 件だけ存在する
- **WHEN** `/spirits-role normal model Local/Qwen3.8 Flash Next` を送る
- **THEN** 行末までを参照として解決し、normal の対象がプロジェクトの `.spirits/settings.json` に `Local/Qwen3.8 Flash Next` として保存される
- **AND** 参照の照合は `provider/id` と ID に対して行い、表示名(モデルの `name`)は照合しない

#### Scenario: ステップのロールと thinking を設定する

- **WHEN** `/spirits-role opsx-propose role strong` に続いて `/spirits-role opsx-propose thinking high` を送る
- **THEN** そのステップのロールが strong、thinking レベルが high としてプロジェクトの `.spirits/settings.json` に保存される

#### Scenario: 未設定へ戻す

- **GIVEN** あるステップの thinking レベルが設定されている
- **WHEN** `/spirits-role opsx-propose thinking unset` を送る
- **THEN** そのステップの thinking レベルのキーだけが削除され、そのステップのロール設定は残る

#### Scenario: 解釈できない入力は変更しない

- **WHEN** `/spirits-role strong bogus high` を送る
- **THEN** 設定、ロック、記録は変わらず、使い方が伝えられる

#### Scenario: 一覧に無い語は設定を変更しない

- **WHEN** `/spirits-role teleport role strong` を送る
- **THEN** 現在のモデル、thinking レベル、role、ステップ、設定ファイルは変わらず、使い方が伝えられる

#### Scenario: 大文字小文字を区別しない

- **WHEN** `/spirits-role OpsX-Propose Role STRONG` を送る
- **THEN** `opsx-propose` のロールが strong として保存される

#### Scenario: 項目を省略したステップ指定

- **WHEN** `/spirits-role opsx-propose` だけを送る
- **THEN** 設定は変わらず、`role` か `thinking` を要求する使い方が伝えられる

#### Scenario: 空のモデル参照

- **WHEN** `/spirits-role normal model` を項目だけで送る
- **THEN** 設定は変わらず、モデル参照を要求する使い方が伝えられる

#### Scenario: save に項目や値を続けない

- **WHEN** 対話 TUI または RPC で `/spirits-role save` または `/spirits-role save strong` を送る
- **THEN** 設定、ロック、セッション記録は変わらず、通知される使い方は従来の使い方から `save` の節を除き、`global` の書き込み先説明を追加したものになる
- **AND** この入力専用の案内や振り分けの有効化手順は出ない
- **AND** print で同じ入力をしても、何も出力しない

#### Scenario: 引数誤りの使い方に save が載る

- **WHEN** `/spirits-role bogus` を送る
- **THEN** 使い方は従来の使い方から `save` の節を除き、`global` の書き込み先説明を追加したものが示される

### Requirement: 入力の補完は語彙を限定する

システムは `/spirits-role` の引数補完で、1 語目に `global`、`status`、ロール名、ステップ名、2 語目に項目名、3 語目にロール名、thinking レベル、`unset` を提示しなければならない。(SHALL) モデルの参照は補完しない。(MUST NOT)
`global` のあとの補完は、`global` の無いときと同じ語彙でなければならない。(SHALL) `global` の 2 語目には `status` を出さない。(MUST NOT)

#### Scenario: 1 語目

- **WHEN** `/spirits-role ` の後ろで補完を開く
- **THEN** `global`、`status`、ロール名、ステップ名が候補に出る。`save` は候補に出ない

#### Scenario: global のあとは同じ語彙

- **WHEN** `/spirits-role global ` の後ろで補完を開く
- **THEN** ロール名、ステップ名が候補に出る。`status` と `global` は候補に出ない

#### Scenario: 2 語目に項目名

- **WHEN** `/spirits-role opsx-propose ` の後ろで補完を開く
- **THEN** `role` と `thinking` が候補に出る

#### Scenario: 3 語目にロール名とレベル

- **WHEN** `/spirits-role opsx-propose role ` の後ろで補完を開く
- **THEN** `normal`、`strong`、`unset` が候補に出る
- **AND** `/spirits-role opsx-propose thinking ` の後ろでは thinking レベルと `unset` が候補に出る

#### Scenario: モデル参照は補完しない

- **WHEN** `/spirits-role normal model ` の後ろで補完を開く
- **THEN** モデルの候補は出ない

### Requirement: `/spirits-role` は選んだ値を既定として保存する
システムは `/spirits-role` で既定 role、ロールのモデル、thinking レベル、ステップの設定を変更したとき、その操作の書き込み先（既定はプロジェクトの `.spirits/settings.json`、明示的に選ばれたときはユーザーの global settings）に保存しなければならない。(SHALL) 保存した値は、設定の再読み込み後の新しいセッションで反映され、プロジェクトへの書き込みは承認後に反映される。(SHALL) コマンドによる設定変更の再読み込みは、書き込み後の 1 回に限らなければならない。(MUST) 設定の書き込みと再読み込みのあいだに利用した、コマンド由来の API ハンドルを再読み込み後に使ってはならない。(MUST)
1 項目の変更が、ほかのステップとほかの設定キーを失わせてはならない。(MUST)
設定の書き込みが失敗したとき、システムはセッションへ適用した変更を取り消さない。(MUST) 保存に失敗した旨をセッションへの変更と分けて伝え、設定の再読み込みを行わない。(SHALL)

#### Scenario: 保存されたロールの対象が次のセッションで効く
- **WHEN** `/spirits-role normal model compat-fake/fake-model` を実行して再読み込みが行われ、一覧での承認を経て、同じ作業ディレクトリの新しいセッションを開始する
- **THEN** プロジェクトの `.spirits/settings.json` の normal の保存キー（`models.normal`）に単一の文字列 `compat-fake/fake-model` が入っており、新しいセッションはその値から解決される

#### Scenario: 承認前のプロジェクト保存は適用されない
- **GIVEN** プロジェクト設定が未承認で、ユーザー設定の `models.normal` が `compat-fake/fake-a` である
- **WHEN** `/spirits-role normal model compat-fake/fake-model` を実行し（プロジェクト保存）、同じ作業ディレクトリの新しいセッションを開始する
- **THEN** キーはプロジェクトのファイルに書かれているが、新しいセッションはユーザー設定の `compat-fake/fake-a` から normal を解決し、`status` はプロジェクト設定が未承認であることを示す

#### Scenario: ユーザー保存は他の作業ディレクトリにも効く
- **WHEN** `/spirits-role global normal model compat-fake/fake-model` を実行したあと、プロジェクト設定を持たない別ディレクトリで新しいセッションを開始する
- **THEN** normal の対象はユーザーの global settings の `compat-fake/fake-model` から解決される

#### Scenario: 再読み込み後に古いハンドルを使わない
- **WHEN** 設定を書いたコマンドが設定の再読み込みを待つ
- **THEN** 書き込み後に再読み込みが 1 回だけ行われ、その後にコマンドの API ハンドルやコンテキストを使わず、再読み込みが打ち上げた開始イベントで反映を確認する

#### Scenario: 設定の書き込みが失敗する
- **GIVEN** ロックはセッションへ適用でき、設定の書き込みだけが失敗する
- **WHEN** `/spirits-role strong` を実行する
- **THEN** セッションのロックは strong のまま、設定の再読み込みは行われず、保存に失敗した旨が伝えられる

### Requirement: `/spirits-role status` は稼働状況を出す
システムは `/spirits-role status` の要求を受け取ったとき、role 設定・セッション・承認を変えずに（既存承認の失効記録の書き込みのみ例外）、1 件の通知に次の内容を出さなければならない。(SHALL) 振り分けが有効か（`spirits/auto` を選んでいるときだけ有効）、現在モデル（または未選択）、書き込み先スコープとパス、プロジェクト設定の承認状態、ロック、現在のステップと継続の有無、直近のリクエストのロール・モデル・要求レベル、両ロールの解決結果とその出どころ（プロジェクト / ユーザー / Pi 既定 / 直近の成功レスポンスのいずれかと設定キー）、未設定か使用不可かとその理由、thinking レベル、既定と異なるステップ設定、読み取れずに無視した設定値。
振り分けが無効のときは、その事実を同じ通知に出さなければならない。(SHALL) 対話端末では、実際に実行できる有効化の手順をスコープの有無とかわらず出す。(SHALL) スコープが設定され振り分け用のモデルを含まない場合は、未登録でもスコープ外の事実を併せる。(SHALL) 振り分け用のモデルがカタログに無いときは手順を名指さず理由を出す。(MUST NOT) 非対話端末では操作を名指さない。(MUST NOT)

#### Scenario: 振り分けが有効なときの全項目
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、継続するステップが走った後である
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分けが有効であること、現在のモデル、書き込み先スコープとパス、プロジェクト設定の承認状態、ロック、現在のステップと継続する旨、直近のリクエストのロールと物理モデルと要求した thinking レベル、両ロールの解決結果と出どころ、既定と異なるステップ設定が 1 件の通知に出る

#### Scenario: status は保存先と承認状態を出す
- **GIVEN** プロジェクトに承認されていない `.spirits/settings.json` がある
- **WHEN** `/spirits-role status` を実行する
- **THEN** 書き込み先がプロジェクトと名指され、プロジェクト設定が未承認（または失効）であることと、現在の解決がユーザー設定または Pi の既定から出ている旨が出る

#### Scenario: status は失効を未承認と区別して出す
- **GIVEN** プロジェクト設定が承認されており、その後ファイルの内容が変わった（失効した）
- **WHEN** `/spirits-role status` を実行する
- **THEN** 書き込み先がプロジェクトと名指され、プロジェクト設定が失効（未承認ではない）であると報告され、現在の解決がユーザー設定または Pi の既定から出ている旨が出る

#### Scenario: 物理モデルを選んでいれば無効と出る
- **GIVEN** 現在のモデルが物理モデルである
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分けが働いていない旨と現在のモデル名が通知に出るが、ロックと設定値はそのまま読める

#### Scenario: スコープが設定されていなくても手順が出る
- **GIVEN** 対話端末で、現在のモデルが物理モデルであり、モデルスコープは設定されていない
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分けが無効であることと、振り分け用のモデルをモデル selector で選ぶ操作が通知に出る

#### Scenario: 振り分け用モデルが範囲内でも手順が出る
- **GIVEN** 対話端末で、現在のモデルが物理モデルであり、モデルスコープが設定されていて `spirits/auto` を含む
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分けが無効であることと、そのモデルを選ぶ操作が通知に出る

#### Scenario: 振り分け用モデルがスコープ外だと分かる
- **GIVEN** 対話端末で、現在のモデルが物理モデルであり、モデルスコープが設定されていて `spirits/auto` を含まない
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分け用のモデルがスコープに含まれないことと、それを有効化できる操作が通知に出る

#### Scenario: 対話端末でなければスコープ外の事実だけを出す
- **GIVEN** RPC モードで、現在のモデルが物理モデルであり、モデルスコープが設定されていて `spirits/auto` を含まない
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分け用のモデルがスコープに含まれないことは通知に出るが、selector やスコープ設定の操作は名指されない

#### Scenario: モデル未選択の status は無効と出る
- **GIVEN** セッションに選択中のモデルがない
- **WHEN** `/spirits-role status` を実行する
- **THEN** 振り分けは無効で、現在モデルは未選択と報告される。登録済みなら TUI で実行できる選択手順を案内する

#### Scenario: 同名の物理モデルは振り分け用の案内の根拠にならない
- **GIVEN** 起動済みのコンテキストに渡されたモデルカタログに `spirits/auto` が物理モデルだけで、設定されたスコープも実際の振り分け用モデルを含まない。固定ホスト Pi 1.5.0 では同名の衝突で拡張の読み込み自体を起動時に拒否する（現在の固定版 1.6.0  では再実測していない）ため、実セッションではこの状態にならず、本シナリオは渡されたカタログに対する防御条件としてテストで担保する
- **WHEN** TUI または RPC で `/spirits-role status` を実行する
- **THEN** 振り分けは無効で、未登録とスコープ外の両方を報告し、有効化の操作は名指さない

#### Scenario: 設定値の不正区別
- **GIVEN** 読み取り対象の設定ファイル（プロジェクトまたはユーザー）に、型違いまたは語彙外の値のステップ設定がある
- **WHEN** `/spirits-role status` を実行する
- **THEN** その値は振り分けでは無視されていることと、無視した理由とどのスコープのファイルかの読み取りができる

### Requirement: 一覧のロールのモデルの行が受け付ける値
システムは、一覧のロールのモデルの行が書き込みとして受け付ける値を、表示する候補の集合によらず、その時点で利用できる物理モデルと設定の解除としなければならない。(SHALL) 受理集合にない値では設定を書かない。(MUST NOT) 候補の集合の切り替えの項目の値はモデル参照（`provider/id`）でも設定の解除でもなく、受理集合に入らない。(MUST NOT)
候補には設定の解除を常に含める。(SHALL) 利用できる物理モデルが 0 件のときの候補は設定の解除だけとする。(SHALL) 設定の解除を選んで、その操作の書き込み先の settings ファイルにその項目のキーが実在しないときは、その設定項目への書き込みを試みず、設定を変えない。(SHALL) キーが実在するときは、その値が読み解けるかどうかにかかわらず削除する。(SHALL)
候補の集合とその切り替えは、ロールの対象の解決に固有の規則を作らない。(MUST NOT)

#### Scenario: 切り替えた先のモデルを選ぶとコマンドと同じ書き込みになる
- **GIVEN** `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で候補を開き、全候補への切り替えを選んでから `compat-fake/fake-strong` を選ぶ
- **THEN** `/spirits-role strong model compat-fake/fake-strong` と同じ設定書き込みが行われ、一覧の表示が `compat-fake/fake-strong` に切り替わる

#### Scenario: 受理集合にない値では設定を書かない
- **GIVEN** 一覧の `strong` のモデルの行で候補を開ける状態である
- **WHEN** その行に、利用できる物理モデルでも設定の解除でもない値が渡される
- **THEN** 設定は変わらない

#### Scenario: 利用できる物理モデルが 0 件でも解除は選べる
- **GIVEN** 利用できる物理モデルが 0 件で、`normal` の対象が `compat-fake/fake-strong` に保存されている
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** `/spirits-role normal model unset` と同じ削除が行われ、一覧の行は未設定を示す
- **AND** 候補にモデルは出ない

#### Scenario: 未設定のままで解除を選ぶと設定は変わらない
- **GIVEN** 利用できる物理モデルが 0 件で、その操作の書き込み先の settings ファイルに `models.normal` のキーが実在しない
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** 設定は変わらない
- **AND** 設定項目への書き込みは試みられず、一覧を閉じるときの設定の再読み込みも行われない

#### Scenario: 読み解けない値が保存されていても一覧から解除できる
- **GIVEN** その操作の書き込み先の settings ファイルに `models.normal` が数値で保存されており、その値は Pi が読み解けないが Pi の既定モデルは利用できる
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** `/spirits-role normal model unset` と同じ削除が行われ、一覧を閉じるときの設定の再読み込みが行われる
- **AND** 閉じたあとの行に `models.normal` が読めない旨の診断は残らない

#### Scenario: 書き込み先にキーが実在しなければ解除は何もしない
- **GIVEN** `models.normal` が書き込み先になっていない方のスコープのファイルにだけ保存されており、書き込み先の settings ファイルには実在しない
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** 設定項目への書き込みは試みられず、一覧を閉じるときの設定の再読み込みも行われない
- **AND** 一覧の行の値と説明は変わらない

#### Scenario: 候補の集合と切り替えは解決の規則を変えない
- **GIVEN** `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` であり、strong の対象は `compat-fake/fake-strong` に設定されている
- **WHEN** 一覧を開いたままのセッションで strong のリクエストを送る
- **THEN** 応答するモデルは候補の集合とその切り替えのいかんにかかわらず `compat-fake/fake-strong` である

### Requirement: 一覧の行と status は実効状態を示し、保存履歴を持たない
`status` と、再読み込みのあとに開いた一覧の設定値の行は、実効状態を示さなければならない。(MUST) その実効状態は、承認済みのプロジェクト設定に項目があればそれを、無ければユーザー設定の項目を、それも無ければ Pi の既定（未設定を含む）とする。(MUST) プロジェクトの role 設定の読み取りは `.pi/settings.json` の `models` 配下を参照してはならない。(MUST NOT)
一覧で編集してから閉じるまでのあいだ、設定値の行は書き込み先のスコープに書き込んだ値を示す。その値は、閉じたときの再読み込みで反映される。(SHALL)
`role lock` の行はこの限りではない。セッションのロックはセッションの記録が優先し、一覧からロックしたロールは再読み込みのあとも一覧と `status` がその値を示す。(MUST)
`status` に保存履歴(書き込みの成否、時刻、回数)を加えてはならない。これはモードや振り分けの状態によらない。(MUST NOT)

#### Scenario: project が同じキーを設定している一覧で編集する
- **GIVEN** ユーザーの `models.normal` が `compat-fake/fake-a` に設定され、プロジェクトの `.spirits/settings.json` に `models.normal` が `compat-fake/fake-b` として設定されている（プロジェクト設定は承認済み）
- **WHEN** 対話端末の一覧で `normal` のモデルの行を `compat-fake/fake-c` に編集する
- **THEN** 一覧を閉じる前のその行は `compat-fake/fake-c` を示す
- **AND** 一覧を閉じて再読み込みしたあとの `status` と、もう一度開いた一覧は `compat-fake/fake-c` を示す（編集の内容は閉じるときに承認される）

#### Scenario: プロジェクトにキーが無い一覧で編集する
- **GIVEN** ユーザーの `models.normal` が `compat-fake/fake-a` に設定され、プロジェクトの `.spirits/settings.json` に `models.normal` のキーが無い
- **WHEN** 対話端末の一覧で `normal` のモデルの行を `compat-fake/fake-c` に編集する
- **THEN** 一覧を閉じる前のその行は `compat-fake/fake-c` を示す
- **AND** 一覧を閉じて再読み込みしたあとの `status` と、もう一度開いた一覧は、プロジェクト設定の承認状態に応じて `compat-fake/fake-c`（プロジェクトの値が承認済みとして読めるとき）または `compat-fake/fake-a`（プロジェクト設定が承認されていないとき）を示す

#### Scenario: pi の models 配下は読まない
- **GIVEN** 信頼済みプロジェクトの `.pi/settings.json` に `models.normal` があり、プロジェクトの `.spirits/settings.json` にもユーザー設定にも `models.normal` が無い
- **WHEN** `/spirits-role status` を実行する
- **THEN** normal の出どころは Pi の既定モデルであり、`.pi/settings.json` の値は報じも解決にも現れない

#### Scenario: 一覧からロックしたロールは再読み込みのあとに残る
- **GIVEN** プロジェクト設定が承認されており、一覧の書き込み先がプロジェクトである
- **WHEN** 対話端末の一覧の `role lock` で `strong` を選び、一覧を閉じて再読み込みする
- **THEN** 開き直した一覧の `role lock` は `strong` を示す
- **AND** `status` の lock も `strong` を示す

### Requirement: 一覧の説明は実際の解決結果を示す
システムは、一覧のロックの行に、ステップの既定ロールやステップ設定ではなく、セッションがロックしているロールを出さなければならない。(MUST)
行の説明に出す解決結果は設定値の写しではなく、その時点でリクエストを解決したときに実際に応答するモデルとしなければならない。(MUST) 設定済みで使えない対象には、使えない旨と理由、代わりに応答するモデルを出す。(SHALL) 直近のリクエストがあれば、そのロール・物理モデル・要求 thinking レベルをロックの行の説明に出す。(SHALL)
書き込みに成功した行は、再読み込みを待たずに値を更新する。(SHALL) 未承認の書き込みは、承認されるまで説明を変えてはならない。(MUST NOT)
振り分けが無効なセッションでは、すべての設定行の説明の先頭に無効であることと現在のモデル(`provider/id`)を述べ、応答モデルを仮定法で書く。(SHALL) その記述は、同じ条件で振り分けが有効だった場合にルーティングが返す解決と一致しなければならない。(MUST)
設定行の説明は、振り分けが無効である旨と現在のモデル、保存の失敗とその理由、警告、応答モデルの記述の順に並べる。(SHALL) 振り分けが働いていない旨は 1 つの説明に 1 度だけ述べる。(MUST) スコープの診断と有効化の操作は一覧の説明には出さず、`/spirits-role status` に出す。(SHALL)
ロールのモデルの行の候補は「ロールのモデルの候補はセッションのモデルスコープに従う」に従い、候補の集合とその切り替えは行の値と説明を変えない。保存済みの対象がスコープに含まれるかの診断も、一覧の説明に出さない。(MUST NOT)
読めない設定値の診断は、その設定が使えない理由として示すが、同じ行に実際に応答するモデルの記述を置かなければならない。(MUST) 診断だけを出して応答モデルを隠してはならない。(MUST NOT)

#### Scenario: 使えない対象の行は代わりに応答するモデルを出す
- **GIVEN** strong の対象が `nowhere/nothing` に設定され、そのモデルは利用できず、normal の対象は `compat-fake/fake-model` に解決できる
- **WHEN** 一覧の `strong` のモデルの行を選ぶ
- **THEN** 説明に strong の対象が使えない旨とその理由、strong のリクエストが `compat-fake/fake-model` で応答する旨が出る

#### Scenario: ステップの既定ロールで走っている間もロックの行はロックを出す
- **GIVEN** normal がロックされ、`/skill:sprt-opsx-verify-deep` の run が走っている
- **WHEN** その run の途中で一覧を開く
- **THEN** ロックの行は normal を示し、`sprt-opsx-verify-deep` の行の説明に strong で走っている旨が出る

#### Scenario: 振り分けが無効なときは仮定法で述べる
- **GIVEN** 現在のモデルが物理モデルであり、`opsx-propose` のロールが strong に設定され、strong の対象が利用できる
- **WHEN** 一覧を開いて `opsx-propose` の行を選ぶ
- **THEN** 説明の先頭に振り分けが無効であることと現在のモデルが出て、応答するモデルは仮定法で示される
- **AND** 一覧のどの設定行の説明も、その仮定の下でルーティングが返す解決と一致する

#### Scenario: 振り分けが働いていない旨は 1 つの説明に 1 度だけ出す
- **GIVEN** 現在のモデルが物理モデルで、strong の対象が設定されていない
- **WHEN** 一覧でロックを strong に切り替え、ロックの行と `strong` のモデルの行を選ぶ
- **THEN** どちらの行の説明でも、振り分けが働いていない旨は先頭に 1 度だけ出て、strong が normal の対象で走る旨がその後に続く

#### Scenario: 一覧の候補はセッションのスコープで制限しない
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用でき、セッションのモデルスコープは設定されていない
- **WHEN** 一覧の `strong` のモデルの行で候補を開く
- **THEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が候補に出て、`unset` も選べる
- **AND** 候補に全候補への切り替えの項目は出ず、説明に候補の集合が変わった旨の記述も出ない

#### Scenario: 保存済みの対象がスコープ外でも説明に診断を出さない
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` であり、strong の対象は `compat-fake/fake-strong` に設定されている
- **WHEN** 一覧の `strong` のモデルの行を選ぶ
- **THEN** 行の値は保存済みの `compat-fake/fake-strong` のままで、説明に保存済みの対象がスコープ外である旨の診断は出ない
- **AND** 説明にスコープを有効化する操作は名指されない

#### Scenario: 読めない normal でも実際に応答するモデルを出す
- **GIVEN** `models.normal` が数値で書かれ、Pi の既定モデルは利用できる
- **WHEN** 一覧の `normal` のモデルの行を選ぶ
- **THEN** 説明には `models.normal` が読めない理由と、実際に応答する Pi の既定モデルの両方が出る

#### Scenario: 未承認のプロジェクトへの書き込みは説明をすぐ変えない
- **GIVEN** 一覧の書き込み先がプロジェクトで、プロジェクト設定が未承認であり、ユーザーの `models.strong` が `compat-fake/fake-strong` である
- **WHEN** 一覧の `strong` のモデルの行を `compat-fake/fake-model` に編集する
- **THEN** その行の値は `compat-fake/fake-model` を示し、説明はユーザー設定からの解決結果を示したままになる
- **AND** 一覧を閉じた（承認した）あとの説明は、プロジェクトの値からの解決結果に変わる

#### Scenario: 行は出どころと承認状態を示す
- **GIVEN** 一覧の書き込み先がプロジェクトで、プロジェクト設定が承認されており、モデルはプロジェクト、thinking はユーザー設定由来である
- **WHEN** 設定行の説明を見る
- **THEN** 説明に実効値の出どころ（プロジェクト / ユーザー）とプロジェクト設定の承認状態が読み取れる

### Requirement: badge は状態の射影を決められた時点で描き直す
システムは managed 経路で、badge の値を、その時点の設定、ロック、継続中のステップ、セッションのモデルから次のリクエストの解決として導出しなければならない。(SHALL) badge が示すロール、要求する thinking レベル、応答する物理モデルは、同じ条件でルーティングが返すロール、要求する thinking レベル、応答モデルと一致しなければならない。(MUST) `models.*` の変更は次の読み取りと描き直しから効き、再読み込みを前提としない。(SHALL)
システムは、ユーザーの入力を受け取るごと、セッションのモデルが変えられたとき、セッションの thinking レベルが変えられたとき、`/spirits-role` による変更の後、セッションの開始、分岐間の移動、およびステップの終了時のそれぞれで badge を描き直さなければならない。(SHALL) ルーティングが報告したロールや、セッションに記録されたロールを、badge の値として直接書き込んではならない。(MUST NOT)

#### Scenario: モデル切り替えで badge が従う
- **GIVEN** `spirits/auto` が選択され、badge が strong の解決で描かれている
- **WHEN** 利用者が `/model` で物理モデルを選ぶ
- **THEN** badge はそのリクエストが走ったか待たずに `[off]` へ描き直される

#### Scenario: thinking レベルの切り替えで badge が従う
- **GIVEN** `spirits/auto` が選択され、normal の thinking レベルは未設定で、badge がセッションの選択レベルで描かれている
- **WHEN** 利用者が `/thinking` で別のレベルを選ぶ
- **THEN** badge は要求する thinking レベルを新しい選択値として描き直される

#### Scenario: 解決が変われば次の入力で badge が従う
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、badge が strong の解決で描かれており、その後 strong の provider の資格情報が消えた
- **WHEN** idle 入力を受け取る
- **THEN** badge は normal の解決へ描き直される

#### Scenario: 手で編集した設定は再読み込みから badge に効く

（このシナリオ名は本仕様から保持する旧称。変更の反映点は再読み込みではなく次の描き直し。詳細は下の THEN 参照。）

- **GIVEN** `spirits/auto` が選択され、badge が strong の解決で描かれており、プロジェクト設定の内容は承認されている
- **WHEN** 別プロセスがプロジェクト設定ファイルの strong の対象を書き換え、拡張の再読み込みの前に idle 入力を受け取る
- **THEN** badge は再読み込みを待たずに、変更後の承認状態での解決（内容不一致は未承認としてユーザー設定または Pi の既定からの解決）を示す
- **AND** 拡張の再読み込みの後の描き直しも同じ解決を示す。`models.*` の読み取りは再読み込みを前提としないため

## ADDED Requirements

### Requirement: 一覧は保存先をプロジェクトとユーザーで切り替えられる
システムは、対話 TUI の `/spirits-role` 一覧に保存先の行を置かなければならない。(SHALL) 行は、プロジェクト（既定）とユーザーの 2 つの候補を持ち、確定すると以後の一覧での編集の書き込み先をそのスコープにしなければならない。(SHALL) 一覧を開き直すときの既定の書き込み先はプロジェクトとしなければならない。(SHALL)
書き込み先の行の候補の切り替えそのものは設定書き込みではなく、行の値も変えてはならない。(MUST NOT) 保存先の確定では、現在のセッションのロックと継続中のステップを変えてはならない。(MUST NOT)

#### Scenario: 既定の書き込み先はプロジェクト
- **WHEN** 対話 TUI で `/spirits-role` を引数なしで実行する
- **THEN** 保存先の行はプロジェクトを示す
- **AND** その状態での設定の編集は `.spirits/settings.json` に書かれる

#### Scenario: 保存先をユーザーに切り替えて編集する
- **WHEN** 一覧の保存先の行でユーザーを選び、続けて `strong` のモデルを変更する
- **THEN** 変更はユーザーの global settings に書かれ、プロジェクトの `.spirits/settings.json` は変わらない

#### Scenario: 開き直すとプロジェクトに戻る
- **WHEN** 一覧で保存先をユーザーに切り替えて閉じ、その後にもう一度一覧を開く
- **THEN** 保存先の行はプロジェクトを示す

### Requirement: プロジェクトの role 設定の適用には承認が要る
システムは、プロジェクトの `.spirits/settings.json` の role 設定を、その内容が承認されたときだけ振り分けの解決に使わなければならない。(SHALL) 承認は、作業ディレクトリとその時点のプロジェクト設定ファイルの内容の組として永続化しなければならない。(SHALL) 内容が変わればそれまでの承認は失効し、再承認されるまで使ってはならない。(MUST NOT)
承認の機会は、対話 TUI で `/spirits-role` の一覧を閉じることと `spirits/auto` を選択することとする。(SHALL) 閉じるときはその時点の同じファイルの内容を承認し（表示中の変更を含み、失敗した編集は除外）、追加の確認は出さない。(SHALL) セッションの開始、再読み込み、復帰、分岐間の移動、起動時のモデル復元、および RPC / print モードだけでは承認してはならない。(MUST NOT)
承認されていないプロジェクトの role 設定は、一覧と `status` では未承認または失効として示さなければならない。(SHALL)

#### Scenario: 一覧を見て戻れば承認される
- **GIVEN** プロジェクトの `.spirits/settings.json` が未承認である
- **WHEN** 対話 TUI で `/spirits-role` を引数なしで開き、値を変更せずに閉じる
- **THEN** その内容が承認され、以後の振り分けの解決がプロジェクト設定から行われる

#### Scenario: spirits/auto の明示的な選択で承認される
- **GIVEN** プロジェクトの `.spirits/settings.json` が未承認であり、現在のモデルが物理モデルである
- **WHEN** 対話 TUI の利用者が `/model` で `spirits/auto` を選ぶ
- **THEN** その内容が承認され、振り分けが有効になり、リクエストはプロジェクト設定から解決される

#### Scenario: RPC モードでは承認しない
- **GIVEN** プロジェクトの `.spirits/settings.json` が未承認である
- **WHEN** RPC の `set_model` で `spirits/auto` を選ぶ
- **THEN** 承認として記録されず、プロジェクト設定は振り分けの解決に使われないまま残る

#### Scenario: 再起動では承認が引き継がれる
- **WHEN** 承認した内容のままセッションを終了し、同じ作業ディレクトリで新しいセッションを開始する
- **THEN** プロジェクト設定は追加の承認なしに振り分けの解決に使える

#### Scenario: ファイルが変われば失効する
- **GIVEN** プロジェクト設定が承認されている
- **WHEN** プロジェクトの `.spirits/settings.json` の内容が外部から変更される
- **THEN** その変更前の承認は無効になり、新しい内容は `/spirits-role` の一覧を閉じるまで振り分けの解決に使われない
- **AND** 現在のモデルが `spirits/auto` であっても、同じモデルを選び直してもイベントは発火せず、再承認できない

#### Scenario: 閉じるときの内容はすべて承認される
- **GIVEN** 一覧が開かれており、そのあいだに外部プロセスがプロジェクト設定ファイルを変更した
- **WHEN** 一覧を閉じる
- **THEN** ファイルの現在のその内容が承認され、そのあとの解決がそれを使う

#### Scenario: 起動時の復元だけでは承認しない
- **GIVEN** プロジェクトの `.spirits/settings.json` が未承認であり、セッションの記録が `spirits/auto` を示す
- **WHEN** セッションを復帰する
- **THEN** プロジェクト設定は承認されず、振り分けの解決はユーザー設定または Pi の既定から行われる

#### Scenario: 一覧での編集は承認を新しい内容へ進める
- **GIVEN** プロジェクト設定が承認されており、一覧の書き込み先がプロジェクトである
- **WHEN** 一覧で `strong` のモデルを変更して閉じる
- **THEN** 変更後の内容が承認され、追加の確認は出ず、閉じた後の振り分けがその内容から解決される

### Requirement: 承認記録は内容の不一致で上書きされ、読み書き不能のときは未承認
読み取りが承認済みの内容と違う内容を観測したときは、システムは承認記録を上書きしなければならない。(MUST) 失効を観測したあとにファイルが元の承認済み内容へ戻っても、再承認を要する。(MUST)
プロジェクト設定ファイルを読めないときは未承認として扱い、解決に使ってはならない。(MUST) 承認記録を読めないときは未承認として扱わなければならない。(MUST) 承認記録の書き込みが失敗したときは未承認として伝え、承認済みとして扱ってはならない。(SHALL)

#### Scenario: 失効後に元の内容へ戻っても再承認が要る
- **GIVEN** プロジェクト設定の内容 C1 が承認されており、その後 C2 に変わって不一致が観測され（失効し）、ファイルが C1 に戻る
- **WHEN** そのあとのリクエストを解決する
- **THEN** C1 は未承認のまま解決に使われず、一覧を閉じると再承認される

### Requirement: 観測した失効は記録の更新に失敗しても実行中は保持される
失効の記録更新が失敗しているあいだ、システムは観測した失効をメモリ上に保持し、次の照合の前に記録更新を再試行しなければならない。(MUST) 失効した承認は、記録更新が失敗しているあいだも同じ実行中にもう有効に戻してはならない。(MUST NOT)
保持はそれを観測した実行に限られる。再起動後のシステムは前の実行のメモリを参照してはならず、ディスク上の承認記録だけで判定しなければならない。(MUST) 記録できないままプロセスが終了した場合、再起動後はディスクの記録が正となり、プロジェクト設定の内容がその記録と一致すれば旧承認が再び有効になり得る。これが記録を永続化できないまま終了するときの保証の境界である。

#### Scenario: 記録できなかった失効は実行中に保持され再試行される
- **GIVEN** プロジェクト設定の内容 C1 が承認されており、承認記録の書き込み先が一時書き込み不能である
- **WHEN** C2 を観測して失効を観測したが記録更新が失敗し、続けてファイルが C1 に戻り、そのあとの照合で記録が書き込み可能になる
- **THEN** 同じ実行中の解決は C1 を承認済みとして使わず、失効が観測されたままになる
- **AND** 記録が書き込み可能になった照合で同じ失効が記録され、再承認されるまで未承認のまま残る