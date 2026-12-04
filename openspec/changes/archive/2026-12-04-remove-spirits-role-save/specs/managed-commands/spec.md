# Spec Delta

## MODIFIED Requirements

### Requirement: 設定ファイルの作成はロック下で行う
システムは、global settings ファイルが存在しないときも、同じパスのファイルロックを先に取得し、ロック下で現在の内容を読んでから、書き込む内容がある場合だけファイルを作成しなければならない。(MUST) 書き込む内容がないときは、ファイルが無くても作成してはならない。(MUST NOT) ロックを取得できなかったときは、ファイルを作成してはならない。(MUST NOT) 存在確認とロック取得の間に別の spirits の書き手が作った内容を、空の設定で上書きしてはならない。(MUST NOT)
この作成の保証は spirits の書き手同士の初回作成に及ぶ。Pi の設定保存と同じファイルを初めて作る競合は保証に含めない。Pi 1.6.0 の `FileSettingsStorage.withLock` は、ファイルが無いときにロックを取得する前に空の内容から書き込み結果を作り、ロックを取得した後も読み直さないため、その間に spirits が作ったキーを失うことがある。ホストは変更しない方針なので、この change でも直さない。

#### Scenario: ロックがない状態から初回保存する
- **GIVEN** global settings ファイルが存在しない
- **AND** 別プロセスが同じパスのロックを、spirits のロック再試行（`acquireLockWithRetry` の最大回数）がすべて失敗するまで保持している
- **AND** その別プロセスは、この書き込みが失敗したことが観測されるまでロックを持ち続ける
- **WHEN** 対話 TUI で `/spirits-role normal thinking high` を実行する
- **THEN** 書き込みは失敗として通知され、ファイルは作成されない
- **AND** 別プロセスはロックを持ったまま別のキーを書き込んでから解放する
- **AND** 同じコマンドを再実行すると、別プロセスが書いたキーを残したまま書き込める

#### Scenario: 同時の初回保存で両方のキーが残る
- **GIVEN** global settings ファイルが存在しない
- **WHEN** 2 つの spirits の書き手プロセスが同時に異なるキーを書き込む
- **THEN** ファイルは解析でき、両方のキーが残り、ロックの残骸も残らない

### Requirement: 設定の書き込みは Pi と同じロック手順で行う
システムは、spirits の設定キーを Pi の global settings ファイルに書き込まなければならない。(SHALL) project 単位の設定ファイルには書き込まない。(MUST)
書き込みは、Pi の設定保存と同じ手続きに従わなければならない。(MUST) すなわち、同じパスに対してファイルロックを `realpath` を使わずに取得し、ロック取得が競合した場合は再試行し、ロック下で現在のファイルを読み、変更する経路だけをディスクの現在値に反映し、書き込み、ロックを解放する。マージされていないフィールドと、Pi が知らないキーは保持しなければならない。(MUST)
入れ子の設定キーの反映は、指定した経路だけを変えなければならない。(MUST) あるステップの設定を変えたとき、ほかのステップと兄弟キーはそのまま残る。(MUST) 未設定へ戻す指定は、対象のキーを削除する。(SHALL)
すでに存在するファイルへの Pi の設定保存との交互を含む同時書き込みで、どちらの側の変更も失われず、ファイルは解析できる状態でなければならない。(MUST)

#### Scenario: Pi の書き込みと交互に書く
- **GIVEN** global settings ファイルがすでに存在する
- **WHEN** Pi の設定保存 API が既定 thinking レベルを保存した直後に、spirits が既定 role だけを書き込む
- **THEN** ファイルには Pi が保存した thinking レベルと、spirits が書いた role と、Pi が知らない spirits 独自キーが同時に残る

#### Scenario: ステップ 1 件の変更でほかのステップが残る
- **GIVEN** 設定ファイルに 2 つのステップ設定がある
- **WHEN** うち 1 つの thinking レベルだけを変更する設定を書く
- **THEN** 変更したステップのキーだけが変わり、もう 1 つのステップ設定と `models` のほかのキーはそのまま残る

