## Deep Verification Report: upgrade-pi-host-1-10-0

- 検証対象: `4e7b62ace1465040eaca828ee8b28d2c1de49a3a` (`origin/main` との merge-base) .. `4e7b62ace1465040eaca828ee8b28d2c1de49a3a` (HEAD)。未コミット変更: あり。追跡済み変更 29 ファイルと、OpenSpec 配下を除く未追跡の実装・テスト 2 ファイル。
- テストコマンド: `env HOME=/tmp/spirits-deep-1100.isT8hPbL XDG_CONFIG_HOME=/tmp/spirits-deep-1100.isT8hPbL/.config bash scripts/test-clean-env.sh`。`check` / `test` / `install` / `tmux-verify` を順に実行。
- strict 検証: `openspec validate upgrade-pi-host-1-10-0 --strict` 成功 (exit 0)。
- 規約正本: `docs/architecture/convention-registry.md` (基点から変更なし。規約テストも変更なし)。
- verify1 レポート: `openspec/changes/upgrade-pi-host-1-10-0/verify1.md` (Phase C でのみ参照)。
- モード: 通常。`spec-driven`、proposal/specs/design/tasks はすべて `done`。検証前後の作業ツリー指紋は `3e3a5e2b8ca0eaafb23165192e93883602429fd5125bad090984ba4c6407e870` で一致。`suite-run.log` による補完なし。

### 判定

**FAIL — archive 不可。** CRITICAL 1 件、決定済み SPEC 2 件。CI 相当テストはすべて通ったが、Pi が履歴から除外した応答を model 節だけが参照し、最初の送信先と一致しない。また、承認済みコミットからの正式測定はまだなく、この変更固有の archive 条件も未達。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2279 成功 / 0 失敗、install 132 / 0、tmux-verify 185 / 0。全スイート exit 0、skip なし |
| 規約検査 | 7 成功 / 0 失敗 (`architecture-conventions.test.ts`、Bun の内数)。Biome と scripts/package の型検査も exit 0 |
| 未検証 | なし (必須のテスト・規約検査は全実行) |
| 要件 | 意図どおり 0 / 全 1。通常の normal / strong は一致するが previous の境界で不一致 |
| シナリオ | 記載された基本条件の挙動 7 / 7 を追跡。テストが期待結果全体を直接確認 4 / 7。解決不能の派生条件に反例 1 件 (C-1) |
| spec 外の変更 | 挙動変化あり 0 件 / なし 1 件 (W-5) |
| 継ぎ目 | 追加 3 件 (対応する Decision あり 2 / なし 1)、対価が未実現 1 件 |
| 重複 | 新たに 2 件 (解決入力の組み立て、意図して写した host の文型) |
| タスク | 32 / 32 チェック済み。実装・記録と照合。手順 10 はチェックボックス外 |

### 挙動と実測

