## Deep Verification Report: upgrade-pi-host-1-8-0

> 保存注記: このセッションでは `spirits_verify_report_save` が有効ではなく (`Tool spirits_verify_report_save not found`)、利用者の明示的な指示 (`save them by force`) に従い、レポート本文を新規ファイルへ書き出した。既存ファイルは変更していない。内容は画面に出した検証レポート本文と同一。

- 検証対象: `28236cf2c79b0c51fedb37e951dd8d79a06f9c04` (origin/main)..`e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d`（未コミット変更: あり）
  - 未コミット: `docs/spirits-host-upgrade.md`、`openspec/changes/upgrade-pi-host-1-8-0/{design,proposal,tasks}.md`、`packages/spirits/test/extension-degradation.test.ts`
  - 未追跡: `evidence/final-result.json`、`evidence/managed-pi-compat-result-final.md`、`.spirits/settings.json`、`verify1.md`
- テストコマンド: `cd packages/spirits && bun test` / CI 再現は `bash scripts/test-clean-env.sh check test`（AGENTS.md）
- strict 検証: `openspec validate upgrade-pi-host-1-8-0 --strict` → 成功（このセッションで実行）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし。`git diff 28236cf2 -- <正本>` は 0 行）
- verify1 レポート: `openspec/changes/upgrade-pi-host-1-8-0/verify1.md`（Phase C で初めて読んだ）
- モード: 通常

### 判定

**FAIL・UNVERIFIED**

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（実行済み） |
| テスト | 成功 2 系統 / 失敗 0（`bash scripts/test-clean-env.sh check test` = check 0 件 + 1852 pass / 0 fail、summary `ok - all suites passed…`、exit 0。`cd packages/spirits && bun test` 単独 = 1852 pass / 0 fail [120.92s]。HOME は `/tmp/spirits-deep-DODG3s` に隔離） |
| 規約検査 | 成功 1 系統 / 失敗 0（正本の must 規約 `ARCH-LAYER` `ARCH-LAYER-UNKNOWN` `ARCH-REPL` `ARCH-SPIRITS-LAYER` `ARCH-PI-BOUNDARY` `ARCH-SRC-DEV` `ARCH-RESOLVE` `ARCH-CYCLE` `ARCH-DUP` の判定方法は `test/architecture-conventions.test.ts` にあり、上の全スイートに含まれる） |
| 未検証 | 2 件（install suite、tmux-verify suite） |
| 要件 | 意図どおり 5 / 全 5（managed-pi 3 + host-upgrade 2） |
| シナリオ | 挙動を確認 32 / 全 34、テストが実質的 28 / 全 34（残り 6 件は「手順書を読む」型のシナリオで、手順 `docs/spirits-host-upgrade.md:199-227` と 7 run の実測で確認。うち 2 件は C-1 の証拠欠落で未達） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（差分 50 ファイルをすべて要件・タスク・design の判断へ紐づけた。未紐づき 0 件） |
| 継ぎ目 | 追加 4 件（Decision あり 3 / なし 1）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件（`ARCH-DUP` の基数 0 で検査が通っている。`env-defaults.ts:32` の `resolveAgentDir` が未展開なのと `agent-dir-arg.ts:88` が `~`/`file://` を展開する違いは D2/D3 の意図どおりで、子の環境と host の読む値の役割が違う） |
| タスク | 完了 49 / 全 49（`openspec instructions apply` = complete 49 / remaining 0）。ただし 5.3・5.9 が要求した成果物が未作成（C-1） |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 新設モジュールと公開型 `resolveLaunchAgentDir` / `LaunchAgentDirSelection` / `LaunchAgentDirSource` / `ResolveLaunchAgentDirOptions` | 境界 + 抽象型 | `packages/spirits/src/managed-pi/agent-dir-arg.ts:132` | D2（`shared` へ広げず `managed-pi` に置く） | ARCH-LAYER / ARCH-SPIRITS-LAYER / ARCH-LAYER-UNKNOWN（所属は既存の `packages/spirits/src/managed-pi/` 登録でカバー、正本変更は不要） | なし |
| N-2 | 語の単一定数 `AGENT_DIR_ARG`（解決規則と `GUARDED_OPTIONS` で共用） | 共有知識の定数 | `packages/spirits/src/constants.ts:796` | D2 / D4 | なし | なし |
| N-3 | 互換性ランナーの既存観測 `auth read compatibility` が読む新しい fixture データ（`models.json`） | 外部データ（既存拡張点へのデータ追加） | `scripts/managed-pi-compat/fixtures/redacted-agent/models.json:1` | なし（D8 は「観測を増やさない」だけで、fixture の provider 定義という判断が書かれていない） | なし | S-1、W-1 |
| N-4 | host pin 1.8.0 が連れてくる推移依存（`@earendil-works/pi-schema`、`@google/genai` 3.6.1、`@aws-sdk/credential-provider-node`、`minimatch`、`cross-spawn`） | 外部依存 | `packages/spirits/package.json:15`、`bun.lock` | D7 + proposal Impact（spirits 側は import せずラッパーも作らない） | ARCH-PI-BOUNDARY（spirits からの import 0 件を確認） | なし |

