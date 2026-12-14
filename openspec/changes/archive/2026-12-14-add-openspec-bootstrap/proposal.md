# Proposal

## Why

spirits は OpenSpec の上に乗ったワークフロー (step starter の `/opsx-*` と `/skill:openspec-*`、意図編集 HTML、レビュー HTML、検証レポート、change 名補完) を持つのに、配布物は OpenSpec CLI を置いていない。インストール直後の環境では `openspec` が無く、step starter はどれも開かず、これらの機能は入口を失う。

「プロジェクトごとに `openspec init --tools pi` を実行すればよい」は成立しない。導入済みの OpenSpec 2.x ではどの scope でも pi の prompt template は作られず、pi adapter は 1.x 生成物を片付けるためだけに残る。逆に `init` と `update` は fingerprints に一致する未編集の 1.x 生成物を削除するので、この repo のような既存プロジェクトで実行すると `.pi/prompts/opsx-*.md` が消える (design Context の確認済み事実 F-1〜F-3)。

つまり `/opsx-*` をどのプロジェクトでも使えるようにするには、spirits 自身が prompt template を供給する経路が要る。あわせて、OpenSpec が無い環境への導入 (オプトイン) と、`openspec/` が無いプロジェクトの初期化の確認を定める。

## What Changes

- OpenSpec CLI の検出を加える。あわせて、導入するときの配布物を固定する: GitHub リリース `v2.4.1` の `openspec-linux-x64.tar.gz` (glibc 用) と、同じリリースの `SHA256SUMS` に載る sha256 (design Context F-10)。PATH 上の `openspec` が実行できて版が 2.1.0 以上なら「導入済み」、それ以外 (不在・実行失敗・版を読めない・2.1.0 未満) は「未導入」とする。`@ayumuwall/openspec` と `@fission-ai/openspec` のどちら由来でも導入済みとし、出所の区別はしない (design Decision 1)。
- OpenSpec が未導入のとき、インストール手順 (`scripts/install.sh`) で 1 回だけ `[y/N]` の確認をする。確認は本体の配置が終わったあと (新規配置と、版が同じで配置しないまま終わる経路の両方) に置き、配置した起動役が `openspec install` を受け付けることと制御端末が開けることを確認できたときだけ出す。同意した場合のみ、固定した URL の standalone アーカイブを sha256 検証つきで展開し、`~/.spirits/bin/openspec` に置く (design Decision 5)。
- **BREAKING**: 起動役に `spirits openspec install` サブコマンドを加え、先頭引数 `openspec` を予約する。これまでホストへ渡っていた `spirits openspec …` は `spirits -- openspec …` で送る (design Decision 5・F-16)。配置の実装はインストール手順から起動役へ移し (配置は常に起動役側という既存の規律)、インストール手順は同意の取得と起動役の呼び出しだけを行う。
- 導入済み環境では、prompt template を `<agentDir>/bundled-prompts/<集合の digest>/` に書き出して `resources_discover` の `promptPaths` にファイル単位で供給し、`/opsx-*` をいつでも打てるようにする。置き場の識別子は、その集合が書くファイルのパスと最終出力バイト列 (説明を含む) を辞書順に並べて作る digest で、本文だけから作る識別子では説明だけが違う 2 プロジェクトを分けられない。セッションをまたいで 1 つのディレクトリは共有しない (design Decision 2)。
- 供給は名前ごとに行う。手順名と対応スキル名の新しい表は作らず、既存の `STEP_DEFINITIONS` から導出する。対応スキルが pi に読み込まれていない名前と、spirits 以外が同じ名前を既に供給している場合は、その名前を出さない (design Decision 3)。
- template の本文は、resources_discover の時点で読み込み済みの同名スキルの `SKILL.md` 本文に、既存の `.pi/prompts/opsx-*.md` と同じ形の引数欄を足したもので作る。引数欄が無いと `/opsx-propose <変更名>` の変更名がモデルに届かない。spirits にスキル本文の複製は持たない (design Decision 4)。
- `openspec/` が無いプロジェクトで、対話 TUI での起動時にだけ導入するかを確認する (RPC など応答を読まない入口では聞かない)。確認は CLI が「ルートが無い」ことを明示した場合に限る。同意しても、既存のプロジェクト生成物と共有スキルが変わらないと確認できたときだけ `openspec init --scope global --tools pi <cwd>` を実行し、確認できなければ手動セットアップを案内する。NG・無応答・期限切れは同意なしとして記録する (design Decision 6・7)。
- spirits が裏で起動する `openspec` プロセスには `OPENSPEC_TELEMETRY=0` を渡す。親の環境と OpenSpec のユーザー設定は変えない (design Decision 6)。
- OpenSpec のグローバル設定と profile は変更しない。読み込み済みの skill が足りない環境ではその分だけが出る、という書き方にする (design Decision 8)。初期化後の通知には `openspec config profile` と `/reload` の案内を添える (design Decision 6)。
- 無効化スイッチとして `SPIRITS_OPENSPEC=0` を加える。登録の入口で 1 度だけ見て、検出・供給・初期化確認を一括で止める (design Decision 10)。
- **追加しない**: `<agentDir>/prompts/` やプロジェクトの `.pi/prompts/` への書き出し、OpenSpec のグローバル設定の書き換え、既存の `openspec/` を持つプロジェクトでの `init` 実行、初期化のスコープの選択 (global 固定)、共有領域 (`~/.agents/skills`) の一括削除の案内、新規レイヤの追加。

