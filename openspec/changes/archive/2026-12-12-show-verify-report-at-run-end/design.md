# Design

## Context

動機は proposal を参照する。設計に効く現状だけ書く。

- 保存済み本文はツール結果の内容として既に運ばれている（`packages/spirits/src/verify/tool.ts` の成功時の `saved: <path>\n\n<body>`）。欠けているのは TUI での可視化だけ。
- 固定ホスト pi 1.8.0 の dist で確認した表示規則: `modes/interactive/components/tool-execution.js` は `FALLBACK_PREVIEW_LINES = 10` を持ち、`renderResult` を持たないツールは `expanded` でない限り先頭 10 行＋「残り N 行は展開」を描く。`hasRendererDefinition()` はツール定義があれば真なので、spirits のカスタムツールはこの 10 行フォールバックに乗る。全文を描く `formatToolExecution()` はツール定義が無い場合の経路で、登録ツールでは通らない。
- 同じ要求を既に満たしている実装がある: `packages/spirits/src/harness/intent/transcript.ts`（`intent.md` の画面表示）。`registerEntryRenderer` を購読より先に登録し、`agent_before_settle` で `ctx.mode !== TUI` を弾き、`appendEntry` した session entry を `Box` + `Text(path)` + `Markdown(content)` で描き、`expanded` を無視して常に全文を出し、例外は `undefined` を返して run を巻き込まない。run 単位の重複排除は `shown` Set とセッション記録の走査の二段。
- run の同一性として既存の道具はある: `packages/spirits/src/routing/phase.ts` の `runId()`（意図表示はこれで 1 run 1 回を決めている）。ただしこれは **ステップ instance** の識別子で、ステップが走っていないと `undefined` になる。深い検証は `continuing: false` なので自分の settle でステップが閉じ、その後の素の入力の run はステップなしで走る（`save-worked-after-the-step-closed` が実測している経路）。検証側は現在 `Pick<RoutingPhase, "step" | "stepStartedByInput">` しか見ていない。
- 検証の状態は窓単位である `SaveWindow`（`verify/register.ts`）にある。`modelSaved` は検証の窓に対する真偽で、run 単位ではない。

## Goals / Non-Goals

Goals: 保存成功の run に限り、run の終端で disk のファイルを画面に出す。既定の検証と深い検証で同じ規則。TUI 限定。保存規則には触れない。

Non-Goals: ツール結果行の表示を変えない。host のツール出力の切り詰め一般を変えない。自動保存・中断・失敗時の表示を変えない。表示の折畳み・スクロール・上限の UI を作らない。

## Decisions

### 1. 表示の担い手をツール結果行から run 終端の session entry へ移す

採用: `appendEntry` + `registerEntryRenderer` のブロックを run 終端に置く。session entry は LLM のコンテキストに入らない（意図表示で実証済み）。

代替: 保存ツールに `renderResult` を追加してツール結果行に全文を描く。明示保存の経路にしか効かず、自動保存・中断・フォールバックで表示規則が分かれる。ツール行は折畳み前提の領分で、`expanded` を無視すると展開操作の意味が失われる。利用者が「ツール行は 10 行プレビューのまま」を選んだため、こちらを採用する。

撤回条件: host がツール結果行に全文を描く仕組みを公開し、自動保存・中断・失敗で表示規則を分けずに済むようになったら、このブロックを外してツール結果行へ戻す。`FALLBACK_PREVIEW_LINES` に依存する限り外さない。

表示の担い手が移ることは、互換ランナー `scripts/managed-pi-compat/verify-report.ts` が持つ「TUI はツール結果行に全文を出す」という host 1.6.0 の計測申告の実態も変える。この申告の更新は本変更で扱う（tasks 5.3）。

### 2. 本文はメモリから再現せず disk から読み戻す

採用: run の終端で保存先パスのファイルを読み、その内容を描く。画面に出るものが disk の実体と一致する。

代替: ツールに渡された本文をメモリに保持して描く。フォールバック先へ書かれたケース、書き込み後のファイル実体との対応が間接になり、画面とファイルが食い違う余地が残る。

