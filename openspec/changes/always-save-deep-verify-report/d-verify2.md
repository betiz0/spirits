## Deep Verification Report: always-save-deep-verify-report（2 回目）

- 検証対象: `7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`..`7a2ada32cf8ada1bbba650d6dbc3a8d401454a7e`（基点 = HEAD、未コミット変更: あり。追跡ファイル 20 件 +2010/-215、追跡外 `scripts/free-port.ts`・`scripts/serve-static.ts`）
- テストコマンド: `cd packages/spirits && bun test`（AGENTS.md。補助検査 `bun run check`、`openspec validate always-save-deep-verify-report --strict`）
- strict 検証: 成功（`変更 'always-save-deep-verify-report' は有効です`）
- 前回レポート: `d-verify1.md`（W-1〜W-5、S-1・S-2 は本検証までに解決済み。その再検査は done）
- 追加で要求された 3 点: フォールバック先の衝突 / 中断後の継続 / プロセス終了時の生存
- 実機証拠: `evidence/verify-report.json`（sha256 `3f4317d94330a37335df964f271474edb41cb5cc2e06846cd30bf6a1de055d0f`、153,466 B、判定キー 28 + `all-holds` すべて true）、`evidence/tmux/deepauto.json`（sha256 `d5e7bb64c3e2be6da2f930946e2b1243074966137db536c2102f94b850523eb9`、`runExit 0` / `checkExit 0` / `laterSaveFound true`）、`evidence/fallback-and-continuation.json`（sha256 `4f24fc77c6777f2a7ba9d178d01f08f034ad5080cc440b7e33eb1efe38ece3b8`、公式 host・stage 7 段）、`evidence/process-exit.json`（sha256 `30f494c01088414a73dba8ef45967edc3563e2e94dab15ab847aff6bbe2647a5`、公式 host・17 ケース）
- 単体レベルの probe（fake host。上の 2 つが公式 host を走らせる方に比べて安い）: `evidence/fallback-and-continuation-unit.txt`（sha256 `5858e40cd91d74f4925b51837d26c29eaaee389f1dc3a73336c376de14c543e0`）。検証中に `packages/spirits/test/tmp-dverify2-probe.test.ts` として走らせ、終了後に削除した（`git status` に残らないことを確認）。source だけ証拠として残すので test suite では走らない

### 判定

FAIL / BLOCKED / UNVERIFIED

（注）本レポートで「実測」と書くのは、このラウンドで挙動を確認したものだけ。d-verify1 で確認したシナリオはこのラウンドで個別に再走させていないので、その区別を表に出す。

CRITICAL は機械的な停止条件 2 件（tasks.md の 7.1・7.2 が未チェック。7.1 は本レポートの自己参照、7.2 はアーカイブ時の作業）だけで、挙動上の CRITICAL は 0 件。SPEC 2 件、WARNING 3 件、未検証 3 件。差分仕様の要求 18 件（`verification-report-saving` 16 + `sprt-opsx-verify-deep` 2）のうち 17 件は実測またはテストで裏付け済みで、食い違う 1 件は中断後に継続した経路（SPEC-1・SPEC-2・WARNING-1）。追加要求の 3 点はすべて実測で答えが出た。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 1881 / 失敗 0（136 ファイル、8344 expect） |
| `bun run check` | 0 件（biome + `tsc -p tsconfig.scripts.json` + `tsc --noEmit`） |
| 差分仕様の要求 | 18 件（`verification-report-saving` 16 + `sprt-opsx-verify-deep` 2）。17 件は実測またはテストで裏付け済み。1 件（「自動保存の本文は run が用意していた本文を使う」の中断条項）は実測が仕様と食い違う（SPEC-1） |
| 差分仕様のシナリオ | 93 件のうちこのラウンドで個別に再確認したのは 8 件（フォールバックの番号・混線・非上書き・系列外の名前、中断の保存・空応答・継続・RPC 中断）。残る 85 件は d-verify1 で確認済みで、このラウンドでは再走していない（未検証として宣言） |
| 追加 probe のテスト化 | 0 件。フォールバック先を 2 変更で共有する経路・部外の既存ファイルを置かれた経路・中断後の継続にテストは無い（既存は `test/verify-report-register.test.ts:957,1001,1050,1076,1103` の単一変更ケース 5 本まで） |
| シグナルケース | 17 件を公式 host で実測（仕様外の経路。WARNING-3） |
| 追加要求 3 点 | すべて実測（Q1 衝突せず / Q2 自動保存されない / Q3 シグナルごとに挙動が分かれる） |
| 継ぎ目 | 追加なし（`fileRunReport`・`writeDeepReport`・`reportFallbackRoot`・`VERIFY_REPORT_FALLBACK_DIR_NAME` はいずれも D15 とその tasks に記録済み） |
| 重複 | 0 件（フォールバック専用の writer を増やさず `createReportFile` を共有。テストの一時ディレクトリ作成は既存の型どおり） |
| spec 外の変更 | 0 件（`scripts/free-port.ts`・`scripts/serve-static.ts` と python 除去は task 6.3 の記録に帰属） |

