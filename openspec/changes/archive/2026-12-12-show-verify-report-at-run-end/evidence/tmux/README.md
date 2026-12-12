# 実機 (tmux / 対話 TUI) 確認: run 終端の検証レポート表示

change: `show-verify-report-at-run-end` / tasks 6.3, 6.4
実施: 2026-12-12、`spirits v0.0.0`（作業ツリーからビルドした bundle）、公式 pi 1.8.0、linux-x64、tmux 200x100

## 計測の形

対話 TUI を `scripts/tmux-verify.sh run --session vr2 -- bash /tmp/vr/launch.sh` で起動した。

- 起動した実行ファイルは公式 pi の executable で、`-e` で (1) `scripts/managed-pi-compat/fixtures/custom-provider.ts`、(2) `bun scripts/build-managed-pi-inputs.ts --version 0.0.0 --out dist` が作った `dist/spirits-managed-pi-extension.js`（本変更の実装を含む bundle）を読ませた。HOME・XDG・agent dir・managed set は `scripts/managed-pi-compat/runner.ts` の `createCompatRunner` が隔離した `/tmp/vr/run2` 配下。セッションの cwd には最小の openspec プロジェクト（`changes/alpha`、`changes/beta`）を stage した。
- モデルは互換ランナーと同じローカル fake provider（`openai-completions` 互換の SSE、API トークン 0）。応答は会話をまたがない判定（直近の user のうしろに tool result があるか）で決める。
- 各 run の本文は先頭行と末尾行にユニークなマーカーを置いた 20 行超のレポートにした。host のツール結果行は先頭 10 行のプレビューなので、**末尾行が画面に出るときは run 終端のブロックだけ**になる。
- ブロックの判定は画面中の `検証レポート <path>` 行（本変更が見出しとして定数化した文言）の本数と、本文の末尾マーカーの本数。

実モデルでの検証を避けた理由: 測るのは表示（session entry の append とレンダリング）で、レポートの本文の出所は表示の規則に関係しないため。fake によって中断（応答を stream したうえでレスポンスを開いたままにして Escape）と保存失敗（変更ディレクトリを 0500 にする）を決定的に作れる。

## 結果

| 画面 | 入力 | 期待 | 実測 |
|---|---|---|---|
| `01-default-verify.txt` | `/opsx-verify alpha` → 保存成功 | run の応答の後ろに `検証レポート <alpha>/verify1.md` 1 本、本文の先頭と末尾が揃う | ✓ 応答（`保存しました。以上です。`）のうしろに見出し 1 本、`VR-DEFAULT-FIRST` と `VR-DEFAULT-LAST` が同一ブロック内に出ている（ツール行は `saved: <path>` から 10 行で切れている） |
| `02-deep-verify.txt` | `/skill:sprt-opsx-verify-deep alpha` → 保存成功 | 同じ規則が `d-verify1.md` にも効く | ✓ 見出し 2 本（`verify1.md` と `d-verify1.md`）、`VR-DEEP-LAST` は 1 回のみ |
| `03-auto-save-and-interrupt.txt` | `/skill:sprt-opsx-verify-deep beta`（保存を呼ばずに応答のみ）→ 自動保存、`/skill:sprt-opsx-verify-deep alpha` を応答 stream 中に Escape → 中断 | 自動保存 run にも中断 run にもブロックが出ない | ✓ 見出しは前の run の 1 本のみ。`saved automatically to <beta>/d-verify1.md` と `the verification run was interrupted; its report was saved to <alpha>/d-verify2.md` の告知に対してブロックの追加なし。本文マーカー（`VR-AUTO-LAST`、`VR-PARTIAL-LAST`）は run の応答として 1 回ずつ |
| `04-failed-save-and-fallback.txt` | `changes/beta` を 0500 にして `/skill:sprt-opsx-verify-deep beta` → 明示保存が EACCES で失敗、run の境界で `<agent dir>/verify-reports/beta/d-verify1.md` へフォールバック保存 | 失敗 run にはブロックが出ない。フォールバック保存されていても出ない | ✓ 見出し 0 本。失敗理由と本文の表示、および「変更が受け付けなかった」告知とフォールバック先のみ。`verify-reports/beta/d-verify1.md` は disk に存在する |

`scripts/tmux-verify.sh check` は `clean`（終了コード 0）。セッションは `tmux kill-session` で回収した。

## 残る未実測

- 実プロバイダでの検証 run での表示（上の手順は fake provider）。表示の担い手（`agent_before_settle` の session entry とその renderer）はモデルに依存しないため、規則の成否は変わらない。
- 数百行のレポートのスクロールバック圧（design の Open Questions）。20 行超のレポート 2 本で 100 行の画面がほぼ埋まった。上限を設けるかは実運用で見極める。
