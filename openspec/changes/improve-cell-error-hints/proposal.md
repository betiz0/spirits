# Proposal

## Why

過去セッションログの概数（依頼値）では、tsrepl のエラー結果393件のうち169件（43%）が `is not defined` / `is not a function` / `undefined is not an object` で、現行の汎用提案だけでは次の修正に必要な名前や型が伝わりにくい。セル実行後のエラー整形を拡張して1回で修正できる情報を返し、往復を減らしたい。

## What Changes

- 既存の `repl/format.ts` の `提案:` 生成を、名前・型・キー名だけを扱うメタデータ検査へ拡張する。`MISSING_GLOBALS` による未提供グローバル専用の提案を重複させず、その優先順位を維持する。
- `is not defined` には、セル間で残る `globalThis` の有効な識別子名と、現在のコンテキストに公開されている登録済みホスト関数から、近い名前の候補を少数だけ示す。変数の値は読まない。
- `is not a function` と `undefined is not an object` には、単純な識別子・ドットパスに限り、安全に判明した対象の型や使用可能キー名を示す。getter / Proxy の評価や複雑な式の推定は行わない。
- 候補数とヒント長に上限を設け、確信できない場合は対象分類の `提案:` 行自体を出さない。**BREAKING**: 従来の汎用提案があったケースでも、安全な根拠がそろわないときは提案を omit する。元のエラー本文、行番号、行の抜粋は変えない。
- 各分類と誤ヒント抑止のテストを加え、既存の `tsrepl_cell` の `outcome` を使って変更前後のエラー率を比較できる測定手順を残す。セル実行前の型検査は追加しない。

## Capabilities

### New Capabilities

なし

### Modified Capabilities

- `tsrepl`: 「実行時エラーの整形」と「未提供のホストグローバルへの参照の提案」の汎用分の扱いを変更し、新要件「セル失敗時の安全なヒント」を追加する。既存の未提供グローバル・`console` 専用提案とエラー位置の整形は維持する。

## Impact

- コード: `packages/spirits/src/repl/format.ts`、`context.ts`、`cell.ts` と、必要に応じて `repl/` 内の新しいヒント生成モジュール。テストは `format.test.ts`、`cell.test.ts`、`context.test.ts`、`rlm-cell.test.ts` を中心に更新する。設計書 `docs/spirits-m1-repl.md` のエラー整形節を実態に合わせる。
- ホストの公開面への依存: 既存の `@earendil-works/pi-coding-agent` の `defineTool` と `ExtensionAPI.appendEntry` だけを使い、新しい Pi export や deep import は追加しない。`node:util` の `types.isProxy` は Bun ランタイム API として使い、Pi の公開面は変えない。
- 固定値・配布物への影響: 候補数・文字数・近さ判定の閾値は `repl/` 内の file-local 定数に置く。`PINNED_PI`、`managed-pi/host.ts`、`constants.ts`、依存関係、`bun.lock` は変えず、配布物の構成も変えない。拡張バンドルの内容だけが変わる。
- 利用者への影響: エラー結果の `提案:` に名前・型・キー名の情報が増える場合がある。値やログ本文は出さず、確信できない場合は対象分類の `提案:` 行を omit する（従来の汎用提案も omit）。既存の `tsrepl_cell` のログ形式は変えない。
