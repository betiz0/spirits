## 検証レポート: add-openspec-bootstrap

検証種別: OpenSpec 実装一致検証 (proposal / specs / design / tasks に対する完全性・正確性・一貫性)
検証対象のブランチ状態: 実装は未コミット (`git status` に新規 4 ソース + 4 テスト + 既存 12 ファイルの変更として表示)

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 22/22 タスク完了、18 要件 (ADDED 15 / MODIFIED 3) すべてに実装Exists、REMOVED/RENAMED 0 件 |
| 正確性 | 18/18 要件に実装証拠、シナリオ 65 件のうち 62 件を確認 (3 件は検証証拠なし) |
| 一貫性 | 準拠 (Design Decision 1〜10 のうち逸脱なし、軽微な重複・未使用定数 3 件) |

重大 0 件 / 警告 2 件 / 提案 4 件。スキップしたチェックはなし (仕様・設計・タスクがすべて読み取れ、REMOVED/RENAMED のみの変更でもない)。

### ゲートは検証側で再実行済み

| コマンド | 結果 |
|---|---|
| `bun run check` (リポジトリルート) | exit 0、報告 0 件 |
| `bun test`(detect / supply / init-prompt / artifact / bootstrap / config / architecture-conventions) | 119 pass / 0 fail |
| `bun test test/extension-degradation.test.ts test/bundled-skills.test.ts` | 58 pass / 0 fail |
| `sh scripts/install.test.sh` | 123 passed / 0 failed |
| `bash scripts/test-clean-env.sh`(full suite、CI と同じisolated 環境) | exit 0、JS 2174 pass / 0 fail、shell 123 + 185 pass |
| `openspec validate add-openspec-bootstrap --strict` | exit 0 |

---

## 完全性

**タスクの完了**: `instructions apply` は `taskTrackingConfigured: true` / `state: "all_done"` / `progress 22/22 remaining 0`、`unavailableTrackingFiles` は無し。全タスクがチェック済みで、未完了チェックボックスは 0 件。

**仕様範囲**: 仕様アーティファクトは 3 点すべて存在し、差分セクションを読める。

| capability | ADDED | MODIFIED | REMOVED | RENAMED |
|---|---|---|---|---|
| openspec-integration | 11 | 0 | 0 | 0 |
| bundled-skills | 2 | 0 | 0 | 0 |
| binary-distribution | 2 | 3 | 0 | 0 |

MODIFIED 3 要件 (`コンパイル済み spirits の起動` / `後段フェーズ機能への非依存` / `アンインストールの案内`) は本仕様 `openspec/specs/binary-distribution/spec.md:8,294,209` の同名要件と見合いがとれており、原文の SHALL を消さずに責務 1 つとシナリオ 1 本を追記した形になっている。アーカイブ時のマージで欠落する項目は無い。

## 正確性: 要件実装マッピング

