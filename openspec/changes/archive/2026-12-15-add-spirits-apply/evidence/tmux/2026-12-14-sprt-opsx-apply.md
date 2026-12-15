# 10.2 実測: 同梱スキル本文の指示を計画本文から隔離した公式ホスト上の観測

日付: 2026-12-14。実 `HOME`・実 `~/.spirits` は不使用。手順は `docs/spirits-host-upgrade.md` の 7 に従う。

## 立てたもの

| 項目 | 値 |
| --- | --- |
| 起動役 | `bun scripts/build-binaries.ts --version 0.0.0-verify` → `dist/spirits-linux-x64` |
| 一式 | `env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/tmp/spirits-102/home SPIRITS_MANAGED_PI_MANIFEST_URL=http://127.0.0.1:<port>/spirits-managed-pi-manifest.json dist/spirits-linux-x64 managed-pi install` → `Installed managed Pi 1.8.0 with spirits extension 0.0.0-verify.` |
| 一式の現版確認 | `… HOME=/tmp/spirits-102/home dist/spirits-linux-x64 -- --version` → `1.8.0` |
| 隔離 HOME | `/tmp/spirits-102/home` (agent dir は `<home>/.spirits/agent`)。`tmux.conf` に `extended-keys on` / `csi-u`、`.config/spirits-verify/config` に `TIMEOUT_SECONDS=900` |
| tmux サーバ | `TMUX_TMPDIR=<home>/tmux`(実 HOME のサーバは触らない)。pane は 200x60 に resize |
| provider | loopback の中継 endpoint(`Bun.serve`)。`<agentDir>/models.json` に `verify-hyper`(`api: openai-completions`、`baseUrl: http://127.0.0.1:<port>/v1`)、`auth.json` と `settings.json`(`defaultProvider`/`defaultModel`)を組で置く |
| 会話 | `/tmp/spirits-102/proj`(openspec ルート)。change は `verify-102`・`verify-103`(2 グループ、タスク 1 件ずつ) |

## 観測(2 run)

| session | 入力 | 結果 |
| --- | --- | --- |
| `a102-ea1962d0` | `/spirits-apply verify-102` | 2 塊が自動で進み `Warning: spirits-apply: every task in this change is complete.` で終わり |
| `a103-1c4aac24` | `/spirits-apply verify-103 各ノートファイルの 1 行目は # note にすること` | 同じく 2 塊。追加指示が両塊に効いた |

- **起動**: ヘッダ art と `spirits v0.0.0-verify`、`[Skills]` 行に `sprt-opsx-apply`(他 4 個とともに)。同梱ツリー `<home>/.spirits/agent/bundled-skills/0.0.0-verify/sprt-opsx-apply/SKILL.md` が実在。
- **(a) 本文節を既知として振る舞う**: chunk 1 の最初のリクエストの system は `<spirits_apply>` 節を含み、中に `### intent.md`・`### proposal.md`・`### specs/scratch-note-files/spec.md`・`## この塊の変数分`・`### <group 見出し>`・タスク行・`### 追加の指示`。スキル本文は user 側の `<skill name="sprt-opsx-apply" location="…/bundled-skills/0.0.0-verify/sprt-opsx-apply/SKILL.md">` の内側に全文。user の残り起動分は change 名 + そのグループの見出しとタスク行だけで、**他のグループの見出しは現れない**。両 run の各 chunk で、モデルは change の文書(intent/proposal/design/specs)を読み直していない(chunk 1 は自分で書いた `notes/one.md` を read、chunk 2 は `tasks.md` を read するのみ)。
- **(b) 検証で確認できた項目だけにチェック**: chunk は書き込み→自分で検証(`read notes/one.md` / `ls notes/ && cat notes/two.md` / `cat notes/three.md`)→`tasks.md` を編集。自分のグループの箱だけが `- [x]` になり、他グループの箱は触っていない(両 run の `tasks.md` 最終状態で各 chunk が 1 個ずつ)。
- **(c) 最後のメッセージの見出し塊と申告行**: 両 run の各 chunk の最終メッセージが `### 決めたこと` / `### design から外れた点` / `### 後の塊が使うインターフェース` / `### 残った課題` の 4 見出しをこの順で書き、中身の無いものは「なし」。終えた run なので申告行は無し(正しい)。
- **区切りと step**: session ファイルの custom entry が各 run で `spirits_clear`, `spirits_step`, `spirits_clear`, `spirits_step` の 4 個 = 塊ごとに境界と step が 1 回。chunk 2 の最初のリクエストは messages が 2 に戻っていて(001–007 → 008–014)、前の塊の会話が次の塊から見えていない。chunk 2 の system には `### 前の塊 1 …` として chunk 1 の要約が載っている。

## 回収

| session | `check` |
| --- | --- |
| `a102-ea1962d0` | `clean`(exit 0) |
| `a103-1c4aac24` | `clean`(exit 0) |

どちらの `run` も、宣言した fixture port(loopback endpoint)が生きている間は `residue … kind=port … reason=listen` を出して 1 で終わった。endpoint を止めたうえで `check` を絞り直すと `clean` / 0。`run` の終了コードそのものは `a102` で取り逃している(`run-exit=` 行を書かない起動だったため)。

## この実測で出た、製品側の cosmetic な所見(機能欠陥ではない)

- 起動文 `/skill:sprt-opsx-apply <change>\n\n## N. …` の `## ` が model に届く前に落ちる(user 側は `1. Third note file`)。塊の同定は最初のタスク行で done しているので動作には影響なし。
- section の「前の塊」見出しが `### 前の塊 1 1. Third note file` になり、番号が 2 度出る(`groupHeading` 自体が既に番号付き)。
- 完了の知らせが `Warning:`  severity で出ている(情報は完了報告)。
