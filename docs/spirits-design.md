# spirits 設計書

- プロジェクト名: **spirits**
- コマンド名: `spirits`
- 版: v0.5
- 更新日: 2026-11-17
- ライセンス: MIT
- ステータス: 設計確定 (ホストは公式 Pi の固定 artifact、単一の managed 経路)

---

## 1. 目的と位置づけ

spirits は、エージェント型コーディングツール **Pi**(`earendil-works/pi`)の**公式配布物の上で動く拡張 bundle と薄い起動役**であり、Prime Intellect の **Prime Agent** が Python(IPython カーネル + RLM + Continual Harness)で実現している実行モデルを、**TypeScript / Bun ネイティブで再実装**する。Pi のソースはリポジトリに含めない。実行時に使うのは `~/.spirits/managed-pi` に導入した公式 Pi の固定リリースで、シェル入口の起動役 JS はその一式を検証してから spirits 拡張をロードして起動する。

設計目標:

1. モデルとの主インターフェースを「永続 TypeScript REPL(1ツール)」とする code-as-action 構成
2. REPL 内から子エージェントを起動できる `rlm()` 相当の再帰機構(Phase 1 は同期呼び出し)
3. プロンプト / スキル / メモリをエージェント自身が更新できる Continual Harness 相当の自己改善機構
4. ホスト固有の仮定を 1 か所 (`src/managed-pi/host.ts` の記述子と `PINNED_PI`) に集め、ホストの版更新と差し替えをデータの変更として行えるようにする

非目標:

- IPython / Jupyter プロトコルとの互換性(参考実装として読むのみ)
- セキュリティサンドボックスの提供(分離はサンドボックスではない)
- Pi 本体へのソース差分(ホストのソース差分は常に 0。挙動は拡張 API と `piConfig.name` の overlay で寄せる)
- Node.js ランタイムのサポート(Bun 専用。Node はロックファイル gate と数本のスクリプトだけ)
- npm パッケージとしての配布(§4.5 のシェル入口・埋め込み JS payload・一式の Bun による起動役配布に一本化)
- **macOS / Windows 向けバイナリ(Linux x86_64 のみ)**

## 2. 前提と確定事項

| 項目 | 内容 | 状態 |
|---|---|---|
| ランタイム | Bun のみ。最低 >= 1.4.0、推奨 >= 1.5.0 | 確定 |
| ホスト | 公式 `@earendil-works/pi-coding-agent` の配布物 (現在 1.12.0) を `~/.spirits/managed-pi` に導入して起動する。ソースは持たない | **確定(v0.5)** |
| 型検査 | devDependencies に公式パッケージを完全 pin し、`tsc --noEmit` でホストと同じ宣言に対して検査する。手写しの型宣言は置かない | **確定(v0.5)** |
| 実装方式 | 拡張(Extension)+ 起動役のみ。ホストのソース差分は 0 | 確定 |
| 参照実装 | Prime Agent(MIT)のアーキテクチャを TS に移植。コードコピーはしない | 確定 |
| 配布形態 | POSIX sh の起動役入口に自己完結の JS payload を埋め込み、一式の検証済み Bun で実行 + `curl install.sh`。通常の起動役はコンパイルせず、移行専用 Bootstrap だけをコンパイルする。初回起動で固定したホスト一式を検証済み Bootstrap で取得する。ターゲットは Linux x86_64 のみ | **確定(v0.2/v0.3/v0.5)** |
| rlm() の実行形態 | Phase 1 は同期呼び出しで開始。既定は同期直列、`parallel: true` で読むだけの子を最大 4 つ同時実行。結果を後から回収する非同期 fan-out は M5 のゲートで No-Go 確定(docs/decisions/m5-gate.md) | **確定(v0.2)**・判断確定 2026-12-16 |
| lockfile | root の `bun.lock` 1 本。workspace は `packages/spirits` のみ | **確定(v0.5)** |
| 依存の年齢 gate | `bunfig.toml` の `[install] minimumReleaseAge` (既定 172800 秒)。npm の `min-release-age` を Bun は読まない (実測) | **確定(v0.5)** |
| ライセンス | MIT | **確定(v0.2)** |
| 対応プロバイダ | ホストが対応する全プロバイダに委譲(spirits 側で制限しない) | 確定 |

実行環境に関する根拠:

- Bun 1.4.0(2026-08-19 リリース)で Node.js 26.3.0 互換を目標とする大幅な互換性向上が入り、`node:vm` は `vm.Script` / `vm.createContext` / `vm.runInContext` 等が公式互換性ページ上「完全実装」とされる。
- ただし Bun の API リファレンス個別ページには「experimental VM modules は未実装」との古い記述が残っており、**`vm.SourceTextModule` / `importModuleDynamically` は実機検証を必須**とする。
- Bun 1.4.2(2026-09)で「長時間稼働プロセスでの JIT クラッシュ」「`AsyncLocalStorage` のリーク」等が修正。永続 REPL を抱える長時間プロセスという spirits の性質上、**開発 CI のベースラインは 1.5.0** とする(1.4.2 の Bun は tsrepl の子プロセス起動で panic し 1.5.0 で解消、managed 一式の同梱 Bun も 1.5.0)。
- Bun 1.4 系の `bun build --compile` は安定しており、Pi 上流自体がコンパイル Bun バイナリを配布している実績がある。spirits の通常起動役はこの経路を使わず、POSIX sh の入口 + 埋め込み JS payload を一式の Bun で実行する。移行専用の Bootstrap だけをコンパイルする。

## 3. 全体アーキテクチャ

```
┌─────────────────────────────────────────────────────────┐
│ ~/.spirits/bin/spirits  (起動役、Pi のソースを含まない)   │
│  ├─ 一式を検証して同梱 Bun で cli.js を spawn            │
│  ├─ 環境の既定値 (agent dir、テレメトリ無効化)          │
│  └─ 自己更新 (実行ファイル → その版の managed 一式)     │
│        │ -e current/spirits-extension.js                 │
│        ▼                                                 │
│ 公式 Pi (current の npm ツリーの cli.js、変更しない)     │
│  ├─ agent loop / LLM プロバイダ I/F                     │
│  ├─ TUI / セッション永続化 (JSONL)                       │
│  └─ Extension API                                        │
│       │ registerTool / registerVirtualModel / appendEntry │
│       ▼                                                  │
│  packages/spirits (拡張 bundle、本プロジェクトの中核)    │
│  ├─ repl/   永続 TS REPL(Bun.Transpiler + node:vm)      │
│  ├─ rlm/    子エージェント起動(SDK createAgentSession)  │
│  ├─ guard/  bash 実行の分類と遮断(案内のみ)             │
│  ├─ harness/ goal / memory / skill CRUD / code-mode      │
│  ├─ routing/ spirits/auto の role 振り分け               │
│  ├─ verify/ 検証レポート保存(連番・保存督促)             │
│  └─ managed-pi/ update/ (導入・検証・自己更新)          │
└─────────────────────────────────────────────────────────┘
```

配布物は 2 層に分かれる。通常の起動役は POSIX sh の入口に自己完結の JS payload を埋め込み、一式の検証済み Bun で実行する。ホストのソースを運ばない。ホストは `~/.spirits/managed-pi/releases/<set-id>/pi/node_modules/` の npm 依存ツリー (`@earendil-works/pi-coding-agent`) が提供し、同じ set の同梱 Bun (`<set>/bun`) で動く。実行ファイルと同じディレクトリには何も置かない。

責務の分離(Prime Agent の設計を踏襲):

- **ホスト(公式 Pi + spirits 拡張)**: プロバイダ呼び出し、セッション永続化、子エージェントのライフサイクル、深度制限、コスト集計、権威ある状態の保持
- **REPL(モデルに見える実行面)**: 作業用変数・状態の保持、ホスト提供関数の呼び出し、標準出力の捕捉

実行面は 4 つに分かれ、行き先を規則が 1 か所ずつ決める。`read` / `edit` / `write` はファイルの面、`bash` は 1 回の起動で終わり出力を自分で読む面、`tsrepl` は出力をコードで扱う処理と使い捨てのコードの面、python は実行面として置かない。選び方の基準は tsrepl の `promptGuidelines`(pi が `<rules>` に並べる 4 項目)に置き、コードモードのプロンプトは同じ配列をそのまま埋め込む。`guard/` は `bash` の呼び出しを `tool_call` で受け取り、分類に該当すればその呼び出しを実行せずに理由を返す。理由は分類 ID、行き先の 1 文、`SPIRITS_ACTION_GUARD=warn|off` で切り替えられる旨を含める。プロンプトへの注入、メッセージの破棄、後続ツールの取り下げはしない。判定の語彙と実測の詳細は `packages/spirits/README.md` のガードの節に置く。

Prime Agent ではホスト(どもの TS)とカーネル(Python)間を Jupyter comm の RPC で接続していたが、spirits では同一 Bun プロセス内のため、**RPC 層は廃し、REPL の vm コンテキストへ async 関数を直接注入**する。

