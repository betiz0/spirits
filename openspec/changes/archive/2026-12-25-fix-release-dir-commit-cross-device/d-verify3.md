## Deep Verification Report: fix-release-dir-commit-cross-device

- Verification target: 8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04..8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh check test install`（隔離 HOME）
- strict validation: `openspec validate fix-release-dir-commit-cross-device --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-release-dir-commit-cross-device/d-verify1.md`)

### Verdict
FAIL / UNVERIFIED

前回8件中5件は解消。アーカイブを止めるのは **C-2（タスク 2.2）だけ**。指定環境で未実測という記録は正しくなったが、実測そのものは完了していない。W-3・W-4 は前回の修正対象外で、未解消のまま。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2704 / failure 0（169 ファイル）。clean-env でも 2704 / 0、install 171 / 0。`bun run check` exit 0 |
| convention check | success 7 / failure 0（`architecture-conventions.test.ts` 単独でも実行） |
| unverified | 1 item（U-1） |
| requirements | as intended 2 / of 2 |
| scenarios | behaviour confirmed 9 / of 9, tests substantive 9 / of 9（指定環境固有の実測は別途 U-1） |
| out-of-spec changes | behaviour changed 0 / none 0（提出対象外の手順書を除く） |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 1（W-3、前回から継続） |
| tasks | completed 7 / of 8（1.1–1.6、2.1 完了。2.2 未完了） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | JSON で設定と結果を渡す隔離テスト子プロセス | boundary | `packages/spirits/test/managed-pi-layout.test.ts:115`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:17` | D4: テストは隔離したテストプロセス内の fs 差し替えで行う | ARCH-SRC-DEV、ARCH-RESOLVE | W-3 |

単体と4入口の両方で同じ子を使用。本番の公開 API、依存パッケージ、ホストには変更なし。規約正本は基準コミットと全文一致。SHALL 9件の所属・依存方向（ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-SRC-DEV）、公開面・解決（ARCH-PI-BOUNDARY、ARCH-RESOLVE）、値の循環（ARCH-CYCLE）、正規化した本体重複（ARCH-DUP）は全件検査内。検査・例外・基数の緩和なし。テスト内の型宣言は ARCH-DUP の対象外。

### Findings

前回も同一 HEAD の未コミット状態であり、前回の作業ツリーとの差分は Git から分離できない。基準からの差分と未追跡ファイルを確認し、前回の対象・指摘位置を再検証した。変更のない範囲は前回の結論を引き継いだ。

| 前回 ID | 状態 | 再検証の根拠 |
|---|---|---|
| C-1 | 解消 | `packages/spirits/test/managed-pi-layout.test.ts:397-542` で update、repair、install、自動再導入の各経路に配置・保全・部分削除・切替失敗を注入。終了値 1、理由、旧内容または新配置、保全失敗時の削除なし、自動経路の非起動を検査。明示3入口は復元後の実検証と起動要求まで確認し、欠落済み repair は欠落を維持。単独実行 25 件成功、148 assertions。 |
| C-2 | 未解消 | `tasks.md:15` は未完了に訂正。指定環境での実測は未実施。 |
| W-1 | 解消 | `design.md:58-59`、`apply-summary.md:11-12` は子内限定の `mock.module` の理由、隔離効果、API 変更リスクを記録し、親での置換だけを却下。 |
| W-2 | 解消 | `design.md:68` は `layout.ts:168-170` と同じく、再帰コピーで復元し、復元が失敗しても退避コピーの削除を試行すると記載。 |
| W-3 | 未解消 | 親子の結果型は二重定義のまま。 |
| W-4 | 未解消 | `current: false` の呼び出しは依然ない。 |
| W-5 | 解消 | `apply-summary.md` の「提出対象外」で `.pi/skills/openspec-review-rounds.md` を除外。ファイルは指示どおり未追跡で残っており、ステージされていない。 |
| S-1 | 解消 | `specs/managed-pi/spec.md:52`、`design.md:69`、`tasks.md:10` が取得可能時の再導入と取得不能時の拒否を区別。`launch.ts:123-139`、`prepare.ts:86-96` と一致。直接検証のエラーと隔離起動の案内も区別した。 |

