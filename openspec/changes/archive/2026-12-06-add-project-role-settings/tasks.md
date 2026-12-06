# Tasks

## 1. 保存先の拡張と承認ストア

- [x] 1.1 `settings-store.ts` にプロジェクト設定パス（cwd 基準 `.spirits/settings.json`、配置名は既存の `SPIRITS_CONFIG_DIR_NAME` 定数）の解決と、パス指定の書き込み・キー有無・存在時の削除を追加する（既存のロック付き経路を再利用）。解決済みパス（リンク経由を含む）が作業ディレクトリの外を指すときは書き込みを行わず理由を伝える。検証: `cd packages/spirits && bun test test/managed-commands.test.ts`（新規ケース: プロジェクトパスの初回作成、別プロセスとの同時書き込み、キーの削除、作業ディレクトリの外を指すリンクでは書き込み拒否）。
- [x] 1.2 エージェントディレクトリの承認ファイル（`role-approvals.json`、cwd をキーにした内容 sha256）の読み書きとロック付き更新を実装する。読み取りが承認済みハッシュと違う内容を観測したときは承認記録を上書きし（失効を観測したあと元の承認済み内容へ戻っても再承認を要する）、承認記録の読み取り失敗は未承認扱い、書き込み失敗は未承認として伝える。検証: `cd packages/spirits && bun test test/role-approvals.test.ts`（新規ケース: 承認の保存と再読込、cwd 別の分離、不在センチネル、ロック競合、失効を観測したのち元のハッシュへ戻っても未承認のまま、読み取り失敗時の未承認扱い）。

## 2. role 解決の重ね合わせ

- [x] 2.1 `config.ts` の role 読み取りを「承認済みプロジェクトファイル > ユーザーファイル > 未設定」の項目単位の重ね替えにする（新しい層は置かず、entry `src/index.ts` が 2 ファイルと承認記録を読み解釈済み内容を注入し、`config.ts` は純粋な重ね合わせだけを行う）。`.pi` の `models.*` は経路に入れない。プロジェクトファイルを読めないときは未承認として扱い解決に使わない。プロジェクトの項目の値が読めないときはその項目を未設定とし、ユーザー設定に寄せ、診断はスコープ付きで報告する。Pi 自身のキー（`defaultProvider` / `defaultModel`、compaction）は `pi.getSettings()` のまま。検証: `cd packages/spirits && bun test test/routing-resolve.test.ts test/routing-step-settings.test.ts`（新規ケース: 項目単位の継承、未承認時の無視、`.pi` 無視、不正値のユーザー設定への継承、読めないプロジェクトファイルの未適用、不正値のスコープ別診断）。
- [x] 2.2 `readIgnoredSettings` を 2 ファイル走査＋スコープ表示にする。検証: `cd packages/spirits && bun test test/managed-role-status.test.ts`（新規ケース: プロジェクトとユーザーの両方の不正値の報告）。

## 3. 振り分けへの接続

- [x] 3.1 `routing/register.ts` と `commands/register.ts`、`rlm` の子解決の `readSettings` を新しい重ね合わせに接続する（依存注入は既存の接点を使い、`routing` / `rlm` から `commands` の import を増やさない）。`session_start` の既定ロールも同じ経路にする。検証: `cd packages/spirits && bun test test/routing-register.test.ts test/routing-child-model.test.ts test/routing-integration.test.ts`。
- [x] 3.2 `model_select` ハンドラで、対話 TUI（`ctx.mode` が `tui`）かつ選択先が `spirits/auto` で `source` が `set` / `cycle` のとき承認を記録する。`restore`・復元・分岐移動・RPC / print モードでは記録しない。同一モデルの再選択ではホストがイベントを発火しない（再承認は一覧が担う）。検証: `cd packages/spirits && bun test test/role-approval.test.ts`（新規ケース: 選択による承認、復元では承認しない、同一モデル再選択ではイベントなし、RPC モードでは承認しない）。