- normal (`test/routing-model-section.test.ts:107`): 同じ `ctx` で route は Sonnet を返し、handler は名・ID・provider が一致する全文を上書きする。strong (`:117`): `input` にレビューコマンドを入れると phase が strong になり、同じ phase/settings を読む `router.ts:148` と model 節が Opus を選ぶ。退避済み provider リクエストでも normal `fake-model` と strong lock `fake-strong` に対し、送信先の model と system prompt の全文がそれぞれ一致した。
- 短縮形 (`:126`): `name === id` で `id:` を出さない。物理モデル直接選択 (`:139`): guard で何も書かない。空履歴かつ設定なし (`:151`): `plan.model` がなく、override を作らない。compaction (`:188`): keep 範囲より前の唯一の Opus は `buildContextEntries` と host projection の双方に現れず、route は解決不能、節も書かない。
- 他の節 (`:200`): handler は `sections.model` だけを書く。ホストは自動の `model` を生成後に拡張の key で置換する (`dist/core/system-prompt.js:115–129`)。差分は key 単位 (`:143–156`) で、既存セッションでは追加節より後ろになり得る。順序を要件にしない判断は妥当。
- `index.ts:204–242` は routing の登録成功時のみ、intent の後で別の `attempt` を使う。routing 拒否と intent 拒否は既存テストで確認。model 節の購読だけを拒否する場合も `attempt` が例外を受け、登録済みの route と後続の登録を止めない。既存テストの削除・skip・assertion の緩和および規約の許可拡大はない。版と SHA の期待値は独立したリテラルを維持。
- 公式 tarball は 59,061,180 バイト・SHA256 `9d3ab63c88f9974b74526b206592f50b2ef6e5858a5016d174a0234b28a6bd82`、隔離一式の `pi/package.json` は overlay SHA256 `5e2a9a69929a3225cc53d01b4e9016d6fcad71c17969b66a2aaea653b0bf000c`。既存のビルド成果物は記録の bundle/executable SHA と一致。`bun.lock` は公式 Pi 8 パッケージの 1.8.0 → 1.10.0 のみ。旧新版の `--help` の実ファイル差分は警告に含まれる配置先パス 2 行のみで、オプション・コマンド語・環境変数の説明に差分なし。
- 公式モードを `bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root /tmp/pi-artifacts --commit 4e7b62ace1465040eaca828ee8b28d2c1de49a3a --out /tmp/spirits-deep-1100.isT8hPbL/primary-retry.json` で再実行。初回の 150 秒上限では結果が出なかったが、330 秒上限で exit 0、`compatibilityMet=true`、`confirmed=46`、`failed=0`、必須 32 件全確認、`not-run=3` は必須外。保管一次結果と同じ内訳で、正式測定ではない。
- `sh scripts/self-update-smoke.sh /tmp/spirits-old-094/spirits-linux-x64 dist/spirits-linux-x64 0.9.5-verify` を再実行し、exit 0。更新後と現行版の再実行の両方で `current -> releases/pi-1.10.0`。対話は採用 8 run の `.exit` (全 0)、同じ隔離先・記録での `tmux-verify.sh check --session …` (全 `clean`)、保存済み provider 本文・画面観測記録を照合。会話境界は `plumcat` の有無で追認。全画面 intro 不在は初回起動の記録と公式型パッケージの `RADIUS_INTRO_ENABLED = false` を照合。pane への全キー入力を再生したとは扱っていない。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `entry → routing/model-section` とモジュールからの値・型 import (`config`、`constants`、`phase`、`plan`、`resolve`、公開 host export) | 境界 | `packages/spirits/src/index.ts:62`、`packages/spirits/src/routing/model-section.ts:24–34` | D3/D4。既存の層・許可向きのまま | ARCH-SPIRITS-LAYER / ARCH-LAYER-UNKNOWN / ARCH-PI-BOUNDARY / ARCH-RESOLVE / ARCH-CYCLE | C-1 |
| N-2 | model 節専用の `before_agent_start` 購読・単独の失敗境界 | 拡張点 | `packages/spirits/src/index.ts:232–242`、`packages/spirits/src/routing/model-section.ts:66` | D2/D3 | ARCH-PI-BOUNDARY | なし |
| N-3 | `RoutingModelSectionOptions` を公開 | 抽象型 | `packages/spirits/src/routing/model-section.ts:48` | なし。D3 は interface を足さないと明記 | なし | S-1 |

新依存・層の追加、fork 元の変更なし。dev テストから新モジュールへの import は既存のテスト境界。N-2 は host の既存イベントを使い、新しい登録 API は足していない。routing と節の登録失敗を分離する対価は実現している。`ARCH-DUP` は基数 0 のまま。AST の同一本文検査とは別に、入力の組み立ては `register.ts:284–295` と `router.ts:148–163` にもあり、片方で source/phase の意味を変えると送信と節がずれる (C-1)。既存の `resolveRequestPlan` を共有しており、今回これを理由に新しい共通層は求めない。host 文型の写しは D6 が意図したもの。次の bump で host の形式が変われば節だけ古くなるため、今回と同じくその bump の引用照合で更新する。

### 指摘

#### CRITICAL

- **[C-1] 最初の送信から除外された応答を model 節だけが拾う**
  - 場所: `packages/spirits/src/routing/model-section.ts:70,95–100`、`openspec/changes/upgrade-pi-host-1-10-0/specs/dual-model-routing/spec.md:3–6`。
  - 根拠: Pi は `buildSessionProjection().messages` から route の previous を取る (`dist/core/agent-session.js:511–538`、`dist/core/model-runtime.js:751–770`)。その projection は `context_edit` の `replacement: null` を除外する (`dist/core/session-manager.js:241–282`)。節は `buildContextEntries` の生の応答を見ており、除外を反映しない。`context_edit` は手編集に限らず、出力上限未満で切れた応答を Pi が回復する際にも残る (`dist/core/agent-session.js:919–947,2593–2628`)。Pi 1.10.0 の投影と現在の handler/router を使った読み取り専用の再現では、正常な `old` と `length` で終了した `new` がある履歴で、編集なしは節も route も `new`、`new` を除外すると **節は `New`、route は `old`** になった。投影に応答が残らない場合も、route は `has no normal model` で失敗するのに節を `New` へ上書きした。次の run の最初から誤るので、run 途中の追従除外ではない。
  - 満たされていない条件: model 節の previous は、最初の route が参照する、compaction と履歴編集を適用済みの会話に実際に残る応答だけから選ばなければならない。
  - 修正先: 実装。
  - 推奨: `before_agent_start` の previous を公開 `ctx.sessionManager.buildSessionProjection()` の assistant を残す entry から解決する。既存の `latestSuccessfulModel` と `resolveRequestPlan` を使い、branch を読む fit gate や子セッションは変更しない。D4・task 2.2 の根拠も実際の投影に合わせる (規則 1・2)。

