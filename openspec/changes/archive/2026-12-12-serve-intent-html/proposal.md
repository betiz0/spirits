# Proposal

## Why

`intent.html` は change のディレクトリに書かれるだけで、開発機でファイルを直接開く以外にブラウザへ届く道が無い (A-2)。SSH している PC と、VPN 経由で SSH している Android からは、localhost は自分のループバックになり、spirits が動いているマシンには届かない。そのマシンの IP と独自ポートで `http://<ip>:4738/<change>/intent.html` を開く。spirits は podman の中で動くことがある。ページの中身と、貼り付けで `intent.md` に戻す仕組みは変えない (A-4)。

## What Changes

- 対話端末 (既存の意図編集 HTML と同じく TUI。RPC・print・json は含まない) で `intent.html` を書いたとき、まだ配信していなければ読み取り専用の HTTP サーバーを 1 つ起動する。書く前は待ち受けない。対話端末でないときは起動しない。propose の正常終了の後と `/spirits-intent-apply` の成功の後が、起動する 2 つの時点である。(A-1)
- `GET /<change>/intent.html` は、openspec CLI が解決したその change のディレクトリの `intent.html` を、その時点の内容で `text/html; charset=utf-8` として返す。HEAD は同じ状態で本文を返さない。それ以外のパス、解決できない change、ファイルが無い、通常のファイルでない、`..` でディレクトリの外を指すパスは 404 にする。ディレクトリ一覧は出さない。GET と HEAD 以外は 405 で拒否する。URL からファイルパスは組み立てず、返すファイルは解決したディレクトリの `intent.html` だけである。(A-1)
- 待ち受けアドレスとポートは、`config.ts` の環境ごとの読み方に合わせた 2 つの環境変数 `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT` で変える。既定は `0.0.0.0` と `4738`。アドレスが未設定または空なら `0.0.0.0`、ポートが未設定・空・整数でない・1〜65535 の範囲外なら `4738` を使い、設定の読み取りだけでは通知しない。空でないアドレスは検証・置換せずそのまま bind に使う。OS がそのアドレスまたはポートで待ち受けを拒んだ場合は別のアドレスやポートへ移らず、その旨を 1 回通知して配信しない。同じサーバーでは再試行も通知の繰り返しもしない。特定の IP を設定したときは、その IP だけで待つ。reload で新しいインスタンスになれば、次の書き込みで再び待つ。(A-3)
- `intent.html` の書き込み後、未起動なら待ち受けを試み、その結果が確定した時点で既存の通知に URL を足す。配信中で URL に使えるホストが 1 つ以上ある場合に限り `http://<ip>:4738/<change>/intent.html` を含める。`<ip>` は localhost ではなく、そのプロセスが見える非ループバックの IPv4 である。複数あれば同じ通知に並べる。待ち受けアドレスが特定の IP のときは、その IP だけを使う。起動に失敗したとき、使えるホストが無いときは URL を出さない。パスの通知は残し、ファイルを直接開く使い方は残す。(A-2)
- セッションの終了 (`session_shutdown`) でサーバーを閉じ、待ち受けがプロセスの終了を妨げないようにする。(A-1)
- `intent.html` を説明している README (`README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`) に、2 つの環境変数と、通知に出た `http://<ip>:4738/<change>/intent.html` を開く例を短く足す。SSH のポート転送の例は書かない。`docs/spirits-design.md` の「パスを 1 回通知する」の文に、配信できているときはマシン IP の URL も足すことを 1 文足す。(A-2)
- 追加しない: 認証、HTTPS、ブラウザの自動起動、QR、POST などの書き戻し、`intent.html` 以外の配信、レビュー結果の HTML 化、他のファイルやレビュー結果の配信へ転用する汎用サーバー層・共通部品、新しいコマンド、新しい層、podman のポート公開、SSH の設定、`intent.html` の中身と `/spirits-intent-apply` の判定。(A-4)
- design はサーバー、設定キー、イベント購読の各境界に対価と撤回条件を書き、その境界を足さない案で失う挙動も書く。認証を付けない前提と、コンテナで `0.0.0.0` のとき公開範囲を podman のポート公開で絞ることを書く。差分 spec は外から見える挙動だけにする。tasks は実装とテストだけにする。(A-5)

## Capabilities

### New Capabilities

(無し)

### Modified Capabilities