## 4. コマンド文法と一覧

- [x] 4.1 `/spirits-role` の先頭語 `global` を受け付け、書き込み先をユーザー設定に切り替える（`global <role>` のロック挙動は従来どおりで既定ロールをユーザー設定へ書く。`global` 単独と `global status` は誤り入力）。使い方の行（`global` の書き込み先説明を含む）と引数補完（1 語目に `global`、`global` の後に `status` を出さない）を更新する。検証: `cd packages/spirits && bun test test/managed-role-command.test.ts test/managed-role-completion.test.ts`。
- [x] 4.2 一覧に保存先行（末尾、既定プロジェクト、候補はプロジェクト / ユーザー）を追加し、編集の書き込み先をそのスコープにする。行の説明に実効値の出どころ（プロジェクト / ユーザー / Pi 既定）とプロジェクト設定の承認状態を出す。保存先の切り替えは設定もロックもステップも変えない。検証: `cd packages/spirits && bun test test/managed-role-panel.test.ts`（新規ケース: 既定保存先、ユーザー切り替え後の編集先、開き直しの既定復帰、行ごとの出どころと承認状態の表示）。
- [x] 4.3 一覧を閉じるときに、その時点のプロジェクト設定ファイルの内容（表示中の変更を含む）を承認する（編集を伴ってもよい、追加確認なし）。個々の編集の失敗は承認を妨げず、失敗した編集は承認される内容に含まれない。検証: `cd packages/spirits && bun test test/managed-role-panel.test.ts`（新規ケース: 閉じるときの承認、編集失敗があっても成立した内容が承認される）。

## 5. 表示

- [x] 5.1 `status` に書き込み先スコープとパス、プロジェクト設定の承認状態（承認済み / 未承認 / 失効を別々に検証する）、項目の出どころ（プロジェクト / ユーザー / Pi 既定 / 直近の成功レスポンス）を追加する。検証: `cd packages/spirits && bun test test/managed-role-status.test.ts`。

## 6. 文書と検証

- [x] 6.1 README と `docs/spirits-managed-pi.md`、`docs/spirits-host-upgrade.md` の role 設定・一覧・status の記述を新しい保存先・承認・失効の規則に更新する（`.pi` の `models.*` を読まないこと、書式変更でも再承認になること、既定保存先の変更と `.pi` の role キーの読み捨てが BREAKING であること、旧版へ戻した場合の復旧手順を明記）。検証: 文書の差分確認と `bun run check`。
- [x] 6.2 全テスト・型検査・仕様検証を実行する。検証: `cd packages/spirits && bun test`、`bun run check`、`openspec validate add-project-role-settings --strict`、`bash scripts/test-clean-env.sh`。
- [x] 6.3 実機確認（tmux）: 一覧の保存先行、一覧を閉じてからの承認、`/model` での `spirits/auto` 選択による承認、再起動後の承認引き継ぎ、ファイル変更後の失効を `.pi/skills/interactive-testing.md` の手順で確認する。振り分けが無効（`[off]`）の状態で一覧を閉じてから `status` が承認済みを示すこと、続けて `spirits/auto` を選んだあと strong のリクエストがプロジェクトの対象へ流れることを別々に観測する（`tmux-verify.sh check` の成功だけでは承認の観測にならない）。検証: `scripts/tmux-verify.sh run` と `check` の成功。
- [x] 6.4 `scripts/managed-pi-compat/run.ts` の role model / thinking level の目的 stage（`mp-target`・`mp-level`）を明示的なユーザー保存（`/spirits-role global ...`）に変え、`pi.getSettings()` 経由で読み戻す（プロジェクト保存と承認は RPC では観測できないため、6.3 の TUI 検証で観測する）。検証: `cd packages/spirits && bun test test/managed-pi-compat-runner.test.ts test/managed-pi-compat-matrix.test.ts` と目的観測の差分確認。

## 7. 深層検証の修正（d-verify1）

