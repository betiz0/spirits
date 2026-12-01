## Deep Verification Report: contain-tsrepl-async-errors

- 検証対象: `b2e6531ddf94061a2850683f14ee43ed6ec4ec20`..同一 HEAD（未コミット変更: あり、未追跡新規ファイル 19 件）
- テストコマンド: `bun run check` → `cd packages/spirits && bun test` → `bash scripts/test-clean-env.sh`
- strict 検証: `openspec validate contain-tsrepl-async-errors --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし）
- verify1 レポート: `openspec/changes/contain-tsrepl-async-errors/verify1.md`
- モード: 通常

### 判定
FAIL（BLOCKED 併記: SPEC 4 件）

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 1648 + 97 + 125 / 失敗 0 |
| 規約検査 | 成功 6（`test/architecture-conventions.test.ts`）/ 失敗 0。正本は基点から不変 |
| 要件 | 意図どおり 19 / 全 20（`中継で越える値の境界` が C-1 で乖離） |
| シナリオ | 挙動を確認 53 / 全 56、テストが実質的 53 / 全 56 |
| spec 外の変更 | 挙動変化あり 0 件 / なし 3 件（うち 1 件は design 未記載の公開型変更 S-1） |
| 継ぎ目 | 追加 10 件（Decision あり 8 / なし 2）、対価が未実現 1 件 |
| 重複 | 新たな重複 0 件 |
| タスク | 完了 23 / 全 23（5.2 の観測の一部が未実装 → W-4/S-4） |

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | セル実行を子プロセス境界へ移動 | 境界 | `packages/spirits/src/repl/child-entry.ts:120` | D1 / D2 | `ARCH-REPL`, `ARCH-PI-BOUNDARY` | なし |
| N-2 | 子の本文をビルド時定数として埋め込む | 境界（配布） | `packages/spirits/src/repl/child-source.ts:32`、`scripts/build-managed-pi-inputs.ts:33` | D3 | `ARCH-REPL` | なし |
| N-3 | 中立 tmpdir を cwd にする | 境界 | `packages/spirits/src/repl/supervisor.ts:303` | D4 | なし | なし |
| N-4 | fd3/fd4/fd5 の同期・見張りチャネル（新 env 名 5 件） | 拡張点（プロセス間契約） | `packages/spirits/src/repl/protocol.ts:31-39` | D2 / D6 / D7 | なし | なし |
| N-5 | 見張り Worker（data: URL） | 拡張点 | `packages/spirits/src/repl/child-entry.ts:502-523` | D7 | なし | なし |
| N-6 | 公開型 `CellToolContext` と公開関数 `piToolContext` | 抽象型 / 公開 API | `packages/spirits/src/repl/registry.ts:19`, `:46` | なし | `ARCH-REPL` | S-1 |
| N-7 | `HostFnScope.toolContext` を `ExtensionToolContext` から `CellToolContext` へ狭める | 抽象型の変更 | `packages/spirits/src/repl/registry.ts:29` | なし（D10 はホスト関数の適合のみ） | `ARCH-REPL` | S-1, W-3 |
| N-8 | `TsreplTool.close()` と拡張ライフサイクル購読（`session_shutdown` / `session_before_switch` / `session_before_fork`） | 拡張点 | `packages/spirits/src/tools.ts:217-221` | D2 | なし | W-3 |
| N-9 | ビルドスクリプトが `buildChildBody` / `assertSelfContainedChildBody` を公開（テスト・互換ランナー用） | 公開 API | `scripts/build-managed-pi-inputs.ts:111,139` | D3 | なし | なし |
| N-10 | 互換ランナーの `externalKillWhen` / `killedAt`（RPC プローブの新オプション） | 拡張点 | `scripts/managed-pi-compat/rpc.ts`（`StagedRpcProbeOptions`） | D12（項目名のみ） | なし | W-5 |

### 指摘

#### CRITICAL

- [C-1] 入れ子の `undefined` が host 関数境界を越えると黙って消える / `null` になる
  - 場所: `packages/spirits/src/repl/protocol.ts:291`（`assertTransferable`）、`:164-188`（`encodeArgs` / `decodeArgs`）
  - 根拠: 検証中に実行して確認。`assertTransferable({v: undefined, a: [undefined]}, "arg")` は例外を出さず通過し、`encodeFrame(encodeArgs([x]))` の本文は `{"args":[{"a":[null]}]}` になった。`undefinedArgs` は最上位の引数位置だけを記録するため、オブジェクトのキー `v` は消え、配列要素は `null` に化ける。要件 `中継で越える値の境界`（SHALL: 引数と結果を構造的複製で渡せる値に限定し、送れない値はセル内で catch できる例外にする）に対し、送れないのに例外にもならず値が変わる。既存テスト `packages/spirits/test/protocol.test.ts`「引数の `undefined` は枠として残り、値として返る」は最上位のみで、入れ子を見ていない。具体経路: セルで `await tool("x", { items: [undefined] })` を呼ぶと、ホスト関数は `[null]` を受け取り、`args.items[0] === undefined` を見る実装が誤判定する。
  - 修正先: 実装（spec 側は S-2）
  - 推奨: `checkTransferable` のオブジェクト / 配列の走査で `item === undefined` を検出し、`UntransferableValueError("… は JSON に載せられません: 入れ子の undefined を送れません")` を投げる。`{ timeout: undefined }` のような正当な呼び出しを壊したくない場合は、`encodeArgs` を `undefinedArgs: number[]` から `undefinedPaths: string[]`（例 `"0.items.0"`）へ広げ、`decodeArgs` で復元する。どちらでも `protocol.test.ts` に入れ子のケースを追加して固定する。

- [C-2] 古い子の終了イベントが、後から始まったセルを状態喪失として落とす
  - 場所: `packages/spirits/src/repl/supervisor.ts:324-332`（`onStop`）、`:423-443`（`#accountForLoss`）、`:499-503`（`#stop`）、`packages/spirits/src/tools.ts:217-221`
  - 根拠: `#stop()` は `disconnect()` の後 `CHILD_SHUTDOWN_GRACE_MS`（1000ms）で `kill()` する。`close()` は子の終了を待たない（`supervisor.ts:212-229` は停止を投げてディレクトリ削除だけ返す）。`onStop` は `if (this.#child === child)` で `#child` だけを守り、その後の `#accountForLoss(stop)` を無条件に呼ぶ。`#accountForLoss` は `this.#cell`（＝今走っているセル）を解決する。具体経路: (1) セッション A の子 A が動いている、(2) `session_before_switch` で `void tool.close()` → `#child = undefined`・A に `disconnect()`、(3) 新しいセッションの最初のセルが `#runCell` に入り `this.#cell = B-cell`、`#ensureChild` で子 B を起動中、(4) A の exit が到着 → `#accountForLoss` が B-cell を `formatFailure(stateLostMessage(...))` 付きで解決し `cut.abort()` する、(5) B-cell は直後に `child.send(cell)` されるが `await settled` は既に解決済みなので失敗として返り、実際には子 B で走っているセルの結果は `#cell === undefined` のため捨てられる。結果として「状態喪失」の誤報と、副作用が起きたのに結果が失われるセルが同時に起きる。テストは「時間切れの kill」と「自発終了」を個別にしか見ておらず、この順序を再現していない。
  - 修正先: 実装
  - 推奨: `RunningCell` に自分の子を持たせ（`child: ChildHandle`）、`#accountForLoss(child, stop)` の先頭で `if (this.#cell?.child !== child) return;` とする。あわせて `onStop` の `#cell` 判定を子の同一性で行う。回帰テストは、偽の子 A を `close()` した直後に新しいセルを開始し、A の stop を後から発火させて「新しいセルが成功し続けること」「`stateLost` が立たないこと」を確認する。

