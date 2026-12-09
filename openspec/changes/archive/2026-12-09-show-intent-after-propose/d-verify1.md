## Deep Verification Report: show-intent-after-propose

- 検証対象: `10b53d05d8884eeb5f9a15d32471496ad5d93664..10b53d05d8884eeb5f9a15d32471496ad5d93664`（既定ブランチ `origin/main` との merge-base、未コミット変更あり、未追跡の実装・テストを含む）
- スキーマ: `spec-driven`。`status` / `instructions apply` が示した 4 成果物と `intent.md` を確認。
- テストコマンド: 隔離 HOME・継承した Pi/spirits 変数なしで `cd packages/spirits && bun test --test-name-pattern='^(?!.*off blocks nothing and records nothing).*$'`、関連 4 ファイルの `bun test`、`bash scripts/test-clean-env.sh check install tmux-verify`。未実行範囲は U-1/U-2。
- strict 検証: `openspec validate show-intent-after-propose --strict`（成功、exit 0、警告なし）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: `openspec/changes/show-intent-after-propose/verify1.md`（独立検証後に参照）
- モード: 通常
- 作業ツリー指紋: 準備時・判定直前とも `bdfcf9ec5a82a5e1ffc79be632168ebec6d6f33a027b1337b187444e5a440b34`。`suite-run.log` は存在せず、過去ログで今回の未検証を補っていない。

### 判定

**FAIL / BLOCKED / UNVERIFIED**。アーカイブ不可。CRITICAL 3 件、SPEC 1 件、WARNING 2 件、未検証 2 件。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1918 pass / 0 fail / 1 filtered（137 ファイル、117.78 秒。pass のうち公式ホスト実測 1 件は内部 `not-run`）、関連 4 ファイル再確認 62 pass / 0 fail、installer 97 pass / 0 fail、tmux 122 pass / 2 fail |
| 規約検査 | 正本の SHALL 9 規約、違反 0。実リポジトリに対する検査 4 pass / 0 fail。`bun run check` の Biome・scripts 型検査・spirits 型検査も成功、修正なし |
| 未検証 | 2 件 |
| 要件 | 意図どおり 2 / 全 5（対象解決・発火条件は C-1/C-2、頻度は C-1。S-1 はイベントの対象範囲） |
| シナリオ | 挙動を確認 13 / 全 16（残り 3 は明記された場面またはその直接の境界で反例）、期待結果を実質的に検査する自動テスト 12 / 全 16 |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（既存のローカル設定は対象変更に含めない） |
| 継ぎ目 | 追加 4 件（Decision あり 4 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 2 件（CLI の固定語、テストの例外文言）。`ARCH-DUP` の定義に該当する本体の重複 0 件 |
| タスク | チェック済み 13 / 全 13。2.1・2.2 は反例あり、6.2 の clean-env 全通過は未達（C-1〜C-3） |

### 要件・シナリオの経路

| 要件 | 実装と証拠 |
|---|---|
| 意図表示の発火条件 | `packages/spirits/src/harness/intent/transcript.ts:82,109-125,215-229`。非 propose と非 TUI は解決前に return。Pi 1.8.0 の公開 API による実測で、custom entry は branch に存在し、`buildSessionContext().messages` は 0 件。`expanded=false` でパス、見出し、リスト、コード、末尾が描画された。通常の相対パスは表示されるが、同じく Pi が読める `@` 付き相対パスでは表示されない（C-2）。同梱スキルを表示側は参照しない。 |
| 対象の解決 | `transcript.ts:89-105,138-145,182-205`。主は最後のトップレベル read/write/edit。ネスト・bash・tsrepl・裸ファイル名は除外。主がなければ第一引数で CLI を呼び、実物の `parseChangeRoot` に委譲。非 0・timeout・壊れた JSON・欠損は対象なし。入力は変更しない。戻った枝の対象の混同（C-1）と、最後のツールパスが Pi の別表記の場合の失敗（C-2）が残る。 |
| 頻度 | `transcript.ts:86-98,157-170`。同じ branch 上で step 記録が増えない連続 settle は 1 回、新しい受理済み propose では再表示。`tasks.md:30-33` の端末観測も通常経路を裏づける。実 routing の undo が step 記録を増やす経路では同じ propose で再表示（C-1）。 |
| best-effort | `transcript.ts:115-122,189-205`。対象なしは append しない。読めない主パスは fallback に渡さず終了。CLI の失敗群とディレクトリを渡した `readFile` の失敗をテストで確認。`continue` は設定しない。 |
| 節を足さない条件 | `packages/spirits/src/harness/intent/prompt.ts:52-91` と既存の `packages/spirits/test/harness-intent-prompt.test.ts:240,260`。無効・未ロード・読み取り/解析失敗の節の挙動は従来どおり。本仕様 `openspec/specs/opsx-intent/spec.md:129-147` と照合し、MODIFIED は既存 3 シナリオを保持。 |

