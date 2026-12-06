# 実機検証の証拠: add-project-role-settings タスク 7.7（6.3 の再実行）

- 実行日: 2026-12-05（UTC 15:14–15:21 頃）
- ツリー: `160778bb9068384c90ae8a7504a8124457479854` + 本変更の未コミット差分（`git status --short` 38 ファイル）。検証はワーカーツリーのまま。
- 検証対象 bundle: `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-verify --out /tmp/spirits-77-dist`
  - `spirits-managed-pi-extension.js` sha256 `2725177489a575b7256d06e267d8ecdc3a05287d669512ff2e49ab2fda6e5999`
- 起動方法: 公式 Pi 1.6.0 の固定 host バイナリ（`~/.spirits/managed-pi/current/pi/pi`）を直接起動し、bundle と compat runner の faux provider 拡張を `-e` で渡す。launcher（overlay の identity）は経由しないため、host の agent dir は `$HOME/.pi/agent` になる（bundle の挙動には影響しない: 承認記録・ユーザー設定・プロジェクト設定のいずれも隔離 `HOME` 内）。
- 分離: `HOME=/tmp/spirits-77-home`、作業ディレクトリ `/tmp/spirits-77-work`、pane コマンドは `env -i` で環境を再構成（`PI_*` / `SPIRITS_*` の継承なし）。`scripts/test-clean-env.sh` 経由で `scripts/tmux-verify.sh run` を使用。
- faux provider: `scripts/managed-pi-compat/fake-provider.ts` の `startFakeProvider`（ローカル SSE エンドポイント、受領リクエストの `model` を JSONL に記録）。`custom-provider.ts` 拡張が `compat-fake`（fake-model / fake-strong / fake-small）を登録。
- pane コマンド（run 1 / run 2 共通）:

  ```
  env -i HOME=/tmp/spirits-77-home TERM=xterm-256color PATH=/usr/bin:/bin PI_SKIP_VERSION_CHECK=1 \
    MANAGED_PI_COMPAT_FAKE_PROVIDER_URL=http://127.0.0.1:43985 \
    sh -c 'cd /tmp/spirits-77-work && exec <host-pi> -e <bundle.js> -e custom-provider.ts --model compat-fake/fake-model'
  ```

- tmux セッション: run 1 `role77-0075cad6`、run 2 `role77-b6d03572`。両方とも `scripts/tmux-verify.sh check` → **clean**（residue なし）。

## 操作と観測（run 1）

1. 起動直後: `(compat-fake) fake-model` 選択、badge `[off]`（振り分け無効）。
2. `/spirits-role normal model compat-fake/fake-model`、`/spirits-role strong model compat-fake/fake-strong`
   → `/tmp/spirits-77-work/.spirits/settings.json` に両キー作成（未承認）。
3. `/spirits-role` で一覧を開く: 末尾の `save to` 行が **project**、ステップ行の説明に "The project settings are not approved, so routing does not read them."。
4. **Esc で閉じる（承認）** → `/spirits-role status`:

   ```
   routing: off (compat-fake/fake-model is selected)
   lock: normal
   write target: project (/tmp/spirits-77-work/.spirits/settings.json)
   project settings: approved
   normal: compat-fake/fake-model (project models.normal)
   strong: compat-fake/fake-strong (project models.strong)
   ```

   → **振り分けが無効（`[off]`）の状態で一覧を閉じると `status` が承認済みを示す**（6.3 の別観測）。
5. `/model` で `auto [spirits]` を選択 → badge `[normal medium] fake-model`（選択時点の解決）。
6. `/spirits-role strong`（ロック。プロジェクトファイルへ `models.role` を書き込み、内容変更で承認が失効）→ badge `[!]`、`status`:

   ```
   project settings: expired (the file changed since it was approved)
   normal: unresolved (...)
   strong: unset (models.strong is not set)
   ```

   承認記録 `$HOME/.pi/agent/role-approvals.json` この時点:

   ```json
   { "/tmp/spirits-77-work": { "expired": "a819f74befcde65026d6894954537cfea5e568e05a5a701c33df67d0de136e8f" } }
   ```

   → 失効マーカーが外部から観測できた（D3/C-3 の機構）。
7. 一覧を開いて閉じる（再承認、編集なし・reload なし）→ **badge が描き直され `[strong medium] fake-strong`**（C-4: reload しない閉じ経路でも承認時点の解決を示す）。
8. プロンプト `hi` → **faux provider が `model: "fake-strong"` を受信**（承認済みプロジェクトの strong 対象へルート）。
9. 外部からプロジェクトファイルを書き換え（`strong` キーを削除、`role`/`normal` は残す）→ プロンプト `again` → strong 失効、normal は「直近の成功レスポンス」の fake-strong で着地（provider `fake-strong`）。badge `[normal medium] fake-strong`（strong 対象が読まれないこと示す）。
10. `/spirits-role global normal model compat-fake/fake-model` → ユーザーファイル `$HOME/.pi/agent/settings.json` に `models.normal` 作成（`global` 語の観測）。プロンプト `third` → **faux provider が `model: "fake-model"` を受信**（プロジェクト失効後の normal がユーザー層から解決）。
11. 一覧を開いて閉じる（再承認）→ `status`: `project settings: approved`、`normal: compat-fake/fake-model (project models.normal)`。

### faux provider の受信記録（run 1 全量）

```json
{"model":"fake-strong","url":"http://127.0.0.1:43985/v1/chat/completions","receivedAtMs":144534,"wall":"2026-12-05T15:18:30.437Z"}
{"model":"fake-strong","url":"http://127.0.0.1:43985/v1/chat/completions","receivedAtMs":158827,"wall":"2026-12-05T15:18:44.762Z"}
{"model":"fake-model","url":"http://127.0.0.1:43985/v1/chat/completions","receivedAtMs":190058,"wall":"2026-12-05T15:19:16.019Z"}
```

1 = ステップ 8（承認済み strong）、2 = ステップ 9（失効後の previous フォールバック）、3 = ステップ 10（ユーザー層）。

## 再起動後の承認引き継ぎ（run 2）

同一 `HOME`・同一 cwd で新規プロセスを起動（`--model compat-fake/fake-model`）し、`/spirits-role status`:

```
routing: off (compat-fake/fake-model is selected)
lock: strong
write target: project (/tmp/spirits-77-work/.spirits/settings.json)
project settings: approved
normal: compat-fake/fake-model (project models.normal)
strong: unset (models.strong is not set)
```

- run 1 の承認が再起動後も有効（**承認の引き継ぎ**）。
- `lock: strong` は新しいセッションの既定ロール: 承認済みプロジェクトの `models.role` から解決された（**既定ロールの優先**の実機観測）。

## 備考

- `verification report saving is unavailable in this runtime` の警告は旧 bundle でも再現する既存事象（回帰ではない、実装セッション記録）。
- `~/.config/spirits-verify/config` に `TIMEOUT_SECONDS=420` があったが、run 1 は elapsed 180 で `timeout-stage1` を表示した（設定が読まれていない可能性）。pane はその後通常終了し、runner はセッション消滅時に回収して終了した。run 2 は短時間で完了。
- run 1 の stage1 timeout 表示は対話操作に 180 秒を超えたため。検証内容（承認・失効・引き継ぎ・provider 受信）は上記の外部証拠（status 出力・承認記録・provider ログ・ファイル）で確定しており、画面キャプチャの stale 性には依存しない。