### 追加要求 3 点の実測

#### Q1 `getAgentDir()/verify-reports/` に別の検証のレポートが混ざるか

混ざる。ただし衝突はしない。公式 host で `beta` と `alpha` の変更ディレクトリをそれぞれ書き込み不能（0500）にして深い検証を 2 回走かせた（`evidence/fallback-and-continuation.json` stage A・B・final）。

- `verify-reports/d-verify1.md` = beta の拒否された本文（63 B）、`verify-reports/d-verify2.md` = alpha の本文（65 B）。上書きなし・内容の混線なし。
- 連番は変更をまたいだ 1 つの系列で進む。既存の `d-verify1.md`（部外の内容）があるとき新しいレポートは `d-verify2.md` になり、系列外の名前（`notes.md`）は番号計算で無視された（fake host での再現、`fallback-and-continuation.json` の stage と同じ規則）。
- ファイル名に変更の識別子はない。どの変更のレポートかは本文の 1 行目と告知の文言にしか書かれない。告知は変更側の拒否理由とフォールバックのパスを 1 文で出す（実測: `spirits: the change could not hold the verification report (could not write the report: EACCES: …); it was saved to …/managed-pi/agent/verify-reports/d-verify1.md outside the change.`）。
- 保存手段は拒否されない。単体では「両方の書き先が拒否したあとでもモデルの明示保存が動く」ケースがある（`test/verify-report-register.test.ts` の `a save through the model still works after every auto-save destination failed`）。実機 stage G は中断した同じ検証へモデルが保存した例で、`alpha/d-verify2.md` に書けている。フォールバック後に product が読み戻す仕組みは無い（design の Open Questions が意図的な決めごととして記録している）。

**深刻度: WARNING（WARNING-2）**。保存自体は安全だが、フォールバック先のファイル名から変更が引けない。design の Open Questions は「変更を開き直して保存し直すほうが本文の出所を追える」と読み戻さないこと自体は決めている。ファイル名に変更の手がかりが無いこと（例: `d-verify1.md` が beta のものか alpha のものか、開くまで分かない）は要求にも design にも書かれていない。テストも無い（既存のフォールバック検査は単一変更の 5 本で `test/verify-report-register.test.ts:957,1001,1050,1076,1103`）。要求化するかはユーザー判断。

#### Q2 中断で途中版を保存した後、「続けて」で完成した回答は自動保存されるか

**されない。途中版が最終版として残り、完成版は disk に届かない。**

- stage C: 応答をストリームした深い検証を中断 → `alpha/d-verify1.md`（71 B、`- verdict: unknown (stopped)`）を「中断」付きの告知で保存。
- stage D: 別ワークフローを開始しない素の入力「続けて」→ 完結した応答が出たが、**ファイルは増えず、告知も督促も無い**（`alpha` の一覧は `d-verify1.md` のまま、`notices: []`、run は settle している: counts runs 4 / ends 4 / settles 3）。
- stage E/F: 応答ゼロの中断のあとに「続けて」で完成応答を出した場合も同じで、**disk には何も残らず告知も無い**。
- stage G: 同じ検証が開いているあいだにモデルが `spirits_verify_report_save` を呼ぶと `alpha/d-verify2.md` に完成版が書けた（`saved: …/openspec/changes/alpha/d-verify2.md`）。つまり救済経路は残っているが、モデルの明示保存に依存する。

