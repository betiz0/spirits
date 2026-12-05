# 実機確認(launcher バイナリ経由)

`tasks.md` 3.2 と 4.9(W-2)の実機確認の記録(実施 2026-12-05、UTC では 2026-12-04)。d-verify2 への対応(C-1〜C-4、W-2)は §5 に記録する。
`d-verify1.md` W-2 の指摘どおり、固定した managed pi に `-e` で bundle を渡す経路ではなく、
`bun scripts/build-binaries.ts` が作った **launcher バイナリ**をインストーラで隔離 `HOME` に入れ、
その既定ルートが起動する pi に対して確かめた。
`tmux-verify.log`(2026-12-04T13:20Z ころ、`-e` 直接起動で、矢印キーの記述も誤っている)は本書で
置き換える。旧 log の確認項目は 1.2 の対応表どおりすべて launcher 経由でやり直した。

## 1. 用意したもの

| もの | 値 |
| --- | --- |
| launcher | `bun scripts/build-binaries.ts --version 0.0.0-verify` → `dist/spirits-linux-x64` sha256 `3558cf83079052887591ec4c5f86ea551b672702bd5a0efe781a04626681fb09` |
| bundle | `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-verify --out dist` → sha256 `8b2caf33728c836d1bb6d112b35fe67c9f23fddae082224dce2157d25f851678` |
| pi アーティファクト | `~/.spirits/managed-pi/releases/pi-1.6.0/pi.tar.gz` sha256 `ef77dbe4379b3bdeb425a1e1b862fa3c915c255000dfe4965c98eee96a5765d1`(manifest の期待値と同じ)を `bun /tmp/cc-static.ts 8731 /tmp/cc-release` で配信し、GitHub からの取得を代替した |
| インストール | `HOME=/tmp/spirits-verify-completion VERSION=0.0.0-verify SPIRITS_API_BASE_URL=http://127.0.0.1:8731 SPIRITS_RELEASE_BASE_URL=http://127.0.0.1:8731 sh scripts/install.sh` → `Installed spirits 0.0.0-verify` / `Installed managed Pi 1.6.0 with spirits extension 0.0.0-verify` |
| 配置の確認 | `/tmp/spirits-verify-completion/.spirits/managed-pi/releases/pi-1.6.0/spirits-extension.js` の sha256 が上の bundle と一致 |
| fixture | `/tmp/spirits-completion-fixture/{empty,one,three}`(`openspec/changes/<name>/proposal.md` を 0・1・3 件。`three` には `%notes-start.ts`、`empty` には `notes.ts` と `other.ts` を置く) |
| pane の読み方 | `scripts/tmux-verify.sh run` のあと `tmux resize-window -x 200 -y 60`、`tmux capture-pane -p` |
| 終了判定の材料 | pane 内のモデルは `auto` で normal モデル未設定。送信が起きると必ず `Error: spirits/auto has no normal model: set models.normal, or defaultProvider and defaultModel in settings` が出る。API key は pane に渡さないので provider 呼び出しは発生せず、このエラー行を「送信された」証拠として使う |

tmux の pane は tmux サーバの環境と作業ディレクトリを継承する。なので隔離は pane が実行するコマンドの
中で行った(tmux サーバの環境に残る `PI_*` / `SPIRITS_*` と API key は `-u` で落としている)。
第 2 節以降の手順には、その pane が実際に実行した起動コマンドを全文で載せる。

### 1.1 起動経路の検査(全手順共通)

同じ起動コマンドで立ち上げた pane のプロセスツリー(2026-12-05、session `ccH-2927a8db`、
`/proc/<pid>/cmdline` をそのまま繋いだもの):

```
149726  /tmp/spirits-verify-completion/.spirits/bin/spirits
  149765  /tmp/spirits-verify-completion/.spirits/managed-pi/current/pi/pi -e /tmp/spirits-verify-completion/.spirits/managed-pi/current/spirits-extension.js
```

`/proc/149765/environ` の `PI_*` / `SPIRITS_*` / `HOME`:

