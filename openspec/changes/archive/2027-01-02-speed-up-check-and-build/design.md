# Design

## Context

動機と予備計測は `proposal.md` の Why を参照。Linux x86_64 / Bun 1.5.0 で managed inputs 約6.7秒のうち Pi 生成が約5.3秒（tar・gzip だけで約1.9秒）、Bun 取得が約1.3秒だった。型チェックの短縮対象は Biome ではなく2プロジェクトの型検査である。これらは実装前の比較用測定を代替しない。

一次根拠は `docs/spirits-design.md` §4.5 と「managed 経路 (単一経路)」、`docs/spirits-m2-distribution.md` §5。現行の配布・起動契約は `openspec/specs/managed-pi/spec.md`、規約は `docs/architecture/convention-registry.md` の ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE を参照する。ホストの新しい挙動には依存しない。

## Goals / Non-Goals

- ローカルの反復を短縮し、同じ検査対象と配布バイト列を維持する。通常ビルドはキャッシュの存在にも版取得にも依存させない。
- `engines.bun` は `>=1.4.0` のまま。`bun run check` と CI・リリースの正本は Biome + `tsc`。診断文の完全一致や Bun 自体の置換は対象外。
- `PINNED_PI`、依存・lockfile、配布形式、起動役・Bootstrap・インストーラ、拡張とホストは変更しない。CI キャッシュ、外部共有、別バンドラーや AOT の導入も行わない。

## Decisions

以下の P-1〜P-9 はレビューで決定（利用者未確認）。レビュー時の判断と見直し条件を記録する。

### Decision 1: 高速入口と版ゲート（P-6・P-7）

`package.json` の `check:fast` から `scripts/check-fast.ts` を起動し、`tsconfig.scripts.json` の include に加える。`packages/spirits/src/update/version.ts` と同様に `Bun.semver.order` で実行版を 1.5.0 と比較する。下限未満なら必要版を示して非ゼロ。対応版ではルートで次を順次実行し、出力を引き継ぎ、起動失敗・シグナル・非ゼロの最初の時点で失敗として止める。

1. `biome check --error-on-warnings .`
2. `bun check --no-script --noEmit -p tsconfig.scripts.json`
3. `bun check --no-script --noEmit -p packages/spirits/tsconfig.json`

Bun 子プロセスは実行中の `process.execPath` を使う。`--no-script` はルートの `check` script との衝突を避ける。`scripts/test-loop.ts` のように版判定・コマンド列だけを純粋関数で検査可能にする。テスト専用の汎用 spawn 差し替え（N-2）は作らない。実プロセスと一時 fixture で診断・終了・非変更を検証する。複数の実行バックエンドが必要になれば見直す。

- P-6: 1.4.0、1.4.99、1.5.0-beta.1 は拒否、1.5.0、1.5.1 は受理。実入口は実行版に応じて拒否または成功を期待する。常時成功を要求すると下限で通常テストが壊れ、全スキップでは拒否を確認できない。下限を正式に上げたら見直す。
- P-7 / N-1: `package.json` に直接並べる案では未対応版でも先に検査が走る。小さな入口で「必要版の案内」と「最初の失敗で停止」を一元化する。版ゲートが不要になり既存入口で満たせるなら撤回する。正本置換や別の型検査依存の追加は、同等性の証拠不足と下限維持のため採らない。

### Decision 2: 完成した tarball を独立に再利用する

`scripts/build-managed-pi-inputs.ts` の既存 `buildPiNpmArtifact` と `buildBunArtifact` のオプションに `cacheDir?: string` を追加する。未指定ならキー計算、版取得、キャッシュ I/O を一切行わない。指定時も `buildManagedInputs` は毎回 bundle を作り、出力済み tarball とホスト JSON から manifest を作る。`sha256Hex`、`writeSha256Sidecar`、配布名の既存定数を再利用し、キャッシュ固有の形式版・名前はファイル局所定数とする。