#### Scenario: 未設定へ戻すとキーが消える
- **GIVEN** あるステップのロールが設定されている
- **WHEN** その項目を未設定へ戻す設定を書く
- **THEN** ファイルからそのキーだけが削除され、同じオブジェクトのほかのキーは残る

#### Scenario: 別プロセスとの同時書き込み
- **GIVEN** global settings ファイルがすでに存在する
- **WHEN** Pi の設定保存を呼ぶ別プロセスと同じ settings ファイルに対して同時に書き込む
- **THEN** 内容は解析できる形で残り、両側が書いたキーが失われない。ロックの残骸も残らない

### Requirement: 専用コマンドの表面の違いを文書に残す
システムは、`/spirits-*` による操作がホストの操作と同じ目的を満たすが、コマンド名、表示位置、表示の消去の有無、ホストのコマンドとの統合、対話端末でしか使えない操作という点で異なることを文書に記録しなければならない。(SHALL)
モデルの選択と thinking レベルの既定保存が、ホストの `/model` と `/thinking` で行えることを記録しなければならない。(SHALL) ロールの対象設定、セッションのモデル選択、グローバル既定を区別し、ロック変更で既定ロールが保存されること、Pi の `/model` で Ctrl+S（既定キー）を押すとモデルを選択して既定にもできることを案内しなければならない。(MUST) RPC・print では永続化に `settings.json`、起動時のモデル選択に `--model` を案内しなければならない。(MUST) 振り分けの有効化はホストのモデル selector とスコープ設定側で行い、対話端末の `status` が実行可能な手順、または未登録で実行できない理由を出すことを記録しなければならない。(MUST)
ホストが表示する Pi の帰属表示はそのまま受け入れること、および第三者拡張が登録した provider のモデルを `rlm` の子では使えないことを、同じ文書に記録しなければならない。(SHALL)

#### Scenario: 限定向けの文書
- **WHEN** managed 経路の機能一覧を読む
- **THEN** `/spirits-*` の各目的、ホストの操作との違い、ロールの対象の選択とセッションのモデル選択の区別、ホストの `/model` と `/thinking` の代替関係、Pi の帰属表示と第三者 provider の制約が記載されている

#### Scenario: モデル選択と既定への保存を区別する文書
- **WHEN** `/spirits-role` と既定値の設定方法の説明を読む
- **THEN** 既定ロールはロック変更で書き込まれ、既定モデルは Pi の `/model` で候補を選んで Ctrl+S（既定キー）を押して保存できることが分かる
- **AND** 既定の thinking レベルは `/thinking` の選択画面で Ctrl+S（既定キー）を押して別に保存され、モデルを保存しても thinking の既定は変わらないことが分かる
- **AND** RPC・print では `settings.json` の直接編集が永続化、`--model` が起動時のモデル指定であり保存ではないことが分かる
- **AND** `spirits/auto` を既定にする場合は、先に利用できる `models.normal` を `/spirits-role normal model <provider/id>` で設定しておくことが分かる

#### Scenario: 一覧の操作行と閉じる振る舞いを記す文書
- **WHEN** 一覧の説明を読む
- **THEN** ロックの一覧の行と `/spirits-role <role>` がロック変更の操作であり、通常の設定は各編集で書き込み、反映を要する変更があれば閉じるときに一度だけ再読み込みすることが分かる

### Requirement: `/spirits-role` は対象 項目 値の文法で設定する

