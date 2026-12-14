# Tasks

## 1. 定数 (`shared/`) と既存 harness の補助

- [x] 1.1 `packages/spirits/src/constants.ts` に以下を追加する: `ENV_OPENSPEC_DISABLED` (値 `SPIRITS_OPENSPEC`)、`OPENSPEC_MIN_VERSION` (値 `2.1.0`)、`OPENSPEC_COMMAND_PREFIX` (値 `opsx-`)、standalone 配布物の固定値 (design Context F-10 の完全 URL と、その asset の sha256 `2eda46e7945b2cd046012e51077884f9f70d769ffc11caba5b29b408c2e2a1c0`)、初期化の確認文・init 後の案内文 (`openspec config profile` と `/reload` を 1 行ずつ含む)・手動セットアップの案内文。手順名と対応スキル名の新しい表は作らず、`STEP_DEFINITIONS` の `starters` から導出する helper を同じファイルに置く (design Decision 3)。検証: `rg -n "ENV_OPENSPEC_DISABLED|OPENSPEC_MIN_VERSION" packages/spirits/src/constants.ts` が定義を返し、`rg -n "openspec-propose" packages/spirits/src/constants.ts` の該当行が `STEP_DEFINITIONS` の中にだけあること、リポジトリルートの `bun run check` の終了コードが 0。
- [x] 1.2 `packages/spirits/src/harness/paths.ts` に `<agentDir>/bundled-prompts/` と、与えた集合の識別子で決まる `<agentDir>/bundled-prompts/<識別子>` を返す関数を追加する (`bundledSkillsDir` と同じ形の薄い補助)。検証: `bun run check` の終了コードが 0、既存の `bundledSkillsDir` の呼び出し側が変わっていないこと。

## 2. 検出 (`packages/spirits/src/harness/openspec/detect.ts` 新規)

- [x] 2.1 検出モジュールを書く。`PATH` 上の `openspec --version` を spawn して版を読み、2.1.0 以上なら導入済みとする (design Decision 1)。spawn と期限は注入可能な関数で受け (`verify/change-root.ts` の runner と同じ形)、デフォルトの期限には既存の `OPENSPEC_CLI_TIMEOUT_MS` を使う。結果はモジュール内で 1 回だけ評価し、実行失敗・出力を読めない・期限超過・2.1.0 未満は未導入とする (design Decision 1)。パッケージ名を見ない。検証: 2.2 のテストが通ること。
- [x] 2.2 `packages/spirits/test/openspec-detect.test.ts` (新規) を書く。ケース: `2.3.0` / `2.1.0` は導入済み / `2.0.4` は未導入 / `2.3.0 (something)` のように素の semver でない出力は読めないものとして未導入 / spawn が失敗する場合と存在しない場合は未導入 / 期限を超えた場合は未導入で再実行しない (inject した runner の呼び出し回数が 1)。検証: `cd packages/spirits && bun test test/openspec-detect.test.ts` が通ること。

## 3. 同梱プロンプトの書き出しと供給 (`packages/spirits/src/harness/openspec/supply.ts` 新規)

- [x] 3.1 供給モジュールを書く。読み込み済み (`getCommands()` の source が `skill`) の項目から frontmatter (`name`, `description`) と本文を写し、既存テンプレートと同じ形の引数欄を足して (design Decision 4)、`<相対パス>\0<バイト列>` を辞書順に並べた digest を名前した `<agentDir>/bundled-prompts/<識別子>/<名前>.md` に書き出してから、`resources_discover` が `promptPaths` へ**ファイルを 1 本ずつ**並べて返す handler を生やす (design Decision 2)。対応スキルが読み込まれていない名前と、spirits 由来でない同名の prompt がすでにある名前は書かない (Decision 3)。7 日の掃除と「失敗時は `{}` を返す」は `harness/bundled-skills` の規則を使う。検証: 3.2 と 4.x のテストが通ること、`rg -n "bundledSkillsDir|bundled-skills" packages/spirits/src/harness/openspec/supply.ts` が既存の掃除・規則への参照を返すこと。
- [x] 3.2 `packages/spirits/test/openspec-supply.test.ts` (新規) を書く。ケース: fake host から渡す command 一覧に skill を任意の部分集合だけ置いて、供給される名前集合がそれに一致すること / 供給するパスが置き場ディレクトリではなくファイル 1 本ずつであること / 同じ集合では同じ置き場、集合が変わると別の置き場になり、別の集合のファイルが供給に混ざらないこと / **名前と本文が同じで説明だけ違う集合は別の置き場になること** / `<agentDir>/prompts` とプロジェクトの `.pi/prompts` に何も作らないこと / 他の出所の prompt と同名のときはその名前が出ない (衝突診断が増えない) こと / 説明がスキルと一致すること / 展開結果に `/opsx-propose add-example` の `add-example` が残ること / 7 日以上たった他の置き場だけが掃除されること / 書き出し先が作れないときに handler が `{}` を返すこと。検証: `cd packages/spirits && bun test test/openspec-supply.test.ts` が通ること。
- [x] 3.3 供給を `packages/spirits/src/index.ts` に登録する (`registerBundledSkills` の隣)。入口で解決した設定が 1 度だけスイッチを読み、無効ならこの層の handler は一つも生えない (design Decision 10)。有効ときは handler を置き、検出結果はプロセス中に 1 回しか評価しない共有のもので、未導入・未ロード・同名衝突の名前はパスを返さない (観測できる条件は「未導入時にパスが出ない」)。検証: `cd packages/spirits && bun test test/bundled-skills.test.ts test/extension-degradation.test.ts` が通ること (購読数の期待値が変わった場合は理由をテストに書く)。

