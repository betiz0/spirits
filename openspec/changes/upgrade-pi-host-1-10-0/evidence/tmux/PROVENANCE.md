# tmux 検証 実終了コードの出所記録 (upgrade-pi-host-1-10-0)

`docs/spirits-host-upgrade.md` 手順 7 の証拠規則 (design D9-1: 実終了コードを `evidence/tmux/<session>.exit` に置き、無い run は証拠に数えない) に従う。以下は 2026-12-16 に `/tmp/h1100-iso` の隔離環境で実行した run の一覧で、`.exit` の値はそれぞれの `run` ログ末尾の `run-exit=` 行から書き写した (記憶や画面からの復元はしていない)。

## 前提

- 隔離 HOME `/tmp/h1100-iso`。一式は製品の `installManagedSet` を loopback HTTP (4.1 の bundle と 3.1 の tarball を配信) で導入 (`current -> releases/pi-1.10.0`)。実 HOME と実 `~/.spirits` は使用していない。
- 起動役 `/home/betiz/projects/spirits/dist/spirits-linux-x64` (5.1、検証用版 `0.9.5-verify`)。
- pane コマンドは `env -i PATH=/usr/bin:/bin HOME=/tmp/h1100-iso TMUX_TMPDIR=/tmp/h1100-iso/tmux TERM=xterm-256color <起動役> [host 引数]` (`/tmp/h1100-run.sh`、トークンを載せる run だけ `/tmp/h1100-run-token.sh`)。
- tmux サーバーは `TMUX_TMPDIR` に立てた隔離ソケット `/tmp/h1100-iso/tmux/tmux-1000/default`。状態置き場 `SPIRITS_VERIFY_STATE_DIR=/tmp/h1100-iso/verify-state` (`run` と `check` は同じ値)。`<iso>/.tmux.conf` に `set -g extended-keys on` と `set -g extended-keys-format csi-u`。
- provider はネットワークを要求しない OpenAI 互換 endpoint `/tmp/h1100-provider.ts` (`startFakeProvider` を port 0 で使い、リクエスト本文を `/tmp/h1100-requests.json` に全文ダンプする)。`<iso>/.spirits/agent/models.json` の `baseUrl` をその URL に向けた。

## 証拠に数える run (8 本)

| `evidence/tmux/<session>.exit` | 使ったタスク | 内容 |
| --- | --- | --- |
| `upgrade-a-356cb73c.exit` | 5.3 | 既定の対話起動: 起動 art と版、`/spirits-clear` の会話境界 (provider 本文で確認)、`tsrepl` のセル実行、TODO の展開 / `2 pending` 集約 / 再展開、拡張コマンドの Enter 1 回、CSI-u (`ESC [ 65 ; 2 u`) の入力と初期値入力欄の末尾追記 |
| `upgrade-b-58618e98.exit` | 5.4 | `/model` で `auto [spirits]` を選んだ run。`/spirits-ro` Enter 1 回で開いた role 一覧の行順、role lock を strong に変えたときの badge `[normal medium] fake-model` → `[strong medium] fake-strong` の追従 |
| `upgrade-c-e44966ae.exit` | 5.5 (a) | `spirits/auto` 既定 + `models.normal` / `models.strong` を置いた起動。`Warning` 0 件 |
| `upgrade-d-d6eda10e.exit` | 5.5 (b)(c) | 同じ設定に `-- --models 'nomatch*/*'`。`Warning: No models match pattern "nomatch*/*"` が起動時に 1 行だけ、`/new` 後も再掲なし |
| `upgrade-e-29afb18a.exit` | 5.6 | `--agent-dir /tmp/h1100-agent-e` を付けた既定経路の起動 (host はその dir に `sessions/…/<session>.jsonl` を書き、既定 agent dir の session は増えない) |
| `upgrade-e2-8e04829b.exit` | 5.6 | `-- --session-dir /tmp/h1100-sessions-e2`。prompt → `/new` → prompt で同じ dir に 2 本の session、既定の session dir は 5 本のまま |
| `upgrade-f2-e3f2ca6c.exit` | 5.7 (a) | トークンの無い起動。`!echo token=[${OSC7577_TOKEN:-unset}]` → `token=[unset]`、raw capture (`raw-upgrade-f2-e3f2ca6c.log`) に `ESC ] 7577` 0 件。終了時の印字 `To resume this session:` のコマンドに `-e <bundle>` は無い |
| `upgrade-g2-a84b1393.exit` | 5.7 (b) | `OSC7577_TOKEN=verifytoken123` を載せた起動。raw capture (`raw-upgrade-g2-a84b1393.log`) に `ESC ] 7577` が報告 1 本と終了時の clear 1 本 = 2 件。復元した argv = `spirits` / `--agent-dir /tmp/h1100-iso/.spirits/agent` / `--session 01a27cb7-46d1-7526-b9f2-7f44507fc0b7` / `-e /tmp/h1100-iso/.spirits/managed-pi/current/spirits-extension.js`、cwd `/tmp/h1100-iso/workdir` |

全 run の `check --session <session>` は `clean` (終了コード 0)。`run` の実終了コードも全 run `0` (`*.exit` の値は `0\n`、2 バイト)。`check` は tmux の session・プロセス・一時ディレクトリの残留の判定であり、画面内容の合否ではない。

## 証拠に数えない run (3 本)

| session | 理由 |
| --- | --- |
| `upgrade-a-f9f21b9a` | fixture の判定単位が誤り (リクエスト本文全体を見て最初のマーカーに反応したため、TODO の tool call が呼べなかった)。fixture を「最新の user 行だけ」を見る形に直して測り直した |
| `upgrade-a-cb016145` | provider を差し替えたあとに古い port へ向いたまま起動し、全リクエストが `ECONNREFUSED` になった (`models.json` の `baseUrl` を新 port へ直して測り直した) |
| `upgrade-g-ff1a3b2d` | 最初のトークン付き run。prompt を送らずに終えたため OSC 7577 の報告が出なかった (報告は session が中身を持ったときに書かれる)。prompt を含み直した `upgrade-g2-a84b1393` を採用 |

## 補助ログ (この change に含まれない)

`.gitignore:4` の `*.log` に含まれるので、次は git に入らない。作業環境 (`/tmp/h1100-iso` とその run ログ) にある補助資料で、上の表の実終了コードの写し以外に run の中身を示す一次資料はこの変更ディレクトリへは残らない。保管する証拠は `evidence/tmux/<session>.exit` (8 本) とこのファイルだけ。

- `logs/<session>.log`: 上記 8 run の `run` ログ (`session=` 行と `run-exit=` 行) を `/tmp` からコピーしたもの。
- `raw-upgrade-f2-e3f2ca6c.log` / `raw-upgrade-g2-a84b1393.log`: `tmux pipe-pane -O "cat >> …"` で取った pane の生バイト列 (`upgrade-g2…` には OSC 7577 の 2 本が含まれる)。
