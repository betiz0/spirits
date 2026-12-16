# Design

## Context

固定ホストは `PINNED_PI` (`packages/spirits/src/constants.ts`) と devDependencies の 2 つの pin が `1.8.0` を指す。上流は `1.9.0` / `1.9.1` / `1.10.0` を出しており、`latest` dist-tag は `1.10.0`。候補の門 (公開済み・リリース資産が `SHA256SUMS` に在る・両型パッケージが公開済み・`bunfig.toml` の `[install] minimumReleaseAge = 172800`) は 2026-12-15 時点で通過する: `@earendil-works/pi-coding-agent` の `time["1.10.0"]` = `2026-12-11T22:25:19Z`、`@earendil-works/pi-tui` = `2026-12-11T22:20:18Z`。

`1.9.1` が system prompt に加えた `model` 節は、`1.10.0` の npm dist で実測した形では次の 1 行である (`core/system-prompt.js`)。

```js
function renderModel({ id, name, provider }) {
    const details = name === id ? `provider: ${provider}` : `id: ${id}, provider: ${provider}`;
    return `You are powered by the model ${name} (${details}).`;
}
```

`1.10.0` は `_currentBaseSystemPromptOptions()` と `_preparePromptAndToolLoadout()` で `options.model = this._promptModel()` を代入し、`_promptModel()` は `agent.state.model` の `{id, name, provider}` を返す (`core/agent-session.js`)。spirits の振り分けでは `agent.state.model` が仮想モデルなので、`spirits/auto` を選んだセッションの節は `You are powered by the model Auto (id: auto, provider: spirits).` になる。実際に応答するのは `route()` が選んだ物理モデルなので、節が毎回、応答者の正体を間違える。

同じ `buildSystemPromptSections()` は自動の `model` 節を `skills` の後ろ・`cwd` の前に置き、**拡張が `sections` に書いた key をその後で適用する**。`sections["model"]` を書くと自動の key が置換されるのはそのためだが、**挿入位置は変わらないとは限らない**: 既存節 (`spirits`、`spirits_intent` など) を持つトランスクリプトを再開した run では `_preparePromptAndToolLoadout()` が `diffSystemPromptSections(getCurrentSystemMessage(messages)?.sections ?? {}, ...)` で **変わった key だけの system message を末尾に足す**ため、`model` は既存の追加節より後ろに現れ得る。なので位置は契約しない (spec の対応 Scenario)。一方 `_preparePromptAndToolLoadout()` は `before_agent_start` の handler の後に走る (`emitBeforeAgentStart` → `_preparePromptAndToolLoadout`) ので、handler が `systemPromptOptions.model` を書き換えても `_promptModel()` の値へ戻される。

routing が最初に解決する送信先は branch そのものではなく **run が route に渡す圧縮後の会話**から出る。`_installAgentRequestProjection()` は `buildSessionProjection()` の message を `resolveModel(...)` に渡し、`core/model-runtime.js` はその中の最後の成功応答 (`findLatestResponse`) を `previous` にする。branch をそのまま読むと、最新の compaction で落ちた成功応答を拾って、その run では決して使われないモデル名を節に書く。範囲だけ合わせても足りない。`buildContextEntries()` は keep 範囲を返すが、`context_edit` (`replacement: null`) が会話から恒久的に落とした応答はそのまま残す。route が見るのは `buildSessionProjection()` の message で、そちらが除外した応答を previous にすると、その run は使わない応答の名を節に書く (2026-12-16 の host 投影と現行の handler / router を使った読み取り専用の再現で確認)。

1.10.0 の通常 CLI は built-in extension として `codemode` を load する (`extensions/index.js` の `builtInExtensions`。`--no-extensions` で消え、既定では inactive で、`--tools +codemode` や MCP の構成で active になり得る)。1.10.0 の Breaking に "the `codemode` tool's `reachesTools` returns no tools" が在り、遅延 namespace は `pi.registerPendingNamespace()` での宣言へ移す方へ変わった。

層の規則では `spirits:routing` の依存先は `spirits:shared` と `host:pi-coding-agent` だけ (`docs/architecture/convention-registry.md`)。`resolveRequestPlan` / `latestSuccessfulModel` / `isRoutingModel` はいずれも routing と shared に在り、節の型 (`BuildSystemPromptOptions.sections`) は host の公開型にある。