`tasks.md:25-33` の実機記録は成果物として確認した。今回独立に再実行したのは公開 API のメモリ内セッションと renderer の描画、および下記の統合再現であり、モデルを使った tmux の propose は再実行していない。テスト差分は既存の劣化時のアサーションを保持したまま、新しい購読が増えた分の通知を検査する。削除、skip/only の追加、規約の許可リストや閾値の緩和はない。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `intent/transcript.ts` と entry の配線。共有定数・ホスト型の型 import と公開 Pi API / pi-tui への依存を含む | 境界 | `packages/spirits/src/harness/intent/transcript.ts:19-38`、`packages/spirits/src/index.ts:39-43,213-217` | Decision 4・5 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-PI-BOUNDARY、ARCH-RESOLVE、ARCH-CYCLE | なし |
| N-2 | entry が読み取り専用の phase、routing の入力解析、verify の `changeRoot` 解析を注入。entry → `routing/phase.ts` / `verify/change-root.ts` の新しいファイル依存を含む | 境界・構造型 | `packages/spirits/src/index.ts:38,49,215`、`packages/spirits/src/harness/intent/transcript.ts:46-67` | Decision 3・5 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE、ARCH-CYCLE | W-2。両パーサを再利用しており、兄弟層への直接 import やプラグイン機構はない |
| N-3 | `input` / `tool_call` / `agent_before_settle` の購読 | 拡張点（既存ホストイベントへの購読 3 個） | `packages/spirits/src/harness/intent/transcript.ts:89,102,109` | Decision 1・2 | ARCH-PI-BOUNDARY | C-1。イベント自体は観測・終了処理を分担する |
| N-4 | 永続 custom entry の `{path, content}` スキーマと renderer（`IntentTranscriptData` を含む） | 拡張点・データ境界 | `packages/spirits/src/constants.ts:1401`、`packages/spirits/src/harness/intent/transcript.ts:70-82,124,215-229` | Decision 4 | ARCH-PI-BOUNDARY | W-1。表示時点の本文を保持し、後から元ファイルを読み直さずに描画する対価を実現 |

新規ディレクトリ、依存パッケージ、ホストソース差分なし。補助の `openspec` コマンドは既存依存の利用箇所追加で、呼び出しは Decision 3 に明記。

### 指摘

#### CRITICAL

- **[C-1] 取り消された開始や木移動を越えると、同じ propose の再表示または別 change の表示が起きる**
  - 場所: `packages/spirits/src/harness/intent/transcript.ts:86-98,109-124,157-170`、`packages/spirits/src/routing/phase.ts:352-356,382-396,425-438`、`packages/spirits/src/commands/register.ts:611-617`、`packages/spirits/test/harness-intent-transcript.test.ts:192-207`。
  - 根拠: 実 `createRoutingPhase` と `registerIntentTranscript` を組み合わせ、既存ファイルを読み、append と branch を記録した。A を表示 → 別ステップの開始を取り消し → A に追加入力、では A の entry が 2 件になった。undo が A を再度 step 記録に書くため `alreadyShown` が以前の表示を見失う。同名の別 propose B を取り消す場合は、先に `namedChange` が B に置き換わり、名前が同じため undo は訂正記録を追加しない。A の継続 run で CLI は B を引き、B の entry を追加した。また B の後で A の未表示時点の枝に移動し、観測なしで settle すると B の観測パスを表示した。木移動は phase を復元するが `observed` は単一変数のまま。既存テストは同じ branch を新しい fake に渡すだけで、undo も枝の切替も起こしていない。頻度のシナリオ、Decision 2、タスク 2.1 の破綻。
  - 修正先: 実装・テスト。
  - 推奨: 受理済みステップの識別子で対象と表示済みを照合し、undo で元の識別子に戻す。木移動で別ステップの候補を破棄し、実 routing を通す上記 3 遷移をテストする。対象外にするなら undo・木移動時の保証を成果物から明示的に外す承認が必要で、外しただけでは重複と誤表示が残り現時点の判定は変わらない。