## 4. コンポーネント設計

### 4.1 spirits-repl(永続 REPL)

モデルに公開する主力ツール。`pi.registerTool()` で登録し、パラメータは TypeBox スキーマで `{ code: string, timeout?, description? }`。

実行パイプライン(1セル):

1. **トランスパイル**: `Bun.Transpiler({ loader: "ts", target: "bun" })` の `transformSync()` で TS → JS。外部依存(esbuild/jiti)は持たない
2. **実行**: `vm.createContext()` でセッション開始時に生成した永続コンテキストに対し `script.runInContext()`。トップレベル await はセル全体を async IIFE で包んで吸収し、セルをまたいで残るのは `globalThis` への代入だけとする
3. **戻り値**: `return <式>` または `out(<式>)` の値をツール結果へ返す(Phase 1 の明示方式。最終式の自動捕捉は Phase 2、4.2 参照)
4. **出力捕捉**: コンテキストへ注入した `print()` 等で標準出力をバッファリングし、ツール結果に同梱。上限超過時は truncate(先頭・末尾を残す)
5. **エラー整形**: vm のスタック(`tsrepl-cell.js` のフレーム)を変換後コードの行番号へマップし、「エラー内容 + 次に試すべき修正」の actionable なメッセージに整形して返す(Pi の拡張ガイドラインのエラー指針に準拠)

コンテキストへ注入するホスト関数:

| 関数 | 役割 |
|---|---|
| `rlm(prompt, opts?)` | 子エージェント起動(§4.3)。Phase 1 は同期で最終回答を返す |
| `goal()` / `note(text)` | ゴール表示 / メモリ追記(appendEntry 経由でセッション永続) |
| `use(spec)` | 動的 import ヘルパ(§4.2) |
| `tool(name, args)` | 呼び出し可能なツールの実行(`ctx.executeTool` 経由。`tsrepl` 自身は除く) |

### 4.2 セル評価ルール

段階的に実装する。

- **Phase 1(明示方式)**: 最後に評価したい値を `return` または専用の `out(value)` で返す。import は `const m = await use("mod")` のみ許可。構文解析を持たず堅牢に動く
- **Phase 2(パーサ導入)**: 軽量パーサで末尾の式文を検出し自動で `return (...)` に書き換え。セル先頭の `import` 宣言を検出して `use()` 呼び出しへ変換
- `vm.SourceTextModule` による真の ESM セル実行は、Bun 1.4 系での実機検証が完了するまで採用しない(文書間で実装状況の記述が矛盾するため)

import 許可範囲:

- 許可: 組込モジュール(`node:*`, `bun:*`)、作業ディレクトリ(cwd)配下に収まる相対パス
- 不許可(既定): ベア指定子(バイナリ同梱の依存)、絶対パス、cwd 外、リモート URL。M1 では opt-in を設けない(同梱依存と URL は M2 以降で検討)

### 4.3 rlm(再帰エージェント)

- Pi はサブエージェントを意図的に内蔵しないが、SDK の `createAgentSession()` でプロセス内に独立した `AgentSession` を生成できる。`rlm()` はこれを包む薄いラッパとする
- **Phase 1(同期,確定)**: `await rlm(prompt)` が子の最終回答を直接返す。深度・上限はホスト関数のクロージャに保持し、`opts.maxDepth` はルートからの絶対深度で引き下げのみ(継承値を超える値は継承値へクランプ)。深度が上限以上のセッションからの呼び出しは、上限値を含むガイダンス付きエラー
- 子は `SessionManager.inMemory()` で生成し、cwd とモデル(親に thinking level があればそれも)を継承する。子の有効ツールは `tsrepl` だけで、拡張・skill・プロンプトテンプレートは読み込まず、AGENTS.md などのコンテキストファイルは読み込む。認証は親と同じエージェントディレクトリと環境変数に限り、`--api-key` と拡張が登録したプロバイダは継承しない
- 同じ REPL からの `rlm` は `parallel` 未指定または `false` なら直列に実行する。`parallel: true` は読むだけの子を最大 4 つまで同時実行し、5 つ目からは空きを待つ。直列呼び出しと `parallel: true` の呼び出しは互いに待ち合わせない。親セルの abort(timeout を含む)は子へ伝播し、abort の完了を待ってから子を破棄する
- 1 呼び出しあたりの子のモデル発行ツール呼び出しは既定 100 回で打ち切り(101 回目)、部分テキスト付きの途中結果サマリを返す
- コスト・トークン集計は `rlm_usage` カスタムエントリとしてルートセッションへ記録する(`depth` は子の深度、`tokens` / `cost` / `durationMs` / `outcome` を持つ)
- **Phase 2(非同期 fan-out)**: Prime Agent 流の「即時ハンドル返却 + 後から `agent_message` で回収」。2026-12-16 の判断ゲートで No-Go 確定、実装しない(使用実感の指標集計は docs/decisions/m5-gate.md)

### 4.4 Continual Harness 相当

「エージェントが自分のプロンプト / スキル / メモリを改善できる」機構を、Pi の既存機構の組合せで実装する(M4 で確定。詳細は `spirits-m4-harness.md`):

