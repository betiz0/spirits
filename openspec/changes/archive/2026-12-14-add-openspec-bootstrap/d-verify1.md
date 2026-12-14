## Deep Verification Report: add-openspec-bootstrap

- 検証対象: `f09ae7b061c3c4d6327ea6bffe82f5a71c57a2c9`..`f09ae7b061c3c4d6327ea6bffe82f5a71c57a2c9`（`origin/main` が基点、未コミット変更あり。追跡済み 15 ファイル、計画外ディレクトリに未追跡の実装 4・テスト 4 ファイル）
- 範囲: `proposal.md` の Why / What Changes。成果物は `spec-driven`、すべて存在。作業ツリーの指紋は準備時と判定前で一致（`02993e8d71a46a94b024c150b8041c4dd8869e27acecbcd4a8112fdf63671e33`）。`suite-run.log` は使用していない。
- テストコマンド: 隔離 HOME で `bash scripts/test-clean-env.sh`（check / Bun / install / tmux-verify）。別途 `bun run check`、`sh scripts/install.test.sh` と tmux 単体も実行。
- strict 検証: `openspec validate add-openspec-bootstrap --strict`（成功、終了 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし、検査側も変更なし）
- verify1 レポート: `openspec/changes/add-openspec-bootstrap/verify1.md`（Phase C で開いた）
- モード: 通常

### 判定
**FAIL — archive 不可。** 実際の端末では導入の質問が入力待ちの後に出る。固定 OpenSpec 2.4.1 ではルート無しの応答が終了コード 1 のため初期化確認に進まない。その判定を直すだけでは、既存のプロジェクトスキルを消しうる経路が残る。また、`/tmp` とインストール先が別ファイルシステムだと、検証済みの配布物でも配置できない。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 完走した再実行: Bun 2174 / 0、install 123 / 0、tmux 185 / 0。初回の tmux に失敗 1（C-9）とコマンド全体の制限時間到達。tmux 単体は 185 / 0、続く一括再実行は exit 0。|
| 規約検査 | 成功 7 / 失敗 0。`ARCH-LAYER`, `ARCH-LAYER-UNKNOWN`, `ARCH-REPL`, `ARCH-SPIRITS-LAYER`, `ARCH-PI-BOUNDARY`, `ARCH-SRC-DEV`, `ARCH-RESOLVE`, `ARCH-CYCLE`, `ARCH-DUP` を対象。新ディレクトリは既存の `src/harness/` 所属表に一致。層・ホスト改変・依存ピンの差分なし。|
| 未検証 | なし（初回打ち切り分は再実行で完走） |
| 要件 | 意図どおり 7 / 全 18（要件全体を満たすものだけ） |
| シナリオ | 期待どおりの挙動を確認 50 / 65、実質的な自動テスト 36 / 65。条件を満たさない実機結果や、主要な条件・結果を置き換えたテストは分子に含めない。|
| spec 外の変更 | 挙動変化あり 1（C-8）/ なし 0。依存定義・lockfile・ホスト資産の変更なし。|
| 継ぎ目 | 追加 17（Decision あり 13 / なし 4）、追加の差し替え点の対価が未実現 3 |
| 重複 | 新たな意味上の重複 3 群（期限付き spawn、設定値の解決、help 文言）。ARCH-DUP の完全一致は 0。|
| タスク | チェック済み 22 / 22。完了条件と食い違うものは C-6、C-10、W-4・W-5 を参照。|

