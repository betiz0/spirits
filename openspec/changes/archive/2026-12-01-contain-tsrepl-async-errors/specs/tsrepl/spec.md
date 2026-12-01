# Spec Delta

## ADDED Requirements

### Requirement: tsrepl の実行プロセス
システムは、tsrepl ツールのインスタンスごとに、セルを実行する専用の子プロセスを 1 つ持つ。セル、永続コンテキスト (`globalThis` と `_`)、`use()` の import、`print` / `out`、結果の整形と出力上限は子の中で行わなければならない。(SHALL)
Pi プロセスは、ツールの登録、ホスト関数の実体、セッションへの記録を持つ。子は Pi プロセスと同じユーザー権限で走る。これは障害の分離であり、モデル生成コードからの隔離ではない。
子は 1 つの tsrepl ツールのインスタンスに属し、親である Pi プロセスと生存期間を共有する。`rlm` が生成する子セッションの tsrepl も、自分専用の子を持たなければならない。(SHALL)
子の中で走る実行コードは、後段フェーズの機能 (`rlm`、メモリ、スキル、TODO など) を知らない。(MUST)

#### Scenario: 同じ tsrepl の 2 つのセルは同じ子で走る
- **WHEN** 同じ tsrepl でセル `globalThis.marker = 7; return 1` を実行し、続けて別セル `return globalThis.marker` を実行する
- **THEN** 2 つ目の value は `7` になり、2 つのセルは同じ子の pid で走る

#### Scenario: 子は Pi プロセスと別である
- **WHEN** セル `return (await use("node:process")).pid` を実行し、それを Pi 側のプロセス id と比較する
- **THEN** 子の pid は Pi プロセスの pid と異なる

### Requirement: 子の起動と終了の時期
システムは、子を最初のセルの実行時に起動し、ツール定義を作った時点では起動しない。(SHALL) セッションの終了 (`session_shutdown`) には、そのセッションが持つ子をすべて終了しなければならない。(SHALL)
子は、親との接続が絶たれたときは自身を終了しなければならない。(MUST) 親のプロセスが異常に終了した場合も、子は自身を終了させて孤児を残さなければならない。(SHALL)
`rlm` の子セッションの tsrepl が持つ子は、その `rlm` 呼び出しが終わるときに終了させなければならない。(SHALL)
子の起動に失敗した場合、システムは要求したセルを error で返し、待たせたままにしない。(SHALL)
取り消されうる遷移の前の時点 (`session_before_switch` / `session_before_fork`) では子を終了しない。(MUST) 入れ替えが確定した後に届く `session_shutdown` で終了し、取り消された会話は同じ子を引き続き使う。

#### Scenario: 初回のセルで起動する
- **WHEN** Pi の拡張をロードし、まだ tsrepl を呼んでいない時点で子プロセスの有無を確認する
- **THEN** 子は起動していない。最初のセルの実行後に 1 つの子が存在する

#### Scenario: セッション終了で子も終わる
- **WHEN** 子が生きているセッションに対してセッション終了のイベントを発火する
- **THEN** 子は終了し、孤児として残らない

#### Scenario: 切り替えが取り消されたら子は生き残る
- **WHEN** 子が生きているセッションに対して、切り替え前とフォーク前のイベントを発火する (どちらもうまくいったことにしない)
- **THEN** 子は終了しておらず、続けて実行したセルは同じ子で成功する

#### Scenario: 親の接続が絶たれると子は終わる
- **WHEN** 生きている子に対して親が接続だけを絶つ
- **THEN** 子はシグナルを送られずに 2 秒以内に終了する

#### Scenario: 親が外部から強制終了されても子は残らない
- **WHEN** セルを実行した直後に、隔離した Pi プロセスを外部から `SIGKILL` する
- **THEN** 5 秒以内にその子プロセスは消えており、孤立して動き続ける子プロセスは無い