- **メモリ**: セッション横断で残したい事実は `note(text)` で `~/.spirits/agent/memory/notes.md` へ追記し、`spirits_memory` カスタムエントリでも記録する。エージェント開始ごと(プロンプトごと)に `memory/` 直下の `*.md` の要約をシステムプロンプトの `spirits_memory` セクションへ注入する(`notes.md` は末尾、ほかは先頭。本文全体を文字数上限以内に収め、超えるときは整理候補、`notes.md`、ほかのファイルの順に残し、`notes.md` は古い行から省く。上限は `SPIRITS_MEMORY_CHAR_LIMIT` などで設定)。`notes.md` だけは TUI セッションの開始(`startup` / `new`)に裏で自動整理する(行数が抜粋の 2 倍を超え、かつ前回の整理以降の追記が抜粋の行数以上のとき。原文は `memory/archive/notes-<時刻>.md` に保存し、統合と削除の 2 操作をモデルに決めさせて spirits がファイルを書き換える。成否は 1 行で知らせる)
- **スキル**: `~/.spirits/agent/skills/` 配下の `SKILL.md` を codemode ツールで CRUD する。モデルには宣言せず、`tool(name, args)` と `goal` / `note` のツール説明の案内で伝える
- **同梱スキル**: バイナリに同梱したスキルは起動時と `/reload` 時に `~/.spirits/agent/bundled-skills/<spirits 版>/` へ書き出し、`resources_discover` の `skillPaths` で pi のスキル探索へ供給する。`sprt-opsx-intent` は propose の run で、依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項を対象 change の `intent.md` に固定する。`sprt-opsx-verify-deep` の再検証モードのレポートは `### 失敗の型` を常備する (`### verify1 との突き合わせ` の後ろ、`### 次の手順` の前): 前回の CRITICAL のうち今回の再検証で指摘が正しかったと確かめたものだけを、型の名前・工程・次に避ける 1 文・前回レポート ID の 4 項目を ` | ` で連結した形で 1 件 1 行、無くても「なし」。通常モードのレポートには入れない。利用者の `skills/` に同名スキルがあれば利用者版が優先され、同梱版はスキップされる(衝突警告が出る)。`SPIRITS_BUNDLED_SKILLS=0` で書き出しと供給を無効化する。書き出しのたびに現行版ディレクトリの更新時刻を更新し、現行版以外のディレクトリは 7 日以上更新がない場合にだけ best-effort で削除する。書き出し失敗時はそのセッションで供給しない。`spirits_skill_save` / `spirits_skill_delete` は同梱領域を変更・削除しない。判定は書き込み先・削除対象の実体パス(`realpath`)と同梱 root の実体パスを比較して行い、`<agentDir>` が symlink を経由する場合や相対パスで与えられた場合、`skills/` 自体が同梱ディレクトリへの symlink である場合も同梱物を保護する(symlink はリンクだけを削除する)。同梱内容の反映には spirits の再起動が必要で、`/reload` は実行中の版のツリーを書き出し直すだけである
- **プロンプト**: 既定の code-mode プロンプトを TS 定数として同梱し、`before_agent_start` の `systemPromptOptions.sections` に `spirits` として追加する。上書きは `~/.spirits/agent/prompts/spirits/code-mode.md`(変更前は `.bak`)。`opsx-propose` ステップの run では、同じ `sections` に `spirits_intent` を足し、proposal より先に `intent.md` を作る指示と、pi が読み込んだ有効な `sprt-opsx-intent` の `SKILL.md` 本文・場所を置く(他のステップと `SPIRITS_BUNDLED_SKILLS=0` では足さない)。同じ `sections` の `spirits_failure_patterns` に失敗の型を足す(`harness/openspec/failure-patterns.ts`)。供給源はプロジェクトの保管 `openspec/failure-patterns.md` で、既存の OpenSpec CLI 解決が示すプロジェクトルートの `openspec/` 直下 (cwd 基準の決め打ちではない)。行は 1 型 1 行の ` | ` 区切り 5 項目 (名前・工程 propose/review/apply・避け方 1 文・出現 change 名 (= 回数)・最後に出た日) で、読めない行は他所を止めずに捨てる (`shared/failure-patterns.ts`)。opsx-propose・sprt-opsx-review-change・opsx-apply はその工程に効く型から日付新しい順 10 → 回数多い順最大 5 の名前 + 避け方 + 注意 3 文の節を受け、深い検証 (sprt-opsx-verify-deep) は工程・件数で絞らない全行の名前一覧だけを受ける (再検証レポートの型名の選択にだけ使い、指摘・判定の根拠にしない)。briefing を持つ `/spirits-apply` の塊には独立の節を入れない (固定分が運ぶので §4.9 参照)。ファイル不在・0 件・読めない・供給先でないステップでは何も足さない。handler は throw しない
- **意図の表示**: `opsx-propose` ステップの run の終わりに、対象の `intent.md` の全文を Markdown で描画するトランスクリプト entry を TUI へ 1 回出す(TUI のみ、1 つの propose で 1 回)。対象は run のあいだに観測した read / write / edit のパスを先に探し、観測が無ければ入力の第一引数を `openspec status` の `changeRoot` に照合する best-effort の補助で決める。entry はカスタム entry なので LLM の文脈に入らず、RPC / print / json では何も追加せず、同梱スキルの有効さに依存しない。解決も読みも失敗したら何も出さず、run は失敗しない
- **OpenSpec 導入**: `PATH` 上の `openspec --version` を 1 プロセス 1 回だけ実行して導入を判定する（素の semver でない出力・実行失敗・2.1.0 未満は未導入）。読み込み済みの SKILL.md から手順ごとの prompt template を `<agentDir>/bundled-prompts/<集合識別子>/<名前>.md` に書き出し、`resources_discover` はそのファイルを 1 本ずつ `promptPaths` に並べる（集合識別子は `<相対パス>\0<バイト列>` を辞書順にしたものの SHA-256。集合が変われば置き場も変わる）。説明は読み込んだ frontmatter を使い、本文の末尾には既存テンプレートと同じ引数欄を足すので `/opsx-propose add-example` の引数が届く。spirits 由来でない同名 prompt が既にある名前は供給しない。対話 TUI の初回起動で、CLI が `no_openspec_root` を明示したディレクトリに限って `openspec init --scope global --tools pi` を実行してよいか 1 度だけ尋ね、同意が無い・無応答のディレクトリは `<agentDir>/openspec-bootstrap.json` に記録して以後聞かない。祖先に `openspec/` がある、プロジェクトに OpenSpec の旧生成物がある、`~/.agents/skills` が既にスキルを持つ、のいずれでも実行せず手動セットアップを案内する。 spirits が裏で起動するプロセスには `OPENSPEC_TELEMETRY=0` を渡す（親の環境と OpenSpec のユーザー設定は変えない）。配置は起動役の `spirits openspec install` が公式 `Fission-AI/OpenSpec` の release から draft と prerelease を除き、`published_at` が 172800 秒以上前の最新 stable を選び（メジャー版の上昇は制限しない）、その release の `openspec-linux-x64.tar.gz` を同じ release の `SHA256SUMS` の該当 entry の digest と照合できたときだけ中身の `openspec` を `~/.spirits/bin/openspec` へ置く。選択版と digest は実行時の解決結果で、配布元の URL と digest は定数にしない。照合済みでも展開した `openspec` がシンボリックリンクなら置かず、リンク先も触らない。解決・取得・検証・展開・配置のいずれかが失敗しても既存ファイルはそのまま。起動役の公開 `--help` は動的取得対応の標識 (定数 `OPENSPEC_DYNAMIC_HELP_MARKER`) を含み、インストーラは本体と managed 一式を置き終えた経路と最新で配置を省略した経路の終わり、自己更新は置換・同版 no-op・stable より新しい版の no-op の各成功経路で managed 導入の後、同じ取得処理を自動で呼ぶ。対応有無の基準は標識がその help に出るかで、インストーラは配置した起動役、自己更新は実行中の起動役が基準 (自己更新は更新前の実行中の本体に配線されているので、非対応の旧起動役の初回更新は何も取得せず既存 CLI を保ち、次の対応版での更新から取得する)。自動取得が置換してよいのは配置先の実行可能な通常ファイルだけで、実行不可能な通常ファイルとシンボリックリンク (リンク先が消えているものを含む) は要求すら出さず保持する。自動の取得失敗は警告にとどまり、インストーラと `spirits update` の終了コードを変えず、本体の配置と managed の導入をやり直さない。通常起動と裏での更新確認は OpenSpec の releases と archive を要求しない。無効化は `SPIRITS_OPENSPEC=0`
- **意図編集 HTML**: propose の正常完了後に `intent.md` と同じディレクトリへ `intent.html` を書き、ブラウザで編集した全文を `/spirits-intent-apply` が LLM を経ずに `intent.md` へ戻す。正本は `intent.md` で HTML はその作った時点の写しであり、同じ名前で毎回上書きしてそのパスを 1 回だけ通知する(TUI のみ、`agent_before_settle` で結果を記録し `agent_settled` で中断でもエラーでもないと確かめた後)。配信できているときは、同じ通知にマシン IP の `http://<ip>:4738/<change>/intent.html` も入る。対象は意図表示と同じ追跡器 (`harness/intent/target.ts`) で決め、`openspec` CLI が返す change ディレクトリの `intent.md` と一致するときだけ書き、CLI の答えは run をまたいで保持しない。HTML は外部の CSS・JS・フォント・画像を読まない 1 ファイルで、編集欄は 4 項目 (Anchor・やること・やらないこと・完了条件・未決事項のうち原文を除く 4 つ)、依頼の原文は表示のみとしその下に「追加の依頼」欄を置き、行数 (4 つの欄の空行を除くすべての行。欄に節の見出しは入らないので `#` 始まりも本文として数える。上限 60) を入力中に表示して超過は警告だけにする。作った時点の `intent.md` の SHA-256 を改版標識として埋め込む。貼り付け用の文は 1 行目 `/spirits-intent-apply <change>`、2 行目 `sha256: <値>`、続いて全文をフェンスで囲んだもので、組み立ては `harness/intent/paste.js` の純関数 1 本に置く(HTML には text import、テストには module import。同じ specifier を 1 ファイルで混ぜるとバンドルが壊れるため使う側を分ける)。apply は形・change の解決・改版標識・見出し 5 つの順序(見出しの走査はフェンスの中を見ない)・依頼の原文の不変(disk の節を前方に保ち有効なフェンス 1 個の追記まで、正規化はしない)を確かめてから書き、どれか満たさなければ何も書かず理由を通知し、原文の不一致では `intent.md` を直接編集するよう案内する。成功時はその SHA-256 から `intent.html` も作り直し、次の手順 `/opsx-update <change> …` を 1 行入力欄へ入れて送信はしない。HTML の作り直しだけが失敗しても `intent.md` は戻さず、成功時とは別の通知を出す。意図表示の購読が無い run では HTML も作らない。解決できない・一致しない・対話モードでない・読めない・書けないときはファイルも通知も出さず、run を失敗させない
- **レビュー結果 HTML**: `sprt-opsx-review-change` の run が正常に終わると、その run の最終回答から `review.html` を同じ change ディレクトリへ書く。意図のそれと同じ 1 ファイル・外部リソース無し・書き戻し無しの形ですが、正本を写すのではなくレビュー結果そのものを載せるので、節は機械的な指摘の一覧・判断事項の radio 群・レビュー結果の全文の 3 つで、意図は読み専用の表示 (作った時点の `intent.md` 全文と `intent.html` への相対リンク。無い・通常ファイルでない・開けないときは「intent.md なし」としてリンクも出さない) だけで編集欄は無い。対象は run を開いた入力の第一引数が決める (step 名が REVIEW_STEP_NAME のときだけ)。ブラウザ側の「修正用の文を作る」は `harness/review/paste.js` の純関数を同じ text import で呼び、1 行目が `/skill:openspec-update-change <change>` の文を組み立ててテキスト欄と状態表示を更新するだけで、コピーは別のボタンの操作 (クリップボードに書き、使えなければ全選択) であり、送信はしない。意図の改訂は引き続き intent.html と `/spirits-intent-apply` が担う。配信は意図ページと同じ 1 個の待ち受けが `intent.html` と `review.html` の両方に答え、レビュー側は待ち受けを起こさず読み取るだけ。レビューページの配信条件も意図ページと同じ (同じ待ち受け・同じ `SPIRITS_INTENT_HTML_ADDRESS` / `SPIRITS_INTENT_HTML_PORT`。専用の環境変数は持たない)。対象が決まらないとき (第一引数が無い、そのうしろに `--store` が付く、CLI がその名前を解決できない) は何も書かずにその旨を 1 回だけ通知し (第一引数のうしろに `@file` と指示文が続く修正ラウンドの入力では書く。store だけが書き込み先を別リポジトリへ移す引数だから)、読み書きと生成の失敗は通知を出さない — 書き込みを始める前の失敗は何も変えず、書き込みを始めた後の失敗は成功の通知を出さないが既存の内容は保証しない (`intent.md` が読めない場合は「intent.md なし」としてページを作ることを止めない)。その位置に通常ファイル以外が置かれている場合と、`review.html` が別のファイルとハードリンクで実体を共有している場合の結果は保証しない。どちらも run を失敗にせず、レビューの書き込み・読み取りは `shared/regular-file.ts` の `O_NOFOLLOW` で最終シンボリックリンクを追わない開き方を使う (配信側の読みも同じ部品。意図ページ自身の書き込みは直接の `writeFile`)
- **子セッション**: メモリ・スキル・プロンプトは自動配線しない。子へ渡す情報は親が `rlm` の prompt に含める
- **既存参考実装**: `pi-agenticoding`(spawn / notebook / handoff の文脈管理プリミティブ)を設計参照とする。必要になれば依存として取り込む

