# Integration verification: tasks 8.1 / 8.2

- 実施日: 2026-12-21
- change: `run-launcher-on-bundled-bun`

## 8.1

- `bun run check`: exit 0。Biome、`tsc -p tsconfig.scripts.json --noEmit`、`tsc --noEmit` がすべて成功した。
- `cd packages/spirits && bun test`: exit 0。`2585 pass`、`0 fail`、`11526 expect() calls`、`169 files`。
- `bash scripts/test-clean-env.sh`: exit 0。`check` / `test` / `install` / `tmux-verify` の全 suite が成功した。installer は `165 passed, 0 failed`、tmux-verify は `185 passed, 0 failed`、最終行は `ok - all suites passed with no spirits or pi variables in the environment`。

## 8.2

- `sh scripts/install.test.sh`: exit 0。`165 passed, 0 failed`。
- `scripts/self-update-smoke.sh`: exit 0。公開済み最新リリース `spirits-v0.9.14` の実コンパイル済み起動役から、現行 `dist` のシェル入口への更新と、既定経路・隔離経路・無 set 初回起動を確認した。

```sh
env -u SPIRITS_SMOKE_BOOTSTRAP -u SPIRITS_SMOKE_PI_TARBALL -u SPIRITS_SMOKE_BUN_TARBALL -u SPIRITS_SMOKE_THEME_DIR sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke dist/spirits-managed-pi-manifest.json dist/spirits-managed-pi-extension.js
```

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

- `openspec validate run-launcher-on-bundled-bun --strict`: exit 0。`Change 'run-launcher-on-bundled-bun' is valid`。
- `openspec status --change run-launcher-on-bundled-bun --json`: `proposal` / `specs` / `design` / `tasks` がすべて `done`、`isPlanningComplete: true`、`isComplete: true`。
- 8.2 で要求されていない追加の公式互換性測定および対話用 tmux マトリクスは実施していない。