#### WARNING

- [W-1] シナリオ未カバー: 相対 import の 2 件
  - 場所: `openspec/changes/contain-tsrepl-async-errors/specs/tsrepl/spec.md:49`, `:193`、実装 `packages/spirits/src/repl/child-entry.ts:383-386`、`:199/:269`
  - 根拠: 実装は子の `process.cwd()` を `use()` の基準にし、セッション cwd の変化だけ `#follow()` で追う。だが子プロセス内で `await use("./x.ts")` を実行するテストが無い。既存の相対 import テスト（`test/hostfns.test.ts:70`、`test/cell.test.ts:441`）は in-process の `Repl` を直接叩く。
  - 修正先: 実装（テスト追加）
  - 推奨: `packages/spirits/test/child-entry.test.ts` に 2 ケース追加。(a) セッションディレクトリへ `cell-utils.ts` を置き `await use("./cell-utils.ts")` の値が返る、(b) セルで `chdir` した先の `moved-utils.ts` を読み、Pi 側同名モジュールを読まないこと。

- [W-2] シナリオ未カバー: 環境変数の変更は Pi に及ばない
  - 場所: `spec.md:197`、実装 `packages/spirits/src/repl/supervisor.ts:516-545`（親側スコープ）
  - 根拠: cwd 側は `test/child-entry.test.ts:352` で検証済み。env は `.env` 非継承（`:256`）だけで、セルが `process.env` を書いた後に `sh()` 側の環境が変わらないことを見る検査が無い。
  - 修正先: 実装（テスト追加）
  - 推奨: 同テストに「セルで `p.env.SPIRITS_PROBE = "in-child"` → 次セルの `sh("printf '%s' \"$SPIRITS_PROBE\"")` の output が空」を追加する。