### 4.5 コマンド・配布構成(確定)

**配布形態: POSIX sh の起動役 + 埋め込み JS payload + 移行専用 Bootstrap + curl install.sh、ターゲットは Linux x86_64 のみ**

#### 起動役 JS の実行と環境隔離

- 通常の起動役は `packages/spirits/bin/installed-spirits.ts` から生成する。entry point が明示的な `LauncherContext` (`source` / `installed`) を与えるので、ビルド時の `SPIRITS_VERSION` だけで compiled と判定しない。ソース実行の `packages/spirits/bin/spirits.ts` は自動取得・自己更新・OpenSpec 配置を拒否したままにする
- シェル入口は JS より前に、期待する set id と `<set>/bun` / 空の `<set>/bunfig.toml` の digest、旧形式/現行形式を区別する最小限の `installed.json` を検査する。欠落・旧形式だけが取得・導入できる installed release の Bootstrap に委譲し、現行形式の runtime 改変はネットワークや helper 取得を使わず拒否する。その他の破損は JS 内の `verifyManagedSet()` に委ねる
- JS は一時ファイルに書き、`<current>/bun --no-env-file --config=<current>/bunfig.toml run <一時 JS> -- <引数...>` で実行する。Bun がスクリプト後の先頭 `--` を消費するため、呼び出し側の `--` を保つ挟み込みの `--` を付ける。引数・stdin・終了コードを保ち、一時ファイルを通常終了とシグナル終了で掃除する
- 起動役 JS と host の双方で、利用者のプロジェクトの `.env` / `.env.local` / `.env.<NODE_ENV>` と `bunfig.toml` の preload を読み込ませない。完全一致の `spirits managed-pi repair` だけは、壊れた Bun でも検証済み Bootstrap の既存 repair 経路を使う

#### ビルド

- `scripts/build-managed-pi-inputs.ts` で `bun.tgz` などの managed 入力を先に生成し、`scripts/build-binaries.ts` で通常の起動役をコンパイルせずシェル入口と JS payload を生成する。移行専用の `spirits-bootstrap-linux-x64` だけをコンパイルする
- ターゲット(v0.3 で確定): **Linux x86_64 のみ**。macOS / Windows は今回の実装範囲外

| ターゲット | バイナリ名 |
|---|---|
| `bun-linux-x64` | spirits-linux-x64 |

- 非対応 OS からの install.sh 実行は、検出時点で「このバージョンは Linux x86_64 専用」と明示して終了する
- macOS / Windows 対応が将来必要になった場合は `--target` の追加と CI ジョブ追加のみで拡張可能な構成を維持する
- 利用者が用意する Bun / Node / npm は不要。通常起動と host は一式の検証済み Bun を使い、初回 preparation はチェックサム検証済みの Bootstrap を使う
- ビルドは `scripts/build-binaries.ts` が `packages/spirits/bin/installed-spirits.ts` を JS payload として `Bun.build` し、`packages/spirits/bin/bootstrap-helper.ts` だけをコンパイルする。Pi の `dist` も、ワークスペースのソースを解決する `paths` も使わない。実測として、ビルドした `dist/spirits-linux-x64` に `createAgentSession` と `InteractiveMode` の文字列は現れない
- 拡張 bundle は `scripts/build-managed-pi-inputs.ts` が `packages/spirits/tsconfig.json` でビルドし、`HostDescriptor.extensionExternals` (`@earendil-works/pi-coding-agent`、`@earendil-works/pi-tui`、`typebox`) を外部のまま残す。ホストが解決する instance を二重に持たせないため
- テーマはホストの artifact が提供する。リリースは旧版の自己更新との互換用に `dark.json` / `light.json` と `.sha256` を添付し続けるが、現行の起動役・インストーラ・自己更新は使わない(実測: インストーラは dark.json を要求しない)

#### バージョンゲート

- **開発時(Bun 直実行)**: 起動時に `Bun.version` を検査。`< 1.4.0` は起動拒否、`< 1.5.0` は警告
- **インストール済みスクリプト**: runtime は一式の検証済み Bun なので開発用ゲートを適用しない。**CI のビルドジョブで Bun >= 1.5.0 を固定**し、リリースノートに一式の Bun バージョンを記載する
- 起動役は `PI_SKIP_VERSION_CHECK=1` を設定し、pi の最新版確認と更新通知を抑止する。`spirits --version` / `-v` は埋め込んだ spirits バージョンと、実際に起動役 JS を実行した一式の Bun が報告するバージョンを表示する。`spirits update` は最新 stable `spirits-v*` の解決、SHA256 検証、インストール先と同一ディレクトリの一時領域からの rename による自身の置換を行う。置換対象は実行中の `process.execPath`（一式の Bun）ではなく、既存の home/install dir 定数から解決した `$HOME/.spirits/bin/spirits` である。シェル入口は自己更新形・拒否形・先頭 `--` の透過を事前に分類し、`PI_OFFLINE` の self-update 拒否を helper 取得・Release 解決・ダウンロードより前に行う。更新後の managed 一式導入は既存契約のまま行う

#### install.sh

`curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh` 形式(`main` の版が配られる)。処理内容:

1. `uname -s` / `uname -m` でプラットフォーム検出。Linux x86_64 以外は非対応メッセージで終了
2. バージョン決定: `VERSION=0.1.0` 形式の指定があればタグ `spirits-v0.1.0` を使う。無ければ Releases API の一覧(`per_page=100`)から draft と prerelease を除き、`tag_name` が `spirits-v` で始まる先頭を latest として使う(pi の `v*` リリースは除外される)
3. **SHA256 チェックサム検証を必須**とする(チェックサムファイルも Releases に同梱)。検証失敗時は配置しない
4. 配置先: `~/.spirits/bin/spirits`(root 不要)。PATH 未通しの場合は shell rc への追記行を案内し、rc は自動編集しない
5. 成功時に利用開始コマンドと、実行環境の `bun --version` を参考表示する(無ければ拡張の依存解決に別途 Bun が必要な旨)。`bun` の有無で成否は変えない
6. `--uninstall` 相当はバイナリとデータディレクトリの削除案内を出力

冪等性を持たせ、再実行でアップグレードとして動作させる。バージョン部に `-` を含むタグ(例: `spirits-v0.3.0-rc.1`)の Release は prerelease として公開し、latest 解決から除外する。ダウンロードと検証は `$INSTALL_DIR/.spirits-tmp-<pid>/` で行い、rename で配置する。失敗時と SIGINT / SIGTERM 時は一時ディレクトリを削除し、開始時には終了済み PID の残骸だけを削除する。`VERSION` を指定しない latest 解決ではインストール済みの `--version` を確認し、同版ならダウンロードを省略して up to date を表示する。修復や意図的な再配置には `VERSION=x.y.z` を指定する。起動時チェック・自動更新は持たず、更新は `spirits update` と install.sh の再実行の 2 経路。

#### ユーザ拡張のロード

インストール済み起動役利用者も `~/.spirits/agent/extensions/` 配下の拡張を利用可能とする(`SPIRITS_CODING_AGENT_DIR=~/.spirits/agent` により、pi の拡張探索先をインストール先 `~/.spirits/bin/` と分離する)。実行基盤が Bun のままなので TS 拡張はネイティブ import でロードできる。配布バイナリではパッケージマネージャを内包しないため、拡張の依存解決が必要な場合は Bun インストールを案内する。依存不足の外部拡張があると、起動時に拡張パス付きのエラーを stderr に出して非ゼロで終了する(上流の Bun 環境における拡張インストール問題と同種の制約として README に明記)。

### 4.6 製品 identity

製品名・実行環境識別・送信名義を spirits に揃える。対象は CLI 表示、TUI ヘッダ、agent dir、テレメトリ。実装の詳細と代替案は `openspec/changes/add-product-identity/design.md` を参照。

