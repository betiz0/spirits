# Spec Delta

## ADDED Requirements

### Requirement: 意図編集 HTML の配信の起動

システムは、対話端末で `intent.html` を書いたとき、まだ配信していなければ読み取り専用のサーバーを 1 つ起動しなければならない。(MUST)
書く前と、対話端末以外では、起動してはならない。(MUST NOT)
配信を始められないときも、`intent.html` の書き込みと run を失敗させてはならない。(MUST NOT)

#### Scenario: 書く前は待ち受けない
- **GIVEN** 対話端末のセッションが始まり、そのセッションではまだ `intent.html` を書いていない
- **WHEN** 設定したポートへ `intent.html` を要求する
- **THEN** その配信は応答しない

#### Scenario: propose の後に 1 つ起動する
- **GIVEN** 対話端末で `opsx-propose` の run が対象の `intent.html` を書いて正常に終わった
- **WHEN** 設定したポートへ `GET /<change>/intent.html` を送る
- **THEN** その change の `intent.html` が返る

#### Scenario: 2 回目の書き込みではサーバーを増やさない
- **GIVEN** 対話端末で配信が既に始まっている
- **WHEN** 別の change の `intent.html` を書く
- **THEN** 待ち受けは 1 つのままで、両方の `GET /<change>/intent.html` がそれぞれのファイルを返す

#### Scenario: 対話端末以外では起動しない
- **GIVEN** セッションが RPC、print、または json である
- **WHEN** `/spirits-intent-apply` が `intent.html` を書く
- **THEN** サーバーは起動せず、通知に URL は含まれない

#### Scenario: 配信を始められなくても書き込みは残る
- **GIVEN** 対話端末で `intent.html` を書く条件は揃っているが、配信を始められない
- **WHEN** その書き込みが終わる
- **THEN** `intent.html` は書かれ、run は失敗せず、通知に URL は含まれない

### Requirement: 意図編集 HTML の取得

システムは、`GET /<change>/intent.html` に、openspec CLI がその change のディレクトリとして返す場所の通常ファイル `intent.html` の、その時点の内容を `text/html; charset=utf-8` で返さなければならない。(MUST)
HEAD は同じ状態を本文なしで返さなければならない。(MUST)
応答は本文を保存しないよう指示しなければならない。(MUST)
取得が `intent.html` の内容を変えてはならない。(MUST NOT)

#### Scenario: 既存の change のページが返る
- **GIVEN** change が解決でき、そのディレクトリに通常ファイルの `intent.html` がある
- **WHEN** 資格情報なしで `GET /<change>/intent.html` を送る
- **THEN** 状態は 200 で、`Content-Type` は `text/html; charset=utf-8`、本文はそのファイルの内容であり、`Cache-Control` は `no-store` である

#### Scenario: HEAD は本文を返さない
- **GIVEN** 同じ change の `intent.html` がある
- **WHEN** `HEAD /<change>/intent.html` を送る
- **THEN** 状態と `Content-Type` は GET と同じで、本文は空である

#### Scenario: 書き換えたあとは新しい内容が返る
- **GIVEN** 一度返した `intent.html` がディスク上で書き換わった
- **WHEN** 同じパスを再び GET する
- **THEN** 本文は書き換えたあとの内容である

#### Scenario: クエリ文字列はパスの一致を壊さない
- **GIVEN** change の `intent.html` がある
- **WHEN** `GET /<change>/intent.html?x=1` を送る
- **THEN** 状態は 200 で、本文はそのファイルの内容である

#### Scenario: 取得はファイルを変えない
- **WHEN** `GET /<change>/intent.html` が 200 を返す
- **THEN** そのファイルの内容は要求の前と同じである

### Requirement: 意図編集 HTML の取得の拒否

システムは、`/<change>/intent.html` 以外のパス、解決できない change、`intent.html` が無いとき、通常のファイルでないとき、change のディレクトリの外を指すパスに対して 404 を返さなければならない。(MUST)
ディレクトリの一覧を返してはならない。(MUST NOT)