```
HOME=/tmp/spirits-verify-completion
PI_PACKAGE_DIR=/tmp/spirits-verify-completion/.spirits/managed-pi/current/pi
SPIRITS_CODING_AGENT_DIR=/tmp/spirits-verify-completion/.spirits/agent
SPIRITS_VERIFY_SESSION=ccH-2927a8db
SPIRITS_VERIFY_TMPDIR=/tmp/spirits-verify.9ssVV9
```

読み方: pane の先頭プロセスは **launcher バイナリそのもの**(`/tmp/spirits-verify-completion/.spirits/bin/spirits`)
で、`-e` は launcher が既定ルートとして組み立てた子プロセスの引数にのみ現れる。
`PI_PACKAGE_DIR` と `SPIRITS_CODING_AGENT_DIR` も launcher が `/tmp/spirits-verify-completion` の中に作ったパスであり、
`SPIRITS_VERIFY_*` は `scripts/tmux-verify.sh` が追記したもの。pane の先頭に managed pi の
`pi` を直接置いた手順は無い。この検査(`ccH-2927a8db`)を起動したコマンド全文:

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccH -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 1.2 旧 `tmux-verify.log`(`-e` 直接起動)の確認項目のやり直し対応

| 旧 log の項目(経路: `~/.spirits/managed-pi/current/pi/pi -e /tmp/cc-dist/spirits-managed-pi-extension.js`) | launcher 経由でやり直した場所 |
| --- | --- |
| 3 件で `%` だけの一覧が開く | 2.1 |
| 絞り込みが打ち進めに従う / Enter で送信されない | 2.2 |
| 選んだ語だけが置き換わる(`abc %fix`) | 2.11 |
| 1 件で閉じた状態の Tab が直接挿入する | 4 |
| 0 件では一覧が出ず `@` が動く | 3.1・3.2 |
| `/opsx-apply %` で一覧が出る / Enter で確定できる | 2.10・2.13 |
| `100%`・`変更%` は印にならず `変更 %`・`変更（%` は印になる | 2.9 |
| 一覧を開いたまま `End` → Enter で入力が変わらない | 2.12 |
| 一覧を開いたまま矢印で語の外へ出すと一覧が閉じ、そのあとの Enter は送信になる | 2.3・2.4 |
| Pi 既定の `/` と `@` を壊さない | 2.7(`@%notes`)・2.8(`@"…`)・3.2(`@no`) |

## 2. 手順と結果(`three`: change 3 件 + 途中で `late-change` を追加)

### 2.1 `%` だけで 3 件出る(A) — 期待どおり

```
入力: %
────────
→ add-dark-mode
  fix-timeout
  rename-store
```

起動コマンド全文(session `ccD-cf4076ca`。pane の先頭プロセスは launcher 本体):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.2 `%dark` を Enter で確定する(B) — 期待どおり(挿入され、送信されない)

```
入力: %dark      → 一覧: → add-dark-mode
Enter 後: 入力欄は `add-dark-mode`。チャットへの送信は起きていない(エラーも出ない)
```

Tab でも同じ(`%dark` → Tab → 入力欄 `add-dark-mode`、送信なし)。

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.3 語の外へ打ち進めてから Enter(C) — 一覧が閉じ、Enter は送信になる

```
入力: %fix                 → 一覧: → fix-timeout
スペース 1 つ            → 一覧が消える(`%fix` のみ)
Enter                    → チャットに ` %fix` が送信され、上のエラーが出る
```

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.4 矢印キーで語の外へ出したとき(C-2) — 一覧が閉じて Enter は送信になる

矢印キーは一覧が開いている間だけ補完を再要求する(`editor.js:1649-1651`
`if (this.autocompleteState) this.updateAutocomplete()`)。語の外に出た再要求は wrapper が 1 件も出さないので
(`Decision 9`)、一覧は閉じる。

```
(H2)入力: %fix              → 一覧: → fix-timeout
  ← を 4 回(`%` の直前まで語の外へ) → 一覧が消える
  Enter                            → `%fix` がそのまま送信され、上のエラーが出る
```

