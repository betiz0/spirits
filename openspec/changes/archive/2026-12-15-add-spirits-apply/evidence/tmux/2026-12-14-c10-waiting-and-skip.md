# 10.2 追補: 待機・手動チェック・自動進行の 3 分岐を公式ホスト上で観測 (C-10)

日付: 2026-12-14。`evidence/tmux/2026-12-14-sprt-opsx-apply.md` と同じ隔離手順。実 `HOME`・実 `~/.spirits` は不使用。d-verify3 の C-10 が求めた「検証できないタスクが残る塊」の観測で、(a) 検証不能が残って待つ分岐、(b) 全部検証できて自動で次へ進む分岐、(c) 人が既に付けたチェックのグループを飛ばす分岐を 1 回ずつ通す。

## 立てたもの

| 項目 | 値 |
| --- | --- |
| 起動役 | `bun scripts/build-binaries.ts --version 0.0.0-c10` → `dist/spirits-linux-x64` |
| 一式 | `env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/tmp/apply102/home SPIRITS_MANAGED_PI_MANIFEST_URL=http://127.0.0.1:18099/spirits-managed-pi-manifest.json dist/spirits-linux-x64 managed-pi install` → `Installed managed Pi 1.8.0 with spirits extension 0.0.0-c10.` |
| 一式の現版確認 | 同じ env で `-- --version` → `1.8.0`。bundle sha `d6f6e5ea1fb662704bf5b82d0e1c812a0e5bf1a5842290eaabc05bd59895c3cf` |
| 隔離 HOME | `/tmp/apply102/home` (agent dir `<home>/.spirits/agent`、`models.json`/`auth.json`/`settings.json`) |
| tmux サーバ | `TMUX_TMPDIR=/tmp/apply102/tmux`。pane は 200x60 に resize |
| provider | loopback の中継 endpoint (`bun /tmp/apply102/serve.ts`、port 18099)。`/v1/chat/completions` は実 local endpoint へ中継し、本文を 1 リクエスト 1 ファイル (`/tmp/apply102/requests/bodies`、31 個) に保存 |
| 会話 | `/tmp/apply102/proj`(`openspec init --tools none`)。change は `c10-waiting`(検証不能タスク 1 件を含む 2 グループ)、`c10e-progress`(検証できる 2 グループ)、`c10f-skip`(1 群目は人が `- [x]` 済み) |
| runner | `scripts/tmux-verify.sh run` を `HOME`/`XDG_CONFIG_HOME`/`SPIRITS_VERIFY_STATE_DIR` を隔離して起動 (pane 側だけでは `TIMEOUT_SECONDS=900` が runner に効かない — 所見参照) |

## 観測

| session | 入力 | 結果 |
| --- | --- | --- |
| `c10d-618d75e3` | `/spirits-apply c10-waiting` | 1 群目の塊が `1.1` だけ `- [x]` にして `1.2 停止 <理由>` を書き、`Warning: spirits-apply: 1. 検証できる物とできない物 left unfinished tasks and is waiting for you (1.2 停止)` で**止まる**(次塊を出さない) |
| `c10e-4fd4b00c` | `/spirits-apply c10e-progress` | 1 群目の塊 → (入力なしで) 2 群目の塊が自動起動 → `Warning: spirits-apply: every task in this change is complete.` で終わり、それ以上 run を起こさない |
| `c10f-0eb9939f` | `/spirits-apply c10f-skip` | 人が `- [x]` 済みの 1 群目を飛ばして 2 群目の塊だけを起動。ログの line は group `2` の 1 行だけ |

### 分岐ごとに残ったもの