#### Scenario: 子の起動失敗は要求をぶら下げない
- **WHEN** 子を起動できない状態 (実行ファイルの起動が失敗する等) でセルを実行する
- **THEN** そのセルは error で返し、応答を待たされない。Pi プロセスは生存する

### Requirement: 子の起動環境にセッションの起動ファイルを読み込まない
システムは、子を、セッションのプロジェクトディレクトリが持つ `.env` の値とビルドツールの preload 設定を適用しない環境で起動しなければならない。(SHALL)
子は起動後にセッションの作業ディレクトリへ移動する。セルが `use()` で相対パスを指定したときの解決基準は、その移動後の作業ディレクトリとする。

#### Scenario: `.env` と preload を置いたプロジェクトでセルを使う
- **WHEN** `.env` に `SPIRITS_PROBE=from-dotenv` を置き、preload 設定がファイルを残すプロジェクトを作業ディレクトリとして、セル `return (await use("node:process")).env.SPIRITS_PROBE ?? "unset"` を実行する
- **THEN** value は `unset` であり、preload が残すファイルは作成されていない

#### Scenario: 相対 import はセッションの作業ディレクトリが基準
- **WHEN** セッションの作業ディレクトリにある `./cell-utils.ts` をセル `await use("./cell-utils.ts")` で読み込む
- **THEN** error にはならず、そのモジュールの値が使える

### Requirement: 失敗の発生元による帰属
システムは、各セルを実行の発生源をたどれる文脈の中で実行し、子の中で受け取った `uncaughtException` を、その文脈から発生元のセルに帰属させなければならない。(SHALL) 発生元として実行中のセルが特定できた失敗は、そのセルの待機を終らせて error とする。セルが結果を返した後に届いた失敗は後着とし、後着の注記の要件で扱う。

#### Scenario: 起動に失敗した子プロセス
- **WHEN** cwd に存在しない `./no-such.sh` を `await use("node:child_process")` の `spawn` で起動し、`exit` イベントだけを待ったセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は error で `ENOENT` と `posix_spawn` を含み、待機したままにはならず、Pi プロセスは生存し、2 つ目の value は `1` になる

#### Scenario: stream の例外
- **WHEN** `await use("node:fs")` の `createReadStream` に存在しないパスを渡してから待つセルを実行する
- **THEN** error になり、`ENOENT` を含む

#### Scenario: 自分で処理したエラーは捕捉しない
- **WHEN** cwd に無いバイナリを `spawn` で起動し、返った child の `error` にハンドラを付けて、そのハンドラが走るまで待ってから印を `return` するセルを実行する
- **THEN** 検出による error にはならず、ハンドラが走った旨の value が返る

#### Scenario: 前のセルに残した失敗は前のセルに帰る
- **WHEN** セル A が `setTimeout(() => { throw new Error("from-A") }, 80)` を予約して `return "a"` し、その後にセル B が 200ms 待って `return "b"` する
- **THEN** A は `"a"` を返し、B は error にならず `"b"` を返す。B の結果に後着の注記が付く

#### Scenario: 正常な待機は従来どおり
- **WHEN** `await new Promise((r) => setTimeout(r, 5)); return 1` するセルを実行する
- **THEN** error は返らず、value は `1` になる

### Requirement: 結果の確定前に入った失敗もそのセルの失敗にする
システムは、セルの値が確定した後、結果を組み立てる前に届いた失敗で、発生元がそのセルと特定できるものは、そのセルの error としなければならない。(SHALL)

#### Scenario: 確定後に届いた失敗で結果が error に変わる
- **WHEN** `setTimeout(() => { throw new Error("from-cell") }, 0)` を予約した直後に `return 9` するセルを実行する
- **THEN** value `9` は返らず、error になって `from-cell` を含む

### Requirement: 発生元を証明できない失敗は成否を変えない
システムは、`unhandledRejection`、およびどのセルの文脈でも起きていない例外を、発生元を証明できない失敗として扱い、どのセルの成否も変えてはならない。(SHALL) 値が確定しているセルの結果はそのまま返し、後着の注記の要件に従って注記を添える。