#### 経路ごとの証拠
- `openspec-integration`（11 要件 / 33 シナリオ、挙動 24、テスト 15）: `detect.ts` は版番号と失敗の種別を返し、`index.ts` が検出を確認・供給に渡す。`supply.ts` はロード済みスキルのパスから本文と説明を読み、`STEP_DEFINITIONS` と他出所の prompt 名を照合する。固定 Pi 1.8.0 と固定 CLI 2.4.1 の隔離 TUI で、core の 6 テンプレートが実際に表示され、bundled 側のファイルが 6 本生成された。Pi の引数展開経路はテンプレート末尾の `$@` を読む。`init-prompt.ts` の TUI/RPC、応答期限・拒否記録、既存の正常な root、非ゼロの init は別々に追跡した。初回の肯定経路は C-2 で遮断、仮に通しても C-3 が残る。新規の version/list/init の子環境には opt-out が付き、親環境は変えない。固定 CLI を隔離 HOME で直接初期化した結果は `openspec/config.yaml`（プロジェクト）と共有スキル 7 個で、グローバル設定ファイルは生成されなかった。既存の別経路は S-2。
- `bundled-skills`（2 / 6、挙動 5、テスト 5）: 別集合と説明の差が別のディレクトリに行き、選択ファイルだけが戻る。空なら root を作らず、書けない場合は `{}`。7 日以上の非現用ディレクトリだけを共通の掃除関数に渡す。条件不足のシナリオと digest 表記は S-5、W-3。
- `binary-distribution`（5 / 26、挙動 21、テスト 16）: 新規配置・既存維持とも `offer_openspec` へ進む。非対話、旧 launcher、拒否、導入のエラー、アンインストールでの共有領域除外は fixture と分岐で確認。予約語・`--` の引数・未知語・help/version は launcher の分岐で確認。固定アーカイブは独立に取得し、sha256 `2eda46e7945b2cd046012e51077884f9f70d769ffc11caba5b29b408c2e2a1c0`、tar の `openspec` と `LICENSE`、展開物の `--version` = `2.4.1` を確認。実アーカイブを応答する fetch だけを差し替えた launcher は、同一ファイルシステムで配置と実行に成功、別デバイスでは C-4。基点の同名 MODIFIED 要件 3 件と比較し、既存シナリオの削除はなかった。追加シナリオ自身の矛盾は S-1 等。
- 逆照合: launcher/classify/guards/配置・shell は Decision 5 と tasks §5–6、config/entry/detect は Decision 1・10 と §1–3、supply/paths/bundled-skills は Decision 2–4・9 と §3、init は Decision 6–9 と §4、README/設計書は §7。テスト差分は追加または購読数の増加（7 → 8）の反映で、既存テストの削除、skip/only、規約の許可表・例外・基数の拡大なし。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | entry → `harness/openspec` の detect/supply/init、entry → `node:os` | 境界 | `packages/spirits/src/index.ts:40` | 9 | ARCH-SPIRITS-LAYER / ARCH-LAYER-UNKNOWN | C-5 |
| N-2 | 検出 → PATH の CLI、`OpenspecCliRunner` / `OpenspecCliRun`、定数参照 | 外部依存・抽象型 | `packages/spirits/src/harness/openspec/detect.ts:24` | 1 | ARCH-RESOLVE | W-2 |
| N-3 | `resources_discover`、公開ホストの command 一覧と frontmatter parser | 拡張点 | `packages/spirits/src/harness/openspec/supply.ts:22` | 2・3・4 | ARCH-PI-BOUNDARY | W-1 |
| N-4 | supply → `STEP_DEFINITIONS` 由来の `OpenspecPromptSource` | 抽象型 | `packages/spirits/src/constants.ts:1863` | 3 | ARCH-SPIRITS-LAYER | なし |
| N-5 | bundled-prompts の集合境界と `BundledPromptFile` / `WrittenBundledPrompts` / `WriteBundledPromptsOptions` / 登録オプション | 境界・抽象型 | `packages/spirits/src/harness/openspec/supply.ts:44` | 2 | ARCH-SPIRITS-LAYER | W-3 |
| N-6 | supply → paths / bundled-skills の掃除・原子的書き出し | 境界 | `packages/spirits/src/harness/openspec/supply.ts:25` | 2・9 | ARCH-CYCLE / ARCH-DUP | なし |
| N-7 | init → `session_start` / `ui.confirm` / `ui.notify` | 拡張点 | `packages/spirits/src/harness/openspec/init-prompt.ts:136` | 6・7 | ARCH-PI-BOUNDARY | C-2・C-6 |
| N-8 | init → CLI runner / result / options と detect の子環境、定数参照 | 外部依存・抽象型 | `packages/spirits/src/harness/openspec/init-prompt.ts:21` | 6 | ARCH-RESOLVE / ARCH-DUP | C-3・W-2 |
| N-9 | init → 永続拒否レコード | 境界 | `packages/spirits/src/harness/openspec/init-prompt.ts:278` | 6・9 | ARCH-SPIRITS-LAYER | X-1 |
| N-10 | config の `OpenspecConfig` と supply/init → `openspecLayerEnabled` | 抽象型・拡張点 | `packages/spirits/src/config.ts:79` | 10（実装形状が異なる） | ARCH-SPIRITS-LAYER | S-6 |
| N-11 | bin → classify/guards、launcher plan と `OpenspecClassification`、共通定数への辺 | 境界・抽象型 | `packages/spirits/bin/bootstrap.ts:18` | 5 | ARCH-SPIRITS-LAYER / ARCH-PI-BOUNDARY | S-1 |
| N-12 | bin → artifact → 固定 GitHub 資産 / 既存 downloader / cleanup / tar、配置 options/result と型依存 | 境界・外部依存・抽象型 | `packages/spirits/src/update/openspec-artifact.ts:29` | 5・9 | ARCH-SPIRITS-LAYER / ARCH-RESOLVE | C-4 |
| N-13 | `ArchiveExtractor` 差し替え | 抽象型 | `packages/spirits/src/update/openspec-artifact.ts:34` | なし | ARCH-DUP | S-7 |
| N-14 | `ExecutableFinder` 差し替え | 抽象型 | `packages/spirits/src/update/openspec-artifact.ts:37` | なし | なし | S-7 |
| N-15 | `OpenspecInstaller` / `LauncherRuntime.installOpenspec` | 抽象型 | `packages/spirits/bin/bootstrap.ts:151` | なし（task は fetch 注入を指定） | なし | S-7・C-10 |
| N-16 | shell → launcher の help マーカー・install dispatch（既存 CLI 境界の契約を追加） | 境界 | `scripts/install.sh:50` | 5 | なし | C-1・C-7、W-2 |
| N-17 | 環境指定で端末を通常ファイルに差し替え | 拡張点 | `scripts/install.sh:55` | なし | なし | C-8 |

