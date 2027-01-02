# 公式モードの一回実行 (8.4 / G-1)

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / nproc 32 / TZ 未設定 (システム時刻帯 UTC)

`docs/spirits-host-upgrade.md` の手順 6 に従い、既存の `dist` を `--inputs` として公式モードを 1 回実行した。

```sh
artifact_root="$(mktemp -d /tmp/spirits-pi-artifact-root.XXXXXX)"
cp dist/spirits-managed-pi-manifest.json "$artifact_root/manifest.json"
cp dist/pi-node-modules.tar.gz "$artifact_root/pi-node-modules.tar.gz"
tar -xzf dist/bun.tgz -C "$artifact_root" --strip-components=2 package/bin/bun
chmod 755 "$artifact_root/bun"
bun scripts/managed-pi-compat/run.ts \
  --inputs dist \
  --artifact-root "$artifact_root" \
  --commit "$(git rev-parse HEAD)" \
  --out openspec/changes/speed-up-test-loop/evidence/official-result.json
```

- 使用した artifact root: `/tmp/spirits-pi-artifact-root.nz1Mr9`
- `--commit`: `2acaf2c80afbaaf48dc92a4b293654cf86359287`
- 所要時間: 261445 ms
- exit code: 0

## 結果

| state | 件数 |
|---|---:|
| confirmed | 46 |
| limited | 0 |
| unavailable | 0 |
| not-run | 3 |
| failed | 0 |

- `compatibilityMet`: `true`
- `mode`: `official`
- 項目数: 49
- 結果 JSON: `openspec/changes/speed-up-test-loop/evidence/official-result.json`

手順 6 の完了確認 (`Compatibility met` が真、`failed` が 0 件、`not-run` が成功として扱われていない) を満たす。
