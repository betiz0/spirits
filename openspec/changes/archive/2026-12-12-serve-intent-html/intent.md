# Intent

## Anchor

1. 対話モードで `intent.html` を書いたとき、まだ配信していなければ読み取り専用の HTTP サーバーを 1 つ起動し、`GET /<change>/intent.html` でその change の `intent.html` を返す。
2. 利用者は spirits が動いているマシンの非ループバック IPv4 と独自ポートで `http://<ip>:4738/<change>/intent.html` を、SSH している PC と VPN 経由の Android のブラウザで開く。localhost と SSH のポート転送は使わない。ファイルを直接開く使い方は残す。
3. 待ち受けの既定は `0.0.0.0` と `4738` とする。URL のホストは localhost ではなく、そのマシンの IP である。ポートが使えなければ別のポートへ移らず、1 回通知して配信しない。
4. `intent.html` の中身、貼り付けで `intent.md` に戻す仕組み、認証、書き戻し、`intent.html` 以外の配信、新しい層は扱わない。
5. design は追加する境界ごとの対価と撤回条件を書き、差分 spec は外から見える挙動だけにする。tasks は実装とテストだけにする。

## やること・やらないこと

やること:

- Node 互換の `node:http` で読み取り専用の HTTP サーバーを 1 つ動かす。
- `GET /<change>/intent.html` には、openspec CLI で解決した change ディレクトリ (`packages/spirits/src/verify/change-root.ts`) の `intent.html` を `text/html; charset=utf-8` で返す。
- それ以外のパス、存在しない change、`intent.html` が無いとき、通常のファイルでないとき、`..` などで change ディレクトリの外を指すパスは 404 にする。ディレクトリ一覧は出さない。
- GET と HEAD 以外のメソッドは受け付けない。
- 待ち受けアドレスとポートを、`packages/spirits/src/config.ts` の読み方に合わせた 2 つのキーで変える。既定のアドレスは `0.0.0.0`、ポートは `4738` とする。
- ポートが使われていて待ち受けられないときは、別のポートに移らず、その旨を 1 回通知して配信しない。
- `intent.html` を書いたとき (propose の後と `/spirits-intent-apply` の後) に、まだ動いていなければ起動する。
- そのときの既存の通知に `http://<そのマシンのIP>:4738/<change>/intent.html` を足す。非ループバック IPv4 が複数あれば同じ通知に並べる。特定の IP を設定したときはその IP だけにする。1 つも無いとき、および配信できていないときは URL を出さない。
- spirits の終了と一緒に止め、サーバーがプロセスの終了を妨げないようにする。
- 対話モードでないときは起動しない。
- 既存の README の `intent.html` の説明に、2 つの設定キーと、通知に出たマシン IP の URL を開く例を短く足す。SSH のポート転送の例は足さない。
- design は、サーバー、設定キー、イベントの購読ごとに、対価と撤回の条件と、その境界を足さない案で失う挙動を書く。認証を付けない前提と、コンテナ内で `0.0.0.0` のとき公開範囲を podman のポート公開で絞ることを書く。差分 spec には外から見える挙動だけを書く。
- tasks は実装とテストだけにする。git 操作、archive、sync、deep verify は入れない。実機確認はチェックボックスにせず Workflow follow-up に置く。実運用で起きない状況の計測やテストは入れない。

やらないこと:

- レビュー結果の HTML 化、`intent.html` 以外のファイルの配信、そのための共通の層や部品の先行実装。
- `intent.html` の中身、組み立て、`/spirits-intent-apply` の変更。
- HTML から spirits への書き戻し (POST などの受け口)。
- 認証、HTTPS、ブラウザを自動で開くこと、QR コード。
- ポートが使われているときに別のポートへ移ること。
- podman のポート公開や SSH の設定など、spirits の外の環境の変更。
- 新しいコマンド、新しい層の追加。置き場所は既存の構成から design で選ぶ。

## 完了条件

- テスト用の空いているポートでサーバーを起動し、`bun test` で、既存の change の `intent.html` が 200 と HTML で返ること、存在しない change・`intent.html` 以外のパス・`..` を含むパスが 404 になること、GET と HEAD 以外が拒否されることを確かめる。
- ポートが使われているときに、1 回だけ通知して配信しないことを `bun test` で確かめる。
- `intent.html` を書いたときの通知に URL が付くこと、配信できていないときは付かないことを `bun test` で確かめる。
- spirits の終了時にサーバーが閉じることを `bun test` で確かめる。
- `openspec validate serve-intent-html --strict` と `bun run check` が通る。

