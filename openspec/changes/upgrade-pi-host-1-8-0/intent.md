# Intent

## Anchor

- A1: 「Pi をバージョンアップして最新化したい」— 対象は公式 Pi ホストの固定版であり、spirits 起動役自身の版ではない。
- A2: 「最新化」— 対象は現行の最新安定版 1.8.0 (リリース公開 2026-12-03、Linux x64 配布物と `SHA256SUMS` が揃い、`@earendil-works/pi-coding-agent` / `pi-tui` の型パッケージも公開から約 83 時間で 48 時間の門を過ぎている)。
- A3: 「推奨方針を採用」— 1.6.0 から 1.7.0 を飛ばして 1.8.0 へ直接上げ、`docs/spirits-host-upgrade.md` の手順を実行して実測で裏を取る。
- A4: 「対応を含める」— Pi 1.7.0 が追加した起動引数 `--agent-dir` を、この bump の変更の中で扱う。
- A5: 探索で示した推奨の方針 — 既定経路は `--agent-dir` を通し、Pi が実際に使うディレクトリを初回バックアップの対象にもする。隔離経路はそれを拒否する。原文は「依頼の原文」にセッション記録から引用し、出典を添える。

## やること・やらないこと

やること

- A2, A3: 型の pin (`packages/spirits/package.json` の devDependencies) と `PINNED_PI` (版・artifact SHA256・overlay 版・overlay SHA256) を 1.8.0 へそろえる。
- A3: 手順書どおりの実測を通す — 候補の門の確認、公式 tarball と `SHA256SUMS` の照合、型検査、bundle と manifest の再生成、公式モードの互換性実測 (一次と承認済み commit からの正式)、ビルドした起動役の tmux 対話検証、host コマンド語と起動引数の照合、自己更新の検証、文書の記録値の更新。
- A3: 実装・install・ビルド・測定は、利用者に承認もらった基点 commit から作る専用の git worktree で行う。現在の作業ツリーの既存差分には触らない。
- A4, A5: `--agent-dir` を渡したときに、spirits が決める agent dir と Pi が実際に使う agent dir がずれないようにする (既定経路は host と同じ規則で解決し、初回バックアップの対象もそれに合わせる。隔離経路は spawn 前に拒否する)。
- A3: 1.6.0 → 1.8.0 で増減した推移依存と、利用者に影響する上流の挙動変更を記録する。

やらないこと

- spirits 起動役のリリース発行、配布資産の追加、Linux x64 以外の platform 対応は扱わない。
- 1.7.0 / 1.8.0 で増えた host API (`pi.appendUsage()`、MCP `2026-07-28`、llama.cpp の unloaded model 一覧、decision model など) を spirits 側で採用・実装しない。壊れないことの確認だけ行う。
- 推移依存を受けるためのラッパーや互換層の追加、互換性ランナーの成功判定を緩めることはしない。
- host の program resume (OSC 7577) を spirits の起動経路として実装しない (表示される復元コマンドが spirits の設定で戻せるかは観測として記録する)。
- 作業ツリーの `bun.lock` に既にある宣言外の移動を本変更に取り込まない (触らず、専用 worktree で作業する)。導入後の容量と導入時間は前回と同じ測定範囲で記録・報告するが、採用の条件にはしない。
- 実 provider の認証情報の使用、実 `~/.spirits` の書き戻し互換の実測は行わない。

## 完了条件