#### Scenario: 値は返り注記だけ付く
- **WHEN** `Promise.reject(new Error("boom")); return 3;` するセルを実行する
- **THEN** value は `3` で、結果に未処理の拒否があった旨の注記が含まれる

#### Scenario: 拒否を別の Promise 経由で待つセルは待ち続ける
- **WHEN** timeout 500 を指定し、未処理の Promise 拒否を作った後に `await new Promise(() => {})` で永久に待機するセルを実行する
- **THEN** 拒否によって待機は解けず、timeout による error が返る

### Requirement: 結果の確定順と永続コンテキスト
システムは、結果の確定と `_` の更新を、値が確定した後に置く猶予の後に行わなければならない。(SHALL) error になったセルは `_` を変えてはならない。(MUST) 捕捉した後も子は生存し、`globalThis` を変えてはならない。(SHALL)

#### Scenario: 捕捉で error になったセルは `_` を変えない
- **WHEN** セル `return 7` で `_` を `7` にし、続けてセル `globalThis.marker = 8; setTimeout(() => { throw new Error("from-cell") }, 0); await new Promise((r) => setTimeout(r, 50)); return 9` を実行し、続けて別セル `return [globalThis.marker, _]` を実行する
- **THEN** 2 つ目は error で `from-cell` を含み、3 つ目の value は `8` と `7` である (`_` は error になったセルの値にならない)

#### Scenario: 発生元を証明できない失敗は状態を変えない
- **WHEN** セル `globalThis.marker = 6; return 7` で `_` を `7` にし、続けて未処理の Promise 拒否を出すセル `globalThis.marker = 8; Promise.reject(new Error("boom")); return 9` を実行し、続けて別セル `return globalThis.marker` を実行する
- **THEN** 2 つ目は value `9` と注記を返し、3 つ目の value は `8` である (子は生存し `globalThis` が保たれる)

### Requirement: 捕捉による error の文案
捕捉によって error になったセルの結果には、捕捉した種別 (`uncaughtException` / `unhandledRejection`)、元の例外の種類とメッセージ、検出によってセルの待機を待てずに終わった旨、`reset: true` で初期化できる旨、提案 1 文を含めなければならない。(SHALL) error に REPL 実装ファイルのパスとスタックフレームを含めてはならない。(MUST)

#### Scenario: 文案の掲載
- **WHEN** `setTimeout(() => { throw new Error("tick") }, 5)` を予約し、30ms 待ってから `return 2` するセルを実行する
- **THEN** error に捕捉した種別、`tick`、待機を待てずに終わった旨、`reset: true` の案内、提案 1 文が含まれ、REPL の実装ファイルのパスとスタックフレームは含まれない

### Requirement: 後着の失敗の注記
システムは、後着として扱った失敗と、発生元を証明できない失敗を、注記として 1 回だけ結果に添えなければならない。(SHALL) 注記の宛先は、観測の時点で組み立て中の結果があればそれ、無ければ次に返す結果 (実行中のセルがあればその結果) とする。実行中のセルの成否は変えてはならない。(MUST)
注記を載せる結果が捕捉による error になったときも、保留している注記を捨ててはならない。その error の結果に添える。(MUST) 発生元がそのセルと特定できた失敗は注記の対象にならないので、同じ失敗を二重に書くことにはならない。
注記は種別、発生元が特定できたか否か、発生したという事実だけを示す。発生元を証明できない失敗について、注記は発生元 (どのセルか) を主張してはならない。(MUST) 後着した失敗の出力や値を、注記を載せた結果を含めどの結果にも含めてはならない。(MUST) 同じ後着を 2 回以上注記しない。
後着は、注記を載せたセルの `tsrepl_cell` エントリに記録する。発生元と特定されたセルのエントリは書き換えない。(SHALL)

#### Scenario: 後着は次のセルに注記される
- **WHEN** 予約したタイマーがセルの応答より後に例外を出すセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目のセルは value を返し、2 つ目のセルの結果に後着の注記が含まれる

