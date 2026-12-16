# Intent

## Anchor

- A1: 「固定ホストの公式 Pi を 1.8.0 から 1.10.0 へ上げる」— 対象は pinned devDependencies と `PINNED_PI` が指す公式 Pi の固定版で、spirits 起動役自身の版ではない。
- A2: 「1.9.1 は起動時に全画面の広告が出る版なので採用せず、1.10.0 へ直接上げる」— 中間版 1.9.x を踏まない。
- A3: 「docs/spirits-host-upgrade.md の手順どおりに固定版を 1.10.0 へ上げる」— 手順 1〜9 を順に実行し、参考値 (tarball 59,061,180 バイト / SHA256 `9d3ab63c…`、overlay SHA256 `5e2a9a69…`) は実測で照合する。
- A4: 「spirits/auto を選んでいるとき、システムプロンプトの model 節に、実際の送信先の物理モデルを出す」— 1.9.1 以降の host が入れた model 節が仮想モデルの名前を出す問題の修正。
- A5: 「送信先は既存の resolveRequestPlan（packages/spirits/src/routing/plan.ts）で決め、解決規則を新しく書かない」「文の形は Pi の既定と同じにする」
- A6: 「物理モデルを直接選んでいるとき、送信先を解決できないときは上書きしない」
- A7: 「作業は今の作業ツリーで行う」— 専用の git worktree もブランチも作らない。

## やること・やらないこと

やること

- A1, A3: 型の pin (`packages/spirits/package.json` の devDependencies) と `PINNED_PI` (版・artifact SHA256・overlay 版・overlay SHA256) を 1.10.0 へそろえる。
- A3: 手順書どおりの実測を通す — 候補の門の確認、公式 tarball とリリース `SHA256SUMS` の照合、型検査、bundle と manifest の再生成、公式モードの互換性実測 (一次)、ビルドした起動役の tmux 対話検証、host コマンド語と起動引数の照合、自己更新の検証。
- A3: 版と SHA256 を独立した期待値として持つテストを 1.10.0 へ追従させ、手順 9 の文書 (手順書・`docs/spirits-design.md`・`docs/spirits-managed-pi.md`・`docs/spirits-default-launch.md`・README 4 言語) の記録値を更新する。
- A4, A5, A6: `before_agent_start` で、`spirits/auto` を選んだセッションの run に限って model 節を送信先の物理モデルへ上書きする。解決は既存の `resolveRequestPlan` をそのまま使い、新しい解決規則・新しい層は書かない。単体テストで normal と strong の送信先と、上書きしない 2 条件を固定する。
- 1.8.0 → 1.10.0 で増減した推移依存と、利用者に効く上流の挙動変更を記録する。

やらないこと

- A2: 1.9.0 / 1.9.1 を踏む中間 bump、および Radius の表示を抑える仕組み・広告を検出する検査の追加はしない (1.10.0 で上流が起動時の intro を止めたことを実測で確認だけする)。
- 1.9.0〜1.10.0 で増えた host API (`pi.registerPendingNamespace()`、`pi.getPendingNamespaces()`、`SystemPromptModel` など) の採用はしない。壊れないことの確認だけ行う。
- 1 回の run の途中で送信先が変わった場合の model 節の追従 (節の作り直し・run 中の再送) はしない。
- 手順書にない計測・テストの追加、互換性ランナーの項目追加、成功判定を緩める変更はしない。
- 今回の変更と無関係な既存の問題・文書の修正、`bun.lock` の宣言外 drift の取り込み、agent dir のデータ移行はしない。
- spirits のリリース発行、git の worktree / ブランチ / コミット操作、OpenSpec の archive / sync。

## 完了条件

- `bun run check` (ルート) が報告 0 件、`cd packages/spirits && bun test` に今回の変更による失敗が 0 件。
- 公式 1.10.0 の互換性ランナー (一次、作業ツリー) が `Compatibility met` 真・`failed` 0 件で、結果 JSON がこの変更ディレクトリの `evidence/primary-result.json` に在る。
- 手順書の tmux 対話検証が通る (`tmux-verify.sh check --session <name>` が `clean`、run ごとに `evidence/tmux/<session>.exit`)。新しい agent dir での初回起動の画面に全画面の広告が出ない。
- 自己更新 smoke (`sh scripts/self-update-smoke.sh <old-bin> <new-bin> <検証用版> …`) が終了コード 0。
- model 節の単体テストで、`spirits/auto` 選択中の run の system prompt が normal では normal の物理モデル名、strong では strong の物理モデル名を出し、物理モデル直接選択と解決不能では上書きしないことが `test(...)` 名で並ぶ。
- 手順 9 の検索コマンドが、旧固定値 (`1.8.0`、`59,026,468`、`acb943e3…`) を歴史注記と検査 fixture 以外で 0 件で返す。

