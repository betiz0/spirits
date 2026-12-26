# spirits M3 設計書: rlm(同期再帰エージェント)

- フェーズ: M3 / 版 v1.1 / 2026-10-08
- 前提文書: spirits 設計書 v0.4(§4.3)、M1 設計書
- 実装確定: `openspec/changes/add-rlm/`(proposal / design / specs / tasks)
- SDK 検証: スパイク記録 `docs/spikes/sdk-agent-session.md` は `remove-pi-fork` で削除 (`git show spirits-fork-final:docs/spikes/sdk-agent-session.md`)

## 1. 目的

REPL セル内から子エージェントを同期的に起動できる `rlm()` を実装し、RLM 的な「コードからの再帰呼び出し」を成立させる。

## 2. 依存関係ルール

**許可:**

- M1 の HostFnRegistry(rlm をここに登録する)。登録の配線とツール説明の合成に限り `src/tools.ts` の `hostFns` オプションを変更し、`repl/` コアのレジストリ方式は変えない
- Pi SDK の `createAgentSession()` 関連 API(実行時の import は `src/rlm/tsconfig.json` で root の `paths` を使って解決する)
- M2 の配布基盤(テストをコンパイルバイナリ上でも回すことは可)

**禁止:**

- M4 の harness(memory/skill)を子セッションへ自動配線しない。M3 の子セッションは「親と同じ tsrepl + 深度+1」だけを持つ素朴なもの。memory 注入の要不要は M4 で判断する
- M5 の非同期 fan-out を見越した公開 API にしない(戻り値は最終回答の文字列のみ。handle 型を乱さないため)

## 3. スコープ

やる:

- `rlm/spawn.ts`: `createAgentSession()` ラッパ(子セッション生成・prompt 投入・最終回答取得・usage 取得・abort 伝播・ツール呼び出し上限)
- `rlm/depth.ts`: 深度の伝播と上限のクランプ、ツール呼び出し予算の判定
- `rlm/guidance.ts`: モデル向けの案内文
- `rlm/hostfn.ts`: 引数検証、深度・モデル判定、直列化と `parallel` スロット、`rlm_usage` の記録
- `rlm()` ホスト関数の Registry 登録(M1 の `hostFns` 拡張点経由。`description` はツール説明へ合成する)
- コスト・トークン集計の親への伝播(`pi.appendEntry` による `rlm_usage` 記録)
- 中断連鎖: 親セッション中断時に active な子セッションへ abort を伝播

やらない:

- 非同期 fan-out / ハンドル返却 / `agent_message`(M5 採否対象)
- 子セッションへの memory/skill 注入(M4)
- 子セッションのモデル変更多態(親継承のみ。opt は M5 以降)

## 4. 設計

### rlm(prompt, opts?)

シグネチャ: `rlm(prompt: string, opts?: { maxDepth?: number, parallel?: boolean }): Promise<string>`

内部動作:

1. 引数を検証する(prompt は空白でない文字列、opts は `maxDepth` と `parallel` だけを持つオブジェクト、`maxDepth` は有限の非負整数、`parallel` は真偽値)。違反は子を生成せず例外
2. 現在深度 d と適用中の上限 L を判定し、`d >= L` なら上限値を含むガイダンス付きの例外(「問題を分割せず、この層で処理せよ」)
3. 親の `ctx.model` が未設定なら例外
4. `parallel: true` なら並列スロット(最大 4、固定値)を取得し、それ以外は同じ REPL の先行呼び出しを待つ(直列化。待機中の abort は子を生成せず中断旨で終了)
5. 子のモデルを決める(直列化キュー・並列スロットの待ちの**後**。位相・設定・直近の成功応答を、子が実際に始まる時点の値で読む):
   - 親が物理モデルを選択していれば、そのモデルをそのまま子に渡す
   - 親が仮想モデルを選択していれば、親の側で物理モデルへ解決する。`spirits/auto` はロール位相が strong で strong の対象が解決できれば strong の対象、それ以外は normal の対象(既定モデル、使えれば直近の成功レスポンスの物理モデル)で、判定はリクエストと同じ対象解決を使う。子の解決では通知しない
   - 解決できない場合、仮想モデルを子に渡さず、子を生成せず、試みたロールと不足する設定を名指す例外をセルへ返す(子側のプロバイダエラーとして現れない)
6. `createAgentSession()` で子セッション生成:
   - `SessionManager.inMemory(cwd)` で子を**インメモリ**とし、セッション一覧に残さない
   - 5 で決めたモデル(親に thinking level があればそれも)を子に渡し、cwd を共有する
   - ツール構成は `tsrepl`(深度+1 で Registry 登録された REPL)のみ。親の REPL 変数は**引き継がない**(コンテキスト分離。Prime Agent の「子は Python 状態にアクセスできない」設計に準拠)
   - 拡張・skill・プロンプトテンプレートを読み込まず、AGENTS.md などのコンテキストファイルは読み込む
   - 認証は親と同じエージェントディレクトリの認証情報・モデル定義と環境変数に限る。`--api-key` と拡張が登録したプロバイダは継承しない