#### Scenario: 注記は 1 回だけ
- **WHEN** 後着のあるセルの後に、セルを 2 つ続けて実行する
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

### Requirement: 子を失ったセルの結果
システムは、子の終了を観測した場合、およびセルの打ち切り (timeout または呼び出し元の中断) を要求した後に 1000ms の猶予を経ても子が次の要求を受け付けない場合に、子を `SIGKILL` で終了させなければならない。(SHALL) 猶予の内に打ち切りを受理した子は終了させず、そのまま次のセルを受け付けられるようにする。
このときのセルの error には、実行を続行できなかった旨、永続コンテキストを失った旨、`reset: true` で初期化できる旨、Pi セッションは継続している旨を含めなければならない。(SHALL) システムは失われたセルを自動で再実行してはならない。(MUST) 次のセルは新しい子を実行する。
喪失の帰属は、そのセルが実行されていた子の終了に限定しなければならない。(MUST) すでに閉じられた子や別の子の終了で、進行中のセルを状態喪失にしてはならない。
新しい子の起動を待っているセルへ、閉じた子の終了を帰属させない。(MUST) 起動を待っていた子自身の終了は子の起動の失敗として返す。

#### Scenario: 応答しなくなったセルを切り捨てる
- **WHEN** timeout 500 を指定し、`await Promise.resolve();` の後に `while (true) {}` を続けるセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は error で子の終了码またはシグナルと REPL 状態喪失の旨を含み、Pi プロセスは生存し、2 つ目は新しい子で value `1` を返す

#### Scenario: 子の自発的な終了を観測する
- **WHEN** `(await use("node:process")).exit(0)` するセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は REPL 状態喪失の error で、子の終了码 `0` の観測を示し、2 つ目は新しい子で value `1` を返す

#### Scenario: 中断されたセルの子も切る
- **WHEN** timeout を指定せず 60000ms 待機するセルの実行中に呼び出し元の中断シグナルが abort され、子が打ち切りの応答を返さない
- **THEN** 猶予の経過後に子は `SIGKILL` され、error には呼び出し元の中断で打ち切った旨と REPL 状態喪失の旨が含まれる

#### Scenario: 打ち切りを受理した子は生き残る
- **WHEN** timeout 500 を指定し、`await new Promise((r) => setTimeout(r, 60000))` するセルを実行して打ち切った後、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は timeout の error で REPL 状態喪失の旨を含まず、2 つ目は同じ子で value `1` を返す

#### Scenario: 閉じた子の終了は進行中のセルを落とさない
- **WHEN** 子 A でセルを 1 つ実行し、A を閉じた直後に新しい子 B でセルを開始したあと、A の終了が親に届く
- **THEN** 進行中のセルは error にならず、子 B の結果をそのまま返し、`stateLost` は偽である

#### Scenario: 閉じた子の終了は新しい子の起動中も進行中のセルを落とさない
- **WHEN** 子 A でセルを 1 つ実行し、A を閉じた直後に新しい子 B へのセルを開始し、B の起動が済む前に A の終了が親に届く
- **THEN** 進行中のセルは A の終了では error にならず、B の起動後に実行されてその結果を返し、`stateLost` は偽である

### Requirement: ホスト関数の呼び方を保つ中継
システムは、`out` / `print` / `use` を子の中で完結させ、それ以外の登録済みホスト関数はセルから呼ばれたときに Pi 側で実行しなければならない。(SHALL) 呼び出しの形はセルから見えていたものと同じで、同期で値を返す関数は同期で返し、同期で失敗する関数は同期で失敗し、Promise を返す関数は Promise を返して完了を後から受け取る。
`goal()` の同期の取得と設定、`goal()` と `goal(undefined)` の区別、任意の関数の登録、ルートと `rlm` の子で異なる公開名の集合は従来どおりとする。