右矢印を含む手順(d-verify2 W-2 で置き換え): 旧 H1 は `%fix.` の時点で一覧が閉じていたため、
開いた一覧からの離脱ではなかった。新しい手順は空白を先に置き、`%fix` で一覧を開いてから Right で離脱し、
Right の前後の一覧の状態を記録する:

```
(H1)入力: ` `（空白を先に） → Home → `%fix`   → 一覧: → fix-timeout（開いている）
  → 1 回                            → 一覧が消える（閉じた）
  Enter                             → `%fix` がそのまま送信される（1 回送信、挿入なし）
```

Right の前後の一覧の状態: 前=**開いている**(`→ fix-timeout` 表示)、後=**閉じた**(一覧が消え、
入力欄は `%fix`)。Enter は送信になる(エラー行が送信の証拠)。旧「`%fix` の後ろに空白」の打鍵順が
作れないのは空白を打った要求で一覧が先に閉じるため(2.3)で、空白を先に置くことでこれを避ける。
実機記録の全文は §5 を参照。

`End`・`Home`・単語移動は一覧を再検査しない(`editor.js:1240-1245`、`1361-1369`)。この経路では
一覧が stale のまま残り、Enter は Pi 本体側で `cancelAutocomplete()` を呼んで打ち切られる
(`editor.js:634-653`。同じ Enter で送信になるのは `/` のコマンド名メニューだけ):

```
入力: %fix              → 一覧: → fix-timeout
  Home                    → 一覧は表示中のまま(`→ fix-timeout`)、キャレットは行頭
  Enter                    → 一覧は消える。入力欄は `%fix` のまま(挿入なし・送信なし)
  Enter 2 回目              → チャットに `%fix` が送信される
```

`tasks.md` 4.9 に書いた「`%fix` の後ろにスペースがある状態で一覧を開く → `Right` → `Enter`」の打鍵順は
Pi の editor では作れない。スペースを打った要求で一覧はすでに閉じ(2.3)、閉じた一覧は矢印では
再要求されないためだ(`editor.js:1649` は一覧が開いているときだけ)。新しい H1 は空白を先に置く
(空白 → Home → `%fix` で一覧を開く → Right で離脱)ことでこれを読み、開いた一覧からの右矢印の
離脱を実測した。(H2) は左矢印の結果で、結末はどちらも「語の外では一覧が閉じ、Enter は送信になる」
で一致する。いずれの手順でも本文の誤った書き換えは起きていない。

上の `Home` の手順の起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