**P-2: キーの入力**。種類別に順序を固定した入力を直列化し SHA256 で保存場所を決め、読み取り時に入力自体も照合する。絶対作業・出力パスは含めない。

| 対象 | 入力 |
|---|---|
| 共通 | 種類、形式版、ビルドスクリプト自身の SHA256 |
| Pi | 指定 Pi 版、ホストパッケージ名、毎回取得する installer 両ファイルの SHA256、OS/arch、実行 Bun 版、npm/tar/gzip 版、npm ci 引数・実効設定、tar 固定オプション、gzip レベル |
| Bun | `PINNED_PI` の配布 Bun 版・npm パッケージ、末尾スラッシュ等を正規化した取得元 URL |

Pi は実際の npm と同じ作業環境で、依存ツリー・リンク・対象プラットフォームを変える設定（install-strategy、bin-links、legacy-peer-deps、install-links、omit/include、os/cpu/libc 等）を照合する。実効設定を再現できないときは Pi のキャッシュを使わない。認証情報や設定全文は保存せず、資格情報を含む URL はキャッシュ対象外。ツール版の問い合わせは生成処理とは別に数える。まとめて無効化すると lockfile 変更だけで Bun を再取得するため採らない。両生成が不可分になれば見直す。

**P-1: overlay 入力**。`PiNpmArtifact.packageJson` は installer の JSON ではなく npm が配置したホスト自身の原文。Pi メタデータにその原文と SHA256 を保存し、ヒット時に digest、JSON、`hostDescriptor().packageName` と版を照合して同じ原文を返す。`createOverlayPackageJson` は従来どおりその原文を使う。installer の JSON での代用は誤りで、毎回の tar 展開も避ける。overlay がこの原文に依存しなくなれば撤回する。

**P-3: 信頼境界**。自己記録した SHA256 は破損検出用で、出所の証明ではない。利用者が管理する信頼済みローカル領域に限る。キャッシュと出力先は正規化したパスと既存の最寄りの親から解決した実体パスの両方で一致・相互包含を拒否する。新規キャッシュは所有者専用とし、ルートから各エントリまで所有者・グループ/他者の書き込み権限・symlink・ファイル種別を確認する。危険な箇所は読まず更新もしない。配布パスは定数から決める。共有キャッシュを無条件に信用せず、独立した真正性検証を導入するときに見直す。

**P-4: 失敗の境界**。CLI は `--cache-dir <dir>` と `--cache-dir=<dir>` を受け付ける。値欠落・空・次のオプションの取り込み・出力との重複は生成前に非ゼロ。空のキャッシュは正常なミス。検証不能・破損・読み取り失敗・版取得失敗は警告し該当側を通常生成する。キー不明なら保存しない。安全に書ける場合だけ修復し、保存失敗は警告に留める。全体を catch すると installer・npm ci・tar/gzip・Bun 取得・配布出力の失敗を隠すため、これらの例外は伝播させる。保存必須モードが必要になれば見直す。

**P-5: 公開と読み取り**。種類・キー別に同一ディレクトリの実行ごとに一意な一時ファイルを使い、完成 tarball、最後にメタデータの順で rename する。自分の一時ファイルだけを片付ける。組全体の同時置換は仮定しない。形式・キー・サイズ・SHA256・Pi 固有入力が揃った組だけを採用し、検証したバイト列を開き直さず出力して sidecar を作る。グローバルロックは異常終了時の回復を増やすため使わず、並行ミスの重複生成は許容する。競合やメモリ負荷が実測上問題なら再検討する。

**P-7: 継ぎ目の対価と撤回条件**

