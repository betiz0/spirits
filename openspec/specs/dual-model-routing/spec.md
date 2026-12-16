# dual-model-routing Specification

## Purpose

OpenSpec ワークフローのリクエストを normal と strong の 2 ロールへ振り分け、実装前レビューと深い検証のときだけ強いモデルへ自動で切り替える。利用者は 1 つのモデルを選択したままにし、手動のモデル切り替えとその戻し忘れをなくす。ロールの記録と表示は spirits の状態だけを正とし、セッション分岐の間を移動したときは移動先の記録に合わせる。

## Requirements
### Requirement: strong ロールの対象設定
システムは、単一のモデル指定を strong ロールの対象として設定ファイルから読み取らなければならない。(SHALL)
指定は provider とモデル ID の組、またはモデル ID だけを受け付け、モデル ID だけの場合はその時点の既定 provider で解決する。指定が無い、または空の場合、システムは strong 未設定として扱わなければならない。(SHALL) 指定が利用可能な物理モデルに解決できない場合(振り分け用のモデル自身など virtual model を指す場合を含む)は、strong が使えないものとして扱わなければならない。(SHALL)

#### Scenario: virtual model を指す指定は使えない
- **GIVEN** 設定に strong の対象として `spirits/auto` がある
- **WHEN** strong フェーズのリクエストを受ける
- **THEN** normal の対象モデルへルートし、理由を示す通知が 1 件表示される

#### Scenario: 設定したモデルへ解決される
- **GIVEN** 設定に strong の対象として `anthropic/claude-opus-4-7` がある
- **WHEN** strong フェーズのリクエストを受ける
- **THEN** `anthropic/claude-opus-4-7` へルートする

#### Scenario: provider を省略した指定
- **GIVEN** 既定 provider が `anthropic` で、strong の対象が `claude-opus-4-7`
- **WHEN** strong フェーズのリクエストを受ける
- **THEN** `anthropic/claude-opus-4-7` へルートする

#### Scenario: 他の設定の保存で失われない
- **WHEN** 利用者が `/model` を保存キーで既定モデルとして保存する
- **THEN** 設定ファイルの strong の指定は変更前のまま残る

### Requirement: 振り分け用のモデルの登録
システムは、normal と strong をリクエストごとに振り分けるモデルを一覧へ登録し、既存のモデル選択手段で選択できるようにしなければならない。(SHALL) 識別子は `spirits/auto` とする。
振り分けは、そのモデルが選択されているセッションにのみ適用する。(SHALL)
振り分けが行われないセッションでも、システムはセッションのロックを保持する。

#### Scenario: 一覧に表示されて選択できる
- **WHEN** 利用者がモデル selector を開く
- **THEN** `spirits/auto` が候補に現れ、選択すると現在のモデルになる

#### Scenario: 物理モデルを直接選んだセッションでは振り分けない
- **WHEN** 利用者が物理モデルを現在のモデルにしている
- **THEN** いかなるリクエストも振り分けられず、ロールは決定されない
- **AND** `/model` で設定したロックは変わらず、`spirits/auto` へ切り替えた後のリクエストに使われる

#### Scenario: 再読み込み後も利用できる
- **GIVEN** `spirits/auto` が選択されている
- **WHEN** `/reload` する
- **THEN** `spirits/auto` は選択されたまま、次のリクエストも振り分けられる

### Requirement: ワークフローのステップ別ロール
システムは、スラッシュコマンドで始まる作業区間をステップとして扱い、リクエストを開始コマンドとステップの対応表どおりのロールへ割り付けなければならない。(SHALL) 対応表は「ステップと開始コマンドの対応」シナリオに載る。ステップの既定ロールが「未指定」のステップはセッションのロックに従う。表に無い入力ではステップは始まらない。ステップのロールは、そのステップの設定、ステップの既定ロール、セッションのロックの順で決める。ここでいうステップの既定ロールは表の列のことであり、全体の既定ロール (`models.role`) とは別物である。

| ステップ | 開始コマンド | ステップの既定ロール | 継続 |
|---|---|---|---|
| opsx-propose | `/opsx-propose`, `/skill:openspec-propose` | 未指定 | する |
| opsx-new | `/opsx-new`, `/skill:openspec-new-change` | 未指定 | する |
| opsx-continue | `/opsx-continue`, `/skill:openspec-continue-change` | 未指定 | する |
| opsx-ff | `/opsx-ff`, `/skill:openspec-ff-change` | 未指定 | する |
| opsx-apply | `/opsx-apply`, `/skill:openspec-apply-change`, `/skill:sprt-opsx-apply` | 未指定 | する |
| opsx-verify | `/opsx-verify`, `/skill:openspec-verify-change` | 未指定 | する |
| opsx-archive | `/opsx-archive`, `/skill:openspec-archive-change` | 未指定 | する |
| opsx-bulk-archive | `/opsx-bulk-archive`, `/skill:openspec-bulk-archive-change` | 未指定 | する |
| opsx-sync | `/opsx-sync`, `/skill:openspec-sync-specs` | 未指定 | する |
| opsx-update | `/opsx-update`, `/skill:openspec-update-change` | 未指定 | する |
| opsx-explore | `/opsx-explore`, `/skill:openspec-explore` | 未指定 | する |
| opsx-onboard | `/opsx-onboard`, `/skill:openspec-onboard` | 未指定 | する |
| sprt-opsx-review-change | `/skill:sprt-opsx-review-change` | strong | しない |
| sprt-opsx-verify-deep | `/skill:sprt-opsx-verify-deep` | strong | しない |
| sprt-architecture-guards | `/skill:sprt-architecture-guards` | 未指定 | する |

#### Scenario: 通常ステップは normal
- **GIVEN** 表のステップが走っており、そのステップの設定とステップの既定ロールが未指定で、normal がロックされている
- **WHEN** そのステップの実行中にリクエストする
- **THEN** normal の対象モデルへルートする

#### Scenario: 2 つのスキルは strong
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、normal がロックされている
- **WHEN** `/skill:sprt-opsx-review-change` または `/skill:sprt-opsx-verify-deep` の実行中にリクエストする
- **THEN** strong の対象モデルへルートする

#### Scenario: ステップ設定が既定とロックより優先される
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定されている
- **WHEN** `/opsx-propose` の実行中にリクエストする
- **THEN** strong の対象モデルへルートする

#### Scenario: 表に無いコマンドではステップが始まらない
- **WHEN** 表に無いスキル、テンプレート、および自然言語の入力をする
- **THEN** ステップは始まらず、リクエストはロックのロールへ割り付けられる

#### Scenario: 拡張から渡した開始コマンドも同じステップを開く
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、`sprt-opsx-apply` がスキルとして読み込まれており、`/spirits-role opsx-apply role strong` が設定されている
- **WHEN** `/skill:sprt-opsx-apply <change名> <塊のタスク>` がセッションへ渡され、その run でリクエストする
- **THEN** `opsx-apply` のステップが始まり、そのリクエストは strong の対象モデルへルートされる

### Requirement: strong フェーズの開始
システムは、ステップの開始を、その開始コマンドとして一覧に載るスラッシュコマンド入力を受け取ったときに行わなければならない。(SHALL) 名前の範囲は Pi が展開するときと同じ規則で切る。スキルは `/skill:` の直後から最初の半角スペースまで、テンプレートは `/` の直後から最初の空白文字までとする。
開始コマンドが複数あるステップでは、いずれかを受け取ったときに同じステップを開始する。(SHALL) Pi がスキルまたはテンプレートとして展開しない入力、モデルが SKILL.md を読み取っただけの場合、および steer や follow-up として渡された入力では開始してはならない。(SHALL)
実行中のステップがあるときに別のステップの開始コマンドを受け取った場合、システムは現在のステップを終えて新しいステップを開始する。(SHALL)

#### Scenario: 起動後の最初のリクエストは strong
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、normal がロックされている
- **WHEN** `/skill:sprt-opsx-verify-deep <change 名>` を送る
- **THEN** その run のリクエストは strong の対象モデルへルートする

#### Scenario: 対象外のスキルでは遷移しない
- **WHEN** 表の開始コマンドに載っていないスキルを `/skill:` で起動し、その run でリクエストする
- **THEN** 新しいステップは始まらず、継続中のステップが無ければリクエストはロックのロールへルートする

#### Scenario: 展開されないスキルコマンドでは遷移しない
- **WHEN** `/skill:sprt-opsx-verify-deep` の直後に半角スペースではなく改行が続き、後続行に半角スペースを含む入力を送る
- **THEN** Pi はその入力をスキルとして展開せず、ステップは始まらない