### 指摘

#### CRITICAL
- **[C-1] インストーラは質問を表示する前に入力を待つ。**
  - 場所: `scripts/install.sh:217`、`packages/spirits/test/managed-pi-bootstrap.test.ts:252` ではなく `scripts/install.test.sh:707`（端末代用 fixture）。
  - 根拠: `head -n 1` が `log` より前。実ソースの `offer_openspec` を隔離 tmux の `/dev/tty` で呼ぶと、入力前の画面は到達マーカーだけで `[y/N]` が無かった。既存 shell テストは事前に回答を書いた通常ファイルを読むので前後関係を検出しない。
  - 満たされていない条件: 端末が利用可能になった後、入力を待つ前に利用者へ質問を出さなければならない。
  - 修正先: 実装。推奨: 制御端末を同じ実行スコープで開き、開けた場合に質問を出してからその端末から読む（規則 2）。
- **[C-2] 本物の未初期化応答をエラーとして捨てる。**
  - 場所: `packages/spirits/src/harness/openspec/init-prompt.ts:164`、`packages/spirits/test/openspec-init-prompt.test.ts:82`。
  - 根拠: 隔離した root 無し cwd の `openspec list --json` は、手元の fork 2.3.0 と SHA 検証済み standalone 2.4.1 の両方で `root: null` / `no_openspec_root` を stdout に返し終了 **1**。runner は stdout を保持するが、判定は `kind: "output"` のみ許容する。テストの `listing(false)` はこの失敗応答を成功に置換している。
  - 満たされていない条件: CLI が機械可読出力で未初期化を明示した場合だけ、終了コードの形にかかわらず確認に進めなければならない。
  - 修正先: 実装。推奨: 文書化された未初期化の終了応答も stdout の構造で判定し、無関係な失敗は従来どおり黙って退ける（規則 2）。既存の fixture を実応答の形にする。
