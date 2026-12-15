## Deep Verification Report: add-spirits-apply

- 検証対象: `c2b1fee4a3cefd957a76160b0e6e544d68f3472e..c2b1fee4a3cefd957a76160b0e6e544d68f3472e`（`origin/main` との merge-base。未コミット変更・未追跡ファイル: あり）
- テストコマンド: `HOME=/tmp/spirits-deep-lo6cFU bash scripts/test-clean-env.sh`。全体の初回実行は 180 秒で tmux スイートの途中まで。完了済みの Bun と install の結果を採用し、tmux は同じ隔離 HOME で `bash scripts/test-clean-env.sh tmux-verify`、check は `bash scripts/test-clean-env.sh check` で個別に完走した。
- strict 検証: `openspec validate add-spirits-apply --strict`（成功、終了 0、警告なし）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: `openspec/changes/add-spirits-apply/verify1.md`（独立検証後に参照）
- モード: 通常

### 判定
**FAIL / UNVERIFIED** — archive 不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 2,572 / 失敗 0（Bun 2,255、install 132、tmux 185。版の制約は U-1） |
| 規約検査 | 1 スイート成功 / 0 失敗（9 規約 ID、`architecture-conventions` と fixture は Bun に含む。重複 ratchet は 0。検出漏れは C-9 / S-3） |
| 未検証 | 1 件。Phase A 後 / 判定前の作業ツリー指紋はともに `3fcf47cced530e2837febfad09074e1c6d4cd64caf424183826030af3a0d4043`。`suite-run.log` は無く、ログ補完なし |
| 要件 | 意図どおり 3 / 全 10（区切り、CLI 所在解決、ステップ別ロール。要件全体で判定） |
| シナリオ | 挙動を確認 40 / 47、対応する検証が実質的 34 / 47（既存機構の結合は個別に区別） |
| spec 外の変更 | 挙動変化あり 1 群 / なし 0（生成済み OpenSpec 資産の移動・削除を一群とした） |
| 継ぎ目 | 追加 18 群（Decision あり 16 / なし 2）、対価が未実現 1 群。関連する import と型・登録を責務単位で束ねた |
| 重複 | 意味上の新規重複 3 群（step 判定、CLI 実行、要約見出し）。機械検査の完全一致は 0 |
| タスク | チェック済み 23 / 23。ただし 4.1・6.1・7.1 の挙動に未達、8.2・10.2 の検証内容に不足 |

### 要件・シナリオの照合

