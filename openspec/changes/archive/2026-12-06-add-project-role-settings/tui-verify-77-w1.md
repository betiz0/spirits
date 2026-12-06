# 実機検証の証拠: add-project-role-settings タスク 7.7(d-verify2 W-1)

- 実行日: 2026-12-06(ローカル)/ 2026-12-05T23:45–23:55Z
- ツリー: `160778bb9068384c90ae8a7504a8124457479854` + 本変更の未コミット差分(このセッションの 7.2・7.3・7.8・8.1 修正と badge テストの `readSettings` 接続を含む)。検証はワーカーツリーのまま。
- 検証対象 bundle: `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-verify --out /tmp/spirits-77w1-dist`
  - `spirits-managed-pi-extension.js` sha256 `4e0e1b0eaecd1c2007a8ab7978145923f45440d004c7123b680ba4cbeee59e7b`
- 起動方法: 公式 Pi 1.6.0 の固定 host バイナリ(`~/.spirits/managed-pi/current/pi/pi`)を直接起動し、bundle と compat runner の faux provider 拡張を `-e` で渡す(tui-verify-77.md と同じ方式。launcher は経由しないため host の agent dir は `$HOME/.pi/agent`)。
- 分離: `HOME=/tmp/spirits-77w1-home`、作業ディレクトリ `/tmp/spirits-77w1/work-a`(run A)と `/tmp/spirits-77w1/work-b`(run B)。pane コマンドは `env -i` で環境を再構成。`bash scripts/test-clean-env.sh` 経由で `scripts/tmux-verify.sh run` を使用。
- faux provider: `scripts/managed-pi-compat/fake-provider.ts` の `startFakeProvider`(ローカル SSE エンドポイント。受領リクエストの `model` を JSONL に記録するドライバ `/tmp/spirits-77w1/provider.ts` 経由で外部証拠化)。`custom-provider.ts` 拡張が `compat-fake`(fake-model / fake-strong / fake-small)を登録。
- tmux セッション: run A `role77w1a-fab518f1`、run B `role77w1b-9cf84790`。両 run 後 `scripts/tmux-verify.sh check` → **clean**(residue なし)。

## 観察 1: 選択による承認 → 配送(run A、`/tmp/spirits-77w1/work-a`)

**一覧(`/spirits-role` の panel)はこの run で一度も開いていない。承認は `/model` の選択だけが担った。**

1. 起動: `(compat-fake) fake-model` 選択、badge `[off]`(振り分け無効)。
2. `/spirits-role strong model compat-fake/fake-strong` → プロジェクトファイル作成(未承認)。
3. `/spirits-role strong` → ロック strong(ファイルに `models.role` 追記、reload)。
4. `/spirits-role status`:

   ```
   routing: off (compat-fake/fake-model is selected)
   lock: strong
   write target: project (/tmp/spirits-77w1/work-a/.spirits/settings.json)
   project settings: unapproved
   step: none
   last request: none since the last reload
   normal: unresolved (nothing resolves normal: no usable target, default model, or successful response)
   strong: unset (models.strong is not set)
   to enable: select spirits/auto with /model to put this to work
   ```

   → 未承認のあいだプロジェクトの strong は解決に参加しない。
5. `/model` で `auto [spirits]` を選択(Down×3 + Enter)→ badge **`[strong medium] fake-strong`**(承認時点の新解決、C-4 の描画順)。
6. 承認記録の外部観測(`$HOME/.pi/agent/role-approvals.json`):

   ```json
   { "/tmp/spirits-77w1/work-a": "8c094bb0ab4d4093b838d5b5d451896dfeaf3337639fa4bc219452e502996791" }
   ```

   → 素のハッシュ(承認)。選択による承認の記録。
