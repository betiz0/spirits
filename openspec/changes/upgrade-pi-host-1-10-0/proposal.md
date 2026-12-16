# Proposal

## Why

固定ホスト公式 Pi は `1.8.0` で止まっており、上流は `1.9.0`、`1.9.1`、`1.10.0` を出している (`latest` dist-tag も `1.10.0`)。`docs/spirits-host-upgrade.md` の手順で上げる。

`1.9.1` は起動時に全画面の Radius intro (広告) を出す版なので踏まない。`1.10.0` の上流リリースノートに "The one-time Pi to Radius intro no longer plays on startup." とあり、広告なしの版がそのまま出てくる (A2)。

同時に直す問題が `1.9.1` 側にある。`1.9.1` は system prompt へ `model` 節 (`<model>`、"You are powered by the model …") を入れ、`1.10.0` はその節を「実際に送るモデル」から出すよう直した。spirits は振り分け用の仮想モデル (`provider: spirits`、`id: auto`、`name: Auto`) を登録しているので、`spirits/auto` を選んだセッションではこの節が `You are powered by the model Auto (id: auto, provider: spirits).` になる。実送信先は `route()` が選んだ物理モデルなので、モデルは毎回、自分の正体を間違えた文を読む。固定版を `1.10.0` へ上げるとこの節が必ず現れるため、版の更新とセットで直さないと `spirits/auto` が壊れた状態で届く (A4)。

## What Changes

- 固定ホストを `1.8.0` から `1.10.0` へ上げる (A1, A3): `packages/spirits/package.json` の devDependencies の 2 つの pin、`PINNED_PI` の `version` / `artifactSha256` / `overlayVersion` / `overlaySha256`。bun.lock の推移依存の増減は実測して記録する。型検査を通せない場合は pin と bun.lock を対で戻して止める (片方だけ残すと、次の実測がどの版に対して取られたか分からなくなる)。参考値 (`pi-linux-x64.tar.gz` 59,061,180 バイト / SHA256 `9d3ab63c…`、overlay SHA256 `5e2a9a69…`) は手順どおり実測して照合する。
- 版と SHA256 を独立した期待値に持つテストを `1.10.0` へ追従させる (A3)。
- `spirits/auto` の model 節を実送信先へ上書きする (A4, A5, A6): routing に `before_agent_start` の handler を 1 つ増やし、セッションが振り分け用の仮想モデルを選んでいるときだけ `event.systemPromptOptions.sections.model` を埋める。送信先は既存の `resolveRequestPlan` (`packages/spirits/src/routing/plan.ts`) から取り、解決規則は新しく書かない。ただし `previous` は branch でも keep 範囲の list でもなく、run の最初のリクエストが route に渡す投影 (`ctx.sessionManager.buildSessionProjection()`) から解く。branch を読むと compaction で落ちた応答を、keep 範囲だけを読むと `context_edit` で恒久的に落とした応答を拾って、その run では決して使われないモデル名を節に書く。文型は Pi の既定 (`renderModel`) と同じにする。物理モデルを直接選んでいるときと、送信先を解決できないときは書かない。登録は routing の `optional` の成功分支には入れず、routing が代替 phase を返さなかったときだけ別の `attempt` で呼ぶ (節の購読が拒否されても routing とそのほかの節が生きて、model 節だけが落ちる形にする)。節の位置は契約しない: 1.8.0 から続くセッションでは差分として追加節より後ろに現れ得る。
- 手順 9 の文書を更新する (A3): `docs/spirits-host-upgrade.md` の固定値と実測の記録、`docs/spirits-design.md`、`docs/spirits-managed-pi.md`、`docs/spirits-default-launch.md`、README 4 言語。
- 起動役が予約する語と起動引数の照合 (A3, 手順 7b): `1.8.0` の記録 (options 42 語、command words 7 語) と差分を取り、追加・削除だけでなく**残った語の表記・意味の変更**も判定して表へ書く。起動役側を変える語が出たら該当成果物を再生成してその語だけ両経路 (`spirits <語>` と `<host> <語>`) をやり直す。恒久の検査項目は増やさない。
- tmux 対話検証と自己更新の検証を通す (A3, 完了条件)。新しい agent dir での初回起動に全画面の広告が出ないことを今回の実測として記録する — 広告を検出する仕組みは作らない (A2 の範囲)。
- やらないこと: `1.9.0`〜`1.10.0` で増えた host API (`pi.registerPendingNamespace()`、`pi.getPendingNamespaces()`、`SystemPromptModel` の採用) 、`1.9.1` を踏む中間 bump、run 途中で送信先が変わったときの model 節の追従、手順書にない計測・テストと互換性ランナーの項目追加、無関係な既存の問題や文書の修正、リリース発行、git の worktree / ブランチ / コミット操作、OpenSpec の archive / sync。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `dual-model-routing`: 振り分け用の仮想モデルを選んだセッションの run で、system prompt の `model` 節がその run の最初のリクエストで応答する物理モデルを出すという要求を増やす。物理モデルを直接選んだセッションと、送信先が解決できないときは上書きしない (A6)。上書きが provider に届くのは host が構造化 system prompt を組み立てる run だけとし、拡張が system prompt を別の本文へ置き換える run では節は送信に現れない。

### 変更しない capability

