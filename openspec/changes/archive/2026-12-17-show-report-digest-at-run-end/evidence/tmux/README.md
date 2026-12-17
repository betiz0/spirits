# 実機 (tmux / 対話 TUI) 確認: run 終端の要点ブロック

change: `show-report-digest-at-run-end` / tasks 6.3
実施: 2026-12-16、公式 pi 1.10.0 (`~/.spirits/managed-pi/current/pi/pi`)、tmux 200x60

## 計測の形

`scripts/tmux-verify.sh run --session rd -- bash -c 'cd /tmp/rd-project && exec env -i HOME=/tmp/rd-home … <pi> --no-session --offline --no-skills --no-prompt-templates --no-context-files --no-mcp --no-builtin-tools -e scripts/managed-pi-compat/fixtures/custom-provider.ts -e /tmp/rd-fixture/digest-fixture.ts'`。

- fixture extension (`digest-fixture.ts`) は表示層だけ注册的する: `registerVerifyReportTranscript` (`takeSavedSlot` が `/tmp/rd-fixture/d-verify1.md` を deep 系列として 1 回返す) と、レビュー要点の renderer `renderReviewDigestTranscript` の登録 + レビュー run の `agent_settled` で `buildReviewDigest(回答文)` の entry を 1 本 append。レビュー skill・深い検証 skill は実行しない。
- モデルは互換ランナーと同じ fake provider (`custom-provider.ts` + Bun.serve のローカル SSE、API トークン 0)。応答は直近の user 発言のマーカーで選ぶ: `RD-PROMPT-VERIFY` → 短い応答 (検証 run)、`RD-PROMPT-REVIEW` → 総評・Q (選択肢付き)・R 4 件 (`- 問題:` / `- 根拠:`) のレビュー報告全文。

## 結果

| 画面 | 確認 | 実測 |
|---|---|---|
| `01-deep-digest-collapsed.txt` | run 1 の応答の後ろに折り畳み時の要点: 見出し `検証レポート /tmp/rd-fixture/d-verify1.md（展開操作で全文）`、`### 判定` (RD-DIGEST-VERDICT)、判断が要る SPEC の entry 丸ごと (RD-S1-ASK)、単一行的な指摘の列、`SUGGESTION: 2 件`・`判定に数えない指摘: 1 件`、次の手順、`### 修正指示` の `~~~text` フェンス原文 (RD-FIX-FENCE-BODY) | ✓ 全文側だけのマーカー `RD-FULL-ONLY-LINE` は無し |
| `02-deep-full-expanded.txt` | `tmux send-keys C-o` (`app.tools.expand`) 後、同じブロックが保存済みファイルの全文を描く: `RD-FULL-ONLY-LINE` と末尾 `RD-DEEP-REPORT-LAST` が出、見出しの折り畳み接尾と要点の件数行は消える | ✓ |
| `03-review-digest.txt` | run 2 の最終回答 (総評・`### [Q-1]`・`### [R-1]`…`### [R-4]`・末尾マーカー RD-REVIEW-ANSWER-LAST) の後ろに `レビュー要点 alpha` が入った entry が 1 本: 総評引用 (RD-REVIEW-OVERVIEW)、Q-1 の問いと選択肢 2 本 (RD-Q1-ASK)、`- R-n (重大度) 問題` の 1 件 1 行。統合行 (`Major・Minor`) は無し | ✓ |

`scripts/tmux-verify.sh check` は `clean` (終了コード 0)。セッションは `/quit` で閉じ、fake provider プロセスは run 回収後に kill した (ポートは NOLISTEN)。