システムは `/spirits-role` の引数を、対象、項目、値の順として解釈しなければならない。(SHALL) 対象はロール名(`normal` / `strong`)、ステップ名、`status`、および引数なしの 4 通りとする。項目はロールに対して `model` と `thinking`、ステップに対して `role` と `thinking` とする。値に `unset` が指定されたときは、その項目を未設定に戻す。(SHALL)
ロールのモデルの値は行末までの全体を参照とし、空白を含む参照を受け付けなければならない。(MUST)
対象と項目と値の語の照合は大文字小文字を区別しない。(SHALL)
解釈できない入力、項目を要求する対象に対して項目と値を省略した入力では、設定、セッションのロック、記録のいずれも変更してはならない。その場合、対話 TUI と RPC では通知で使い方を伝え、print では出力しない。(MUST) 使い方には有効な対象だけを載せなければならない。(MUST)

#### Scenario: ロールのモデルを設定する

- **WHEN** 利用者が `/spirits-role strong model compat-fake/fake-strong` を送る
- **THEN** strong の対象が `compat-fake/fake-strong` として保存され、ロックとステップは変わらない

#### Scenario: 空白を含むモデル参照

- **GIVEN** ID に空白を含む物理モデル(provider `Local`、ID `Qwen3.8 Flash Next`)が 1 件だけ存在する
- **WHEN** `/spirits-role normal model Local/Qwen3.8 Flash Next` を送る
- **THEN** 行末までを参照として解決し、normal の対象が `Local/Qwen3.8 Flash Next` として保存される
- **AND** 参照の照合は `provider/id` と ID に対して行い、表示名(モデルの `name`)は照合しない

#### Scenario: ステップのロールと thinking を設定する

- **WHEN** `/spirits-role opsx-propose role strong` に続いて `/spirits-role opsx-propose thinking high` を送る
- **THEN** そのステップのロールが strong、thinking レベルが high として保存される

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
- **THEN** 設定、ロック、セッション記録は変わらず、通知される使い方は従来の使い方から `save` の節だけを除いたものになる
- **AND** この入力専用の案内や振り分けの有効化手順は出ない
- **AND** print で同じ入力をしても、何も出力しない

#### Scenario: 引数誤りの使い方に save が載る

- **WHEN** `/spirits-role bogus` を送る
- **THEN** 使い方は従来の使い方から `save` の節だけを除いたものが示される

### Requirement: `/spirits-role` は選んだ値を既定として保存する
システムは `/spirits-role` で既定 role、ロールのモデル、ロールの thinking レベル、ステップの設定を変更したとき、Pi の global settings に保存しなければならない。(SHALL) 保存した値は、専用の Pi が設定を再読み込みした後の新しいセッションで読める状態にしなければならない。(SHALL) コマンドによる通常の設定変更の再読み込みは、書き込み後の 1 回に限らなければならない。(MUST) 設定の書き込みと再読み込みのあいだに利用した、コマンド由来の API ハンドルを再読み込み後に使ってはならない。(MUST)
1 項目の変更が、ほかのステップとほかの設定キーを失わせてはならない。(MUST)
設定の書き込みが失敗したとき、システムはセッションへ適用した変更を取り消さない。(MUST) 保存に失敗した旨をセッションへの変更と分けて伝え、設定の再読み込みを行わない。(SHALL)

#### Scenario: 保存されたロールの対象が次のセッションで効く
- **WHEN** `/spirits-role normal model compat-fake/fake-model` を実行して再読み込みが行われた後、新しいセッションを開始する
- **THEN** normal の対象の保存キー（`models.normal`）に単一の文字列 `compat-fake/fake-model` が入っており、設定の再読み込み後の読み取りがその値を返す

#### Scenario: 再読み込み後に古いハンドルを使わない
- **WHEN** 設定を書いたコマンドが設定の再読み込みを待つ
- **THEN** 書き込み後に再読み込みが 1 回だけ行われ、その後にコマンドの API ハンドルやコンテキストを使わず、再読み込みが打ち上げた開始イベントで反映を確認する

#### Scenario: 設定の書き込みが失敗する
- **GIVEN** ロックはセッションへ適用でき、設定の書き込みだけが失敗する
- **WHEN** `/spirits-role strong` を実行する
- **THEN** セッションのロックは strong のまま、設定の再読み込みは行われず、保存に失敗した旨が伝えられる