## 4. プロジェクトの初期化確認 (`packages/spirits/src/harness/openspec/init-prompt.ts` 新規)

- [x] 4.1 `session_start` (startup) で動く確認を書く。順は (a) 対話 TUI で無い場合はやめる (RPC では待たない)、(b) 検出が未導入の場合はやめる、(c) `openspec list --json` が `no_openspec_root` を明示しない場合はやめる (別の理由の失敗・出力が読めない場合も含む — F-9)、(d) `<agentDir>/openspec-bootstrap.json` にその cwd の拒否記録があればやめる、(e) 期限つきで `ctx.ui.confirm` の確認を出し、同意のときだけ (f) 既存のプロジェクト生成物と共有スキルが変わらないことを確認してから (F-2・F-12)、`OPENSPEC_TELEMETRY=0` を渡した env で `openspec init --scope global --tools pi <cwd>` を実行する (design Decision 6・7)。spawn と期限は注入で受ける。検証: 4.2 のテストが通ること。
- [x] 4.2 `packages/spirits/test/openspec-init-prompt.test.ts` (新規) を書く。ケース: ルート無し + TUI で確認が 1 度だけ出る (文言に `~/.agents/skills` と他のエージェント製品から見えることが含まれる) / root が non-null、`no_openspec_root` 以外の失敗、出力を読めない、TUI でない、では聞かない / 確認の期限切れは同意なしとして記録され、以後聞かない / init の spawn に `OPENSPEC_TELEMETRY=0` が渡り、親の env は変わらない / 既存生成物がある場合は init を呼ばず手動セットアップの案内を出す / 同意時は spawn の引数が `init --scope global --tools pi <cwd>` で、通知が 1 回で `openspec config profile` と `/reload` を含む / OpenSpec の診断の制御文字が既存の表示用処理で無害化される / 非ゼロ終了と skill を飛ばすメッセージでどちらも失敗扱い (OpenSpec の文言が出る)、再試行・強制・上書きがない (F-11) / 失敗後もセッションは使える。検証: `cd packages/spirits && bun test test/openspec-init-prompt.test.ts` が通ること。
- [x] 4.3 セッション開始の縮退を確認する (`test/extension-degradation.test.ts` に startup の handler を追加し、confirm と spawn が失敗してもセッションが開始すること)。検証: `cd packages/spirits && bun test test/extension-degradation.test.ts` が通ること。

## 5. 起動役のサブコマンドと配置 (`bin/bootstrap.ts` + `packages/spirits/src/update/openspec-artifact.ts` 新規)

- [x] 5.1 実配布物の確認 (1 度だけの手作業): 固定した完全 URL から `openspec-linux-x64.tar.gz` を取り、sha256 が 1.1 の定数と一致し、展開してできる `openspec` 1 本が実行可能であることを確認する。違う場合はこの change の F-10 と定数を直してから次に進む (design Context F-10・Decision 5)。検証: 計算した sha256 と定数が同じであることの記録。
  記録 (2026-12-14): 取得した asset は 42,667,513 バイトで、sha256 は `2eda46e7945b2cd046012e51077884f9f70d769ffc11caba5b29b408c2e2a1c0`（定数と一致）。展開すると `openspec` と `LICENSE` が並び、`openspec --version` は `2.4.1` を返した。