`GUARDED_OPTIONS` への `--agent-dir` 追加は既存の拡張点への 1 項目の追加なので継ぎ目として数えない（`agent-dir.ts:99`）。

### 指摘

#### CRITICAL
- **[C-1] tmux 検証の `run` 実終了コードの証拠ファイルが、要求された置き場に存在しない**
  - 場所: `openspec/changes/upgrade-pi-host-1-8-0/evidence/`（ディレクトリ一覧は `final-result.json` / `host-1.8.0-help.txt` / `managed-pi-compat-result.md` / `managed-pi-compat-result-final.md` / `primary-result.json` の 5 件のみ。`evidence/tmux/` は main ツリーにも実装 worktree `/home/betiz/projects/spirits-host180` にも無い）
  - 根拠: `tasks.md:102`（5.3）は「実終了コードを実行直後に `openspec/changes/upgrade-pi-host-1-8-0/evidence/tmux/<session>.exit` へ書き写す（5.9)。このファイルが無い run は証拠に数えない」、`tasks.md:149`（5.9）は「値は実行直後に `evidence/tmux/<session>.exit` へ書き写したものを使い、画面や記憶から復元しない」、design.md D9-1 の表は `evidence/tmux/<session>.exit`（無い run は証拠に数えない）。5.3 の実行記録どおり実測値は `/tmp/h180-tmux/run-b.exit`〜`run-e.exit` と `run-f.log`〜`run-h.log` の `run-exit=0` 行にしか無く（実測: `run-b.exit` = `0`、`run-f.log` 最終行 `run-exit=0`）、`/tmp` は再起動で消える。design D9-1 の定義をそのまま読むと 7 run は証拠ではなく、`host-upgrade`「tmux 検証」(SHALL) と「tmux 検証の隔離と証拠」の「実終了コードとポートの証拠」シナリオ（`specs/host-upgrade/spec.md:38-46`）が archive 時に裏付けを失う。
  - 修正先: 実装（証拠の写し）/ 成果物
  - 推奨: `/tmp` が生きているうちに 7 run 分（`host180b-60cc5b7b`、`host180c-b923e505`、`host180d-e579fddf`、`host180e-63bbf81c`、`f-9648de34`、`g-1e18e180`、`h-7573df49`）を `openspec/changes/upgrade-pi-host-1-8-0/evidence/tmux/<session>.exit` へ書き写し、5.3 と 5.9 の実行記録へそのパスを 1 行足す。**対象外にする**なら design D9-1 と tasks 5.3/5.9 の「このファイルが無い run は証拠に数えない」を「実行ログ（`/tmp/h180-tmux/run-<name>.log` の `run-exit=` 行）を tasks 5.9 の表に写した値を証拠とする」へ改め、ログの絶対パスを記録に残す。その場合も挙動・スコープは変わらず、残るのは生観測が再起動で失われるという弱点だけ（C-1 が消えるので判定は FAIL ではなくなる）。