### Requirement: `/spirits-role` は対話端末で設定と稼働の一覧を開く

システムは対話 TUI で引数なしの `/spirits-role` を受け取ったとき、1 行 1 設定項目の一覧を開かなければならない。(SHALL) 一覧は、セッションのロック（`role lock`）を先頭に置き、続けて 2 つのロールのモデルと thinking レベル、ステップ一覧の設定を並べる。(SHALL) 選択中の設定行にはその項目の解決結果(実際に応答するモデル、有効な thinking レベル、継続の有無、警告)を表示する。(SHALL)
ステップは 1 ステップを 1 行とし、そのステップのロールと thinking レベルの組を 1 つの設定項目として扱う。(SHALL)
ロール未指定のステップはロックに従う旨、既定ロールが効いている行はその旨、そのセッションに開始コマンドが 1 つもないステップはその旨を表示する。(SHALL)
対話 TUI 以外では一覧を開かない。RPC では稼働状況を通知し、print では一覧も稼働状況も出力しない。(MUST)

#### Scenario: 一覧の開閉

- **WHEN** 対話 TUI で `/spirits-role` を引数なしで実行する
- **THEN** `role lock`、2 ロールのモデルと thinking、ステップ設定が順に並び、各行は解決結果を出す

#### Scenario: save は確認 Enter だけで作動する
- **WHEN** 一覧の先頭の `role lock` で確定操作を行う
- **THEN** 通常のロック候補が開き、専用の保存操作は行われない

#### Scenario: 区行は操作を受け付けない
- **WHEN** 対話 TUI で一覧を開く
- **THEN** 専用の保存行も、その直後にあった区行も存在しない

#### Scenario: 開始コマンドが無いステップ

- **GIVEN** あるステップの開始コマンドが、このセッションで利用できるスキルおよびテンプレートに 1 つも無い
- **WHEN** 一覧が開かれる
- **THEN** その行に開始コマンドが無い旨が表示されるが、設定の操作は受け付けられる

#### Scenario: 対話端末以外では一覧を開かない

- **WHEN** RPC モードまたは print モードで `/spirits-role` を引数なしで実行する
- **THEN** RPC では一覧は開かれず稼働状況が通知され、print では一覧も稼働状況も出力されない

### Requirement: 一覧の説明は実際の解決結果を示す
システムは、一覧のロックの行に、ステップの既定ロールやステップ設定ではなく、セッションがロックしているロールを出さなければならない。(MUST)
行の説明に出す解決結果は設定値の写しではなく、その時点でリクエストを解決したときに実際に応答するモデルとしなければならない。(MUST) 設定済みで使えない対象の行には、使えない旨とその理由、代わりに応答するモデルを出す。(SHALL) 直近のリクエストがあるときは、そのロール・物理モデル・要求した thinking レベルをロックの行の説明に出す。(SHALL)
書き込みに成功した行は、再読み込みを待たずに、値と説明の解決結果の両方を新しい値へ更新する。(SHALL)
振り分けが無効なセッションでは、すべての設定行の説明の先頭に無効であることと現在のモデル(`provider/id`)を述べ、応答モデルの記述を仮定法で書く。(SHALL) その記述は、同じ条件で振り分けが有効だった場合にルーティングが返す解決と一致しなければならない。(MUST)
設定行の説明は、振り分けが無効である旨と現在のモデル、保存の失敗とその理由、警告の内容、応答モデルの記述の順に並べる。(SHALL) 振り分けが働いていない旨は 1 つの説明に 1 度だけ述べる。(MUST) スコープの診断と有効化の操作は一覧の説明には出さず、`/spirits-role status` に出す。(SHALL)
ロールのモデルの行の候補は「ロールのモデルの候補はセッションのモデルスコープに従う」に従い、候補の集合とその切り替えは行の値と説明を変えない。保存済みの対象がセッションのスコープに含まれるかどうかの診断も、一覧の説明に出さない。(MUST NOT)
読めない設定値の診断は、その設定が使えない理由として示すが、同じ行に実際に応答するモデルの記述を置かなければなければならない。(MUST) 診断だけを出して応答モデルを隠してはならない。(MUST NOT)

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

