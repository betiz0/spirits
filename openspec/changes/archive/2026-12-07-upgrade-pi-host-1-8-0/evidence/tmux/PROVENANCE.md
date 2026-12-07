# tmux 検証 実終了コードの出所記録

design D9-1 の「tmux `run` の実終了コードは `evidence/tmux/<session>.exit` に置き、無い run は証拠に数えない」に対する、既存 7 run の出所補足。この変更の d-verify1 (C-1) が、要求された置き場にファイルが在らないことを指摘した。生観測は `/tmp/h180-tmux` にまだ残っていたので、**2026-12-07T10:12Z (JST 19:12) の一括バッチで遡及的に書き写した**。将来の run は手順 7 の手順どおり実行直後に書くため、この記録とは区別される。

## 写し元と写し値

| `evidence/tmux/<session>.exit` | 写し元 (絶対パス) | 写し元の mtime (UTC) | 写し元の値 | 写し値 |
| --- | --- | --- | --- | --- |
| `host180b-60cc5b7b.exit` | `/tmp/h180-tmux/run-b.exit` | 2026-12-07T03:22:24Z | `0\n` (2 バイト) | `0\n` |
| `host180c-b923e505.exit` | `/tmp/h180-tmux/run-c.exit` | 2026-12-07T03:24:40Z | `0\n` (2 バイト) | `0\n` |
| `host180d-e579fddf.exit` | `/tmp/h180-tmux/run-d.exit` | 2026-12-07T03:29:03Z | `0\n` (2 バイト) | `0\n` |
| `host180e-63bbf81c.exit` | `/tmp/h180-tmux/run-e.exit` | 2026-12-07T03:33:41Z | `0\n` (2 バイト) | `0\n` |
| `f-9648de34.exit` | `/tmp/h180-tmux/run-f.log` の `run-exit=0` 行 | 2026-12-07T03:35:40Z | `run-exit=0` | `0\n` |
| `g-1e18e180.exit` | `/tmp/h180-tmux/run-g.log` の `run-exit=0` 行 | 2026-12-07T03:36:29Z | `run-exit=0` | `0\n` |
| `h-7573df49.exit` | `/tmp/h180-tmux/run-h.log` の `run-exit=0` 行 | 2026-12-07T03:37:33Z | `run-exit=0` | `0\n` |

- b〜e は `run` のドライバが実終了コードを `run-<name>.exit` へ直接書いていた (値はそのまま `cp` でコピーし、SHA256 が写し元と一致することを実測)。f〜h は `.exit` ファイルを作っておらず、ログ末尾の `run-exit=` 行だけが値だったため、そこReadした値 `0` をそのまま書いた。
- 全 7 ファイルの内容は `0\n` (2 バイト、SHA256 はすべて `9a271f2a916b0b6e…`)。**値の改変・要約・推測による補完はしていない。**
- 写し時に 11 個の写し元 (`run-b.exit`〜`run-e.exit` の 4 と `run-b.log`〜`run-h.log` の 7) がすべて `/tmp/h180-tmux` に実在することを確認した (上記 mtime はその実測値)。

## 併せて保存した生ログ

`evidence/tmux/logs/<session>.log` に、上記 7 run の `run` ログ全文をバイト単位でコピーした (SHA256 が写し元と一致することを実測)。b〜e のログは `session=<session>` の 1 行のみで実終了コードを含まず、f〜h のログは `session=<session>` と `run-exit=0` の 2 行を持つ。このコピーは D9-1 の必須要件ではなく、`/tmp` の揮発から生観測を救うための追加である。

## 証拠に数えない run

- 前提確認の予備 run `host180-a832e97c` (`/tmp/h180-tmux/run.log`) は、実終了コードをどこにも書いていないため D9-1 の規則により**証拠に数えない**。ログ自体もコピーしていない。5.4 以降の証拠は上表の 7 run を使う。