#### WARNING
- **[W-1] tasks.md の一次実測の記録が、リポジトリ内の証拠 JSON の現在値と食い違う**
  - 場所: `openspec/changes/upgrade-pi-host-1-8-0/tasks.md:56`（4.2）と `tasks.md:60`（4.4）
  - 根拠: tasks の 4.2/4.4 は内訳 `confirmed` 45 / `limited` 1、`runnerProvenance.diffSha256` = `adc8aad61f25bb729ad0c4481e210a2ed721be01b2a424a49ca01d84dfd85941`、`untracked` 2 件と書く。一方 `evidence/primary-result.json` の実測値は `compatibilityMet` true / `confirmed` 46 / `limited` 0 / `unavailable` 0 / `not-run` 3 / `failed` 0、必須観測 32 件の未確認 0 件、`diffSha256` = `ad207f32dc04a43719281ee6ffd616c397e451fe27931eeca610fc4981725346`、`untracked` 4 件（`evidence/` と `scripts/managed-pi-compat/fixtures/redacted-agent/models.json` が増えた 4 件）。4.4 の末尾は「`auth read compatibility` の `limited` を修正して 4.2 を回し直すか記録だけでよいかは利用者の判断」で止まっているが、判断は実行済みで `scripts/managed-pi-compat/fixtures/redacted-agent/models.json` + `scripts/managed-pi-compat/data.ts:145` のコメント（いずれもコミット済み）により `auth read compatibility` は `confirmed`（`stored = { configured: true, source: "stored" }`）。正しい値は `docs/spirits-host-upgrade.md:604` と `:607` に入っている。verify1 警告 1 と同じ項目で未解消。
  - 修正先: spec（tasks の記録）
  - 推奨: 4.2 と 4.4 の内訳・`diffSha256`・`untracked` を JSON の現在値へ更新し、4.4 の判断依頼を「runner 側 fixture に `compat-redacted` の provider 定義を足して 4.2 を再実行し `limited` 0 にした（コミット `e6fae03dc` に含まれる）」へ確定させる。**対象外にする**なら tasks の古い行に「この内訳は fixture 修正前の初回実行で、現在値は docs:604」とだけ追記して検索可能にし、残る不整合は「成果物内で 2 か所の内訳が違う」ことだけ（CRITICAL でないので archive 可否には影響しない）。
- **[W-2] 10.4 の記録の進捗が 8.2 のチェック後にも更新されていない**
  - 場所: `openspec/changes/upgrade-pi-host-1-8-0/tasks.md:396`（10.4 の実行記録）
  - 根拠: 記録は「**本変更をまだ完了として扱わない**: 進捗は 48/49 で、8.2 が…」と書くが、現在の進捗は 49/49（`openspec instructions apply` = complete 49 / remaining 0、`state` = `all_done`）。8.2 のチェックボックスと記録が後から入ったため同じ行が古くなっている。
  - 修正先: spec（tasks の記録）
  - 推奨: 10.4 の同じ行を「進捗 49/49。ただし archive は C-1 の証拠を揃えてから」へ更新する。**対象外にする**と、archive 前に読む人は 8.2 が未だ走っていないと誤る（実測は済んでいるので挙動への影響はない）。

#### SPEC
- **[S-1] 証拠の置き場が成果物内で二重に定義されている（N-3 の Decision 欠落と同源）**
  - 場所: design.md D9-1 の表（`evidence/tmux/<session>.exit`）、`tasks.md:102`、`tasks.md:149` に対し、実際の手順は `docs/spirits-host-upgrade.md:218` の `echo "run-exit=$?" >> /tmp/verify-run.log`
  - 根拠: design D9-1 は置き場所を決め打ちにして「ファイルの実在に裏付けさせる」と書き、tasks は同じ規則を引用している。実行側は tmux-verify.sh の `run` のログへ `run-exit=` を追記する形を取り、リポジトリへの写しが手順に入っていなかった。
  - 推奨: design D9-1 に「run のログの `run-exit=` 行を `evidence/tmux/<session>.exit` へ書き写す」を 1 手順として明記し、手順書の例（`docs/spirits-host-upgrade.md:218`）にも同じ 1 行を足す。**design に追記して残す**場合の作業: 上記 2 か所へ 1 行ずつ追記し、C-1 の 7 ファイルを書いて 5.3/5.9 の記録へパスを残す。**取り除く**場合の作業: D9-1 の表の该行と tasks 5.3/5.9 の「このファイルが無い run は証拠に数えない」を、実行ログの名前を記録する規則へ置き、/tmp のログパスを 5.9 の表に列挙する。
