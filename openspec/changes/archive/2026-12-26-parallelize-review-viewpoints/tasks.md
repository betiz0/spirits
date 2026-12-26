# Tasks

## 1. 子のツール呼び出し上限の引き上げ

- [x] 1.1 `packages/spirits/src/rlm/depth.ts` の `RLM_MAX_TOOL_CALLS` を 50 から 100 に変更し、`packages/spirits/test/rlm-depth.test.ts` の定数値と 100/101 境界のケース、`packages/spirits/test/rlm-spawn.test.ts` の 100 回ちょうどの完了・101 回目の打ち切り・途中結果サマリのケースを更新する。検証: `cd packages/spirits && bun test` の該当ケースが通る。

## 2. parallel 引数検証と並列実行

- [x] 2.1 `packages/spirits/src/rlm/hostfn.ts` の `parseArgs` に `parallel` を許可キーとして加え、キーが指定されたときだけ真偽値を要求し、真偽値以外(`1`、`"true"`、`null`、明示的な `undefined`)を不正引数として例外にする変更を入れ、`packages/spirits/test/rlm-hostfn.test.ts` にそれらの例外ケースと `true` / `false` の受理ケースを追加する。検証: `cd packages/spirits && bun test` の該当ケースが通る。
- [x] 2.2 `packages/spirits/src/rlm/hostfn.ts` に、直列用キューとは独立した同じ REPL あたり最大 4 スロットの並列プールを実装し、`parallel: true` の 4 同時実行、5 つ目以降の待機、直列呼び出しとの非待ち合わせを偽 `spawn` で確認するケースを `packages/spirits/test/rlm-hostfn.test.ts` に追加する。検証: `cd packages/spirits && bun test` の該当ケースが通り、実 tsrepl 子プロセスを増やさない。
- [x] 2.3 1 子の失敗でほかの子が止まらないこと、親セルの中断と timeout が動いている全子と待機中の呼び出しに届くこと、実行時間上限・深度上限・モデル解決・`rlm_usage` の記録が変わらないことを `packages/spirits/test/rlm-hostfn.test.ts` に追加する。検証: `cd packages/spirits && bun test` の該当ケースが通る。

## 3. ツール説明とドキュメントの案内

- [x] 3.1 `packages/spirits/src/rlm/guidance.ts` に、`parallel` は読むだけの子に使うこと、同時に動く数は 4 つまでで 5 つ目から空きを待つこと、指定しなければ直列であること、子のツール呼び出し上限 `100` を追記し、`packages/spirits/test/rlm-guidance.test.ts` の期待値を更新する。検証: `cd packages/spirits && bun test` の該当ケースが通る。
- [x] 3.2 `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md`、`docs/spirits-design.md`、`docs/spirits-m3-rlm.md` のうち `rlm` の直列と 50 回に触れている文を、未指定時直列・`parallel: true` で読むだけの子を最大 4 つ同時実行・上限 100 回と 101 回目打ち切りへ更新する。検証: 7 ファイルの該当記述が 3.1 の案内と一致することを確認する。

## 4. 2 つのスキル

- [x] 4.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` に、案内がある環境でのみ Phase 1 を「A・B」「C・D」「F」の 3 子へ分担し、Pre-collection・E・Intent 照合・Phase 2 は親が行う規則を書き、`metadata.version` を上げる。`packages/spirits/test/bundled-skills.test.ts` の既存の版番号 assertion(`"1.10"`)を新しい版へ更新し、本文確認ケースを追加する。検証: `cd packages/spirits && bun test` の `bundled-skills.test.ts` の該当ケースが通る。
- [x] 4.2 `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` に、案内がある通常モードのみ「B-2・B-3」「B-4・B-5」「B-7」の 3 子へ分担し、順序を Phase A・B-0・B-1・子の起動・残り、B-1 のテストは親が 1 回だけ行い子の稼働中は走らせない、B-4 の Intent 照合と B-6・Phase C・判定・レポート保存は親、B-7 の子には親が B-1 で取得した検査結果を渡してテストと重複検査を再実行させない、子には verify と d-verify のレポートを読ませない、単独実行と再検証モードは変えないと書き、`metadata.version` を上げる。`packages/spirits/test/bundled-skills.test.ts` の既存の版番号 assertion(`"1.20"`)を新しい版へ更新し、本文確認ケースを追加する。検証: `cd packages/spirits && bun test` の `bundled-skills.test.ts` の該当ケースが通る。
- [x] 4.3 両スキルの共通規則として、親の準備後に 1 セルで `Promise.allSettled` と `rlm(prompt, { parallel: true, maxDepth: 1 })` で起動すること、子へ SKILL.md の絶対パスと読む節名・change の場所・範囲の基準ファイル・観点別の準備情報を渡し観点本文は写さないこと、子の禁止(作成・変更・テスト・担当外指摘)と返り値(場所・問題 1 文・根拠・確信の度合い、問題なし、重大度・ID・直し方なし)、親が根拠を開いて確認し重複整理・重大度・判定・レポートを行い失敗した観点は親が自力で見て起動し直さないことを、`packages/spirits/test/bundled-skills.test.ts` の本文確認ケースで検証する。検証: `cd packages/spirits && bun test` の `bundled-skills.test.ts` の該当ケースが通る。

## 5. 全体検証

- [x] 5.1 `cd packages/spirits && bun test` を実行し、全テストが通ることを確認する。
- [x] 5.2 `bun run check` を実行し、終了コード 0 を確認する。
- [x] 5.3 `openspec validate parallelize-review-viewpoints --strict` を実行し、終了コード 0 を確認する。
