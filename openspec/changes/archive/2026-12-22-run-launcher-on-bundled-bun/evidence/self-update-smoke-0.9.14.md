# Self-update smoke: spirits-v0.9.14 -> 0.9.15-smoke

- 実施日: 2026-12-21
- 結果: **exit 0**
- 移行元: 公開済み最新リリース `spirits-v0.9.14` のコンパイル済み `spirits-linux-x64`
- 移行先: 現行作業ツリーの `dist/spirits-linux-x64`（POSIX sh 入口 + 埋め込み JS payload、検証用版 `0.9.15-smoke`）
- 段1・段2: `main` に入っているが未リリースのため、移行元の条件に含めない

## 移行元の確認

- Release: `spirits-v0.9.14`（公開日時 `2026-12-20T07:23:11Z`）
- 取得元: `https://github.com/betiz0/spirits/releases/download/spirits-v0.9.14/spirits-linux-x64`
- 実体: 81,405,408 バイト、SHA256 `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`
- 公開済みの `.sha256` と `sha256sum -c` が一致
- 旧起動役の版: `spirits 0.9.14 (Bun 1.4.2)`
- 新起動役の SHA256: `5ee14090c5be1c6e63088e20604a00c9d8ef8c1aa2a35b884301669df2558a99`

## 実行コマンド

```sh
env -u SPIRITS_SMOKE_BOOTSTRAP -u SPIRITS_SMOKE_PI_TARBALL -u SPIRITS_SMOKE_BUN_TARBALL -u SPIRITS_SMOKE_THEME_DIR sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke dist/spirits-managed-pi-manifest.json dist/spirits-managed-pi-extension.js
```

## 出力

```text
Old launcher reports: spirits 0.9.14 (Bun 1.4.2)
Running self-update from /tmp/spirits-provenance-0.9.14/spirits-linux-x64 to spirits 0.9.15-smoke...
Managed set verified [after-update]: current -> releases/pi-npm-1.10.0, Bun 1.5.0
Default and isolated routes verified [after-update]: Pi 1.10.0
Running self-update again on the current version with an executable-only release...
Managed set verified [after-current-version-run]: current -> releases/pi-npm-1.10.0, Bun 1.5.0
Managed set verified [fresh-default]: current -> releases/pi-npm-1.10.0, Bun 1.5.0
No-set first launch verified [fresh-default]
Managed set verified [fresh-isolated]: current -> releases/pi-npm-1.10.0, Bun 1.5.0
No-set first launch verified [fresh-isolated]
Self-update and first-launch smoke passed: spirits 0.9.15-smoke (Bun 1.5.0)
```

## 確認した範囲

- `spirits-v0.9.14` の実コンパイル済み起動役から、インストール先 `~/.spirits/bin/spirits` のシェル入口へ置き換わること
- 更新後の既定経路と隔離経路で Pi 1.10.0 が起動すること
- 現版での再実行と、managed 一式がない状態の既定経路・隔離経路の初回起動
- `current -> releases/pi-npm-1.10.0`、同梱 Bun 1.5.0、保存済みの Bun / 空設定 digest、および一時ディレクトリの掃除
