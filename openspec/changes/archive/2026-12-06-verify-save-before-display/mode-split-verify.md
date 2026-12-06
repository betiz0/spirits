# モード分担表示の実測記録 (verify-save-before-display)

タスク 2.1 (モード分担の表示経路の照合) とタスク 3.1 (モデルへの指示で実現するシナリオの実機観測記録) の成果物。

- 日時: 2026-12-06 04:51–04:52 UTC (実測), 04:50 UTC (互換ランナー)
- ホスト: 固定 Pi 1.6.0 (`~/.spirits/managed-pi/current/pi/pi`)
- 拡張 bundle: `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-vsm --out /tmp/vsm-compat-inputs` の成果物、sha256 `b1b83af0cba865889a39e99b2f29ecbcaf067ff2ed56fe378633b6475c2f7ba9` (SKILL.md 1.6 込み)
- 手法: 隔離 HOME + 作業プロジェクト (openspec ルート) + ローカル fake provider (`scripts/managed-pi-compat/fake-provider.ts`)。TUI は `scripts/tmux-verify.sh run` (`.pi/skills/interactive-testing.md` の手順、記録ファイル確認 → 220x50 リサイズ → 入力 → capture → kill-session → runner 終了コード 0)。全モードで保存本文 `VSM-MEASURE-BODY-9f3` を使う。

## 1. ホスト公開 API の照合 (ホスト 1.6.0 の配布コード)

全文を全モードで同じ経路では出せない。分担はホストの公開挙動で決まる:

- **TUI**: `dist/modes/interactive/components/tool-execution.js` の `formatToolExecution()` がツール名・引数 JSON・`getTextOutput(result)` を出す。`getTextOutput` (`core/tools/render-utils.js`) は text ブロック全文を改行結合して切り詰めない。検証レポート保存ツールはカスタム renderer を持たないため、この既定経路がツール結果行に保存済み本文の全文を出す (design Decision 3)。
- **RPC / JSON**: `core/agent-session.js` は `tool_execution_end` を `result` (AgentToolResult 全体) 付きで subscriber に emit する。`modes/rpc/rpc-mode.js` は session の全イベントを `toJsonEvent` 経由で stdout に転送 (`toJsonEvent` は `message_update` 以外パススルー)。JSON モード (`modes/print-mode.js` の `mode === "json"`) も同じ subscribe → 出力経路。したがってツール結果イベントが全文と保存先パス (`details.path`) を運ぶ。
- **print**: `modes/print-mode.js` は最後の assistant メッセージの text content だけを書き、ツール結果は stdout に届かない。保存のみで全文表示の保証は与えない (Q-4)。
- 型: `ToolExecutionEndEvent` (`core/extensions/types.d.ts`) は `result` / `isError` / `durationMs` を持つ。

## 2. 隔離 HOME での実測 (1 変更プロジェクト、`/opsx-verify` 引数なし)

| モード | 観測 |
|---|---|
| TUI (tmux, session `vsm-8c24b2c9`) | 自動選択通知とツール結果行の全文が capture に現れる (下の抜粋)。`verify1.md` は本文とバイト一致。runner 終了コード 0。 |
| JSON (`--mode json`) | `tool_execution_end` (toolName `spirits_verify_report_save`) が本文と `details.path` を運ぶ。stdout は JSON イベント行のみ。自動選択通知は stderr (`spirits: verifying "alpha" (auto-selected: it is the only active change).`)。 |
| RPC (`--mode rpc`) | 同じ `tool_execution_end` が本文とパスを運ぶ。自動選択通知は `extension_ui_request` (`method: "notify"`) として wire に現れる。 |
| print (`--mode text`) | stdout は `measure done\n` のみ (最後の assistant テキスト)。本文は stdout に出ない (保存のみ)。`verify1.md` は保存され本文と一致。通知は stderr。 |

TUI capture 抜粋 (`tmux capture-pane -p -S -400`、220x50):

```text
 spirits: verifying "alpha" (auto-selected: it is the only active change); the report will be saved under it.

 Verify the change now.

 spirits_verify_report_save body="# Verification of alpha\n\n- verdict: PASS\n\nVSM-MEASURE-BODY-9f3"
 saved: /tmp/vsm-project/openspec/changes/alpha/verify1.md

 # Verification of alpha

 - verdict: PASS

 VSM-MEASURE-BODY-9f3

 measure done
```

