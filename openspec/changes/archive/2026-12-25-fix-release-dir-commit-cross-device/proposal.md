# Proposal

## Why

spirits のテスト環境 (rootless Podman overlayfs) では、イメージの下位層に焼き込まれた同一 set id の旧セットを退避する rename が EXDEV で失敗するが、`commitReleaseDir` の空の `catch {}` がそれを「旧セットが無い」と握り潰すため、後続の配置 rename が非空の旧ディレクトリに当たって ENOTEMPTY になり、`update` と `repair` の再インストールが常に失敗して真因 (EXDEV) が見えなくなる。テスト環境がコンテナである以上、環境側の回避ではなく `commitReleaseDir` のコード修正が本命である。

## What Changes

- `packages/spirits/src/managed-pi/layout.ts` の `commitReleaseDir` の最初の catch を ENOENT と非 ENOENT に分解する。ENOENT (旧セット無し) は従来どおり続行し、非 ENOENT は握り潰さず実際の理由を報告する。
- 旧セットが退避できない場合 (EXDEV 等) のフォールバックを追加する: 旧セットを退避先へコピーし、`releases/` 自体がリンクでないことを確認してから旧セットディレクトリを `rm -rf` し新セットを rename する。配置が失敗したらコピーから旧セットを復元する。既存の「ターゲットが `releases/` 配下」の検査はそのまま使う。rm/unlink は overlay の下位層ディレクトリでも (copy-up + whiteout で) 動作する。
- テストを追加する: 退避 rename が非 ENOENT エラーで失敗するクロスデバイス想定 → 同じ set id の再インストールが成功し、`current` が新セットを指し、旧の内容が残らない。ENOENT 経路 (初回インストール) は不変。フォールバックの削除も失敗する場合に退避の実際の理由で投げる。
- `managed-pi` への delta: 「明示的な更新と復旧」の要件本文に配置成功後の切替失敗時の例外を明記し、新しい要件「クロスデバイスファイルシステム上での再導入」を追加する (クロスデバイスファイルシステムでの再インストール成功 (update・repair・明示 install・現行規則が再導入を許す場合の自動再導入)、退避不能後の旧セット保全失敗、退避削除後の配置失敗 (削除前のコピーから復元され、維持保証は緩和しない)、配置成功後の `current` 切替失敗 (処理開始前に `current` が対象の同じ set id を指していた場合、切替後もリンクは配置済みのセットを解決する)、不在以外の退避失敗を握り潰さない、のシナリオ)。切替失敗時の保証は配置とリンクの解決に限定し、次回の起動が新しいセットを使えるかは起動時の形式判定・整合性検証・既存の再導入規則に従う。
- **BREAKING**: 同一 set id への配置が成功し `current` 切替だけが失敗した場合、新セットを確定点とし、更新失敗時の旧セット維持保証の例外とする (要件本文に明記)。
- 再現環境 (rootless Podman overlayfs) で失敗点がディレクトリ rename だけであることを実測確認する。`current` のシンボリックリンク差し替え (`switchCurrent`) はファイル rename として copy-up で通る前提の検証を含む。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `managed-pi`: 「明示的な更新と復旧」の要件本文に、同一 set id への配置成功後に `current` 切替だけが失敗した場合の例外 (新セットを確定点とする) を明記し、退避 rename ができないファイルシステム (EXDEV 等) での同じ set id の再インストールの成功と、退避削除後に配置が失敗した場合の挙動を新しい要件「クロスデバイスファイルシステム上での再導入」として追加する。更新失敗時の維持 (チェックサム検証など commit 前の失敗で旧セットが untouched) は変えない。

## Impact

- コード: `packages/spirits/src/managed-pi/layout.ts` の `commitReleaseDir` のみ。install / update / repair / bootstrap / 自動再導入のすべてがここを通るため、単関数の修正で全経路をカバーする。テストは `packages/spirits/test/managed-pi-layout.test.ts` (必要なら `managed-pi-install.test.ts`)。
- ホストの公開面への依存 (使う exports): なし。`@earendil-works/pi-coding-agent`、`@earendil-works/pi-coding-agent/rpc-entry`、`@earendil-works/pi-tui` のいずれにも触れない。ホストのソース差分は 0 のまま。
- 固定値・配布物への影響: なし。`PINNED_PI`、set id (`managedSetId()`)、manifest、チェックサム、バイナリ/バンドルの生成は不変。新規依存なし。
- リスクと既知の限界: フォールバックは削除前に旧セットをコピーする。削除後の配置が失敗してもコピーから旧セットを復元するため、維持保証は緩和しない。配置成功後の `current` 切替失敗では、処理開始前の `current` が対象の set id を指していた場合に限り、既存のリンクは配置済みのセットを解決し、dangling は生じない。次回の起動がそのセットを使えるかは起動時の形式判定・整合性検証・既存の再導入規則に従い、この変更では保証しない。BREAKING 例外 (利用者の決定 Q-1 選択肢 1): 同一 set id への配置が成功し `current` 切替だけが失敗した場合、配置済みのセットを確定点として維持する (非ゼロ終了と実際の理由を表示)。これは更新失敗時の旧セット維持保証の例外である。残存する限界: 復元も失敗した場合に旧セットを失う。保存済み manifest と Bun を失っている場合の復旧は既存インストーラーからの明示的な再導入であり、`spirits managed-pi repair` / update や旧バイナリへの差し戻しだけでは復旧しない。詳細は design.md。