#### Scenario: 解決できない change は 404
- **WHEN** openspec CLI が解決できない change 名で `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: intent.html 以外のパスは 404
- **GIVEN** change が解決できる
- **WHEN** `GET /<change>/intent.md` または `GET /<change>/` を送る
- **THEN** 状態は 404 であり、change 名の一覧は返らない

#### Scenario: ファイルが無いときは 404
- **GIVEN** change は解決できるが、そのディレクトリに `intent.html` が無い
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 通常のファイルでないときは 404
- **GIVEN** 解決したディレクトリの `intent.html` がディレクトリまたはシンボリックリンクである
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 外を指すパスは 404
- **WHEN** `..` または `%2e%2e` を含むパスを GET する
- **THEN** 状態は 404 であり、change のディレクトリの外のファイルは返らない

### Requirement: 意図編集 HTML のメソッドの拒否

システムは、GET と HEAD 以外のメソッドを 405 で拒否しなければならない。(MUST)
その要求で `intent.md` も `intent.html` も変えてはならない。(MUST NOT)

#### Scenario: POST と OPTIONS は拒否される
- **WHEN** `POST /<change>/intent.html` または `OPTIONS /<change>/intent.html` を送る
- **THEN** 状態は 405 であり、`intent.md` も `intent.html` も変わらない

### Requirement: 意図編集 HTML の待ち受け

システムは、待ち受けアドレスとポートを環境変数 `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT` で変えられなければならない。(MUST)
アドレスが未設定または空のときは `0.0.0.0` を使わなければならず、空でない値はそのまま待ち受けに使わなければならない。(MUST)
ポートが未設定、空、整数でない、または 1 から 65535 の範囲外のときは `4738` を使わなければならない。(MUST)
これらの設定の読み取りだけを理由に通知してはならない。(MUST NOT)
OS が空でないアドレスでの待ち受けを拒んだ場合、既定アドレスへ変更してはならず、待ち受け失敗の要件に従わなければならない。(MUST)
特定の IP を設定したときは、その IP だけで待たなければならない。(MUST)

#### Scenario: 未設定は既定で待ち受ける
- **GIVEN** 2 つの環境変数が未設定である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 待ち受けアドレスは `0.0.0.0`、ポートは `4738` であり、設定についての通知は無い

#### Scenario: ポートの読めない値は既定に戻る
- **GIVEN** ポートが未設定、空、整数でない、または 1 から 65535 の範囲に無い
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** ポートは `4738` であり、読めなかった旨の通知は無い

#### Scenario: bind できないアドレスを既定へ広げない
- **GIVEN** 空でないアドレスが設定されていて、OS がそのアドレスでの待ち受けを拒む
- **WHEN** 対話端末で `intent.html` を書く
- **THEN** アドレスを `0.0.0.0` に変更せず、待ち受け失敗の要件に従って配信しない

#### Scenario: 特定の IP はそのアドレスだけで待つ
- **GIVEN** `SPIRITS_INTENT_HTML_ADDRESS` が `192.0.2.10` である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 待ち受けアドレスはその IP だけである

### Requirement: 意図編集 HTML の待ち受け失敗

設定したアドレスまたはポートで待ち受けられないとき、システムは別のアドレスやポートへ移ってはならない。(MUST NOT)
その旨を 1 回通知しなければならない。(MUST)
配信してはならない。(MUST NOT)
その失敗のあと、同じサーバーでは配信を始めず、同じ通知を繰り返してはならない。(MUST NOT)

#### Scenario: 使われているポートでは配信しない
- **GIVEN** 設定したポートが既に使われている
- **WHEN** 対話端末で `intent.html` を書く
- **THEN** ポートが使われている旨が 1 回通知され、書き込みの通知に URL は含まれず、別のポートでは配信しない

#### Scenario: 同じ通知は繰り返さない
- **GIVEN** ポートが使われている旨を既に 1 回通知した
- **WHEN** 同じサーバーのまま再び `intent.html` を書く
- **THEN** その旨の通知は増えず、URL は出ず、配信は始まらない

### Requirement: 意図編集 HTML の配信の終了

システムは、セッションが終わるときにサーバーを閉じなければならない。(MUST)
待ち受けがプロセスの終了を妨げてはならない。(MUST NOT)

#### Scenario: セッションが終わると配信が止まる
- **GIVEN** 配信が始まっている
- **WHEN** セッションが終わる
- **THEN** そのポートへの `GET /<change>/intent.html` は HTML を返さない

#### Scenario: 待ち受けはプロセスを残さない
- **GIVEN** 配信が始まっていて、ほかに待つ仕事が無い
- **WHEN** セッションが終わる
- **THEN** プロセスは待ち受けのために残らない

### Requirement: 意図編集 HTML の URL のホスト

配信できているときの URL は `http://<ip>:<port>/<change>/intent.html` でなければならない。(MUST)
`<port>` は待ち受けたポートでなければならない。(MUST)
待ち受けアドレスが特定の IP のときは、`<ip>` はその IP だけでなければならない。(MUST)
待ち受けが `0.0.0.0` のときは、プロセスが見える非ループバックの IPv4 それぞれを `<ip>` とし、同じ通知に並べなければならない。(MUST)
その IPv4 が無いときは URL を含めてはならない。(MUST NOT)
この既定の URL に `localhost` を使ってはならない。(MUST NOT)