引数エコーと結果行で本文が二重に出ることは design Decision 3 が許容する対価どおり (カスタム renderer は導入しない)。

## 3. シナリオ観測記録 (タスク 3.1)

### 自動選択 (引数省略・単一変更)

- 製品側: 上記の 4 モードすべてで、引数なしの `/opsx-verify` がアクティブ変更 1 件を自動選択し、対象名を 1 回表示 (TUI/RPC は通知、print/JSON は stderr)、確認なしで検証・保存が進む。保存先は自動選択された変更そのもの。
- d-verify スキル起動 (`/skill:sprt-opsx-verify-deep` 引数なし、JSON モード): ステップ `sprt-opsx-verify-deep` が開き、同梱スキルが `bundled-skills/0.0.0-vsm/sprt-opsx-verify-deep/SKILL.md` として配送される (`<skill name=... location=...>` としてモデルに到達)。自動選択通知が stderr に出て、保存は `d-verify1.md` (prefix `d-verify`) に着地し、本文とバイト一致。ツール結果イベントが本文とパスを運ぶ。
- 単体テスト: `verify-report-pin.test.ts` (自動選択・候補・停止・store)、`verify-report-register.test.ts` (開行からの自動選択・表示・stderr)。

### 問い合わせ (複数変更・引数省略、RPC・`spirits/auto` ルート)

2 変更 (alpha, beta) プロジェクトで観測:

- 開行の自動選択は発火しない (通知なし、pin なし)。
- モデルが独断で保存を試みると、保存は未固定の理由で拒否され (`not pinned yet`)、「保存済み」とは報告されない。
- 質問で終わった run は督促を負わない (nudge テキストを latest user に持つリクエストは 0 件)。
- 利用者の完全一致の回答 (`beta`) が対象を固定し、そのあとの保存が `beta/verify1.md` に着地 (本文一致)。alpha は無変更。
- 注: このシナリオは `spirits/auto` ルートで観測した。物理モデルのセッションでは「解決されなかった run のステップは次の入力終了」の規則により回答入力がステップを閉じるため、回答による固定を測るには routing が必要 (製品側の拒否・非督促・開き直しの経路は物理モデルでも同じ、ただし回答での固定は不可)。

### 保存先行の表示

- 保存が先: ツール結果行/イベントが運ぶのは保存済み本文そのもの (`saved: <path>` のあとに全文)。モデルによる全文の再出力は要求されない (fake provider のテキスト応答は本文を含まない。「画面の検証レポートは保存済み本文」の経路そのもの)。
- print は保存のみ: stdout の形式は変わらず (`measure done\n`)、本文は出ない。保証外であることの観測。
- 単体テスト: `verify-report-tool.test.ts` (成功 content の本文一致・失敗時の理由+本文・未保存報告なし)、`verify-report-nudge.test.ts` (失敗で obligation 消費、未 attempt のみ督促)。

### d-verify の引数なし・複数変更 (d-verify1 C-5 の記録)

2026-12-06 07:04 UTC、バンドル sha256 `bf320d80…0b51a` (SKILL.md 1.6 込み)、隔離 HOME + `changes/alpha` `changes/beta` の 2 変更プロジェクト、ホスト pi-1.6.0、RPC モード。`/skill:sprt-opsx-verify-deep` を引数なしで開き、1 run だけで次を観測した (runner 終了コード 0、provider リクエスト 1 件、`agent_settled` 1 件)。

1. **候補の提示** — 製品が候補を 1 回提示し、対象は選ばない: `spirits: which change should this verification target? The active changes are "alpha", "beta". Name one to verify it - nothing is verified or saved until then.` (RPC の `extension_ui_request` / `method: notify` として 1 件のみ)
2. **どれを対象にするかの質問** — モデルは検証本体を始めず、対象を尋ねる。この経路の応答側はローカルの fake provider が SKILL.md の規定どおりの質問文 (`Which change should I verify - alpha or beta?`) を返したものであり、モデルの判断そのものの証拠ではない。wire 上の assistant メッセージに現れたことを記録する。
3. **run の終了** — 深い検証は継続しないため settle でステップが閉じ、回答では対象を固定できない。閉じるとき製品が 1 回通知する: `spirits: the verification ended with no change pinned; no report was saved. Reopen it with the change named: /opsx-verify <change> or /skill:sprt-opsx-verify-deep <change>.`
4. **レポート未保存** — `openspec/changes/alpha/` と `openspec/changes/beta/`はいずれも `proposal.md` のみで、`(d-)verify*.md` は 1 件も無い。督促も起きていない (対象未固定の settle は督促を負わない)。

