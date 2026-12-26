# Proposal

## Why

初回レビュー(`sprt-opsx-review-change`)と深い検証(`sprt-opsx-verify-deep`)は、読み取りだけの観点を 1 つのモデルが順に見るため、観点が増えるほど待ち時間が伸びる。一方 `rlm` は同じ REPL の呼び出しを常に直列化しており、子ごとに専用の tsrepl プロセスがあるため、読むだけの子を同時に走らせても変数は混ざらない。読むだけの観点に限って並列化し、親が根拠を確かめて判定する責任は変えない。(intent.md Anchor 1)

## What Changes

- `rlm(prompt, { parallel: true })` を追加する。`parallel` は真偽値だけを受け付け、それ以外は既存の引数検証と同じく例外にする。(Anchor 2)
- `parallel: true` の呼び出しは同じ REPL で同時に最大 4 つまで動き、5 つ目からは空きを待つ。4 は固定値で設定は作らない。未指定または `false` は今までどおり直列で、`parallel: true` の呼び出しとは互いに待ち合わせない。(Anchor 3, 4)
- 1 つの子が失敗してもほかの子は止めない。親セルの中断と timeout は動いている子すべてと待機中の呼び出しに届く。実行時間上限、深度、モデルの決め方、`rlm_usage` の記録は変えない。(Anchor 5, 6)
- **BREAKING** 子のツール呼び出し回数の上限をすべての `rlm` で 50 から 100 に上げ、従来 51 回目のツール呼び出しで途中結果を返して打ち切られていた呼び出しが継続するようにする。あわせて tsrepl のツール説明に `parallel` の用途、同時数、未指定時直列を追記する。(Anchor 6, 7)
- 2 つのスキルに共通規則を入れる。tsrepl のツール説明に `parallel` の案内がある環境だけ、親の準備後に 1 つのセルで `Promise.allSettled` と `rlm(prompt, { parallel: true, maxDepth: 1 })` で観点を分ける。子へは SKILL.md の絶対パスと読む節名、change の場所、範囲の基準ファイル、観点に要る準備情報だけを渡し、観点本文は写さない。子は読み取り専用で担当外の指摘をせず、場所・問題 1 文・根拠・確信の度合いを返す。親が根拠を開いて確かめ、重複整理・重大度・判定・レポートを行い、例外・打ち切り・途中結果の観点は自分で見て起動し直さない。(Anchor 8–12)
- `sprt-opsx-review-change` は Phase 1 だけを「A・B」「C・D」「F」の 3 子に分け、Pre-collection、E、Intent の照合、Phase 2 は親が見る。(Anchor 13)
- `sprt-opsx-verify-deep` は通常モードだけを「B-2・B-3」「B-4・B-5」「B-7」の 3 子に分ける。順序は Phase A、B-0、B-1、子の起動、残りとし、B-1 のテストは親が 1 回だけ行い子の稼働中は走らせない。B-6、Intent の照合、Phase C、判定、レポート保存は親が行い、子には verify と d-verify のレポートを読ませない。再検証モードは変えない。(Anchor 14)
- 既存 spec の MODIFIED は矛盾する要件だけに絞り、既存シナリオは消さず名前も変えない。上限の数値だけ 100 と 101 に合わせ、要件文は 500 字以内にする。変更対象は指定の実装・スキル・テスト・ドキュメントに限定する。(Anchor 15)

## Capabilities

### New Capabilities

### Modified Capabilities

- `rlm`: `parallel` の引数検証・同時実行・案内・失敗時の継続と中断伝播、および子のツール呼び出し上限の引き上げ
- `sprt-opsx-review-change`: Phase 1 の観点を読むだけの子エージェントへ分担する規則
- `sprt-opsx-verify-deep`: 通常モードの観点を読むだけの子エージェントへ分担する規則

## Impact

- 実装: `packages/spirits/src/rlm/` の `depth.ts`、`hostfn.ts`、`guidance.ts`。`spawn.ts` は変更しない。子の作成・abort・ツール呼び出し上限の判定は既存の `spawnChildSession` をそのまま使う。
- スキルとテスト: 2 つの同梱 SKILL.md(版を上げる)、既存の `rlm-*.test.ts` と `bundled-skills.test.ts`。新規ファイルは作らない。
- ドキュメント: `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md`、`docs/spirits-design.md`、`docs/spirits-m3-rlm.md` のうち、`rlm` の直列と 50 回に触れている文。
- ホストの公開面への依存(使う exports): 変更せず、既存どおり `@earendil-works/pi-coding-agent` の `createAgentSession` 等を `spawn.ts` 経由で使う。追加の exports は使わない。
- 固定値・配布物への影響: `RLM_MAX_TOOL_CALLS` を 50→100 に変更し、並列上限 4 を `depth.ts` の固定値として追加する。設定ファイル、配布物の構成、ホスト artifact への差分は変えない。
