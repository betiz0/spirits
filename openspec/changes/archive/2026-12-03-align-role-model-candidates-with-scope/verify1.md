## 検証レポート: align-role-model-candidates-with-scope

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 16/16 タスク完了、ADDED 2 + MODIFIED 3 要件すべて実装（REMOVED / RENAMED なし） |
| 正確性 | 5/5 要件を実装、変更対象シナリオ 16/18 にテスト（2 は実装の裏付けのみ） |
| 一貫性 | 準拠（design 決定 1〜7 すべてに従う） |

統合確認は再実行して緑を確認した: `bun run check` exit 0 / `bun test` 1696 pass 0 fail / `bash scripts/test-clean-env.sh` exit 0 / `openspec validate --strict` exit 0。

### 実装マッピング（確認済み）

- `packages/spirits/src/commands/role-panel.ts:356` `modelChoices(models, scope)` が `all / display / narrowed / accepted` を返す純関数。scope 空＝スコープ未設定（`NO_MODEL_SCOPE`:98）、母集合は利用できる物理モデル（api が `pi-virtual` を除く）、scope は交差する側のみ。
- `role-panel.ts:815-818` `modelRow` は `display` + 絞られたときだけ sentinel + 常に `unset`、受理集合は `accepted` を別に運ぶ（0 件でも `unset` だけ残る）。
- `role-panel.ts:95` sentinel `ALL_MODELS = "all models"`（file-local、`/` を含まず `unset` とも別語）、`accepted` には不入。
- `role-panel.ts:658` `RolePanel.apply()` の受理判定は `row.values` 基準から受理集合基準へ付替わり、sentinel・不正値・空カタログは書き込まない。
- `role-panel.ts:1213,1238` `modelStages` が submenu 内だけで 2 状態を保持し、sentinel を `write` に渡さず stage を切り替え、`render/invalidate/handleInput` に加え `handleMouse` を内側へ転送（`stepStages` の欠落を回避）。閉じて開き直すと scope 準拠の集合で開く。
- `packages/spirits/src/commands/register.ts:712` `modelScopeOf(ctx)` が `ctx.scopedModels` を `provider/id` に直して `panel()`（`register.ts:468`）が読む。解決・書き込み経路は scope を読まない（scope の流入は `modelChoices` のみ）。
- 文書: `docs/spirits-managed-pi.md:121` / `:160` / `:164` を新規則へ更新。旧記述 4 文（「モデルスコープで制限しない」等）は消えている。文中のホスト操作名は `~/.spirits/managed-pi/current/pi/docs` に実在を確認（model selector: keybindings/slash-commands、`/scoped-models`: keybindings、`enabledModels`: models/extensions、`--models`: cli）。

### 重大

なし。

### 警告

1. **シナリオはカバーされていません: 保存済みの対象がスコープ外でも説明に診断を出さない**（MODIFIED「一覧の説明は実際の解決結果を示す」で追加されたシナリオ）。
   変更後に「保存済み対象が scope の外」を作るテストが消えている。`managed-role-panel.test.ts` の scope 付きケースはすべて strong 未設定（`{ scoped: [...] }` 既定設定）で、`{ scoped: [FAKE_MODEL, AUTO], settings: {..., models: { strong: "compat-fake/fake-strong" } } }` の組がない。加えて `managed-role-panel.test.ts:1729` が検査する `"outside the models this session selects"` は現行ソースのどこからも出力されない文字列で（実際の診断文言は `commands/role.ts:454` の `spirits/auto is not in this session's model scope`）、この検査は回帰を捕まえられない。
   推奨: 上記 GIVEN の `driveScreen` を 1 本追加し、`rowValueOn(run.text(), "strong model")` が `compat-fake/fake-strong` であること、説明が `compat-fake/fake-strong` を応答モデルとして出すこと、画面文言に `model scope` と `/scoped-models` が出ないことを確認する（`save` 行の検査 `managed-role-panel.test.ts:836` と同じ文言を使う）。
2. **シナリオはカバーされていません: 候補の集合と切り替えは解決の規則を変えない**（ADDED「一覧のロールのモデルの行が受け付ける値」）。
   実装は構造的に成立している（scope は `modelChoices` にだけ流れ、`roleResolutionLines` / `resolveRequestPlan` は scope を取らない）が、候補を開いた・切り替えた状態でも解決が変わらないことを示すテストがない。
   推奨: 警告 1 と同じケースで、候補を開き全候補へ切り替えた前後で `strong` の応答モデルの記述（と `resolveRequestPlan` の解決）が `compat-fake/fake-strong` のままであることを assert する。

### 提案

1. **タスク 2.7 の構成がタスク記述とズレている**: `managed-role-panel.test.ts:1947` は `{ available: [AUTO, FAKE_STRONG], scoped: [FAKE_MODEL, FAKE_STRONG, AUTO] }` で「利用できない名前」を作っているが、タスク 2.7 が書いた「カタログに載るがその provider の資格情報が無い」構成（`authed: []` 系）ではない。挙動は同じで検証は成立しているので、`authed` を落とす形に寄せるか、タスク文を実態に合わせておく。
2. **広げた後の一覧の `spirits/auto` 非出現を明示しない**: MODIFIED「ロールのモデルを一覧で変える」の「一覧の候補に `spirits/auto` は出ない」は、狭めた一覧（`managed-role-panel.test.ts:1769`）では assert されているが、広げた一覧（`:1778` 以降）では未確認。`accepted` が `all`（api 除済）から作られる構造上の保証に依存している。 widened 画面で `expect(screenText(list)).not.toContain("spirits/auto")` を 1 行足す。
3. **タスク 3.1 の rg 検査が新記述にもヒットする**: `rg -n "モデルスコープで制限しない|model 行の候補|0 件の案内部品" docs/spirits-managed-pi.md` は更新後の `:121/:160/:164` に一致する（旧記述は消えているため実害はない）。検査は旧文の完全な句（例 `model 行の候補はセッションのモデルスコープで制限しない`）に絞ると次回も使える。

### 最終評価

重大な問題はありません。考慮すべき警告は 2 件あります。アーカイブの準備ができました（改善点が指摘されています）。警告 2 件はいずれも同一の `driveScreen` ケース（scope 外に保存済みの strong）で同時に埋められます。