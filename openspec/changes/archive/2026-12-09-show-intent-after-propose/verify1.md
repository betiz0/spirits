# 検証レポート: show-intent-after-propose

検証日時: 2026-12-09T00:57Z (ローカルルート `/home/betiz/projects/spirits`、ストア不使用、スキーマ `spec-driven`)
検証対象: proposal / specs (`opsx-intent`) / design / tasks の 4 アーティファクト (すべて `done`) と、ワーキングツリー上の未コミット実装 (git status: `src/constants.ts`, `src/index.ts`, `src/harness/intent/transcript.ts` 新規, `test/harness-intent-transcript.test.ts` 新規, `test/routing/fake-pi.ts`, `test/extension-degradation.test.ts`, `docs/spirits-design.md`, README 4 件)。`prompt.ts` とスキル本体は未変更で、proposal の A-7 (既存の意図の節とスキル手順を変えない) と一致。

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 13/13 タスク完了 (残数 0)、要件 5 件 (ADDED 4 + MODIFIED 1、REMOVED/RENAMED 0) |
| 正確性 | 5/5 要件を実装にマッピング、シナリオ 16/16 対処 (15 はテスト、1 はホスト契約) |
| 一貫性 | 準拠 (design Decision 1〜6 すべて遵守、コードパターンの逸脱なし) |

### 独立に再実行したゲート

| ゲート | 結果 | task 記録との一致 |
|---|---|---|
| `openspec validate show-intent-after-propose --strict` | exit 0、出力 1 行「変更 'show-intent-after-propose は有効です」 | 6.1 の記録と一致 |
| `bun run check` (biome + tsc scripts + tsc spirits) | exit 0、報告 0 件 | 6.3 の記録と一致 |
| `cd packages/spirits && bun test` (全件) | 1919 pass / 0 fail、8541 expect、137 files | 6.2 の記録 (1919/0) と完全一致 |
| `bun test test/harness-intent-transcript.test.ts test/extension-degradation.test.ts` | 43 pass / 0 fail | — |
| `bash scripts/test-clean-env.sh tmux-verify` | 123 pass / 1 fail (`timeout-stage1-notice`: expected 1500..4000, got 5227) | 6.2 の例外記録を裏付け (後述) |

### 完全性

- `taskTrackingConfigured: true`、`progress`: 13/13 完了、残数 0。チェックボックス 13件 [x] / 未チェック 0件。
- タスク 6.2 の例外 (test-clean-env.sh が全スイート通過で終わらない) について独立に確認:
  - 現在ツリーの tmux-verify スイートは 123 pass / 1 fail。唯一の失敗は `timeout-stage1-notice` (通知到着 5227ms、境界 1500..4000ms)。
  - pristine HEAD (10b53d05d) の別 worktree (`git worktree add --detach`、node_modules symlink、実行後 `git worktree remove --force` で撤去) で同一スイートを実行し、同じ 1 件の失敗を再現 (5225ms)。本変更とは無関係であることが実測で確認できた。
  - 環境: `XDG_RUNTIME_DIR` 空、`/run/user` 不在、`systemctl` 無し。`scripts/tmux-verify.sh:38,561` の scope 待ちループ (3s) が満走して待ち時計が遅れる既知の模式と一致。本変更は `scripts/` を変更していない。
  - タスク自身の記載どおり「subreaper の居る環境で再実行して完成させる」が残課題 (提案 2 参照)。
- タスク 5.1/5.2 の実機観測 (tmux セッション `intent2-8a54e67c`、session record の `spirits_intent_transcript` 件数 1 → 2、entry の path/content 実物、bundle 文字列数で新 bundle の使用を証明) は記録作为受容忍。隔離 HOME・ローカル provider・tmux を要するため本検証では再実行していない (限界は末尾に記載)。
- 仕様範囲: `specs/opsx-intent/spec.md` は ADDED 4 要件 (意図表示の発火条件 / 対象の解決 / 頻度 / best-effort) + MODIFIED 1 要件 (節を足さない条件)。REMOVED / RENAMED は無い。
- MODIFIED 要件は本仕様 `openspec/specs/opsx-intent/spec.md:129-147` と照合: MUST NOT 文は同一、MUST 文は「節と作成の手順」への範囲限定、表示独立性の新しい MUST 文を追加、シナリオ 3 件すべて保持 (1 件目の THEN が範囲限定に合わせて調整)。欠落なし。

### 正確性 (要件 → 実装)

