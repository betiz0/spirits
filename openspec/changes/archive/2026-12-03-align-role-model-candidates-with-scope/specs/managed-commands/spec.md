# managed-commands 仕様差分

## MODIFIED Requirements

### Requirement: 一覧の説明は実際の解決結果を示す
システムは、一覧のロックの行に、ステップの既定ロールやステップ設定ではなく、セッションがロックしているロールを出さなければならない。(MUST)
行の説明に出す解決結果は設定値の写しではなく、その時点でリクエストを解決したときに実際に応答するモデルとしなければならない。(MUST) 設定済みで使えない対象の行には、使えない旨とその理由、代わりに応答するモデルを出す。(SHALL) 直近のリクエストがあるときは、そのロール・物理モデル・要求した thinking レベルをロックの行の説明に出す。(SHALL)
書き込みに成功した行は、再読み込みを待たずに、値と説明の解決結果の両方を新しい値へ更新する。(SHALL)
振り分けが無効なセッションでは、すべての通常の設定行の説明の先頭に無効であることと現在のモデル(`provider/id`)を述べ、応答モデルの記述を仮定法で書く。(SHALL) その記述は、同じ条件で振り分けが有効だった場合にルーティングが返す解決と一致しなければならない。(MUST)
通常の設定行の説明は、振り分けが無効である旨と現在のモデル、保存の失敗とその理由、警告の内容、応答モデルの記述の順に並べる。(SHALL) 振り分けが働いていない旨は 1 つの説明に 1 度だけ述べる。(MUST) スコープの診断と有効化の操作は一覧の説明には出さず、`/spirits-role status` に出す。(SHALL)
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
- **AND** 一覧のどの通常の設定行の説明も、その仮定の下でルーティングが返す解決と一致する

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

### Requirement: 一覧での編集はコマンドと同じ書き込みを行う
システムは、`/spirits-role` の一覧での編集を、対応するコマンドと同じ設定書き込みと反映で行わなければならない。(SHALL) 一覧は設定の値として固有の状態を持たず、設定を変える操作はすべてコマンドの文法でもできる。(MUST) 候補の集合の切り替えは表示であり、この限定の対象外とする。(SHALL)
ロールのモデルの行の候補とその切り替えは「ロールのモデルの候補はセッションのモデルスコープに従う」に従い、その行が受け付ける値は「一覧のロールのモデルの行が受け付ける値」に従う。(SHALL)
反映を要する変更を行ったときの設定の再読み込みは、一覧を閉じるときの 1 回に限る。(MUST) 書き込み中の各編集は設定だけを変え、再読み込みを待たずに一覧の表示を新しい値へ更新する。閉じるときの 1 回の再読み込みで、保存された値がリクエストの解決に効く。(SHALL) 書き込みに失敗した設定の項目は表示を元の値に戻し、理由を一覧の中(その行の説明、または一覧の通知行)に出す。(SHALL) ロックの行は「一覧のロックの行は保存に失敗してもセッションのロックを示す」に従う。

#### Scenario: ロックの切り替え
- **WHEN** 一覧のロックの行で Enter を押し、別のロールを選ぶ
- **THEN** `/spirits-role <role>` と同じロックと設定書き込みが行われ、一覧の表示が切り替わる

#### Scenario: ロールのモデルを一覧で変える
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用できる
- **WHEN** 一覧の `strong` のモデルの行で Enter を押し、`compat-fake/fake-strong` を選ぶ
- **THEN** `/spirits-role strong model compat-fake/fake-strong` と同じ設定書き込みが行われ、一覧の表示が `compat-fake/fake-strong` に切り替わる
- **AND** 一覧の候補に `spirits/auto` は出ない

#### Scenario: 利用できるモデルが無ければ書き込まない
- **GIVEN** 利用できる物理モデルが 0 件である
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開く
- **THEN** 候補は設定の解除だけでモデルは出ず、候補を開いたことでは設定は変わらない

#### Scenario: 閉じるときに 1 回だけ再読み込む
- **GIVEN** 一覧の中で 3 項目を書き換えた
- **WHEN** 一覧を閉じる
- **THEN** 設定の再読み込みは閉じるときに 1 回だけ行われ、編集の途中では行われない

#### Scenario: 書き込みの失敗後は表示が戻る
- **GIVEN** 設定の書き込みが失敗する
- **WHEN** 一覧の行の値を変更する
- **THEN** その行は元の値に表示が戻り、理由が一覧内に出る