#### Scenario: SKILL の読み取りだけでは遷移しない
- **GIVEN** 入力なしにモデルが SKILL.md を読み取った
- **WHEN** 同じ run の次のリクエストを受ける
- **THEN** 直前の位相を維持し、位相が未決定の場合はロックのロールへルートする

#### Scenario: テンプレートとスキルで同じステップ
- **GIVEN** `spirits/auto` が選択され、`opsx-ff` のロールが strong に設定されている
- **WHEN** `/opsx-ff` を送った run と、`/skill:openspec-ff-change` を送った run のそれぞれでリクエストする
- **THEN** どちらも strong の対象モデルへルートする

#### Scenario: ステップからステップへ移る
- **GIVEN** `opsx-propose` のステップが継続中のセッションである
- **WHEN** `/opsx-apply` を送る
- **THEN** `opsx-propose` は終わり、その run のリクエストは `opsx-apply` のロールの対象へルートされる

### Requirement: strong フェーズの維持と解除
システムは、継続するステップについて、run が settled した後もそのステップを維持しなければならない。(MUST) 継続中のステップでは、スキルおよびテンプレートの起動でない idle 入力に対して、ステップのロールと thinking レベルを適用し続ける。(SHALL) 質問への回答と追加指示は同じステップで走る。
継続しないステップは、run が settled したときにセッションのロックへ戻す。(MUST)
継続するステップでも、そのステップを開始してから 1 回のリクエストも解決ないうちに次の idle 入力を受けたときは、ステップを終えてロックへ戻らなければならない。(MUST) run が始まらなかった開始コマンドのステップは次の run へ持ち越さない。
継続中のステップがあるとき、表に無いスキルまたはテンプレートの起動、`/spirits-clear`、およびロールのロックにより、そのステップを終えてロックへ戻らなければならない。(MUST)
run の実行中に steer や follow-up として受け取った入力では、ステップと位相を変えない。(MUST) run の実行中にロールのロックが指定された場合は、ステップの途中でもそのロックに従う。(SHALL)

#### Scenario: 回答の run もステップのロール
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定されており、`/opsx-propose` の run が settled した
- **WHEN** 続けて「はい、進めて」と送る
- **THEN** その run のリクエストは strong の対象モデルへルートされる

#### Scenario: 始まらなかったスキル実行を持ち越さない
- **GIVEN** normal をロックしておらず、継続しないステップの開始コマンドを送ったが、認証エラーなどで run が始まらなかった
- **WHEN** 次に idle 入力でリクエストする
- **THEN** その run のリクエストは normal の対象モデルへルートする

#### Scenario: run が始まらなかった継続ステップを持ち越さない
- **GIVEN** normal がロックされており、継続する `opsx-propose` の開始コマンドを送ったが、認証エラーなどで run が始まらなかった
- **WHEN** 次に idle 入力でリクエストする
- **THEN** `opsx-propose` は走っておらず、その run のリクエストは normal の対象モデルへルートされる

#### Scenario: ロック中の入力はロックを解除しない
- **GIVEN** `spirits/auto` が選択され、strong がロックされており、strong の対象が設定されている
- **WHEN** 開始コマンド以外の入力を send し、その run のリクエストを受ける
- **THEN** リクエストは strong の対象モデルへルートする

#### Scenario: 次のコマンドでロックへ戻る
- **GIVEN** `opsx-propose` のステップが継続中であり、normal がロックされている
- **WHEN** 表に載らないスキルを `/skill:` で起動し、続いて idle 入力でリクエストする
- **THEN** ステップは終わり、リクエストは normal の対象モデルへルートされる

#### Scenario: クリアでステップが終わる
- **GIVEN** `opsx-propose` のステップが継続中である
- **WHEN** `/spirits-clear` を実行し、続いて idle 入力でリクエストする
- **THEN** ステップは終わっており、リクエストはロックのロールの対象へルートされる

### Requirement: strong フェーズからの復帰
システムは、継続しないステップについて、run が settled したとき、中断された場合とエラーで終わった場合も含めて、ロールをセッションがロックしているロールへ戻さなければならない。(MUST) 継続するステップの run が settled したときは、ステップと位相を維持する。(MUST)
新規セッションの開始では継続中のステップを終えなければならない。(MUST) 拡張の再読み込み、起動時の再開、復帰、分岐作成では、ステップとロックを「再読み込みをまたぐロックと継続中のステップ」に従って戻す。(SHALL)

#### Scenario: 正常終了後に戻る
- **GIVEN** deep verify スキルの strong リクエストを含むセッションが走っており、strong をロックしていない
- **WHEN** run が完了して settled する
- **THEN** その後の最初のリクエストは normal の対象モデルへルートする

#### Scenario: 中断後も戻る
- **GIVEN** deep verify スキルの strong フェーズで走っており、strong をロックしていない
- **WHEN** 利用者が Escape で中断して settled する
- **THEN** その後の最初のリクエストは normal の対象モデルへルートする

#### Scenario: 失敗しても戻る
- **GIVEN** deep verify スキルの strong フェーズで走っており、strong をロックしていない
- **WHEN** provider のエラーで run が終わる
- **THEN** ロールは normal に戻っている

#### Scenario: ロックしたロールへ戻る
- **GIVEN** 利用者が strong をロックしており、対象スキルの run が強いモデルで走った
- **WHEN** run が settled する
- **THEN** その後の最初のリクエストは strong の対象モデルへルートする

#### Scenario: 新規セッションではステップが消える
- **GIVEN** `opsx-propose` のステップが継続中である
- **WHEN** 新しいセッションを開始して idle 入力でリクエストする
- **THEN** ステップは走っておらず、セッションのロックのロールの対象へルートされる

### Requirement: strong が使えないときのフォールバック
システムは、strong フェーズで strong の対象を解決できないか、その provider が資格情報を持たない場合、normal へフォールバックしなければならない。(MUST)
strong が未設定のときは何も警告してはならない。設定されているのに使えないときは利用者に通知し、同一 run 内で同じ理由の通知を繰り返してはならない。(SHALL)

#### Scenario: 未設定なら黙って normal
- **GIVEN** strong の対象が設定されていない
- **WHEN** deep verify スキルの実行中にリクエストする
- **THEN** normal の対象モデルで動作し、通知は表示されない

#### Scenario: 資格情報が無ければ normal へ寄せて通知する
- **GIVEN** strong の対象の provider が資格情報を持たない
- **WHEN** deep verify スキルの実行中にリクエストする
- **THEN** normal の対象モデルへルートし、理由を示す通知が 1 件表示される

#### Scenario: 同一 run では通知を重複させない
- **GIVEN** strong の対象の provider が資格情報を持たない
- **WHEN** 同じ run 内で 3 回リクエストする
- **THEN** 通知は合計 1 件表示される

### Requirement: normal の対象の解決
システムは normal の対象を、その時点の normal の対象の指定、それが無いまたは使えない場合はその時点の既定 provider と既定モデル、それも使えない場合は直近の成功レスポンスの物理モデルの順で解決し、どれも使えない場合はリクエストをエラーで終わらせなければならない。(MUST)
normal の対象の指定が設定されているのに使えない場合、システムは利用者に通知し、同一 run 内で同じ理由の通知を繰り返してはならない。(SHALL) 指定の有無にかかわらず、既定 provider と既定モデルが解決できず直近の成功レスポンスの物理モデルへ寄せたときも、その旨を通知し、同一 run 内で同じ理由の通知を繰り返してはならない。(SHALL) 指定が無く、既定 provider と既定モデルへ寄せられたときは通知してはならない。(MUST)
normal の対象の指定および既定モデルが振り分け用のモデル自身を指す場合、システムはそれを解決できないものとして扱わなければならない。(MUST)
直近の成功レスポンスが strong の対象モデルによるものでも、システムはそのモデルを normal の対象として使い、ロールは normal として記録する。

#### Scenario: 既定モデルが normal になる
- **GIVEN** normal の対象の指定が無く、既定 provider と既定モデルが `anthropic/claude-sonnet-4-5` である
- **WHEN** normal フェーズでリクエストする
- **THEN** `anthropic/claude-sonnet-4-5` へルートし、通知は表示されない

#### Scenario: 指定が失われたら既定へ寄せる
- **GIVEN** normal の対象の provider が資格情報を持たず、既定 provider と既定モデルは解決できる
- **WHEN** normal フェーズでリクエストする
- **THEN** 既定の物理モデルへルートし、理由を示す通知が 1 件表示される

#### Scenario: 既定モデルを失ったら直近のモデルで続ける
- **GIVEN** normal の対象の指定が無く、既定モデルは解決できず、直近の成功レスポンスが `openai/gpt-5.6-luna` である
- **WHEN** normal フェーズでリクエストする
- **THEN** `openai/gpt-5.6-luna` へルートし、通知が 1 件表示される