- `opsx-intent`: 意図編集 HTML を手元のブラウザで開くための配信と、書いたときの通知を変える。ページの中身、貼り付け、`/spirits-intent-apply` の判定は変えない。
  - MODIFIED「意図編集 HTML の作成」: パスの 1 回通知は残す。HTML 書き込み後、未起動なら起動を試み、その結果が確定した時点で配信中かつ URL に使えるホストがある場合に同じ通知へマシン IP の URL を足す。起動に失敗したとき、または使えるホストが無いときは URL を出さない。
  - ADDED「`/spirits-intent-apply` の通知の URL」と「意図編集 HTML の URL のホスト」: TUI で apply が `intent.md` と HTML の書き直しに成功した後、未起動なら配信を試みる。URL の有無はこの試行後に決めるため、初回 apply でも bind に成功し URL のホストを得られれば URL を含み、bind できない場合やホストが無い場合は成功通知に URL を含めない。ホストは localhost ではない。非ループバック IPv4 が複数あれば同じ通知に並べる。特定の IP で待つときはそれだけを使う。HTML の作り直しに失敗した通知には URL を足さない。
  - ADDED「意図編集 HTML の配信の起動」「意図編集 HTML の取得」「意図編集 HTML の取得の拒否」「意図編集 HTML のメソッドの拒否」: 対話端末で書いたときに 1 つの読み取り専用サーバーを起動し、`GET /<change>/intent.html` だけをその時点のファイルとして返す。それ以外は 404、GET と HEAD 以外は 405、ディレクトリ一覧は出さない。
  - ADDED「意図編集 HTML の待ち受け」「意図編集 HTML の待ち受け失敗」: `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT`。既定は `0.0.0.0` と `4738`。アドレスの未設定・空と、ポートの未設定・空・整数でない・範囲外は既定に戻る。空でないアドレスはそのまま bind し、OS が bind を拒んでも別のアドレスへ移らない。特定の IP はそのアドレスだけで待つ。待ち受けに失敗した場合は 1 回通知して配信しない。
  - ADDED「意図編集 HTML の配信の終了」: 書く前は起動しない、は起動の要件に置く。セッション終了で閉じ、プロセスの終了を妨げない。

## Impact

- コード: `packages/spirits/src/harness/intent/` にサーバーを置く (新しい層は作らない。`harness` と `commands` は兄弟層で、どちらも `verify/change-root.ts` を import できない)。`packages/spirits/src/index.ts` が既存の change root 解決関数を注入し、`session_shutdown` で閉じる。`harness/intent/html.ts` と `commands/intent-apply.ts` (`commands/register.ts` 経由) は書いたあとに起動を頼み、通知へ URL を足す。両層をつなぐ `shared/intent-html-serving.ts` はこの機能固有の型と通知合成だけを持ち、サーバー本体や汎用配信機能を共有化しない。`packages/spirits/src/config.ts` が 2 つの環境変数を読み、`packages/spirits/src/constants.ts` にキー名、既定値、通知文を置く。
- ドキュメント: `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md` の `intent.html` の説明。`docs/spirits-design.md` の通知の文に URL を 1 文足す。同梱スキル `sprt-opsx-intent` は変えない (ページの中身と apply の判定が変わらないため)。
- ホストの公開面への依存 (使う exports): 既存の `ExtensionAPI.on("session_shutdown")` だけを足す。公式 artifact Pi 1.8.0 の `docs/extensions.md` では、このイベントはセッションの runtime を壊す前に発火し、`reason` は `quit` / `reload` / `new` / `resume` / `fork`、終了は Ctrl+C、Ctrl+D、SIGHUP、SIGTERM を含む。`ExtensionContext.ui.notify` と `ExtensionContext.mode` は既存の意図編集 HTML が既に使う。change の解決は既存の `pi.exec` 経由の注入のまま。ホストの package.json が公開する entry point だけを扱い、ソースへの差分は 0 件のまま。
- 固定値・配布物への影響: 新しい環境変数名 `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT`、既定アドレス `0.0.0.0`、既定ポート `4738` を `constants.ts` に足す。Pi の版、artifact の sha256、ホスト名、既存の環境変数名は変えない。新しい npm 依存は足さない。`node:http` は Bun の Node 互換であり、Node.js を実行対象にしない。同梱スキルの本文は変わらないのでスキル側の digest は変わらない。`intent.html` は change ごとの利用者側のファイルのままで、配布物には含めない。
- 外部: change の解決は既存の `openspec status --change <name> --json` をリクエストごとに使う。答えは保持しない。podman のポート公開と SSH の設定は spirits の外であり、この change は変えない。
- テスト: 配信の 200 / 404 / 405、ポート使用時の 1 回通知、通知への URL の有無、セッション終了で閉じること。既存の縮退テストの `agent_before_settle` の購読数は、購読をページの settle 購読に足さない限り変えない。