- **identity の overlay**: 起動役は導入済みの npm package root (`<set>/pi/node_modules/@earendil-works/pi-coding-agent/package.json`) に `piConfig.name = "spirits"` を書く (`configDir` 未指定なら `.pi`)。ホスト自身に env で名前を押し付けず、配布物の manifest を overlay することで、ホストが自分で読む identity を spirits に揃える。overlay 後の package.json も検証対象で、壊れた一式は起動しない
- **設定ディレクトリ**: `CONFIG_DIR_NAME` は `.pi` のまま維持する。project 設定・skills・prompts・extensions は `.pi` から読み、リポジトリの `.pi/` 開発リソースと上流エコシステムの互換を保つ
- **agent dir**: `ENV_AGENT_DIR` は `APP_NAME` から派生し `SPIRITS_CODING_AGENT_DIR` になる(**BREAKING**: 旧 `PI_CODING_AGENT_DIR` は読まない)。既定は `~/.spirits/agent/` で、env-defaults が未設定時に設定する。設定・認証・セッション・拡張の保存先は変わらない
- **TUI ヘッダ**: spirits 拡張が `session_start` で `ctx.ui.setHeader` を呼び、最上部から ASCII アート(4 行)・ワードマーク・`resolveSpiritsVersion()` のバージョン・キーヒント・オンボーディング文をこの順で表示する。ASCII アートの本文と行別のテーマトークン割り当ては `colorful-startup-mark` が正本で、ビルトインテーマでは truecolor / 256 色のどちらでも 4 行の解決後の色が互いに異なることが要求される(行の順序は `product-identity`)。`quietStartup: true` 時はヘッダを設定せず、起動ヘルプの展開キーに `setExpanded` で追従する。アート以外の色もテーマトークン(`accent` / `dim` / `muted`)を使う
- **テレメトリ**: env-defaults が `PI_TELEMETRY=0` を既定にし、pi.dev への install レポートと pi 名義の attribution ヘッダを送らない。有効化は `PI_TELEMETRY=1` の明示指定のみで、settings.json の opt-in は既定の無効化に上書きされて効かない
- **CLI 表示**: オーバーレイした identity をホスト自身が読むので、ホストの help・起動行・エラー文は spirits を名乗る。実測では管理下の host 実行ファイルの `--help` が `spirits - AI coding assistant with read, bash, edit, write tools` を出し、`-- --version` は `1.12.0` を返す (ホストの版)。起動役自身の `--version` は `spirits <spirits 版> (Bun <bun>)` で、 spirits 自身の最新 stable を解決する
- **ヘッダの描画**: 起動時のアートは spirits 拡張がホストの header API を通して描く (`installBrandingHeader`)。行別の色は theme token を解決して使うため、テーマはホストの artifact 側のもので動く

ホスト側の表示・テレメトリ・provider ヘッダは、オーバーレイと `PI_TELEMETRY=0` の既定値で寄せる。ソース差分は作らない (§5)。

### 4.7 dual-model-routing(ロール別モデル振り分け)

OpenSpec ワークフローのうち変更レビューと深い検証の 2 ステップだけ強いモデルで走らせ、ほかは既定モデルで走らせる。利用者は 1 つのモデルを選択したままにし、手動のモデル切り替えとその戻し忘れをなくす。実装詳細と代替案は `openspec/changes/add-dual-model-routing/design.md` を参照。

- **virtual model**: spirits 拡張が `pi.registerVirtualModel()` で `spirits/auto` を登録する。登録は拡張ロード時に行い、`/reload` でも失われない。既定モデルの変更も自動選択もしない
- **設定**: strong の対象は settings.json の `models.strong`(`"<provider>/<modelId>"` または `"<modelId>"`)。Pi の `Settings` 型は変更せず、未知キーを保持する既存挙動を `packages/spirits/test/pi-runtime/` で固定する
- **ロールフェーズ**: 拡張メモリ内の 1 値の状態機械。`input` イベントで `/skill:sprt-opsx-review-change` と `/skill:sprt-opsx-verify-deep` を検知して strong へ入り、`agent_settled` で `aborted` の真偽に関わらず normal へ戻る
- **フォールバック**: strong 未設定は無警告。設定済みで使えない場合は normal へ寄せて `ctx.ui.notify` を run 内 1 回。normal は既定 provider + 既定モデル、解決できなければ直近の成功レスポンス、どちらも無ければリクエストをエラーで終わらせる
- **ロールの実装は拡張側**: ホストの `ModelRoute.role` は設定せず、role の記録・復元・表示は spirits の状態だけを正にする。ホストが所有する virtual model の状態 entry へ拡張は書き込まない
- **バッジの意味**: 直近のリクエストが通ったロール。スキル起動直後と終了直後は 1 リクエスト遅れる。表示は拡張の status 行で、ホストの footer は使わない (`/spirits-role status` で routing・lock・step・解決結果を表示できる)
- **層**: `packages/spirits/src/routing/` は `spirits:routing` 層として [`docs/architecture/convention-registry.md`](architecture/convention-registry.md) に登記し、依存先は `spirits:shared` とホスト (`host:pi-coding-agent`) に限定する

ホストへのソース差分は作らない。挙動が必要なら拡張 API か overlay で実現し、API が足りなければ不足を限定互換として記録し、ホストの版更新で解決する。

### 4.8 検証レポート保存(`verify`)

`/opsx-verify` と `/skill:sprt-opsx-verify-deep` の最終レポートを、検証対象として固定された変更のディレクトリ直下へ連番の新規ファイルとして保存し、保存されるまで検証を完了として扱わない。保存手段の公開は検証ステップの開いたあいだだけで、強制はホストの拡張 API だけで行う(OpenSpec 生成のプロンプトに依存しない)。

- **run 終端の画面表示**: 保存手段が成功した run は、その終端(`agent_before_settle`)で保存先ファイルを disk から読み戻し、LLM のコンテキストに入らない session entry として本文を描く(`verify/transcript.ts`。`intent.md` の表示と同じ仕組みで、本文は画面境界で制御文字を無害化し、ファイルは変えない)。描く本文は系列で分かれる: 深い検証 (`d-verify<N>.md`) は折り畳み時 (host 既定) に読み戻し本文から機械的に抜き出した要点を描き、展開操作 (Ctrl+O) で保存済みファイルの全文を描く。見出しは折り畳み時のみ「(展開操作で全文)」を添える (`VERIFY_REPORT_TRANSCRIPT_COLLAPSED_SUFFIX`)。見出しの保存先パスも外部由来として `escapeTerminalControlChars` を一度だけ通し、折り畳みと展開で同じ値を使う。生成時点で既に展開されている entry は最初から全文を描く。既定の検証 (`verify<N>.md`) と要点を持たない旧セッション記録は展開状態にかかわらず全文のまま。要点の構成は 判定 → 「判断: 利用者の判断が要る」SPEC の entry (問いと選択肢の行をそのまま) → CRITICAL・SPEC・WARNING・未検証の 1 件 1 行 (ID と要約。取れなければ ID のみ) → SUGGESTION と判定に数えない指摘の件数 → 次の手順 → `### 修正指示` をフェンスごと原文。判定または指摘の節が無ければ要点を作らず全文を表示する (`verify/digest.ts`)。予算 2500 文字で測るのは要点の合成文だけ (ブロック見出し・保存先パス・修正指示を除く) で、超過は WARNING を件数+ID の 1 行へ統合し、それでも超えれば切らずに出す。正常に終わったレビュー run はさらに、最終回答の後ろに別の要点 entry を 1 本出す (`harness/review/digest.ts`。総評 → 利用者の判断事項 Q (問いと全選択肢) → 指摘の 1 件 1 行 (ID・重大度・「問題」。無ければ ID のみ)。超過は Major・Minor を同一形式の 1 行へ統合。総評または指摘の節が無ければ出さない。review.html を書かない run でも出す。renderer は `expanded` を無視し、見出しの change 名と本文も制御文字を無害化する)。節の読み取りはレビュー HTML と共通 (`shared/markdown-sections.ts`。見出しはフェンスの外側だけで検出し、本文は元の文字列から切る)。TUI 限定で、RPC / print / json では entry を増やさない(RPC と JSON の全文保証はツール結果イベントが運ぶまま、print は保存のみ)。頻度は 1 run に高々 1 本で、同じ run で複数回保存したら最後に保存したファイルを出す。run の区別は識別子では数えない: 窓の**保存受受**(この run が保存した最後の保存先)を保存ツールが書き、`agent_before_settle` が読んで即消費し、`agent_settled` が成果を問わず消す。だから深い検証のようにステップが閉じたあとの run が保存しても、その run の終端に出る。本文がすでに画面へ出ている run では描画しない: spirits の自動保存、中断された run、保存に失敗して理由と本文を表示した run(その run 境界で spirits が同じ本文をフォールバック保存した場合も含む)。保存・連番採番・衝突防止・督促・自動保存・告知の規則は表示の導入で変わらず、表示が失敗しても保存結果と告知は変わらない
- **失敗の型の記録**: 再検証レポートの保存成功はプロジェクト保管 `openspec/failure-patterns.md` を更新する。置き場は既存の CLI 解決が示すプロジェクトルートの `openspec/` 直下で、fallback の保存先でも変わらない。保存の瞬間には何も書かず、成功した保存の本文 (ツール保存と自動保存、fallback が受けた分を含む) を run ごとに保持し、完了境界が中断なしで settled となった時点で対象が固定済み・store 未指定・冒頭の `- モード:` が再検証であることを確かめてから、各本文のフェンス外の実節から 1 レポート 1 度だけ反映する: 新しい名前を行に足し、同名列は change 集合と日付だけを更新 (同じ change の 2 回目で回数は増えない) し、他の行はそのまま。節が無い・「なし」のみ・通常モードのレポートは書かない。記録の失敗は 1 行の知らせだけで (対話は通知、非対話は stderr)、保存・表示・判定・run の成否を変えない
- **層**: `packages/spirits/src/verify/` は `spirits:verify` 層として [`docs/architecture/convention-registry.md`](architecture/convention-registry.md) に登記し、依存先の許可向きは正本の層表が正である(`spirits:routing` への依存は実行中ステップを読むみの参照)。run 終端のブロックは `Box` / `Text` / `Markdown` を描くため、`verify` は `host:pi-coding-agent` に加えて `host:pi-tui` も許可される(`pi-coding-agent` はこれらを再 export しない)

