# Proposal

## Why

深い検証（`sprt-opsx-verify-deep`）は、ホストの使用量上限・空応答・中断で run が一度 settle したあとにレポート本文が出来ることがあるが、その時点で保存手段は active なツール集合から外れており、モデルの保存要求は `Tool spirits_verify_report_save not found` になる（実測: セッション `2026-12-06T23-38-34-330Z` の 09:15 settle → 09:37 `not found`、`2026-12-06T14-15-50-789Z` の 16:13 step 閉鎖 → 16:36 `not found`）。結果、レポートが disk に残らず、利用者が手書きのファイル書き込みを指示する運用になっている（`openspec/changes/archive/2026-12-07-upgrade-pi-host-1-8-0/d-verify1.md` 冒頭の保存注記）。

検証が保存されたかは、model が後から応答できたかという偶然に決まるべきでない（intent A1〜A4）。保存を product 側の自動保存に置き、保存手段は検証のあいだ常に呼べる状態に保つ。

## What Changes

- **BREAKING**（モデルから見た挙動の変更。データ形式の非互換はなし）深い検証の有効窓をステップの寿命から切り離す: 保存手段は検証の開始から、別のワークフローの開始・セッション開始・ツリー移動まで、run の settle・空応答・中断をまたいて、モデルから見える・呼べる状態を保つ（intent A2・A3）。レポートの系列を決める検証種別と、失敗した本文を受け付けない範囲も同じ窓に揃える。
- **自動保存を追加する**: 対象が固定された深い検証の run が、保存を一度も試みずに終わろうとしたとき、spirits 自身がその run の最終応答本文を `d-verify<N>.md` として書き、保存先を 1 回伝える（intent A1・A4）。判定（PASS / PASS WITH WARNINGS / FAIL / BLOCKED / UNVERIFIED）と未検証の有無で省略しない。保存を明示的に試みた run（成功・失敗を問わず）では自動保存しない。
- 自動保存が成功した run ではモデルの保存を不要とし、督促も未保存の通知も出さない。重ねて保存された分は次の番号に受け、上書きはしない（再保存しないことは同梱スキルの本文で指示する）。
- 自動保存ができなかったときだけ、従来の督促でモデルの保存に委ねる。この経路の保存手段は常時 callable なので、後続の run からも保存できる（intent A4）。
- 保存された本文を画面に出力する規則は維持する（ツール保存はツール結果の本文、自動保存は同じ run の応答に加えて保存先パスの通知）。
- スキル本文、ツールの prompt guideline、およびツール description から「保存を省いてよい」「検証が未完了なら保存しない」の裁量句を除き、レポートは必ず保存する規則に置き換える（intent A3）。description の同じ句が残ると、ツールが active な通常経路で裁量が復活する。
- 深い検証は対象変更が一意に決まるときだけ開始する（現行仕様の「検証対象は入力から固定し、モデルの申告では動かない」と「検証対象が一意なら確認なしで検証へ進む」が既に定めており、規則も仕様も変えない。開始後は保存先が必ず決まる。intent A5）。
- 既定の検証（`opsx-verify` と `verify<N>.md` 系列）の有効窓・督促・自動保存は変更しない。

## Capabilities

### New Capabilities

（なし）

### Modified Capabilities

- `verification-report-saving`: 保存手段の有効窓を「検証ステップのあいだ」から「検証のコンテキストのあいだ（ステップの終了をまたぐ）」へ変更する。深い検証の自動保存の要件を追加する。督促は自動保存ができなかった場合の経路として限定する。検証種別（レポートの系列）を決める基準と、失敗した本文の再試行を受け付けない範囲を検証のコンテキストへ揃える。
- `sprt-opsx-verify-deep`: 保存の規則を「model が保存する」から「spirits が自動保存し、model は自動保存できなかったときに保存する」へ変更する。保存を省ける条件と、保存手段が未固定で拒否されたときの案内を、新しい有効窓に合わせて改める。

## Impact

- 実装: `packages/spirits/src/verify/`（`register.ts` の有効窓・`agent_end` の追跡・settle 経路、`tool.ts` の guard・guideline・description、`save.ts` と `report-name.ts` を自動保存からも再利用し、自動保存専用の書き込み経路は作らない）、`packages/spirits/src/constants.ts`（通知文言）。`routing` 層は実行中ステップを読む現状の依存のみ（規約 `spirits:verify` の許可範囲のまま）。
- テスト: `test/verify-report-register.test.ts`、`test/verify-report-nudge.test.ts`、`test/verify-report-tool.test.ts`、`test/verify-report-prompt.test.ts`、`test/constants-verify-report.test.ts`、`test/bundled-skills.test.ts`（スキル本文のピン）、`test/architecture-conventions.test.ts`（層の許可と重複の基数）。実機は `scripts/tmux-verify.sh`。
- 互換性ランナー: `scripts/managed-pi-compat/verify-report.ts`（RPC で自動保存と step 閉鎖後の callable を測る観測に加え、中断した run が自動保存の対象にならないことを測る観測を追加する。中断 run での `agent_end` / `agent_before_settle` の発火は未実測で、この観測が初めての実測になる）。
- 同梱スキル: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`（version を上げる）。bundle と manifest の再ビルド対象。
- ホストの公開面への依存（使う exports）: `@earendil-works/pi-coding-agent` の `registerTool` / `getActiveTools` / `setActiveTools` / `on("input" | "agent_end" | "agent_before_settle" | "agent_settled" | "session_start" | "session_tree")` / `AgentEndEvent.messages` / `ExtensionContext.mode` / `ui.notify` のみ。ホストのソースへの差分は 0 件のまま。
- 固定値・配布物への影響: 新しい固定値は `src/constants.ts` に集約する（自動保存の通知文言、督促文言の改訂）。依存追加なし。`docs/spirits-host-upgrade.md` の手順と `README.md` の検証レポートの節が記述対象。
- 互換性: 既存の `verify<N>.md` / `d-verify<N>.md` の連番規則と上書き禁止は不変。既存の変更ディレクトリへの影響なし。
