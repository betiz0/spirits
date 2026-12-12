# Proposal

## Why

検証レポートは disk に保存されるが、TUI では本文がツール結果行の 10 行プレビューに切れ、利用者は全文を読むために `ctrl+o` の展開かファイルを開く操作を強いられる。本仕様 `verification-report-saving` は「TUI ではツール結果行に全文が現れ」を既に要求しており、要求と観測できる挙動が食い違っている（host 1.8.0 の `FALLBACK_PREVIEW_LINES = 10` が事実、互換ランナーは同 claim を host 1.6.0 の計測のまま残す）。

## What Changes

- 検証レポートの保存成功がこの run であった場合に限り、run の終端で保存先ファイルを disk から読み戻し、TUI のトランスクリプトに別ブロックとして全文を出す（A-6）。ブロックは LLM のコンテキストに入らない session entry で描画する。`intent.md` の表示で既に使っている機構をそのまま使う
- 対象は既定の検証 `verify<N>.md` と深い検証 `d-verify<N>.md` の両系列（A-3）
- 頻度は run ごとに高々 1 本とし、同じ run で複数回保存された場合は最後に保存されたファイルを出す（A-2）
- 本文がすでに画面へ出ている run ではブロックを出さない: spirits の自動保存で run の回答が本文になった run、中断された run、保存に失敗して理由と本文を表示した run（A-4）。保存に失敗した run は、その run の境界で spirits が同じ本文をフォールバック保存した場合も含む
- TUI 以外のモード（RPC / print / json）ではブロックに対応する session entry を追加しない
- 本仕様 `verification-report-saving` の「レポートを先に保存し保存済み本文をモード分担で表示する」を MODIFIED で改訂し、TUI の表示保証をツール結果行から run 終端のブロックへ移す（A-5）
- 同じ仕様の兄弟要件「レポート本文は保存の先にチャットへ出さない」も MODIFIED で改訂し、画面レポートの出所をモード分担（TUI は run 終端の disk 読み戻し、RPC と JSON は保存成功時のツール結果イベントが運ぶ全文）に揃える
- 互換ランナー `scripts/managed-pi-compat/verify-report.ts` の TUI 表示に関する host 1.6.0 計測申告（「ツール結果行に全文を出す」）を、ツール行は host 既定の 10 行プレビューで全文表示は run 終端のブロックが担う実態に更新する

変更しないこと（`intent.md` の「やらないこと」）:

- ツールの `renderResult` は追加しない。TUI のツール結果行は host 既定の 10 行プレビューのまま（A-7）
- 保存・連番採番・衝突防止・督促・自動保存・フォールバック・続きを待つ印の規則
- 保存成功時のツール結果が本文と保存先パスを運ぶ現状（RPC / JSON の全文保証はこの経路のまま）
- 保存失敗・拒否時にモデルが本文を画面へ出す既存の手順、および保存成功後にモデルが全文を再出力しない手順（いずれもモデルへの指示であり、下の段落の同梱スキルの表示の所在の説明文は更新する）

同梱スキル `sprt-opsx-verify-deep` の「レポートの保存」節は、モデルへの指示ではなく表示の所在を説明している文（「TUI はツール結果行に全文」）を持つ。指示そのものは変えないが、この説明文は実態（run 終端のブロック）に合わせる。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `verification-report-saving`: 2 要件を MODIFIED で改訂する。「レポートを先に保存し保存済み本文をモード分担で表示する」では、TUI の画面表示を run 終端のブロック（保存先ファイルの読み戻し・1 run に高々 1 本・両系列・自動保存と中断と失敗では出さない）に置き、TUI 以外では entry を増えないことを加える。「レポート本文は保存の先にチャットへ出さない」では、画面レポートの出所をモード分担（TUI は run 終端の disk 読み戻し、RPC と JSON はツール結果イベントの全文）に揃える。あわせて ADDED で 2 要件を加える: 表示が保存規則に依存しないこと、表示がホストの公開面だけを使い `renderResult` を足さないこと

## Impact

- コード: `packages/spirits/src/verify/`（表示の購読とレンダラーを置く新規 `transcript.ts`、`register.ts` の保存成功の記録と run 単位の状態、`constants.ts` の entry 型名と表示文言）
- 既存コード: `verify/tool.ts` は変更しない（ツール結果の運び方、失敗表示とも現状維持）。`packages/spirits/src/harness/intent/transcript.ts` は参照元であって変更対象ではない
- ホストの公開面への依存（使う exports）: `@earendil-works/pi-coding-agent` の拡張 API `appendEntry` / `registerEntryRenderer` / `agent_before_settle` と `getMarkdownTheme`、`@earendil-works/pi-tui` の `Box` / `Text` / `Markdown`。表示はセッション記録も run 識別子も読まない（design Decision 3・5）。deep import はしない。host のソースへの差分は 0 を維持
- 固定値・配布物への影響: `src/constants.ts` に session entry の型名と表示文言を加える。ホスト版・artifact 名・sha256・環境変数名は変えないので `PINNED_PI` と `src/managed-pi/host.ts` は無変更。バンドルと manifest の内容変わるだけで配布手順は同じ
- テスト: `packages/spirits/test/` の検証レポート系。`bundled-skills.test.ts` は同梱スキルの説明文言の更新（tasks 5.1）で新しい版が通ることだけを確認し、文言そのものは tasks 5.1 の `rg` で確認する。アーキテクチャ規約の baselines は新規ファイルの層解決を確認
- 互換ランナー: `scripts/managed-pi-compat/verify-report.ts` の TUI 表示に関する host 1.6.0 計測申告を本変更で更新する（design Decision 1、tasks 5.3）。表示の実際の担い手が変わるため、旧申告は実態とずれる