7. prompt を投入し完了を await(同期)。子の最終アシスタントメッセージを返却
8. 呼び出しごとに `rlm_usage` カスタムエントリを 1 件、ルートセッションへ記録
9. 親の abort シグナルを子に接続し、abort の完了を待ってから子を破棄(dispose)する

### 深度伝播の方式

深度と上限は `createRlmHostFn` の**クロージャ**に保持し、`HostFnEntry.description` に `buildRlmGuidance` の案内文を設定する。子セッションの tsrepl を登録する際に「親深度+1」と子の上限を焼き込む。モデルから深度を書き換えられる経路は作らない。

`opts.maxDepth` はルートからの絶対深度として扱い、呼び出し側に適用されている上限より大きい値は上限へ**クランプ**する(エラーにしない)。ルートの上限は 2 で固定し、M3 は変更手段を提供しない。

### 直列化と `parallel: true`

`createRlmHostFn` のクロージャに Promise キューを 1 本持ち、`parallel` 未指定または `false` の `rlm` 呼び出しを同じ REPL(同じインスタンス)で 1 つずつ**直列**に実行する。`parallel: true` は別の固定 4 スロットのプールを使い、読むだけの子を最大 4 つまで同時実行して 5 つ目からは空きを待つ。直列キューと並列スロットは互いに待ち合わせない。深度の異なるセッションのキューとプールは共有せず、親の `rlm` が子の完了を待つ間に子の `rlm` が孫を起動してもデッドロックしない。待機中の呼び出しは `scope.signal` の abort で子を生成せず、中断旨の文字列で resolve する。

### 子セッションの中断

`spawn` には、親セルの中断シグナルと実行時間上限のタイマーを連結したシグナル(`AbortSignal.any`)を渡し、abort 時に実行中の子へ `session.abort()` を呼ぶ。`abort()` の完了を待ってから `dispose()` する。セルに `timeout` を指定した場合はセル側の打ち切りが効き、親の中断と上限の区別は連結した側のどちらが発火したかで取る。中断時のセルの結果は tsrepl の既存の中断・timeout のエラーに従う。

### タイムアウトとコスト上限

- 1 回の `rlm` 呼び出しの子実行時間に `RLM_MAX_CHILD_DURATION_MS`(既定 600000ms。`<agentDir>/settings.json` の `rlm.timeoutMinutes` が正の整数分のとき優先する。未設定・不正は既定で、その値は入れ子の rlm ホスト関数にも伝播する)。超えた時点で子を中断し、その完了を待ってから、上限の値を含む例外を投げる(セル内で catch でき、`rlm_usage` は `outcome: aborted`、中断時点の tokens、戻りまでの `durationMs` で記録する)。直列化キュー・並列スロットの待機時間は上限に含めない(タイマーは自分の番になってから開始する)。上限のタイマーが火を上げた後でも子が `completed` で戻った場合は、その最終回答を返し、`outcome` は `completed` のままにする
- 1 rlm 呼び出しあたりの子のモデル発行ツール呼び出し回数を `RLM_MAX_TOOL_CALLS`(既定 100)で制限する。`parentToolCallId` を持たない `tool_execution_start` だけを数え、101 回目で子を abort して、上限超過の旨と部分テキストを途中結果サマリとして返す

### コスト・トークン集計

`rlm` の呼び出し 1 回につき `rlm_usage` カスタムエントリを 1 件、ルートセッションへ記録する。フィールドは `depth`(子の深度。呼び出し側 +1)、`sessionId`、`provider`、`modelId`、`tokens`(input / output / cacheRead / cacheWrite / total)、`cost`、`durationMs`(呼び出し開始から戻るまで。直列化・並列スロットの待機を含む)、`outcome`(`completed` / `aborted` / `budget` / `error`)。子を生成しなかった呼び出しも `error` または `aborted` として記録する。実行時間上限での中断は `aborted` に入り、上限による中断かどうかは例外の文と `durationMs` で見分ける(`outcome` に新しい値は足さない)。

`provider` / `modelId` は**子セッションに実際に渡したモデル**である。子を生成しなかった呼び出し(引数の不正、深度上限、親のモデル未設定、子のモデルの解決失敗、子セッション生成の失敗、生成前の中断)は、親が物理モデルでも仮想モデルでも null を記録する。記録の有無は `sessionId` が null かどうかと一致する。子の生成に失敗したときの例外文には、試みた物理モデルの `provider/id` を含める(記録には残らない情報のため)。

これは `fix-managed-rlm-child-model` 以前の記録の意味と異なる。旧実装は**親の選択**を記録していたので、`spirits/auto` を選ぶ親の子は常に `spirits` / `auto` と記録され、どの物理モデルに落ちたかを後から判別できなかった。同じ JSONL をまたいで両方の記録が混在する。親の選択との対応はセッションの `model_change` エントリと pi の振り分け状態(`pi.virtual-model-state`)から見られる。新記録は「実際にいくらのモデルがどれだけ走ったか」の集計に使える。