### Requirement: 一覧の説明の thinking レベルは要求に載るレベルを示す
システムは、一覧の設定行の説明に出す thinking レベルを、その時点でリクエストを解決したときに要求に載るレベルとし、実際に応答するロールの設定から決めなければならない。(MUST) strong が使えず normal の対象で応答するときは、strong の設定ではなく normal の設定から決める。ロールの thinking レベルの行も、そのロールの要求に実際に載るレベルを示す。(SHALL)
行の説明に出すモデルと thinking レベルは、同じ条件でルーティングが返すモデルと thinking レベルに一致しなければならない。(MUST) 振り分けが無効なセッションでは、この一致は、同じ条件で振り分けが有効だった場合にルーティングが返すモデルと thinking レベルに対するものとする。(MUST)
この一致はすべての設定行に及ぶ。ロックの行が示す実行中のステップのロール、ロールのモデルの行が示す応答モデル、ステップの行、ロールの thinking レベルの行は、どれも同じ条件でルーティングが返すロール、モデル、thinking レベルと一致しなければならない。(MUST)

#### Scenario: strong が落ちるステップの行は normal のレベルを示す
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定されておらず、strong の thinking レベルが max、normal の thinking レベルが low、`opsx-propose` のロールが strong に設定されている
- **WHEN** 一覧の `opsx-propose` の行を選ぶ
- **THEN** 説明は normal の対象のモデルで応答し、thinking レベル low を要求する旨を示し、max を要求するとは示さない
- **AND** `/opsx-propose` の run のリクエストは、説明と同じモデルと thinking レベル low で送られる

#### Scenario: 使えない strong の thinking レベルの行
- **GIVEN** strong の対象が設定されておらず、strong の thinking レベルが max、normal の thinking レベルが low である
- **WHEN** 一覧の `strong` の thinking レベルの行を選ぶ
- **THEN** 説明は、strong の要求が normal の対象で走り low を要求する旨を示す

#### Scenario: ロールのモデルの行とロックの行もルーティングと一致する
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定済みで使えず、normal の対象は Pi の既定モデルに解決でき、normal がロックされ、`opsx-propose` のロールが strong に設定されて継続中である
- **WHEN** 一覧の `strong` のモデルの行とロックの行を選ぶ
- **THEN** `strong` のモデルの行は、strong の要求に実際に応答するモデルとして、同じ条件でルーティングが返すモデルを示す
- **AND** ロックの行は、実行中の `opsx-propose` が走るロールとして、同じ条件でルーティングが要求したロール(strong)を示す

### Requirement: 振り分けを有効にする手順は対話端末で実行できるものを名指す
システムは振り分けが無効であることを伝える通知（設定変更の警告、`status`）で、TUI では実行可能な有効化の手順を名指す。(SHALL) スコープ外なら selector の対象範囲の切替またはスコープ設定を、キー名でなく操作で案内する。(SHALL) カタログに振り分け用の仮想モデルが無いときは、同名の物理モデルがあっても操作を名指さず、利用できない理由を出す。(MUST) RPC の通知では理由と事実だけを出し、振り分けを有効化する手順の操作を名指さない。(MUST NOT) 振り分け自体の設定であり有効化手順ではない strong モデルの指定は、TUI・RPC を問わず設定変更の警告に含めてよい。 一覧の説明には有効化の操作とスコープの診断を出さない。(MUST NOT)

#### Scenario: 対話端末では selector の操作を名指す
- **GIVEN** 対話端末で現在のモデルが物理モデルであり、モデルスコープは設定されていない
- **WHEN** `/spirits-role normal thinking high` で設定を変更する
- **THEN** 振り分け用のモデルをモデル selector で選ぶ操作が名指される

