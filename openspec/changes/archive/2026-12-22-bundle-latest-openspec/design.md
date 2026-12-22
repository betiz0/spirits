# Design

## Context

See proposal.md - Why. 現行の制約は次の通りである。

- `packages/spirits/src/constants.ts` は OpenSpec の standalone archive を `v2.4.1` の完全 URL と固定 SHA256 で保持している。`OPENSPEC_MIN_VERSION` は別の検出下限として使われる。
- `packages/spirits/src/update/release.ts` は spirits 自身の Releases API 呼び出し、idle timeout、release URL の組み立てを担うが、repository と `spirits-v*` の tag prefix に固定され、公開からの経過時間で候補を絞り込まない。
- `packages/spirits/src/update/openspec-artifact.ts` は固定 archive を download・digest 検証・展開・atomic rename し、失敗時も既存ファイルを保つ。`packages/spirits/src/update/download.ts` の checksum list は現状先頭 entry しか読まない。
- `scripts/install.sh` の `offer_openspec` は、CLI が無いこと、起動役の help、制御端末を条件に `[y/N]` を出す。`packages/spirits/bin/bootstrap.ts` は自己更新の本体置換の後に managed 一式を導入し、通常起動とは別の経路である。
- Primary references: `docs/spirits-design.md` の OpenSpec 導入と配布の節、および `add-openspec-bootstrap` の design Context F-10 / Decision 5。ホストの公開 API を新たに使う決定はない。

## Goals / Non-Goals

**Goals:**

- インストールと自己更新から、手動コマンドを経ずに同じ OpenSpec 取得処理を呼べるようにする。
- release の選択と archive の信頼根を実行時に解決し、検証済みの archive だけを配置する。
- OpenSpec 側の失敗を spirits の起動・本体更新・managed 一式から切り離し、既存 CLI の継続利用を保つ。

**Non-Goals:**

- OpenSpec を managed set に入れたり、新しい層・host API・npm 依存を追加すること。
- Pi 1.10.0、Bun 1.5.0、Linux x86_64 のみという対象、`OPENSPEC_TELEMETRY`、`OPENSPEC_MIN_VERSION`、プロジェクトの `openspec init` への同意を変えること。
- 通常起動や裏での更新確認、ブランチ管理・git 操作・archive・sync、既存 spec の約束を超える計測・テスト。
- `SPIRITS_OPENSPEC` の既存の適用範囲を拡張すること。

## Decisions

### D1. 取得の呼び出し点は install.sh と自己更新の成功経路に限定する

`install.sh` は、 spirits 本体と managed 一式の処理が成功した後に、配置済みの起動役の公開 `--help` に動的取得対応を識別する表示がある場合だけ、起動役の `openspec install` と同じ取得処理を best-effort で呼ぶ。`spirits update` は、自己更新を実行する起動役自身の公開 `--help` に同じ表示がある場合だけ、同じ処理を呼ぶ。置換しない最新・新しい版の no-op も、実行中の起動役に表示がある成功経路に含める。動的取得対応の表示が無い旧起動役が実行する初回更新では、置換後の新起動役に表示があってもその更新では OpenSpec を取得せず、既存 CLI を保持する。次の動的取得対応版で実行する `spirits update` から取得を試みる。既存の `openspec install` marker だけを持つ旧版の起動役では、確認も取得も既存 CLI の置換もせず既存を保つ。OpenSpec 固有の `[y/N]` と制御端末の条件は廃止し、プロジェクトの `openspec init` の同意だけは維持する。

**代替案:** 手動コマンドだけ、または既存の同意を残す案は、新規インストールで自動に揃わないため却下する。通常起動時に確認する案は、裏での更新確認を足さないという制約に反する。既存 marker だけで自動取得を判定する案は、固定版取得の旧起動役と動的取得対応の新起動役を区別できないため却下する。

### D2. 既存の release resolver を repository と年齢門に対応させる

`packages/spirits/src/update/release.ts` の Releases API・fetch・timeout・release URL の仕組みを、repository owner/name、tag prefix、公開日時の年齢門、時計の注入に対応させる。spirits 自身の呼び出しは既存の `spirits-v*` の選択を保ち、OpenSpec は `Fission-AI/OpenSpec`、`v*`、172800 秒を用いる。API の新しい順から draft/prerelease と年齢門を通らない release を除き、適格な先頭を選ぶ。メジャー版の制限は設けない。

**代替案:** OpenSpec 専用の新しい release 層、または別の固定版を定数で置く案は、新層の追加と版の固定を防ぐため却下する。`published_at` が読めない release は適格としない。

### D3. same-release の SHA256SUMS で archive を検証する

選択した tag から `openspec-linux-x64.tar.gz` と `SHA256SUMS` の URL を組み立て、`SHA256SUMS` から `openspec-linux-x64.tar.gz` に対応する entry を選ぶ。既存の download / digest / extraction / atomic placement を再利用し、archive のバイト列を照合してから展開する。複数 entry の checksum list に対応させるため、既存の `update/download.ts` の parser を拡張するか、同じ層内の薄い該当-entry helper を使う。