集計規約は「ルートセッション自身の usage + そのセッションの JSONL にある全 `rlm_usage`」。子は**インメモリ**で自身の usage だけを含むため二重計上は起きない。`rlm_usage` は LLM コンテキストへ送らない。

## 5. SDK 検証タスク(M3 冒頭で実施)

上記の SDK 検証記録に、Bun 1.4.2 + 実プロバイダで次を確認したと書いた(すべて成功。Pi のソースへの変更は不要)。

1. 拡張内から子 AgentSession を生成し、custom tsrepl を登録して prompt を実行できる
2. 子の usage を `getSessionStats()` で取得できる
3. `session.abort()` で実行中の子を止められる
4. `src/rlm/tsconfig.json` により、pi 実行時 import が `bun test`・ソース起動・`-e` 起動で解決できる
5. `noExtensions` / `noSkills` / `noPromptTemplates` のローダーでも custom tsrepl が有効で、コンテキストファイルが読み込まれる
6. `pi.appendEntry` のカスタムエントリがメッセージ列に含まれない

## 6. テスト計画

| # | ケース | 期待 | 対応 |
|---|---|---|---|
| 1 | `await rlm("2+3は?")` | 子の最終回答が文字列で返る | `test/rlm-cell.test.ts` / `test/rlm-hostfn.test.ts` |
| 2 | 深度 2 のセッションが `rlm` を呼ぶ | 上限 2 を含む深度エラー + ガイダンス | `test/rlm-hostfn.test.ts` |
| 3 | 子から親 REPL の変数を参照 | 不可(未定義エラー)であること | `test/rlm-hostfn.test.ts` |
| 4 | 子セッションの usage 記録 | `rlm_usage` エントリがルート JSONL に存在 | `test/rlm-hostfn.test.ts` |
| 5 | 子実行中に親を中断 | 子も中断し、セルは tsrepl の中断エラー | `test/rlm-spawn.test.ts` / `test/rlm-cell.test.ts` |
| 6 | ツール呼び出し回数上限超過 | 打ち切り + 途中サマリ返却 | `test/rlm-spawn.test.ts` |
| 7 | 引数検証と `opts.maxDepth` のクランプ | 子を生成せず例外 / 子の上限が継承値以下 | `test/rlm-depth.test.ts` / `test/rlm-hostfn.test.ts` |
| 8 | 直列化と並列実行 | `parallel` 未指定は `Promise.all` でも子は同時に 1 つ、`parallel: true` は最大 4 つ同時実行 | `test/rlm-hostfn.test.ts` |
| 9 | interactive smoke(完了条件) | 実プロバイダで再帰・中断・timeout・usage を確認 | `.pi/skills/interactive-testing.md` |

## 7. 完了条件

- REPL 内で `rlm()` による再帰呼び出しが安定動作(深度 2 までの入れ子を含む)
- 上記テスト全件パス
- `bun test` と `bun run check` が成功し、`openspec validate add-rlm --strict` が成功する

## 8. リスク

- **SDK API の変動**(上流は活発開発中)→ spawn.ts を薄いラッパに集中させ、API 差分の吸収を 1 ファイルに限定
- **子セッションのコスト錯綜**: 親子で同時に課金計上され二重計上に見える可能性 → `rlm_usage` に `depth` を含め、「ルートセッション自身の usage + 全 `rlm_usage`」を集計規約として README 化
- **直列化による待ち時間の合計**: 複数の `rlm` を呼ぶセルで timeout に達しやすい → 案内文に「未指定時は直列で待ち時間が合計される」と明記し、読むだけの子には `parallel: true`(最大 4 つ同時実行)を案内する
- **子の 1 ターンが長い場合**: 実行時間上限で打ち切られ、消費済みのトークンが無駄に見える可能性 → 案内文に「委譲を分割する」「子に結果をファイルへ書かせてパスだけを返す」を記載し、`outcome: aborted` の `durationMs` と tokens を集計していた。非同期 fan-out は M5 のゲートで No-Go となり、上限の再設計はそこに委ねられたままになっていたが、既定を 600000ms へ引き上げ、`rlm.timeoutMinutes` で設定できるようにして対応した(経緯は docs/decisions/m5-gate.md)
- **第三者拡張が登録した provider のモデルは、子側が認証を解決できないため子の対象にしても応答しない**: 子は `ExtensionContext.modelRuntime` を持たず(上流 issue まま)、`agentDir` の `auth.json` / `models.json` と環境変数から自分で認証を解決する。拡張が `registerProvider()` で生やした provider はそこに見えないので、親がそのモデルを選んでいると子側で `No API key found for <provider>` になる。解決は親の側で行うが、認証の可否は親から判定できないため、このケースは受容してエラー文に認証解決の場所を残す