## Goals / Non-Goals

**Goals:**

- 固定ホストを `1.10.0` に揃え、手順書の一次実測 (公式モードの互換性ランナー、ビルドした起動役の tmux 対話検証、自己更新 smoke) を通す。
- `spirits/auto` を選んだセッションの run で、`model` 節が応答する物理モデルを出す。
- 版と SHA256 を独立の期待値に持つテストと、手順 9 の文書を 1 つの変更で追従させる。

**Non-Goals:**

- `1.9.1` を踏む中間 bump、`registerPendingNamespace()` / `getPendingNamespaces()` / `SystemPromptModel` の採用。
- run 途中で応答モデルが変わったときの `model` 節の追従 (run は 1 回の書き込み)。
- 広告 (Radius intro) を検出する検査・設定・常時確認。`1.10.0` で出ないことを今回の実測として 1 回記録するだけにする。
- 互換性ランナーの観測項目の追加、手順書にない計測、無関係な文書の修正、リリース発行。

## Decisions

### D1: 対象版を `1.10.0` に固定し、`1.9.1` を踏まない

- Option A: `1.9.1` を経由して `1.10.0` へ上げる。中間版の実測を増やすだけで、そこでのみ現れる全画面の intro を確認する作業が増える。
- Option B (採用): `1.8.0` → `1.10.0` の直接 bump。`1.9.1` の intro は `1.10.0` で "no longer plays on startup" なので、最終状態にのみ検証を集中できる。
- 実測の必要性: 上流文言は根拠として書き、新しい agent dir での初回起動に intro が映らないことを tmux 検証 run の観察として 1 件残す (恒久項目にしない)。

### D2: `model` 節は `event.systemPromptOptions.sections.model` を上書きして出す

- Option A (却下): `event.systemPromptOptions.model = { id, name, provider }` を書く。handler の後に `_preparePromptAndToolLoadout()` が `options.model = this._promptModel()` を再代入するので効かない (`core/agent-session.js`)。
- Option B (採用): `sections["model"]` に同じ key を入れる。`buildSystemPromptSections()` は自動の `model` 節を先に入れ、`sections` はその後で適用するので key が置換される。key 名は host の `SYSTEM_PROMPT_SECTION_NAME` 検査を通る (`preamble` でない限り有効)。
- 範囲: 上書きが provider に届くのは **拡張を load した run の構造化 prompt** だけである。拡張が `systemPrompt` を返して強制本文になった run (`buildSystemPromptState` が `{ content }` を返す組み立て) では、handler も `sections["model"]` の書き込みも走るが、host は provider へ送るとき `_installAgentForcedPromptProjection()` が system message をその本文に置き換えるので節は届かない。拡張を load しない `rlm` 子セッション (子の model 節は親が渡した物理モデルから host が出る) では handler そのものが在らない。
- 効果: 振り分け先が同じ run 続きなら節の内容も変わらず、system prompt の section diff を無駄に動かさない。

### D3: 登録は routing の新モジュール `routing/model-section.ts`、entry で単独の `attempt` を増やす