| 要件（差分 spec の順） | 挙動 / 実質的な検証 / 全 | 根拠 |
|---|---:|---|
| 入力文法 | 6 / 6 / 6 | `resolve.ts` の語分類、`register.ts` の選択と通知。`Fix_v2` が一覧に無い場合は他名へ切り替えない。完全一致の比較前に補完用の絞り込みがかかる別経路は C-7。 |
| CLI による change 解決 | 1 / 1 / 1 | `change-completion.ts` の CLI 往復と entry 既存の `resolveChangeRoot`、一覧失敗の通知と所在失敗の送出なし。 |
| 一グループ一塊 | 4 / 3 / 6 | 見出し、手でチェックした次群のスキップ、既知の別 `sourcePath` の排除は確認。追跡応答の欠損、未完了で終わった回の CLI 未読、古い申告の消失は C-3 / C-4。 |
| 区切り | 2 / 2 / 2 | `run.ts:359` → `register.ts:655,664` → `clear.ts:76,123`。新規の境界数テスト、公式ホストの二塊の観測、既存 `managed-commands-clear.test.ts:228,268` の除去・圧縮横断テスト。それぞれの部品は確認したが、同じ apply run 内で圧縮が起きた観測ではない（C-10）。 |
| 同梱スキル起動 | 3 / 3 / 4 | 起動内容、無効時、利用者版を拒否するテスト。スキル本文の確認に加え、実測に検証→チェックの順はあるが、同一塊で未検証の項目を残した観測は無い（C-10）。 |
| システムプロンプトの節 | 2 / 2 / 3 | 固定分の順序と欠落時の継続は実際の文書から検査。送出未確認・別 change での誤注入は C-1 / C-2。 |
| 終了時の要約 | 3 / 3 / 4 | 解析器、ファイル入力と完了差分、複数 `agent_end` の集約は確認。先の待機応答のチェック差分が次の行に再び出るほか、異常終了時の編集・応答は消える（C-5）。 |
| 進行ログ | 5 / 4 / 5 | 先行 `instructions` 行、置換、既存行と壊れた末尾の保持、通常ファイルでないときの停止。再開試験は進捗が既にある再起動を通さず、指示の復元と次塊選択を個別に確認。記録失敗と以後の進行の文意は S-1。 |
| 進行と待機 | 8 / 4 / 10 | 通常の二塊、ログ後の送出、待機状態、再投入、明示 clear、セッション境界、中断停止を追跡。未確認送出と routing の受理不一致は C-1 / C-2。`/spirits-intent-apply` は登録コマンドで step 入力を通らず解除されないが、待機の実体を伴う試験はない。 |
| ステップ別ロール | 6 / 6 / 6 | `STEP_DEFINITIONS` と `openspecPromptSources()` の先頭維持、既存 routing、`spirits-apply-run.test.ts:224` のロール・thinking 計算。delta は元の4シナリオを維持し、表を同じ要件内へ移すため archive 時の欠落なし。 |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `commands/apply/` と 5 モジュール | 境界 | `packages/spirits/src/commands/apply/run.ts:56` | 1 | ARCH-LAYER-UNKNOWN / ARCH-SPIRITS-LAYER | C-9 / S-3 |
| N-2 | `resolve` とコマンドの間の引数・選択の型 | 抽象型 | `packages/spirits/src/commands/apply/resolve.ts:29`、`packages/spirits/src/commands/register.ts:25` | 1・8 | ARCH-RESOLVE | なし |
| N-3 | 共通 `readChangeList` と返却型の公開 | 境界 | `packages/spirits/src/commands/change-completion.ts:218`、`packages/spirits/src/commands/apply/resolve.ts:23` | 8 | ARCH-DUP | C-7 |
| N-4 | タスクレイアウト、CLI 応答、state 型 | 抽象型 | `packages/spirits/src/commands/apply/chunk.ts:19,38,50,58,70` | 1・5・9 | ARCH-RESOLVE | C-3 |
| N-5 | ログ形式・申告・要約の型と run の参照 | 抽象型 | `packages/spirits/src/commands/apply/log.ts:30,42,50,71`、`packages/spirits/src/commands/apply/run.ts:70` | 4・6 | ARCH-RESOLVE | C-4 / C-5 |
| N-6 | `regular-file` の append と log/run からの依存 | 境界 | `packages/spirits/src/shared/regular-file.ts:61`、`packages/spirits/src/commands/apply/log.ts:27`、`packages/spirits/src/commands/apply/run.ts:54` | 4 | ARCH-SPIRITS-LAYER | なし |
| N-7 | entry → orchestrator（依存・要求・結果・状態型） | 抽象型 | `packages/spirits/src/commands/apply/run.ts:88,91,119,127,130,137`、`packages/spirits/src/index.ts:315` | 1・2・5・8 | ARCH-SPIRITS-LAYER | W-2 |
| N-8 | `ManagedCommandsDeps.apply`、コマンド登録と clear の連絡 | 境界 | `packages/spirits/src/commands/register.ts:181,556,612` | 1・7・8 | ARCH-RESOLVE | C-6 |
| N-9 | ホストの `sendUserMessage`・`getCommands`・clear entry | 拡張点 | `packages/spirits/src/commands/apply/run.ts:357,445` | 2・4 | ARCH-PI-BOUNDARY | C-1 / C-6 |
| N-10 | run のイベント購読（起動・結果・応答・境界）と `run-answer` | 拡張点 | `packages/spirits/src/commands/apply/run.ts:55,180–228` | 2・5・6 | ARCH-PI-BOUNDARY / ARCH-SPIRITS-LAYER | C-1 / C-3 / C-5 |
| N-11 | input / セッション購読 | 拡張点 | `packages/spirits/src/commands/apply/run.ts:253–270` | 3・7 | ARCH-PI-BOUNDARY | C-2 |
| N-12 | entry → `prompt`、run → prompt の状態型、`before_agent_start` の節 | 境界 | `packages/spirits/src/commands/apply/prompt.ts:41,57,74`、`packages/spirits/src/commands/apply/run.ts:79`、`packages/spirits/src/index.ts:342` | 1・3 | ARCH-SPIRITS-LAYER / ARCH-CYCLE | C-1 / C-2 |
| N-13 | `opsx-apply` への starter 追加と同梱スキル登録・ディレクトリ | 拡張点 | `packages/spirits/src/constants.ts:599`、`packages/spirits/src/harness/bundled-skills/definition.ts:17,51` | 2 | ARCH-RESOLVE | なし |
| N-14 | 既存 `openspec` との `instructions apply --json` 接点と cwd 注入 | 境界 | `packages/spirits/src/commands/apply/run.ts:275`、`packages/spirits/src/index.ts:318` | 5・8 | ARCH-DUP | C-3 / W-2 |
| N-15 | 新規モジュールの定数・公開ホスト型・`node:path` / `node:fs` 依存 | 境界 | `packages/spirits/src/commands/apply/{chunk,resolve,log,prompt,run}.ts` 各 import 節 | 1〜8（各責務内） | ARCH-SPIRITS-LAYER / ARCH-RESOLVE / ARCH-PI-BOUNDARY | C-11 |
| N-16 | 無参照の公開 `ApplyStateReader` / `ApplyTarget` | 抽象型 | `packages/spirits/src/commands/apply/prompt.ts:35`、`packages/spirits/src/commands/apply/resolve.ts:54` | なし | なし | S-4 |
| N-17 | fake host の送出記録と新規テストからの依存 | 境界 | `packages/spirits/test/routing/fake-pi.ts:150`、`packages/spirits/test/spirits-apply-run.test.ts:25` | 1・2、tasks 6.2 | ARCH-SRC-DEV | C-1 / C-10 |
| N-18 | `.agents/skills` 探索入口の追加、従来の project prompt 探索資産の削除 | 境界 | `.agents/skills/.openspec-target:1`、`.pi/prompts/opsx-apply.md:1`（基点） | なし | なし | C-8 |