- `host-upgrade`: 候補の門、一次実測、手順 7b の照合、手順 7c の自己更新という枠は `upgrade-pi-host-1-8-0` で決まったまま使える。今回の実測は手順書の「実測の記録」に載るだけ。全画面の広告の確認も `1.10.0` の実測に留め、恒久の検査項目にはしない。
- `managed-pi` と `managed-pi-compatibility`: ランナーの観測項目を増やさない (既存の matrix と隔離条件だけで測る)。

## Impact

### ホストの公開面への依存

- 型の pin: `@earendil-works/pi-coding-agent` と `@earendil-works/pi-tui` を `1.10.0` に完全一致で更新する。bun.lock の推移依存 (`@earendil-works/pi-ai`、`pi-agent-core`、`pi-codemode`、`pi-mcp`、`pi-schema`、`pi-telemetry`) の増減は install 実測で記録する (A3)。
- 1.8.0 → 1.10.0 で export を減らさない (型ファイルの実測差)。増えるのは `SystemPromptModel` (model 節の送信元) 、`PendingNamespace` (今回使わない新 API) など。`BuildSystemPromptOptions` へ `model?: SystemPromptModel` が入り、これが `1.9.1` 以降の model 節の入口になる。
- spirits が呼ぶ host API は新しい形にしない。既存の `registerVirtualModel`、`getSettings`、`getCommands`、`appendEntry`、`sessionManager`、`before_agent_start` の `event.systemPromptOptions.sections` に加えて、model 節だけが `ctx.sessionManager.buildSessionProjection()` (run が実際に送る投影で、compaction と `context_edit` の両方を反映する) を読む。deep import と新しい層は増やさない (model 節の解決規則そのものは既存の `resolveRequestPlan` / `latestSuccessfulModel` を使う)。
- `fuzzyFilter` (`@earendil-works/pi-tui`、`packages/spirits/src/commands/change-completion.ts`) は `1.10.0` で省略可能な第 4 引数が増えるだけで、呼び出し側は変えない。
- 通常の CLI は built-in extension (`codemode` / `llama.cpp` / `tool-search` / `mcp`) を load する (`extensions/index.js`)。1.10.0 の "the `codemode` tool's `reachesTools` returns no tools" は、`--tools +codemode` や MCP を併用する利用者には **BREAKING** (遅延 namespace を `pi.registerPendingNamespace()` で宣言する方へ変わる)。spirits は tool の `exposure: "codemode"` を使うが `reachesTools` は使わない。互換性ランナーの通常 launchCommand は `--no-extensions` なので、この経路の証拠にはならない (実測の記録にその旨を残す)。

### 固定値・配布物への影響

- `PINNED_PI`: `version` `1.8.0` → `1.10.0`、`artifactSha256` `acb943e3…` → 実測 (`9d3ab63c…` 参考)、`overlayVersion` `1.8.0-spirits.1` → `1.10.0-spirits.1`、`overlaySha256` `ed810c83…` → 実測 (`5e2a9a69…` 参考)。overlay の本文が `1.8.0` と同じidentity (HostDescriptor) なら n は上げない。
- `docs/spirits-host-upgrade.md`: 「本次元の対象版」と「実測の記録」に `Pi 1.10.0` の節を増やし、`1.8.0` の記録は歴史の記録として残す (手順書自身の慣例)。
- 期待値として版を持つテスト (`packages/spirits/test/managed-pi-fixtures.ts`、`managed-pi-release-assets.test.ts`、`managed-pi-host.test.ts`、`managed-pi-cli.test.ts`、`managed-pi-compat-host-version.test.ts`、`managed-pi-compat-env.test.ts`、`managed-pi-compat-data.test.ts`、`managed-pi-manifest.test.ts`、`managed-pi-overlay.test.ts`、`managed-pi-repair.test.ts`) と、コメントで `1.8.0` を固定版として挙げる箇所 (`src/branding/header.ts`、`src/commands/role-panel.ts`、`test/branding-header.test.ts`、`test/todo-widget.test.ts`、`test/extension-degradation.test.ts`、`scripts/managed-pi-compat/data.ts`、`scripts/managed-pi-compat/verify-report.ts`) を追従させる。
- 新設コード: `packages/spirits/src/routing/model-section.ts` (routing 層、登録済みのディレクトリ内なので layer-members の変更は不要) 、`packages/spirits/test/routing-model-section.test.ts`。`packages/spirits/src/index.ts` に routing が代替 phase を返さなかったときだけ呼ぶ `attempt` の registration を 1 本増やす (intent 節の購読より後ろ。design D3)。
- 検証環境の制約: 手順 10 の承認済み commit からの正式な再測定はコミット後にしかできないので tasks にはせず、Workflow follow-up にコマンドだけを置く (承認済み commit の clean な作業ツリーで再生成して走らせる。`upgrade-pi-host-1-8-0` と同じ条件)。自己更新 smoke は直前リリース `spirits-v0.9.4` の起動役を network 経由で取得する。検証用版は `0.9.4` より大きい 1 つの値に揃える (`decideUpdate` が `"newer"` になると何も差し替わらない)。host 版表示 `<binary> -- --version` は 5.2 の隔離一式を据えたあとに取る (先に走らせると既存 `current` の旧版か、未公開の検証用版の取得になる)。tmux 検証は tmux と loopback server を使う。python は使わない。