#### Scenario: どちらも無ければエラーで終わる
- **GIVEN** normal の対象の指定が無く、既定モデルが解決できず、直近の成功レスポンスもない
- **WHEN** リクエストする
- **THEN** リクエストはエラー応答で終わり、セッションは次の入力を受け付けられる

#### Scenario: 振り分け用のモデルを既定にしている
- **GIVEN** normal の対象の指定が無く、既定モデルが `spirits/auto` 自身である
- **WHEN** normal フェーズでリクエストする
- **THEN** 既定を解決できないものとして扱い、直近の成功レスポンスが無ければリクエストはエラーで終わる

#### Scenario: normal の対象の指定が効く
- **GIVEN** normal の対象に `local/qwen3.8-flash` が設定され、既定 provider と既定モデルが `anthropic/claude-sonnet-4-5` である
- **WHEN** normal フェーズでリクエストする
- **THEN** `local/qwen3.8-flash` へルートする

#### Scenario: strong の直後に既定を失った
- **GIVEN** 直前の run が strong の対象モデルで成功しており、既定モデルの provider から資格情報が消えた
- **WHEN** 次の normal リクエストを受ける
- **THEN** 直近の成功レスポンスのモデルへルートし、通知が 1 件表示される

### Requirement: ロールの記録と復元
システムは、ロックの変更とステップの変化をそのセッション分岐に記録し、その分岐でセッションを開始するとき（起動時の再開、復帰、分岐作成、再読み込み）に、記録からロックと継続中のステップを戻さなければならない。(SHALL) 分岐間の移動では、ステップを移動先の記録に合わせ、ロックは変えない (「分岐の移動でステップを移動先の分岐の記録に合わせる」)。
記録は spirits 専用の role entry と step entry に書く。(MUST) ホストが所有する virtual model 用の状態 entry には、拡張から書き込んでならない。(MUST)
ルート結果の `ModelRoute.role` は設定せず、role の記録・復元・表示は spirits の状態だけを正とする。(MUST) ホストの `ModelRoute.role` は使わない。(MUST)
記録が無い、または記録された値を読み取れない場合は、ロール未決定として扱い、ロックは既定ロール（未設定なら normal）とする。(SHALL)
再読み込み以外のセッションの開始では、継続しないステップの run のロール (strong フェーズ) を記録から戻さない。(MUST) 継続しないステップの記録が開いたままなのは、その run の途中でセッションが閉じたことを示し、中断された run はロックへ戻るからである。 戻した継続中のステップのロールと thinking レベルは、戻した後の最初のリクエストで現在の設定から解決する。戻す範囲と戻さない範囲は「再読み込みをまたぐロックと継続中のステップ」に従う。
role の表示は拡張の status 行の badge で行い、ホストのモデル表示の位置や消去の有無を共有しない。(SHALL) badge は直近のリクエストの履歴でも記録されたロールの写しでもなく、戻した状態からの次のリクエストの解決の射影とする。(MUST)

#### Scenario: 復帰後にロールが戻る
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定され、`opsx-propose` が継続中のままセッションが保存されている
- **WHEN** そのセッションを復帰する
- **THEN** ロックは normal、`opsx-propose` は継続中で、badge は strong の解決で描かれる
- **AND** 復帰後の最初の idle 入力のリクエストは strong の対象モデルへルートする

#### Scenario: 分岐ごとにロールを持つ
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定されており、分岐 A の最新のステップの記録は `opsx-propose`、分岐 B にはステップの記録が無い
- **WHEN** 分岐 B へ移動する
- **THEN** 次のリクエストのロールは normal で badge も normal の解決を描き、分岐 A へ戻ると strong に戻る

#### Scenario: 旧形式の記録はロール未決定
- **GIVEN** `spirits/auto` が選択され、ロールを含まない形式の記録だけのセッションがある
- **WHEN** そのセッションを復帰する
- **THEN** 記録されたロールは復元されず、ロックは既定ロールになり、badge はその既定ロールの解決を描く

#### Scenario: 読み取れない記録はロール未決定
- **GIVEN** `spirits/auto` が選択され、記録のロールが文字列でない値(数値など)である
- **WHEN** その分岐を読み込み、拡張の status 行を描画する
- **THEN** 記録されたロールは復元されず、描画は継続し、badge は既定ロールから解決した値を示す

#### Scenario: 既定ロールで開始する
- **GIVEN** 既定ロールが strong で、記録のない新しいセッションであり、`spirits/auto` が選択されている
- **WHEN** セッションを開始する
- **THEN** セッションのロックは strong になり、拡張の status 行に strong の解決が出る
- **AND** 次のリクエストは strong の対象モデルへルートされる

#### Scenario: 物理モデルで開始するときは記録しない
- **GIVEN** 既定ロールが strong で、記録のない新しいセッションであり、現在のモデルが物理モデルである
- **WHEN** セッションを開始する
- **THEN** セッションのロックは strong になるが、badge はロールを示さず、振り分けが無効であることを示す

#### Scenario: 復帰では既定ロールを記録しない
- **GIVEN** `spirits/auto` が選択され、既定ロールが strong で、ロールを含まない形式の記録だけのセッションがある
- **WHEN** そのセッションを復帰する
- **THEN** セッションのロックは strong になるが、セッションに記録は追記されず、badge は既定ロールから解決した値を描く

#### Scenario: 振り分けの失敗では記録を更新しない
- **GIVEN** 記録されたロールが normal である
- **WHEN** strong へ振り分けようとして振り分け自体が失敗する
- **THEN** 記録されたロールは normal のまま、リクエストはエラー応答で終わる

#### Scenario: 再読み込みではロックを引き継ぐ
- **GIVEN** managed 経路で `spirits/auto` が選択され、normal をロックしている
- **WHEN** 設定の変更に伴う拡張の再読み込みが終わった後の最初のリクエストを受ける
- **THEN** そのリクエストは normal の対象モデルへルートし、ロックは既定ロールへ戻っていない

#### Scenario: ホストの状態 entry には書かない
- **WHEN** managed 経路でロールを決定する
- **THEN** ホストの virtual model 用の状態 entry は追加も変更もされず、role は spirits 専用の entry にだけ記録される

#### Scenario: ModelRoute の role は使わない
- **WHEN** `spirits/auto` がリクエストをルーティングする
- **THEN** ルート結果はモデルと thinking level だけを返し、role は spirits の記録と拡張の status 行だけが表す

### Requirement: 既定ロールの読み取り
システムは、既定ロールを、承認済みのプロジェクト設定に `models.role` が読めるときはそれを、無ければユーザー設定の `models.role` から、大文字小文字を区別せずに `normal` または `strong` に解決できるときだけそれを使わなければならない。(SHALL) プロジェクトの role 設定の読み取りは `.pi/settings.json` を参照してはならない。(MUST NOT) 設定が無い、空である、文字列でない、またはどちらでもない場合、システムは既定ロールを未設定として扱い、初期ロールは normal とし、その理由を通知してはならない。(SHALL)
既定ロールの読み取りは、セッションの開始時（起動、`/new`、復帰、分岐作成、再読み込み）にだけ行い、分岐間の移動では行ってはならない。(SHALL)

#### Scenario: strong の既定ロールを読み取る
- **GIVEN** 解決対象の設定（承認済みのプロジェクト設定またはユーザー設定）の既定ロールが `strong` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが strong になる

#### Scenario: 大文字小文字を区別しない
- **GIVEN** 解決対象の設定の既定ロールが `STRONG` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが strong になる