| # | 要件 | 実装証拠 | テスト証拠 |
|---|---|---|---|
| 1 | OpenSpec CLI の検出 | `harness/openspec/detect.ts:70` (素の semver + 版比較)、`:89` (1 プロセス 1 回の memo) | `openspec-detect.test.ts` 全 7 ケース (2.3.0 / 2.1.0 / 2.0.4 / 素でない出力 / 失敗 / 期限 / 1 回だけ) |
| 2 | `/opsx-*` の供給 | `harness/openspec/supply.ts:134` (discover handler)、`:98` (set 書き出し)、`harness/paths.ts` `bundledPromptsDir` / `bundledPromptsSetDir` | 供給=file 単位、別集合=別置き場、説明違いで別置き場、`<agentDir>/prompts`・`.pi/prompts` 不作成 |
| 3 | 供給する名前の判定 | `supply.ts:163` (skill 集合と foreign prompt 集合の 1 パス)、`constants.ts` `openspecPromptSources()` (`STEP_DEFINITIONS` 導出、別表なし) | 部分集合一致、他出所 prompt と同名の脱落、説明の一致 |
| 4 | プロンプト本文はスキルの本文から作る | `supply.ts:194` (frontmatter + body + `**入力された引数**: $@`) | 本文を含む / `$@` 展開で `add-example` が本文の後に残る |
| 5 | 初期化の確認 | `harness/openspec/init-prompt.ts:146` (a〜f の順、TUI + startup + `no_openspec_root` + 拒否記録 + 期限つき confirm) | init-prompt.test.ts「the offer asks only where it should」7 ケース |
| 6 | 同意したときだけ初期化する | `init-prompt.ts:223` `unchangedCheck`(祖先 root / `.pi/prompts` / `.pi/skills` / `~/.agents/skills`)、`:315` `runInit` | 旧生成物・共有スキルありで実行せず案内、同意時は `init --scope global --tools pi <cwd>` |
| 7 | 結果を 1 回の通知で伝える | `init-prompt.ts:315` | 成功時に `openspec config profile` と `/reload`、失敗/スキップは 1 回 (警告 W2) |
| 8 | 利用統計を送らない | `detect.ts:40` `openspecChildEnv` を両 spawner が使用 | detect.test「child environment carries the telemetry switch」+ init-prompt「the consent puts the telemetry switch on the child only」(提案 S1) |
| 9 | OpenSpec の設定を変えない | 新規コードに `~/.config/openspec`・profile への読み書きは無し (grep で確認) | 間接のみ (S4) |
| 10 | 無効化スイッチ | `config.ts` `openspecLayerEnabled` を `supply.ts:136` / `init-prompt.ts:127` が登録時に 1 度だけ読む | 無効時は購読 0、`bundled-prompts` 未作成 |
| 11 | OpenSpec の有無でほかの機能が落ちない | `index.ts` `optional(...)` で 2 ハンドラを隔離 | extension-degradation「a start with nothing to ask keeps the session…」+ 購読数 7→8 |
| 12 | 同梱プロンプトの書き出しと供給 | `supply.ts:98`、パス補助 `paths.ts` | 上記 #2 と同じ |
| 13 | 置き場の掃除 | `supply.ts:106` `utimes` → 書き出し → `bundled-skills/index.ts` `removeStaleSubdirectories` (共通化) | 7 日以上だけ削除・現行は残す・壊れた root で `{}` |
| 14 | インストーラによる導入 | `scripts/install.sh:205` `offer_openspec`、`:295` と `:359` の 2 経路 | install.test.sh 24a〜24h の 7 ケース (同意 / up-to-date / 導入済み / 旧 launcher / 拒否 / 非対話 / 失敗で本体不変) |
| 15 | 起動役による配置 | `update/openspec-artifact.ts:125`、`bin/bootstrap.ts` `case "openspec-install"` | artifact.test 全 7 ケース (検証成功で配置・mismatch で既存不変・404・中身なし拒否・shadow 案内) + bootstrap.test 5 ケース |
| 16 | コンパイル済み spirits の起動 | `bootstrap.ts` `planLauncherArgs` の分岐順 + help 行 | `the launcher owns its openspec subcommand` / `-- openspec --help` は host へ透過 |
| 17 | 後段フェーズ機能への非依存 | bootstrap は `update/*`・`managed-pi/*`・`bin/*` のみ import (harness 参照なし) | architecture-conventions suite pass |
| 18 | アンインストールの案内 | `install.sh:263-270`(`-e "$OPENSPEC_BINARY"` のときだけ行を出す) | 「uninstall names the placed OpenSpec CLI」/「never names the shared skills」 |

---

## 問題

### 警告 (修正すること)

**W1. インストーラが質問文を表示する前に対話端末から入力をまっている** — `scripts/install.sh:218-219`

```
answer=$(head -n 1 "$SPIRITS_INSTALL_TTY" 2>/dev/null) || return 0
log "Install the OpenSpec CLI next to spirits? [y/N]"
```

実際の端末でインストールすると、質問が出ないまま `head` が入力 1 行を待って固まり、Enter で応答したあとに初めて「質問らしき行」が流れる。仕様は「導入するかを 1 回だけ尋ねる」で、確認の前提は質問が見えること。テスト (`24a`) は stdout に `[y/N]` が出るかだけを見ていて順序を見ていないため、この欠落を検出できない。`/dev/tty` が開けて誰も打たない場合も同じ場所で待ち続ける。