### 指摘

#### CRITICAL

- **[C-1] 起動しなかった塊が別 run に節を渡し、待ちが残る**
  - 場所: `packages/spirits/src/commands/apply/run.ts:180–199,228–236,470`、`packages/spirits/src/commands/apply/prompt.ts:75–87`、`packages/spirits/test/spirits-apply-run.test.ts:278`。
  - 根拠: 読み取り専用フェイクで、送出後に無関係な user prompt → settle を流すと、節キー `spirits_apply` が入り、settle 後も `occupied() === true`。`held` だけ消し `session` は残すため、さらに次の会話は `running` のまま待機継続扱いにされる。既存テストは最初の別 run にログが無いことしか確かめず、次に同じ塊として進むことを期待している。起動確認も、展開済みの呼出行ではなく change 名の部分文字列と先頭タスク行だけを探す。
  - 満たされていない条件: 対象 change と塊に対応する起動を確認できない run は、節・記録・待機を引き継がない。
  - 修正先: 実装。
  - 推奨: pending の起動確認を節の許可にも使い、展開された起動行と当該塊のタスク行を照合できなかった送出は orchestration ごと解く。既存の無起動テストで節なし・busy 解除まで確かめる（規則 2、Decision 2・3）。

- **[C-2] 待機解除が routing の受理と一致しない**
  - 場所: `packages/spirits/src/commands/apply/run.ts:266–269,494–509`、`packages/spirits/src/routing/phase.ts:387–412`、`packages/spirits/src/verify/register.ts:788–815`。
  - 根拠: routing は実在する starter を見て、steer/follow-up は開始として読まない。apply は単語の一致だけで待機を捨てるため、未ロードの `/opsx-apply` を入力した場合も待機が消える。逆に、利用者が `sprt-opsx-apply` を明示起動して別 change を指定しても自分の送出と区別しないため、待機中の元 change の節が付く。テストは最初に一致した `input` で既に状態を解いた後に残りの starter を発火するため、入口ごとの判定を確かめていない。
  - 満たされていない条件: routing が受理した自前以外の開始だけを別入口とし、自前とは実際に送った塊の起動だけを指す。
  - 修正先: 実装。
  - 推奨: entry に既にある `routing.phase.stepStartedByInput()` の観測を使用し、自前 pending の起動だけを除いて、受理された開始で解除する（規則 2、Decision 3・7）。