### Requirement: 一覧の候補は Esc で閉じられる
システムは、一覧の行から開いた候補の一覧を Esc で閉じられるようにし、そのとき設定と行の表示を変えてはならない。(MUST) 候補の集合を切り替えたあとの候補の一覧も、同じ操作で閉じて元の一覧へ戻らなければならない。(MUST) 一覧のロールのモデルの行は候補を常に持つので、候補を開いたときに候補の一覧以外を出す必要はない。(MUST NOT)

#### Scenario: 候補の一覧を Esc で閉じる
- **WHEN** 一覧のいずれかの行で Enter を押して候補の一覧を開き、Esc を押す
- **THEN** 候補の一覧が閉じて元の一覧へ戻り、設定とその行の表示は変わらない

#### Scenario: 候補が空の案内を Esc で閉じる
- **GIVEN** 利用できる物理モデルが 0 件であり、候補は設定の解除だけである
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、Esc を押す
- **THEN** 候補の一覧が閉じて元の一覧へ戻り、設定は変わらない

## ADDED Requirements

### Requirement: ロールのモデルの候補はセッションのモデルスコープに従う
システムは、一覧のロールのモデルの行の候補として、セッションのモデルスコープが設定されているときはその範囲に含まれる利用できる物理モデルを、設定されていないときはその時点で利用できる物理モデルすべてを出さなければならない。(SHALL) 候補は、一覧の行を作る時点で利用できる物理モデルから作る。(SHALL) 振り分け用のモデルと仮想モデルは候補に出さない。(MUST NOT)
表示する候補の集合が利用できる物理モデルすべてと異なるときだけ、その時点で利用できる物理モデルすべてへの切り替えの項目を候補に含める。(SHALL) 一致するとき、切り替えの項目を出してはならない。(MUST NOT) 切り替えの項目は設定を書かず、候補の一覧だけを変えなければならない。(MUST NOT) 候補の集合の切り替えは候補の一覧を開いている間にだけ持ち、閉じて開き直すとスコープに従った集合で開く。(SHALL)

#### Scenario: スコープ内の物理モデルだけが候補に出る
- **GIVEN** `compat-fake/fake-model`、`compat-fake/fake-strong`、`other/unused` が利用でき、セッションのモデルスコープが `compat-fake/fake-model`、`compat-fake/fake-strong`、`spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で Enter を押して候補を開く
- **THEN** 候補に `compat-fake/fake-model` と `compat-fake/fake-strong` が出る
- **AND** `other/unused` と `spirits/auto` は出ず、設定の解除と全候補への切り替えの項目が出る

#### Scenario: 切り替えの項目で全候補へ変わる
- **GIVEN** `compat-fake/fake-model`、`compat-fake/fake-strong`、`other/unused` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で Enter を押し、候補の中の全候補への切り替えの項目を選ぶ
- **THEN** 候補が `compat-fake/fake-model`、`compat-fake/fake-strong`、`other/unused` に切り替わり、設定の解除も残る
- **AND** その切り替えでは何も設定が書かれず、一覧の行の値と説明は変わらない

#### Scenario: 開き直すとスコープに従った候補に戻る
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong`、`other/unused` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で候補を開き、全候補への切り替えを選び、Esc で一覧に戻り、同じ行で再び候補を開く
- **THEN** 候補は `compat-fake/fake-model` だけで、`other/unused` と `compat-fake/fake-strong` は出ない
- **AND** 設定の解除と全候補への切り替えの項目が出る