### 4.9 塊に分けた apply(`commands/apply-*.ts`)

`/spirits-apply [change名] [追加の指示]` は 1 つの OpenSpec change を `## 番号.` のタスクグループ 1 個ずつ進める。塊をまたいだ文脈の溜まりを防ぐため、塊の間には `/spirits-clear` と同じ会話境界を入れ、各塊はその change 自分のドキュメントとシステムプロンプトの節だけで走る。実装詳細は `openspec/changes/add-spirits-apply/design.md` を参照。

- **塊の単位**: `## 番号.` の見出し 1 個。マージも分割もせず、次は `openspec instructions apply --json` の追跡タスクが示す未完了を含む最初のグループ。全完了なら終了通知で終わり、CLI が読めない・未完了タスクを見出せないときは「完了と判定しない」断りで止まる
- **塊の起動**: `pi.sendUserMessage("/skill:sprt-opsx-apply <change> …", { expandPromptTemplates: true })`。人がその行を打つのと同じ経路なので、`opsx-apply` step が開き、その step の role と thinking をそのまま使う (新規の routing 分岐は作らない)。同梱版の出处は起動前に確かめる: `source === "skill"` かつ読み込みパスが `<agentDir>/bundled-skills/` 配下。同名の利用者版だけでは起動しない
- **run 対応付け**: 送出は pending に置いてから `before_agent_start` の user プロンプトの内容 (change 名と当該塊のタスク行の含有) で確認する。起動しなかった送出は次の settle 境界で解き、別 run の終端をその塊の完了として拾わない。応答は `agent_end` ごとに集め (1 塊で end は複数ありうる)、終端と成否は settle 境界 (`agent_before_settle.outcome` と `agent_settled.aborted`。中断・エラーでは全チェックでも次へ進まない)
- **節**: `before_agent_start` で orchestrator の状態を読み、固定分 (プロジェクトの前提 = 塊を選んだ CLI 応答の `context`・失敗の型ブロック (`### Failure patterns`。英語の見出しと注意文、apply 工程で選ばれた型の名前と避け方のみ原文のまま。0 件・読めないでは入らない)、intent.md・proposal・design・specs) → 可変分 (当該グループ・前の塊の要約・追加の指示) を `event.systemPromptOptions.sections` へ入れる。読めない文書はその分だけ欠ける。orchestrator が無い run (通常の `/opsx-apply` やほかの step) には節を入れない
- **進行ログ**: `<changeRoot>/spirits-apply-log.jsonl` への 1 行追記 (`shared/regular-file.ts` の `O_APPEND` + `O_NOFOLLOW`。末尾が改行で無ければ行区切りを補う)。リンクなった置き場は書きせず通知して次の送出を止める。読み直しは全行を走るので壊れた行は 1 件分だけ損なわれ、追加の指示と要約は最終行の種類と独立に復元する
- **まとめファイル**: 全タスク完了時、進行ログとその時点の CLI 応答から `apply-summary.md` を機械的に組み立てる。完了タスクは最終 CLI 状態の `groupOf` からも補い、`doneOutside` が無い手動完了も所属グループへ1回掲載する。`files`・`doneInChunk`・`doneOutside`・`summary` の型が不正なログ行は skip し、有効な行だけで作る。ファイルが不在なら `createRegularFileAtomically`、既存の通常ファイルなら `replaceRegularFileAtomically` で書く。進行ログが無い change では書かず、今までどおり完了の通知だけにする
- **要点ブロック**: まとめを書いたときだけ TUI にカスタム session entry を 1 本追加し、change 名・進捗・変更ファイル数・各グループの Deviations from design と Remaining issues・`apply-summary.md` の場所を描く。各ログ行の空・`None`・`なし` だけのラインを結合前に除き、残った文を空行区切りで結合してから項目を出す。表示前に `escapeTerminalControlChars` を通す。entry はモデルの文脈に入らず、TUI 以外では entry を増やさずファイルだけを書く
- **解除**: 別 entry が自分を含まない step を開いたとき、`/spirits-clear`、セッションの切り替え・分岐移動・終了。待機 (未完了申告・中断) は解除ではないが、その後の対話が同じグループを片付ければ 1 行追記して次へ進む
- **やらないこと**: verify・archive・git を自動では呼ばない (CLI の往復は塊の選択の 1 回だけ)。検証もアーカイブも人が決める
- **層**: `packages/spirits/src/commands/apply-*.ts` は `spirits:commands` 層の一部で、新しいディレクトリは作らない (`registry:layer-members` に新しい経路を足さない)。ホストへの import は公開 entry のみ。`harness` の同梱スキル定義は呼ばず、同梱ツリーの位置は entry が inject する (`ARCH-SPIRITS-LAYER`)

## 5. ホスト版更新方針

spirits は Pi をフォークしない。ホストは公式配布物であり、版の更新は「固定値をそろえて実測し直す」作業である。手順の正本は [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md)。

1. **変更の置き場所**: 新規コードはすべて `packages/spirits/` 配下。ホストのソース差分は常に 0 で、差し込み点は拡張 API と `piConfig.name` の overlay に限る
2. **固定値は 3 か所**: devDependencies の型の pin、`PINNED_PI` (Pi と Bun の版、Bun の npm パッケージ名)、`HostDescriptor` (package root・エントリーポイント・bundle のロード引数・環境変数名・host が第一引数で dispatch するコマンド語)。Pi の npm ツリーと同梱 Bun の tarball の SHA256、overlay の版と SHA256 はリリースビルドが計算して manifest に記録する (ソースの固定値ではない。`docs/architecture/fixed-value-constants.md`)
3. **型検査**: devDependencies の公式パッケージの宣言に対する `tsc --noEmit` に一本化する。手写しの型宣言は置かず、必要なら `src/types/host.ts` のように公式 export から derived alias を切る
4. **検証の順序**: 型の pin → `tsc` → `PINNED_PI` → bundle / manifest 再生成 → 互換性ランナー公式モード → tmux 検証 → `bun test` / `bun run check`。途中で失敗したら中止し、固定値をコミットしない
5. **lockfile**: root の `bun.lock` 1 本。`bun install --frozen-lockfile --ignore-scripts` で再解決しないことを CI と pre-commit で確認する
6. **依存ピン留め**: 外部依存は完全固定 (`bun install --save-exact`)。新規リリースの取り込みは `bunfig.toml` の `[install] minimumReleaseAge` が抑える (既定 172800 秒)。npm の `min-release-age` を Bun は読まないことを実測で確認済みなので、`.npmrc` には持たせない
7. **パッケージマネージャ**: spirits 側は Bun のみ。配布物の解決も Bun で行う

## 6. セキュリティ

- REPL で実行されるモデル生成コードは **spirits プロセスと同一のユーザ権限**で動く。vm コンテキストおよび Bun の node:vm はセキュリティ境界ではない
- Prime Agent も同様に「カーネル分離はサンドボックスではない」と明記しており、spirits も同じ立場を README に明記する
- 信頼できないリポジトリ / 自動化用途では、Pi 公式の containerization 指針(Docker / micro-VM 系)に従った隔離環境での実行を推奨と表記
- `use()` のリモート import は既定で禁止(§4.2)
- 配布経路: install.sh は SHA256 検証必須(§4.5)。pipe to sh 形式のリスクは README で代替手順(バイナリ直接ダウンロード+検証)も併記する

## 7. ライセンス(確定)