- [W-3] `session_before_switch` / `session_before_fork` で無条件に子を閉じるため、キャンセルされた遷移でも現セッションの REPL 状態が消える
  - 場所: `packages/spirits/src/tools.ts:217-221`、`packages/spirits/src/repl/supervisor.ts:212-229`
  - 根拠: 両イベントは遷移の前に発火し、Pi は遷移をキャンセルできる。`close()` は取り消し不能に子を落とすので、ユーザーが切り替えを取りやめた場合、会話は続くのに `globalThis` と `_` だけが失われる。design D2 は「switch/fork は別の会話なので失う状態はない」と前提しており、キャンセル時の経路が検討されていない（N-8 の Decision 不足）。挙動自体は spec 違反ではないため WARNING。
  - 修正先: 実装（または design）
  - 推奨: `session_before_switch` / `session_before_fork` のハンドラで、遷移が確定した後に閉じる経路（遷移後イベント、または `session_shutdown` のみ）に寄せる。難しければ design D2 にキャンセル時の挙動（状態を失うことを許容する）を明記し、ツール説明の「子が終了すると状態を失う」と整合させる。

- [W-4] 互換項目 5.2 の判定がタスクの要求より弱い（pid の変化と SIGKILL を見ていない）
  - 場所: `scripts/managed-pi-compat/cell-child.ts:200-229`（`classifyCutOffCell`）、`:67-69`（`FOLLOW_UP_CELL` = `"alive:" + pid`）、`:86`（`CUT_OFF_MARKERS = ["REPLStateLostError"]`）
  - 根拠: タスク 5.2 は「`REPLStateLostError`（シグナル SIGKILL）として返ること、次のセルが新しい子で成功すること（`alive:<pid>` の pid が変わったこと）」を求めているが、判定は (a) `REPLStateLostError` の文字列一致のみで `SIGKILL` を要求せず、(b) `alive:<pid>` を数値として取り出しておらず、最初の子の pid と比較していない。`tsreplToolStarts === cells.length` だけでは「同じ子が復帰した」場合を排除できない。
  - 修正先: 実装（テスト判定）+ spec（S-4）
  - 推奨: `classifyCutOffCell` に `cutOffPid: number | null` と `followUpPid: number | null` を渡し、両方が正の整数かつ異なることを要求する。SIGKILL は `cut.text` に `SIGKILL` を含むことを要求（実測でも出ているので通るはず）。`packages/spirits/test/managed-pi-compat-cell-child.test.ts` に「同じ pid で復帰したら false」「SIGKILL の記述が無ければ false」の負例を追加する。

- [W-5] `tsrepl cell child observations` の本文サイズがバイトではなく UTF-16 コード単位
  - 場所: `scripts/managed-pi-compat/run.ts:1226`
  - 根拠: `(await buildChildBody(...)).length` は文字数。タスク 5.5 と `scripts/build-managed-pi-inputs.ts:239` のログ（`Buffer.byteLength(..., "utf8")`）は「バイト数」を記録対象にしている。ASCII 中心なので差は小さいが、記録の意味がずれる。
  - 修正先: 実装
  - 推奨: `Buffer.byteLength(await buildChildBody(...), "utf8")` に置き換える。