#### Scenario: スコープ外の手順を名指す
- **GIVEN** 対話端末で現在のモデルが物理モデルであり、モデルスコープが設定されていて `spirits/auto` を含まない
- **WHEN** `/spirits-role normal thinking high` で設定を変更する
- **THEN** selector の選択対象の範囲を切り替える操作、またはモデルのスコープを設定する操作が名指される

#### Scenario: 振り分け用モデルが未登録なら手順を名指さない
- **GIVEN** 対話端末で現在のモデルが物理モデルであり、振り分けの登録が失敗していてモデルカタログに `spirits/auto` が無い
- **WHEN** `/spirits-role normal thinking high` で設定を変更する
- **THEN** 振り分けが無効であることは伝わるが、モデル selector の操作は名指されず、振り分け用のモデルが利用できないことが理由として出る

#### Scenario: 対話端末でないセッションでは操作を名指さない
- **GIVEN** RPC セッションで現在のモデルが物理モデルである
- **WHEN** `/spirits-role normal thinking high` で設定を変更する
- **THEN** 警告で振り分けが無効であることと該当する事実は伝わるが、モデル selector、キー、スラッシュコマンドはいずれも名指されない

#### Scenario: 一覧は手順を名指さず status を示す
- **GIVEN** 対話端末で現在のモデルが物理モデルである
- **WHEN** 一覧を開いて `role lock` の説明を読み、一覧を閉じて `/spirits-role status` を実行する
- **THEN** 行には有効化の操作も `/spirits-role status` への案内も出ない
- **AND** 振り分けを有効にする手順を出すのは `status` と設定変更の警告であり、`status` を実行したときに実行可能な手順または実行できない理由が出る

### Requirement: 物理モデルを選択している間の設定変更は振り分けが働いていないことを伝える
システムは、セッションが物理モデルを選択している場合、コマンドによるすべての設定変更(ロック、ロールのモデルと thinking レベル、ステップのロールと thinking レベル、`unset` による削除)で、振り分けが働いていないことを 1 行で伝えなければならない。案内は TUI・RPC と登録状態に応じた規則に従う。(SHALL) 警告に strong モデルの指定のコマンドを含めることは有効化の手順の禁止とは別の規則であり、TUI・RPC を問わず出してよい。 警告しても設定を取り消してはならない。(MUST) モデル未選択のセッションを物理モデルの選択として扱い、この警告を出してはならない。(MUST NOT)

#### Scenario: 物理モデル選択中に設定する
- **GIVEN** 現在のモデルが物理モデルである
- **WHEN** `/spirits-role opsx-propose role strong` を実行する
- **THEN** 設定は保存され、いまは振り分けが働いていないことと振り分け用のモデルで有効になることが伝えられる

#### Scenario: 物理モデル選択中に thinking を設定する
- **GIVEN** 現在のモデルが物理モデルである
- **WHEN** `/spirits-role normal thinking high` を実行する
- **THEN** 設定は保存され、いまは振り分けが働いていないことと振り分け用のモデルで有効になることが 1 行伝えられる

#### Scenario: 物理モデル選択中の save はこの警告ではない
- **GIVEN** 現在のモデルが物理モデルである
- **WHEN** 対話 TUI または RPC で `/spirits-role save` を実行する
- **THEN** 不正入力として使い方が伝わり、設定変更の警告や振り分けの有効化手順は出ない

#### Scenario: モデル未選択では警告しない
- **GIVEN** セッションはモデルを選択していない
- **WHEN** `/spirits-role normal thinking high` を実行する
- **THEN** 設定は保存され、振り分けが無効である旨の警告は出ない

### Requirement: 入力の補完は語彙を限定する

システムは `/spirits-role` の引数補完で、1 語目に `status`、ロール名、ステップ名、2 語目に項目名、3 語目にロール名、thinking レベル、`unset` を提示しなければならない。(SHALL) モデルの参照は補完しない。(MUST NOT)