- **[C-2] ツールが読んだ `@` 付きパスを表示側が別ファイルとして扱う**
  - 場所: `packages/spirits/src/harness/intent/transcript.ts:138-145`、`packages/spirits/test/harness-intent-transcript.test.ts:259`、`openspec/changes/show-intent-after-propose/specs/opsx-intent/spec.md:38-48`。
  - 根拠: Pi 1.8.0 の公開 `createReadTool(cwd)` は `@openspec/changes/show-intent-after-propose/intent.md` を読み、本文の `## Anchor` を返した。補助なしで同じ `tool_call` を新ハンドラに渡すと append 0 件、`@` なしでは 1 件。`@` 付きでも basename 条件に通り主として記録されるが、`path.resolve(cwd, raw)` は `@openspec` をリテラルのディレクトリとして残すので、主の読みが失敗して補助も使わない。有効な `*/intent.md` を最後に読んだ場合でも表示されない。
  - 修正先: 実装・テスト。
  - 推奨: 最小限、Pi と同じく先頭 `@` を除き、観測したパスとホストが開いたパスが一致するテストを足す。`~/` など他のホスト対応表記も同じ方針で揃え、ホスト内部には依存しない。対象外にするなら受理するパス表記を成果物で明示的に狭める判断が必要で、Pi で読めても表示されない経路が残る。

- **[C-3] clean-env の tmux スイートが 2 件失敗し、完了済みの 6.2 の条件を満たさない**
  - 場所: `scripts/tmux-verify.test.sh:501,522`、`scripts/tmux-verify.sh:38,557-566`、`openspec/changes/show-intent-after-propose/tasks.md:39-42`。
  - 根拠: 今回の clean-env は `tmux-verify` が exit 1（122 pass / 2 fail）。`timeout-stage1-notice`: 5234 ms（許容 1500–4000）、`timeout-no-extension`: 7614 ms（許容 3500–7500）。基点から `scripts/` の差分なし。専用 scope を待つ 3 秒がある環境の既存の失敗の可能性。verify1 が基点で再現したのは前者で、今回の 2 件目を基点で独立再実行したわけではない。タスクの完了扱いの注記は尊重するが、この検証ではテスト失敗が機械的な停止条件。
  - 修正先: 検証環境・タスクの証拠。
  - 推奨: user scope と子プロセス回収が使える CI 相当環境で両ケースを含むスイートを再実行し、結果を記録する。対象外にする選択ではこの変更の実装から切り離して環境課題として追えるが、今回のテスト失敗は残るため判定は変わらない。

#### WARNING

- **[W-1] 正常系テストの一部は、名前が示す結果まで検査していない**
  - 場所: `packages/spirits/test/harness-intent-transcript.test.ts:334,346,427-438,452-463`。
  - 根拠: renderer は component の存在までで、閉じた状態で本文末尾を描くことや LLM 投影に入らないことは自動検査していない（今回は公開 API を実行して確認）。同梱スキル無効のテストはコマンド一覧を空にするだけで `SPIRITS_BUNDLED_SKILLS=0` の配線を通らない。2 回目の settle テストは途中に通常の追加入力を送らない。C-1 の undo/木移動の不足はこの件数に重複計上しない。
  - 修正先: テスト。
  - 推奨: Pi の in-memory 投影と renderer の出力を assert し、無効設定での entry 配線と途中の idle input を検査する。対象外にする場合、これらは手動観測とコード読みに依存し続ける。今回の判定は変わらない。

- **[W-2] 同じ CLI 名と同じテスト用ホスト例外文言を別々に保持する**
  - 場所: `packages/spirits/src/harness/intent/transcript.ts:41`、`packages/spirits/src/commands/change-completion.ts:49`、`packages/spirits/test/extension-degradation.test.ts:273,421`。
  - 根拠: completion と transcript は同じ `openspec` 実行ファイルを別の定数で指定する。将来片方だけ呼び名を変更すると、一方の名前解決だけが CLI 不在扱いになる。例外文言も同じテスト内の二つのホスト拒否経路で独立している。`list` と `status` の失敗処理を統合する必要はなく、パーサの再利用は達成されている。
  - 修正先: 実装・テスト。
  - 推奨: 同じ CLI 名だけを既存の共有定数の置き場に寄せ、例外文言はテスト内で一つにする。対象外にするなら呼び名と例外文言を更新する際の二箇所の変更が残る。今回の判定は変わらない。

#### SPEC

- **[S-1] 非 TUI で禁止する `entry_appended` が、差分 spec では既存イベントも含むように読める**
  - 場所: `openspec/changes/show-intent-after-propose/specs/opsx-intent/spec.md:7-10,26-29`、`openspec/changes/show-intent-after-propose/design.md:52-56`、`packages/spirits/src/routing/register.ts:206-210`。
  - 根拠: 要件の「その run は新規の `entry_appended` を生じさせてはならない」はイベントの起源を限定していない。既存 routing はモードに関係なく受理した propose の `spirits_step` を append し、Pi 1.8.0 の `appendEntry` はそれにも `entry_appended` を発行する。Design とシナリオの「出力は変更前と同じ」が禁止しているのは意図表示が新たに生むイベントだけで、既存イベント廃止ではない。strict は成功するが、本仕様への同期前に意味を固定したい。
  - 修正先: spec。
  - 推奨: 「`spirits_intent_transcript` に対応する `entry_appended` をこの機能が新規に発生させない」と限定する。出力全体の既存イベント廃止は対象外にし、`spirits_step` のイベントは従来どおり残す。対象外と判断するだけで文言を残すと、同期後の本仕様に曖昧さが残り BLOCKED は変わらない。