原因は 2 つの条件が同時に効くこと。`window.autoSaved` が検証ごとに 1 度だけ（途中版の保存で消費済み）であること、自動保存の深い検証フラグが `agent_end` の時点でステップが開いているかを見るため、ステップが閉じた後の run では `candidate.deep` が false になること。stage D の run は settle しているのに（counts runs 4 / ends 4 / settles 3）ファイルも告知も増えない。stage F も同じ形で、runs 6 / ends 6 / settles 4 に対して追加は 0。

**深刻度: WARNING（WARNING-1）**。仕様と design にこのケースの記載が無い。requirement「自動保存は 1 度の検証で 1 度だけする」と D13 の組み合わせから従うが、ユーザーが求めた「常に disk に残す」の意図とは別方向に読める。

#### Q3 プロセスが終わるとき、どこまで残るか

公式 host の rpc セッションに 17 とおりの死なせ方をした（`evidence/process-exit.json`。死亡の瞬間は product 側のイベント数と disk の状態から選んだ）。

| 死の瞬間 | シグナル | ケース | レポート | 告知 | exit |
|---|---|---|---|---|---|
| 保存後（settle 済み） | SIGINT / SIGTERM / SIGHUP / SIGKILL | a1〜a4 | **残る**（`d-verify1.md` 78 B。重複なし・変更なし） | 死亡前に済 | 130 / 143 / 129 / 137 |
| `agent_end` 直後（run 未結末） | SIGTERM / SIGHUP | b3〜b6 | **残る**（4/4） | 中断告知 | 143 / 129 |
| `agent_end` 直後 | SIGINT（rpc モード）/ SIGKILL | b1・b2・b7・b8 | **失われる** | **なし** | 130 / 137 |
| run 開始直後・応答未記録 | SIGINT | c1 | 何も書かない（書く本文が無い） | なし | 130 |
| run 開始直後・応答が wire 済み | SIGHUP | c2 | 残る | 中断告知 | 129 |
| RPC `abort`（プロセスは生きる） | — | d1 | 残る | 中断告知 | 0 |
| `agent_end` 直後・本文 4 MB | SIGKILL / SIGHUP | e1・e2 | SIGKILL は失う。SIGHUP は **4,000,080 B が完全な形で残る** | e2 のみ中断告知 | 137 / 129 |

- SIGTERM と SIGHUP は host が `agent_settled(aborted)` まで到達するので自動保存が走る。SIGINT（rpc モード）と SIGKILL はその境界に到達せず、**ファイルも告知も何も残らない**。
- どちらのケースでも**途中まで書かれたファイルは無く**、`.spirits-verify-report-*.tmp` の残骸も観察されていない（一時ファイル + `link` なので、書けたファイルは完全な形で現れる）。
- プロセスの死による喪失について、spec・design・README は何も書いていない。design の Open Questions には「実測が `agent_end` も `agent_settled` も出さない host では中断 run の本文は残らない」という条件文があり、今回の SIGINT・SIGKILL はまさにその形になっている。ただし design が検出策として挙げた互換性ランナーの `interrupted-*` キーはプロセスを殺さないため、この経路を検出できない。

**深刻度: WARNING（WARNING-3）**。「何も黙らない」という変更の主張は、host が run の境界まで到達した場合に限って成立する。この事実は spec にも README にも出てこない。

### 仕様との突き合わせで残った 2 件

- **SPEC-1（要求「自動保存の本文は run が用意していた本文を使う」の中段と下段）**。中段「本文が存在しない run が中断で終わったとき、何も書かない」は per-run、下段「中断で終わった run の応答も disk に残す」は per-検証に読める。stage E/F のように応答ゼロの中断→継続で完成、という流れでは 2 つの run が両方に該当し、実装は中段で止まる。結果、本文が存在するのに disk に何も無く、告知も督促も無い（`evidence/fallback-and-continuation.json` F-continue、`notices: []`）。
- **SPEC-2（要求「深い検証のレポートは spirits が自動で保存する」の MUST NOT）**。「本文が存在するのに明示保存も成功していない深い検証の run を、何も残らず終わらせてはならない」を per-run で読むと、継続 run が本文を持って何も残しておらず MUST NOT に触れる。per-検証で読むと違反ではないが、その場合も「何も黙らない」の目的は果たされていない。解決には本文単位か検証単位かの決定を 1 文で書き、実装をどちらかに寄せる必要がある（本検証では修正しない）。

