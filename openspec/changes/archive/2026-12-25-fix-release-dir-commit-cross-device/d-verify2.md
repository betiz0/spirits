## 修正ラウンド検証レポート: fix-release-dir-commit-cross-device

- 検証対象: `openspec/changes/fix-release-dir-commit-cross-device` と `packages/spirits` の修正 (uncommitted)
- 依頼: 深い検証 (d-verify1.md) のうち S-1 / C-1 / C-2 / W-1 / W-2 / W-5 のみを修正。W-3 / W-4 は Not Fixing。intent.md は変更しない。
- 判定: PASS (指定どおり修正完了)。指定環境の実測 (2.2) は依頼どおり未完了のまま。

### 修正項目ごとの結果

| 項目 | 内容 | 変更ファイル | 結果 |
| --- | --- | --- | --- |
| S-1 | 旧形式 repair 後の非ゼロ拒否例を「再導入しない経路」に限定し、取得可能時は既存の再導入規則に従う旨を明記。直接の検証エラーと起動時の明示更新案内を区別 | `specs/managed-pi/spec.md` (配置成功後の切替失敗シナリオ末尾), `design.md` (D5 切替失敗), `tasks.md` (1.6 d) | 完了 |
| C-1 | 1.6 の各入口 (update / repair / 明示 install / 自動再導入) に保全・削除 (途中を含む)・配置・切替失敗を適用。非ゼロ、理由、保全失敗時の target 削除なし、旧状態または確定した新配置、自動経路の非起動を検査。復元後の検証・起動、欠落済み repair の元の欠落状態、旧形式の既存規則も検査 | `packages/spirits/test/managed-pi-layout.test.ts` | 完了 (25 tests pass) |
| C-2 | 2.2 を「新しい rootless Podman spirits-sandbox での同一 set id update 実測」に書き換え、コマンド・実行物の識別・下位層の初期状態・EXDEV・削除・配置・current 切替・リンク越しの内容・exit 0 を同一実行の追跡可能な `evidence/*.txt` に残すことを要求。指定環境が無ければ未完了のまま、代替マウントで完了にしない | `openspec/changes/fix-release-dir-commit-cross-device/tasks.md`, `apply-summary.md` | 完了 (2.2 は `- [ ]` に戻した) |
| W-1 | 子内限定の `mock.module` 採用理由、隔離効果、残る API リスクを D4 と実装記録に追加し、却下対象を親プロセスでの置換に限定 | `design.md` (D4), `apply-summary.md` | 完了 |
| W-2 | 配置失敗時の復元を「再 rename」ではなく、`cp` (recursive / merge) で復元してから退避コピーを削除する実際の順序に修正 | `design.md` (D5 配置失敗) | 完了 |
| W-5 | `.pi/skills/openspec-review-rounds.md` をこの変更の提出対象外として記録。ファイルは変更・削除していない | `apply-summary.md` | 完了 |
| W-3 / W-4 | 依頼により Not Fixing (変更なし) | なし | 対象外 |

### 実施した検証

| ゲート | コマンド | 結果 |
| --- | --- | --- |
| strict validation | `openspec validate fix-release-dir-commit-cross-device --strict` | exit 0 |
| 静的検査 | `bun run check` (biome / tsc scripts / tsc spirits) | exit 0 |
| 単体テスト | `cd packages/spirits && bun test` | 2704 pass / 0 fail |
| 隔離環境 | `bash scripts/test-clean-env.sh check test install` | exit 0 (install 171 passed / 0 failed) |

### 未完了・未検証

- 2.2: 指定環境 (新しい rootless Podman `spirits-sandbox`) がこの環境に無い (`podman` / `spirits-sandbox` が command not found) ため、指定環境での実測は未実施。`unshare -rm` の代替マウントの記録は apply-summary.md に「指定環境ではない」と明記し、完了扱いにしていない。
- evidence の `update-run.log` / `repair-run.log` / `strace-*-excerpt.log` は `.gitignore:4` に一致し差分に入らない。指定環境での実測時に追跡可能な `evidence/*.txt` へ置き直す必要がある。

### 変更ファイル (このラウンド)

- `packages/spirits/test/managed-pi-layout.test.ts`
- `openspec/changes/fix-release-dir-commit-cross-device/specs/managed-pi/spec.md`
- `openspec/changes/fix-release-dir-commit-cross-device/design.md`
- `openspec/changes/fix-release-dir-commit-cross-device/tasks.md`
- `openspec/changes/fix-release-dir-commit-cross-device/apply-summary.md`

git 操作、openspec archive、openspec sync は行っていない。