## 未決事項

- 無し。依頼の原文の localhost と SSH 転送は、その後の訂正で置き換えた。正は Anchor 2 と 3 である。

## 依頼の原文

````text
serve-intent-html

## 依頼

intent.html を、手元の PC やスマホのブラウザで開けるようにする。利用者は LAN か VPN で開発機に SSH 接続できるので、spirits が開発機の localhost で intent.html を HTTP 配信し、利用者は SSH のポート転送で `http://localhost:<port>/<change>/intent.html` を開く。spirits は podman のコンテナの中で動くことがある。 intent.html の中身と、貼り付けで intent.md に戻す仕組み（/spirits-intent-apply）は変えない。ファイルを直接開く使い方もそのまま残す。

## やること

1. 配信
- Node 互換の `node:http` で、読み取り専用の HTTP サーバーを 1 つ動かす
- `GET /<change>/intent.html` に対して、openspec CLI で解決した change のディレクトリ（packages/spirits/src/verify/change-root.ts）の intent.html を `text/html; charset=utf-8` で返す
- それ以外のパス、存在しない change、intent.html が無いとき、通常のファイルでないときは 404 を返す。`..` などで change のディレクトリの外を指すパスも 404 にする。ディレクトリの一覧は出さない
- GET と HEAD 以外のメソッドは受け付けない

2. 待ち受けの設定
- 待ち受けるアドレスとポートを、既存の spirits の設定の読み方（packages/spirits/src/config.ts）に合わせた 2 つのキーで変えられるようにする。既定値はアドレス `127.0.0.1`、ポートは固定の値を 1 つ決める
- ポートが使われていて待ち受けられないときは、別のポートに移らずに、その旨を 1 回通知して配信しない

3. 起動・停止と通知
- intent.html を書いたとき（propose の後と /spirits-intent-apply の後）に、まだ動いていなければ起動する
- intent.html を書いたときの既存の通知に、`http://localhost:<port>/<change>/intent.html` の URL を足す。配信できていないときは URL を出さない
- spirits の終了と一緒に止める。サーバーが残ってプロセスの終了を妨げないようにする
- 対話モードでないときは起動しない

4. 利用者向けの説明
- 既存の README で intent.html を説明している箇所に、2 つの設定キーと、SSH のポート転送の例を短く足す

## やらないこと

- レビュー結果の HTML 化、intent.html 以外のファイルの配信。そのための共通の層や部品を先回りして作ること
- intent.html の中身、組み立て、/spirits-intent-apply の変更
- HTML から spirits への書き戻し（POST などの受け口）
- 認証、HTTPS、ブラウザを自動で開くこと、QR コード
- ポートが使われているときに別のポートへ移ること
- podman のポート公開や SSH の設定など、spirits の外の環境の変更
- 新しいコマンド、新しい層の追加。置き場所は既存の構成から design で選ぶ

## design の書き方

- 追加する境界（サーバー、設定キー、イベントの購読）ごとに、Decision に対価と撤回の条件を書く。その境界を足さない案で失う挙動も書く
- 認証を付けない前提（開発機のループバックと SSH 転送で使う、単独の利用者）と、コンテナの中で `0.0.0.0` で待ち受ける場合に、どこで公開範囲を絞るか（podman のポート公開）を書く
- 差分 spec には外から見える挙動だけを書く

## 完了条件

- テスト用の空いているポートでサーバーを起動し、bun test で確かめる（既存の change の intent.html が 200 と HTML で返ること、存在しない change・intent.html 以外のパス・`..` を含むパスが 404 になること、GET と HEAD 以外が拒否されること）
- ポートが使われているときに、1 回だけ通知して配信しないことを bun test で確かめる
- intent.html を書いたときの通知に URL が付くこと、配信できていないときは付かないことを bun test で確かめる
- spirits の終了時にサーバーが閉じることを bun test で確かめる
- `openspec validate serve-intent-html --strict` と `bun run check` が通る

## tasks.md の書き方

- タスクは実装とテストだけにする。ブランチ・commit・push などの git 操作、archive・sync、deep verify の実行をタスクにしない
- 利用者が行う実機確認（PC とスマホのブラウザで開く、podman のポート公開、SSH のポート転送の設定）はチェックボックスにせず、「Workflow follow-up」の箇条書きに置く
- 実運用で起きない状況（複数の spirits が同じポートを奪い合う、大量のリクエスト、など）の計測やテストを入れない
````