- **[C-3] 同意後の保護判定が OpenSpec の実際の変更範囲を覆っていない。**
  - 場所: `packages/spirits/src/harness/openspec/init-prompt.ts:224`、`:262`。
  - 根拠: preflight は `.pi/prompts`、`.pi/skills`、ホームの `.agents/skills` だけを見る。隔離 fixture で固定 2.4.1 の project scope（Claude Code と Pi）を作り、`openspec/` だけを退避した。3 箇所は空でも、`init --scope global --tools pi` を直接呼ぶと `.agents/skills` の既存ファイルと `.claude/skills` のリンクが削除された。2.3.0 の `dist/core/global-skills.js:32` は専用グローバルディレクトリも既存導入先として列挙する。また `readdir`/`stat` のエラーが「不在」と同じ扱い。C-2 の修正でこの経路に到達しうる。
  - 満たされていない条件: project/global の実際の reconcile 対象を含め、既存が変わらないと確認できたときだけ自動 init を起動できる。
  - 修正先: 実装。推奨: 現行の preflight で project の既存共有生成物と他ツール用の生成物・グローバル導入先も保護し、不在と判定不能を区別して、確認できないときは既存の手動案内へ送る（規則 2・3。利用者ファイルの削除は仕様を狭めない）。
- **[C-4] 検証済み CLI の配置が別ファイルシステムで `EXDEV` になる。**
  - 場所: `packages/spirits/src/update/openspec-artifact.ts:133`、`:158`。
  - 根拠: `tmpdir()` の展開物を HOME 配下へ直接 `rename`。実アーカイブで `/tmp` → `/tmp` は成功、`/tmp` → `/dev/shm` を HOME にした隔離実行は `EXDEV` で終了 1。この環境で `/tmp` と実ホームも別デバイス。全テストは同じ tmpdir に配置先を作る。
  - 満たされていない条件: ダウンロード・照合・展開に成功した実行ファイルを、OS の作業領域と HOME が別デバイスでも置けなければならない。
  - 修正先: 実装。推奨: 検証済みファイルの最終ステージを配置先と同じディレクトリに作ってから原子的に入れ替える（規則 2）。
- **[C-5] `/reload` は同じ Pi プロセス内でも検出を繰り返す。**
  - 場所: `packages/spirits/src/index.ts:346`、`packages/spirits/src/harness/openspec/detect.ts:89`。
  - 根拠: memo は extension の登録 1 回に結び付く。Pi 1.8.0 の同じ隔離 TUI を起動し `/reload` した実行を `strace -f -e trace=execve` で観測すると `openspec --version` が 2 回（list は 1 回）。テストは同一 detector の複数回呼び出しだけ。Decision 1 の再検出なし（期限切れも同様）に反する。
  - 満たされていない条件: extension の再登録をまたいでも、同一プロセスの検出回数は 1 回以下でなければならない。
  - 修正先: 実装。推奨: 既定の検出結果を extension の再評価より長く生きるプロセス状態に保持する（規則 2）。
- **[C-6] 成功通知だけ制御文字の無害化を通らない。**
  - 場所: `packages/spirits/src/harness/openspec/init-prompt.ts:329`、`openspec/changes/add-openspec-bootstrap/tasks.md:22`。
  - 根拠: 終了 0 なら stdout/stderr を連結した `details` を生のまま `notify`。失敗側だけ `escapeTerminalControlChars` を通す。成功時の CLI 出力にもパスや診断が含まれる。task 4.2 が指定した制御文字の検証も存在しない。
  - 満たされていない条件: CLI の診断は終了結果にかかわらず、通知前に既存の表示用処理を通さなければならない。
  - 修正先: 実装。推奨: 両分岐へ渡す前に診断を一度だけ無害化し、成功時の既存テストに制御文字の表明を入れる（規則 2）。