- **[C-3] チェックの判定が CLI を通らない回と、欠損した CLI 応答を完了にする経路がある**
  - 場所: `packages/spirits/src/commands/apply/run.ts:275–331`、`packages/spirits/src/commands/apply/chunk.ts:113–140,193–205`。
  - 根拠: `finishChunk` は Markdown の `line.open` に未チェックがあると `advance()` 前に戻るため、待機を決める回で CLI を一度も読み直さない。チェック差分もローカル Markdown の全ラベルから取る。さらに純関数で、選択済み `sourcePath` を持つ未完了エントリから `line` だけ欠けた応答は `done`、`sourcePath` なしの未完了は `chunk` になることを観測した。行番号が偶然別のラベルを指すケースも誤った塊を選ぶ。
  - 満たされていない条件: 各終端の完了・待機・差分は、選択した `tasks.md` からの有効な CLI 追跡タスクと見出しの対応だけで確定し、読めない追跡応答を完了としない。
  - 修正先: 実装。
  - 推奨: 終端ごとに選択済み `sourcePath`・行番号・ラベルを確かめた一つの CLI 状態を作り、記録の差分と待機/次塊の分岐をともにその状態から行う。欠損した応答を空として扱わない（規則 2、Decision 5）。

- **[C-4] 古い申告がログから消える**
  - 場所: `packages/spirits/src/commands/apply/run.ts:297–307`、`openspec/changes/add-spirits-apply/specs/spirits-apply/spec.md:70–73`、`packages/spirits/test/spirits-apply-chunk.test.ts:110`。
  - 根拠: `blocked` の保存前にチェック済みラベルを除くため、全チェック済みで `5.5 停止 依存 6.3` が残る場合、進行は正しいがログには残らない。テストは解析やログを呼ばず `done` だけを検査する。
  - 満たされていない条件: 古い申告はログへ写すが、進行を止めない。
  - 修正先: 実装。
  - 推奨: 解析した申告はフィルタせずログへ写し、待機通知を組み立てるときだけ未チェックの申告を選ぶ（規則 2、Decision 5）。

- **[C-5] 待機の継続差分が古く、異常終了で収集済みの編集・応答が落ちる**
  - 場所: `packages/spirits/src/commands/apply/run.ts:194–198,228–247,288–331`、`packages/spirits/test/spirits-apply-run.test.ts:296–383`。
  - 根拠: グループの 1.1 を記録して 1.2 で待機した後、継続 run が 1.2 を終えても `current.layout` は起動時のため、次の行で 1.1 も改めて完了したことになる。中断・エラーでは `held` を消して `finishChunk` に入らないので、その回に成功した編集と回答は次の行にも載らない。既存の継続テストは行の数だけ、中断テストはログなしを期待する。二つの `agent_end` テストは同じ run を演出し、待機を挟んだ差分ではない。
  - 満たされていない条件: 記録済みの完了は継続 run で二重計上せず、終端までに採取済みの編集・回答を失わず、異常終了の回は記録しても次へ送出しない。
  - 修正先: 実装。
  - 推奨: 正常・異常の終端で同じ既存の記録処理を使い、記録が成立した時点の状態を次の継続の差分基準にする。送出の可否だけを settle の成否で分ける（規則 1、A-7〜A-9）。

- **[C-6] 別の run が動いている状態でコマンドが会話境界を書ける**
  - 場所: `packages/spirits/src/commands/register.ts:627–646`、`packages/spirits/src/commands/apply/run.ts:357–376,391–397`、`openspec/changes/add-spirits-apply/design.md:111`。
  - 根拠: ガードは apply 自身の state だけで、別 run の idle を確認しない。登録コマンドは run 中にも処理されるホスト契約で、境界は `sendUserMessage` より前に書く。インストール済みホスト SDK の `extensions/types.d.ts:256,1312` では `ctx.isIdle()` と `sendUserMessage` の void API、`agent-session.js:1706,2880` では登録コマンド先行と送出エラーの非同期通知を確認。フェイクは送出を直接 reject するので、製品が境界を書いてから送出が失敗する場合を塞がない。固定版での並行シナリオ再測定は U-1。
  - 満たされていない条件: 手動の apply は現在の run が idle のときだけ受理し、拒否時に対象解決も境界記入も行わない。
  - 修正先: 実装。
  - 推奨: コマンドの既存の前置ガードで `ctx.isIdle()` を確認し、非 idle を送出の副作用より前に断る（規則 2、design Risks）。