- Option A (却下): `registerDualModelRouting()` の中に handler を足す。route() は送信先を決めるだけでプロンプトへ手を入れないという今の形が崩れ、`test/routing-register.test.ts` の全ケースが `model` 節の書き込みを伴う。
- Option B (却下): routing と同じ `optional("model routing", …)` の成功分支の中で呼ぶ。節の登録が throw すると routing 全体の degraded 通知になり、登録済みの router を残したまま entry が代替 phase (`fallbackRoutingPhase`) を後続レイヤへ渡す不整合が残る。
- Option C (採用): `registerRoutingModelSection(pi, { phase, readSettings })` を新設し、`packages/spirits/src/index.ts` で routing が代替 phase を返さなかったときだけ、**別の `attempt(...)`** で呼ぶ。購読は `harness/intent/prompt.ts` (`optional("intent before propose", …)`) の後ろに置く。こうすると既存の `test/extension-degradation.test.ts` の「intent subscription を拒否する host」が今後も intent を落とし、節の登録だけが落ちる場合は code-mode 節・intent 節・verify 節が生きたまま model 節だけ欠ける。
- 対価 (継ぎ目 N-1/N-2): 増えるのは routing 層の module 1 本 (`registry:layer-members` は登録済みディレクトリなので変わらない) と `before_agent_start` の購読 1 本で、新しい層・interface・設定 switch は足さない。定義と呼出のためだけの options 型も `registerRoutingModelSection` の signature に inline で書き、公開 interface を増やさない。得るものは、route() の signature を変えずに、節が routing の位相と設定と同じ源を読むこと。
- 撤回条件: host が `_promptModel()` を振り分け後の物理モデルへ変えるか、handler の `systemPromptOptions.model` 書き換えが効くようになったら、`routing/model-section.ts` とその登録を消す (key の上書きも不要になる)。bump の実測で確認し、design に結果を追記する。
- 層: `routing/` は `registry:layer-members` の登録済みディレクトリなので正本の層一覧は変わらない。新函数の本体が既存と一致しないので `registry:duplication` の基数も動かない (1.8.0 bump の task 2.1 と同じ実測)。
- 他レイヤの `before_agent_start` (`verify/prompt.ts`、`commands/apply-prompt.ts`、`harness/intent/prompt.ts`) は別の key を書くので順序依存は無い。

### D4: 送信先は `resolveRequestPlan` を route と同じ入力で解く

fit gate の揃え方 (`register.ts`) を base にするが、`previous` の源だけ route に寄せる (2026-12-15 の実測)。

```ts
const step = phase.step();
// route が `findLatestResponse()` に渡す会話そのものを読む (投影済みで、履歴から除外された応答は含まない)
const previous = latestSuccessfulModel(answeredEntries(ctx), ctx.modelRegistry).model;
const plan = resolveRequestPlan({
    ...(step ? { step } : {}),
    settings: readRoleSettings(),
    phaseRole: phase.current(),
    lookup: ctx.modelRegistry,
    ...(previous ? { previous: { model: previous } } : {}),
});
```

- `answeredEntries` は `ctx.sessionManager.buildSessionProjection()` の projected entries のうち `messages` に assistant を残す source だけ newest から返す。同じ projection が `_installAgentRequestProjection()` を経て `resolveModel(...)` に渡るので、route が実際に見る応答と集合が揃う。`buildContextEntries()` は keep 範囲だけを返し `context_edit` (`replacement: null`) の除外を反映しないので使わない (host の公開 export を bare specifier で読む方針は変えない)。fit gate の branch ベースの読み方は変えない (収容量の判定は会話全体を対象にする既存の契約)。
- `sessionThinkingLevel` は `plan.model` に効かない (`thinkingLevel` のみに効く) ので渡さない。
- `resolveRequestPlan` を呼ぶ規則 (step 設定 > ロック > phase、strong 対象 → normal の walk: `models.normal` → pi の既定 → 直近の成功モデル) を新しく書かない。route() と同じ入力の揃え方にしないと同じ run で違うモデル名が出る。
- 節の文は `plan.model` の `{id, name, provider}` から D2 の書式で組み立てる。文字列テンプレートは新モジュールのファイル局所定数にする (1 箇所のみの固定値)。

### D5: 上書きしない条件

- セッションが物理モデルを直接選んでいる (`isRoutingModel(ctx.model)` が false)。
- `plan.model` が無い。route() 自身がエラーで終えるリクエストなので、節だけ先に入れる意味が無い。最新の compaction で `previous` が落ちた場合と、keep 範囲内の唯一の成功応答が `context_edit` で会話から除外されている場合を含む (spec Scenario)。
- routing layer が degraded (`index.ts` の `optional()` が routing を登録しなかった) — 呼ばれる側が在らないので handler も無い。

### D6: 節の文型は host の実装から写し、恒久テストにはしない

`You are powered by the model ${name} (${details}).` と `${details}` の 2 形を新モジュールに置く。根拠として、1.1 の probe が示した解決先 (`node_modules/.bun/@earendil-works+pi-coding-agent@1.10.0*/node_modules/@earendil-works/pi-coding-agent/dist/core/system-prompt.js`) の `renderModel` を grep して 1 行写すタスクを置き、host の実装を import しない。host が文型を変えた次の bump ではこの節の差出が崩れるので、その旨を実測の記録に残す (自動検査は増やさない)。