#### Scenario: プロジェクトの既定ロールがユーザーより優先される
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.role` が strong に、ユーザー設定の `models.role` が normal である
- **WHEN** セッションを開始する
- **THEN** 初期ロールは strong になる

#### Scenario: プロジェクト設定が未承認ならユーザー設定から読む
- **GIVEN** プロジェクトの `.spirits/settings.json` に `models.role` が strong と書かれているが、その内容は未承認であり、ユーザー設定の `models.role` が normal である
- **WHEN** セッションを開始する
- **THEN** 初期ロールは normal になり、プロジェクトの strong は適用されない

#### Scenario: pi の models 配下は読まない
- **GIVEN** 信頼済みプロジェクトの `.pi/settings.json` に `models.role` が strong と書かれ、プロジェクトとユーザーの `.spirits` 側の設定に `models.role` が無い
- **WHEN** セッションを開始する
- **THEN** 初期ロールは normal になり、`.pi/settings.json` の strong は適用されない

#### Scenario: 設定が無い
- **GIVEN** 解決対象のいずれの設定にも既定ロールの設定がない
- **WHEN** セッションを開始する
- **THEN** 初期ロールが normal になり、通知は表示されない

#### Scenario: 不正な値は未設定扱い
- **GIVEN** 解決対象の設定の既定ロールが `banana` である
- **WHEN** セッションを開始する
- **THEN** 初期ロールが normal になり、通知は表示されない
- **AND** 設定ファイルは変更されない

#### Scenario: 設定の編集は次の開始から効く
- **GIVEN** セッションが実行中で、既定ロールが normal である
- **WHEN** 解決対象の設定の既定ロールを strong に編集し、分岐間を移動する
- **THEN** 実行中のセッションのロールは変わらない
- **AND** 次に開始するセッションの初期ロールは strong になる

### Requirement: 振り分け用のモデルを選ぶ親の子セッション
システムは、`spirits/auto` を選択した親セッションが子エージェントセッションを起動するとき、親の run と同じ解決で子に渡す物理モデルと thinking レベルを決めなければならない。(SHALL)
位相が strong で strong の対象が解決できるときは strong の対象を、それ以外の場合(strong 未設定、strong が使えない、位相が normal)は normal の対象を子の対象にする。子の対象の判定には、振り分け本体が既に行う資格情報の確認以外の解決規則を追加してはならない。(MUST)
子の起動では、対象の解決とフォールバックについて通知してはならない。(MUST)

#### Scenario: strong 位相の子は strong の対象
- **GIVEN** 親セッションが `spirits/auto` を選択していて、ロール位相が strong で、strong の対象が利用可能
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡すモデルは strong の対象の物理モデルである

#### Scenario: normal 位相の子は既定モデル
- **GIVEN** 親セッションが `spirits/auto` を選択していて、ロール位相が normal で、normal の対象の指定が無く、既定 provider と既定モデルが `anthropic/claude-sonnet-4-5` である
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡すモデルは `anthropic/claude-sonnet-4-5` である

#### Scenario: 子の thinking レベルは親の run と同じ解決
- **GIVEN** 親セッションが `spirits/auto` を選択していて、位相が normal であり、normal の thinking レベルが high に設定され、セッションの選択値が medium である
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡す thinking レベルは high である

#### Scenario: strong が使えなければ黙って normal の対象
- **GIVEN** 親セッションが `spirits/auto` を選択していて、ロール位相が strong だが strong の対象が解決できない
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡すモデルは normal の対象であり、通知は表示されない

#### Scenario: 既定モデルを失った子は直近の成功レスポンス
- **GIVEN** 親セッションが `spirits/auto` を選択していて、normal の対象の指定と既定モデルは解決できず、直近の成功レスポンスが `anthropic/claude-sonnet-4-5` で、その provider に資格情報がある
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡すモデルは `anthropic/claude-sonnet-4-5` である

#### Scenario: 直近の成功レスポンスに資格情報が無い
- **GIVEN** 親セッションが `spirits/auto` を選択していて、normal の対象の指定と既定モデルは解決できず、直近の成功レスポンスが `openai/gpt-5.6-luna` で、その provider に資格情報が無い
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子は起動せず、試みたロールと資格情報が無いことを名指すエラーになる

#### Scenario: 子の対象がどちらも使えない
- **GIVEN** 親セッションが `spirits/auto` を選択していて、normal の対象も直近の成功レスポンスの物理モデルも使えない
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子は起動せず、試みたロールと不足している設定を名指すエラーになる

#### Scenario: 物理モデルを選ぶ親は振り分けない
- **GIVEN** 親セッションが物理モデルを選択していて、ロール位相が strong
- **WHEN** 親のセッションから子エージェントセッションを起動する
- **THEN** 子に渡すモデルは親のモデルそのままであり、strong の対象は使われない

#### Scenario: 設定変更は次の子から反映する
- **GIVEN** 親セッションが `spirits/auto` を選択していて、ロール位相が strong で、子を 1 回起動した後に strong の対象の設定が変わった
- **WHEN** 同じ親セッションから子をもう 1 回起動する
- **THEN** 2 回目の子には変更後の設定で解決した対象が渡される

### Requirement: normal ロールの対象設定
システムは、単一のモデル指定を normal ロールの対象として設定ファイルから読み取らなければならない。(SHALL) 指定は provider とモデル ID の組、またはモデル ID だけを受け付け、モデル ID だけの場合はその時点の既定 provider で解決する。指定が無い、空である、文字列でない場合、システムは normal の対象を未設定として扱わなければならない。(SHALL) 未設定の normal の対象は Pi の既定モデルで満たす。

#### Scenario: provider 付きの指定が効く
- **GIVEN** normal の対象に `local/qwen3.8-flash` が設定されている
- **WHEN** normal フェーズのリクエストを受ける
- **THEN** `local/qwen3.8-flash` へルートする

#### Scenario: provider を省略した指定
- **GIVEN** 既定 provider が `anthropic` で、normal の対象が `claude-sonnet-4-5` である
- **WHEN** normal フェーズのリクエストを受ける
- **THEN** `anthropic/claude-sonnet-4-5` へルートする

#### Scenario: 不正な値は未設定扱い
- **GIVEN** normal の対象に空文字列または数値が設定されている
- **WHEN** normal フェーズのリクエストを受ける
- **THEN** 指定は未設定として既定モデルへルートし、通知は表示されない
- **AND** 設定ファイルは変更されない

### Requirement: ロールとステップの thinking レベルの解決
システムは、リクエストごとに thinking レベルを、現在のステップの設定、実際に応答するロールの設定、セッションの選択値の順で解決しなければならない。(SHALL) 解決したレベルを要求に載せるのは、振り分け用のモデルが選択されているセッションに限定する。(SHALL) 物理モデルが選択されているセッションでは thinking レベルを変えない。strong が使えなくて normal へ落ちた場合は normal の設定を使う。(SHALL)
解決したレベルを解決先のモデルへ丸める処理は Pi に委ね、spirits は丸めを行わない。(MUST)
設定の読み取りは strong と normal のそれぞれの指定について、設定が無い、空である、文字列でない、thinking レベルの語彙に無い場合、未設定として扱わなければならない。(SHALL) 未設定と扱った理由を振り分け時に通知してはならない。(MUST)

#### Scenario: ロールの thinking が選択値より優先される
- **GIVEN** normal の thinking レベルが high に設定され、セッションの選択値が medium であり、normal の対象は利用可能である
- **WHEN** normal フェーズでリクエストする
- **THEN** リクエストの thinking レベルは high である

#### Scenario: strong が落ちれば normal のレベル
- **GIVEN** strong の thinking レベルが max、normal の thinking レベルが low に設定され、strong の対象が解決できない
- **WHEN** strong 位相でリクエストする
- **THEN** normal の対象モデルへルートし、thinking レベルは low である

#### Scenario: どちらも未設定なら選択値
- **GIVEN** 2 つのロールの thinking レベルが未設定で、セッションの選択値が medium である
- **WHEN** normal フェーズでリクエストする
- **THEN** リクエストの thinking レベルは medium である

#### Scenario: 語彙に無い値は未設定
- **GIVEN** normal の thinking レベルに `banana` が設定されている
- **WHEN** normal フェーズでリクエストする
- **THEN** 指定は未設定としてセッションの選択値が使い、通知は表示されない

#### Scenario: 物理モデル選中は thinking レベルを変えない
- **GIVEN** normal の thinking レベルが high に設定され、セッションの選択値が medium であり、現在のモデルが物理モデルである
- **WHEN** リクエストする
- **THEN** リクエストの thinking レベルは medium のままで、high は載らない

### Requirement: ステップ設定の読み取り
システムは、ステップ名を鍵とする設定の集合から、各ステップのロールと thinking レベルを読み取らなければならない。(SHALL) どちらも省略できる。ロールはロールの語彙で、thinking レベルは thinking レベルの語彙で、大文字小文字を区別せずに解決できるときだけ使う。
型違い、空、語彙外の値、一覧に無いステップ名は未設定として扱わなければならない。(SHALL) ステップ名のキーは一覧の綴りと完全に一致するときだけ読み、大文字小文字の違うキーは一覧に無いステップ名として扱う。(SHALL) 読み取り時にその理由を通知してはならない。(MUST) 設定ファイルを書き換えてはならない。(MUST)

#### Scenario: role だけ指定されたステップ
- **GIVEN** `opsx-new` のステップ設定にロールだけがあり、thinking レベルが無い
- **WHEN** そのステップの run でリクエストする
- **THEN** ロールは設定値を使い、thinking レベルはロールの設定またはセッションの選択値から決まる

#### Scenario: 一覧に無いステップ名
- **GIVEN** 一覧に無い名前 `opsx-teleport` のステップ設定がある
- **WHEN** どのリクエストの解決でも設定を読み取る
- **THEN** その設定は無視され、通知は表示されず、振り分けは既存の規則どおりに進む

#### Scenario: 不正な値は未設定
- **GIVEN** `opsx-sync` のステップ設定のロールが真偽値である
- **WHEN** `/opsx-sync` の run でリクエストする
- **THEN** ロールはステップ既定またはロックから決まり、通知は表示されない

#### Scenario: 綴りの違うステップ名
- **GIVEN** 設定ファイルに `OpsX-Propose` というキーのステップ設定があり、`opsx-propose` のキーは無い
- **WHEN** `/opsx-propose` の run でリクエストし、続けて `/spirits-role status` を実行する
- **THEN** そのステップ設定は使われず、status には `OpsX-Propose` が一覧に無いステップ名として無視されている旨が出る

### Requirement: 再読み込みをまたぐロックと継続中のステップ
システムは、managed 経路でセッションが開始したとき（拡張の再読み込み、起動時の再開、復帰、分岐作成）、セッションのロックと継続中のステップを、開始前の実行環境または分岐の記録から戻さなければならない。(SHALL) 継続しなかったステップ、および `/spirits-clear` やロックの変更で終わったステップを戻してはならない。(MUST) 再読み込み以外の開始では、記録が開いたままの継続しないステップも戻してはならない。(MUST) 新規セッションは記録を持たないので、ステップは無く、ロックは既定ロールとなる。
セッションの開始で継続中のステップを戻すときは、「ステップなし」の記録を追記してはならない。(MUST NOT) 再読み込み以外の開始で、記録が開いたままの継続しないステップを棄却したときは、その棄却をステップの記録として追記しなければならない。(SHALL) 追記は、その後の再読み込みが棄却したステップを戻さない形でなければならない。(MUST)
引き継ぐのは継続中のステップ名だけでよい。そのステップのロールと thinking レベルは、開始の前と同じ値を保持するのではなく、開始後の最初のリクエストで現在の設定から解決する。(MUST)
開始の後も、badge と status 表示が戻した位相と一致しなければならない。(SHALL) 開始の後に描く badge のロールは、戻したステップとロックから、ステップ設定・ステップの既定ロール・ロックの順で解決したロールとし、その要求に載る thinking レベルも同じ解決から描く。(MUST)

#### Scenario: 設定変更の再読み込みをまたぐ
- **GIVEN** 継続するステップが走っており、そのステップの thinking レベルが設定されている
- **WHEN** `/spirits-role` での設定変更に伴う拡張の再読み込みが終わる
- **THEN** 同じステップが継続中で、次のリクエストは再読み込み前と同じロールと thinking レベルで走る

#### Scenario: ステップ設定のロールを badge に出す
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定され、strong の thinking レベルが high に設定されており、`opsx-propose` が継続中である
- **WHEN** 拡張の再読み込みが終わる
- **THEN** badge は `[strong high]` と描かれ、次のリクエストは strong の対象モデルへルートされる

#### Scenario: 復帰でも継続中のステップを戻す
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定され、`opsx-propose` が継続中のままセッションが保存されている
- **WHEN** そのセッションを復帰して idle 入力でリクエストする
- **THEN** `opsx-propose` は継続中で、リクエストは strong の対象へルートされる

#### Scenario: 開き直したセッションでは後の再読み込みでも復元しない
- **GIVEN** 継続する `opsx-propose` を `/spirits-clear` で終えた後に終了したセッションが保存されており、そのセッションの最新のステップの記録は「ステップなし」である
- **WHEN** 新しいプロセスでそのセッションを開き(起動時の再開、復帰、分岐作成のいずれでも)、`/spirits-role normal thinking high` で設定を変えて拡張の再読み込みが行われ、idle 入力でリクエストする
- **THEN** ステップは復元されず、リクエストはロックのロールの対象へルートされる

#### Scenario: 開き直したセッションは開いた時点で戻し、再読み込みの後も同じ
- **GIVEN** 継続する `opsx-propose` が走っている間に終了したセッションが保存されており、そのセッションの最新のステップの記録は `opsx-propose` である
- **WHEN** 新しいプロセスでそのセッションを開き(起動時の再開、復帰、分岐作成のいずれでも)、`/spirits-role status` を実行し、続いて `/spirits-role normal thinking high` で設定を変えて拡張の再読み込みが行われ、idle 入力でリクエストする
- **THEN** status は現在のステップを `opsx-propose` と示し、再読み込みの後もステップは `opsx-propose` で、リクエストはそのステップのロールの対象へルートされる
- **AND** 開始によって「ステップなし」の記録は追記されていない

#### Scenario: 終わったステップは再読み込みで復元しない
- **GIVEN** 継続するステップが走っており、続いて `/spirits-clear` を実行してステップを終えた
- **WHEN** `/spirits-role normal thinking high` で設定を変えて拡張の再読み込みが行われ、idle 入力でリクエストする
- **THEN** ステップは復元されず、リクエストはロックのロールの対象へルートされる

#### Scenario: 復帰では復元しない
- **GIVEN** 継続するステップが走っており、続いて `/spirits-clear` を実行してステップを終えたセッションが保存されている
- **WHEN** そのセッションを復帰して idle 入力でリクエストする
- **THEN** ステップは走っておらず、リクエストはロックのロールの対象へルートされる

#### Scenario: run の途中で閉じた継続しないステップは復帰で戻さない
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`/skill:sprt-opsx-verify-deep` の run の途中でセッションが閉じられ、最新のステップの記録は `sprt-opsx-verify-deep` のままである
- **WHEN** そのセッションを復帰して idle 入力でリクエストする
- **THEN** ステップは走っておらず、badge は normal の解決を描き、リクエストは normal の対象へルートされる

#### Scenario: 棄却した継続しないステップは再読み込みでも戻さない
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`/skill:sprt-opsx-verify-deep` の run の途中でセッションが閉じられ、最新のステップの記録は `sprt-opsx-verify-deep` のままである
- **WHEN** そのセッションを復帰した後、`/spirits-role normal thinking high` で設定を変えて拡張の再読み込みが行われ、idle 入力でリクエストする
- **THEN** ステップは復元されず、badge は normal の解決を描き、リクエストは normal の対象へルートされる

#### Scenario: 再読み込み中の設定変更は継続中のステップに次から効く
- **GIVEN** 継続する `opsx-propose` が走っており、そのステップのロールが normal に設定されている
- **WHEN** 一覧で `opsx-propose` のロールを strong に変えて再読み込みが終わり、idle 入力でリクエストする
- **THEN** 同じステップが継続中で、リクエストは strong の対象モデルへルートされる

### Requirement: 分岐の移動でステップを移動先の分岐の記録に合わせる
システムは managed 経路で、セッションの分岐間を移動したとき、ステップを移動先の分岐の最新のステップの記録に合わせなければならない。(SHALL) 記録が一覧に載るステップ名を示すときはそのステップを継続中とし、「ステップなし」の記録、記録が無いとき、および記録が一覧に無い名前や読み取れない値のときはステップを終える。(SHALL) 別の分岐で終えたステップでも、移動先の分岐の記録で終わっていなければ継続中とする。
移動ではステップの記録を追記してはならない。(MUST) 移動先の分岐の記録がすでにその分岐の状態を表しているからである。ロックは移動で変えない。(MUST)
移動の直後と、その後の拡張の再読み込みの後で、ステップは同じでなければならない。(MUST) badge は移動の後に、再読み込みのときと同じ解決で描き直す。(SHALL)

#### Scenario: 終えたステップの手前へ移る
- **GIVEN** `/opsx-propose` の run の後に `/spirits-clear` でステップを終えたセッションである
- **WHEN** 分岐の移動で `/opsx-propose` の記録と終了の記録のあいだのノードへ移って `/spirits-role status` を実行し、続いて `/spirits-role normal thinking high` で設定を変えて拡張の再読み込みが行われた後に、もう一度 `/spirits-role status` を実行する
- **THEN** どちらの status も現在のステップを `opsx-propose` と示し、移動によるステップの記録は追記されていない

#### Scenario: ステップの記録より前へ移る
- **GIVEN** `opsx-propose` が継続中で、normal がロックされている
- **WHEN** 分岐の移動で `/opsx-propose` を送る前のノードへ移って idle 入力でリクエストし、続いて設定変更に伴う拡張の再読み込みの後にもう一度 idle 入力でリクエストする
- **THEN** どちらのリクエストもステップなしでロックのロールの対象へルートされ、移動によるステップの記録は追記されていない

#### Scenario: 一覧に無いステップ名の記録へ移る
- **GIVEN** managed 経路で `opsx-propose` が継続中で、移動先の分岐の最新のステップの記録が一覧に無い名前 `opsx-teleport` である
- **WHEN** その分岐へ移動して `/spirits-role status` を実行し、続いて設定変更に伴う拡張の再読み込みの後にもう一度 `/spirits-role status` を実行する
- **THEN** どちらの status も現在のステップを「なし」と示す

#### Scenario: 移動の後に badge を描き直す
- **GIVEN** managed 経路で `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定され、strong の thinking レベルが high に設定されており、ステップは走っていない
- **WHEN** 最新のステップの記録が `opsx-propose` の分岐へ移動する
- **THEN** badge は `[strong high]` と描き直される