- **MIT ライセンス**で公開
- 公式 Pi(MIT, 著作権: badlogic / Mario Zechner ほか)の著作権表示を LICENSE に保持し、spirits 部分の著作権行を追記する二段表記とする。spirits は Pi のソースの衍生ではなく、公式配布物の上で動く独立の成果物であることも記す
- Prime Agent はアーキテクチャ参照のみでコードコピーを行わないため厳密な帰属義務は発生しないが、謝意と参照先は README の Acknowledgments に記載する

## 8. 非機能要件

- **起動性能**: REPL 初期化は遅延(初回ツール呼び出し時)にして体感起動を悪化させない
- **長時間稼働**: CI のビルド Bun は 1.5.0+ 固定(長時間稼働 JIT クラッシュ修正と tsrepl 子起動の panic 修正のため)。REPL コンテキストのメモリ肥大化対策としてセッション間でのコンテキスト再生成オプションを用意
- **テスト**: `bun test`。REPL はセル評価・エラー整形・`rlm()` 深度制限をユニットテストで網羅
  - テスト実行の環境は `packages/spirits/test/preload.ts` が固定する。ホストは自分の package.json の `piConfig.name` から識別名 (=`SPIRITS_CODING_AGENT_DIR` という変数名) を導くため、`PI_PACKAGE_DIR` を渡した実行 (つまり spirits のセッションから起動した実行) と、それを渡さない実行 (CI) ではホストの識別名その物が違う。preload は呼び出し元の `PI_*` / `SPIRITS_*` を全て落としてから、製品の overlay (`managed-pi/overlay.ts`) を適用した package.json を一時ディレクトリに stage し、`PI_PACKAGE_DIR` と agent dir をそこに張る。CI と同じ条件の再実行は `bash scripts/test-clean-env.sh`
- **CI / リリース**: GitHub Actions(linux ランナーのみ)
  - 通常 CI: Bun 1.4.0 / 1.5.0 / latest マトリクス + `bun install --frozen-lockfile` + `bun test` + 型検査
  - リリース: `spirits-v*` タグ push で linux-x64 のシェル入口・JS payload と移行専用 Bootstrap を生成（通常の起動役はコンパイルしない）→ SHA256 同梱で GitHub Releases(バージョン部に `-` を含むタグは prerelease)→ install.sh は draft と prerelease を除く `spirits-v*` の先頭を latest とする
- **コスト可視化**: `rlm` の呼び出しごとに `rlm_usage` カスタムエントリをルートセッションへ記録する。1 セッションの総量は「ルートセッション自身の usage + そのセッションの JSONL にある全 `rlm_usage`」で集計する

## 9. ディレクトリ構成案

