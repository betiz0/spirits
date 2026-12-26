# Design

## Context

`createRlmHostFn` (`packages/spirits/src/rlm/hostfn.ts`) は REPL ごとに 1 本の Promise キュー `tail` を持ち、すべての `rlm` 呼び出しを直列化している。子的実行は `spawnChildSession` (`spawn.ts`) に委ねられ、呼び出しごとに `createTsreplTool` で専用のツールインスタンスを作り、`finally` で `close()` する。モデル発行ツール呼び出しの上限 `RLM_MAX_TOOL_CALLS = 50` と案内文の数値は `depth.ts` に集約され、`guidance.ts` がそれを参照する。

`docs/spirits-design.md` と `docs/decisions/m5-gate.md` は、ハンドルを即時返して後から結果を受け取る非同期 fan-out (`rlm.spawn` / `rlm.collect`) を No-Go と記録している。本変更は 1 つのセル内で `Promise.allSettled` により同期 `await` する範囲に限り、後回収の仕組みを導入しないため、この決定と矛盾しない。

一次根拠は `docs/spirits-design.md` および `docs/spirits-m3-rlm.md`。要件は `specs/rlm/spec.md` と 2 つのスキルの delta spec を参照する。

## Goals / Non-Goals

**Goals:**
- `parallel: true` の呼び出しだけを同じ REPL 内で最大 4 つ同時実行し、既存の直列呼び出し・深度・モデル選択・`rlm_usage` 記録・実行時間上限を保つ。
- 2 つのレビュー系スキルが、対応する tsrepl ツール説明を確認できる環境でのみ、読み取り専用の観点を 3 子へ分担する。

**Non-Goals:**
- 書き込みを伴う子の並列実行、後回収の仕組み、並列数の設定、子のツール追加、子の書き込みを機械的に止める仕組み。
- 重大度・判定・レポート形式の変更、実機モデルの観測、既存のアーキテクチャ規約ベースラインの変更。

## Decisions

### 1. 直列キューと並列スロットを分ける (`hostfn.ts`)

**選択:** 1 つの `createRlmHostFn` インスタンスに、既存の直列用 `tail` とは別に、並列上限 `RLM_MAX_PARALLEL_CHILDREN = 4` のスロットプールを置く。`parallel: true` の呼び出しは空きスロットを FIFO で取得し、取得後に今日と同じ `newChildDurationLimit`・`resolveChildModel`・`createTsreplTool`・`spawn` を実行する。`finally` でスロットを解放し、待機中の次呼び出しへ渡す。

**代替案:** 1 本のキューに同時実行数 4 の制約をかける。この場合、`parallel` 未指定の直列呼び出しが `parallel: true` の子の完了を待つことになり、要件「互いに待ち合わせない」を満たさない。

**理由:** 直列呼び出しの待ち時間と順序保証を変えずに、並列呼び出しだけを同時に走らせるため。深度が異なるインスタンス間ではキューもプールも共有しないため、親子間のデッドロック構造も変わらない。

**中断と失敗:** 各呼び出しは `scope.signal` を聞く。スロット待機中に abort された呼び出しは子を生成せず `RLM_ABORTED_NOTICE` を返し、`rlm_usage` を `aborted` で 1 件記録する。取得済みスロットの呼び出しは既存どおり `AbortSignal.any([caller, timer.signal])` を `spawn` へ渡すため、親セルの中断と timeout は動いている全子へ届く。1 子の例外はその呼び出しの結果に限られ、プールやほかの子を壊さない。`limit` と `childTool.close()` は各呼び出しの `finally` で始末する。

### 2. 同時実行数 4 は `depth.ts` の固定値 (`depth.ts`, `guidance.ts`)

**選択:** 上限 4 を `depth.ts` に定数として置き、`guidance.ts` が参照する。設定ファイルの項目は作らない。

**代替案:** `settings.json` に `rlm.parallelChildren` を追加する。要件が「4 は固定値とし設定は作らない」と定めているため採用しない。

**理由:** 3 観点の分担という用途に対し、固定値で十分かつ設定面を増やさないため。

### 3. `opts.parallel` は真偽値のみ (`hostfn.ts`)