ADDED / MODIFIED 計 5 要件、すべて実装の証拠を確認:

1. **意図表示の発火条件** → `src/harness/intent/transcript.ts:109-127` (`agent_before_settle` ハンドラ: `ctx.mode === EXTENSION_MODE_TUI` ゲート → propose ステップ判定 → 未表示判定 → 対象解決 → 読み込み → `pi.appendEntry`)、`:82` (`registerEntryRenderer` を購読より前に登録)。非 TUI では append せず `entry_appended` も生じない (design Decision 4 の mode gate)。同梱スキルの有効さを読まない (ファイル全体にスキル/環境変数参照なし)。
2. **意図表示の対象の解決** → `transcript.ts:138-152` (`intentPathOf`: トップレベル限定 `parentToolCallId`、read/write/edit のみ、basename `intent.md` + ディレクトリ成分 1 つ以上、区切り文字正規化、相対パスは `ctx.cwd` に対して解決)、`:182-210` (`resolveTarget`: 主の観測が勝つ、補助は `pi.exec("openspec", ["status", "--change", <引数>, "--json"], { cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS })`、不在・非 0・timeout (`killed`)・changeRoot 無し・壊れた JSON はすべて「対象なし」)。入力の書き換えなし (input ハンドラは常に `undefined` を返す)。注入は本物の `parseCommandInput` (routing/phase.ts:233) と `parseChangeRoot` (verify/change-root.ts:107) で、テストも実関数を直接使用。
3. **意図表示の頻度** → `transcript.ts:157-172` (`alreadyShown`: session 記録の最新 `spirits_step` レコードより後ろに展示エントリがあるか、`ctx.sessionManager.getBranch()` 由来) + `:89-100` (propose 開始 input でのみ `observed`/`namedChange` をリセット。steer/follow-up は `streamingBehavior` で早期 return)。
4. **意図表示の best-effort** → 解決・CLI・読み込み・renderer すべてが失敗時に「何も出さず run を失敗させない」(`transcript.ts:118-122` の readFile catch、`resolveTarget` の catch、`:215-231` の renderer try/catch)。主のパスがあるが読めないときは補助にフォールバックしない (design Decision 3 の字面どおり、テストも `pi.execs` 0 件で確認)。
5. **節を足さない条件 (MODIFIED)** → 既存の `src/harness/intent/prompt.ts` は未変更で既存テスト (`test/harness-intent-prompt.test.ts`、特に :240「bundled skills 無効でも節なし」) が担保。表示側は本層が独立して技能有無を参照しない (`test/harness-intent-transcript.test.ts`「the display does not depend on the bundled skills being on」)。

シナリオ 16 件の対処 (テストはすべて `test/harness-intent-transcript.test.ts`、degradation は `test/extension-degradation.test.ts`):

| シナリオ | 証拠 |
|---|---|
| propose の run の終わりに出る | 「the appended entry carries the path and the whole file」 |
| entry は LLM の文脈に入らない | ホスト契約: 公式ドキュメント `docs/extensions.md:1685,1847`「Custom entries do NOT participate in LLM context」。実装は文脈に参加する `sendMessage` ではなく必須の `appendEntry` を使用。fake host では実ホストの文脈構築を直接 assert できないため直接テストは無い (契约による確認) |
| 非 propose ステップでは出ない | 「no display outside a propose step, whatever the run touched」(apply/new/step なしの 3 モード) |
| RPC / print では出力が変わらない | 「rpc, print and json append nothing」+ mode gate の構成的保証 |
| 同梱スキルが無効でも出る | 「the display does not depend on the bundled skills being on」 |
| 最後の観測を使う | 「of two observations the last path is the one shown」 |
| 補助で既存 change を引く | 「both starters carry their first argument through」(両 starter、実ファイル読み、exec 引数一致) |
| 補助が失敗しても何も出ない | 「every way the fallback can fail ends as no target and no failed run」(不在・非 0・changeRoot 無し・壊れ JSON・exec 例外・timeout・intent.md 不在の 7 .patterns)+「an input with no first argument records no change name」 |
| bash / tsrepl の読みは trigger にならない | 「a nested read, a bash call, a tsrepl cell and a bare intent.md are not observations」 |
| 同じ propose では 1 回だけ | 「the second settle of the same propose appends nothing」+ steer/follow-up の非リセットテスト |
| 次の propose でリセットされる | 「the next propose shows again, because its own step record is newer」+「the next propose start replaces what the run before it touched」 |
| 無ければ出ない | 補助失敗ケース群 |
| 読めなければ出ない | 「an observed path that cannot be read shows nothing and fails nothing」(ディレクトリを intent.md として観測) |
| 節を足さない条件 3 シナリオ (MODIFIED) | 既存 `test/harness-intent-prompt.test.ts` (full suite で green) |