### D7: overlay 版は `1.10.0-spirits.1`、overlay SHA256 は展開済み配布物から実測する

`HostDescriptor.identity` が `1.8.0` のときと変わらないなら n を上げない (1.8.0 bump と同じ規則)。overlay SHA256 は公式 tarball を展開した **`<展開先>/pi/package.json`** (host descriptor の `packageDirName` は `pi`) に対して `readAndCreateOverlay("<展開先>/pi")` が返す値を写す。参考値 `5e2a9a69…` は実測で確かめる。

### D8: 手順 7b の照合は差分だけを評価し、恒久項目を増やさない

`1.8.0` の記録 (options 42 語、command words 7 語、`GUARDED_OPTIONS` 5 語) を基準に `pi --help` を読む。**追加・削除だけでなく、残った語の表記・意味の変更** (例: 1.6.0 → 1.8.0 の `--session-dir` と `SPIRITS_CODING_AGENT_DIR` の説明拡張) も差分として 3 分類表 (host が食べる / 起動役が予約する / 利用者に透過) と判定表へ当てる。照合漏れ = 追加・変更の語が判定表に 1 行も無いこと、反映漏れ = 変更要なのに解決規則・`GUARDED_OPTIONS`・`commandWords` のどれも変えていないこと。語表等を変えた場合は bundle と起動役を再生成し、その語に限って `spirits <語>` と `<host> <語>` を両方やり直す (手順書 7b の規則)。恒久の検査要求は `host-upgrade` の spec に増やさない (1.8.0 bump の D5 と同じ判断)。

### D9: 作業は今の作業ツリーで行い、専用 worktree を作らない

- Option A (却下): `upgrade-pi-host-1-8-0` の D7 と同じ専用 worktree。今回の依頼は「作業は今の作業ツリーで行う」で明示されている。
- Option B (採用): 作業ツリーで install して bun.lock を更新する。開始時に `bun.lock` へ無関係な差分があれば手を付けず報告して止まる (他のセッションの宣言外 drift を取り込まない)。

### D10: 検証用版は直前リリースより大きくし、host 版表示は隔離一式を据えた後に取る

- 自己更新 smoke は `decideUpdate(installedVersion, latestVersion)` が `"newer"` になると何も差し替えない (`packages/spirits/src/update/version.ts`)。直前リリースは `spirits-v0.9.4` なので、検証用版はそれより大きい 1 つの値に揃える (bundle・manifest・起動役・smoke)。
- 起動役の `<binary> -- --version` は managed 一式の解決を要する。`current` が無いと自身のリリース (`spirits-v<検証用版>`) を取りに行くので、**隔離環境へ一式を据えた後**に手順書の `env -i … HOME=<iso>` の形で実測する (5.2 → 5.3 の順)。

## Risks / Trade-offs