#### WARNING

- **[W-1] シナリオ 3 件で期待結果の一部を検査していない**
  - 場所: `packages/spirits/test/routing-model-section.test.ts:117,188,200`。
  - 根拠: strong は `route()` の戻りと比較せず、compaction は handler の無操作を確認するが同じ投影での route エラーを確認しない。他の節は固定文字列を渡して保存を確認するが、ステップを開いて実際の追加節が共存するところまでは検査しない。
  - 修正先: 実装 (テスト)。
  - 推奨: 将来テストを変更するときは既存の各ケースで、strong の送信モデル、圧縮後の route エラー、ステップが生成した節の保存を直接比較する (規則 4)。
- **[W-2] 手順 9 の実測記録が最新の結果・上流の変更と食い違う**
  - 場所: `docs/spirits-host-upgrade.md:640,701,714,720`、`openspec/changes/upgrade-pi-host-1-10-0/tasks.md:11`。
  - 根拠: full suite は task 8.3 と今回の両方で exit 0 だが文書は再実行待ち。`git diff --numstat` の lock 差分は 10 追加・10 削除で 22 行ではない。model 節の初出は公式 CHANGELOG の 1.9.1。`reachesTools` が空になるのは遅延登録を `tool_call` で先読みする仕組みへの変更で、codemode の `api()` 自体が列挙できなくなるわけではない。task 0.2 は型公開時刻 `22:25:19Z` と GitHub リリース公開時刻 `22:48:19Z` を「一致」と書いている。
  - 修正先: 文書のみ。
  - 推奨: 各観測をこの実測・公式 CHANGELOG に合わせて書き直し、負荷時の過去の失敗を成功した実行の結果から分ける (規則 2)。
- **[W-3] 正式測定のコマンドが一次の Markdown 要約を上書きする**
  - 場所: `openspec/changes/upgrade-pi-host-1-10-0/tasks.md:133`、`docs/spirits-host-upgrade.md:478,707–710`、`scripts/managed-pi-compat/runner.ts:388–397`。
  - 根拠: runner は JSON の名前を変えても同じディレクトリの `managed-pi-compat-result.md` に上書きする。今の follow-up コマンドだけでは、記事が参照する一次の要約と正式の要約が並ばない。
  - 修正先: 文書のみ。
  - 推奨: 正式測定は別の空ディレクトリへ出力し、測定後に JSON と改名した正式の要約だけを `evidence/` に移す手順を書く (規則 4)。一次の JSON/Markdown を触らない。
- **[W-4] tmux の補助ログへの参照がコミット後に切れる**
  - 場所: `openspec/changes/upgrade-pi-host-1-10-0/evidence/tmux/PROVENANCE.md:38–41`、`.gitignore:4`。
  - 根拠: `git check-ignore -v` は raw および `logs/*.log` を除外する。採用 8 件の `.exit` は未追跡として列挙されるが、記録が「併せて保存した」とする補助の `.log` は作業環境にしかない。
  - 修正先: 文書のみ。
  - 推奨: `.log` は隔離環境に残した補助ログでコミット対象外、`.exit` は保管する証拠、と出所記録で区別する (規則 4)。
- **[W-5] 意図が除外した既存文書の修正を同梱している**
  - 場所: `docs/spirits-host-upgrade.md:433`、`openspec/changes/upgrade-pi-host-1-10-0/tasks.md:123`。
  - 根拠: 手順 8 の旧来の字形 1 字の変更は挙動に影響しない。タスク記録も今回無関係と明記し、intent は無関係な既存文書の修正を除外している。
  - 修正先: 文書のみ。
  - 推奨: この変更から当該 1 字の差分だけを外し、今回追加した文の字形修正は残す (規則 1)。

#### SPEC

- **[S-1] D3 にない公開 interface を導入している (N-3)**
  - 場所: `packages/spirits/src/routing/model-section.ts:48–53,65`、`openspec/changes/upgrade-pi-host-1-10-0/design.md:61`。
  - 根拠: D3 は module と購読だけを増やし、interface は足さないとする。型を名前で参照する他モジュールも別の実装もない。
  - 修正先: 実装。
  - 推奨: 引数の型を `registerRoutingModelSection` のシグネチャ内に置き、公開 interface をなくす (規則 2・4)。
  - 判断: 決定。