- **[C-7] apply の対象一覧にも補完だけの名前フィルタが効く**
  - 場所: `packages/spirits/src/commands/apply/resolve.ts:69–76`、`packages/spirits/src/commands/change-completion.ts:230–250`、`openspec/changes/add-spirits-apply/proposal.md:9`。
  - 根拠: `chooseChange` 自体は完全一致だが、その入力は `CHANGE_COMPLETION_NAME` で絞った後の一覧。CLI が返した名前でも補完用フィルタから外れた名前は照合・選択の前に消える。`Fix_v2` が一覧にないケースだけでは、この経路を検証できない。
  - 満たされていない条件: apply は CLI が返した未アーカイブ一覧に対して完全一致し、補完専用の表示制限を apply の実在判定に使わない。
  - 修正先: 実装。
  - 推奨: 既存の一覧読み取りは共用したまま、補完専用の安全フィルタを補完側に置く。apply の UI 表示では生の内部値と表示文字列を分ける（規則 1、A-2、Decision 8）。

- **[C-8] 対象外の生成資産の移行が同じ worktree 差分に混在**
  - 場所: `.pi/prompts/opsx-apply.md:1` と `.pi/skills/openspec-apply-change/SKILL.md:1`（基点では存在）、`.agents/skills/.openspec-target:1`、`.agents/skills/openspec-apply-change/SKILL.md:1`。
  - 根拠: `.pi/prompts/opsx-*.md` 12 件・`.pi/skills/openspec-*/SKILL.md` 12 件が消え、`.agents/skills` 側に別の本文と入口がある。従来の project prompt が無くなり、bundled prompt の供給が無いときの `/opsx-apply` の可用性を変える。この移行を A-2〜A-9 に結び付けられず、「既存の `/opsx-apply` と OpenSpec の apply スキルはそのまま」と反する。`openspec/config.yaml:53` の `skillsScope` は関連する管理設定だが B-4 の集計外。
  - 満たされていない条件: add-spirits-apply の対象差分は既存 apply 配布資産を移行・削除しない。
  - 修正先: 実装対象の切り分け。
  - 推奨: この一群を add-spirits-apply の提出対象から分離する。他セッションのファイルを復元・削除せず、別変更として扱う（規則 1、intent「やらないこと」）。

- **[C-9] 新規ソースディレクトリが所属表の更新を伴わず検査を通る**
  - 場所: `packages/spirits/src/commands/apply/run.ts:29`、`docs/architecture/convention-registry.md:5,91–96`、`openspec/changes/add-spirits-apply/design.md:32–38`。
  - 根拠: `ARCH-LAYER-UNKNOWN` は新規 src ディレクトリも所属表レビューに載せると明記するが、既存 `commands/` の前方一致だけで `commands/apply/` 以下の新規 TS が全件合格した。層の向きそのものは許可内で、正本・検査の差分による弱体化はない。新しいディレクトリを明記する条件を既存の検査が見ない（S-3）。
  - 満たされていない条件: 正本に新しいパスを登録しない change は、新たな TS ソースディレクトリを作らない。
  - 修正先: 実装。
  - 推奨: 新規モジュールは登録済み `commands/` 直下に置き、Decision 1 とツリーの記述を同じ配置へ合わせる。正本・許可表は緩めない（規則 2）。