- **[S-2] 互換性ランナーの fixture に provider 定義を足す判断が design に無い**
  - 場所: `scripts/managed-pi-compat/fixtures/redacted-agent/models.json:1`、`scripts/managed-pi-compat/data.ts:145`、`packages/spirits/test/managed-pi-compat-data.test.ts:88-107`
  - 根拠: 1.8.0 の `getProviderAuthStatus` は解決できる provider の鍵だけを `configured` にする（`docs/spirits-host-upgrade.md:607` の実測、上流 #12164）。runner の fixture は `compat-redacted` の `auth.json` だけを持っていたため観測の意味が落ち、fixture 側へ provider 定義を足して回復した。design D8 は「新しい観測を増やさない・新しい足場を作らない」としか書いておらず、**既存観測の fixture を直してよい**という判断が残っていない。tasks 4.3 の実行記録は「spirits 側の修正は不要だった（よって 4.2 の再実行も不要）」と書いており、実際には fixture 修正と 4.2 の再実行（W-1 の内訳変化）が起きている。
  - 推奨: design D8 に「host の意味論の変化で既存観測が意味を失ったとき、fixture のデータを直すことは観測の追加・足場の追加に数えない（判定関数は変えない）」を 1 文追記し、tasks 4.3 の「修正は不要だった」を fixture 修正と再実行の実測へ改める。**対象外にする**と、次回の bump で「fixture を直す権限」が又々その場の判断になり、tasks の記録と証拠 JSON の食い違い（W-1）が同じ形で再発する。
- **[S-3] 「値を伴わない `--agent-dir`」の定義が、値が末尾に無い形を規定していない**
  - 場所: `openspec/changes/upgrade-pi-host-1-8-0/specs/managed-pi/spec.md:44`（「値を伴わない `--agent-dir` … は保存先として読まない」）とシナリオ「値を伴わない指定と `=` 形式は読まない」（`specs/managed-pi/spec.md:47-51`）、実装 `packages/spirits/src/managed-pi/agent-dir-arg.ts:117-127`
  - 根拠: 実装は直後の token を値として取る（`--agent-dir --continue` → `<cwd>/--continue`。`test/managed-pi-agent-dir-arg.test.ts:66-70` がその期待値を独立の期待値として固定）。`--agent-dir ""` は値なし（`agent-dir-arg.test.ts:60-64`）。spec のシナリオと実測（5.2 の (h) はリスト末尾の `--agent-dir` で host が `--agent-dir requires a directory` を出すこと）はこの 2 形を測っていない。host が `--agent-dir --continue` を値ありとして扱うか独自エラーにするか未確認 **[要確認]**（決着には対象版 `pi/pi` で `--agent-dir --continue` と `--agent-dir ""` を走らせ、終了コードと `<dir>/sessions` の作成を見る）。host が値ありなら spec の規定と実装が逆になり、値なしなら `<cwd>/--continue` の `missing-agent-dir` キーが無駄に増える。
  - 推奨: 実測 1 回（host 実体 2 コマンド）を手順書 7 の `--agent-dir` の実測項目に足し、結果にしたがって spec の该シナリオへ「直後に別の語が在るときは `<cwd>/<語>` を選ぶ（host と同じ）/ 値なしとして読む」の 1 行を書く。**対象外にする**と、host が `--agent-dir --continue` を受理した場合に spirits が実在しない `<cwd>/--continue` を退避対象として記録に並べる挙動が、仕様でも検査でもないまま残る（退避は起きないのでデータへの害はない）。

