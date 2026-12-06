# Spec Delta

## ADDED Requirements

### Requirement: 後着の注記の集約
「後着の失敗の注記」が対象とする注記のすべてを、種別・時点・帰属の 3 フィールドの完全一致で 1 表記に集約し、件数を示さなければならない。(SHALL) 3 フィールドが同じで発生元のセルが異なる失敗も 1 グループとする。(SHALL) グループの項目と表記の並びは、各グループの最初の実着順とする。(SHALL) 注記は 1 行のままでなければならない。(MUST) 件数は発生したという事実の一部であり、発生元についての主張を増やしてはならない。(MUST) 件数が 1 のときは表記に件数を付けてはならない。(MUST) 注記を載せたセルについて、既存の記録規則どおり `tsrepl_cell` エントリが記録されるとき、そのエントリの `captures` にそのグループの項目があり、その `count` が集約した失敗の件数と等しくなければならない。(SHALL) セル自身の捕捉は `count: 1` の別項目として記録しなければならない。(MUST) `captures` の項目数は失敗の件数と一致するとは限らず、失敗の件数は各項目の `count` で表される。

#### Scenario: 同じ種別の後着が複数でも 1 表記に集約される
- **GIVEN** あるセルが同じ種別の throw をするタイマーを N (N ≥ 2) 本予約して応答し、かつ、そのセッションは `tsrepl_cell` エントリを記録する
- **WHEN** N 件の throw がすべて同じ時点・同じ帰属として後着として観測されたあとに続けて別セルを実行する
- **THEN** そのセルの結果の注記は、そのグループの件数付き 1 表記からなる 1 行であり、N 行にはならない
- **AND** そのセルの `tsrepl_cell` の `captures` には、そのグループの項目が 1 つだけ入り、`count` が N になる

#### Scenario: 種の異なる後着は混ぜて集約しない
- **GIVEN** あるセルが throw のタイマーと、未処理の拒否を作るタイマーを予約する
- **WHEN** 両方が後着として観測されたあとに続けて別セルを実行する
- **THEN** そのセルの注記は 1 行で、uncaughtException と unhandledRejection の 2 グループがそれぞれ 1 表記である
- **AND** そのセルの `captures` には 2 グループそれぞれの項目が 1 つずつ入り、合計 2 項目である

### Requirement: 保留中の注記は子を失うと失われる
保留中の注記は子の記憶である。子を失った (自発終了・`SIGKILL`・子閉じ) とき、システムはその注記を届けてはならない。(MUST NOT) 失われた旨の記録も残してはならない。(MUST NOT)

#### Scenario: 子を失うと保留中の注記は届かない
- **GIVEN** セル A が throw するタイマーを予約し、その後着の失敗が保留中の注記として観測済みで、そのセッションは `tsrepl_cell` エントリを記録している
- **WHEN** その注記が結果に載る前に子が失われ (あるセルが `(await use("node:process")).exit(0)` を実行する)、続けて別セルを実行する
- **THEN** 失ったセルの結果も次のセルの結果にも、その後着の注記は含まれない
- **AND** 両セルの `tsrepl_cell` エントリの `captures` に、その後着の失敗の項目は無い

### Requirement: 打ち切り競合では後着の注記の配送を保証しない
親がセルを打ち切ったあとに、同じ子が後着の注記付きで `ok` を返す場合は、「後着の失敗の注記」の配送義務の例外とする。親が返す結果にその注記が届くことは保証しない。その後着の失敗は、そのセルの `tsrepl_cell` エントリの `captures` に記録しなければならない。(MUST)

#### Scenario: 打ち切り後に子が応答しても注記は captures に記録される
- **GIVEN** 親が打ち切った (timeout または中断) セルと同じ子が生存中であり、後着の注記を保持していて、そのセッションは `tsrepl_cell` エントリを記録している
- **WHEN** その子が打ち切りの後に後着の注記付きで `ok` を返す
- **THEN** そのセルの `tsrepl_cell` エントリの `captures` に、その後着の失敗の項目が記録される
- **AND** 親が返す結果は打ち切りの結果である

## MODIFIED Requirements

### Requirement: セル実行ログの子実行のフィールド
システムは、`tsrepl_cell` エントリに次のフィールドを持たせなければならない。(SHALL) `captures` (捕捉項目の配列。各項目は `{kind, phase, attributed, count}`。`kind` は `uncaught` / `rejection`、`phase` は `running` / `assembling` / `late`、`count` は失敗の件数で 1 以上)、`childExit` (子を失ったときの `{code, signal}`、失わなければ null)、`pendingHostFns` (子を失ったときに進行中だったホスト関数の `{name, tool}` を呼び出しごとにすべて)、`stateLost` (永続コンテキストを失ったか)。
`phase` は記録を載せるセルとの関係を示す。(MUST) 発生元が前に終わったセルだと分かった失敗と、どのセルも走っていないときに観測した失敗は `late`、それ以外は観測時に結果を組み立てていたセルの時点で `running` / `assembling` とする。