推奨: tty が使えるかの判定を「読み取り」ではなく「オープンできるか」に変え、質問を出してから読む。たとえば `(exec 3<"$SPIRITS_INSTALL_TTY") 2>/dev/null || return 0` → `log "…? [y/N]"` → `answer=$(head -n 1 <&3)`。開けないケースでは今と同じく何も出さず終わるので、「開けなければ確認も配置もない」(spec / 非対話では聞かない) も維持できる。

**W2. 初期化成功時の通知が OpenSpec の生の出力を無害化していない** — `harness/openspec/init-prompt.ts:331`

失敗分支 (`:336`) は `escapeTerminalControlChars(details)` を使うのに、成功分支は `details` をそのまま連結している。仕様「初期化の結果を 1 回の通知で伝える」の SHALL「通知の文言は、既存の表示用処理で制御文字を無害化してから表示しなければならない」は通知全体に対する記述で、シナリオ「通知は制御文字を防ぐ」もここに対応する。あわせて tasks 4.2 が明示したケース「OpenSpec の診断の制御文字が既存の表示用処理で無害化される」が `openspec-init-prompt.test.ts` に存在しない (`grep -rn escapeTerminalControlChars packages/spirits/test` は 0 件)。チェックは `[x]` なのに列挙されたケースが無い、というタスクと成果物の食い違いでもある。

推奨: 成功分支でも `escapeTerminalControlChars(details, { keepNewlines: true })` を通すか、`details` を出さずに DONE_TITLE + 2 案内に絞る。どちらにしても init-prompt.test.ts に制御文字入りの stdout を渡すケースを 1 本追加する。

### 提案 (修正するとよい)

**S1. `OPENSPEC_TELEMETRY=0` が既存の openspec 呼び出しに及んでいない** — `verify/change-root.ts:66`(Bun.spawn)、`commands/change-completion.ts:217` と `harness/intent/target.ts:164`(`pi.exec`)

新要件「システムが裏で起動する `openspec` プロセスには `OPENSPEC_TELEMETRY=0` を渡さなければならない」は無条件の文で、シナリオは `list --json` と `init` の 2 つしか挙げていない。提案 (Impact) は既存の change-root / change-completion を「呼ぶコマンドを増やさず、呼び出し形も変えない」と明記しているので実装側の逸脱ではないが、読みようによっては未適用箇所が残る。`pi.exec` の `ExecOptions` には env が無い (`node_modules/@earendil-works/pi-coding-agent/dist/core/exec.d.ts`) ので、change-completion / intent はホスト面からの制限、Bun.spawn を使う change-root は対応可能。

推奨: 要求文を「検出と初期化確認の spawner」に限定して spec に書き添えるか、`verify/change-root.ts` の spawn に `openspecChildEnv(process.env)` を通して 3 箇所中 1 箇所でも揃える。前者なら host boundary の制限事項として登録しておく。

**S2. `OPENSPEC_HELP_LINE` が未使用で、起動役の実物 help と文言が食い違う** — `constants.ts:1913` と `bin/bootstrap.ts` の `SPIRITS_HELP`、`scripts/install.sh:50` の `OPENSPEC_HELP_MARKER`

同一の行が (a) 定数「…place the standalone OpenSpec CLI in ~/.spirits/bin」(b) bootstrap のリテラル「…place the standalone OpenSpec CLI here」(c) インストーラの照合マーカー「spirits openspec install」と 3 箇所にあり、(a) はどこからも参照されていない (grep で定義 1 件のみ)。共通プレフィックスで一致しているので動作はするが、定数としての意味は失われている。

推奨: `SPIRITS_HELP` を `OPENSPEC_HELP_LINE` から組み立てるか、定数を削除して bootstrap のリテラルに寄せる。

**S3. 期限つき spawn の複製が 3 本目になった** — `harness/openspec/detect.ts:105` と `harness/openspec/init-prompt.ts:352`(既存 `verify/change-root.ts:63`)