- **[C-7] 配置先に既存ファイルがある場合でも、実行ビットがないと導入を提案する。**
  - 場所: `scripts/install.sh:206`、`openspec/changes/add-openspec-bootstrap/specs/binary-distribution/spec.md:24`。
  - 根拠: 既存実行ファイルのテストは実行ビット付き。実行ビットを外した既存の `~/.spirits/bin/openspec` は `-x` では検出されず、同意すると launcher が上書きする。シナリオが明示するのは「存在するなら聞かず変更しない」。
  - 満たされていない条件: shell の任意導入は配置先に何もないと確認できる場合にしか質問・配置しない。
  - 修正先: 実装。推奨: 任意導入のガードを実行可能性ではなく配置先の存在（リンクを含む）で判定する（規則 2）。
- **[C-8] spec 外の環境指定で制御端末を通らず導入できる。**
  - 場所: `scripts/install.sh:55`、`scripts/install.test.sh:276`。
  - 根拠: `SPIRITS_INSTALL_TTY` は本番でも任意のファイルに差し替えられ、端末が無い場合もファイルの先頭の `y` を同意扱いする。Decision 5 は制御端末が開けることを必要とする。追加された設定・挙動に Decision はない。
  - 満たされていない条件: 任意導入は実際の制御端末で利用者が同意した場合にだけ呼ばれる。
  - 修正先: 実装。推奨: 本番の端末パス上書きを削除し、対話 fixture は疑似端末を使って実際に問いへ答える（規則 2・4、C-1 と同一経路）。
- **[C-9] 全スイート初回の tmux テストに失敗 1。**
  - 場所: `scripts/tmux-verify.test.sh:185`、`:730`。
  - 根拠: `timeout-stage1-notice: the notice arrives after the first stage (expected 1500..4000, got 1457)`。続く単体・一括はともに成功。既存の失敗の可能性あり。ランナー・テストは基点から無変更だが、実行したテストの失敗なので機械的停止条件に数える。
  - 満たされていない条件: 一段目の通知タイミング検査が同じ条件で安定して成功しなければならない。
  - 修正先: 実装（既存テスト）。推奨: 再現時の計測起点・時刻の丸めを確認し、許容範囲を広げず、ランナーの開始ゲートと単調時刻を基準に測る（規則 3）。
- **[C-10] 完了済みの 4.3 / 5.3 / 8.4 が求めた障害・配置の統合テストがない。**
  - 場所: `packages/spirits/test/extension-degradation.test.ts:590`、`packages/spirits/test/managed-pi-bootstrap.test.ts:252`、`openspec/changes/add-openspec-bootstrap/tasks.md:23`、`:30`、`:48`。
  - 根拠: 4.3 のテストは `confirm` が存在せず最初の処理で戻り、confirm の例外も spawn の失敗も発生させない。5.3/8.4 は fetch fixture を通さず配置処理全体を成功・失敗・案内済み文字列に置換する。下層の artifact テストは hash や配置を実際に検査するが launcher の指定経路の代わりにはならない。
  - 満たされていない条件: チェック済みタスクに明記された障害、検証と配置、PATH の案内が、各対象経路を通るテストで観測されなければならない。
  - 修正先: 実装（テスト）。推奨: 既存の該当ケースを、例外を作るホスト fixture と既知 digest の実アーカイブを返す injected fetch に置き換える（規則 2、S-7 と同時に）。

