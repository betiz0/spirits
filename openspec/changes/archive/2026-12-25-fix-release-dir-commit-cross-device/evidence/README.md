# 再現環境での実測 (tasks 2.2)

このディレクトリには 2 種類の結果がある。

| 種類 | 場所 | 指定環境か |
| --- | --- | --- |
| 新しい rootless Podman の `spirits-sandbox` | `podman-*.txt` と `podman-summary.txt` | はい (tasks 2.2 の完了条件) |
| 代替マウント (`unshare -rm` の overlayfs) | `repro-overlayfs.sh` と `summary.txt` など | いいえ (参考) |

## 指定環境での実測 (新しい rootless Podman)

このコンテナには podman が無く兄弟コンテナを起動できないため、ホスト側で実行した。実行定義は
リポジトリのバインドマウント上 (`.gitignore` 済み) にあり、ホストから同じ相対パスで再実行できる。

| 実行定義 | 内容 |
| --- | --- |
| `.artifacts/xdev-env/Dockerfile` | セットをイメージ層 (下位層) に焼く rootless Podman イメージ |
| `.artifacts/xdev-env/run-podman.sh` | イメージ構築 → コンテナ内で `strace -f` 付き `spirits managed-pi update` |
| `.artifacts/xdev-env/verify-podman.sh` | 証拠の検査 (12 項目) |

```sh
sh .artifacts/xdev-env/run-podman.sh    # ホスト側、リポジトリルートから
sh .artifacts/xdev-env/verify-podman.sh
```

| ファイル | 内容 |
| --- | --- |
| `podman-summary.txt` | コマンド、イメージ id、実行物 sha256、初期状態、EXDEV・削除・配置・切替、`current` 経由の内容、exit 0 |
| `podman-identity.txt` | launcher と Bootstrap helper の sha256 と版 |
| `podman-initial-state.txt` | 下位層の初期状態 (`current` と旧マーカー) |
| `podman-update-run.txt` | launcher の出力と `exit=0` |
| `podman-final-state.txt` | `current` の解決先、旧マーカー不在、`manifest.json` 存在 |
| `podman-strace-update-excerpt.txt` | 退避 rename の EXDEV、旧セット削除、配置 rename、`current` 切替 |
| `podman-exit-code.txt` | 更新の終了コード (0) |

## 目的

イメージの下位層に焼き込まれた同じ set id のセットを、`commitReleaseDir` が退避 rename で
動かせない (EXDEV) ファイルシステム上で、同じ set id の再導入 (`update` / `repair`) が
exit 0 で成功し、`current` が新セットを指すことを実測する。あわせて、失敗点がディレクトリ
rename だけであり、`switchCurrent` (古い `current` が下位層の場合を含む) がファイル rename
として通ることを同じ実行で確認する。

## 環境

このコンテナのルートは rootless Podman の overlayfs (`redirect_dir=nofollow,uuid=on,userxattr`)
で、`CapEff=0` のため兄弟コンテナを起動できない。そこで、同じカーネルの同じ overlayfs を
user+mount 名前空間 (`unshare -rm`) でマウントし、そのマージ先を `HOME` にして実測する。
マウントオプションはルートの overlay と同じ `userxattr` なので、rename/delete の挙動は同じ
経路になる。下位層に置くセットは、修正を含む実行物 (この変更後の `build-binaries.ts` が
生成する launcher と Bootstrap helper) 自身でインストールしたものを使う。

- launcher / Bootstrap helper: この変更後のソースから `bun scripts/build-binaries.ts` で再生成
- managed inputs (extension / pi-node-modules.tar.gz / bun.tgz / manifest): リポジトリの `dist/` を
  そのままローカルサーバーで配信 (修正は launcher と Bootstrap helper 側に入る)
- 配信は `scripts/serve-static.ts`。release の URL 布局
  (`<base>/<owner>/<repo>/releases/download/<tag>/<asset>`) に合わせる

## 再現手順

```sh
cd /home/betiz/projects/spirits
unshare -rm sh openspec/changes/fix-release-dir-commit-cross-device/evidence/repro-overlayfs.sh
```

スクリプトがやること:

1. 修正を含む launcher と Bootstrap helper を `$WORK/dist` にビルドする
   (`--inputs dist` で既存の `bun.tgz` を再利用)。
2. リリースツリーをローカルサーバーで配信する。
3. `HOME=<lower>` で launcher を 1 回起動し、セットを下位層に焼く (初回インストール、
   ENOENT 経路)。旧セットに目印 `old-marker.txt` を置く。
4. 下位層を overlay の `lowerdir` にしてマウントし、`HOME=<merged>` で
   `managed-pi update` と `managed-pi repair` を `strace -f` 付きで実行する。
5. 終了コード、`current` の解決先、目印の不在、`manifest.json` の存在を確認する。

`WORK` (既定 `/tmp/spirits-xdev-repro`) にstrace の全文が出る。リポジトリに残すのは
実行ログと、測定に必要な行だけを抽出した excerpt である。

## 出力

| ファイル | 内容 |
| --- | --- |
| `summary.txt` | 両入口の exit code、`current` の解決先、目印の不在、実行物の sha256 |
| `update-run.log` / `repair-run.log` | launcher の標準出力・標準エラーと `exit=` |
| `update-final-state.txt` / `repair-final-state.txt` | 実行後の `current` と内容の確認 |
| `strace-update-excerpt.log` / `strace-repair-excerpt.log` | EXDEV の退避 rename、旧セットの再帰削除、配置 rename、`current` 切替 |

## 結果

- `managed-pi update`: exit 0。`current -> releases/pi-npm-1.10.0`、目印は不在。
- `managed-pi repair` (Bootstrap helper 経由): exit 0。同上。
- 退避 rename は `-1 EXDEV`、旧セットは `AT_REMOVEDIR` で削除、配置は
  `.spirits-tmp-*` から `releases/pi-npm-1.10.0` への rename、`current` は
  `.current-*` から `current` への rename で成功。EXDEV 以外の rename 失敗は無い。