## 未決事項

- model 節の上書きを `before_agent_start` (run 開始時 1 回) だけでやるため、同一 run の内で route が別の物理モデルへ移るケース (fit gate の要約先、strong→normal のフォールバック) では節と実送信先が食い違う。この不一致を今回そのまま受け入れる範囲。
- `rlm` の子セッションは拡張をロードしないので model 節の上書きも効かない。子セッションの model 節は host が選んだ物理モデルをそのまま出す前提でよいか。
- print / JSON / RPC モード (非対話) の起動でも同じ上書きが効くか。手順書の tmux 検証は対話 pane のみなので、非対話側の確認をどこまで取るか。
- 1.9.x が導入した `radiusIntroShown` のような settings キーが、1.8.0 から上げた既存 agent dir の `settings.json` にどう現れるか (書かれない / 読まれるだけ) の観測範囲。

## 依頼の原文

```text
upgrade-pi-host-1-10-0

## 依頼
固定ホストの公式 Pi を 1.8.0 から 1.10.0 へ上げる。1.9.1 は起動時に全画面の広告が出る版なので採用せず、1.10.0 へ直接上げる。
あわせて、この更新で起きる「spirits/auto のとき、モデルに誤ったモデル名が伝わる」問題を直す。

## やること
1. docs/spirits-host-upgrade.md の手順どおりに固定版を 1.10.0 へ上げる
   - devDependencies、PINNED_PI、版と SHA256 を期待値に持つテスト、手順 9 の文書を更新する
   - 参考値（必ず手順どおり実測して照合する）
     - pi-linux-x64.tar.gz: 59,061,180 バイト / 9d3ab63c88f9974b74526b206592f50b2ef6e5858a5016d174a0234b28a6bd82
     - overlay SHA256: 5e2a9a69929a3225cc53d01b4e9016d6fcad71c17969b66a2aaea653b0bf000c
2. spirits/auto を選んでいるとき、システムプロンプトの model 節に、実際の送信先の物理モデルを出す
   - Pi 1.9.1 以降は model 節を自動で入れる。仮想モデルの選択中は "You are powered by the model Auto (id: auto, provider: spirits)." になる（1.10.0 で実測）
   - before_agent_start で event.systemPromptOptions.sections.model を設定すると上書きできる（1.10.0 で実測）
   - 送信先は既存の resolveRequestPlan（packages/spirits/src/routing/plan.ts）で決め、解決規則を新しく書かない
   - 文の形は Pi の既定と同じにする
   - 物理モデルを直接選んでいるとき、送信先を解決できないときは上書きしない

## やらないこと
- 1.9.0〜1.10.0 で増えた host API の採用（registerPendingNamespace など）
- Radius 関連の表示を消す仕組みや、広告を検出する検査の追加
- 1 回の run の途中で送信先が変わった場合の model 節の追従
- 手順書にない計測・テストの追加、互換性ランナーの項目追加
- 今回の変更と関係のない既存の問題や文書の修正
- リリースの発行

## 完了条件
- bun run check の報告が 0 件で、bun test に今回の変更による失敗が無い
- 公式 1.10.0 での互換性ランナー（一次）が Compatibility met、failed 0 件
- 手順書の tmux 対話検証と自己更新の検証が通る。tmux 検証の新しい agent dir での初回起動で、全画面の広告が出ない
- spirits/auto で送ったリクエストの model 節に、normal では normal の、strong では strong の物理モデル名が入る（単体テストで確かめる）

## tasks.md の書き方
- /spirits-apply で実装する。「## 番号.」のグループごとに完結させ、後ろのグループを待つタスクを作らない
- git 操作（worktree・ブランチ・コミット）、OpenSpec の archive / sync、レビューと深い検証の実行をタスクにしない。作業は今の作業ツリーで行う
- 手順 10 の正式な再測定はコミット後にしかできないので、チェックボックスにせず Workflow follow-up に実行コマンドだけを書く
- 開始時に bun.lock に無関係な差分があれば、手を付けずに報告して止まる
```