同じ変更で、兄弟要件「レポート本文は保存の先にチャットへ出さない」も MODIFIED で改訂する。旧文の「画面の検証レポートはツール結果から作り」は TUI の新しい出所と合わないため、出所をモード分担で書き直す: TUI はこの run 終端の読み戻し、RPC と JSON は保存成功時のツール結果イベントが運ぶ全文である。片方の要件だけを直すと、archive 後の同じ capability が画面レポートの出所を 2 つ主張する。

### 3. 描画する run の判定は「この run で保存手段が成功したか」を run 受受で数える

採用: 窓に **保存受受** `pendingDisplay: string | undefined`（この run が保存した最後の保存先）を持つ。保存ツールだけが書き、`agent_before_settle` が読んで**即消費**し、`agent_settled` は成果を問わず消す。「run の終端」は境界そのものだから、受受を境界で消費すれば run スコープが定義され、run の識別子は要らない。

根拠: 自動保存された run は本文 = run の最終回答として画面に出ている。中断された run も応答が画面に出ている（保存は途中版）。保存に失敗した run は理由と本文が失敗時に表示済みで、SKILL.md がモデルに本文を出させる。これらに出すと二重表示になる。いずれも受受を書かないので、この 1 フィールドがそのまま gate になる。

`runId` 鍵（`Map<runId, path>`）で最初に実装したが、**run の同一性を外部から読む限りステップの走っていない run を鍵づけできず、深い検証のステップ閉鎖後の保存が画面に出ない**（その run では `phase.runId()` が `undefined`）。これは仕様「保存が成功した run の終端で保存先を読み戻す」に反するので、識別子を読まない本案に置き換えた。置き換えで消えるもの: `SaveWindow` の Map、`transcript.ts` の `shown` Set・セッション記録の走査・entry の `runId`・`routing` への型依存。

代替 1: 窓の `modelSaved` を流用する。窓単位なので、督促で続いた run や 2 本目の run で真が引継がれ、表示すべき run に出ない。
代替 2:  unnamed run 用に別キーを足す（ステップなしの run を数える等）。run 境界の数を数える読み方になり、Decision 5 が避けた方向なので却下。

フォールバック保存は出さない側に置く。明示保存が失敗した深い検証の run は、run の境界で spirits がその本文をフォールバック保存する（`verify/register.ts` の `writeRunReport` が `failedBody` を書く）。disk にファイルが出来ても、画面には失敗理由と本文が既に出ており、フォールバック保存先は既存の告知が 1 回伝える。したがって run 単位の記録はモデルの保存手段の成功だけを受け取り、フォールバック保存は入れない。

### 4. 境界は `agent_before_settle` だけ

意図表示と同じ。中断 run を描かないので `agent_settled(aborted)` には配線しない。代替: 中断にも描く。中断 run の応答は画面に既にあるため二重表示になり、却下。

### 5. 頻度 1 run 1 本の重複排除は「境界が受受を消費する」で決める

意図表示のような重複排除（メモリ側 Set + セッション記録の entry 走査）は持たない。同じ run に境界が複数回来ても（pi の自動リトライ、督促の継続）2 回目は受受が空なので append しないし、run をまたいでも消費済みの受受は残らない。識別子も位置も読まない。

意図表示が Set と記録走査を持つのは、あちらの gate が「この propose はもう出したか」という**過去の状態**であるのに対し、こちらの gate が「この run が保存したものをまだ出していないか」という**今この走受にあるか**だからで、後者は消費で決まる。

代替: 意図表示と同じ二段（runId 鍵 + 記録走査）。Decision 3 のとおり run 識別子に頼る形になるので却下。位置ベース（最新の step レコードより後）は意図表示の設計で既に二度破綻している読み方なので、こちらも使わない。

### 6. 保存失敗・拒否時の本文表示は従来どおりモデルが担う

ツール結果と stderr 経路、および SKILL.md の「拒否・失敗時は本文を画面へ出す」手順を変えない。表示の新設は成功系だけに関わる。

### 7. 固定値は `src/constants.ts` に置く

session entry の型名、ブロック見出しの文言はソース直書きではなく constants に置き、意図表示の `INTENT_TRANSCRIPT_ENTRY_TYPE` と並べる。

### 8. 層は `packages/spirits/src/verify/` に置く