タスク 2.1 が求める undo / `/reload` / 木移動またぎの再表示抑止も「a reload, a step-start undo and a tree move all read the record and show nothing twice」で確認。相対パス解決 (観測側・changeRoot 側どちらでもない) は別テストで確認。

### 一貫性

- **設計の遵守**: Decision 1 (3 イベント seam、session 読み戻しなし) ✓ / Decision 2 (トップレベル read/write/edit のみ・最後の観測・session 記録由来の表示済み判定・cwd 解決) ✓ / Decision 3 (settle 時補助・既存解析の注入再利用・CLI 呼び出しは harness に残す・読めない主パスはフォールバックしない) ✓ / Decision 4 (renderer 先登録・登録失敗で購読しない・TUI のみ append・`continue` 不设定・`getMarkdownTheme()` + pi-tui `Markdown`・`expanded` 無視・renderer 非 throw・entry 定数は constants.ts) ✓ / Decision 5 (`harness/intent/transcript.ts` 新規・phase はローカル構造 interface・兄弟層 import なし・cwd 注入せず `ctx.cwd` 直接読・index.ts:213-218 で routing 後 `optional("intent transcript", ..., () => {})` 登録) ✓ / Decision 6 (表示は技能有無に非依存) ✓。矛盾なし。
- **コードパターンの一貫性**: entry 型定数は `constants.ts:1390-1401` に section 見出し付きで既存 `STEP_ENTRY_TYPE` / `OPENSPEC_CLI_*` と同じ置き場、JSDoc に data の形 `{ path, content }` と「TUI のみ・LLM 文脈不入り」を満たす。ファイルローカル定数 (`OPENSPEC_COMMAND`, `INTENT_FILE_NAME`) は一箇所ずつ命名。テストは既存の fake host パターン (`test/host/fake-pi.ts` の `fakeContext` / `customEntry` 等) に揃い、FakePi への `exec` / `registerEntryRenderer` 追加もタスク記述どおり。architecture-conventions テスト (層規約・duplication baseline 0) は full suite で green。逸脱なし。
- degradation: `optional` の失敗経路が既存の DEGRADED_NOTICE (index.ts:57,151-157) を 1 回だけ出す機構を再利用しており、新規テスト 3 ケース (transcript 拒否で save は存活、settle 拒否で両層、tool_call 拒否で両層) が通知 1 回ずつを验证。

### 問題

**重大**: 無し。

**警告**: 無し。

**提案** (3 件):

1. `openspec/changes/show-intent-after-propose/tasks.md:28` が「本変更の説明修正 (tasks 1.3)」と参照しているが、tasks.md のセクション 1 に 1.3 は存在しない (1.1 のみ)。レビューで tasks が改訂された際の stale 参照と推測される。括弧内の参照を修正するか削除する。
2. タスク 6.2 後半 (`bash scripts/test-clean-env.sh` の all suites passed) はこのコンテナでは未達のまま完了扱い (利用者判断・記録あり)。本検証で pristine HEAD との同数再現を確認済みで本変更とは無関係だが、タスク自身の記載どおり subreaper / systemd user scope の居る環境での再実行が残る。アーカイブ後にでも environment が揃ったタイミングで完了させたい。
3. 未追跡の `.spirits/settings.json` (ローカルの model 設定、Dec 8 作成) がリポジトリに untracked で残っている。proposal の Impact 一覧に無いローカル状態なので、本変更をコミットする際は `git add` に含めない (.gitignore の検討も一考)。

### 限界

- タスク 5.1/5.2 の実機 (tmux + ローカル provider) 観測は記録作为受容忍。独立再実行していない (隔離 HOME・provider・長時間)。記録は内部整合的 (bundle 文字列数、session record の時系列と件数、entry の path/content)。
- シナリオ「entry は LLM の文脈に入らない」は fake host では直接検証できず、ホストの公開契約 (appendEntry = custom entry、文脈不入り) と API 選択で確認。

### 最終評価

重大な問題や警告はありません。検討すべき提案が 3 件あります。アーカイブの準備ができました (改善点の指摘あり)。スキップしたチェックはありません (仕様・設計アーティファクトはすべて存在し、検証対象)。