#### Scenario: 1 語目

- **WHEN** `/spirits-role ` の後ろで補完を開く
- **THEN** `status`、ロール名、ステップ名が候補に出る。`save` は候補に出ない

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

## ADDED Requirements

### Requirement: 一覧の行と status は実効状態を示し、保存履歴を持たない
`status` と、再読み込みのあとに開いた一覧の設定値の行は、信頼済み project の設定が優先された実効状態を示さなければならない。(MUST)
一覧で編集してから閉じるまでのあいだ、設定値の行は書き込んだ global の値を示す。その値は、閉じたときの再読み込みで反映される。同じキーを信頼済み project が設定している場合、再読み込み後の実効値は project の値になる。
`role lock` の行はこの限りではない。セッションのロックはセッションの記録が優先し、一覧からロックしたロールは再読み込みのあとも一覧と `status` がその値を示す。信頼済み project が `models.role` を設定していても同じである。(MUST)
`status` に保存履歴(書き込みの成否、時刻、回数)を加えてはならない。これはモードや振り分けの状態によらない。(MUST NOT)

#### Scenario: project が同じキーを設定している一覧で編集する
- **GIVEN** global の `models.normal` が `compat-fake/fake-a` に設定され、信頼済み project の `models.normal` が `compat-fake/fake-b` に設定されている
- **WHEN** 対話端末の一覧で `normal` のモデルの行を `compat-fake/fake-c` に編集する
- **THEN** 一覧を閉じる前のその行は `compat-fake/fake-c` を示す
- **AND** 一覧を閉じて再読み込みしたあとの `status` と、もう一度開いた一覧は `compat-fake/fake-b` を示す

#### Scenario: 一覧からロックしたロールは再読み込みのあとに残る
- **GIVEN** 信頼済み project の `models.role` が `normal` である
- **WHEN** 対話端末の一覧の `role lock` で `strong` を選ぶ
- **AND** 一覧を閉じて再読み込みする
- **THEN** 開き直した一覧の `role lock` は `strong` を示す
- **AND** `status` の lock も `strong` を示す

## REMOVED Requirements

### Requirement: `save` は振り分け用のモデルを選択しているセッションの選択状況を global 既定に保存する
**Reason**: 通常の設定変更はすでに書き込まれ、セッションのロックとモデルを一括で既定に写す別操作は廃止する。

**Migration**: 既定ロールは既存のロック変更で保存する。既定モデルは Pi の `/model` と Ctrl+S、非対話での永続化は `settings.json` を使う。`--model` は起動時の指定に使う。

### Requirement: 物理モデルを選択中は `save` が global 設定を見送る
**Reason**: 専用の保存操作がなくなり、モデル種別に応じた見送りも不要になる。

**Migration**: 既定モデルは選択するモデルの種別を問わず Pi の機能で設定する。旧入力は通常の不正入力となる。

### Requirement: `save` の見送りは一覧の行と通知に出す
**Reason**: 保存行と専用操作がなくなり、見送り結果を表示する場面がなくなる。

**Migration**: 振り分けの状態と有効化の案内は従来どおり `/spirits-role status` で確認する。

### Requirement: 振り分け用モデルは保存後の global 設定で normal が解決できる場合だけ保存する
**Reason**: 検査は廃止する操作に固有で、Pi の既定保存経路は対象ではない。

**Migration**: `spirits/auto` を既定にする前に、新規セッションで使えるグローバルの `models.normal` を `provider/id` で設定する。normal を解決できないリクエストでの既存のエラーは変わらない。

### Requirement: save はディスク上の結果と実効状態を区別する
**Reason**: 廃止する保存行の予告・書き込み結果・通知を残さない。

**Migration**: 永続化した値はグローバルの `settings.json`、実効状態は従来の一覧と `status` で確認する。通常の編集と再読み込みは従来どおり。