既定 verify との違いは 3 の通知経路だけで、製品側の 1・4 は同じである (既定 verify の複数件記録は下位節)。

注 (d-verify3 S-3 の改訂): この記録 (07:04 UTC) の後、SKILL.md の Phase A の文言は「保存手段が有効なあいだは製品が section で渡した検証対象だけを使い、生成手順や取り直した一覧から独立して対象を選び直さない」へ改訂された (タスク 3.1)。上の 4 点はすべて製品側の通知・settle 挙動または fake provider の scripted 応答であり、この文言改訂の影響を受けない。引数なし・複数変更のシナリオの挙動そのものは変わっていない。

## 4. 互換ランナー (タスク 4.1) の記録

`bun scripts/managed-pi-compat/verify-report.ts --inputs <build-managed-pi-inputs.ts の出力> --out compat-verify-report-evidence.json` が終了コード 0、判定 16 件すべて `true` (`all-holds: true`)。d-verify3 以降 2 回再生成した: 2026-12-06 08:10 UTC (ストア経路のエンドツーエンド、d-verify3 C-1) と 10:51 UTC (d-verify3 S-3 の Phase A 文言改訂後の再生成、タスク 3.1/4.1。bundle sha256 `611e8f0a…e664`、SKILL.md 1.6 込み、`--version 0.0.0-verify` ビルド)。

- `chat-echoes-saved-body` は廃止し `saved-body-on-tool-result-event` に差し替え: RPC/JSON の表示経路である `tool_execution_end` イベントが保存済み本文と保存先パスを運ぶことを判定する。TUI 行と print の保存のみは本記録 §1・§2 のモード分担 notes として記録 (このランナーは RPC ストリームを測るため)。fake provider のテキスト応答は本文を含まない (`assistantEchoesSavedBody` は per-request `false` を記録)。
- 引数なし自動選択のケースを追加: `auto-select` ステージ (`/opsx-verify --store vs1`、ストアは変更 1 件) で `auto-select-no-name-saved-the-store-change` (gamma の `verify2.md` に本文一致・イベントが本文とパスを運ぶ) と `auto-select-notice-once-on-the-wire` (自動選択通知が wire に 1 件だけ現れ、その変更名を含む) を判定。
- d-verify1 W-1 の修正: 通知の判定を全ステージの `.some()` から、**そのステージの境界以降** (`autoSelectSince` / `candidatesSince` を `agent_settled` で採取) の件数検査へ差し替えた。二重通知は `.some()` では真になるため、件数 1 として検査する。
- 複数変更での問い合わせを追加: `candidates` ステージ (ローカルルートは alpha と beta の 2 件、引数なし `/opsx-verify`) で `candidates-notice-once-and-nothing-saved` を判定 — 候補通知がちょうど 1 件で両方の名前を含み、run のあとの alpha は `verify1.md,verify2.md` のまま・beta は 0 件 (対象を固定できない run はどこにも書かない)。モデルがどれを尋ねるかはその run の挙動であり、このランナーでは測っていない (製品側の half だけを決定的に検査する)。
- 証拠 JSON: `compat-verify-report-evidence.json` (このディレクトリ)。

## 5. 備考

- TUI capture に `Update Available / New version 1.8.0` のバナーが出るが、ホスト自身の版通知であり本変更と無関係。
- 隔離 HOME の RPC run で `spirits: verification report saving is unavailable in this runtime.` の劣化通知が 1 回出る。原因は本変更と無関係の既存の配線: `verify/register.ts` の registration の末尾の `syncActive()` が、拡張の load 中には呼べないホスト API (`getActiveTools` は `loader.js` の `notInitialized`) を叩くため例外になり、`index.ts` の `optional("verification report saving", …)` が層の失敗として報告する。層そのものは生きている (同じ run の候補通知・未固定の閉じ通知・`tool_execution_end` はいずれも観測れている)。HEAD にもある既存の振る舞いで、本変更のタスク範囲外のためここでは直していない。
- 実測用の一時ファイル (`/tmp/vsm-*`、`/tmp/cvr-*`、`/tmp/dverify-*`) は記録完了後に削除した。