#### WARNING
- **[W-1] 供給の自動テストは一部の境界を通らない。** 場所: `packages/spirits/test/openspec-supply.test.ts:157`、`:209`、`packages/spirits/test/openspec-init-prompt.test.ts:174`。別の project fixture を生成するだけでその cwd から起動せず、展開はテスト内の決め打ち `replace`。init の子環境だけを検査し list と設定ファイルの不変を観測しない。修正先: 実装（テスト）。推奨: 既存の供給・環境テストの表明を実際の展開関数、実際に渡した cwd と全対象呼び出しの結果に向ける（規則 4）。
- **[W-2] タイマーと help の知識が重複する。** 場所: `packages/spirits/src/harness/openspec/detect.ts:115`、`packages/spirits/src/harness/openspec/init-prompt.ts:360`（既存 `verify/change-root.ts:70` と類似）、`packages/spirits/src/constants.ts:1913` と `packages/spirits/bin/bootstrap.ts:54`。成功しても race の二つ目のタイマーが残る。help は未使用定数と実出力の二重記述で、shell が公開契約の語を照合する。修正先: 実装。推奨: 新規の二つの runner は一つの期限処理を共有して終了時に双方のタイマーを外し、help は既存定数を使う（規則 4。既存 verify の呼び出しには広げない）。設定値の重複は S-6。
- **[W-3] digest の宣言と実際にハッシュする名前が違う。** 場所: `packages/spirits/src/harness/openspec/supply.ts:79`。書く相対パスは `opsx-propose.md`、digest は拡張子の無い `opsx-propose` を使う。同じ集合を分離する性質は確認した。修正先: 実装。推奨: 書き出しと digest で実ファイル名を共有する（規則 2）。
- **[W-4] 計画の調査記録が古い。** 場所: `openspec/changes/add-openspec-bootstrap/design.md:16`、`:138`、`tasks.md:17`。実 asset は 2 ファイルで 5.1 の確認記録があり、検出前に handler を登録して未導入時にパスを返さない実装を「handler 非登録」としている。修正先: 文書のみ。推奨: archive される作業記録を実測、CLI 探索の結果、未導入時に書き出さないという観測可能な条件に合わせる（規則 2）。
- **[W-5] 既存ルート向けの手動手順が README に無い。** 場所: `README.md:114`、`openspec/changes/add-openspec-bootstrap/tasks.md:41`。README は自動 init を止める場合を説明するが、ルートがありスキルだけ無い利用者は通知も受けない。修正先: 文書のみ。推奨: 既存ルートでは init/update を自動で行わず、既存の設定と生成物を残して利用者が共有または Pi のスキル置き場に必要なスキルを導入し `/reload` する手順を追記する（規則 2）。