- **[S-2] 構造化 prompt に限ることが delta に書かれていない**
  - 場所: `openspec/changes/upgrade-pi-host-1-10-0/specs/dual-model-routing/spec.md:3–6`、`openspec/changes/upgrade-pi-host-1-10-0/design.md:53`。
  - 根拠: D2 が除外する forced prompt を delta は区別していない。Pi が拡張の返した `systemPrompt` を使う場合、handler 自体は走っても、ホストは provider 送信時に構造化 system message を強制本文に置換する (`dist/core/extensions/runner.js:1136–1178`、`dist/core/agent-session.js:1475–1488`)。節のない本文に節を差し込まない実装が妥当。シナリオの `route()` は仕様上の内部関数名で、外からは実際の送信先で同じ結果を定義できる (`openspec/config.yaml` の specs 規則)。
  - 修正先: spec。
  - 推奨: 要件は拡張が適用される構造化 system prompt の `model` 節に限定し、シナリオは実際の最初の送信先との一致で書く。D2 の説明は handler の有無と provider への反映を分ける (規則 1・2)。
  - 判断: 決定。

#### SUGGESTION

なし。

### 判定に数えない指摘

なし。手順 10 の正式測定は計画が明示的にチェックボックスの外に置いている作業で、今回の未完了タスクではない。ただし `tasks.md:125–136` と `docs/spirits-host-upgrade.md:485` に従い、正式の証拠が揃うまで archive はできない。今回の一次再測定を代用しない。

### 未検証の項目

なし。必須テストと規約検査が環境に拒否されたケースはない。承認済みコミットからの手順 10 はこの検証のスイートではない。

### 意図からの照合

- **辿れる**: `package.json` / `bun.lock` / `constants.ts` と版・SHA fixture は A1–A3。`index.ts` / `routing/model-section.ts` / 新テスト・degradation の変更は A4–A6。README 4 本、各 docs の実測・コメント、互換性の記録文言は A2–A3。host へのソース差分、起動役のコマンド分類の変更、観測項目追加、依存の宣言外 drift はない。
- **次の候補**: なし。
- **範囲外**: 手順 8 の既存の字形修正 1 箇所 (W-5)。「やらないこと」が優先。
- 行数: `依頼の原文` を除く 4 項目の本文 30 行 / 上限 60 行。超過なし。

### verify1 との突き合わせ

- 正式測定待ちを理由とする archive 保留は採用する。実装の欠落や B-1 の未検証とは別の工程上の条件である。今回の公式モード再実行も `workingTreeClean=false` なので正式測定には数えない。
- 32/32、7 ケースの存在、型 pin、strict、層規則、7b の差分 0 は一致。シナリオ全体のテストが 7/7 という判定は W-1 の理由で採らない。
- verify1 が `buildContextEntries` を route と同じ範囲として受理した点は反例があるため取り消す。compaction の範囲の一致だけでは `buildSessionProjection` の履歴編集まで一致しない (C-1)。公開 interface と D3 の不一致 (S-1)、forced prompt と delta の契約のずれ (S-2) も、登録とテスト名の対応だけでは検出できない。

### 次の手順

修正指示の項目だけを apply で修正し、このレポートを指定して再検証する。archive の前に、別途利用者が承認したコミットからの手順 10 を完了する。

### 修正指示

~~~text
/skill:openspec-apply-change upgrade-pi-host-1-10-0
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 決めた事項
- [S-1] `packages/spirits/src/routing/model-section.ts:48`：定義と呼出のためだけの型を引数型にインライン化し、公開 interface をなくす (規則 2・4)。
- [S-2] `openspec/changes/upgrade-pi-host-1-10-0/specs/dual-model-routing/spec.md:3`：要件を構造化 system prompt の model 節に限定し、内部 route() でなく実際の送信先をシナリオの比較対象とする。D2 で handler と強制本文の関係を正す (規則 1・2)。
## 実装を直す
- [C-1] `packages/spirits/src/routing/model-section.ts:70`：最初の route に投影されない応答を previous に使っている。公開 buildSessionProjection() で assistant が残る entry だけから既存の resolver へ previous を渡す。fit gate と子ルートは変えない。D4 と task 2.2 は実際の投影に合わせる (規則 1・2)。
## 文書を直す
- [W-2] `docs/spirits-host-upgrade.md:640,701,714,720`、`tasks.md:11`：初出 1.9.1、reachesTools の影響範囲、lock 10 追加/10 削除、4 スイートの成功、型と release の異なる公開時刻を正確に記録する。
- [W-3] `tasks.md:133`、`docs/spirits-host-upgrade.md:478`：正式測定を別の空ディレクトリへ出力し、測定後に正式 JSON と改名した正式要約を evidence/ に移す。
- [W-4] `evidence/tmux/PROVENANCE.md:38`：Git に含まれない補助 .log と保管対象の .exit を分ける。
- [W-5] `docs/spirits-host-upgrade.md:433`：無関係な既存本文の 1 字の差分だけを外す。
## 直さないもの
- W-1
## 完了したら
- `openspec validate upgrade-pi-host-1-10-0 --strict` と隔離 HOME での `bash scripts/test-clean-env.sh` を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~