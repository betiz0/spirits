# 意図

## Anchor

1. `commitReleaseDir`(packages/spirits/src/managed-pi/layout.ts)は旧セット退避の `rename(target, backup)` の失敗を空の `catch {}` で「旧セットが無い」と誤解釈して握り潰す。
2. 旧セットがイメージの下位層に焼き込まれた overlayfs(rootless Podman、userxattr)では、非空の下位層ディレクトリの別名への rename が EXDEV で失敗する(`renameat2` の実測済み)。上記の握り潰しが実際の理由を失くす。
3. その後の `rename(preparedDir, target)` が、依然存在する非空の旧ディレクトリに当たって ENOTEMPTY になる。これが利用者のエラー。
4. set id は `managedSetId()` = `pi-npm-<PINNED_PI.version>` でイメージ内の旧セットと同一 id のため、このファイルシステム上では同じ id の再インストールが必ず失敗する。初回インストールは旧ディレクト不在(ENOENT)で成功する。
5. update / repair / install / bootstrap / 自動再導入のすべてが `commitReleaseDir` を通るため、この関数の修正が全経路をカバーする。
6. 依頼はコード修正を本命とする。環境側の回避(イメージのスナップショット前に `releases/` を消す、wrapper の `rm -rf`)は本命ではない。

## In and Out of Scope

### In scope

- `commitReleaseDir` の最初の catch を ENOENT と非 ENOENT に分解する。ENOENT(旧セット無し)は従来どおり続行、非 ENOENT は握り潰さず実際の理由を報告する。
- 旧セットが非 ENOENT で退避できない場合のフォールバック。利用者の決定 (既存の維持保証を緩和しない): 退避先 `.previous-<pid>` へ旧セットをコピーし、`releases/` と target の両方を lstat して実ディレクトリであることを確認してから `rm -rf` し、新セットを rename する。配置失敗時はコピーから復元し、削除の途中失敗時も欠落部分を復元する。コピー失敗時は削除せず元の退避エラーで中断する。既存の「target が `releases/` 直下」の検査はそのまま使い、リンクや通常ファイルは削除しない。
- 配置成功後の `current` 切替失敗: 同一 set id への配置が成功した時点を確定点とし、旧セットを維持しない (既存の維持保証の例外、BREAKING)。切替失敗時もコマンドは非ゼロで終了し実際の理由を表示し、別のホストへ黙ってフォールバックしない。処理開始前に `current` が同じ set id を指していた場合、リンクは配置済みのセットを解決する (dangling は生じない)。次回の起動がそのセットを使えるかは、起動時の形式判定・整合性検証・既存の再導入規則に従い、この変更では保証しない。
- 上をカバーするテスト: 退避 rename が非 ENOENT エラーで失敗するクロスデバイス想定 → 同じ set id の再インストールが成功し、`current` が新セットを指し、旧の内容が残らない。update / repair / 明示 install / 自動再導入の各入口の実際の呼び出し経路 (表示と終了コードを含む) で確認する。ENOENT 経路は不変。退避の保全・削除・配置・切替のそれぞれの失敗で、実際の理由が表示され、旧セットが処理開始前の状態に戻る (切替失敗を除く)。
- 再現環境(依頼の rootless Podman overlayfs)で、失敗点がディレクトリ rename だけであることを確認する。`current` のシンボリックリンク差し替え(`switchCurrent`)はファイル rename として copy-up で通る前提の実測確認を含む。下位層ディレクトリの `rm -rf` (copy-up + whiteout) が成功するかは未確認であり、tasks 2.2 の実測対象とする。
- managed-pi capability の delta: 新しい要件「クロスデバイスファイルシステム上での再導入」に、クロスデバイス再導入の成功、退避不能後の保全失敗、削除後の配置失敗 (復元)、配置成功後の切替失敗 (確定点)、不在以外の退避失敗を握り潰さない、のシナリオを追加する。「明示的な更新と復旧」の要件本文には、維持保証の例外条件 (配置成功後の切替失敗) を明記する。

### Out of scope

- 環境側の回避: イメージのスナップショット前に `releases/` を消すこと、wrapper での事前 `rm -rf`。
- リリースレイアウト自体の変更(set id の命名、`current` の間接化、退避先用ディレクトリの場所)。
- 起動役の自己更新(`spirits update`、self-update capability)。ファイル rename は copy-up で通るためこの失敗は発生しない。
- spirits-sandbox のイメージ・コンテナ設定そのもの。
- コンテナ起動時の agent dir バックアップ(依頼で update と無関係と確認済み)。
- チェックサム検証など `installManagedSet` の他の失敗経路の変更。
- 起動時の形式判定・整合性検証・再導入規則の変更 (次回起動の可否を新しいセット向けに緩和しない)。

## Completion Criteria

