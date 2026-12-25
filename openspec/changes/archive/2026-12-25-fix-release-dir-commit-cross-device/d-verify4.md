## Deep Verification Report: fix-release-dir-commit-cross-device

- Verification target: 8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04..8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check` と `bash scripts/test-clean-env.sh check test install`（隔離 HOME）
- strict validation: `openspec validate fix-release-dir-commit-cross-device --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-release-dir-commit-cross-device/d-verify3.md`)

### Verdict
FAIL / UNVERIFIED

前回の未解消3件はすべて残っている。archive を止めるのは C-2 のみ。新しい rootless Podman `spirits-sandbox` での実測は未完了で、今回の環境でも実行できなかった。W-3 と W-4 は前回の修正対象外であり、判定を止めない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2704 / failure 0（169 ファイル、12144 assertions）。clean-env も 2704 / 0、install 171 / 0。`bun run check` exit 0 |
| convention check | success 7 / failure 0（`architecture-conventions.test.ts` 単独でも確認） |
| unverified | 1 item（U-1） |
| requirements | as intended 2 / of 2 |
| scenarios | behaviour confirmed 9 / of 9, tests substantive 9 / of 9（指定環境の実測は別途 U-1） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 1（W-3） |
| tasks | completed 7 / of 8（1.1–1.6、2.1 完了） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | JSON で設定と結果を渡す隔離テスト子プロセス | boundary | `packages/spirits/test/managed-pi-layout.test.ts:115`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:17` | D4: テストは隔離したテストプロセス内の fs 差し替えで行う | ARCH-SRC-DEV、ARCH-RESOLVE | W-3 |

単体と4入口で同じ子プロセスを使用し、本番 API への注入はない。基準と規約正本は全文一致。全9件が SHALL。所属・依存方向（ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-SRC-DEV）、公開面と解決（ARCH-PI-BOUNDARY、ARCH-RESOLVE）、値の循環（ARCH-CYCLE）、正規化した本体の重複（ARCH-DUP）を検査。例外追加や検査の緩和はない。テストの型宣言は ARCH-DUP の対象外。

### Findings

前回も同じ HEAD の未コミット状態であり、前回作業ツリーとの差分だけを Git で分離できない。基準からの差分と未追跡資料を読み、前回の対象と指摘箇所を照合した。変更を確認できない範囲の結論は前回から継承した。前回解消済みの C-1、W-1、W-2、W-5、S-1 に再発の証拠はない。

#### CRITICAL
- **[C-2] 未解消：指定環境での同一 set id の再導入実測が未完了**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/README.md:13-18`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/environment-check.txt:47-54`
  - Evidence: 2.2 は未チェック。`evidence/summary.txt:4-7` の update・repair はどちらも exit 0 だが、対象は `merged-update` と `merged-repair`。`evidence/repro-overlayfs.sh:66-88` が既存コンテナ内に作った別マウントであり、新規 sandbox のイメージ下位層ではない。新たな指定環境の測定記録はない。2.2 は検証スキル実行や archive 自体を指す作業ではない。
  - Unmet condition: 新規 sandbox の下位層から開始し、修正済み実行物で同一 ID の update が完了するまでを同一実行で追跡できない。
  - Fix target: Implementation（実測と証拠）
  - Recommendation: 新規 rootless Podman `spirits-sandbox` で同一 ID の `spirits managed-pi update` を実行し、コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、旧セット削除、配置、下位層の `current` 切替、リンク越しの内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に記録した後に限り 2.2 を完了とする（rule 1）。

#### WARNING
- **[W-3] 未解消：親子の結果型が二重定義のまま**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:94`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:40`
  - Evidence: 子が出力する `ChildResult` と親の JSON 解析後の型アサーションは別宣言で、片側だけのフィールド変更を型検査で照合できない。
  - Fix target: Implementation
  - Recommendation: 子の `ChildResult` を export し、親は `import type` で参照して宣言を一つにする（rule 4）。