#### Scenario: goal は同期で値を返し同期で失敗する
- **WHEN** セル `const p = goal(); return typeof p` と、続けてセル `try { goal(42); return "no throw" } catch (e) { return "thrown" }` を実行する
- **THEN** 1 つ目の value は `string` で、2 つ目の value は `thrown` である (待機や `await` を必要としない)

#### Scenario: 登録された名前と公開範囲
- **WHEN** ルートの tsrepl と `rlm` の子が公開するホスト関数の名前を列挙する
- **THEN** ルートには `tool` / `sh` / `rlm` / `goal` / `note` と組み込みが並び、`rlm` の子には組み込みと入れ子の `rlm` だけが並ぶ

### Requirement: 中継で越える値の境界
システムは、ホスト関数の引数と結果を構造的複製で渡せる値に限定しなければならない。(SHALL) 関数、クラスインスタンス、`Symbol` を引数または結果として送ろうとした呼び出しは、セル内で catch できる例外とし、送れなかった値の種類を示さなければならない。(SHALL)
`tool()` と `sh()` の結果の規則 (構造化結果か、テキストか、例外か) は Pi 側で決まったまま子に伝える。進行中の呼び出しはそのセルの中断によって中断する。
`undefined` は越えられる値とする。呼び出しの引数と結果のどの位置にある `undefined` も、その位置を保って往復しなければならない。(MUST) 打ち切り指定の省略と明示的な `undefined` の違いなど、値の有無を読む呼び出しが子を経ても同じ意味を持つためとする。

#### Scenario: sh の結果は Pi 側で決まったまま返る
- **WHEN** bash が有効な tsrepl でセル `const r = await sh("printf one\\n"); return r.exit_code` を実行する
- **THEN** value は `0` で、`r.output` は `one` を含む

#### Scenario: 越えられない値を渡した呼び出し
- **WHEN** セル `try { await tool("echo", { fn: () => 1 }) } catch (e) { return String(e) }` を実行する
- **THEN** value は例外の文になり、関数が渡せない旨が含まれる

#### Scenario: 越えられない値を返す関数
- **WHEN** `Symbol` を返すホスト関数を登録して、それをセルから呼ぶ
- **THEN** 呼び出しは catch できる例外になり、送れなかった値の種類が含まれる

#### Scenario: 入れ子の `undefined` は位置を保つ
- **WHEN** ホスト関数の引数に `{ timeout: undefined, items: [undefined, 1] }` を渡すセルを実行し、親側で受け取った形を返す
- **THEN** 親が受けた値は `"timeout" in args` が真で `args.timeout === undefined`、`args.items[0] === undefined` かつ `"0" in args.items` が真であり、例外は出ない

#### Scenario: 親の中断は子に伝わる
- **WHEN** 実行中のセルについて呼び出し元の中断シグナルが abort される
- **THEN** 子は進行中のホスト関数の待機を取りやめ、セルは中断された旨の error になる

### Requirement: セルの副作用が子に閉じる範囲
システムは、セルが `use()` 経由で変更したプロセスの作業ディレクトリと環境変数を、その子にだけ留めなければならない。(SHALL) Pi プロセスの作業ディレクトリと環境変数は変わらない。
`tool()` および `sh()` が使う作業ディレクトリは Pi 側の値のままとする。`use()` の cwd 相対指定の解決は、子の作業ディレクトリを基準とする。子は起動時にセッションの作業ディレクトリへ移動するため、セルが作業ディレクトリを変えない限り Pi と同じディレクトリが基準になる。

#### Scenario: chdir は Pi に及ばない
- **WHEN** セル `const p = await use("node:process"); p.chdir("/"); return p.cwd()` を実行し、続けて別セル `return (await sh("pwd")).output.trim()` を実行する
- **THEN** 1 つ目の value は `/` で、2 つ目の output は Pi 側の作業ディレクトリである (`/` ではない)