- [W-6] 新規拡張点 `externalKillWhen` の呼び出し側が 1 つだけ
  - 場所: `scripts/managed-pi-compat/rpc.ts`（`StagedRpcProbeOptions.externalKillWhen`）、利用箇所 `scripts/managed-pi-compat/run.ts:1145`
  - 根拠: B-7 の「呼び出し側が 1 つしかない拡張点」。将来の項目で再利用する意図が design に書かれていない。
  - 修正先: 実装
  - 推奨: `externalKillWhen` を `runStagedRpcProbe` のオプションに残すなら、design D12 に「外部から Pi を殺す観測は複数項目で使う共通口」と一行追記する。共通化しないなら、当該項目専用の引数として名前を狭める。

#### SPEC

- [S-1] 公開型 `CellToolContext` と `piToolContext` が design の Decision に無い
  - 場所: `packages/spirits/src/repl/registry.ts:19`, `:29`, `:46`（継ぎ目 N-6 / N-7）
  - 根拠: `HostFnScope.toolContext` を `ExtensionToolContext` から `Pick<...>` へ狭め、Pi 側は `piToolContext(scope)` で読み戻す形は、既存の公開型の意味を変える変更。design D10 は「ホスト関数の適合」と「親側スコープで print を捨てる」だけを書いており、型を狭めた理由と読み戻し口が無い。
  - 修正先: spec（design）
  - 推奨: design に追記して残す場合 — D10 に「`HostFnScope.toolContext` はセルが必要とする 4 項目に狭める。Pi 側の完全な文脈が要るホスト関数は `piToolContext(scope)` で読み戻す。狭めた理由は、子が本物のホスト文脈を作れないため」を追加する。取り除く場合 — `HostFnScope.toolContext` を `ExtensionToolContext` に戻し、子側は `CellToolContext` を満たす値を作って渡す（型の広い側に合わせる）形へ変更し、`harness/goal.ts` の `piToolContext` 呼び出しも元に戻す。

- [S-2] spec が入れ子の `undefined` の扱いを定めていない
  - 場所: `openspec/changes/contain-tsrepl-async-errors/specs/tsrepl/spec.md:165-175`
  - 根拠: 要件は「構造的複製で渡せる値」に限定するが、`undefined` は構造的複製では運べる。実装は JSON で運ぶため入れ子の `undefined` を表現できない（C-1）。spec に「最上位の引数の `undefined` だけを区別して運ぶ」という範囲が書かれていない。
  - 修正先: spec
  - 推奨: 「引数の `undefined` は最上位の位置でのみ区別して運び、入れ子の `undefined` はセル内で catch できる例外とする」を要件本文に追加する（実装を C-1 の拒否側で直す場合）。パス付きで運ぶ実装にするなら、その旨（入れ子も往復する）を書く。

- [S-3] tasks.md の「確認」が実在しないテストファイル・ケース名を指す
  - 場所: `openspec/changes/contain-tsrepl-async-errors/tasks.md:19`（3.1）、`:20`（3.2）、`:21`（3.3）、`:24`（4.1）
  - 根拠: 3.1〜3.3 は `packages/spirits/test/hostfns.test.ts` の「`goal()` は同期で値を返す」「要求が分割して届いても 1 件として処理する」等を挙げるが、`test/hostfns.test.ts` に `goal` / IPC / 分割要求のケースは無い。4.1 の「後着は注記を載せたセルに記録され…」（`test/cell.test.ts`）も存在しない。実カバーは `test/child-entry.test.ts:279/311/322/341/381`、`test/rlm-hostfn.test.ts:289`、`test/tools.test.ts:223`、`test/format.test.ts`。
  - 修正先: spec（tasks）
  - 推奨: 3.1 / 3.2 / 3.3 / 4.1 の「確認」を実ファイルと実ケース名（例: `test/child-entry.test.ts` の「`goal()` と `goal(undefined)` の区別は子を経ても変わらない」）へ書き換える。