#### CRITICAL
- **[C-2] 新規 rootless Podman spirits-sandbox での実測が未完了**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/README.md:13-18`
  - Evidence: `evidence/summary.txt:4-7` と手元の `strace-*-excerpt.log` は、同一コンテナ内の別マウントで update・repair ともに EXDEV → 削除 → 配置 → current 切替 → exit 0 を示す。新規コンテナのイメージ下位層を起点とする実測ではない。2.2 は未チェックであり、archive や検証手順自体を指す作業ではない。
  - Unmet condition: 指定環境で修正済み実行物が同一 ID を再導入した一回の実行を追跡できる証拠がない。
  - Fix target: Implementation（実測と証拠）
  - Recommendation: 新規 rootless Podman spirits-sandbox で同一 ID の `spirits managed-pi update` を実測し、コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、削除、配置、下位層 current の切替、リンク越しの内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に残してから 2.2 を完了にする（rule 1）。

#### WARNING
- **[W-3] テスト親子が結果型を二重定義している**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:94`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:40`
  - Evidence: 親は JSON を独自の `ChildResult` に型アサーションする。現在のフィールドは一致するが、片側だけを変更しても型検査で検出できない。
  - Fix target: Implementation
  - Recommendation: 子の結果型を親から型のみで参照し、宣言を一つにする（rule 4）。

- **[W-4] fixture の未使用分岐が残っている**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:139-155`
  - Evidence: `makeCommitFixture` の呼び出し5か所はすべて引数なしで、`current: false` は選択されない。
  - Fix target: Implementation
  - Recommendation: 未使用のオプションを除き、常に `switchCurrent` を呼ぶ（rule 4）。

#### SPEC
なし。前回 S-1 は解消。

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
- **[U-1] タスク 2.2 の指定環境実測**
  - Reason: `podman --version`、`spirits-sandbox --help` はいずれも command not found（exit 127）。代替マウントの既存記録を指定環境の結果として採用していない。自動検査は今回直接実行し、過去の実行ログによる代替なし。
  - Needs: 新規 rootless Podman spirits-sandbox を起動できる環境で C-2 を実測する。別環境の実行記録を再検証に渡す際は対象ツリーの指紋を先頭行に記した `suite-run.log` にコマンドと終了値も記録する。

### Intent Comparison
- traceable: `layout.ts:146-245` の ENOENT 判別、実ディレクトリ確認、保全、削除、配置、失敗時の復元は Anchor 1–5、In scope、D1–D3・D5 に対応。`install.ts:224-225` の配置後にリンクを切り替える順序は不変。D6 の確定点は配置成功で、同じ ID の旧リンクは切替失敗後も新配置を解決する。二重障害時の復元失敗とクラッシュは設計記載の限界。
- 既存4シナリオの起動時に更新しない、明示更新、検証失敗時の維持、欠落 bundle の復旧は前回の結論を継承。追加5シナリオは `managed-pi-layout.test.ts:360-542` で4入口の成功と host 終了値 0/3、保全失敗、配置失敗、切替失敗、部分削除失敗の復元を照合した。子が差し替えるのは対象の fs 操作で、配置・検証と入口のエラー処理は実装を通る。復元後の起動検査は `verifyManagedSet` と `launchManagedPi` を実行し、最後の spawn でコマンドを捕捉する。実ホストの起動実測とは区別した。既存テストの削除や緩和なし。
- next candidate: なし。out of scope: 自己更新、起動規則、レイアウト、環境側の回避に変更なし。独立したレビュー手順は提出対象外。
- Lines: 27 / 60、超過なし。

### Comparison with verify1
今回渡されたのは前回の深い検証 `d-verify1.md` のみ。通常検証レポートとの比較は省略した。

### Failure Patterns
入口別の失敗検証の欠落 | review, apply | 共通処理の単体確認だけで済ませず各入口の失敗段階ごとに表示と終了値と復元後の状態を照合する。 | C-1
指定環境と代替実測の混同 | review, apply | 指定環境と実測環境を照合し代替環境での成功だけでは実測タスクを完了にしない。 | C-2

### Next Steps
- FAIL: C-2 の実測が完了するまで archive 不可。製品コードの追加修正は不要。
- UNVERIFIED: U-1 を指定環境で実施し、同一実行の証拠と指紋付き `suite-run.log` を用意して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-release-dir-commit-cross-device
深い検証のうち次だけを修正する。記載のない修正、リファクタリング、テスト追加は禁止。intent.md は変更しない。

## Fix implementation
- [C-2] `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`: 新規 rootless Podman spirits-sandbox で修正済み実行物による同一 ID の `spirits managed-pi update` を実測する。コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、削除、配置、下位層 current の切替、リンク越しの内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に保存した後だけ 2.2 を完了にする。指定環境がなければ未完了を維持し、代替マウントで完了にしない（rule 1）。
## Not Fixing
- Next candidates: W-3, W-4
## When done
- `openspec validate fix-release-dir-commit-cross-device --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install` を実行し、変更ファイルと結果を報告する。別環境の実測は対象ツリーの指紋を先頭行にした `suite-run.log` にコマンドと終了値を記録する。
- git 操作、openspec archive、openspec sync は行わない。
~~~