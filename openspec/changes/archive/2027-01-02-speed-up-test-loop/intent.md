# Intent

## Anchor

1. 実装→テストのループを短くする入口を、統合テストを除く高速な実行と、全件実行の 2 つにする。
2. 全件実行では統合テストを別プロセスで同時に走らせ、どちらかが失敗したら全体も失敗させる。
3. どの入口もテストの件数と検証内容を減らさない（削除・skip・アサーションの緩和はしない）。
4. JST 環境で失敗する `test/managed-pi-host-artifact.test.ts` は、`tar` の表示を UTC にして直す（環境変数 TZ で隠さない）。
5. 統合テストの 80 秒は、項目別の計測で原因を確定させてから修正方法を決める（互換ランナーの既定 15 秒タイムアウト待ちの累積は仮説）。
6. CI・`scripts/test-clean-env.sh`・`AGENTS.md` のテスト手順を入口と整合させ、CI は必ず全件を実行する。

## In and Out of Scope

### In scope

- 高速な実行（統合テストを除く `bun test --parallel` 系）と全件実行の入口を追加する。
- 全件実行の入口が、統合テストを別プロセスで並行起動し、両者の終了コードを合成する。
- 並列数の決め方を `design.md` に書く（メモリに乏しい環境と CI を考慮する）。
- `package.json` の `engines.bun` が `>=1.4.0` であることに対し、`--parallel` が下限版と CI の版で使えるか確認する。
- 並列実行でファイル間の干渉がないことを、複数回の実行で確認する。
- `tar --full-time -tvzf` を UTC 表示に切り替え、JST と UTC で同じ結果にする。
- 互換ランナーの項目別計測を追加し、80 秒の内訳を観測できるようにする。
- `.github/workflows/spirits-ci.yml`、`.github/workflows/spirits-release.yml`、`scripts/test-clean-env.sh`、`AGENTS.md` のテスト手順を新しい入口に合わせる。
- 変更前と変更後の所要時間・件数を記録する。
- 80 秒の主因が互換ランナーの待ち時間の累積だった場合の、タイムアウト値を変えない修正。

### Out of scope

- テストの削除、skip、アサーションの緩和、根拠のないタイムアウト値の短縮。
- テストの検証内容そのものの削減（速度は実行方法と待時間の排除でのばす）。
- 実測されていない原因（`--parallel` のメモリ消費、1.4.0 での並列実行の可否、統合テストの項目別内訳）に対する、計測前の修正内容の見込み確定。
- 製品コードの挙動変更、配布物・インストール手順の変更。
- 80 秒の主因が待ち時間の累積以外だった場合の修正（計測結果を記録し、別の change で扱う）。
- 実装そのもの（この change は計画のみ。実装は apply で行う）。

## Completion Criteria

- 統合テストを除く入口が、単独で成功率 100%（`bun run check` 相当の型検査は含めない）で完了する。
- 全件実行の入口が、統合テストを別プロセスで走らせ、片方の失敗全体を非ゼロにする。
- `TZ=Asia/Tokyo` と `TZ=UTC` のそれぞれで全件が成功し、`test/managed-pi-host-artifact.test.ts` が TZ の設定なしで同じ結果になる。
- 全件実行のテスト件数が、変更前に計測した全 170 ファイルの件数を下回らない（2734 件は統合テストを除く 169 ファイルの件数）。
- 統合テストの項目別計測が、compat ランナーの各項目（または待時間）をミリ秒つきで出力する。
- CI の両 workflow が全件実行の入口を 1 回ずつ実行する。
- 変更前と変更後の所要時間が、この change の `evidence/` に記録されている。

## Open Questions

なし

## Original Request

````
/opsx:propose speed-up-test-loop 目的: 実装→テストのループを短くする。テストの件数と検証内容は減らさない。 実測 (Bun 1.5.0、32スレッド): - packages/spirits の `bun test` は全170ファイルで127秒。 - うち test/managed-pi-integration.test.ts の install, update, launch, and the compatibility runner complete on a fixture set が80.5秒。 - これ以外の169ファイルは、TZ=UTC の `bun test --parallel=8` で12.5秒、2734件すべて成功 (1回のみの計測)。 - JST環境では test/managed-pi-host-artifact.test.ts が1件失敗する。90行目の `tar --full-time -tvzf` がローカル時刻で表示するため。TZ=UTC では通る。 含めること: 1. 統合テストを除く高速な実行と、全件実行の2つの入口。全件実行では統合テストを別プロセスで同時に走らせ、どちらかが失敗したら全体も失敗にする。 2. CI (spirits-ci.yml、spirits-release.yml)、scripts/test-clean-env.sh、AGENTS.md のテスト手順との整合。CIは必ず全件を実行する。 3. タイムゾーン失敗の修正。環境変数でTZを固定して隠さず、tar の表示をUTCにする案 (`--utc`) を第一候補とする。 4. 統合テストが80秒かかる原因の項目別計測。互換ランナー (scripts/managed-pi-compat/) の既定15秒のタイムアウト待ちの累積を疑っているが、未確認。計測を先のタスクに置き、原因が確定するまで修正方法を決め打ちしない。 design で決めること: - 並列数の決め方 (メモリの少ない環境とCIを考慮)。 - package.json の engines は bun >=1.4.0。`--parallel` が下限版とCIの版で使えるかの確認。 - 並列実行でファイル間の干渉がないことの確認方法 (複数回実行)。 対象外: テストの削除、skip、アサーションの緩和、タイムアウト値の根拠のない短縮。 完了条件: JSTとUTCの両方で全件成功。実行件数が変更前を下回らない。変更前後の所要時間を記録する。
````