H2・H1 の起動コマンド全文(session `ccG-ae3f8bc7`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccG -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.5 同じつづりの 2 つ目の `%` 語(C-3) — 書き換えは起きない

```
入力: %fix %fix            → 2 つ目の語で一覧: → fix-timeout
Home(1 つ目の語の先頭へ) → 一覧は表示中
Enter                       → 入力欄は `%fix %fix` のまま(挿入なし)
Enter 2 回目                → `%fix %fix` がそのまま送信される
```

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.6 `%` を打ち直したときの再取得(C-1) — 新しい候補が出る

```
入力: %fix                 → 一覧: → fix-timeout
全削除(C-a C-k)
fixture へ `openspec/changes/late-change/proposal.md` を追加
入力: %                    → 一覧: → late-change / add-dark-mode / fix-timeout / rename-store
```

保持していた `%fix` の結果は再利用されず、`openspec list --json` が呼び直されている。

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.7 候補が 0 件の `%` 語(S-2) — ファイル補完に切り替えない

`three` には `%notes-start.ts` がある:

```
入力: %notes               → 一覧は出ない
Tab                        → 入力欄は `%notes` のまま(`%notes-start.ts` は挿入されない)
```

`@` 経由ではファイル候補が出る(`@%notes` → `→ %notes-start.ts`)。`@` の直後の `%` は対象外という
spec の境界どおり。

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.8 閉じていない `@"` 引用(C-4) — 元の provider がそのまま効く

```
入力: @"/tmp/spirits-completion-fixture/three/%notes
                     → 一覧: → %notes-start.ts   /tmp/spirits-completion-fixture/three/%notes-start.ts
Tab → 入力欄は @"/tmp/spirits-completion-fixture/three/%notes-start.ts"
```

引用の中では `openspec` は起動せず、change 名も挿入されない。`@"/` だけの場合も
`dev/ etc/ lib/ mnt/ …` のルート候補が出る(= 補完は Pi のもの)。

起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.9 印にならない位置(R6) — 一覧は開かない

```
`100%`   → 一覧なし            (session ccD)
`変更%`  → 一覧なし            (session ccD)
`変更 %` → 一覧が出る(3 件)   (session ccG)
`変更（%` → 一覧が出る(3 件)   (session ccG)
```

`100%` と `変更%` の起動コマンド全文(session `ccD-cf4076ca`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccD -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

`変更 %` と `変更（%` の起動コマンド全文(session `ccG-ae3f8bc7`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccG -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.10 コマンドの引数として一覧が開く(G1)

```
入力: /opsx-apply %        → 一覧: → late-change / add-dark-mode / fix-timeout / rename-store
```

起動コマンド全文(session `ccG-ae3f8bc7`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccG -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.11 選んだ語だけが置き換わり、前置きの文は残る(M1)

```
入力: abc %fix             → 一覧: → fix-timeout
Enter                      → 入力欄は `abc fix-timeout`(`abc ` はそのまま。送信なし)
```

起動コマンド全文(session `ccJ-1ec9b405`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccJ -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.12 一覧を開いたまま `End` → Enter で入力は変わらない(M2)

語の後ろに文字がある形(`%fixを適用して`)で、キャレットを `%fix` の直後に置いて一覧を開き、
`End` で語の外(行末)へ動かす。`End` は再検査しないので一覧は残り、Enter は Pi 側で打ち切られる。

```
入力: を適用して → Home → `%fix`     → 一覧: → fix-timeout(キャレットは `%fix` の直後)
End                                   → 一覧は表示中のまま(`→ fix-timeout`)
Enter                                 → 一覧は消える。入力欄は `%fixを適用して` のまま(挿入なし・送信なし)
Enter 2 回目                           → 入力欄が空になり、送信された(`Error: spirits/auto has no normal model …`)
```

起動コマンド全文(session `ccJ-1ec9b405`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccJ -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 2.13 コマンド行では引数だけが置き換わり、送信されない(M3)

```
入力: /opsx-apply %dark    → 一覧: → add-dark-mode
Enter                      → 入力欄は `/opsx-apply add-dark-mode`(送信なし)
```

起動コマンド全文(session `ccJ-1ec9b405`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccJ -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

## 3. 手順と結果(`empty`: change 0 件)

### 3.1 一覧が出なくても入力は壊れない(E1)

```
入力: %                    → 一覧は出ない
`fix please` を続けて打つ  → 入力欄は `%fix please`
Enter                      → 送信される(`Error: spirits/auto has no normal model …`)
```

起動コマンド全文(session `ccE-c4c2a37e`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccE -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/empty && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 3.2 `@` の補完は従来どおり(M4a)

```
入力: @no                  → 一覧: → notes.ts   notes.ts
```

起動コマンド全文(session `ccK-17c4116f`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccK -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/empty && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

### 3.3 0 件のとき `%` で一覧も通知も出ない(M4b)

```
入力: 変更 %               → 一覧なし・通知なし
```

3.3 の起動コマンド全文(session `ccK-17c4116f`。3.2 と同じ session):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccK -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/empty && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

## 4. 手順と結果(`one`: change 1 件)

```
入力: %                    → 一覧: → solo-change
Escape                   → 一覧が閉じる(入力欄は `%`)
Tab                      → 入力欄は `solo-change`(送信なし)
```

閉じた状態の Tab が 1 件を直接挿入する。`force` の要求では必ず取り直すため、閉じたあとに
change が増えていても古い 1 件を挿入しない。

起動コマンド全文(session `ccF-0eff5224`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccF -- env -u PI_CODING_AGENT -u PI_PACKAGE_DIR -u PI_SKIP_VERSION_CHECK -u PI_TELEMETRY -u PI_TUI_ESC_TIMEOUT -u SPIRITS_CODING_AGENT_DIR -u SPIRITS_TSREPL_CHILD_ENTRY -u SPIRITS_TSREPL_CHILD_PROTOCOL -u SPIRITS_TSREPL_SYNC_REQUEST_FD -u SPIRITS_TSREPL_SYNC_RESPONSE_FD -u SPIRITS_TSREPL_WATCHDOG_FD -u CHARMHYPER_API_KEY -u FIREWORKS_API_KEY -u GITHUB_TOKEN -u HF_API_KEY -u HF_TOKEN -u LLAMA_CPP_API_KEY -u LONGCAT_API_KEY -u OPENCODE_API_KEY -u OPENROUTER_API_KEY -u TAVILY_API_KEY HOME=/tmp/spirits-verify-completion sh -c 'cd /tmp/spirits-completion-fixture/one && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

## 5. d-verify2 対応の実機確認(2026-12-05)

d-verify2 への対応(C-1〜C-4、W-2)の launcher バイナリ経由の実機確認。隔離 HOME
`/tmp/spirits-verify-completion` と fixture `/tmp/spirits-completion-fixture/three` を再利用した。
bundle は今回の対応で新しく作り、手動コピーではなくインストーラを静的サーバ経由で
再インストールして入れた(手動コピーだと launcher の三重照合に引っかかるため)。

| もの | 値 |
| --- | --- |
| bundle | `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-verify --out /tmp/cc-dist3` → `spirits-managed-pi-extension.js` sha256 `4a3e6cb8bdf3f26021a47b97556669820ed13d5bc2d5f44aba649125c58fa741` |
| インストール | `HOME=/tmp/spirits-verify-completion VERSION=0.0.0-verify SPIRITS_API_BASE_URL=http://127.0.0.1:8731 SPIRITS_RELEASE_BASE_URL=http://127.0.0.1:8731 sh scripts/install.sh`(静的サーバ `bun /tmp/cc-static.ts 8731 /tmp/cc-release` が新 bundle と build 生成の manifest を配信) |
| checksum 整合 | `installed.json` の `extensionSha256`、`manifest.json` の `extension.artifact.sha256`、ディスク上の `spirits-extension.js` の sha256 がすべて `4a3e6cb8…` に一致(launcher の `verifyManagedSet` は三重一致を要求する) |
| launcher | `dist/spirits-linux-x64` は不変(この対応は拡張 bundle のみ)。pane 先頭バイナリの sha256 は `3558cf83…`(§1 と同じ) |
| fixture | `three`(add-dark-mode、fix-timeout、late-change、rename-store + `%notes-start.ts` + `openspec/`) |

### 5.1 起動経路の検査

session `ccRe2-9b1e17cf` の pane 先頭は launcher 本体で、子プロセスは launcher が組み立てた managed pi:

```
249394  /tmp/spirits-verify-completion/.spirits/bin/spirits
 249436  /tmp/spirits-verify-completion/.spirits/managed-pi/current/pi/pi -e /tmp/spirits-verify-completion/.spirits/managed-pi/current/spirits-extension.js
```

子の `HOME` / `PI_PACKAGE_DIR` / `SPIRITS_CODING_AGENT_DIR` はすべて `/tmp/spirits-verify-completion` 配下。
起動時に「% completion could not read…」通知は出ない(拡張は正常読み込み)。

起動コマンド全文(session `ccRe2-9b1e17cf`):

```bash
bash /home/betiz/projects/spirits/scripts/test-clean-env.sh -- /home/betiz/projects/spirits/scripts/tmux-verify.sh run --session ccRe2 -- env -u CHARMHYPER_API_KEY -u GITHUB_TOKEN -u OPENROUTER_API_KEY HOME=/tmp/spirits-verify-completion PATH=/home/betiz/.bun/bin:/home/betiz/.nvm/versions/node/v24.17.0/bin:/home/betiz/.local/bin:/usr/local/bin:/usr/bin:/bin sh -c 'cd /tmp/spirits-completion-fixture/three && exec /tmp/spirits-verify-completion/.spirits/bin/spirits'
```

(注: PATH に `node` のディレクトリが必要。`openspec` の shebang は node で、無いと CLI が起動できず失敗通知が出る。上の PATH は node のディレクトリを含む。)

### 5.2 `%` を打ってから一覧が出るまでの遅れ

空の入力欄で `%` を打ってから候補一覧が描画されるまでの時間(5 回、capture-pane を 40ms 間隔でポーリング):

| 回 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| ms | 199 | 194 | 192 | 192 | 192 |

おおよそ 0.19 秒(fixture 規模、change 4 件)。これが要求ごとの取得(design Decision 5)の体感の遅れである。

### 5.3 C-1 打ち直すと、その時点の取得した一覧が出る

```
入力 %fix                 → 一覧: → fix-timeout(1 件)
Escape、C-u(全削除)
(bash) mkdir openspec/changes/fix-new   → 新しい change を追加
速く %fix を打ち直す(4 文字を連続送、デバウンスで 1 要求)
                          → 一覧: → fix-new、fix-timeout(2 件)
```

`fix-new` は初回表示には無く、打ち直しで現れる。旧バースト再利用なら初回の取得を再利用して
`fix-timeout` だけだった。(計測後 `fix-new` を削除し fixture を復元した。)

### 5.4 C-2 Esc で閉じたあとの `/` と `@` は閉じに呑まれない

```
入力 %                    → 一覧: → late-change / add-dark-mode / fix-timeout / rename-store
Escape、C-u
入力 /                    → Pi のコマンド一覧が出る(settings / model / tree / thinking …)
Escape、C-u
入力 @                    → Pi のファイル一覧が出る(openspec/ / %notes-start.ts / changes/ / project.md …)
```

Esc 後も閉じる印は残るが、`/`・`@` の要求のキャレットは行頭でも区切り(空白・全角句読点)の直後でも
無いので、Decision 9 の閉じる条件を満たさず閉じずに Pi へ渡る。change 一覧は読まない(`openspec` は起動しない)。

### 5.5 C-3 引用付き添付へ移動した後の確定は添付を書き換えない

```
入力  @"my folder %fix    → (引用内は Pi へ委譲、change 一覧は出ない)
Home、%fix を入力         → 一覧: → fix-timeout(最初の %fix)
End                        → キャレットは行末(引用内の 2 つ目 %fix)、一覧は表示中のまま
Tab                        → 入力欄は変わらない: %fix @"my folder %fix
```

確定候補は wrapper 自身の物で、候補を出した位置(最初の `%fix`)の行・列とキャレットの位置(引用内の
2 つ目 `%fix`)が一致しないため、置換も base への委譲も起かない。

### 5.6 C-4 手動 Tab で開いた一覧は語の外へ出すとファイル一覧に切り替わる(受け入れた例外)

```
入力 ` `(空白を先に)、Home、%   → 一覧: → change 名
Escape、Tab                        → 一覧が再び開く(force 状態、4 件)
Right                              → 一覧が Pi のファイル一覧へ切り替わる: → openspec/ / %notes-start.ts
Enter                              → 入力欄に % openspec/ が挿入される(送信されない)
```

Pi は Tab で開いた一覧の更新のたびに `force` を渡すため(editor.js:2057)、`%` 語外の force 要求は
常に base へ渡り、語の外へ出るとファイル一覧に切り替わって、そのあとの Enter は挿入になる。これが
spec・README・利用者文書に明記した例外である(design Decision 9)。

### 5.7 W-2 一覧を開いたまま Right で閉じ、Enter は 1 回送信

```
入力 ` `(空白を先に)、Home、%fix   → 一覧: → fix-timeout(開いている)
Right                                 → 一覧が消える(閉じた)
Enter                                 → %fix がそのまま送信される(1 回送信、挿入なし)
```

Right の前後の一覧の状態: 前=開いている(`→ fix-timeout`)、後=閉じた。送信はチャットのエラー行
(`Error: …` プロバイダエラー)が証拠。2.4 の新しい H1 手順の実機版である。

### 5.8 中核フローの回帰

```
入力 %dark     → 一覧: → add-dark-mode
Tab             → 入力欄に add-dark-mode が挿入される(送信されない)
```

選んで挿入する基本フローも新 bundle で動く。

### 5.9 片付け

pane は `tmux kill-session -t "=ccRe2-9b1e17cf"` で閉じ、`scripts/tmux-verify.sh check` は `clean`。
静的サーバは停止した。`kill-server` は使っていない。隔離 HOME・fixture・release ディレクトリは
利用者の指示どおり残してある(§7 参照)。

## 6. U-1・U-2(`python3` を起動するシェル suite)

この change は **対象外**である。根拠:

- `git rev-parse --abbrev-ref HEAD` は `main`、`git merge-base HEAD origin/main` は HEAD と同じ
  (作業ツリーの差分がすなわちこの change の差分)。
- `git diff --name-only origin/main` の結果は `README.md`、`docs/spirits-managed-pi.md`、
  `packages/spirits/src/constants.ts`、`packages/spirits/src/index.ts`、
  `packages/spirits/test/extension-degradation.test.ts`、`packages/spirits/test/routing/fake-pi.ts` の 6 ファイル。
  追跡されている新規ファイルは `packages/spirits/src/commands/change-completion.ts` と
  `packages/spirits/test/change-completion.test.ts`、および `openspec/changes/add-change-name-completion/` 配下のみ。
- `git diff --name-only origin/main -- scripts/` と `git status --short -- scripts/` はともに空。
  `scripts/tmux-verify.sh`・`scripts/tmux-verify.test.sh`・`scripts/install.sh`・`scripts/install.test.sh`・
  `scripts/test-clean-env.sh` は**いずれも変更していない**。

したがって 4.10 は次のとおり記録して完了とする。

> 対象外: このスイートが検査するのは検証用スクリプトで、この change は対象のスクリプトを変更していない。
> リポジトリの決まりで `python3` は実行しない。CI での実行が無いことは既存の欠落で、この change の判定には
> 数えない。

参考として CI での実行状況だけ記録する(CI への step 追加は行わない)。

| スイート | このセッション | CI |
| --- | --- | --- |
| `scripts/install.test.sh` | 未実行(対象外) | 実行される。workflow `Spirits CI` / job `check` / step `Test installer`(`.github/workflows/spirits-ci.yml:88`、`sh scripts/install.test.sh`) |
| `scripts/tmux-verify.test.sh` | 未実行(対象外) | 実行されていない(`grep -rn tmux .github/workflows/` は 0 件)。ローカル実行の経路は `bash scripts/tmux-verify.test.sh` または `bash scripts/test-clean-env.sh tmux-verify`(`scripts/test-clean-env.sh:52`)。`openspec/changes/archive/2026-10-13-harden-verification-cleanup/tasks.md` には CI 追加が `[x]` で残っているが現行 workflow にその step は無い |

## 7. 片付け

検証で開いた pane は `tmux kill-session -t "=<session>"` で閉じ、毎回
`scripts/tmux-verify.sh check` が `clean` であることを確認した(`kill-server` は使っていない)。
d-verify2 対応の確認(§5)でも session `ccRe2-9b1e17cf` を `kill-session` で閉じ、`check` は `clean`。
新 bundle のインストールに使った静的サーバ `bun /tmp/cc-static.ts 8731 /tmp/cc-release` は検証後に停止した。
`/tmp/spirits-verify-completion`(隔離したインストール)、`/tmp/spirits-completion-fixture`(fixture)、
`/tmp/cc-release`(フィクスチャ配信用の release ディレクトリ)は利用者の指示により**削除せずに残してある**。
実 `~/.spirits` と実 `HOME` は使っていない。

なお検証の準備中に 1 度、`tmux kill-server` を含むコマンドを実行してしまい、無関係な tmux
セッションを消した(利用者へ報告済み)。それ以降の pane 操作は `kill-session` に限定している。