新規ファイルは `verify/` に置き、意図表示（`harness/intent/`）を import しない。`verify` は `harness` の兄弟層で互いに依存できない（規約正本 `docs/architecture/convention-registry.md` の `registry:layers`）ため、意図表示のコードは参照するが取り込まない。新規ファイルの層所属は `registry:layer-members` の `packages/spirits/src/verify/` プレフィックスで解けるので、登録の追記は要らない。

### 9. `verify` 層に `host:pi-tui` を許可する（規約正本と検査を同一変更で更新する）

ブロックの描画には `@earendil-works/pi-tui` の `Box` / `Text` / `Markdown` が必要だが、`@earendil-works/pi-coding-agent` はこれらのコンポーネントを再exportしていない（公開 `index.d.ts` に載ることを確認済み）。現状の規約正本は `spirits:verify` の許可を `host:pi-coding-agent` のみに絞っており（`registry:layers` と本文の「`routing` と `verify` はホストのうち `host:pi-coding-agent` のみを許可」）、このままでは新規ファイルの import が規約検査で落ちる。

採用: `registry:layers` の `spirits:verify` に `host:pi-tui` を加え、同じ変更で本文（層の記述と host 依存の例外文）を更新し、検査に「verify は pi-tui を import できる」ケースを `commands may import pi-tui` と対で追加する。

代替 1: pi-tui を使わず `Component` を自前で実装する。語の折返しと markdown 描画を再実装することになり、意図表示と同じ見た目を得られない。
代替 2: 表示を `harness` 層に置く。`harness` は両ホストを許可されるが、検証の状態（保存成功・run・対象）を持つ `verify` と兄弟層であり、検証の窓の知識を `harness` に移すか層を超えて共有することになる。保存規則と表示を同じ層に残すほうが後段非依存の規則に素直。
代替 3: エントリ層（`src/index.ts`）に置く。両ホストを許されるが、機能実装を起動役へ移すことになり層の目的に反する。

## Risks / Trade-offs

- [Risk] 数百行のブロックがスクロールバックを圧迫し、resume / `/reload` でも再描画される → Mitigation: 上限は設けない（意図表示と同じ）。tmux 実機確認で視認性を測り、実運用で困れば次変更で上限を判断する（Open Questions）
- [Risk] 読み戻した本文の制御文字が TUI 描画を壊す → Mitigation: 保存失敗時の表示で既に使う無害化を画面境界にも適用し、改行は保つ。ファイルは生のまま変えない
- [Risk] ホストの `appendEntry` / `registerEntryRenderer` の公開面が将来変わる → Mitigation: 意図表示が同じ API を本番で使っており、破綻すれば意図表示と同時に気づく。版更新は `docs/spirits-host-upgrade.md` の手順対象
- [Risk] 1 run に 2 本保存したとき、最後以外が画面に出ない → Mitigation: 仕様で「最後に保存されたファイル」と明記。各行のツール結果行に保存先は残る
- [Risk] 受受はメモリのみなので、保存後にプロセスが run の途中で死ぬとブロックは出ない → Mitigation: 出さない方向の失敗であり、二重表示の経路は作らない。レポート自体は disk に残っていて告知が保存先を言っている（意図表示が同じ方向の失敗を採っている）
- [Risk] continuing な既定の検証では、保存する run ごとにブロックが出る（`runId` 鍵の実装では 1 ステップ 1 本だった） → Mitigation: spec の「1 つの run に高々 1 回」の字面どおり。run ごとに本文が変わるのだから出るべきで、意図表示のような「1 ステップ 1 回」は採らない
- [Trade-off] ツール結果行は 10 行プレビューのままなので、レポート冒頭がブロック直前にもう一度見える → 許容（利用者の選択）

## Migration Plan

データ移行はない。表示は追加のみで、保存・採番・告知の挙動を変えない。ロールバックは登録を外す 1 箇所で、session entry を過去から消す必要はない（描画されない entry は記録として残るだけ）。

## Open Questions

- 描画の上限を設けるか。現状は「上限なし」で実装し、実機確認の結果を持って判断する

（解消）互換ランナーの host 1.6.0 計測申告は本変更で更新する。決め方は Decision 1、作業は tasks 5.3。