### d-verify1 からの差分

- W-1（自動保存の受理を義務から切り離す）: done。D13 どおり run の候補（`deep` と `attributable`）で受け、`evidence/process-exit.json` のイベント数とも矛盾しない。
- W-2（回帰テスト 3 本）: done。`test/verify-report-register.test.ts:1153`（settle せずに終わった run の後の応答を保存しない）、`:1173`（保存済みの後に境界がもう一度来ても督促も追記もしない）、`:1198`（`/reload` で復元した深い検証が自分の run の応答を保存する）。
- W-3（tasks.md のトレース注記）: done。1.2・1.4 にテストの行番号が書かれている。
- W-4（余計な export）: done。`lastAssistantText` は `src/verify/register.ts:218` の内部関数。
- W-5（連番 prefix の使い道）: done。`SaveWindow.series`（`src/verify/register.ts:136`）が `VERIFY_REPORT_AUTO_SAVE_PREFIX` を読み、深い検証の判定に使う。
- S-1: done。再読込で復元した深い検証は run の応答を自動保存する（`test/verify-report-register.test.ts`）。
- S-2: done。`design Decision 10` 参照は解消ずみ。
- F-2（明示保存が失敗した run）: done。D15 として実装・仕様化し、compat のキー 4 本（`failed-explicit-save-*`）が公式 host で true。

### 残っている未検証

- 対話モードで Ctrl-C を押したとき（キーとして扱う経路）と `kill -9` の組み合わせは実機で未測定。rpc モードの SIGINT が即死したことをもって対話でも同じとは結論しない。
- 同一 `getAgentDir()/verify-reports/` への同時書き込み（2 セッション同時）は未測定。既存名を置かない規則から衝突しないとは思うが、実測していない。
- タスク 7.2（アーカイブ時の本仕様への同期）は未実施。RENAMED/MODIFIED 差分が本仕様に残る。

### 指摘一覧

| # | 深刻度 | 指摘 | 証拠 |
|---|---|---|---|
| C-1 | CRITICAL（機械的） | tasks.md の 7.1・7.2 が未チェック。本レポートが 7.1 にあたり、7.2 はアーカイブ時の仕様同期 | `tasks.md` |
| S-1 | SPEC | 中断で応答が無い run の次に継続して本文が生まれた経路で、disk に何も残らず告知も督促も無い。per-run で読む MUST と矛盾し、per-検証で読むと仕様上の空白 | `evidence/fallback-and-continuation.json` stage E・F、`specs/verification-report-saving/spec.md:365` |
| S-2 | SPEC | 「本文が存在するのに何も残らず終わらせない」（`spec.md:337`）の単位が per-run か per-検証かで stage F の合否が変わる | 同上 |
| W-1 | WARNING | 中断で途中版を保存した後の継続は自動保存されない（`autoSaved` 消費済み + `agent_end` 時に step が閉じている）。完成版はモデルの明示保存だけが書ける | `evidence/fallback-and-continuation.json` stage C・D・G |
| W-2 | WARNING | フォールバック先は全変更共通の 1 系列で、ファイル名に変更の識別子がない（`d-verify1.md` が beta か alpha か開くまで分らない）。その経路のテストもない | `evidence/fallback-and-continuation.json` final、`evidence/fallback-and-continuation-unit.txt`、`design.md:170` |
| W-3 | WARNING | SIGINT と SIGKILL では host が中断境界に到達せず、レポートも告知も残らない。design の But-condition が予見した形だが、検出策（compat の `interrupted-*`）はプロセスを殺さないため効かず、spec・README の記載もない | `evidence/process-exit.json` b1・b2・b7・b8・c1・e1、`design.md:169` |
| U-1 | UNVERIFIED | 対話モードで Ctrl-C を押した経路（キー扱い）を実機で未測定 | — |
| U-2 | UNVERIFIED | 同一 `verify-reports/` への 2 セッション同時書き込みを未測定 | — |
| U-3 | UNVERIFIED | d-verify1 で確認した 85 シナリオをこのラウンドでは再走していない | `d-verify1.md` |

### tasks.md は更新していない

7.1 はこのレポートの提出そのもの、7.2 はアーカイブ時の作業なので、指示どおりチェックしない。