#### SUGGESTION
- **[G-1] 5.3 の予備 run が非証拠である旨が記録にない**
  - 場所: `openspec/changes/upgrade-pi-host-1-8-0/tasks.md:102` の 5.3 実行記録（`session=host180-a832e97c`）
  - 根拠: 「このときは実終了コードをファイルへ書いていない（`check` は `clean`）」までしか書かれておらず、D9-1 の「このファイルが無い run は証拠に数えない」を適用した結果が明示されていない。verify1 提案 1 と同じ項目で未反映。
  - 推奨: 同じ行に「実終了コード未取得のため証拠に数えない」を 1 文足す。**対象外にする**と、run 名だけを残した 1 件が証拠かどうかを読者が判別できない（実測のやり直しは不要）。

### 判定に数えない指摘
- **[X-1] `bun test` を 2 つ同時に走らせると `ツール登録時点では子を起動しない` が落ちる**（参考: WARNING / 置き理由: まれな構成 — 同一ツリーで full suite を並列実行した構成。利用者の通常の使い方でも CI（`scripts/test-clean-env.sh`）でもない）
  - 場所: `packages/spirits/test/tools.test.ts:33-35`、`:40-57`
  - 理由: `childDirectories()` が `readdirSync(tmpdir())` の全局走査で、別の `bun test` プロセスが作った tsrepl 子の一時ディレクトリを数える。検証中に並列実行した 2 回でいずれも 1851 pass / 1 fail、単独実行 3 回（1852/0）と当該ファイルの単独実行 4 回（caller env 2 回・clean env 2 回、28 pass / 0 fail）で再現せず。当該ファイルは本差分に含まれない（`git diff 28236cf2 -- packages/spirits/test/tools.test.ts` は 0 行）ので、本変更の指摘にはしない。
- **[X-2] `/exit` が 1.8.0 で効くかは再確認されていない**（参考: SUGGESTION / 置き理由: まれな構成 — pane を終えるコマンドは `/quit` で全 7 run が済み、代替 `C-d` も記録済み）
  - 場所: `docs/spirits-host-upgrade.md:223`
  - 理由: 「`/exit` は 1.6.0 で model への prompt として送信されることを観測している（1.8.0 では未再確認）」と明示されており、`host-upgrade`「tmux 検証」の終了コマンドの要求（`/quit` と代替の併記）は満たしている。

### 未検証の項目
- **[U-1] install suite（`sh scripts/install.test.sh`）**
  - 理由: `python3 -c` と `python3 -m http.server` を検証用配信元に使う（`scripts/install.test.sh:211-212`）。AGENTS.md は python の実行を禁じており、この検証セッションでは python3 を実行していない（外部受領の記録は tasks 8.2 と手順書 8 節にあるが、下記の指紋不一致により証拠として採れない）。
  - 決着に必要なもの: 利用者が python3 を明示許可したうえで `env -i … bash scripts/test-clean-env.sh install` を実行し、先頭行に今回の作業ツリー指紋（Phase A 直後 `de509b86097c7c4ea617ceaa82502b7efda47f4bc5f41ca260b0199f5e50d6b4`、判定直前 `90394f7646adf181ff89b32d5d1a60457cdc05df3cff18af4d4f6dce7f0ad725`）を書いた `suite-run.log` を対象変更ディレクトリに置く。
- **[U-2] tmux-verify suite（`bash scripts/tmux-verify.test.sh`）**
  - 理由: 同上（`scripts/tmux-verify.test.sh:631-638`、`:783-790`）。
  - 決着に必要なもの: 同上（実行は `env -i` で `$TMUX` を消し、`XDG_RUNTIME_DIR` と `DBUS_SESSION_BUS_ADDRESS` は残す形。`docs/spirits-host-upgrade.md:404-407`）。