#### SUGGESTION

- **[G-1] 存在しないタスク番号への参照を差し替える**
  - 場所: `openspec/changes/show-intent-after-propose/tasks.md:28`。
  - 根拠: `tasks 1.3` は存在せず、実測は現在のタスク 5.1 のスターター説明に属する。
  - 修正先: tasks。
  - 推奨: 括弧内を「利用可能なスターターの実測」に替える。対象外にしても挙動は変わらず、古い参照だけが残る。判定は変わらない。

### 判定に数えない指摘

- **[X-1] ローカルモデル設定を対象変更に含めない**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `.spirits/settings.json:2`。
  - 理由: 観測した未追跡設定は成果物より前に存在し、モデル選択の調整は A-1〜A-8 のいずれからも辿れない。対象差分として扱わず、ステージしない。共有設定にするなら別の変更にする。対象外のままならローカル設定だけが残り、判定は変わらない。

### 未検証の項目

- **[U-1] bash ガード統合の `off blocks nothing and records nothing`**
  - 場所: `packages/spirits/test/guard-integration.test.ts:207-215`。
  - 理由: ガードを無効にして実際に `python3` を起動するため、この検証環境の実行規則では実行不可。該当 1 件だけを名前で除外した。
  - 決着に必要なもの: このケースの Python 起動が許可された隔離環境での全件実行、または指紋の一致する `suite-run.log`。対象外にしてもガード無効時の未検証が残り、今回の判定は変わらない。
- **[U-2] 公式配布物を使うガード互換サブケース**
  - 場所: `packages/spirits/test/managed-pi-compat-guard.test.ts:169-180,209-225`。
  - 理由: テストは成功カウントに含まれるが、公式 manifest と照合できる tarball がなく `managed route: not-run`。展開済みバイナリのみでは、このテストが要求する配布物検証を満たさない。
  - 決着に必要なもの: 公式 manifest と同一 digest の tarball を隔離した artifact root に供給して再実行できる環境、または指紋の一致する `suite-run.log`。対象外にする場合は公式バイナリ上のガード実測が残らず、今回の判定は変わらない。

### 意図からの照合

- **辿れる**: `transcript.ts` の観測・解決は A-2/A-3/A-6、表示・永続 entry の型定数と renderer は A-1/A-4/A-6、頻度は A-5、`index.ts` のみでの兄弟層の接続は A-7。テスト本体、fake host、劣化テストは A-8 と完了条件。`docs/spirits-design.md:147,299` と README 4 言語の変更は A-1/A-4/A-5 の既存説明への追記（task 4.2）。C-1/C-2 は意図から辿れる機能の不具合で、意図の指摘として二重計上しない。
- **次の候補・範囲外**: 対象差分に該当する挙動変更なし。新しいステップ、保存ツール、入力の書き換え、スキルの変更、ストア専用処理はない。ローカル設定の取り込みだけを X-1 に分けた。
- **行数**: Anchor 8、やること・やらないこと 16、完了条件 6、未決事項 1、合計 **31 / 上限 60 行**。見出し、空行、依頼の原文の節は除外。

### verify1 との突き合わせ

- verify1 の古い `tasks 1.3` 参照は G-1 として採用。ローカル設定の取扱いは X-1 に採用。clean-env の残件は再実行で 2 件失敗したため、同じ懸念を C-3 に引き上げた。環境起因の可能性は変わらないが、自動テストの失敗は深い検証の停止条件。
- verify1 は再開した fake と同じ branch を undo・木移動の証拠として受け入れた。実 routing が step 記録を書き直す因果と、枝を変えても候補が入れ替わらないことはその手順では起きず、C-1 を検出できない。
- verify1 はパスの分割と cwd 解決を照合したが、Pi のツールで受理した表記と実際に開くパスを比較しなかったため C-2 を検出できない。非 TUI の検査も新層の append だけを見るので、S-1 の既存イベントは見えない。
- verify1 の全件数は当時の記録として扱う。今回は U-1/U-2 を別途記録し、当時の成功数を今回の結果に移していない。

### 次の手順

1. apply で C-1/C-2 を修正し、実 routing と Pi の公開ツールを通る回帰テストを追加する。
2. S-1 の対象文言を確定する。C-3 と U-1/U-2 は実行可能な環境で再測定し、必要なら対象変更内の `suite-run.log` に最新の作業ツリー指紋・コマンド・結果を記録する。
3. このレポートを指定して再検証する。PASS または PASS WITH WARNINGS になるまではアーカイブしない。