- [S-4] タスク 5.2 の要求（`alive:<pid>` の pid が変わったこと）が、2 セルの台本では観測できない
  - 場所: `tasks.md:30`（5.2）、`scripts/managed-pi-compat/cell-child.ts:62-69`
  - 根拠: 台本は「打ち切られるセル」と「後続セル」の 2 つだけ。打ち切られるセルは SIGKILL されるため pid を返せず、比較対象の pid が存在しない。
  - 修正先: spec（tasks）
  - 推奨: 台本に pid を返すセルを 1 つ足して 3 セルにし（`return String(pid)` → `UNSTOPPABLE_CELL` → `FOLLOW_UP_CELL`）、タスク文を「1 番目と 3 番目の pid が異なる」に直す。台本を変えない場合は、タスク文から pid の比較を落とし、`REPLStateLostError` と `SIGKILL` と新子での成功（W-4 の強化分）を要求として書く。

#### SUGGESTION

- [G-1] `design.md:62` の同一段落内に `close()` の説明が 2 回出る
  - 場所: `openspec/changes/contain-tsrepl-async-errors/design.md:62`
  - 根拠: 「`close()` は持っている子を止めるだけで、監督そのものの終了ではない…」と「`session_before_switch` / `session_before_fork` は同じツール实例を使い回すため…」が重複。
  - 推奨: 1 回に統合する。

- [G-2] `design.md:62` に簡体字「实例」が混入
  - 場所: `design.md:62`
  - 推奨: 「同じツール実体 (インスタンス)」へ修正する。

- [G-3] 互換ランナーの 5 項目が同じ `state/detail/data` 組み立てを繰り返す
  - 場所: `scripts/managed-pi-compat/run.ts:1106-1240`
  - 推奨: `judged(judgement, extra)` のような 3 行のヘルパを 1 つ置き、`state`/`detail`/`data` の組み立てを共通化する（新規重複ではなく今後の追加コストの削減）。

- [G-4] `child-entry.test.ts:404` は「子は Pi プロセスと別である」「2 セルは同じ子で走る」の pid を直接比較していない
  - 場所: `packages/spirits/test/child-entry.test.ts:19`, `:404-410`
  - 推奨: `expect(childPid).not.toBe(process.pid)` と、2 セル目の応答から得た pid が 1 セル目と一致することを 1 行ずつ足す。

### verify1 との突き合わせ

- verify1 の W1（相対 import の 2 シナリオ未カバー）→ 採用、W-1 として維持。実装は存在し、テストだけが in-process 経路という指摘は正しい。
- verify1 の W2（環境変数のシナリオ未カバー）→ 採用、W-2。
- verify1 の W3（tasks の確認ケース名の不一致）→ 採用、S-3 へ区分変更（実装ではなく成果物側の欠陥なので SPEC が適切）。
- verify1 の G1（design の重複文）/ G2（「实例」）→ 採用、G-1 / G-2。
- verify1 の G3（pid 直接比較が無い）→ 採用、G-4。加えて互換ランナー側の同種の弱点を W-4 / S-4 として追加。
- verify1 が拾えなかった項目: C-1（入れ子 `undefined` の黙った欠落）、C-2（古い子の exit が新しいセルを落とす）、S-1（`CellToolContext` / `piToolContext` の Decision 欠落）、W-3（キャンセルされた switch での状態喪失）、W-5（バイト数でない本文サイズ）。理由は、verify1 がキーワード一致と近傍の推論で判定し、イベント順序（disconnect → 新セル → 旧子の exit）と JSON エンコードの実挙動を追わないため。今後 verify1 では「イベント順序が絡む経路」と「JSON で運べない値の入れ子」を必ず実測対象に列挙すると拾いやすい。
- 重大度の食い違い: verify1 は「重大 0 件・アーカイブ可」、verify2 は FAIL。C-1（値の黙った変質）と C-2（正常なセルの誤爆）はいずれも再現手順を示せるため verify2 の判断を採る。

### 次の手順
- FAIL: C-1 / C-2 を apply で修正し、W-1・W-2・W-4 のテスト追加まで行ってから、このスキルを再検証モードで実行する。
- BLOCKED: S-1（design 追記か型の巻き戻しか）、S-2（入れ子 `undefined` を拒否するかパス付きで運ぶか）、S-3・S-4（tasks 記述の修正方針）について利用者の判断を仰ぐ。
- archive は上記が解消するまで進めない。