- 旧セットが rename できないファイルシステム(EXDEV 等の非 ENOENT)で、同じ set id の再インストール(update / repair / install)が成功し、`current` が新セットを指して旧の内容が残らない。
- 退避が非 ENOENT で失敗しフォールバックの削除も失敗する場合、終了コードは非ゼロで、報告される理由は ENOTEMPTY ではなく退避の実際の理由になる。
- 同じ set id への配置が成功した後で `current` 切替だけが失敗した場合、終了コードは非ゼロで実際の理由が表示され、`current` は配置済みのセットを解決する。次回起動の可否は既存の規則に従う。
- 旧形式 (Bun digest を記録しない) の set を repair した後の起動拒否は変わらない。
- 既存の挙動は保たれる: ENOENT(旧セット無し)は従来どおりコミットされる。チェックサム不一致などの失敗では旧セットが変更されず起動可能なまま残る。
- 新規テストが `cd packages/spirits && bun test` で通り、`bun run check` が exit 0、`bash scripts/test-clean-env.sh check test install` が exit 0。
- `openspec validate fix-release-dir-commit-cross-device --strict` が exit 0。

## Open Questions

- (解決済み) フォールバックの配置失敗時の旧セット復元と、配置成功後の切替失敗時の確定点は、利用者の決定で「既存の維持保証を維持する」に確定した。design D5 と delta spec のシナリオに記録する。

## Original Request

````markdown
調査完了。結論から:
## 結論
`spirits-sandbox` の overlay ファイルシステムで**イメージの下位層にある既存セットを別名へ rename できない（EXDEV）** ため、`commitReleaseDir` の「旧セットを退避する」ステップが失敗する。だがこの失敗は `catch {}` で「旧セットが無い」と誤解釈され握り潰され、次の rename が依然として存在する非空の旧ディレクトリに当たって **ENOTEMPTY** になっている。

## 失敗の経路（コードと実測）
`packages/spirits/src/managed-pi/layout.ts` の `commitReleaseDir`:
```ts
try {
  await rename(target, backup); // releases/pi-npm-1.10.0 → .previous-<pid>
  movedPrevious = true;
} catch {
  // No previous set with this id. ← EXDEV をここで握り潰す
}
try {
  await rename(preparedDir, target); // .spirits-tmp-105 → releases/pi-npm-1.10.0
  // 旧ディレクトリまだ存在・非空 → ENOTEMPTY（利用者のエラー）
}
```
実測（このコンテナ内で strace）:
```
renameat2(".../releases/pi-npm-1.10.0", .../.previous-probe, RENAME_NOREPLACE) = -1 EXDEV (Invalid cross-device link)
```
- コンテナは rootless Podman（overlayfs root、`userxattr`、uid map `1000→0`）。`/home/spirits/.spirits` はバインドマウントではなく、**0.10.1 のセットがイメージの下位層に焼き込まれている**（birth は Dec 23 14:09 = イメージのスナップショット時、`bin/spirits` はまだ 0.10.1）。
- overlay は「非空の下位層ディレクトリを別名へ rename」を扱えない（rootless/userxattr の既知の限界）。一方**ファイル**の rename は copy-up で通るため、バイナリ置換は成功し `Updated spirits from 0.10.1 to 0.10.2` が出た（その 0.10.2 バイナリはそのコンテナの upper 層にあり、コンテナ終了で消えた）。ディレクトリ rename だけ故に失敗する。
- セット id は `managedSetId()` = `pi-npm-1.10.0`（`PINNED_PI.version` 由来）で 0.10.1 と同一なので、update は同じ id の再インストールになる。初回インストール（Dec 23）は旧ディレクト不在で ENOENT → 成功。下位層のセットを跨ぐ「再インストール」が occurred 今回が初めてで、必ず失敗する。

## 現状の影響
- 失敗した update コンテナは破棄済みで、イメージは 0.10.1 のまま。**同じ `spirits-sandbox update` は再現する**。
- 提案されている `spirits managed-pi repair` も保存済み manifest からの再インストールなので、同じ EXDEV→ENOTEMPTY で直せない。
- コンテナ内の `backups/agent-2026-12-24T06-54-23Z` と `agent-backup.json` は update ではなく、このコンテナ起動時（06:54:23）の launcher が agent ディレクトリ（`/agent`、310MB）をバックアップしたもので、update とは無関係。

## 調査中の副作用（報告）
EXDEV を実測するためセットディレクトリの rename 往復を行った。GNU mv は EXDEV を copy+delete にフォールバックしたため、セットは upper 層の同一コピーになり（中身は無傷: `spirits-extension.js` の sha256 が manifest と一致、全ファイル在る、`current` は有効、`.previous-probe` は消去済み）。このコンテナ instance では以后 rename が通るが、**新しいコンテナ instance はイメージの下位層から始まり同じく失敗する**。

## 修正提案
コード側（本来の修正箇所）:
1. `commitReleaseDir` の最初の `catch` を ENOENT と.other エラーに分解し、other は握り潰さない（少なくとも実際の理由を報告する）。
2. 旧セットが退避できない場合（EXDEV 等）のフォールバックとして `rm -rf target` を追加してから rename する。rm/unlink は overlay の下位層ディレクトリで(copy-up + whiteout で)動作する。新セットは commit 前に全て DL・検証済みなので、危険窓は既存の「2 つの rename の間」と同等で悪化しない。
環境側の回避（コード非変更）: イメージのスナップショット前に `releases/` を消す、または wrapper が update 前に `rm -rf ~/.spirits/managed-pi/releases/pi-npm-1.10.0` を実行する。ただし spirits のテスト環境がコンテナ（spirits-sandbox）である以上、コード修正が本命だ。

この修正（layout.ts の `commitReleaseDir` + テスト）を実装しますか?
````