深層検証（`d-verify1.md`）の判定は FAIL/BLOCKED。S-1・S-2 は design.md と delta specs の改訂で解消済み。S-3 は規範語の反転を修正したが、badge シナリオ見出しは OpenSpec のシナリオ喪失チェックにより MODIFIED ブロックが本仕様のシナリオ名を保持しなければならないためリネームできず、本仕様名のまま残した。ここに残りのコード・テスト・文書の修正。完了後に新しいレポートとして再検証する（`d-verify1.md` を前回レポートとして扱う）。

再検証（`d-verify2.md`）は C-1・C-4・C-5・C-6・W-3・S-1・S-2 を解消したが、C-2・C-3・W-1・W-2 は部分解消、新たな W-4 を発見した。これにより 7.2・7.3・7.7・7.8 を未完了に戻し、残りを追記する。S-3 は badge シナリオ見出し（名前は本仕様から保持）の直下に注意書きを追い、反転していた 7.3 の文言を修正して解消する。

- [x] 7.1 承認照合と解決が同一読みを使う（d-verify1 C-1）。`role-settings.ts` の読みで同じバイト列からコンテンツのハッシュと解析結果を作り、その組だけを承認判定と overlay へ渡す。`role-approvals.ts` の照合も同一読み受け取りの内容を使い、明示承認側も同一内容を検証して記録する。対象外の内容は解決にも使わない。検証: `cd packages/spirits && bun test test/role-approval.test.ts test/routing-resolve.test.ts`（新規ケース: 2 回の読みでファイルが変わっても、解決は承認と照合された内容だけ、または何も使わない）。
- [x] 7.2 プロジェクト書き込みの外部リンク拒否を完成する（d-verify1 C-2、d-verify2 C-2 で再開）。`settings-store.ts` の `resolvedProjectTarget` でリンク自体とファイル不在を区別し（`existsSync` はリンク先未作成のリンクを不在とみなす）、安全性を確認できないパスは拒否する — ここまで済。残り: 解決済みパスで検査したのち元のパスを返すため、ロックと書き込みが検査済みの書き込み先に結ばれておらず、検査と書き込みの間にリンクが変わると境界判定が実際の書き込みに引き継がれない。作業ディレクトリの内側と確認した書き込み先にロックと書き込みを結び付け、同一対象を保証できなければ拒否する。検証: `cd packages/spirits && bun test test/managed-commands.test.ts`（d-verify1 のケース — リンク先がまだ実在しない場合も初回作成の書き込みを拒否する — に加え、書き込み先と検査結果が同一パスであることを確かめるケース）。
- [x] 7.3 観測した変更の独立永続化（d-verify1 C-3、d-verify2 C-3 で再開）。`role-approvals.ts` で「異なるバイト列を読めた」という事実を解析失敗と独立に保存し、解析不能な内容を読んでも失効が記録されるようにする。解析できない内容は解決にも承認にも使わない — ここまで済。残り: 内容不一致を観測した後の記録更新が失敗すると古い記録が残りがちで、次の照合前にファイルが承認済み内容へ戻ると旧承認が再び有効になる。観測した失効を実行中は保持し、再照合前に記録更新を再試行する。記録できないまま終了する場合の再起動時の保証は spec に明記する。検証: `cd packages/spirits && bun test test/role-approvals.test.ts`（d-verify1 のケース — C1 承認 → 解析不能な C2 を読み取り → C1 に戻っても未承認のまま — に加え、記録更新が一度失敗したあと回復するケース）。
- [x] 7.4 承認直後の badge を描き直す（d-verify1 C-4）。`model_select` は承認結果が出てから badge を描画し、reload しない閉じ経路でも描き直して、承認した時点で badge が旧解決を示さないようにする。検証: `cd packages/spirits && bun test test/role-approval.test.ts test/managed-role-panel.test.ts test/routing-integration.test.ts`（新規ケース: 承認後の badge が新解決を示す、reload しない閉じ経路でも描き直し）。
- [x] 7.5 編集直後に保存値を表示する（d-verify1 C-5）。成功した編集の値を行の表示だけに適用し、説明とルーティングは承認済みの設定を使う。検証: `cd packages/spirits && bun test test/managed-role-panel.test.ts`（新規ケース: 実運用の reader があっても行は保存値を示す）。
- [x] 7.6 採用レベルの出どころを表示する（d-verify1 C-6）。実際に採用した thinking レベルと同じキーの出どころを表示する。strong に対象が無く normal として走るときは strong のキーの出どころを示さない。検証: `cd packages/spirits && bun test test/managed-role-panel.test.ts`（新規ケース: strong が normal 走りのとき行は normal レベルの出どころを示す）。
- [x] 7.7 承認・継承を含む操作の検証を完結する（d-verify1 W-1、d-verify2 W-1 で再開）。実 entry と隔離した両ファイルで、既定ロールの優先、`.pi` 無視、承認/失効後のルートと badge、別 cwd での `global` 読み戻しを分割テストで検証する — ここまで済。残り: `role-approval.test.ts` の badge テストは承認に依存する `readRouting` をコマンドの `readSettings` に接続しておらず、既定モデルだけで描画順に依存せず通ってしまう。`tui-verify-77.md` の `/model` 選択はすでに承認済み後のことで、strong の初回配送は別の一覧再承認の後にあるため、選択による承認と配送を結んでいない。entry テストは承認関数を直接呼ぶ。修正: badge テストに承認前後で解決が変わる reader を接続する。実機では選択による承認→配送と、一覧の承認→切り替え→配送を途中で再承認せず別々に観測する。検証: `cd packages/spirits && bun test test/role-approval.test.ts test/routing-integration.test.ts` と証拠の更新（実機の証拠: `tui-verify-77-w1.md`）。
- [x] 7.8 設定の読み取り・承認通知の重複を取り除く（d-verify1 W-2、d-verify2 W-2 で再開）。ステップ項目のパーサー共有と承認の失敗通知の callback 集約は済。残り: `RoleSettingsScope` が `constants.ts` の `SettingsScope` と別定義で、Pi 所有の 2 キー（`defaultProvider` / `defaultModel`）が単一読み（`readRoutingSettings`）と重ね合わせ（`readPiOwnedSettings`）で別実装になっている。`SettingsScope` を共通の型として参照し、単一読みも `readPiOwnedSettings` を使う。検証: `cd packages/spirits && bun test` と `bun run check`。
- [x] 7.9 ロールバック手順に実行時点を書く（d-verify1 W-3）。README と `docs/spirits-managed-pi.md` に、`global` を解釈しない旧版へ戻したあとは新版の `/spirits-role global ...` が使えず、復旧はユーザー設定への手動コピーであると明記する。検証: 文書の差分確認と `bun run check`。

## 8. 深層検証の修正（d-verify2）

再検証（`d-verify2.md`）の判定は FAIL/BLOCKED。C-2・C-3・W-1・W-2 の残りは reopened の 7.2・7.3・7.7・7.8 に追記済み。S-3 の残りは badge シナリオ名の下への注意書きと 7.3 の文言修正で直した。ここに残る新規の項目。完了後に新しいレポートとして再検証する（`d-verify2.md` を前回レポートとして扱う）。

- [x] 8.1 内容の同一性は生バイト列でハッシュする（d-verify2 W-4）。`readProjectContent` は UTF-8 デコード後にハッシュするため、デコードが同じ文字列になる異なるバイト列を区別できない。一度読んだバイト列をそのままハッシュし、同じバイト列をデコードして解析し、承認がカバーする内容の同一性をバイト列レベルにする。検証: `cd packages/spirits && bun test test/role-approvals.test.ts test/routing-resolve.test.ts`（新規ケース: デコードが同一でもバイト列が違う内容で承認・失効判定が分かれる）。