- **[C-10] 完了済み 8.2・10.2 に必要な観測が不足**
  - 場所: `openspec/changes/add-spirits-apply/tasks.md:42,53`、`packages/spirits/test/spirits-apply-prompt.test.ts:100–110`、`openspec/changes/add-spirits-apply/evidence/tmux/2026-12-14-sprt-opsx-apply.md:15,25–28`。
  - 根拠: 8.2 のテストは独立した FakePi で同じ `before_agent_start` を二度呼ぶだけで、同一 run の compaction やその前後の conversation を一度も作らない。旧 clear テストは境界側だけを検証する。10.2 の pinned Pi 実測は二塊を各 1 タスクずつ完遂し、節の供給・検証後のチェック・四見出しを確認できるが、一部が未検証のまま残り、所定の申告行が実際に出た回がない。両方の `check clean` は回収の証拠であり、その不足を埋めない。
  - 満たされていない条件: 8.2 では同一塊の圧縮後のリクエストを検証し、10.2 では検証できた項目とできなかった項目、未完了の申告を固定ホストで観測する。
  - 修正先: 実装・検証。
  - 推奨: 既存の 8.2 テストを実際の境界と圧縮後のリクエストを観測するケースに差し替え、10.2 は同じ隔離観測手順で未検証のタスクが残る塊を追加観測する。モデル指示の挙動を自動テストで代替しない（規則 2、tasks 8.2 / 10.2）。

- **[C-11] プロンプトに入れる文書の読み取りが change の内側を保証しない**
  - 場所: `packages/spirits/src/commands/apply/prompt.ts:95–133,149`。
  - 根拠: `readDocument` が普通の `readFile` でリンクも追う。モデルリクエストへ載せる文書の読み取りは、同じ機能の tasks や進行ログとは違い、対象 change のファイルに限定されない。
  - 満たされていない条件: モデルに渡す本文は選択した change 内の文書だけであり、範囲外の参照は読めない部分として除外する。
  - 修正先: 実装。
  - 推奨: 固定文書を既存の通常ファイル読み取り規則に合わせ、change 外を指す文書参照は節から省く（規則 3）。

#### WARNING

- **[W-1] entry の登録順のコメントがコードと逆**
  - 場所: `packages/spirits/src/index.ts:340–346`。
  - 根拠: 「command surface の後」と書くが `registerApplyPrompt` が `registerManagedCommands` の前にある。同期登録のため、それ自体は run の誤動作を示さない。
  - 修正先: 文書のみ。推奨: 実際の購読順（run の起動確認が先、節登録が後）だけを説明する（規則 4）。

- **[W-2] entry で CLI 実行条件を二重に管理し、通知の注入に複数実装がない**
  - 場所: `packages/spirits/src/index.ts:257–272,318–337`。
  - 根拠: 同じ cwd・killed/code の `pi.exec` 判定を 2 箇所で持つ。一方だけで cwd や失敗の扱いを変えると list/status の所在と instructions が食い違う。通知コールバックは生成元が 1 つで、完了通知が全て warning になる（公式ホスト実測でも確認）。
  - 修正先: 実装。推奨: 機能ごとの返却型を残しつつ、同じ entry 内の実行条件を二重に持たないよう整理する（規則 4）。