#### Scenario: 非ループバックの IPv4 をすべて通知する
- **GIVEN** 待ち受けが `0.0.0.0` で、プロセスが見える非ループバックの IPv4 が 2 つある
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 同じ 1 回の通知に、その 2 つの `http://<ip>:<port>/<change>/intent.html` が入り、`localhost` は含まれない

#### Scenario: 特定の IP の URL はそれだけ
- **GIVEN** 待ち受けアドレスが `192.0.2.10` である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 通知の URL のホストはその IP だけで、ほかのアドレスは含まれない

#### Scenario: 非ループバックの IPv4 が無いときは URL を出さない
- **GIVEN** 待ち受けが `0.0.0.0` で、プロセスが見える非ループバックの IPv4 が無い
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 配信は始まり、通知に URL は含まれない

### Requirement: `/spirits-intent-apply` の通知の URL

TUI で `/spirits-intent-apply` が `intent.md` と `intent.html` の書き直しに成功した後、まだ配信していなければ、システムは配信を試みなければならない。(MUST)
URL の有無は書き直し後の起動試行を終えた時点で決めなければならない。(MUST)
その時点で配信できていて、URL に使えるホストが 1 つ以上あるとき、成功の通知にそのマシンの IP と待ち受けポートの URL を含めなければならない。(MUST)
起動試行後も配信できていないとき、URL に使えるホストが無いとき、および HTML の作り直しに失敗した通知には、その URL を含めてはならない。(MUST NOT)

#### Scenario: 配信できているときは成功の通知に URL が入る
- **GIVEN** 改訂の判定を通る文があり、対話端末で配信が始まっていて、非ループバックの IPv4 が 1 つある
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** 成功の通知に `http://<そのIP>:<port>/<change>/intent.html` が含まれ、`localhost` は含まれない

#### Scenario: 初回の apply でも起動後の URL が成功通知に入る
- **GIVEN** 改訂の判定を通る文があり、TUI でサーバーがまだ起動しておらず、設定したアドレスとポートで待ち受けられ、URL に使える非ループバック IPv4 が 1 つ以上ある
- **WHEN** `/spirits-intent-apply` が `intent.html` を作り直して成功する
- **THEN** サーバーが起動し、成功通知に URL が入り、その URL の GET は書き直した HTML を返す

#### Scenario: 起動できないときは成功の通知に URL が無い
- **GIVEN** 改訂の判定を通る文があり、TUI で `intent.html` を作り直せるが、設定したアドレスまたはポートでは待ち受けられない
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** HTML の書き直しは保持され、置き換えたことは通知されるが、その通知に `http://` は含まれない