展開した `openspec` は、リンクを追跡しない確認（`lstat`）で通常ファイルだと分かった場合だけ権限を 0o755 に上げて配置する。`tar` は archive 内の symlink を symlink のまま復元するため、現行の `stat` ではリンク先を追跡してリンク先が通常ファイルなら適格と判定してしまい、続く `chmod` はリンク先の権限を変え、`rename` はリンク自体を配置先へ移す。リンク先が staging 内の一時ディレクトリにあれば直後の掃除で失われて配置先が壊れたリンクになり、staging 外なら配置先が利用者の別のファイルを指す。よってリンクは適格とせず、リンク先の権限もリンク自体も変更しない。

**代替案:** 固定 URL と固定 SHA256、または checksum file の先頭 entry を使う案は、動的 release と複数 asset の要件を満たさないため却下する。該当 entry が無い、または digest が一致しない場合は展開せず、既存ファイルを変えない。リンクを追跡して解決できた実体を配置する案は、spirits が利用者の意図しないファイルを起動役として配置し、その権限まで変えるため却下する。

### D4. 自動取得は best-effort、手動コマンドは既存の失敗契約を保つ

自動呼び出し側は OpenSpec の取得失敗を警告にとどめ、 spirits 本体・managed 一式・その後の起動の成否を変えない。手動の `spirits openspec install` は、取得・検証・配置の失敗時も非ゼロを返す。取得成功時は既存 CLI を選択版へ置換し、失敗時は元のファイルを保持する。 spirits 本体または managed 一式の更新が失敗した場合は OpenSpec を取得しない。

自動取得が置換対象とするのは配置先の既存の実行可能な通常ファイルだけとし、実行不可能な通常ファイルとシンボリックリンク（リンク先が消えているものを含む）は保持する。現行の `scripts/install.sh` は `-e` と `-L` で配置先に何があっても保っているが、自動取得はそのゲートを無くすため、実行不可能なファイルとリンクの保持は取得前の条件としてインストーラと自己更新の両経路に残す。配置処理自体は D3 の展開条件（リンクを追跡しない確認で通常ファイルだと分かったものだけを受け付ける）へ改めるが、手動コマンドの失敗契約と置換の挙動は変えない。

**代替案:** 既存 CLI を常に残す、または OpenSpec の失敗で `spirits update` を失敗させる案は、最新版の取得と best-effort の要件に反するため却下する。

### D5. 固定値と spec の変更範囲を限定する

`OPENSPEC_STANDALONE_URL` と `OPENSPEC_STANDALONE_SHA256` だけを削除し、OpenSpec の repository・asset 名・年齢門などの固定の契約語は既存の constants の場所に置く。OpenSpec の選択版と digest は固定値にしない。`OPENSPEC_MIN_VERSION` と `OPENSPEC_TELEMETRY` はそのまま残す。`openspec-integration` の Purpose は、existing capability の Purpose 変更手順に従って main spec を直接更新し、delta spec には Purpose を書かない。検出・供給・初期化の requirement は維持する。

**代替案:** OpenSpec を managed set の member にする、または新しい capability を起こす案は、配置先と既存の capability 境界を変えるため却下する。

## Risks / Trade-offs

- [GitHub API の回数制限やオフラインで release を解決できない] → Mitigation: 自動経路は警告だけで続行し、既存 CLI を保持する。通常起動には network を使わない。
- [将来の OpenSpec release で asset 名・archive の内部構成・checksum list が変わる] → Mitigation: 該当 asset と同じ release の digest を必須とし、不一致・欠落・展開失敗時は配置しない。未検証の archive を使わない。
- [年齢門の境界や公開日時の欠落で誤った版を選ぶ] → Mitigation: `published_at` と注入可能な時計で 172800 秒の境界をテストし、読めない release は除外する。
- [自動置換によって従来の OpenSpec 版に依存する利用者に影響する] → Mitigation: この変更を BREAKING として明記し、成功時だけ置換し、失敗時は元ファイルを保持する。旧版への自動 rollback は行わない。
- [旧版の起動役に動的取得対応の表示が無い] → Mitigation: 公開 help の動的取得対応 marker だけで自動取得可否を判定し、既存の OpenSpec サブコマンド marker だけの起動役では確認も取得も既存 CLI の置換も行わず、既存ファイルを保つ。

## Migration Plan

1. release resolver と same-release checksum 検証を既存の update 層で実装し、release・artifact の targeted tests を通す。
2. 起動役の自己更新経路と `install.sh` を同じ取得処理へ接続し、自己更新では実行中の起動役の動的取得対応 marker で判定する。手動コマンド、非対応旧版からの初回更新での既存 CLI 保持、次の対応版での `spirits update` による取得、失敗時の既存ファイル保持を確認する。旧版から対応版への切り替えは、現在の起動役を実行する `runLauncher` では代用せず、既存の `scripts/self-update-smoke.sh` の旧版→対応版→対応版の再更新経路で確認し、初回の取得 0 件・既存内容保持と、次の更新での取得・選択版への置換を見る。
3. `openspec-integration` の Purpose と関連する文書を現行の挙動へ合わせ、対象の tests・`bun run check`・`openspec validate bundle-latest-openspec --strict` を確認する。git 操作・archive・sync は行わない。
4. 導入後は、実行中の起動役に動的取得対応の marker がある場合の次の install.sh または `spirits update` で自動取得を試みる。非対応旧版からの初回更新では取得せず既存 CLI を保持し、次の対応版での `spirits update` から試みる。成功時は最新 stable へ置換し、失敗時は既存 CLI を使い続ける。 spirits 本体の rollback は既存の managed 手順のままで、OpenSpec の旧版への自動 rollback は行わない。
