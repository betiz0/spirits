## Deep Verification Report: verify-save-before-display

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（基点 `origin/main` と HEAD は同一、未コミット変更あり）。作業ツリーに同居する `add-project-role-settings` と `bound-tsrepl-late-notices` は、それぞれ archive 済みの仕様に対応する差分として分離した。
- テストコマンド: 隔離 HOME で `bash scripts/test-clean-env.sh`（`bun run check`、パッケージ全テスト、installer、tmux runner）。規約検査は同じ隔離条件で単体でも実行。
- strict 検証: `openspec validate verify-save-before-display --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: `openspec/changes/verify-save-before-display/verify1.md`
- モード: 通常

### 判定
**FAIL / BLOCKED — archive 不可。** 保存処理自体は先に書き込むが、モデルが同じ対象を検証する保証と、チャットより保存を先にする指示が欠けている。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1805 / 失敗 0、installer 97 / 失敗 0、tmux runner 125 / 失敗 0。`bun run check` 成功 |
| 規約検査 | 6 / 失敗 0。全テストにも含まれるため重複計上なし |
| 未検証 | 実行を拒否されたスイートなし |
| 要件 | 要件全体を意図どおりと確認 1 / 6（生成プロンプト再生成後の保存・督促経路） |
| シナリオ | 挙動確認 23 / 44、期待結果全体を実質的に検査するテスト 16 / 44。部分アサーションとスキル本文だけの確認は除外 |
| spec 外の変更 | 対象 change に帰属するもの: 挙動変化あり 0 / なし 0 |
| 継ぎ目 | 追加 4（Decision あり 4 / なし 0）、対価未実現 0 |
| 重複 | 1（製品と検証プロンプトによる独立した対象決定。C-1） |
| タスク | チェック済み 9 / 9。1.1・1.2・2.3・3.1 は下記の未達あり |

成功系の TUI/RPC/JSON/print は `mode-split-verify.md:19` の固定ホスト実測と配布コードを照合した。対象固定後の回答・store・ステップ切替と、連番・非上書きは、実際のファイルまたは解決引数を検査するテストで確認した。無変更の規約検査、保存失敗フィクスチャ、複数件に変えた未固定フィクスチャに、説明のない弱体化は認めなかった。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | Decision | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `ChangeNameList` と既存 lister の結果契約 | 抽象型 | `packages/spirits/src/verify/change-root.ts:49` | 1 | なし | C-1 |
| N-2 | `VerifyPin.autoSelect` / `AutoSelectOutcome` | 抽象型 | `packages/spirits/src/verify/pin.ts:38` | 1・2 | なし | C-1 |
| N-3 | pin → change-root（型）、pin → constants（値） | 依存の向き | `packages/spirits/src/verify/pin.ts:29` | 1 | `ARCH-SPIRITS-LAYER` | なし |
| N-4 | 保存失敗を登録側に伝える `onSaveFailed` | 拡張点 | `packages/spirits/src/verify/tool.ts:54` | 4 | なし | C-3 |

新規パッケージ・ホスト改変なし。N-1/N-2 は既存の注入境界で成功・候補・解決失敗を区別し、N-4 は保存結果とライフサイクルの責務を分ける。問題は継ぎ目自体ではなく、C-1 で結果の一部を消費せず、C-3 で督促停止を再試行停止と扱っていること。

### 指摘

#### CRITICAL
- **[C-1] 検証対象と保存先が別々に決まる。曖昧・無効時もモデルの検証開始を止めない。** 場所: `packages/spirits/src/verify/register.ts:188`、`.pi/prompts/opsx-verify.md:34`。例: 会話に B が残り、`/opsx-verify` を開くと、製品は一覧の唯一の A を固定する。一方、生成プロンプトは会話を一覧より先に使う。モデルは B を検証でき、ツールは本文だけを受け取り A に保存する。複数件・CLI 失敗では `candidates` / `unresolved` を捨て、明示名拒否も無表示のままモデルに進むため、「候補または理由を表示して停止」は保証されない。修正先: 実装。推奨: 開行の決定を検証側にも渡し、固定済み対象だけで開始する。複数・解決不能は候補または理由を返して検証本体を開始しない。生成ファイルの直接編集は不要。対象外にするなら、既定 verify の省略対応を外すだけでは無効な明示名が残るため、対象一致と停止を保証する経路に限定する必要がある。
- **[C-2] 保存手段の指示がチャット先行を要求している。** 場所: `packages/spirits/src/verify/tool.ts:28`、`:35`。モデルに「チャットに出力したレポート本文」を渡せと指示する。ツール内で書き込んでから結果を返しても、先に生成したチャット出力は取り消せない。修正先: 実装。推奨: ガイドと引数説明を「本文は最初にツールへ渡し、成功後は保存先と判定のみ」に揃える。対象外にするなら既定 verify はチャット先行が残り、両検証の A1 を満たさない。
- **[C-3] 保存失敗後も同じ run で同じ本文を再試行できる。** 場所: `packages/spirits/src/verify/tool.ts:73`、`packages/spirits/src/verify/register.ts:286`。失敗は督促状態を消費するだけで、次のツール呼び出しは有効な prefix と pin を通って再び saver に到達する。`packages/spirits/test/verify-report-nudge.test.ts:172` は settle を検査するが、二度目の呼び出しを検査しない。修正先: 実装。推奨: 失敗後の同一 run・同一本文の再試行を拒否し、新しい検証の保存と内部の採番競合リトライは維持する。対象外にするなら「製品が起動する督促だけ抑止」と仕様を限定し、モデル発の再試行は残る。
- **[C-4] archive 後に新旧の出力・督促要件が両方残る。** 場所: `openspec/specs/verification-report-saving/spec.md:164`、`openspec/specs/sprt-opsx-verify-deep/spec.md:357`。前者は固定済みの未保存 run に継続を要求し、失敗済みを除外しない。後者は成功後もチャット全文を要求し、print を除外しない。差分はこの二要件を置換していない。修正先: spec。推奨: 両方を MODIFIED に含め、未試行と明示失敗、チャットとモード別ツール結果を区別する。対象外にするなら新しい督促・表示保証を取り下げる必要があり、現状の archive 不可判定は変わらない。
- **[C-5] タスク 3.1 の d-verify 複数候補の実機記録が欠けている。** 場所: `openspec/changes/verify-save-before-display/tasks.md:17`、`openspec/changes/verify-save-before-display/mode-split-verify.md:57`。複数件の記録は、回答 `beta` が後続入力で固定された既定 verify の経路。d-verify に必要な、候補を出して質問し、検証・保存を始めず閉じることは観測していない。修正先: 実装検証の成果物。推奨: 複数変更で d-verify を開き、候補・質問・終了・未保存を同じ実機記録に残す。対象外にするなら 3.1 と対応する保証を縮小する必要があり、文面だけが証拠として残る。

#### WARNING
- **[W-1] 互換ランナーは自動選択通知の一回性を検査しない。** 場所: `scripts/managed-pi-compat/verify-report.ts:570`。全ステージを `.some()` で見るため、二重通知でも真になる。修正先: テスト。推奨: `auto-select` のステージに絞り、対象名を含む通知が一件と検査する。対象外にするなら wire では存在だけ、回数は単体テストだけの保証になる。

#### SPEC
- **[S-1] print の保存失敗時の表示先が未定義。** 場所: `openspec/changes/verify-save-before-display/specs/verification-report-saving/spec.md:33`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:378`。成功時の print は全文保証なしだが、失敗時の本文・理由にはモード例外がない。print はツール結果を stdout に出さず、スキルは理由と未保存だけを伝える。修正先: spec。推奨: 失敗時は stderr 等に本文と理由を出すのか、print に限り本文を保証しないのか明記し、実装・記録を合わせる。対象外にするなら print の失敗本文は利用者に届かないことがある。
- **[S-2] intent と採用済み判断が食い違う。** 場所: `openspec/changes/verify-save-before-display/intent.md:12`、`:15`、同 `design.md:28`、`:60`。intent は会話指定を選択に使い、督促を変えない。一方で成果物は会話推定を外し、明示失敗後の督促を廃止している。修正先: spec・計画成果物。推奨: 利用者決定を確認し、原文を保持したまま intent の完了条件と「やらないこと」に限定を反映する。対象外にするなら会話指定は未サポートのまま、督促も明示失敗後は従来と異なる。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。同居する別 change の差分は対象の挙動変更に算入していない。

### 未検証の項目
環境に拒否されたスイートはなし。モード分担の実機記録は成果物の記録を照合したもので、今回の再実行結果ではない。C-5 の記録欠落を成功には数えていない。

### 意図からの照合
保存結果の本文・パスは A1、単一変更の選択・通知は A2、候補の区別は A3、pin・store 引き継ぎと連番維持は A4 に辿れる。会話指定と督促変更は S-2 のとおり。4 項目の本文 18 行 / 上限 60 行、超過なし。

### verify1 との突き合わせ
verify1 の `unresolved` 理由破棄は採用し C-1 に統合した。既定 verify には製品の失敗理由も確定対象も渡らず、保存拒否は検証開始の阻止にならないため、提案ではなく CRITICAL。9 個のチェック、成功系のモード観測、README の更新範囲は一致。44 件すべてカバーとの判断は採用しない。テストは pin・ツール結果・settle を確認するが、モデルの対象決定・保存前発話・二度目のツール呼び出しまでは確認しない。

### 次の手順
C-1〜C-5 を apply で解消し、S-1・S-2 の判断を成果物に反映した後、このレポートを指定して再検証する。