- **待機 (c10d)**: 塊の最終メッセージが `### 決めたこと` / `### design から外れた点` / `### 後の塊が使うインターフェース` / `### 残った課題` の順で、残った課題に `1.2 停止 この環境では note の色が良く見えるかを人が目視で確認できず、検証の根拠を作れない`。ログ line 1 は `doneInChunk:["1.1"]`、`blocked:[{label:"1.2",kind:"理由",…}]`、`open:["1.2"]`(= S-1/S-2/C-4 の待機 line)。2 群目 `2. 締め` は起動しない。
- **待機中の会話が adopted される**: 同じ session で prose を打つと、その run の system に `<spirits_apply>` 節(**`### 前の塊 1 1. 検証できる物とできない物`** として chunk 1 の要約を含む)が載り、settle で**同じグループの line がもう 1 行**追記された(`doneInChunk:[]`、`summary` は空文字、`blocked` にその回の申告文)。spec「会話で解決した塊も行として残る」の待機継続側が見えている。ただし片付かない prose でも line が増える(所見 1)。
- **自動進行 (c10e)**: chunk 2 の system は 1,042 B で、固定分(intent → proposal → design → specs)→ `## この塊の変数分`(`### 2. 次の作業` とそのタスク行)→ `### 前の塊 1 …` の順。ログは group 1・group 2 の 2 行。完了後に追加の run は無い。
- **手動チェックのグループを飛ばす (c10f)**: 塊は 2 群目だけ。chunk は `notes/c10f.md` を作って `cat notes/c10f.md` と `ls notes` で検証し、自分の箱だけを `- [x]` にした(1 群目の行は context として見えるだけで編集なし)。最終メッセージは `### design から外れた点` に `design.md は「新規ファイルは作らない」` を挙げ、C-10 が欲しがった「検証できない／外れた」申告の実物が出た。
- **区切りと step**: 3 session とも custom entry は `spirits_clear` → `spirits_step`(`step:"opsx-apply"` と `runId`)の対で、塊ごとに 1 対。c10d では adopted された prose の前に `step:null`(同じ `runId`)が 1 個。**他の step の run には節が入らない**ことは起動ログと session ファイルの一致で確認(c10f で起きた別 entry は `spirits_guard`(`category:["S1"], mode:"enforce", blocked:true``)で、块の実行とは無関係な pane 内の shell ガード)。

## 回収

| session | `check` | run レコード |
| --- | --- | --- |
| `c10d-618d75e3` | `clean`(exit 0) | `STATUS=clean PHASE=done TIMEOUT_SECONDS=180`(`timeout-stage1` → stage2 で kill、残留なし) |
| `c10e-4fd4b00c` | `clean`(exit 0) | `STATUS=clean PHASE=done TIMEOUT_SECONDS=900` |
| `c10f-0eb9939f` | `clean`(exit 0) | `STATUS=clean PHASE=done TIMEOUT_SECONDS=900` |

中継 endpoint は回収後に止めてから `check` を絞り直した(`bun /tmp/apply102/serve.ts` は pgrep で不在確認)。`run` の終了コードは背景起動に `echo run-exit=$?` を仕込まなかったため書いていない(手順どおり仕込めば `evidence/tmux/<session>.exit` が入る)。

## この実測で出た所見(機能欠陥として扱ったもの / 手続きメモ)

1. **待機中は成果の無い会話でも同じグループの line が追記される** (c10d line 2、`doneInChunk:[]`・`summary` の 4 項目が空文字)。会話が 1 ラウンド増えるごとに同じ見出しの行が増え得る。spec は「片付いた run の行が残る」としか書いておらず、上書きも抑止も上限も無い。判定には含めない(C-4 の「古い line を残す」挙動の帰結)。
2. **「前の塊」見出しの番号重複**(`### 前の塊 1 1. …`)は前回の観測と同じ cosmetic。
3. **runner の `TIMEOUT_SECONDS` は runner 側 process の env/config で読む**。pane コマンド内の `export` では効かず、c10d は既定 180s で stage-1 timeout になった(runner が起こした tmux server ごと kill され、`check` は `clean`)。長い塊の実測では `run` を起動するシェル側で `HOME`/`XDG_CONFIG_HOME` を隔離 dir にしておくこと。