- [Risk] run の途中で応答モデルが変わると節が古い (`before_agent_start` は run 開始時に 1 度)。具体的には fit gate の ahead compaction が別のモデル先で走り、strong が使えなくて normal へ落ちる行が同じ run に在り得る。→ Mitigation: 次の run で正される。意図的な範囲 (Non-Goal)。run をまたぐと `/model` や role lock の変更も次 run の節に現れる。
- [Risk] `before_agent_start` を通らない run (nudge 継続、host が event を skip する経路) では host が作った `model` 節が仮想モデル名のまま残る。→ Mitigation: `verify/prompt.ts` が同じ接受を文書化しているとおり、節が無いだけで壊れる動作は無い。同一セッションの前の run が書いた節は transcript に残り、section diff はそれから作る。
- [Risk] host が `renderModel` の書式を変えると上書き文がずれる。→ Mitigation: 模板を 1 モジュール 1 箇所に集約し、bump 時に dist を grep して写すタスクを実測として残す (D6)。
- [Risk] `pi-tui@1.10.0` は main screen の line cache を content + width キーに変える (`tui-main-screen.d.ts`)。spirits の branding ヘッダ・role パネル・TODO 折叠の描画に影響し得る。→ Mitigation: 手順書の tmux 対話検証 (ヘッダ、`/spirits-clear` の境界、`tsrepl` セル、`/spirits-role` の行順と badge 追従、折叠キー) をそのまま通す。新しい検査は足さない。
- [Risk] 1.10.0 の Breaking「`codemode` tool's `reachesTools` returns no tools」。通常 CLI は built-in codemode を load するので (`--no-extensions` で消える / 既定は inactive)、`--tools +codemode` や MCP を併用する利用者には遅延 namespace の宣言を要求する挙動へ変わる。spirits は tool の `exposure: "codemode"` を使うが `reachesTools` は使わない (`packages/spirits/src/harness/tools.ts`)。→ Mitigation: 新しい検査は足さず、上流文言を実測の記録に載せ、tmux 検証で spirits の `tsrepl` と harness tool の露出がそのまま効くことを確認する。ランナーの通常 launchCommand は `--no-extensions` なので、この経路の証拠にはならないことを記録に書く。
- [Risk] `codemode.inlineBudget` の既定値変更 (3000 → 0) が、`1.8.0` から上げた既存 agent dir の `settings.json` にどう現れるか。→ Mitigation: tmux 検証は新しい agent dir を使うので初回起動の観察だけ残す。既存データへの影響を調べる検査は追加しない (Non-Goal)。
- [Risk] 自己更新 smoke は直前リリース `spirits-v0.9.4` の起動役を network 経由で取ってくる。使えない環境では手順書の慣例どおり外部受領に回して未実行として残す。

## 解決済みの前提 (未決ではない)

- **非対話の run も同じ handler を通る**: print / json は `runPrintMode` → `session.prompt()` → `_prepareRun()` → `emitBeforeAgentStart()`、rpc も `session.prompt(command.message, …)`。節の上書きは対話限定ではない (根拠は dist の静的確認。tmux 検証は対話 pane なので、この差は記録に留める)。
- **`rlm` の子セッション**: 拡張を load しないので model 節の handler も通らず、子の model 節は親が渡した物理モデル (`createChildModelResolver` の解決結果) から host が出る (D2 の範囲)。
- **`radiusIntroShown`**: `1.10.0` の interactive-mode は `RADIUS_INTRO_ENABLED = false` で、`getRadiusIntroShown()` を読むことも `setRadiusIntroShown()` を呼ぶこともない。既存 agent dir の settings に新しい書き込みは期待しない。
- **system prompt の断片再生**: pi-ai 1.10.0 の `getCurrentSystemMessage()` は section を name でマージし、`getSystemMessageText()` は非 null の本文を並べる。`null` (削除) を足さない限り既存の追加節は消えない。

## Migration Plan

1. 開始の確認 (bun.lock の gate、候補の門の実測)。
2. devDependencies を `1.10.0` に pin して install → `cd packages/spirits && bun run check` が 0 件。失敗時は `packages/spirits/package.json` と `bun.lock` を **対で** 戻す (片方だけ残すと次の実測がどの版に対して取られたか分からなくなる)。
3. routing の `model` 節を実装し (D3 の `attempt` 登録)、単体テストを追加。
4. 公式 tarball を取得・照合・展開 → `PINNED_PI` を更新 → 版と SHA256 を期待値に持つテストを追従。
5. bundle と manifest を再生成 (検証用版は `0.9.4` より大きい) → 公式モードの互換性ランナー (一次) を通す。
6. 起動役をビルド (`<検証用版>`) → 隔離環境へ一式を据える → その一式で `<binary> -- --version` の host 版を実測 → tmux 対話検証 (新しい agent dir の初回起動に intro がない観察を含む) → 手順 7b の照合 → 自己更新 smoke。
7. ルートの `bun run check` と `bun test`、CI 相当の `scripts/test-clean-env.sh` (skip された suite を成功に数えない)。
8. 手順書と README / docs の記録値を `1.10.0` の実測へ更新。
9. (tasks にしない) 承認済み commit の clean な作業ツリーからの正式な再測定 — Workflow follow-up にコマンドのみ。