- 既存の `openspec/changes/upgrade-pi-host-1-8-0/suite-run.log` は形式（先頭指紋・コマンド・suite ごとの件数・終了コード）を揃えているが、先頭行の指紋 `6e5243b709489bfae9a456cec84ccac62d2fe5ed841654aba9b9f616087ea7e2` が今回の 2 回の指紋計算と一致しない。`.spirits/settings.json` を除外しても一致しない（実測 `3259dd670723dc69679c486e6b83e36c7fb0fc2c37da7acafd00892b7c55a6b6`）ので、8.2 の実行後にツリーが動いていると採れ、スキルの規則ではこのログを証拠にできない。

### 意図からの照合
`intent.md` あり（Anchor 5 行 / やること・やらないこと 13 行 / 完了条件 7 行 / 未決事項 4 行 = 29 行、上限 60 行以内）。

- **辿れる**: 型の pin と `PINNED_PI` の 1.8.0 化（A2/A3、`constants.ts:745`、`package.json:15`）、手順書どおりの実測一式（A3、tasks 1〜9 の記録）、専用 worktree での作業（A3、D7 / tasks 0.1・10.3）、`--agent-dir` の保存先整合（A4/A5、`agent-dir-arg.ts` + `default-route.ts:180-233` + `agent-backup.ts:323-349`）、隔離経路の拒否（A5、`agent-dir.ts:99`）、推移依存と上流挙動の記録（A3、proposal Impact + 手順書 6 節）。差分 50 ファイルに意図から辿れない挙動変更は無い。
- **「やらないこと」に反する変更**: 0 件。host の新 API 採用（`appendUsage` 等は 0 件）、互換層・ラッパーの追加（0 件）、互換性ランナーの成功判定の緩和（`classifyAuthRead` 未変更、`COMPATIBILITY_MET_DEFINITION` 未変更）、program resume の実装（0 件）、作業ツリーの `bun.lock` drift の取り込み（コミットの lock 移動は host pin 8 件 + `pi-schema` + `@google/genai` + `@aws-sdk/credential-provider-node` + `minimatch` + `cross-spawn` のみで宣言外 0 件）、リリース発行（無し）。python3 を使った外部検査（tmux-verify suite と 7.1 の self-update smoke）は intent が禁止していない利用で、明示許可に基づく旨が tasks 7.1 / 8.2 / 手順書 8 節に記録されている。
- **完了条件**: 6 項目のうち 5 項目は実測を確認（`bun test` 失敗 0、`bun run check` exit 0、`spirits -- --version` = `1.8.0`（tasks 5.2/5.3）、正式 JSON の `targetCommit` と `runnerProvenance.commit` = `e6fae03dc…` かつ `clean` = 真、旧版値の検索は歴史注記のみ）。1 項目「tmux 検証 … `tmux-verify.sh check --session <name>` が `clean`」は記録上 7 run すべて `clean`（exit 0）だが、同じ完了条件が要求する終了コードのファイルが無く（C-1）、未達として扱う。

### verify1 との突き合わせ
verify1 は 10.2/10.3/10.4 と 8.2 が未完了だった時点の実行で、その重大 4 件はその後すべて解消されている（実測で確認）。