### Requirement: 振り分け先の収容量に会話を収めるための先行圧縮
システムは、振り分け用のモデルを選択しているセッションで、次のリクエストで応答する物理モデルの収容量と、入力を受信した時点で積まれている会話(展開前の本文と、ブランチ射影の和の推算)とを、リクエストを開始する前に比べなければならない。(SHALL) 測った量が pi の自動 compaction の判定に使う閾値(収容量から reserve を引いた値)を越えている場合、システムはそのリクエストの前に会話の圧縮を行い、圧縮の直後に同じ基準でもう一度測らなければならない。(SHALL) 比較する収容量はロールではなく実際に応答する物理モデルの収容量とし、閾値・reserve・keep は pi が設定から解決するものと同じ値を用い、spirits 側に新しい数値の既定を増やしてはならない。(SHALL) スキルとテンプレートの展開で増える量と、実行中の run 中のロール切り替えは判定の保証範囲外とし、host の送信前圧縮と overflow 復旧に任せる。

#### Scenario: 大きい枠のロールから小さい枠の既定へ戻る最初の入力
- **GIVEN** 振り分け用のモデルが選択され、strong の対象は収容量 128000、既定の normal の対象は収容量 32000 で、strong のステップは終わっている
- **AND** 会話の推算が normal の対象の閾値(収容量から reserve を引いた値)を越えている
- **WHEN** 続けて対話端末で idle な入力でリクエストする
- **THEN** 会話リクエストより前に要約のためのモデル呼び出しがあり、会話は圧縮されたうえで normal の対象へ送られる