- N-3: 既存2関数への任意指定で通常生成を残し、部分ヒットに対応する。指定なしで常時再生成する案では反復を短縮できず、既定キャッシュではクリーンビルドが前回状態に依存する。ヒットの短縮が確認できないか既存経路で代替できれば撤回する。
- N-4: メタデータ付き完成品を保存することで、npm HTTP キャッシュや node_modules の再利用だけでは残る tar・gzip も省略する。Bun 内蔵キャッシュだけでは配布バイト列の照合を統一できない。成果物一致を保てないか既存の信頼済み保存機構で代替できれば撤回する。

**P-8: fixture**。`packages/spirits/test/managed-pi-host-artifact.test.ts` の installer と fake npm に独立した JSON 入力、版応答、呼び出し記録を追加し、同じファイルに fixture registry とキャッシュケースを置く。別ファイルへのコピーや利用者が1つの共通モジュールは作らない。独立した複数ファイルで必要になれば共通化を再検討する。

### Decision 3: 起動前検証は維持する

シェル入口は起動役 JS より前に、JS は Pi より前に Bun と空設定を検証する。直接 JS を起動する経路でも検証を維持するため、約0.15秒の二重ハッシュを削らない。環境変数による検証結果の受け渡しは呼び出し側が変更でき、並列化も検証前に対象を実行できないため採らない。

### Decision 4: 変更前の基準と同じ条件で測る（P-9）

実装前に `evidence/baseline.md`、実装後に `evidence/measurements.md` を change 内に作る。Linux x86_64、同一 Bun 1.5.0 以上・ツール版・固定入力・spirits 版で、コマンド、環境、各回の時間、中央値、全配布ファイルの digest を残す。前後の正本検査・未指定ビルド、変更後の高速入口・ミス・ヒットは各3回。出力先は毎回空にし、ミスは毎回新しい空キャッシュ、ヒットは直前のミスで保存した組を使う。単発や予備値だけではネットワーク等の変動を区別できない。ばらつきで判断できない場合は回数を増やす。

一時 HOME で `bash scripts/test-clean-env.sh -- <command>` を使い、継承した `PI_*`・`SPIRITS_*` を除く。前後の `test:all` は parallel と integration 別に件数を残す。起動は隔離 HOME に対応する一式と起動役がある場合のみ、`.pi/skills/interactive-testing.md` に従い専用 `TMUX_TMPDIR` と `scripts/tmux-verify.sh run` を使う。ペイン内で起動役を実行する直前から入力欄の初表示までを同じ観測間隔で各3回測り、判定に使った表示と間隔を記録する。終了待ち・後処理は含めず `scripts/tmux-verify.sh check` で残留を確認する。不可なら各記録に理由を書き、比較済みとしない。

## Risks / Trade-offs

- [Risk] 内蔵検査が型エラーを見逃す → Mitigation: 正本は維持し、実リポジトリと両プロジェクトのエラー fixture で成否を比較する。差異は記録し、解消まで高速入口を採用しない。
- [Risk] 入力漏れ・途中状態で配布物が変わる → Mitigation: 部分ミス、破損、並行実行をテストし、全ファイルを未指定と比較する。差異が残ればキャッシュを採用しない。
- [Risk] コメント変更でもミスになり、ヒットにも installer 取得と版照会が残る → Mitigation: 誤再利用を避けるため許容し、実測で効果を確認する。

## Migration Plan

1. 変更前の基準とテスト件数を記録する。
2. 高速入口と版別テストを追加し、正本・workflow の維持を確認する。
3. キャッシュ検証・保存、Pi、Bun と CLI の順に既存スクリプトと fixture を拡張し、各段階でテストする。
4. 組み合わせ回帰を確認し、AGENTS、CONTRIBUTING、各 README を更新する。
5. 変更後の比較と統合検査を行い、`evidence/final-gates.md` に結果を残す。
6. ロールバックは高速入口・専用テスト・script と include の追加、キャッシュ指定・処理・追加テスト、関連文書を戻す。既存テストと通常生成を維持し、未指定時に残存キャッシュを読まない。配布物や起動経路の移行は不要。

## Open Questions

なし。CI キャッシュの導入は別 change とする。