- `cd packages/spirits && bun test` が失敗 0 件、`bun run check` が終了コード 0。
- `spirits -- --version` が `1.8.0` を返す (隔離 HOME の実測)。
- 公式モードの互換性ランナーが `Compatibility met` 真・`failed` 0 件・`## Required observations not confirmed` が `none` で、一次と正式の 2 つの結果 JSON のパスが手順書の記録に並ぶ。
- tmux 検証で起動ヘッダ・`/spirits-clear`・`tsrepl` のセル値・`/spirits-role` の一覧と badge・TODO の折りたたみが出て、`tmux-verify.sh check --session <name>` が `clean`。
- 既定経路で `--agent-dir <dir>` を付けた起動の agent dir と初回バックアップの対象が同じ dir になること、`spirits -- --agent-dir <dir>` がその dir になり `spirits -- -- --agent-dir <dir>` は既定の dir になること、選択先が symlink のときに実体が退避されること、隔離経路では `--agent-dir` が spawn 前に拒否されること、がそれぞれ test 名で固定される。
- 正式な互換性実測の結果 JSON に `targetCommit` と `runnerProvenance.commit` の両方が承認済み commit の SHA として並び、`runnerProvenance.clean` が真である。
- 手順書と各文書の記録値を検索するコマンドが、旧版 (1.6.0) の版番号・tarball サイズ・SHA256 を 0 件で返す (歴史注記と検査 fixture を除く)。

## 未決事項

- 1.8.0 の `SessionManager.open(path)` の sessionDir 変更と `getShellConfig()` の `commandTransport` 変更は、spirits (`SessionManager.inMemory` を使い、Linux x64 のみ配布) では無関係に見える。実測での裏取りをどこまで要求するかの境目。
- host が印字する program resume コマンド (`pi --session <id>`) を terminal が復元に使うとき、spirits の overlay・bundle・隔離 agent dir が復元されるか。観測に留めるのか、案内やガードを追加するのかの境目。
- `--agent-dir` と `SPIRITS_CODING_AGENT_DIR` の両方が立ったとき、host と同じく flag 優先で足りるか、指定の競合を利用者へ警告するのかの境目。
- 上流の `openrouter-images` api 名称変更のように利用者環境の `models.json` に触れる変更を、spirits 側で起動時の案内として出すかの境目。

## 依頼の原文

````text
/explore Pi をバージョンアップして最新化したい

/opsx-propose 推奨方針を採用, 対応を含める
````

出典 (セッション記録、`SPIRITS_CODING_AGENT_DIR=/home/betiz/.spirits/agent`):

- `/home/betiz/.spirits/agent/sessions/--home-betiz-projects-spirits--/2026-12-06T23-38-34-330Z_01a24db9-39da-7197-bd73-808857b3b77c.jsonl` 6 行目 (2026-12-06T23:39:21.067Z): `**入力された引数**: Pi をバージョンアップして最新化したい`
- 同ファイル 56 行目 (2026-12-06T23:44:48.654Z): `**入力された引数**: 推奨方針を採用, 対応を含める`

「推奨方針」の本文 (同ファイル 53 行目の assistant 発言、2026-12-06T23:41:04.404Z の全文から、本変更の Anchor に関わる文を引用。改変なし):

````text
**spirits の Pi ホストは、1.6.0 から最新安定版の 1.8.0 へ直接上げるのを推奨します。ただし、固定バージョンの差し替えだけでは足りません。**

今回の焦点は、Pi 1.7.0 で追加された **`--agent-dir`** です。1.8.0 の Pi はこの引数を環境変数より優先します。

- **隔離起動 `spirits managed-pi`**：現行の[引数ガード](packages/spirits/src/managed-pi/agent-dir.ts#L79)はこの引数を拒否しません。そのまま版を上げると、Pi が隔離先とは別の設定・認証ディレクトリを使い得ます。ここは起動前に拒否するのが自然です。
- **通常起動 `spirits`**：[起動役](packages/spirits/src/managed-pi/default-route.ts#L168)は環境変数からバックアップ先の対象を決めた後、引数をそのまま Pi に渡します。初回起動で両方が指定されると、バックアップしたディレクトリと実際に使うディレクトリがずれ得ます。

更新範囲は **1.8.0 への固定更新、保存先の整合、既存機能の互換性確認**に絞るのがよいです。既存の `bun.lock` 差分は混ぜず、[更新手順](docs/spirits-host-upgrade.md)に沿って公式成果物での互換性、隔離 HOME での対話起動、自己更新を確認します。

通常起動では `--agent-dir` を受け付け、**Pi が実際に使うディレクトリを初回バックアップの対象にもする**方針を推奨します。これなら既存の「通常起動では Pi の引数を通す」という方針を保てます。
````