#### SPEC
- **[S-1] `--` の透過シナリオが同じ要件の本文と矛盾する。** 場所: `openspec/changes/add-openspec-bootstrap/specs/binary-distribution/spec.md:83`、`:112`。本文は区切り以降をそのまま渡すが、追加シナリオは `openspec` を除いた `--help` だけにも読める。コードと test は両語を渡し、既存仕様・移行手順に従う。修正先: spec。推奨: THEN を「`openspec` と `--help` がその順のままホストへ届く」にする（規則 2）。判断: 決定。
- **[S-2] telemetry 要件が変更しない既存呼び出しまで含む。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:184`、`packages/spirits/src/commands/change-completion.ts:217`、`packages/spirits/src/index.ts:257`。新規 probe/list/init は子環境を指定するが、提案 Impact が維持するとした Pi の `exec` 経由には付かない。この無条件な要件は本仕様からの継承でなく新規。修正先: spec。推奨: 対象を bootstrap の `--version` / `list` / `init` に限定し、README の「every」も同じ範囲にする（規則 1）。判断: 決定。
- **[S-3] init 通知の成功・失敗の区別が欠けている。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:170`。全結果に profile/reload を求める一方、Decision 6 と task 4.2 は成功時に限って案内する。失敗テストは profile が無いことを意図的に表明する。修正先: spec。推奨: 結果と無害化した診断は 1 回、profile/reload は成功時だけと明記する（規則 2）。判断: 決定。
- **[S-4] 対応しない starter の無操作保証が通常の Pi 入力まで及ぶ。** 場所: `openspec/changes/add-openspec-bootstrap/specs/openspec-integration/spec.md:226`、`:237`、`packages/spirits/src/routing/phase.ts:403`。基点と同じルータはコマンド不在時に step を開かないが、Pi の通常の入力処理を止めない。また、利用者が独自の prompt をすでにロードしていれば、その step は開ける。修正先: spec。推奨: 「Pi が展開できる同名 starter が無いなら OpenSpec の step を開始しない」とし、通常の会話や利用者プロンプトは対象外と明記する（規則 1・2）。判断: 決定。
- **[S-5] bundled prompt の存在シナリオに必要条件がない。** 場所: `openspec/changes/add-openspec-bootstrap/specs/bundled-skills/spec.md:14`。CLI が入っているだけで `opsx-propose.md` が存在すると述べるが、同じ要件の空集合条件および Decision 3 のスキル未ロード・同名衝突に反する。修正先: spec。推奨: WHEN に「propose スキルがロード済みで他出所の同名 prompt が無い」を加える（規則 2）。判断: 決定。
- **[S-6] 無効化の実装が Decision 10 の入口を二重化している。** 場所: `packages/spirits/src/config.ts:91`、`:662`、`packages/spirits/src/index.ts:346`。`loadConfig().openspec` は実行経路から参照されず、二つの登録関数が別々に同じスイッチを読む。三つ目の機能を同じ入口に足しても無効化漏れを防げない。修正先: 実装。推奨: 既存 config 解決結果で entry の二つの登録と detector 生成を一緒にガードし、重複の入口をなくす（規則 2・4）。判断: 決定。
- **[S-7] 実装を通らないテスト用の継ぎ目が増えた。** 場所: `packages/spirits/src/update/openspec-artifact.ts:34`、`:37`、`packages/spirits/bin/bootstrap.ts:151`。各本番実装は一つ。task 5.3 の既知 digest の fixture は fetch 差し替えで archive を通す計画だったが、配置全体や展開・PATH の名決定を差し替えている。修正先: 実装。推奨: 検証前の入力だけを fixture に差し替える契約に絞り、検証後の展開・配置・PATH 案内は実装を通す（規則 4）。判断: 決定。
- **[S-8] PATH 案内の要件とシナリオで案内の目的が異なる。** 場所: `openspec/changes/add-openspec-bootstrap/specs/binary-distribution/spec.md:54`、`:74`。install は配置命令であり、ホストに入力を渡す `spirits -- openspec …` の代わりにはならない。修正先: spec。推奨: 「PATH でどちらが選ばれるか」と「既存のホスト入力は `--` で引き続き送れる」を別の説明として明記する（規則 2）。判断: 決定。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 別プロジェクトの拒否を書き込む瞬間が重なると、一方を失いうる。**（参考: WARNING / 置き理由: まれな構成）場所: `packages/spirits/src/harness/openspec/init-prompt.ts:303`。別プロセスが同時に同じ JSON を読み、異なる拒否を書き戻すタイミングに限って後勝ちになる。通常の順次起動と列挙されたシナリオでは起きない。別変更で必要になれば、既存のロック付き記録の形を使う。
- **[X-2] PATH の特殊な表記で shadow 判定が実際の検索とずれる。**（参考: WARNING / 置き理由: まれな構成）場所: `packages/spirits/src/update/openspec-artifact.ts:80`。空要素や `.` を使う PATH、同じ場所を別表記する PATH、`openspec` が実行可能ディレクトリ名の場合に手製の照合が違う。別変更で必要になれば、実行時と同じ解決で通常ファイルを選ぶ。

### 未検証の項目
なし。最初の一括実行で残った tmux ケースは専用の単体実行と一括再実行で完走した。実機確認は隔離 HOME、固定 Pi と確認済み OpenSpec を用い、モデルのリクエストは送信していない。

### 意図からの照合
`intent.md` なし。範囲は proposal を使用。

### verify1 との突き合わせ
- verify1 W1 は実制御端末でも再現したため C-1。W2 は通知の安全要件とチェック済み task の双方に反するため C-6。`exec` をサブシェルだけで開く提案では FD は親に残らないので、同じ実行スコープで開く。
- verify1 S1 は既存呼び出しを維持する明示的な範囲を採って S-2。S2/S3 は W-2 と S-6 の重複として採用。S4 のテスト不足は W-1 等へ統合。ただし「初期化に成功した起動→reload」は現在の実 CLI でそこまで進めず、C-2 を先に直す必要がある。
- C-2・C-3・C-4・C-5 は、fake が返した成功 JSON、限定した既存ファイル、同じ tmpdir、同一登録の反復では観測できなかった。verify1 の「アーカイブ準備ができた」は採用しない。