- **[W-3] モデルの要約見出しを別々に定義している**
  - 場所: `packages/spirits/src/constants.ts:2017`、`packages/spirits/src/commands/apply/log.ts:174–196`、`packages/spirits/src/commands/apply/run.ts:523–535`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-apply/SKILL.md:35–45`。
  - 根拠: スキル・読み取り・表示で同じ4つの見出しを複製。書式変更を片側だけに加えると空要約になり得る。現行の語は一致。
  - 修正先: 実装。推奨: 読み取りと表示は同じ型付き見出し表を使う（規則 4）。

- **[W-4] 要約の表示でグループ番号が二重**
  - 場所: `packages/spirits/src/commands/apply/prompt.ts:139–141`。
  - 根拠: `groupHeading` に既に番号が入り、公式ホストの観測でも「前の塊 1 1. …」になった。選択や完了には影響しない。
  - 修正先: 実装。推奨: 番号付きの見出しがあればそれだけ表示し、見出しがない行でのみ番号を補う（規則 4）。

#### SPEC

- **[S-1] 通常ファイルでないログに対する停止条件が二通り**
  - 場所: `openspec/changes/add-spirits-apply/specs/spirits-apply/spec.md:155,171–174`。
  - 根拠: 本文は「その他の実行は続ける」と同じ要件内の「その後の塊を送出しない」を併記している。Decision 4 とシナリオでは記録が次塊の条件。
  - 修正先: spec。推奨: ログが書けない場合は apply の次塊を送らず、通常の手動操作は妨げないと明記する（規則 2）。
  - 判断: 決定。

- **[S-2] 二重投入を断ると既存の待機を解くか残すかが矛盾**
  - 場所: `openspec/changes/add-spirits-apply/specs/spirits-apply/spec.md:182,213–216`、`openspec/changes/add-spirits-apply/proposal.md:17`。
  - 根拠: 解除の列挙に再投入拒否がある一方、続く文とシナリオは既存状態不変。通常の再投入をどちらと実装しても本文の片方に反する。
  - 修正先: spec。推奨: 再投入拒否を解除条件から取り除き、対象解決前に断る独立条件とする。proposal の同じ列挙も揃える（規則 2、Decision 7）。
  - 判断: 決定。

- **[S-3] 所属表検査が新規 TS ディレクトリに対する登録要否を検査しない**
  - 場所: `packages/spirits/test/architecture-conventions.test.ts:25`、`docs/architecture/convention-registry.md:91–96`。
  - 根拠: C-9 のとおり、検査は親 prefix に収まることを確かめるが、基点に無いディレクトリのレビュー条件は確かめない。
  - 修正先: 規約検査。推奨: 正本は変えず、既存の所属検査に新規 TS ディレクトリの明示登録条件を反映する（規則 2）。
  - 判断: 決定。

- **[S-4] 使用されない型が新規に公開されている**
  - 場所: `packages/spirits/src/commands/apply/prompt.ts:35`、`packages/spirits/src/commands/apply/resolve.ts:54`。
  - 根拠: `ApplyStateReader` / `ApplyTarget` は宣言以外の参照が無い。実際に呼ぶのは `ApplyPromptOptions.state` と `ChangeChoice` で、独立した抽象型を保持する Decision は無い。
  - 修正先: 実装。推奨: 使われていない二つの公開型を新設しない（規則 4）。
  - 判断: 決定。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。別セッションの作業とみられる生成資産は、由来の推測だけで除外せず C-8 の範囲分離として記録した。

### 未検証の項目
- **[U-1] 固定 1.8.0 の開発依存での型・ホスト統合検査**
  - 理由: `packages/spirits/package.json:15–16` は両ホストパッケージを 1.8.0 に固定しているが、検証時に実際に解決した `packages/spirits/node_modules/@earendil-works/{pi-coding-agent,pi-tui}/package.json` はともに 1.6.0。managed 実行ファイルの配布版 1.8.0 と、型検査・Bun テストが参照する npm パッケージは別。依存ツリーを書き換えない読み取り専用の条件上、正しい開発依存で再実行していない。`architecture-conventions.test.ts:46` のテスト名に pinned とあるが、アサーションは版ではなく解決先の層とパスを見る。
  - 決着に必要なもの: ロックファイルで指定された 1.8.0 を解決する隔離チェックアウトで check、Bun テスト、規約検査を実行するか、同じ指紋の `suite-run.log` に当該版と結果を記録する。公式ホストでの既存二塊実測は、正常経路の証拠としてのみ採用した。

### 意図からの照合
- `intent.md` の4項目は **36 行 / 上限60行**。超過なし。
- 辿れる: コマンド・一覧の共用は A-2、CLI と塊は A-3、境界は A-4、同梱登録・starter と既存 role 設定は A-5、本文節は A-6、要約・ログと追記資源は A-7/A-8、run の進行・待機とそのテストは A-9。README・設計ツリーはこれらの利用説明。依存パッケージ変更・上流ホストソース変更・追加 role 設定・自動 verify/archive/git は見つからない。
- 範囲外: 従来の `.pi` apply 入口・スキルを移す生成物差分は「やらないこと」と衝突（C-8）。追加保証を要求する次の候補は無し。

### verify1 との突き合わせ
- verify1 の SUGGESTION 1 は C-3 として採用。`sourcePath` 欠落は単に保守的に止まるとは限らず、`line` 欠落と同じく不確かな完了に関わる。
- SUGGESTION 2 は W-1 として採用。3 は W-2 / W-4 に分けて採用し、誤進行の根拠には数えない。
- SUGGESTION 4 は C-2 として採用。すべての starter がロード済みとは限らず、明示的な同名スキル入力と steer/follow-up でも受理が異なる。
- SUGGESTION 5 は C-8 として採用。生成移行の由来を断定せず、従来の呼出入口が変わる差分として分離を求める。
- 入力・イベント・ログの存在は実装箇所の証拠だが、未確認時の state の生存、ログへの申告残存、待機中の差分を証明しない。verify1 の「46 件直接」は実アサーションをたどると成り立たず、実機で未完了申告を観測したという評価も実測本文と一致しない。対象版を確認できない npm 環境も区別して、archive 可の判定は採らない。

### 次の手順
- 以下の項目だけを apply で修正し、固定版の依存を使う環境で再検証する。全てが解消されるまで archive しない。

### 修正指示

~~~text
/skill:openspec-apply-change add-spirits-apply
深い検証の指摘のうち下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 決めた事項
- [S-1] `openspec/changes/add-spirits-apply/specs/spirits-apply/spec.md:155`：記録不可なら後続塊を送らず、手動操作は妨げないと書く（規則 2）。
- [S-2] `openspec/changes/add-spirits-apply/specs/spirits-apply/spec.md:182`：再投入の前置拒否と待機解除を区別し、proposal も揃える（規則 2）。
- [S-3] `packages/spirits/test/architecture-conventions.test.ts:25`：既存の所属検査で新規 TS ディレクトリの明示登録条件も検査し、正本は変えない（規則 2）。
- [S-4] `packages/spirits/src/commands/apply/prompt.ts:35`・`packages/spirits/src/commands/apply/resolve.ts:54`：未参照の公開型を新設しない（規則 4）。

## 実装を直す
- [C-1] `packages/spirits/src/commands/apply/run.ts:180`：起動行と当該塊を確認した run にだけ節を渡し、未確認送出は状態ごと解く。無起動の既存テストで節なし・busy 解除を確かめる（規則 2）。
- [C-2] `packages/spirits/src/commands/apply/run.ts:266`：自前 pending の起動を除き、既存 routing が開始を受理したときだけ解除する（規則 2）。
- [C-3] `packages/spirits/src/commands/apply/run.ts:275`・`packages/spirits/src/commands/apply/chunk.ts:113`：終端ごとに CLI の追跡状態を検証し、選択済み sourcePath と行/ラベルに対応した状態だけで記録・待機・送出を決める。不明な応答を空にしない（規則 2）。
- [C-4] `packages/spirits/src/commands/apply/run.ts:306`：解析した申告はログに写し、未チェックによる絞り込みは待機通知だけに使う（規則 2）。
- [C-5] `packages/spirits/src/commands/apply/run.ts:228–247,288–331`：異常終了でも取得済みの分を記録し、成立した直近の記録を次の差分基準とする。異常終了から次塊は送らない（規則 1）。
- [C-6] `packages/spirits/src/commands/register.ts:627`：非 idle の開始は対象解決と会話境界の記入の前に断る（規則 2）。
- [C-7] `packages/spirits/src/commands/change-completion.ts:241`：一覧読み取りは共用し、絞り込みは補完側に限る。apply 側の表示と内部の名前は分ける（規則 1）。
- [C-8] `.pi/prompts/opsx-apply.md:1`（基点）：生成資産の移行をこの変更の提出対象から分離する。他セッションの変更は触らない（規則 1）。
- [C-9] `packages/spirits/src/commands/apply/`：新規 TS モジュールを登録済み commands 直下に置き、設計と構成図に反映する（規則 2）。
- [C-10] `openspec/changes/add-spirits-apply/tasks.md:42,53`：8.2 の既存テストを同一塊の圧縮後リクエストの検査に差し替え、10.2 の固定ホスト実測で未検証タスクを残して実際の申告行を確認する（規則 2）。
- [C-11] `packages/spirits/src/commands/apply/prompt.ts:149`：節に含める文書読み取りを change 内の通常ファイルに限定する（規則 3）。

## 文書を直す
- [W-1] `packages/spirits/src/index.ts:340`：登録順のコメントを実態と揃える。

## 直さないもの
- W-2、W-3、W-4。

## 完了したら
- `openspec validate add-spirits-apply --strict` と、固定 1.8.0 の開発依存を使う `bash scripts/test-clean-env.sh` を実行し、各項目のファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~