#### Scenario: スコープが利用できる物理モデルすべてを覆うなら切り替えの項目は出ない
- **GIVEN** 利用できる物理モデルが `compat-fake/fake-model` と `compat-fake/fake-strong` の 2 件だけで、セッションのモデルスコープが `compat-fake/fake-model`、`compat-fake/fake-strong`、`spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で Enter を押して候補を開く
- **THEN** 両方が候補に出て、全候補への切り替えの項目は出ない
- **AND** 設定の解除が出る

#### Scenario: スコープ内に利用できる物理モデルが無ければ候補は切り替えと解除だけになる
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `spirits/auto` だけである
- **WHEN** 一覧の `strong` のモデルの行で Enter を押して候補を開く
- **THEN** モデルは候補に出ず、全候補への切り替えの項目と設定の解除だけが出る
- **AND** その画面で切り替えを選ぶと `compat-fake/fake-model` と `compat-fake/fake-strong` が出、その選び方で設定は書かれない

#### Scenario: スコープが設定されていなければ従来どおりの全候補
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用でき、セッションのモデルスコープは設定されていない
- **WHEN** 一覧の `strong` のモデルの行で Enter を押して候補を開く
- **THEN** 両方が候補に出、全候補への切り替えの項目は出ない
- **AND** 設定の解除が出る

#### Scenario: スコープ内の対象で利用できないものは候補に出ない
- **GIVEN** `compat-fake/fake-strong` が利用でき、`unauth/unused` はカタログに載っているがその provider の資格情報が無いので利用できるモデルに含まれず、セッションのモデルスコープが `unauth/unused`、`compat-fake/fake-strong`、`spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で Enter を押して候補を開く
- **THEN** 候補に `compat-fake/fake-strong` が出て、`unauth/unused` は出ない

#### Scenario: 候補の切り替えはホストの操作を名指さない
- **GIVEN** `compat-fake/fake-model`、`compat-fake/fake-strong`、`other/unused` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` であり、スコープの外に利用できる物理モデルがある
- **WHEN** 一覧のロールのモデルの行で候補を開く
- **THEN** 候補に全候補への切り替えの項目が出ている
- **AND** そのラベルにホストの model selector、`/scoped-models`、`enabledModels` は出ない

#### Scenario: スコープ設定下の候補と切り替えは Esc で閉じられる
- **GIVEN** `compat-fake/fake-model` と `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` である
- **WHEN** 一覧の `strong` のモデルの行で候補を開き、全候補への切り替えを選んでから Esc を押す
- **THEN** 候補の一覧が閉じて元の一覧へ戻り、設定とその行の表示は変わらない

### Requirement: 一覧のロールのモデルの行が受け付ける値
システムは、一覧のロールのモデルの行が書き込みとして受け付ける値を、表示する候補の集合によらず、その時点で利用できる物理モデルと設定の解除としなければならない。(SHALL) 受理集合にない値では設定を書かない。(MUST NOT) 候補の集合の切り替えの項目の値はモデル参照（`provider/id`）でも設定の解除でもなく、受理集合に入らない。(MUST NOT)
候補には設定の解除を常に含める。(SHALL) 利用できる物理モデルが 0 件のときの候補は設定の解除だけとする。(SHALL) 設定の解除を選んで、一覧の書き込み先の設定ファイルにその項目のキーが実在しないときは、その設定項目への書き込みを試みず、設定を変えない。(SHALL) キーが実在するときは、その値が読み解けるかどうかにかかわらず削除する。(SHALL)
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
- **GIVEN** 利用できる物理モデルが 0 件で、一覧の書き込み先の設定ファイルに `models.normal` のキーが実在しない
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** 設定は変わらない
- **AND** 設定項目への書き込みは試みられず、一覧を閉じるときの設定の再読み込みも行われない

#### Scenario: 読み解けない値が保存されていても一覧から解除できる
- **GIVEN** 一覧の書き込み先の設定ファイルに `models.normal` が数値で保存されており、その値は Pi が読み解けないが Pi の既定モデルは利用できる
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** `/spirits-role normal model unset` と同じ削除が行われ、一覧を閉じるときの設定の再読み込みが行われる
- **AND** 閉じたあとの行に `models.normal` が読めない旨の診断は残らない

#### Scenario: 書き込み先にキーが実在しなければ解除は何もしない
- **GIVEN** `models.normal` が信頼済みプロジェクトの設定にだけ保存されており、一覧の書き込み先の設定ファイルには実在しない
- **WHEN** 一覧の `normal` のモデルの行で Enter を押して候補を開き、設定の解除を選ぶ
- **THEN** 設定項目への書き込みは試みられず、一覧を閉じるときの設定の再読み込みも行われない
- **AND** 一覧の行の値と説明は変わらない

#### Scenario: 候補の集合と切り替えは解決の規則を変えない
- **GIVEN** `compat-fake/fake-strong` が利用でき、セッションのモデルスコープが `compat-fake/fake-model` と `spirits/auto` であり、strong の対象は `compat-fake/fake-strong` に設定されている
- **WHEN** 一覧を開いたままのセッションで strong のリクエストを送る
- **THEN** 応答するモデルは候補の集合とその切り替えのいかんにかかわらず `compat-fake/fake-strong` である