#### Scenario: chdir の後の相対 import は子の変更を追う
- **WHEN** セルで作業ディレクトリをセル用の一時ディレクトリへ変えた後、そのディレクトリにある `./moved-utils.ts` を `await use("./moved-utils.ts")` で読み込む
- **THEN** error にはならず、Pi 側の同名モジュールは読まれない

#### Scenario: 環境変数の変更は Pi に及ばない
- **WHEN** Pi 側で未設定の `SPIRITS_PROBE` について、セル `const p = await use("node:process"); p.env.SPIRITS_PROBE = "in-child"; return p.env.SPIRITS_PROBE` を実行し、続けて別セル `return (await sh("printf '%s' \"$SPIRITS_PROBE\"")).output` を実行する
- **THEN** 1 つ目の value は `in-child` で、2 つ目の output は空である

### Requirement: セル実行ログの子実行のフィールド
システムは、`tsrepl_cell` エントリに次のフィールドを持たせなければならない。(SHALL) `captures` (捕捉ごとの `{kind, phase, attributed}`。`kind` は `uncaught` / `rejection`、`phase` は `running` / `assembling` / `late`)、`childExit` (子を失ったときの `{code, signal}`、失わなければ null)、`pendingHostFns` (子を失ったときに進行中だったホスト関数の `{name, tool}` を呼び出しごとにすべて)、`stateLost` (永続コンテキストを失ったか)。
`phase` は記録を載せるセルとの関係を示す。(MUST) 発生元が前に終わったセルだと分かった失敗と、どのセルも走っていないときに観測した失敗は `late`、それ以外は観測時に結果を組み立てていたセルの時点で `running` / `assembling` とする。

#### Scenario: 捕捉と状態喪失の記録
- **WHEN** `Promise.reject(new Error("boom")); return 3;` するセルと、`(await use("node:process")).exit(0)` するセルを同じ tsrepl で実行する
- **THEN** 1 件目の `captures` は `kind` が `rejection`、`phase` が `assembling`、`attributed` が偽で `stateLost` は偽、2 件目の `childExit` は code `0` と signal null で `stateLost` は真になる

#### Scenario: 実行中に観測した未処理の拒否は `running` で記録する
- **WHEN** `Promise.reject(new Error("boom")); await new Promise((r) => setTimeout(r, 150)); return 3;` するセルを実行する
- **THEN** value は `3` で、`captures` は `kind` が `rejection`、`phase` が `running`、`attributed` が偽になる (`late` ではない)

#### Scenario: 子を失わないセルの記録
- **WHEN** セル `return 1` を実行する
- **THEN** `captures` は空、`childExit` は null、`pendingHostFns` は空、`stateLost` は偽になる

### Requirement: 子を失ったときの outcome と進行中の呼び出しの記録
子を失ったセルの `outcome` は、子の自発終了とシグナル死による失敗が `error`、打ち切り要求後の `SIGKILL` による失敗が `timeout_cell` または `aborted` (打ち切りの起因が timeout か呼び出し元の中断か) でなければならず、いずれも `stateLost` は真とする。(SHALL)
`pendingHostFns` は、その呼び出しが完了を観測できなかったという事実だけを記録する。失敗でも取り消し済みでもないと記録してはならない。(MUST)

#### Scenario: 進行中のホスト関数の記録
- **WHEN** セルが `rlm` と `sh` を同時に進行中にしている間に子が死ぬ
- **THEN** `childExit` は null ではなく、`pendingHostFns` は `rlm` と `sh` (tool 名 `bash`) の 2 件になる

### Requirement: ツール説明での実行場所と喪失の案内
システムは、tsrepl のツール説明に、セルが Pi とは別の子プロセスで走ることを示し、次の 4 点を含めなければならない。(SHALL)

- 子の中で捕捉した例外はセッションの終了ではなくセルの error になること
- 子は再起動され、再起動すると `globalThis` と `_` は失われること
- 打ち切っても止まらないセルは子が強制終了され、同じセルの再実行は行われないこと
- 作業ディレクトリと環境変数への変更は子に留まり、その後の `sh()` と `tool()` は Pi 側の作業ディレクトリを使うこと