- **[W-4] 未解消：fixture の未使用オプションが残る**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:139-155`
  - Evidence: 同ファイルの 176、193、263、280、296 行はすべて `makeCommitFixture()` であり、`current: false` でリンク作成を省く呼び出しはない。
  - Fix target: Implementation
  - Recommendation: `current` オプションを除き、常に `switchCurrent` を呼ぶ（rule 4）。

#### SPEC
なし。

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
- **[U-1] タスク 2.2 の新規 rootless Podman spirits-sandbox 実測**
  - Reason: 今回も `podman --version` と `spirits-sandbox --help` はともに command not found（exit 127）。指定環境の `suite-run.log` もない。自動検査には今回直接実行した結果だけを使用した。
  - Needs: 新規 sandbox を起動可能な環境で C-2 を実測し、別環境の結果を使う場合は対象ツリーの指紋を先頭行に記した `suite-run.log` にコマンドと終了値を残す。今回の差分確定時と判定直前の指紋はともに `4b5f78fcf8f5ade57f171bcf1c3971279c05638724d023c835a3cf7e92a23f6c`。証拠ファイル追加後は再計算する。

### Intent Comparison
- traceable: `packages/spirits/src/managed-pi/layout.ts:146-245` の ENOENT 分岐、実ディレクトリ検査、コピー保全・削除・復元は Anchor 1–5、In scope、D1–D3・D5 に対応。`install.ts:224-225` の配置後にリンクを切り替える順序は不変。D6 どおり同一 ID では切替に失敗しても既存リンクが新配置を解決する。復元自体の失敗とクラッシュは設計上の限界。
- 既存4件の起動時の非更新、明示更新、更新失敗時の維持、欠落 bundle の復旧は前回の結論を継承。追加5件は `managed-pi-layout.test.ts:360-542` で4入口の成功と host 終了値 0/3、保全失敗時の削除なし、配置失敗・部分削除後の復元、切替失敗時のリンク解決とエラーを確認。D4 の子は対象の fs 操作を差し替え、入口と配置処理は実装を通る。起動確認は実検証後の spawn 要求までで、指定環境実測とは区別した。既存テストの削除・緩和なし。
- next candidate: なし。out of scope: 自己更新、レイアウト、起動規則、環境側の回避への変更なし。`.pi/skills/openspec-review-rounds.md` は `apply-summary.md:45-47` で提出対象外。
- Lines: 27 / 60、超過なし。

### Comparison with verify1
通常検証レポートの指定がないため省略。指定された `d-verify3.md` を前回の深い検証として照合した。

### Failure Patterns
指定環境と代替実測の混同 | review, apply | 指定環境での実行を証拠から追跡できるまで代替マウントの成功を実測タスクの完了に算入しない。 | C-2

### Next Steps
- FAIL: 2.2 が完了するまで archive 不可。製品コードの追加修正は不要。
- UNVERIFIED: U-1 を指定環境で実測し、証拠と指紋付き `suite-run.log` を用意して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-release-dir-commit-cross-device
深い検証のうち次だけを修正する。記載のない修正、リファクタリング、テスト追加は禁止。intent.md は変更しない。

## Fix implementation
- [C-2] `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`: 新規 rootless Podman spirits-sandbox で修正済み実行物による同一 ID の `spirits managed-pi update` を実測する。コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、削除、配置、下位層 current の切替、リンク越しの内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に保存した後だけ 2.2 を完了にする。指定環境がなければ未完了を維持し、代替マウントで完了にしない（rule 1）。
## Not Fixing
- Next candidates: W-3, W-4
## When done
- `openspec validate fix-release-dir-commit-cross-device --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install` を実行し、変更ファイルと結果を報告する。別環境の結果は証拠追加後の対象ツリーの指紋を先頭行にした `suite-run.log` にコマンドと終了値を記録する。
- git 操作、openspec archive、openspec sync は行わない。
~~~