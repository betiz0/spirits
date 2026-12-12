# Tasks

## 1. 待ち受けの設定

- [x] 1.1 `packages/spirits/src/constants.ts` に `SPIRITS_INTENT_HTML_ADDRESS`、`SPIRITS_INTENT_HTML_PORT`、既定アドレス `0.0.0.0`、既定ポート `4738`、ポートが使われているときの通知文を追加する。検証: `rg -n "SPIRITS_INTENT_HTML_ADDRESS|SPIRITS_INTENT_HTML_PORT|4738" packages/spirits/src/constants.ts` がそれぞれの定義を 1 件出す
- [x] 1.2 `packages/spirits/src/config.ts` の読み取りを確認する。未設定・空のアドレスは `0.0.0.0`、未設定・空・整数でない・1〜65535 の範囲外のポートは `4738` にし、空でないアドレスは有効性を判定して別の値に置き換えず、そのまま返す。設定読み取り自体は通知しない。検証: `cd packages/spirits && bun test test/config.test.ts` の `intent html listen defaults when unset`、`intent html listen falls back when the port is unreadable`、`intent html listen keeps 0.0.0.0` に加え、空でない未解決アドレスをそのまま返すケースを追加する

## 2. 読み取り専用サーバー

- [x] 2.1 `packages/spirits/src/harness/intent/serve.ts` のファイル読み取りを、最終要素の symlink を追わず、`O_NONBLOCK` を使って非通常ファイルで待たないように開き、開いた同じハンドルで通常ファイルか確認して読み取る形にする。読み取り後は成功・失敗を問わずハンドルを閉じる。pathname は URL からファイルパスへ結ばず、`GET /<change>/intent.html` だけを解決したディレクトリの通常ファイルとして返す。所属表は更新しない。検証: `cd packages/spirits && bun test test/architecture-conventions.test.ts` と `bun test test/harness-intent-html-serve.test.ts`。通常ファイルの GET が 200 と HTML type・内容・`Cache-Control: no-store` を返し、symlink を返さないことを確認する
- [x] 2.2 同じテストファイルで、HEAD、クエリ文字列、書き換えたあとの GET、2 つの change を 1 つのサーバーで返すこと、GET がファイルを変えないことを確認する。URL のホストは注入したアドレス一覧から決め、実機のインターフェイスには依存しない。検証: `cd packages/spirits && bun test test/harness-intent-html-serve.test.ts` の `HEAD has the same status and no body`、`a query string still returns the file`、`a rewritten file is what the next GET returns`、`two changes share one server`、`GET does not change the file`、`the notice lists each non-loopback ipv4`、`a specific listen address is the only url host`、`no non-loopback ipv4 means no url`
- [x] 2.3 解決できない change、解決できるが `intent.html` が無い change、別パス、`..` と `%2e%2e`、ディレクトリ・シンボリックリンク・FIFO を 404 にし、POST と OPTIONS を 405 にしてファイルを変えない。検証: `cd packages/spirits && bun test test/harness-intent-html-serve.test.ts` の `missing change, other path, and dotdot are 404` に、解決成功・ページ欠落のケースを加え、`a non-regular intent.html is 404` で FIFO の応答が規定時間内に 404 になること、`POST and OPTIONS are 405 and do not change the file` を通す

## 3. 起動・停止

- [x] 3.1 書く前は待ち受けず、対話端末以外では起動しない。設定したアドレスまたはポートで待ち受けられない場合は、別のアドレス・ポートへ移らず 1 回通知して配信しない。同じサーバーは失敗後に再試行せず、通知を繰り返さない。検証: `cd packages/spirits && bun test test/harness-intent-html-serve.test.ts` の `the port is not listening before the first write`、`a non-tui mode does not start the server`、`a taken port notifies once and does not serve` に加え、保持側がポートを解放した後も同じサーバーが再試行しないケースと、bind 不能なアドレスで既定アドレスへ広げないケースを追加する
- [x] 3.2 `session_shutdown` でサーバーを閉じ、listen の直後に `unref` してプロセスの終了を妨げない。未起動の close は何もしない。検証: 同じファイルの `session shutdown closes the server` と `the listening server does not keep the process alive`。後者はサーバーを起動した子プロセスが、明示的な close なしに終了コード 0 で戻ることで確認する

## 4. 通知への接続

- [x] 4.1 entry がサーバーを作り、既存の `resolveChangeRoot` と `session_shutdown` の購読を渡す。サーバーの購読は `registerIntentHtml` の settle 購読に足さない。`harness/intent/html.ts` は HTML 書き込み後に起動を頼み、パスと URL を同じ通知に加える。`shared/intent-html-serving.ts` はこの機能固有の型と通知合成だけを担い、汎用配信層にしない。ファイル先頭の説明は直接開く使い方が残ることと矛盾しないようにする。検証: `cd packages/spirits && bun test test/harness-intent-html.test.ts` に、実サーバーを結合し、初回 propose の起動成功後にページが GET でき URL がパスと同じ通知に入ること、複数 URL の通知、bind 失敗時にも HTML とパス通知が残りその通知に URL が無いことを確認する。失敗通知は 1 回で、run は失敗しないことも確認する。`bun test test/extension-degradation.test.ts` を通し、サーバーの登録が既存の intent settle 購読数を増やさないことを確認する
- [x] 4.2 `commands/register.ts` は TUI の apply が intent と HTML を正常に書き直した後だけ配信を頼む。初回 apply は未起動サーバーを起動し、起動成功時は URL を含める。非 TUI では配信関数を呼ばず、bind 失敗時も HTML 書き直しと成功通知を維持して URL を含めない。HTML の作り直し失敗経路では起動を頼まない。判定・書き戻しは変えない。検証: `cd packages/spirits && bun test test/commands-intent-apply.test.ts` に実サーバーを結合した初回 apply 成功とポート競合のケースを追加し、GET が新しい HTML を返すこと、競合時も `intent.md` と再生成した `intent.html` の両方に編集内容が残り、成功通知に URL が無いこと、配信中でも URL ホストが無い場合は URL を出さないこと、非 TUI では注入関数を呼ばないことを確認する。既存の `the html failure notice has no url` と通知全文一致も保つ
- [x] 4.3 `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md` の `intent.html` の説明に、2 つの環境変数と、通知に出た `http://<ip>:4738/<change>/intent.html` を開く例を足す。SSH のポート転送の例は書かない。コンテナでは見える IP がコンテナのアドレスであり、ホストへの公開は podman 側である、と 1 文足す。`docs/spirits-design.md` のパス通知の文に、配信できているときはマシン IP の URL も入る 1 文を足す。検証: `rg -n "SPIRITS_INTENT_HTML_ADDRESS|4738" README.md README.ja.md README.zh.md README.de-CH.md` が各ファイルで 1 件以上、`rg -n "ssh -L" README.md README.ja.md README.zh.md README.de-CH.md` が 0 件、`rg -n "4738" docs/spirits-design.md` が意図編集 HTML の段落に 1 件

## 5. 統合確認

- [x] 5.1 上記の実装とテストの更新後に `openspec validate serve-intent-html --strict` と、リポジトリルートの `bun run check` が通ることを確認する

## Workflow follow-up

- SSH している PC と、VPN 経由の Android のブラウザで、通知に出た `http://<ip>:4738/<change>/intent.html` を開く。ファイルを直接開く使い方も残っていることを見る
- コンテナで動かすとき、ホストの LAN や VPN から届くようにするポート公開は、利用者の環境で設定する