システムは、ツール説明に、セルが Pi 本体や端末を停止させる旨の案内を含めてはならない。(MUST)

#### Scenario: 案内の掲載
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、別プロセスで走る旨、捕捉した例外がセルの error になる旨、状態喪失と強制終了、作業ディレクトリと環境変数が子に留まる旨が含まれ、プロセス全体が応答しなくなる旨の案内は含まれない

## MODIFIED Requirements

### Requirement: timeout
システムは、セルの実行が timeout を超えた場合、セルの待機を打ち切って error を返さなければならない。error には、timeout で打ち切った旨、部分実行によりコンテキストが不整合になり得る旨、`reset: true` で初期化できる旨を含めなければならない。(SHALL)
timeout は省略可能とし、省略した場合はセル全体の打ち切りを行わない。指定した値は 500ms 未満なら 500ms に、2147483647ms を超えるなら 2147483647ms にクランプしなければならない。(SHALL)
中断を保証するのは、最初の `await` より前の同期実行(同期実行の watchdog の要件に従う)と、`await` で待機している状態に限る。`await` の後に始まる同期ループは待機で打ち切れないが、セルを実行する子は応答を返さない限りで `SIGKILL` され、失われた状態はセルの error に示される。同じ子が生き続けた場合、打ち切ったセルの非同期処理は後着として扱われる。

#### Scenario: 同期ループの打ち切り
- **WHEN** timeout 500 でセル `while (true) {}` を実行する
- **THEN** error が返り、打ち切った旨、不整合になり得る旨、`reset: true` の案内が含まれる

#### Scenario: 待機中の打ち切り
- **WHEN** timeout 500 でセル `await new Promise((r) => setTimeout(r, 60000))` を実行する
- **THEN** 60000ms を待たずに error が返り、打ち切った旨、不整合になり得る旨、`reset: true` の案内が含まれる

#### Scenario: 下限へのクランプ
- **WHEN** timeout 0 で、300ms 待ってから `return 1` するセルを実行する
- **THEN** timeout は 500ms として扱われ、結果の value は `1` になる

#### Scenario: 上限へのクランプ
- **WHEN** timeout に 2147483647 より大きい値を指定して、300ms 待ってから `return 1` するセルを実行する
- **THEN** 値を拒否せず error にはならず、適用される timeout は 2147483647ms になる

#### Scenario: 未指定では打ち切らない
- **WHEN** timeout を指定せず、1500ms 待ってから `return 1` するセルを実行する
- **THEN** error にはならずに value が `1` になる

#### Scenario: 未指定でも呼び出し元の中断で打ち切る
- **WHEN** timeout を指定せず、60000ms 待機するセルの実行中に呼び出し元の中断シグナルが abort される
- **THEN** 待機を待たずに error が返り、呼び出し元の中断で打ち切った旨が含まれる

#### Scenario: 待機で切れない同期ループは子の終了で切る
- **WHEN** timeout 500 で、`await` の後に `while (true) {}` を続けるセルを実行する
- **THEN** error が返り、子が強制終了された旨と REPL 状態を失った旨が含まれ、続けて実行した別セルは新しい子で成功する

#### Scenario: ツール説明での timeout の案内
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、timeout が既定なしである旨、指定時の上限 `2147483647`、同期実行に既定 30000ms の watchdog が掛かる旨が含まれる

### Requirement: 同期実行の watchdog
システムは、セルの最初の `await` より前の同期実行に対して、セル全体の timeout とは別に同期実行の watchdog を適用しなければならない。同期実行の watchdog は既定 30000ms とし、セル全体の timeout を指定した場合はその値と 30000ms の小さい方とする。(SHALL)
同期実行の watchdog による打ち切りは、セル全体の timeout による打ち切りと区別できる error とし、同期実行が上限を超えた旨と、セルを分けることまたは 1 セルの入力を小さくすることの提案を含めなければならない。この error にも、timeout の要件が定める 3 項目(打ち切った旨、部分実行によりコンテキストが不整合になり得る旨、`reset: true` で初期化できる旨)を含めなければならない。(SHALL)
この error に `await` を挟む案内を含めてはならない。(MUST) 最初の `await` より後ろの同期処理は watchdog で切れず、子の強制終了と REPL 状態の喪失で終わる。