- [x] 5.2 `packages/spirits/src/update/openspec-artifact.ts` を書く。1.1 の固定 URL からアーカイブをダウンロードし、**アーカイブのバイト列**を固定 sha256 と照合してから展開し、中の `openspec` を `~/.spirits/bin/openspec` へ原子的に置く (既存 `update/download.ts` と `update/apply.ts` の形を流用)。検証失敗・ダウンロード失敗では既存を変えずに非ゼロ。fetch は注入する (`update/run.ts` と同じ)。検証: 5.3 のテストが通ること。
- [x] 5.3 `packages/spirits/test/managed-pi-bootstrap.test.ts` にケースを足す。既知 digest の fixture を injected fetch に置いて `spirits openspec install` が配置して 0 / digest 不一致は非ゼロで既存不変 / 未知のサブコマンドは使い方を示して非ゼロ / 先頭 `openspec` がホストへ透過されない / 先頭 `--` のあとは従来どおりホストへ渡る / `--help` に `openspec install` の行が増え、`--version` の出力は変わらない。検証: `cd packages/spirits && bun test test/managed-pi-bootstrap.test.ts` が通ること。
- [x] 5.4 `spirits --help` に `openspec install` の行を追記し、`--` を付けた入力の例を 1 行足す。検証: 5.3 の help ケースが新しい行込みで通ること。

## 6. インストーラ (`scripts/install.sh`)

- [x] 6.1 導入確認を main の末尾 (本体の配置と managed の導入が済んだ経路) に任意ステップとして足す。`~/.spirits/bin/openspec` が無いこと、配置した起動役の `--help` が `openspec install` を示すこと、`/dev/tty` が開けることが揃ったときだけ `[y/N]` で聞き、同意時にだけその起動役を `openspec install` で呼び、結果を 1 行報告する。`VERSION` を省いて版が同じで配置せずに終わる経路でもこのステップを通す (design Decision 5)。検証: 6.2 の shell suite が通ること。
- [x] 6.2 `scripts/install.test.sh` にケースを足す (fixture の fake release を使う既存の形): 同意で `~/.spirits/bin/openspec` ができ spirits 本体は不変 / 拒否では作らない / `/dev/tty` が開けなければ確認も配置もない / 起動役の help に `openspec install` が無い場合は確認しない / すでに導入済みなら確認しない / OpenSpec の導入が失敗しても終了コードと spirits 本体と managed が変わらない / `--uninstall` が導入済みのときだけ openspec の行を出し、`~/.agents/skills` を消す行を出さない。検証: `sh scripts/install.test.sh` が通ること (ケース数が増えていることを確認する)。

## 7. 文書と規約

- [x] 7.1 `docs/spirits-design.md` の harness ツリーに `openspec/` を追記し、導入・供給・確認の段落を現行の実装に揃える。新規レイヤは作っていないので `docs/architecture/convention-registry.md` の `registry:layers` は変えない (既存層サブディレクトリのみ)。検証: `cd packages/spirits && bun test test/architecture-conventions.test.ts` が通ること。
- [x] 7.2 `README.md` か導入手順の文書に、OpenSpec のオプトイン (同意で入る・`SPIRITS_OPENSPEC=0` で止まる・init を断ったディレクトリは記録される)、`spirits -- openspec …` への移行、既存ルートでスキルが無い場合の手動セットアップを数行で書く。検証: 記述した環境変数名とコマンドが `rg -n "SPIRITS_OPENSPEC" packages/spirits/src scripts/install.sh` の実在と一致すること。

## 8. ゲートと案内

- [x] 8.1 リポジトリルートで `bun run check` を実行し、終了コードが 0 で報告 0 件。検証: 終了コード 0 と報告行数 0。
- [x] 8.2 `bash scripts/test-clean-env.sh` で full suite を走らせ、既存を含め pass / fail 0。検証: pass 数が現在の基数以上で fail 0 (現状 2111 pass を目安)。
- [x] 8.3 `openspec validate add-openspec-bootstrap --strict` が通る。検証: 終了コード 0 (WARNING が 1 つでも出たら失敗として扱う)。
- [x] 8.4 `PATH` 上に spirits の配置先より先に解決される `openspec` がある場合の案内を起動役に出す (design Decision 5)。検証: 5.3 の fixture にそのケースが 1 件増えていること。