```
(repo root、workspace は packages/spirits のみ)
├─ package.json               root scripts (check / fix / test)、devDependencies は biome・typescript・husky
├─ bun.lock                   唯一の lockfile
├─ bunfig.toml                [install] minimumReleaseAge
├─ tsconfig.base.json         共有設定
├─ tsconfig.json              リポジトリ view (編集用の参照。検査は下の 2 つ)
├─ tsconfig.scripts.json      scripts/ の型検査
├─ biome.json                 scripts/ のみ (packages/spirits は未編入)
├─ .husky/pre-commit          lockfile gate + bun run check
├─ packages/
│  └─ spirits/
│     ├─ package.json          @spirits/core(内部パッケージ,非公開)
│     ├─ src/
│     │  ├─ index.ts           拡張エントリ(registerTool 等)
│     │  ├─ shared/            兄弟層が 1 つの定義を読む共有部 (`spirits:shared`)
│     │  │  ├─ intent-document.ts intent.md の節の切り出し・フェンス規則・改版標識のダイジェスト
│     │  │  ├─ change-root-answer.ts openspec の change ディレクトリ応答の型
│     │  │  ├─ failure-patterns.ts 失敗の型の保管 (5 項目 ` | ` 行とレポート節行) の解析・マージ・工程別選択・供給節と名前一覧の組み立て
│     │  │  └─ markdown-sections.ts フェンス対応の節走査とレビュー報告の Q・R 読み取り
│     │  ├─ commands/       入力面の登録 (role・clear・completion・intent-apply・apply)
│     │  │  ├─ apply-run.ts    `/spirits-apply` の塊ループ (§4.9)
│     │  │  ├─ apply-chunk.ts  tasks.md の `## 番号.` グループと塊の選択
│     │  │  ├─ apply-log.ts    進行ログの追記と読み直し、塊の報告の読み取り
│     │  │  ├─ apply-prompt.ts orchestrator の状態からシステムプロンプトの節を作る
│     │  │  └─ apply-resolve.ts コマンド行から change 名と追加の指示を切る
│     │  ├─ repl/
│     │  │  ├─ transpile.ts    Bun.Transpiler ラッパ
│     │  │  ├─ context.ts      vm コンテキスト生成・注入
│     │  │  ├─ cell.ts         セル評価パイプライン
│     │  │  └─ format.ts       出力・エラー整形
│     │  ├─ rlm/
│     │  │  ├─ spawn.ts        createAgentSession ラッパ(同期)
│     │  │  └─ depth.ts        深度制限伝播
│     │  ├─ guard/
│     │  │  ├─ lex.ts          シェル字句・パイプ段数・ラッパ
│     │  │  ├─ rules.ts        分類(S1/S2/S3・P1/P2/P3)と S2 の読み取り例外
│     │  │  ├─ messages.ts     ブロック理由の行き先
│     │  │  ├─ metrics.ts      verdict / category 集計
│     │  │  └─ register.ts     tool_call フック(記録・誘導・再分類)
│     │  ├─ verify/            検証レポートの保存と run 終端ブロック (`spirits:verify`)
│     │  │  └─ digest.ts       深い検証の読み戻し本文から要点を機械的に抜き出す
│     │  ├─ harness/
│     │  │  ├─ install.ts      配線(registerTool / before_agent_start)
│     │  │  ├─ intent/prompt.ts propose の run に足す意図の節
│     │  │  ├─ intent/transcript.ts propose の終わりに intent.md の全文を TUI へ出す
│     │  │  ├─ intent/target.ts  表示と意図編集 HTML が同じ intent.md を読む追跡器
│     │  │  ├─ intent/html.ts    intent.md から意図編集 HTML を組み立て propose の後に書く
│     │  │  ├─ intent/paste.js   貼り付け用の文を組み立てるブラウザ側の実体
│     │  │  ├─ review/digest.ts  レビュー報告から run 終端の要点 entry と renderer を作る
│     │  │  ├─ review/html.ts    レビュー結果から review.html を組み立て review の run の後に書く
│     │  │  ├─ review/paste.js   修正用の文を組み立てるブラウザ側の実体
│     │  │  ├─ memory.ts       note / メモリ要約
│     │  │  ├─ goal.ts         goal() ホスト関数
│     │  │  ├─ skills.ts       skill CRUD
│     │  │  ├─ bundled-skills/ 同梱スキル(assets + 供給)
│     │  │  │  ├─ index.ts     定義・検証・書き出し・resources_discover 配線
│     │  │  │  ├─ definition.ts コンパイル済みバンドル定義
│     │  │  │  ├─ sprt-architecture-guards/ SKILL.md と references/
│     │  │  │  ├─ sprt-opsx-apply/ SKILL.md
│     │  │  │  ├─ sprt-opsx-intent/ SKILL.md
│     │  │  │  ├─ sprt-opsx-review-change/ SKILL.md
│     │  │  │  └─ sprt-opsx-verify-deep/ SKILL.md
│     │  │  ├─ openspec/    検出・prompt 供給・初期化確認・失敗の型供給
│     │  │  │  ├─ detect.ts     `openspec --version` を 1 プロセス 1 回読む
│     │  │  │  ├─ failure-patterns.ts 失敗の型のステップ節 (供給節と名前一覧) を before_agent_start で足す
│     │  │  │  ├─ supply.ts     読み込み済みスキルから bundled-prompts を書く
│     │  │  │  └─ init-prompt.ts 未初期化プロジェクトへの 1 回の確認
│     │  │  ├─ prompt.ts       code-mode プロンプト(既定 + 上書き解決)
│     │  │  ├─ guidance.ts     ホスト関数・ツールの案内
│     │  │  ├─ paths.ts        エージェントディレクトリ配下のパス
│     │  │  └─ tools.ts        codemode ツール定義
│     │  └─ tools.ts           REPL ツール登録
│     ├─ bin/                  起動役 (spirits.ts / installed-spirits.ts / bootstrap-helper.ts / bootstrap.ts / startup.ts / version.ts)
│     ├─ src/managed-pi/       一式の取得・検証・overlay・起動・HostDescriptor
│     ├─ src/update/           自己更新と案内
│     ├─ test/                 bun test (host の fake は test/host/fake-pi.ts に集約)
│     └─ tsconfig.json         拡張と test の型検査 (noEmit)
├─ scripts/
│  ├─ build-binaries.ts        起動役のシェル入口/JS payload・移行専用 Bootstrap の生成・チェックサム・互換用テーマ資産のコピー
│  ├─ build-managed-pi-inputs.ts  Pi の npm tarball・同梱 Bun tarball・拡張 bundle・manifest の生成
│  ├─ check-managed-pi-bundle-version.ts  manifest と版の突き合わせ
│  ├─ check-lockfile-commit.mjs  lockfile の gate (pre-commit から呼ばれる)
│  ├─ free-port.ts             空き TCP ポートを 1 件選んで放す (シェル suite のヘルパ)
│  ├─ managed-pi-compat/       互換性ランナー (公式モード既定、substituted / fixture は明示)
│  ├─ compat-theme/            旧版の自己更新向けのテーマ資産
│  ├─ install.sh / install.test.sh
│  ├─ serve-static.ts          fixture 配信とポート保持の静的サーバ (シェル suite のヘルパ)
│  ├─ self-update-smoke.sh     旧版→新版の自己更新スモーク
│  └─ tmux-verify.sh           対話起動の検証ランナー
├─ docs/
│  ├─ spirits-design.md(本書)
│  ├─ spirits-host-upgrade.md  §5 の手順の正本
│  └─ architecture/convention-registry.md  アーキテクチャ規約の正本
```

## 10. 開発フェーズ

| フェーズ | 内容 | 完了条件 |
|---|---|---|
| M1 | REPL ツール(Phase 1 評価ルール)単体で動作 | pi に拡張ロードし、永続変数・print 捕捉・エラー整形が動く |
| M2 | シェル入口 + 埋め込み JS payload と一式の Bun による `spirits` 起動役配布 + install.sh + リリース workflow | install.sh から linux-x64 環境へ導入可能 |
| M3 | rlm() 同期版 + 深度制限 + コスト伝播 | REPL 内から子エージェント呼び出しが安定動作 |
| M4 | Continual Harness(memory / skill CRUD) | セッション横断メモリが機能 |
| M5 | Phase 2 群(パーサによる最終式返却、非同期 fan-out)は使用実感に基づく判断ゲートで 2 件とも No-Go 確定。実装なし | 判断記録を docs/decisions/m5-gate.md に残して完了(2026-12-16) |

開発時の起動は `bun packages/spirits/bin/spirits.ts` で、ホストは同じ managed の一式を使う(未コンパイルの実行は一式を取得しないので、先に `managed-pi install` するかビルド済み manifest を指す)。Pi のソースをロードする開発経路は無い。

フォーク削除は独立した change として完了済みのため、フェーズ表の M1〜M5 に「ホストの差し替え」は入らない。版更新は §5 と [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) の手順で行う。

## 11. リスクと未検証事項

- **`node:vm` の ESM 系実装状況**(Bun 公式文書間で記述が矛盾)→ 対応: M1 早期に実機検証し、不可なら Phase 1 方式のまま運用
- **ホストの Extension API の変動** → 対応: 版更新のたびに devDependencies の型で `tsc` を通し、互換性ランナー公式モードで実測する。失敗したら固定値をコミットしない(§5)
- **Bun の JSC と V8 の差異**により、V8 固有 API 依存の npm パッケージが REPL 経由で import されると壊れる可能性 → 対応: `use()` のエラー整形で原因候補を提示
- **インストール済み起動役での拡張ロード**: 起動役はバンドルした拡張を `-e` で渡し、利用者の外部拡張は agent dir からホストが読む。両方が載った一式は 1.12.0 で実機確認済み (`[Extensions]` に `spirits-extension.js` が出る)
- **ホストの配布物が読めなくなる / 検証が通らない** → 対応: 起動時に検証し、`spirits managed-pi repair` と Rollback を表示して止まる。黙って別のホストへ切り替えない
- **host のコマンド語の変化** → 対応: `HostDescriptor.commandWords` が正。起動役はこの語を拒否して host 実行ファイルを案内する扱いはやめ、拡張 bundle の読み込み引数を付けない host 起動に切り替えた（語とその以降の引数はそのまだ）ため、host がコマンドを増やしたら記述子の更新が必要 (Pi 1.12.0 の `--help` の表 `install` / `remove` / `uninstall` / `update` / `list` / `config` / `auth` / `mcp` を実測根拠にし、`update` を除いた 7 語が語表と一致。1.8.0・1.10.0 の表と同じ 8 行で、コマンド語の差分は 0)
- **REPL 状態の永続化範囲**: vm コンテキスト内の変数はプロセス内のみで、セッション復元時に消える。必要ならセルログのリプレイによる再構成を将来検討(現状は非目標)

## 12. Follow-up 候補

フォーク削除 (`remove-pi-fork`。アーカイブ: `openspec/changes/archive/2026-11-17-remove-pi-fork/`) が範囲外として残した判断。実装するときは新しい change を起こす。

- **`biome.json` に `packages/spirits` を入れる**: 現行の対象は `scripts/**` のみ (§9)。実測で `packages/spirits` の 465 個の TypeScript ファイルに 335 件の diagnostic (フォーマット中心で 429 ファイルが書き換わる) が出たため、他の変更と分けて判断する。材料: `bunx biome check --max-diagnostics=200 packages/spirits`。
- **`commandWords` の自動観測**: §11 と [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) §7b は現在、人間が host artifact の `--help` と突き合わせる手順書。host の `--help` を読んで `OFFICIAL_PI_HOST.commandWords` との差分を CI か版更新の手順で報告する観測にできる。見落としは host コマンドとして起動すべき語が model prompt へ渡る側に出るため、記述子の手更新を続ける間は手順書を正とする。
- **互換用のテーマ資産の添付をやめる時期**: 起動役・インストーラ・自己更新はテーマ資産を使わないが、リリースは旧版の自己更新のために `dark.json` / `light.json` と `.sha256` を添付し続ける (出力元は `scripts/compat-theme/`、判断根拠はアーカイブ済み design の D8)。やめる判断は、添付を要求するバイナリが配布元に残っていないと確認できた change で行う。
- **Pi-Bolt 対応の未解決事項**: ホストの差し替え点は `HostDescriptor` (`packages/spirits/src/managed-pi/host.ts`) に集約済みで、互換性ランナーは `--host <descriptor.json>` で代用ホストと同じマトリクスを測れる (`docs/spirits-managed-pi.md`)。未実測: agent dir の向け直し (環境変数名と既定パス)、overlay (`package.json` の `piConfig.name` 相当) の適用可否、JIT 無しでの tsrepl の速度、RPC モードのプロトコル互換、拡張 API の提供有無、`commandWords` と拡張ロード引数の位置。manifest の `host: { kind }` と `schemaVersion: 2` も未確定で、実測してから決める。

## 付録: 参照

- Pi: `https://github.com/earendil-works/pi`(旧 badlogic/pi-mono)、ドキュメント `https://pi.dev/docs/latest`(SDK / Extensions / Codemode / Containerization)
- Prime Agent(参照アーキテクチャ): `https://github.com/PrimeIntellect-ai/prime-agent`(MIT)
- Bun 1.4 リリース: `https://bun.com/blog/bun-v1.4`、Node 互換性: `https://bun.com/docs/runtime/nodejs-compat`、Transpiler: `https://bun.com/docs/runtime/transpiler`
- pi-agenticoding パッケージ: `https://pi.dev/packages/pi-agenticoding`

## managed 経路 (単一経路)

既定の起動は managed で、公式 Pi の固定 artifact と事前 bundle した spirits 拡張を 1 組として起動する。組の書式・検証・互換マトリクス・ランナーは `docs/spirits-managed-pi.md`、初回起動のバックアップと戻し方は `docs/spirits-default-launch.md`、版更新と Rollback は `docs/spirits-host-upgrade.md`。公式 Pi 1.5.0 の拡張 API で spirits の機能をどう実現するかという調査・設計の一次根拠は `docs/spirits-managed-pi-design.md`(フォーク Era の比較を含む歴史的資料で、1.5.0 の実測記録としてそのまま残す)。

`spirits managed-pi` は残るが、意味は「一式の管理と隔離起動」である。`install` / `update` / `repair` は `~/.spirits/managed-pi` を扱い、`spirits managed-pi -- [args]` は専用の agent dir (`~/.spirits/managed-pi/agent`) で起動するため、互換性ランナーとテストはこれで実データを触らずにホストを動かせる。既定経路の agent dir は `~/.spirits/agent` である。

role・clear・model は削除していない。role のバッジは拡張の status 行に出し、role のコマンドは `/spirits-role`、会話境界は `/spirits-clear`(ホストの `/clear` と `/model` をそのまま残す)。Pi 1.5.0 で不足する拡張 API は限定互換として記録し、実装できないものは Follow-up に残す。1.8.0・1.10.0 に引き続いて 1.12.0 でも `registerModelRoles` は無く (公式モード実測で `roleApi` 偽)、role の限定互換はそのまま残る。