#### Scenario: 収まっている場合は圧縮しない
- **GIVEN** 振り分け用のモデルが選択され、会話は応答する normal の対象の閾値に収まっている
- **WHEN** idle な入力でリクエストする
- **THEN** 要約のためのモデル呼び出しは 0 件で、リクエストはそのまま normal の対象へ送られる

#### Scenario: 圧縮はロールと thinking を変えない
- **GIVEN** 先行する圧縮が成立した直後のリクエストである
- **WHEN** そのリクエストが走る
- **THEN** 応答するロールと要求される thinking レベルは圧縮前と同じ解決である

### Requirement: 圧縮後も収まらないリクエストは送らない
システムは、圧縮の直後に測っても会話が応答する物理モデルの閾値に収まらない場合、その会話リクエストを送ってはならない。(MUST) 圧縮が行えなかった場合、つまり圧縮できる会話が無くもともと閾値を超えている場合と、圧縮の要約が失敗した場合も、同じく会話リクエストを送ってはならない。(MUST) 拒否の判定に使う閾値は、自動 compaction が有効なときの pi の閾値と同一の数値とし、`enabled` の値に依存しない。(SHALL)

#### Scenario: 圧縮後も枠を超える
- **GIVEN** 振り分け用のモデルが選択され、normal の対象の収容量は 32000 で、圧縮後に残る直近の会話だけが閾値を大きく越えていて、要約では減らせる部分が残っていない
- **WHEN** idle な入力でリクエストしようとする
- **THEN** normal の対象への会話リクエストは 0 件で、run は始まらない

#### Scenario: 公称の収容量の内側でも reserve を越えていれば断る
- **GIVEN** normal の対象の収容量は 32000、reserve は 16384 で、圧縮後に残る会話の推算は 20000(32000 には収まるが閾値 15616 を越える)であり、これ以上減らせる部分が無い
- **WHEN** idle な入力でリクエストしようとする
- **THEN** 会話リクエストは 0 件で、理由は推算が収容量ではなく閾値に収まらないことを示す

#### Scenario: 圧縮できる会話が無く、もともと枠を超えている
- **GIVEN** 振り分け用のモデルが選択され、normal の対象の閾値を会話が越えていて、会話の最後の記録が compaction である
- **AND** pi の compaction はその会話に対して新しい compaction を作らない(host の文言は観測であり、契約の照合条件にしない)
- **WHEN** idle な入力でリクエストしようとする
- **THEN** 会話リクエストは 0 件で、run は始まらない

#### Scenario: 圧縮の成立後は送る
- **GIVEN** 会話が normal の対象の閾値を越えていたが、先行する圧縮の直後に測ると収まる
- **WHEN** その入力のリクエストが続く
- **THEN** 会話リクエストは normal の対象へ 1 件送られる

### Requirement: 送らないことを選んだ理由を出す
システムは、リクエストを送らないことを選んだとき、その判断ごとに理由を 1 件通知しなければならない。(SHALL) 理由は、応答するはずだったモデル、その収容量、reserve を含んだ閾値、測った会話の量、および送らないことを選んだ根拠を名指さなければならない。(SHALL) 通知は対話端末と RPC のセッションに届かなければならない。(SHALL) 1 つの判断に対して理由を複数回出してはならない。(MUST NOT)

#### Scenario: 圧縮後も収容量を超えていたことを名指す
- **GIVEN** 先行する圧縮の直後に測っても normal の対象の閾値を超えている
- **WHEN** リクエストを送らない判断をする
- **THEN** 通知は normal の対象のモデルと収容量と測った会話の量を出し、圧縮後も収容量を超えていたことを示す

#### Scenario: 圧縮が成立しなかったことを名指す
- **GIVEN** 圧縮の要約が provider のエラーで失敗した
- **WHEN** リクエストを送らない判断をする
- **THEN** 通知は圧縮が成立しなかったことを名指し、失敗の理由を添える

#### Scenario: RPC の拒否は拡張通知として届く
- **GIVEN** RPC セッションで、normal の対象の閾値に会話が収まらない状態である
- **WHEN** 入力を送ってリクエストを送らない判断になる
- **THEN** 拒否の理由は pi の拡張通知(method `notify`)としてセッションに届き、会話リクエストは 0 件で、run は始まらない

### Requirement: 送らないことを選んだときに入力とロールの状態を残す
システムは、リクエストを送らないことを選んだとき、ロック中のロール、継続中のステップ、および role の表示を、その入力を受信する前の状態へ、既存のステップ開始確認と同じ巻き戻しを使って戻さなければならない。(SHALL) 戻った状態は、リロード、再開、およびブランチ移動のあとに読み返されて同じ位置でなければならない。(SHALL) 対話端末では入力された本文を入力欄へ戻し、RPC では編集欄の復元リクエストを最善を尽くして出さなければならない。(SHALL) 本文の復元が保証されない経路では、本文が戻らない可能性があることを理由に含めなければならない。(SHALL) 送られなかった run のステップが継続中のまま残ってはならない。(MUST NOT)

#### Scenario: 対話端末で断って本文を残す
- **GIVEN** 対話端末で、normal の対象の閾値に会話が収まらない状態である
- **WHEN** 本文を入力して送信し、リクエストを送らない判断になる
- **THEN** 本文は入力欄に戻り、role のロックと継続中のステップと role 表示は入力前と同じで、run は始まっていない

#### Scenario: 断ったあとに読み直すと入力前の位置である
- **GIVEN** リクエストを送らない判断が入力に対して行われた
- **WHEN** そのセッション記録からロールとステップを復元する
- **THEN** ロック中のロールと継続中のステップは、その入力を受信する前と同じ位置である

#### Scenario: 収容量のあるモデルへ替えてから同じ本文を送る
- **GIVEN** 上記の判断で本文が入力欄に戻っている
- **AND** 利用者が振り分け先の normal を収容量の大きいモデルへ替えるか、収容量の十分な物理モデルを選ぶ
- **WHEN** 戻った本文を送る
- **THEN** そのリクエストは走る

#### Scenario: 継続するステップの開始コマンドを断る
- **GIVEN** 継続するステップの開始コマンドを打つと、振り分け先の閾値に会話が収まらない
- **WHEN** そのコマンドを送信してリクエストを送らない判断になる
- **THEN** そのステップは走っておらず、ロールの表示は入力前のままである

#### Scenario: 本文を戻せない経路ではその旨を出す
- **GIVEN** 編集欄の復元が効かない経路から入力され、リクエストを送らない判断になった
- **WHEN** 理由を通知する
- **THEN** 理由は、本文が戻らない可能性があることと実行しなかったこととを含み、run は始まらない