| verify1 | 採否 | 今回の実測 |
|---|---|---|
| 重大 1（10.3 未実施） | 解消 | `evidence/final-result.json` が在り、`targetCommit` = `runnerProvenance.commit` = `e6fae03dc…`、`clean` = 真、`diffSha256` = `e3b0c442…`（空）、`confirmed` 46 / `failed` 0、必須観測 32 件の未確認 0 件 |
| 重大 2（10.4 未実施） | 解消 | `tasks.md:396` に 2 パス・来歴・worktree 処分・差分の扱いが記録済み（進捗の数字だけ古い → W-2） |
| 重大 3（10.2 未チェック） | 解消 | `tasks.md:372` が `[x]`、SHA・`bun.lock` を含む旨・clean の実測が記録済み |
| 重大 4（8.2 未チェック） | 解消 | `tasks.md:293` が `[x]`、(a)/(b) の実行実測が同じ行に並ぶ |
| 警告 1（4.2/4.4 と JSON の食い違い） | 採用（W-1） | 未解消。verify1 の指摘どおり JSON は 46/0・`ad207f32…`・untracked 4 件で、tasks は 45/1・`adc8aad6…`・2 件のまま |
| 警告 2（実装が worktree にしか無い） | 解消 | main = `e6fae03dc`（fast-forward 統合済み）。主ツリーで status / validate / archive が読める |
| 警告 3（実 HOME の残骸 `/pas-agent`） | 解消（実測） | `~/.spirits/managed-pi/agent-backup.json` のキーは `/home/betiz/.spirits/agent` の 1 件のみで、`/pas-agent` は消えている（処分は利用者が行ったものと推定。tasks 6.3 の記録側の追記は未確認 → 結果を 1 行残すことを推奨） |
| 警告 4（手順書 10 の `--out` が `/tmp`） | 解消 | `docs/spirits-host-upgrade.md:449` は `evidence/final-result.json`、`:158` は `evidence/primary-result.json`、`--commit HEAD` は 0 件（9.7） |
| 提案 1（予備 run の非証拠の明示） | 採用（G-1） | 未反映 |
| 提案 2（`MUST NOT` → `MUST` の注記） | 部分的に有効 | 差分仕様 `specs/host-upgrade/spec.md:11` は `(MUST)`。本仕様側の誤記の是正として archive 時に規範ラベルが動く旨の注記は、tasks 9.1 の記録にも手順書にも見当たらなかった。archive 前の spec sync で 1 行残すこと自体は有効なので次の手順に置く |
| 提案 3（host 実体 SHA を照合節に 1 箇所） | 採用せず | 実測の記録（`docs/spirits-host-upgrade.md:585` 付近）に `72aa83c6…` の完全値が在り、6.1 の記録も同じ値を持つ。6.3 の事故の再発検査は実測の記録側で足りる |

verify2 だけの新規指摘（C-1、S-1、S-2、S-3、W-2、U-1、U-2）について: verify1 はタスク本文と成果物の突合が主で、`evidence/` の**ファイル一覧**を设计要求と突き合わせておらず（tasks の「このファイルが無い run は証拠に数えない」を実行していない）、また tasks の記録を JSON の現在値と照合した範囲を 4.2/4.4 に限っていた（同じ照合を 10.4 の進捗と 4.3 の「修正は不要だった」へ広げていない）。python3 が必要な 2 suite を verify1 は tasks/手順書の受領記録で成功に数えているが、verify2 は指紋の規則で未検証に落としている（重大度の食い違いは verify2 を採る）。

### 次の手順
1. **C-1 を apply で修正**: `/tmp/h180-tmux` の `run-*.exit` / `run-*.log` から 7 run の実終了コードを `openspec/changes/upgrade-pi-host-1-8-0/evidence/tmux/<session>.exit` へ写す（時間が経つと消えるので最初にやる）。5.3・5.9・design D9-1 へパスか規則の更新を 1 行ずつ残す。
2. W-1 / W-2 / G-1 の記録の古さを同じ follow-up 改訂にまとめる（10.2・10.4 が「利用者の依頼まで作業ツリーに残す」と記録している未コミット差分 1 群に含める）。
3. S-1 / S-2 / S-3 は利用者の判断（design へ追記して残す / 取り除く）。S-3 は host 実体 2 コマンドの実測で決着する。
4. U-1 / U-2 は、python3 の明示許可のもとで `env -i … bash scripts/test-clean-env.sh install tmux-verify` を実行し、今回の指紋を先頭行に書いた `suite-run.log` を置き直すか、このセッションに実行許可を与える。
5. 1〜4 のあと、このスキルを**再検証モード**（`/skill:sprt-opsx-verify-deep upgrade-pi-host-1-8-0 openspec/changes/upgrade-pi-host-1-8-0/d-verify1.md`）で実行する。archive に進めるのは PASS / PASS WITH WARNINGS のときだけ。