7. プロンプト `hi` → **faux provider が `model: "fake-strong"` を受信**。
8. `/spirits-role status`:

   ```
   routing: on (spirits/auto is selected)
   lock: strong
   write target: project (/tmp/spirits-77w1/work-a/.spirits/settings.json)
   project settings: approved
   step: none
   last request: strong on compat-fake/fake-strong at medium
   normal: compat-fake/fake-strong (the last successful response)
   strong: compat-fake/fake-strong (project models.strong)
   ```

→ **選択による承認 → 配送**: 未承認から `/model` の選択だけで承認記録と配送が変わった。strong の初回配送は選択による承認に起因し、run 中に一覧での再承認は行っていない。

## 観察 2: 一覧の承認 → 切り替え → 配送(run B、`/tmp/spirits-77w1/work-b`)

1. 起動(プロジェクトファイルなし): badge `[off]`。
2. `/model` で `auto [spirits]` を選択 → **absent センチネルの承認**。記録: `{work-a: <run A のハッシュ>, work-b: "absent"}`(cwd 別分離の実機観測)。status: `project settings: approved`、badge `[!]`(解決対象なし)。
3. 外部プロセスからプロジェクトファイルを書き込み(命令が書き出すのと同じバイト列: `JSON.stringify({models:{strong:"compat-fake/fake-strong",role:"strong"}}, null, 2)`、sha256 `8c094bb0...`)→ status: `project settings: expired (the file changed since it was approved)`、記録 `{work-b: {"expired": "absent"}}`(観測された失効の永続化)。
4. `/spirits-role` の一覧を開く(失効表示の下に `role lock normal` などの行)→ **Esc で閉じる(承認)** → 記録 `{work-b: "8c094bb0ab4d4093b838d5b5d451896dfeaf3337639fa4bc219452e502996791"}`(素のハッシュ)。status: `project settings: approved`、`strong: compat-fake/fake-strong (project models.strong)`。
5. 切り替え: `/spirits-role strong` →
   - ファイル sha256 は書き込みの前後で**一致**(`8c094bb0...`、ロック書き込みはバイト同一)。
   - 承認記録は素のハッシュのまま(**失効していない**)。
   - status: `lock: strong`、`project settings: approved`、`strong: compat-fake/fake-strong (project models.strong)`。badge `[strong medium] fake-strong`。
6. プロンプト `hi` → **faux provider が `model: "fake-strong"` を受信**。
7. 最終 status: `last request: strong on compat-fake/fake-strong at medium`、`project settings: approved`。

→ **一覧の承認 → 切り替え → 配送**: 一覧を閉じて承認した後、切り替え(ロック strong、バイト同一の書き込み)で承認は失効せず、配送は切り替え後の strong の対象に従った。承認から配送のまでに行う再承認(一覧を閉じる操作も `/model` 選択も)はなし。

## faux provider の受信記録(両 run 分)

```json
{"model":"fake-strong","url":"http://127.0.0.1:44149/v1/chat/completions","wall":"2026-12-05T23:50:15.066Z"}
{"model":"fake-strong","url":"http://127.0.0.1:41809/v1/chat/completions","wall":"2026-12-05T23:52:41.660Z"}
```

1 行目 = run A の観察 1 ステップ 7(選択による承認後の配送)、2 行目 = run B の観察 2 ステップ 6(一覧の承認 → 切り替え後の配送)。

## 備考

- `verification report saving is unavailable in this runtime` の警告は旧 bundle でも再現する既存事象(tui-verify-77.md と同じ、回帰ではない)。
- capture-pane の画面は stale になりうるため、成否は画面ではなく外部証拠(status 出力、承認記録の内容、プロジェクトファイルの sha256、provider JSONL)で判定した。
- 検証中に前セッションの leftover provider プロセス(`/tmp/spirits-77-provider.ts`)を発見し停止した。本 run の証拠には関与しない。
- run A の承認ハッシュと run B のファイル sha256 が同一値なのは、両者が同じ内容・同じ書式(命令の書き出しとバイト一致)のファイルだから。承認記録は cwd キーごとに分離されている(観察 2 ステップ 2)。