### Requirement: 判定を適用する入力と適用しない入力
システムは、対話端末と RPC のモードで、モデルリクエストを開始する入力に限り、収容量の判定、先行する圧縮、および送信を拒否する判断を適用しなければならない。(SHALL) 実行中の run に合流する入力、モデルリクエストを開始しない入力、拡張から送られた入力、および print と JSON のモードの入力では、圧縮も行わず、送信を拒否もしない。(MUST NOT) 判定のために実行中の run を中断してはならない。(MUST NOT) 判定は展開前の本文と受信時点の会話に基づき、スキルとテンプレートの展開で増える量は host の送信前圧縮に任せる。先行圧縮の在職中に届いた入力は、この要求の通常の判定ではなく、在職中の拒否の要求で扱う。

#### Scenario: 応答中の steering 入力では判定しない
- **GIVEN** run が実行中で、その run が応答するモデルの収容量に会話がかさみそうである
- **WHEN** 実行中に入力を steering として送る
- **THEN** 要約のためのモデル呼び出しは 0 件で拒否も無く、実行中の run はそのまま進む

#### Scenario: モデルを実行しない入力では判定しない
- **GIVEN** 会話は振り分け先の閾値を超えている
- **WHEN** 拡張が登録したコマンドを入力する
- **THEN** 圧縮も拒否も無く、そのコマンドは実行される

#### Scenario: 拡張から送られた入力は対象にしない
- **WHEN** 拡張から送られた入力によってリクエストが始まる
- **THEN** 収容量の判定による拒否は行われず、リクエストは解決された対象へ送られる

#### Scenario: print と JSON のモードは素通りする
- **GIVEN** 会話は振り分け先の閾値を超えていて、pi は print または JSON モードで走っている
- **WHEN** そのモードに入力が渡される
- **THEN** gate による圧縮も拒否も無く、リクエストは pi の通常の挙動で送られる

#### Scenario: スキル起動のコマンドでは展開前の本文で判定する
- **GIVEN** 会話は振り分け先の閾値を超えている
- **WHEN** スキルを起動するコマンドを入力する
- **THEN** 判定は行われ、その判定はスキル展開前の本文と受信時点の会話に基づく

### Requirement: 先行圧縮の要約先の解決
システムは、gate が走らせる先行圧縮に伴う要約のリクエストについて、要約対象の推算がロールの対象の閾値に収まらない場合、現在のカタログと資格情報で解決でき、かつその推算を収容量に収める直近の成功レスポンスの物理モデルで解決しなければならない。(SHALL) gate の先行圧縮に属しないと判別される場合、または上記のモデルが解決できない場合は、ロールの対象で応じなければならない。(SHALL) gate に属さない要約のリクエスト(分岐の要約など)と、会話リクエストの解決先は、この規則で変えてはならない。(MUST NOT) gate の先行圧縮の要約の解決によって、ロールの位相、継続中のステップ、および直近のリクエストの報告を変えてはならない。(MUST NOT)

#### Scenario: 振り分け先より大きい会話の要約
- **GIVEN** 会話の量は 110000 で、normal の対象の収容量は 32000、直近の成功レスポンスは収容量 128000 のモデルによる
- **WHEN** gate の先行圧縮の要約のリクエストが走る
- **THEN** 要約は収容量 128000 のモデルで走り、圧縮後の会話リクエストは normal の対象で走る

#### Scenario: 収容できるモデルが無い
- **GIVEN** 直近の成功レスポンスのモデルも normal の対象と同じ収容量 32000 で、会話はそれを越えていて、他に利用可能な収容量の大きいモデルが無い
- **WHEN** gate の先行圧縮の要約のリクエストが走る
- **THEN** 要約はロールの対象で試みられ、失敗したときは送らない理由にそれが名指される

#### Scenario: 判別できないリクエストは従来どおり
- **GIVEN** gate の先行圧縮が走っていない
- **WHEN** 分岐の要約のリクエストが走る
- **THEN** 解決先はこれまでどおりロールの対象で、gate の規則は働かない

#### Scenario: 要約の解決は位相と報告を変えない
- **GIVEN** 継続するステップが走っており、そのステップのロールが strong に設定されている
- **WHEN** gate の先行圧縮の要約のリクエストが走る
- **THEN** ロックと継続中のステップは圧縮前と同じままであり、直近のリクエストの報告も圧縮前のものが残る

### Requirement: 自動 compaction の設定を打ち消さない
pi の自動 compaction が無効に設定されているとき、システムはその設定を打ち消して圧縮を行ってはならない。(MUST NOT) この設定下で会話が応答する物理モデルの閾値に収まらない場合、システムはその会話リクエストを送ってはならない。(MUST) 拒否に使う閾値は有効なときと同一の数値とする。

#### Scenario: 無効で枠を超えている
- **GIVEN** 自動 compaction が無効で、会話は normal の対象の閾値を超えている
- **WHEN** idle な入力でリクエストしようとする
- **THEN** 要約のためのモデル呼び出しは 0 件で会話リクエストも 0 件であり、理由は自動 compaction が無効であることを名指す

#### Scenario: 無効でも収まっている
- **GIVEN** 自動 compaction が無効で、会話は normal の対象の閾値に収まっている
- **WHEN** idle な入力でリクエストする
- **THEN** リクエストは normal の対象へ送られる

### Requirement: 先行圧縮の在職による入力の拒否
システムは、先行圧縮の経路の最初の await より前に同期で在職を記録し、gate ハンドラの全出口(続行、拒否、および例外)でこれを下ろすまで、`input` イベントに届いたすべての入力を、通常の収容量の判定を通さず、送らずに `handled` と 1 件の理由通知で拒否しなければならない。(SHALL) この拒否は、通常の判定の対象外とした prompt template およびスキル起動にも適用する(拡張コマンドは `input` イベントに届かない)。在職の記録は圧縮の終了イベントおよびエージェント開始のイベントでは下ろしてはならず、gate ハンドラの出口でのみ下ろす。(MUST NOT) 在職中に拒否された入力は、先行して待機している入力のロール・ステップの状態と、その入力の巻き戻しを変えてはならない。(MUST NOT) 圧縮の取り消し(Esc など)は pi の既存の取り消し経路で圧縮を中断させ、システムは取り消された入力について会話リクエストを送らず、状態を復元し、理由に取り消しを名指さなければならない。(SHALL)

#### Scenario: 待ち受け中に届いた入力は送られず理由が返る
- **GIVEN** gate が元の入力のために先行圧縮を待っており、在職が記録されている
- **WHEN** 別の入力が `input` イベントに届く
- **THEN** その入力は送られず、`handled` と 1 件の理由通知が返り、在職中の他の入力の巻き戻しは変わらない

#### Scenario: 在職中のテンプレートとスキル起動も断る
- **GIVEN** gate の先行圧縮の在職中である
- **WHEN** prompt template またはスキル起動のコマンドが `input` イベントに届く
- **THEN** 通常の判定の対象外にかかわらず、送られずに拒否される

#### Scenario: 対話端末で圧縮中にキューされた入力も断られ、本文は追記で戻る
- **GIVEN** 対話端末で gate の先行圧縮が走っており、圧縮中に複数の行がキューされている
- **WHEN** 圧縮の終了処理でキューされた行が順に `input` ハンドラへ届く
- **THEN** それらは送られず、それぞれの本文が入力欄へ追記で戻され、前の行の本文は消えていない

#### Scenario: Esc で先行圧縮を取り消す
- **GIVEN** 対話端末で gate の先行圧縮が走っている
- **WHEN** ユーザーが Esc で取り消す
- **THEN** 圧縮は `/compact` のときと同じく中断し、その入力の会話リクエストは 0 件で、本文は入力欄に戻り、理由は取り消されたことを名指す

### Requirement: 在職中に拒否した入力の戻し方
対話端末では、システムは在職中に拒否した入力について、その本文を入力欄への追記で戻さなければならない。(SHALL) 複数の拒否が順に届いても、前の本文は消えない。RPC では、拒否は `handled` の成功応答と拡張通知として届く。host 自体が圧縮中に到達した prompt に対して返すエラー応答は、この拒否とは別の host の挙動である。

#### Scenario: RPC の拒否は handled 成功応答と拡張通知である
- **GIVEN** RPC セッションで gate の先行圧縮の在職中である
- **WHEN** 別の prompt が届く
- **THEN** 応答は `handled` の成功応答であり、理由の拡張通知が 1 件届き、会話リクエストは発生しない