**選択:** `parseArgs` の許可キーを `maxDepth` と `parallel` に広げ、キーの省略と明示的な `undefined` を区別するため `Object.prototype.hasOwnProperty.call(opts, "parallel") && typeof opts.parallel !== "boolean"` を不正引数として既存と同じく `appendUsage("error", null)` の後に例外を投げる。REPL の引数転送は `encodeArgs` / `decodeArgs` が `undefined` の位置を保持するため、セルの `{ parallel: undefined }` をそのまま判定できる。

**代替案:** 真偽値以外も `Boolean()` で解釈する。既存の `maxDepth` 検証と一貫せず、誤った型の受け入れを防げないため採用しない。

### 4. ツール呼び出し上限の引き上げは定数 1 か所 (`depth.ts`)

**選択:** `RLM_MAX_TOOL_CALLS` を 50→100 に変更する。`spawn.ts` の `countsAgainstToolBudget` / `isToolBudgetExceeded` / `budgetSummary` は定数を参照するだけで、ロジック変更は不要。

**代替案:** 並列呼び出しにだけ別の上限を設ける。要件が「すべての rlm で 100」と定めているため採用しない。

### 5. スキルの並列化はモデル向け本文の規則で実現する (2 つの `SKILL.md`)

**選択:** 両スキルの SKILL.md に共通の並列ルールを書き、tsrepl のツール説明に `parallel` の案内があるときだけ、親の準備完了後に 1 セルで `Promise.allSettled` と `rlm(prompt, { parallel: true, maxDepth: 1 })` を使う。案内が無い環境では 1 人で全観点を見る。子へは SKILL.md の絶対パスと読む節名、change の場所、範囲の基準ファイル、観点に要る準備情報だけを渡し、観点本文は写さない。子の禁止と返り値形式を固定し、親が根拠を開いて確認してから採る。failed / aborted / 途中結果の観点は親が自力で見て、子を起動し直さない。

**代替案:** スキル用のオーケストレーション層を実装コードに追加する。新しい層・拡張点を作らず、既存のモデル向け指示だけで実現できるため採用しない。

**分担と順序:**
- `sprt-opsx-review-change`: Phase 1 のみ「A・B」「C・D」「F」の 3 子。Pre-collection、E、Intent の照合、Phase 2 は親が担当。
- `sprt-opsx-verify-deep`: 通常モードのみ「B-2・B-3」「B-4・B-5」「B-7」の 3 子。Phase A → B-0 → B-1(親が 1 回だけ実行、子の稼働中はテストを走らせない) → 子起動 → 残り(B-6、Intent 照合、Phase C、判定、レポート保存はすべて親)。B-4 の Intent 照合は親が担当し、B-7 の子には親が B-1 で取得した規約検査の結果を渡してテストや重複検査を再実行させない。子には verify / d-verify レポートを読ませない。単独実行と再検証モードは変更しない。

両 SKILL.md の `metadata.version` を上げる。

## Risks / Trade-offs

- [Risk] 最大 4 子の同時実行でプロバイダのレート制限やトークン消費が増える → Mitigation: 並列は読むだけの子に限定し、固定 4 スロット、各スキル 3 子、実行時間上限は据え置き、ツール呼び出し上限は 100 回へ引き上げる。
- [Risk] `test/tools.test.ts` は一時ディレクトリ内の tsrepl 子プロセス数を数えるため、子の起動・終了が重なると失敗しうる → Mitigation: 並列動作のテストは注入した偽の `spawn` を使い実プロセスを増やさない。スキル側の検証は本文の静的確認にとどめる。
- [Risk] 親の中断時に複数子と待機中の呼び出しが残り、スロットが占有される → Mitigation: 各呼び出しの `finally` が `childTool.close()`・`limit.stop()`・スロット解放を行い、待機中の abort はスロットを取得しない。
- [Risk] ツール説明に `parallel` 案内が無い古い環境ではスキルが並列化しない → Mitigation: 案内を前提として明示し、無い環境では従来どおり 1 人で全観点を見る経路を残す。
- [Risk] 子の指摘をそのまま採用すると根拠のない判定になる → Mitigation: 親が根拠を開いて確認し、重複整理・重大度・判定・レポートは親のみが行う。

## Migration Plan

設定・状態の移行は不要。`rlm_usage` のフィールドと記録単位、ホストの公開 exports、配布物の構成は変えない。既存の直列呼び出しは `parallel` 未指定のまま同じ挙動を続ける。回退が必要な場合は、本変更が触れた実装・スキル・テスト・ドキュメントの記述を元に戻すだけでよい。