#### Scenario: 捕捉と状態喪失の記録
- **WHEN** `Promise.reject(new Error("boom")); return 3;` するセルと、`(await use("node:process")).exit(0)` するセルを同じ tsrepl で実行する
- **THEN** 1 件目の `captures` は `kind` が `rejection`、`phase` が `assembling`、`attributed` が偽、`count` が 1 で `stateLost` は偽、2 件目の `childExit` は code `0` と signal null で `stateLost` は真になる

#### Scenario: 実行中に観測した未処理の拒否は `running` で記録する
- **WHEN** `Promise.reject(new Error("boom")); await new Promise((r) => setTimeout(r, 150)); return 3;` するセルを実行する
- **THEN** value は `3` で、`captures` は `kind` が `rejection`、`phase` が `running`、`attributed` が偽、`count` が 1 になる (`late` ではない)

#### Scenario: 子を失わないセルの記録
- **WHEN** セル `return 1` を実行する
- **THEN** `captures` は空、`childExit` は null、`pendingHostFns` は空、`stateLost` は偽になる

### Requirement: 後着の失敗の注記
システムは、後着の注記を保持している子がセル結果を返す場合、後着として扱った失敗と、発生元を証明できない失敗を、注記として 1 回だけその結果に添えなければならない；子が喪失した場合は「保留中の注記は子を失うと失われる」とおり、持ち越さない。(SHALL) 注記の宛先は、観測の時点で組み立て中の結果があればそれ、無ければ生存中の子が次に返す結果とする。実行中のセルの成否は変えてはならない。(MUST)
注記を載せる結果が捕捉による error になったときも、保留している注記を捨ててはならない。その error の結果に添える。(MUST) 発生元がそのセルと特定できた失敗は注記の対象にならない。
注記は種別、発生元が特定できたか否か、発生の事実だけを示す。発生元を証明できない失敗の発生元を、注記は主張してはならない。(MUST) 後着した失敗の出力や値を、どの結果にも含めてはならない。(MUST) 同じ後着を 2 回以上注記しない。
後着は、注記を載せたセルの `tsrepl_cell` エントリに記録する。発生元と特定されたセルのエントリは書き換えない。(SHALL)

#### Scenario: 後着は次のセルに注記される
- **WHEN** 予約したタイマーがセルの応答より後に例外を出すセルを実行し、続けて、同じ生存中の子が応答する別セル `return 1` を実行する
- **THEN** 1 つ目のセルは value を返し、2 つ目のセルの結果に後着の注記が含まれる

#### Scenario: 注記は 1 回だけ
- **WHEN** 後着のあるセルの後に、同じ生存中の子が応答するセルを 2 つ続けて実行する
- **THEN** 注記が含まれるのは 2 つのうちの先頭だけである

#### Scenario: 後着の記録先
- **WHEN** セル A がタイマーを予約して成功し、その失敗が続けて実行したセル B の結果に注記として載る
- **THEN** A の `tsrepl_cell` は成功のまま記録され、B の `tsrepl_cell` の `captures` に `phase` が `late` の項目が入る

#### Scenario: 捕捉で error になった結果にも保留中の注記を載せる
- **WHEN** セル A が `setTimeout(() => { throw new Error("from-A") }, 50)` を予約して `return "a"` し、150ms 後にセル B が `setTimeout(() => { throw new Error("from-B") }, 0)` を予約して `return 1` して捕捉で error になり、続けて別セル `return "c"` を実行する
- **THEN** B の error には B 自身の捕捉と A の後着の注記が含まれ、C には後着の注記が含まれない。A の失敗の本文・値・出力はどの結果にも現れず、A の後着は B の `captures` に `phase` が `late` の項目として残り、C には残らない

#### Scenario: 発生元を証明できない注記は発生元を断定しない
- **WHEN** `Promise.reject(new Error("boom")); await new Promise((r) => setTimeout(r, 150)); return 3;` するセルを実行する
- **THEN** value は `3` で、注記は未処理の拒否である種別と発生元を特定できない旨を示し、「前のセル」など発生元を断定する表現を含まない

### Requirement: セル実行ログに中身を含めない
システムは、`tsrepl_cell` エントリに、セルのコード、value、printed、結果テキスト、`tool()` の引数、捕捉した例外のメッセージ本文、子が終了した理由の文言を含めてはならない。(MUST)
記録してよいのはメタデータに限る。既存のフィールド (実行時間、outcome、ツール呼び出しの名前と結果の分類、文字数など) と、この変更で追加するフィールド (捕捉の種別・時点・帰属・件数、子の終了コードとシグナル、進行中のホスト関数の名前、状態喪失) は記録してよいが、それ以外にプログラムの内容を推測できる値を含めてはならない。(MUST)

#### Scenario: 中身を記録しない
- **WHEN** セル `print("secret-token"); return "secret-value"` を実行する
- **THEN** エントリのどのフィールドにも `secret-token` と `secret-value` は含まれない

#### Scenario: 例外の本文を記録しない
- **WHEN** 未処理の Promise 拒否 `new Error("secret-token")` を出すセルを実行する
- **THEN** エントリのどのフィールドにも `secret-token` は含まれず、捕捉の種別・時点・帰属・件数だけが記録される