### Requirement: role 設定はプロジェクトを項目単位で優先する
システムは、role 永続設定（`models.role`、`models.normal`、`models.strong`、`models.thinking` 配下、`models.steps` 配下）の各項目を、承認済みのプロジェクト設定にその項目のキーが読めるときはプロジェクトの値で、無ければユーザー設定の値で、どちらも無ければ未設定として解決しなければならない。(SHALL) キーが実在しても値を読めないときは、その項目を未設定としてユーザー設定に寄せ、診断はスコープ付きで別途報告する。(SHALL) プロジェクトの role 設定の読み取りは `.pi/settings.json` を参照してはならない。(MUST NOT)
プロジェクト設定の承認状態の判定は、作業ディレクトリとファイルの内容の組に対するものであり、項目ごとに分けてはならない。(MUST)

#### Scenario: 項目単位でユーザー設定を継承する
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.normal` だけが設定され、`models.thinking.normal` はユーザー設定に high とある
- **WHEN** normal のリクエストを解決する
- **THEN** normal のモデルはプロジェクトの値、thinking レベルはユーザー設定の high から解決される

#### Scenario: プロジェクトの unset はユーザー設定を打ち消さない
- **GIVEN** ユーザー設定に `models.normal` があり、プロジェクトの `.spirits/settings.json` にはそのキーが無い
- **WHEN** normal のリクエストを解決する
- **THEN** normal のモデルはユーザー設定の値から解決される

#### Scenario: プロジェクトの不正な値はユーザー設定に寄せられる
- **GIVEN** プロジェクトの `.spirits/settings.json` が承認されており、`models.strong` が数値で書かれ、ユーザー設定の `models.strong` が `compat-fake/fake-strong` である
- **WHEN** strong のリクエストを解決し、続けて `/spirits-role status` を実行する
- **THEN** strong はユーザー設定の `compat-fake/fake-strong` から解決され、プロジェクトの不正な値はそれを隠さない
- **AND** status はプロジェクトの `models.strong` が読めないことを、ユーザー設定の strong とは別に報告する

#### Scenario: pi の models 配下は解決にも出ない
- **GIVEN** 信頼済みプロジェクトの `.pi/settings.json` に `models.steps.opsx-propose.role` があり、`.spirits` 側の設定には無い
- **WHEN** `/opsx-propose` のリクエストを解決する
- **THEN** ステップのロールはステップの既定ロールまたはロックから決まり、`.pi` の設定は使われない

### Requirement: 未承認のプロジェクト設定は振り分けの解決に参加しない
システムは、プロジェクトの `.spirits/settings.json` の内容が承認されていないあいだ、そのファイルの role 設定を、既定ロール・モデル・thinking・ステップ設定のいずれの解決にも使ってはならない。(MUST NOT) そのあいだの解決は、ユーザー設定と Pi の既定から行わなければならない。(SHALL)
承認の機会は、対話 TUI で `/spirits-role` の一覧を閉じることと、`/model` などによる利用者の明示的な操作で `spirits/auto` を選択することとし、起動・復帰・分岐間の移動・起動時のモデル復元だけでは承認してはならない。(MUST NOT)
振り分けの解決は、承認された内容のプロジェクト設定を、そのファイルの内容と一括して使わなければならない。(MUST) 承認後にファイルの内容が変わったときは、再承認されるまでそのプロジェクト設定を使ってはならない。(MUST NOT) プロジェクト設定ファイルを読めないときは未承認として扱い、解決に使ってはならない。(MUST)

#### Scenario: 未承認のあいだはユーザー設定で応答する
- **GIVEN** プロジェクトの `.spirits/settings.json` に strong の対象が書かれているが未承認であり、ユーザー設定の normal の対象が `compat-fake/fake-model` である
- **WHEN** `spirits/auto` を選択したセッションで normal のリクエストを送る
- **THEN** リクエストは `compat-fake/fake-model` へルートされ、プロジェクトの strong は使われない

#### Scenario: 承認の同時点は内容全体である
- **GIVEN** プロジェクト設定の内容 C1 が承認されている
- **WHEN** プロジェクト設定の内容が外部から C2 に変わった後にリクエストを解決する
- **THEN** C2 は失効扱いとなり、C1 の値も C2 の値もプロジェクト設定から使われず、ユーザー設定または Pi の既定から解決される
- **AND** `/spirits-role` の一覧を閉じて C2 を承認すると、そのあとのリクエストは C2 から解決される

#### Scenario: 物理モデル選択中の承認は後から効く
- **GIVEN** プロジェクトの `.spirits/settings.json` に strong の対象が書かれており、現在のモデルが物理モデルである
- **WHEN** 対話 TUI の利用者が `/model` で `spirits/auto` を選ぶ
- **THEN** その選択は承認として記録され、振り分けが有効になり、リクエストは strong の対象へルートされる

### Requirement: 振り分け先を model 節に出す
システムは、`spirits/auto` を選んでいるセッションの run で、system prompt の `model` 節に、その run の最初のリクエストで応答する物理モデルを出さなければならない。(SHALL) 文の形は host が既定で出す文と同じにし、他の節は変えない。
節は run の開始時に 1 度だけ決める。(SHALL) 同じ run の途中で応答モデルが変わっても追従しない。
物理モデルを直接選んでいるセッション、および応答する物理モデルを解決できないリクエストでは、`model` 節を上書きしない。
上書きが provider に届くのは host が構造化 system prompt を組み立てる run だけとする。(SHALL) 拡張が system prompt を別の本文で置き換える run では、節の書き込みは行われても送信されるプロンプトには現れない。

#### Scenario: normal の送信先が出る
- **GIVEN** `spirits/auto` が選択され、normal の対象が `anthropic/claude-sonnet-4-5` (表示名 `Sonnet 4.5`) で、開始していないステップもロール lock も strong を要求していない
- **WHEN** run が始まる
- **THEN** `model` 節は `You are powered by the model Sonnet 4.5 (id: claude-sonnet-4-5, provider: anthropic).` ですぐ、`Auto (id: auto, provider: spirits)` は出ない
- **AND** 同じセッションと同じ入力で、その run の最初のリクエストが実際に送る物理モデルと、名・id・provider が一致する

#### Scenario: strong を要求するステップでは strong の送信先が出る
- **GIVEN** `spirits/auto` が選択され、strong の対象が `anthropic/claude-opus-4-7` (表示名 `Opus 4.7`) である
- **WHEN** `/skill:sprt-opsx-review-change` を送って開いたステップの run が始まる
- **THEN** `model` 節は `You are powered by the model Opus 4.7 (id: claude-opus-4-7, provider: anthropic).` ですぐ、その run の最初のリクエストが実際に送る物理モデルと一致する

#### Scenario: 表示名がモデル ID と同じときは短縮形になる
- **GIVEN** `spirits/auto` が選択され、normal の対象の表示名がモデル ID と同一である
- **WHEN** run が始まる
- **THEN** `model` 節は `id:` を含まず、host の短縮形 `You are powered by the model <name> (provider: <provider>).` である

#### Scenario: 物理モデルを直接選んだセッションでは上書きしない
- **WHEN** 物理モデルを現在のモデルにしているセッションで run が始まる
- **THEN** `model` 節はその選択から host が出した値のままですぐ、spirits は手を入れない

#### Scenario: 送信先を解決できないときは上書きしない
- **GIVEN** `spirits/auto` が選択され、normal の対象が設定にも既定 provider / 既定モデルにも無く、直前に成功した応答のモデルも無い
- **WHEN** run が始まる
- **THEN** `model` 節は host がその選択から出した値のままですぐ、spirits は手を入れない

#### Scenario: 直近の成功応答が最新の compaction で落ちた範囲にだけ在るときは使わない
- **GIVEN** `spirits/auto` が選択され、normal の対象の指定も既定 provider / 既定モデルも無く、唯一の成功応答が最新の compaction の keep 範囲より前にある
- **WHEN** run が始まる
- **THEN** その旧い成功応答は previous として使われないので振り分けは解決不能で終わり、`model` 節にもそのモデル名は出ない

#### Scenario: 会話から恒久的に除外された成功応答を previous に使わない
- **GIVEN** `spirits/auto` が選択され、normal の対象の指定も既定 provider / 既定モデルも無く、最新の compaction の keep 範囲に成功応答が 2 件あり、新しい方だけが履歴編集で会話から恒久的に除外されている
- **WHEN** run が始まる
- **THEN** 除外された応答のモデル名は previous にも `model` 節にも出ず、会話に残るもう一方の成功応答のモデルが previous として使われる

#### Scenario: 他の追加節と同時に現れる
- **GIVEN** `spirits/auto` が選択され、`model` 節以外に spirits が system prompt へ追加する節を持つステップが open
- **WHEN** run が始まる
- **THEN** `model` 節と追加の節の両方が system prompt に現れ、追加の節の内容は変わらない
- **AND** 追加の節に対する `model` 節の前後関係は約束しない (1.8.0 から続くセッションでは差分として後から足される)