#### Scenario: watchdog は指定 timeout に追従する
- **WHEN** timeout 1000 でセル `while (true) {}` を実行する
- **THEN** 1000ms までに打ち切られ、error に同期実行の上限を超えた旨と、セルを分けることまたは 1 セルの入力を小さくすることの提案が含まれる

#### Scenario: timeout 未指定でも watchdog が掛かる
- **WHEN** timeout を指定せずにセル `while (true) {}` を実行する
- **THEN** 30000ms までに打ち切られ、error に同期実行の上限を超えた旨と、`reset: true` の案内が含まれる

#### Scenario: 大きい timeout でも watchdog は 30000ms
- **WHEN** timeout 120000 でセル `while (true) {}` を実行する
- **THEN** 120000ms を待たず 30000ms までに打ち切られ、同期実行の上限を超えた旨が error に含まれる

#### Scenario: 同期 watchdog の文案に await を使った案内を出さない
- **WHEN** timeout 1000 でセル `while (true) {}` を実行する
- **THEN** error に `await null` と「`await` を含む単位へ分割」のいずれも含まれず、セルを分けることの提案が含まれる

### Requirement: セルの直列実行と出力の分離
システムは、tsrepl の呼び出しを 1 つずつ直列に実行しなければならない。(SHALL)
システムは、実行を終えたセル(timeout で打ち切ったセルを含む)の非同期処理が後から `print` / `out` を呼んでも、その出力や値を他のセルの結果に含めてはならない。(SHALL) 後着の非同期エラーの注記は、その例外の出力や値ではなく、発生したという事実だけを示す。

#### Scenario: 同じターンでの 2 回の呼び出し
- **WHEN** 同じアシスタントメッセージで tsrepl が 2 回呼ばれ、1 つ目のセルが `await new Promise((r) => setTimeout(r, 100)); print("A")`、2 つ目のセルが `print("B")` である
- **THEN** 2 つ目は 1 つ目の完了後に始まり、1 つ目の printed は `A` だけ、2 つ目の printed は `B` だけになる

#### Scenario: 打ち切ったセルからの後着出力
- **WHEN** timeout 500 でセル `await new Promise((r) => setTimeout(r, 1000)); print("late")` を実行して打ち切られた直後に、セル `await new Promise((r) => setTimeout(r, 1000)); print("now")` を実行する
- **THEN** 2 つ目の printed は `now` だけで、`late` は含まれない

### Requirement: セル実行ログに中身を含めない
システムは、`tsrepl_cell` エントリに、セルのコード、value、printed、結果テキスト、`tool()` の引数、捕捉した例外のメッセージ本文、子が終了した理由の文言を含めてはならない。(MUST)
記録してよいのはメタデータに限る。既存のフィールド (実行時間、outcome、ツール呼び出しの名前と結果の分類、文字数など) と、この変更で追加するフィールド (捕捉の種別・時点・発生元の特定可否、子の終了码とシグナル、進行中のホスト関数の名前、状態喪失) は記録してよいが、それ以外にプログラムの内容を推測できる値を含めてはならない。(MUST)

#### Scenario: 中身を記録しない
- **WHEN** セル `print("secret-token"); return "secret-value"` を実行する
- **THEN** エントリのどのフィールドにも `secret-token` と `secret-value` は含まれない

#### Scenario: 例外の本文を記録しない
- **WHEN** 未処理の Promise 拒否 `new Error("secret-token")` を出すセルを実行する
- **THEN** エントリのどのフィールドにも `secret-token` は含まれず、捕捉の種別と時点だけが記録される
