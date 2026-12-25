# Apply summary

- Change: fix-release-dir-commit-cross-device
- Progress: 8/8

## 1. commitReleaseDir の修正 (packages/spirits/src/managed-pi/layout.ts)

- Completed tasks: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6

### Decisions
- 失敗注入は `bun run` の隔離子プロセスで `mock.module("node:fs/promises")` を使い、本番 API には注入引数を足さなかった (design D4)。子は rename/rm/cp のみ差し替え、再帰を避けるため元関数を mock 前に保持する。
- `mock.module` を子プロセス内でだけ使う理由 (W-1): 本番 API に注入引数を足さず、親テストプロセスの fs を汚さないため。隔離効果は、差し替えが子のモジュール名前空間に閉じ、同じ `bun test` プロセスの他テストと親の実 fs 操作に影響しないこと。残るリスクは `mock.module` が実験段階の API なので host/Bun の更新で挙動が変わり得ることだが、その影響はこの子プロセスと 1.1–1.6 の検証に限定される。却下したのは親プロセスでの置換で、親の fixture 作成・検査まで差し替え対象になるため。
- 復元は `cp`(merge) に統一し、配置失敗時と削除途中失敗時の両方で欠落部分を復旧できるようにした。
- `.previous-<pid>` の後片付けは best-effort とし、失敗時は元の退避理由を優先して投げる。

### Deviations from design
- なし。

### Interfaces for later chunks
- 新規: `packages/spirits/test/fixtures/managed-pi-cross-device-child.ts`(隔離 fs 差し替え子。設定は `SPIRITS_XDEV_CONFIG` の JSON)。
- 本番 API は不変: `commitReleaseDir(root, setId, preparedDir)`。呼び出し元 `install.ts` も不変。

### Remaining issues
- なし(group 1 は 1.1–1.6 すべて完了)。group 2 の 2.1(フルゲート)と 2.2(overlayfs 実測)は未着手。

## 2. 統合検証

- Completed tasks: 2.1, 2.2

### Decisions
- 2.2 の再現環境: このコンテナは `CapEff=0` で兄弟コンテナを起動できないため、同じカーネルの同じ overlayfs (`redirect_dir=nofollow,uuid=on,userxattr`) を `unshare -rm` の user+mount 名前空間でマウントし、そのマージ先を `HOME` にして実測した。実行物は修正後のソースから `build-binaries.ts` で再生成した launcher と Bootstrap helper (sha256 を `evidence/summary.txt` に記録)。
- strace 全文は `$WORK` に置き、リポジトリには EXDEV の退避 rename・旧セット削除・配置 rename・`current` 切替だけを抽出した excerpt を残した。
- 2.1 の convention baseline は再記録不要と判定した (`architecture-conventions.test.ts` が新規 fixture を含めて通過)。根拠は `evidence/gates.txt`。
- 2.2 の指定環境はホスト側で用意した。コンテナの `/tmp` はホストと別で確認不能なため、実行定義をリポジトリのバインドマウント上 (`.gitignore` 済みの `.artifacts/xdev-env/`) に置き、ホストから `sh .artifacts/xdev-env/run-podman.sh` で実行した。イメージはビルド時に修正済み launcher を走らせてセットをイメージ層 (下位層) に焼き、同じ層で旧セットの目印も追加する。

### Deviations from design
- なし。2.2 は指定環境 (新しい rootless Podman の spirits-sandbox) で実測済み (`evidence/podman-summary.txt`)。
- 2.2 の代替実測 (`unshare -rm`) は `evidence/repro-overlayfs.sh` / `summary.txt` に参考として残す。完了条件には算入していない。全文 strace (5.3 MB) は `.artifacts/` に置き、変更ディレクトリには excerpt と sha256 を残した。

### Interfaces for later chunks
- 新規 API なし。追加ファイルは `openspec/changes/fix-release-dir-commit-cross-device/evidence/{repro-overlayfs.sh,README.md,gates.txt,summary.txt,update-run.log,repair-run.log,update-final-state.txt,repair-final-state.txt,strace-update-excerpt.log,strace-repair-excerpt.log,environment-check-2.txt,environment-check-3.txt,podman-summary.txt,podman-identity.txt,podman-initial-state.txt,podman-update-run.txt,podman-final-state.txt,podman-strace-update-excerpt.txt,podman-exit-code.txt}` と `.artifacts/xdev-env/` の実行定義 (いずれも `.gitignore` 済み)。

### Remaining issues
- なし。2.2 は 2026-12-25T03:36:45Z のホスト側 rootless Podman 実測で完了 (exit 0、`current` は新セットを指し旧マーカーは不在)。証拠は `evidence/podman-*.txt`、コマンドと識別子は `evidence/podman-summary.txt`。
- 過去の「このコンテナでは指定環境を起動できない」という確認は `evidence/environment-check*.txt` に残す (ホストへ委譲する前の probe)。
- W-3 (結果型の二重定義) と W-4 (fixture の未使用オプション) は今回の修正対象外 (Not Fixing)。

## 提出対象外

- `.pi/skills/openspec-review-rounds.md` (未追跡のプロジェクト用手順): この変更の成果物には含めない。ファイルは変更・削除しない (W-5)。

## Changed files

- /tmp/fsexp/target.ts
- /tmp/fsexp/child.ts
- /tmp/fsexp/cp-test.ts
- packages/spirits/src/managed-pi/layout.ts
- packages/spirits/test/fixtures/managed-pi-cross-device-child.ts
- /tmp/fsexp/child2.ts
- packages/spirits/test/managed-pi-layout.test.ts
- openspec/changes/fix-release-dir-commit-cross-device/tasks.md
- /tmp/ovl-probe.ts
- /tmp/ovl-probe.sh
- openspec/changes/fix-release-dir-commit-cross-device/evidence/repro-overlayfs.sh
- openspec/changes/fix-release-dir-commit-cross-device/evidence/README.md
- openspec/changes/fix-release-dir-commit-cross-device/evidence/gates.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/environment-check-3.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-summary.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-identity.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-initial-state.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-update-run.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-final-state.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-strace-update-excerpt.txt
- openspec/changes/fix-release-dir-commit-cross-device/evidence/podman-exit-code.txt
- .artifacts/xdev-env/{Dockerfile,run-podman.sh,verify-podman.sh,sanity.sh,README.md} (.gitignore 済み、提出対象外)