#### Scenario: HTML の作り直し失敗の通知に URL は無い
- **GIVEN** 改訂の判定を通った文があり、`intent.html` の書き込み先が書けない
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** 成功時とは違う失敗の通知が出て、その通知に URL は含まれない

### Requirement: propose の通知 URL

TUI の `opsx-propose` が `intent.html` を書いた後、未起動ならサーバーを起動しなければならない。(MUST)
起動結果が確定した時点で、配信中かつ URL に使えるホストが 1 つ以上ある場合は、その書き込み通知に URL を含めなければならない。(MUST)
起動失敗時、または URL に使えるホストが無い場合は、通知に URL を含めてはならない。(MUST NOT)

#### Scenario: 初回 propose の起動後に URL が同じ通知へ入る
- **GIVEN** 対話端末の `opsx-propose` が正常に終わり、対象 `intent.html` を書ける。サーバーは未起動で、設定したアドレスとポートで待ち受けられ、URL に使えるホストが 1 つ以上ある
- **WHEN** `intent.html` の書き込み後に起動試行が完了する
- **THEN** サーバーが起動し、パスの通知は 1 回のままで、その通知に `http://<非ループバックのIPv4>:<port>/<change>/intent.html` が含まれ、URL の GET はそのファイルを返す

#### Scenario: 既に配信中なら同じ通知に URL が入る
- **GIVEN** 対話端末で配信が始まり、URL に使えるホストが 1 つ以上ある
- **WHEN** `opsx-propose` の run が対象の `intent.html` を書いて正常に終わる
- **THEN** パスの通知は 1 回のままで、その通知に `http://<非ループバックのIPv4>:<port>/<change>/intent.html` が含まれ、`localhost` は含まれない

#### Scenario: 起動に失敗したときは URL が出ない
- **GIVEN** 対話端末で `intent.html` は書けるが、書き込み後の起動試行が待ち受けに失敗する
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は残り、パスの通知は 1 回出るが、その通知に `http://` は含まれない

#### Scenario: URL に使えるホストが無いときは URL を出さない
- **GIVEN** 待ち受けが始まっているが、URL に使えるホストが無い
- **WHEN** TUI の `opsx-propose` が `intent.html` を書く
- **THEN** サーバーは配信を続け、パスの通知に URL を含めない

## MODIFIED Requirements

### Requirement: 意図編集 HTML の作成

正本は `intent.md` であり、`intent.html` はそれを作った時点の写しである。
システムは、`opsx-propose` ステップの run が中断でもエラーでもなく、自動的に続く処理 (リトライ・compaction・入力の続き) も無いと確定した後に限り、対象の `intent.md` と同じディレクトリへ `intent.html` を 1 回だけ書かなければならない。(MUST)
run の途中の境界 (settle 前) だけでは書いてはならない。(MUST NOT)
同じ名前で毎回上書きし、書いたときにはそのパスを 1 回だけ通知しなければならない。(MUST)
配信できているときは、その同じ通知に、そのマシンの IP と待ち受けポートの URL を含めなければならない。(MUST)
配信できていないときは、その URL を含めてはならない。(MUST NOT)

#### Scenario: propose の run の後に HTML が出る
- **GIVEN** `opsx-propose` の run が対象の `intent.md` を書いて正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** その `intent.md` と同じディレクトリの `intent.html` が書かれ、そのパスが 1 回通知される

#### Scenario: 中断した run では HTML を作らない
- **GIVEN** `opsx-propose` の run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `intent.html` は書かれない

#### Scenario: エラーで終わった run では HTML を作らない
- **GIVEN** `opsx-propose` の run がエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は書かれない

#### Scenario: settle の前の境界だけでは書かない
- **GIVEN** `opsx-propose` の run が正常な終わり方に見え、settle の前の境界だけを通過した
- **WHEN** まだ run の確定の通知が来ていない
- **THEN** `intent.html` は書かれていない

#### Scenario: 置き直しの後にも HTML が作り直される
- **GIVEN** `/spirits-intent-apply` が `intent.md` を置き換えた
- **WHEN** 置き換えが成功する
- **THEN** 同じ change の `intent.html` が新しい内容で作り直される