両者は `Bun.spawn` → `Promise.race(proc.exited, timer)` → stream 読み → finally で `clearTimeout` の同一手順で、差分は `cwd` と env の与え方だけ。ARCH-DUP の一致には掛からない (本文が完全一致ではない) ので検査は通るが、design Decision 1 が「同じ期限と回数の規則を 2 箇所に書く」と却下した理由が spawner 側に残っている。補助的に、race 用の内側 `setTimeout` が解除されず最長 timeoutMs ぶんのタイマーが残る点も同じ箇所にある。

推奨: `(cwd, env, args, timeoutMs) => OpenspecRun` の 1 本にまとめ、detect / init-prompt / change-root がそれを呼ぶ形にする (S1 の-telemetry 適用とも噛み合う)。

**S4. テスト証拠の無いシナリオが 3 件ある**

- `openspec-integration` / `/opsx-*` の供給 /「初期化に成功したその起動では書き出さない」(F-6 の順序由来で、実装は満たすが押さえていない)
- `openspec-integration` / OpenSpec の設定を変えない /「設定ファイルはそのまま」(設定に触れる箇所は無いが、複数回起動での不変を確認するテストは無い)
- 上記 W2 の「通知は制御文字を防ぐ」

推奨: 供給側は「init 後に同じ handler をもう一度呼んでも新規名は増えない」ケース、設定側は「複数回の discover で `~/.config/openspec` を触らない」ことを 1 本のテストで固定する。

---

## 一貫性

**設計の遵守**: 逸脱なし。確認した決定と実装の対応 — Decision 1 (検出は `--version` の素の semver・1 プロセス 1 回、パッケージ名を見ない)/ Decision 2 (`bundled-prompts/<set digest>` にファイル単位、`<agentDir>/prompts` とプロジェクトには書かない、digest は `<相対パス>\0<最終バイト列>` の辞書順)/ Decision 3(`STEP_DEFINITIONS` 導出で別表なし、他出所 prompt と同名は脱落)/ Decision 4(スキル本文の写し + 引数欄、本文の複製なし)/ Decision 5(起動役が配置し、インストーラは同意取得のみ。`--help` マーカーと `/dev/tty` で判定)/ Decision 6(TUI + startup + `no_openspec_root` 限定、同意後の既存確認、`OPENSPEC_TELEMETRY=0`、スキップ=失敗、再試行なし)/ Decision 7(既存ルートで init を走らせない)/ Decision 8(profile・設定を読まない)/ Decision 9(`harness/openspec` と `update/openspec-artifact.ts` の 2 箇所に集约、掃除規則は bundled-skills を呼ぶ)/ Decision 10(登録入口でスイッチを 1 度読む)。

**コードパターンの一貫性**: 新規 4 ソースは既存 harness と同じ書式 (JSDoc で設計参照、注入可能な spawn/fetch、失敗は縮退)。ファイル配置も proposal の Impact と一致 (`harness/openspec/{detect,supply,init-prompt}.ts`、`update/openspec-artifact.ts`)。`bin → update` は許可済みの向きで新規レイヤは作っていないため `registry:layers` は無変更 (実际 `docs/architecture/convention-registry.md` は差分なし、architecture-conventions suite は pass)。逸脱は上記 S2・S3 の轻微なものだけ。

---

## 最終評価

重大な問題はありません。考慮すべき警告は 2 件あります。アーカイブの準備ができました (改善点が指摘されています)。

- W1 (`scripts/install.sh` の質問と読み取りの順序) は実運用の対話インストールで質問が見えず、かつ待つ箇所で、テストが検出していない唯一の機能面の欠落です。
- W2 (成功通知の無害化と tasks 4.2 が挙げるテストケースの欠落) は、チェック済みタスク 1 件の中身が一部未作成という成果物の食い違いです。
- 提案 4 件 (S1〜S4) はアーカイブの前提ではありません。
- 参考: 実装はまだ未コミット (`packages/spirits/src/harness/openspec/`、`update/openspec-artifact.ts`、テスト 4 ファイル、既存 12 ファイルの変更)。アーカイブはコミット之後に。