### 次の手順
修正指示の項目だけを apply で直し、本レポートを指定して再検証する。archive、sync、git 操作は行わない。

### 修正指示
~~~text
/skill:openspec-apply-change add-openspec-bootstrap
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 決めた事項
- [S-1] `specs/binary-distribution/spec.md:112`：区切り以降の `openspec` と `--help` は両方ともホストに渡ると書く（規則 2）。
- [S-2] `specs/openspec-integration/spec.md:184`：telemetry opt-out を bootstrap の内部 3 呼び出しに限定し README も揃える（規則 1）。
- [S-3] `specs/openspec-integration/spec.md:170`：診断の通知は全結果で一度、profile/reload 案内は成功時だけに揃える（規則 2）。
- [S-4] `specs/openspec-integration/spec.md:226`：展開可能な starter が無ければ OpenSpec step を開かないことだけを要求する（規則 1・2）。
- [S-5] `specs/bundled-skills/spec.md:14`：存在シナリオにスキルが見えることと同名衝突が無いことを加える（規則 2）。
- [S-6] `packages/spirits/src/index.ts:346`：解決済み設定の 1 か所で detector 作成と両登録をガードする（規則 2・4）。
- [S-7] `packages/spirits/src/update/openspec-artifact.ts:34`：差し替えは検証前の fixture 入力に絞り、展開・配置・PATH 案内は実装を通す（規則 4）。
- [S-8] `specs/binary-distribution/spec.md:54`：配置、PATH の優先順、ホストへの入力の 3 つを混同しない案内にする（規則 2）。

## 実装を直す
- [C-1・C-7・C-8] `scripts/install.sh:205`：配置先の不在と実制御端末の open を先に確かめ、質問後に読み取る。端末パスの上書きを取り除き、疑似端末で質問を観測してから答える fixture に直す（規則 2・4）。
- [C-2] `packages/spirits/src/harness/openspec/init-prompt.ts:164`：実 CLI の終了 1 の未初期化 JSON を判定できるようにし、既存の listing fixture を合わせる（規則 2）。
- [C-3] `packages/spirits/src/harness/openspec/init-prompt.ts:224`：project/global の実際の既存移行対象が無いと確認できない場合は init を始めず手動案内へ送る（規則 2・3）。
- [C-4] `packages/spirits/src/update/openspec-artifact.ts:158`：検証済み実行ファイルの最終ステージを配置先と同じディレクトリにする（規則 2）。
- [C-5] `packages/spirits/src/index.ts:346`：reload をまたいで同一プロセスの検出結果を再利用する（規則 2）。
- [C-6] `packages/spirits/src/harness/openspec/init-prompt.ts:329`：成功・失敗とも通知前に診断を無害化し、既存の通知テストで観測する（規則 2）。
- [C-9] `scripts/tmux-verify.test.sh:730`：初回のタイミング失敗の計測起点・丸めを調べ、範囲を広げず単調時刻と同じ開始ゲートで比較する（規則 3）。
- [C-10] `packages/spirits/test/extension-degradation.test.ts:590` と `packages/spirits/test/managed-pi-bootstrap.test.ts:252`：既存の該当テストを、confirm/spawn の障害と fetch fixture を通す配置・案内の経路を実際に測る形に直す（規則 2）。

## 文書を直す
- [W-4] `design.md:16`、`:138`、`tasks.md:17`：実配布物の確認記録・確認済み CLI と、未導入時の供給なしという検証条件に合わせる。
- [W-5] `README.md:114`：既存ルートでスキルだけが無い場合に、既存ファイルを残す手動の導入手順を記す。

## 直さないもの
- 次の候補: W-1、W-2、W-3、X-1、X-2。

## 完了したら
- `openspec validate add-openspec-bootstrap --strict` と隔離 HOME の `bash scripts/test-clean-env.sh` を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~