## Capabilities

### New Capabilities

- `openspec-integration`: OpenSpec CLI の検出、同意に基づく導入と配置、`/opsx-*` の名前単位の供給と供給の中止、プロンプト本文の由来、`openspec/` が無いプロジェクトの初期化の確認と実行条件、無効化、失敗時の縮退。

### Modified Capabilities

- `binary-distribution`: インストーラによる OpenSpec の導入 (配置後の任意ステップ・起動役の対応確認ができるときだけ・失敗しても spirits 本体はそのまま)、起動役の `spirits openspec` サブコマンド。**BREAKING**: 既存の「コンパイル済み spirits の起動」を改修して先頭引数 `openspec` を予約し、「後段フェーズ機能への非依存」と「アンインストールの案内」も新しい呼び出しと共有領域に合わせた内容に改める。
- `bundled-skills`: 同梱 resources の供給を prompt template に広げる。本文の集合ごとの置き場への書き出し、そのセッションが決めたファイルだけの供給、7 日の掃除、失敗時の起動継続を規則として起こす (既存 requirement は変更しない)。

## Impact

- コード (新規): `packages/spirits/src/harness/openspec/` (検出・供給・プロジェクト init の確認。手順名は `STEP_DEFINITIONS` から導出し、掃除と失敗時の規則は `harness/bundled-skills` を呼ぶ)、`packages/spirits/src/update/openspec-artifact.ts` (固定 URL のアーカイブのダウンロードと sha256 検証)。どちらも既存レイヤ (`spirits:harness` と `spirits:update`) の配下のサブディレクトリで、`registry:layer-members` の変更は不要。新規レイヤは作らない。
- コード (既存の改修): `packages/spirits/bin/bootstrap.ts` (先頭 `openspec` の予約と help 行)、`packages/spirits/src/index.ts` (`SPIRITS_OPENSPEC` を入口で見て供給と確認を登録する)、`packages/spirits/src/harness/paths.ts` (bundled prompts のパス)、`packages/spirits/src/constants.ts` (`ENV_OPENSPEC_DISABLED`、`OPENSPEC_MIN_VERSION`、standalone 配布物の完全 URL・sha256、確認文と手動セットアップ案内の固定文)。
- インストーラ: `scripts/install.sh` (配置後任意ステップとしての同意プロンプト、起動役の `--help` による対応確認、起動役の呼び出し) とその shell suite (`scripts/install.test.sh`)。OpenSpec の配置は成功・失敗のどちらでも spirits 本体の配置結果を変えない。
- 既存プロジェクト: この repo の `.pi/prompts/opsx-*.md` と `.pi/skills/openspec-*` は project scope が先取りなので、供給しても効果はなく、`init` を実行しない限り削除もされない (Context F-3)。
- ドキュメント: `docs/spirits-design.md` の harness ツリーに `openspec/` を追記、`README.md` か導入手順の文書に `SPIRITS_OPENSPEC`、確認の意味、`spirits -- openspec …` への移行、既存ルートでの手動セットアップを書く。
- ホストの公開面への依存: `ExtensionAPI.on("resources_discover")` (`promptPaths`)、`ExtensionAPI.getCommands()` (source が `skill` と `prompt` のものを読む)、`ExtensionContext.ui.confirm` と `ui.notify`。ホストのソース差分は作らない。
- テスト: `packages/spirits/test/` に新規 suite (検出・供給・同名の中止・本文の由来と展開後の引数・init 確認) と、`extension-degradation.test.ts` の購読数更新、`managed-pi-bootstrap.test.ts` のサブコマンドと透過のケース、bundled-skills suite の拡張。フェイク host とフェイクな spawn で行い、実 `openspec` を呼ばない。
- 外部コマンド: `openspec --version` (検出)、`openspec list --json` (ルートの有無)、`openspec init` (同意後)。既存の `verify/change-root.ts` と `commands/change-completion.ts` は呼ぶコマンドを増やさず、既存の呼び出し形も変えない。
- 配布物: 新規のリリース資産は増やさない (standalone OpenSpec は外部リリースから取る)。バンドルは単一のまま。
