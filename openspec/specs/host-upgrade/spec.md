# host-upgrade Specification

## Purpose

固定した公式 Pi ホスト artifact の版と SHA256 を更新し、`packages/spirits` の固定 devDependency と `tsc` による型検査、公式 artifact 上での互換性を検証してからリリースする手順を、再実行可能な契約として定める。

## Requirements

### Requirement: ホスト artifact の固定
システムは、起動役と managed 一式が使う Pi ホストを、1 つの版として固定しなければならない。(SHALL) 版はソース内の 1 か所に置き、リリース工程はその版について Pi 公式インストーラが使う `package.json` と `package-lock.json` から npm の依存ツリーを組み立て、その tar.gz の SHA256 を manifest に記録しなければならない。(MUST) manifest の SHA256 と一致しない Pi artifact を導入した場合、インストールと起動は失敗しなければならない。(MUST) 採用した版の digest は手順書に記録し、実測値と旧値の照合を手順書の完了条件に含めなければならない。(MUST)

#### Scenario: 固定値の参照
- **WHEN** リリースの manifest を生成する
- **THEN** `pi.version` が固定した版であり、`pi.artifact.sha256` がその版の公式インストーラの依存ファイルから組み立てた tar.gz の SHA256 になっている

#### Scenario: 改変された artifact の拒否
- **WHEN** manifest の SHA256 と一致しない Pi artifact を導入する
- **THEN** 導入は失敗し、理由が表示され、何も配置されない

### Requirement: ホスト版の候補選定
システムは、ホストの更新対象の版を、公式リリースとして公開済みで、その版の Pi 公式インストーラの `package.json` と `package-lock.json` が公開済みで、対応する公式型パッケージが両方公開済みで、`bunfig.toml` の公開後経過時間の門を過ぎている版から選ばなければならない。(SHALL) 選定した版は 1 つの変更の中で固定し、手順書は、選定した版、その公開日時、組み立てた tar.gz の SHA256、門を過ぎていることの判定を記録しなければならない。(MUST) 手順書は、門の条件を実行コマンドと照合する値の並びとして書き、候補を棄却した場合は棄却した版、満たさなかった条件、欠けていた配布物または型パッケージの名前を記録して固定値を変更しない手順を記載しなければならない。(MUST) 手順書の完了条件は、公式依存ファイルが欠落したときにその版を棄却することを含まなければならない。(MUST)

#### Scenario: 門を過ぎていない候補
- **WHEN** `bunfig.toml` の `[install] minimumReleaseAge` が要求する経過時間を過ぎていない版を更新対象にしようとする
- **THEN** その版は選定せず、理由を記録して固定値を変更しない

#### Scenario: 検証ファイルに無い配布物
- **WHEN** 対象版の Pi 公式インストーラの `package.json` または `package-lock.json` が公開されていない
- **THEN** その版は選定せず、理由を記録して固定値を変更しない

#### Scenario: 型パッケージが揃わない候補
- **WHEN** 対象版の公式型パッケージの一方が未公開または経過時間の門を過ぎていない
- **THEN** その版は選定せず、どちらが欠けているかを記録して固定値を変更しない

#### Scenario: 棄却の記録
- **WHEN** 手順書の候補選定を読む
- **THEN** 経過時間の不足、公開されていないインストーラの依存ファイル、型パッケージの欠落を個別に判定し、棄却した版と理由と欠けたパッケージ名を記録して固定値を変えずに停止することが、採用の記録と同じ書式で記載されている

#### Scenario: 選定後の新しい stable
- **WHEN** 選定を記録した後、進行中の変更の対象版より新しい適格な stable が現れる
- **THEN** 進行中の変更の対象版は動かない
- **AND** 新しい版は別の変更として選定し直し、その変更で型の検査と配布物の検証をやり直す

#### Scenario: 選定根拠の記録
- **WHEN** 更新対象の版を決めた手順書の節を読む
- **THEN** 版、公開日時、組み立てた tar.gz の SHA256、経過時間の門の判定、およびその版を本変更で固定することが記録されている

### Requirement: ホスト版の更新手順
リポジトリは、ホスト版の更新手順書 `docs/spirits-host-upgrade.md` を保持しなければならない。(SHALL)
手順書は、対象版の選定から、devDependency と `tsc`、npm の依存ツリーの組み立て、manifest の固定値の更新、managed 入力の生成、bundle・manifest・起動役・Bootstrap の再生成、互換性実測、tmux 検証、コマンド語の照合、文書の更新、承認済み commit の正式な再測定までをこの順で、各手順に実行コマンドと作業ディレクトリを付けて記載しなければならない。(MUST)
互換性実測は一次検証と正式再測定の2回で、正式は承認済み commit から再生成し、終了コード0・必須観測の `confirmed`・`failed` 0 を完了条件とする。(MUST)
失敗時の中止、相対パス、起動役と Bootstrap の生成と記録の扱いは、この要件の scenario に従う。(MUST)

#### Scenario: 手順の順序とコマンド
- **WHEN** `docs/spirits-host-upgrade.md` を読む
- **THEN** 対象版の選定から、devDependency と `tsc`、npm の依存ツリーの組み立て、manifest の固定値の更新、managed 入力（`bun.tgz` を含む）の生成、bundle・manifest と起動役・Bootstrap 成果物の再生成、互換性実測、tmux 検証、コマンド語の照合、文書の固定値更新、承認済み commit からの正式な再測定がこの順に並び、各手順に実行コマンドと作業ディレクトリが付いている

#### Scenario: 手順をそのまま再実行できる
- **WHEN** 手順書のコマンドを、その手順に書かれた作業ディレクトリで順に実行する
- **THEN** 各コマンドは読んだそのままで実行でき、存在しないファイルや実行できない相対パスを要求される手順が無く、依存の導入はライフサイクルスクリプトを実行せず、overlay SHA256 は生成された overlay `package.json` の本文から計測した値になる
- **AND** 通常の起動役（シェル入口と JS payload）はコンパイルせず、Bootstrap だけをコンパイルし、その `.sha256` が検証される。公開前の版確認はローカル成果物を導入した隔離 HOME で行い、未公開 Release に依存しない

#### Scenario: 記録値の照合コマンド
- **WHEN** 手順書の文書更新の手順を読む
- **THEN** 手順書・design・managed-pi・default-launch・README から旧版の版番号と旧配布物サイズ、旧形式の起動役資産を検索し、0 件であることを以て更新完了とするコマンドが記載されている。完了条件に公式依存ファイル欠落時の棄却・採用時の digest 記録・実測値と旧値の照合を含める

#### Scenario: 失敗時の中止
- **WHEN** 手順書の失敗時の扱いを読む
- **THEN** `tsc` による型検査、npm の依存ツリーの組み立て、起動役・Bootstrap 成果物の生成またはチェックサム検証、または npm 版 artifact での互換性実測が失敗した場合は更新を中止し、固定値の変更をコミットしない旨が記載されている
- **AND** コミット後に承認した commit からの正式な再測定が失敗した場合は、リリースと `openspec` の archive を行わず、修正した差分を改めて承認するか変更を差し戻すことを、コミット前の中止と分けて記載している

#### Scenario: コマンド語の照合
- **WHEN** 手順書の host コマンド語の扱いを読む
- **THEN** 新版 host の `--help` が並べる語のうち起動役が先に分類する語を除いた集合と語表を突き合わせ、追加漏れと削除漏れを別の判定として示す手順が記載されている
- **AND** 語表を変更した場合は起動役を再生成したうえで `spirits <word>` が拡張 bundle の読み込み引数を付けない host コマンド起動になることと `<host> <word>` の実行を確認し、扱いが model への入力から host コマンドへ、またはその逆へ動く語は利用者に見える変化として記録することが記載されている

#### Scenario: 検証の前提条件
- **WHEN** 手順書の tmux 検証と自己更新の検証の節を読む
- **THEN** ヘッダが画面に収まる pane のサイズ、修飾キーをホストに届ける tmux の設定、対象版の一式を据えた隔離環境とその agent dir / session dir の扱い、ネットワークを要求しない provider の準備が、検証の前提として記載されている
- **AND** python3 とネットワークを要求する検証は、それらを実行できる環境で走らせ、終了コード 0 の記録を受け取るまで合格として扱わないことが記載されている

#### Scenario: 記録値の更新
- **WHEN** 手順書の最後に読む
- **THEN** 手順書・`docs/spirits-design.md`・`docs/spirits-managed-pi.md`・`docs/spirits-default-launch.md`・README (4言語版) に記録した固定版・配布物のサイズ・実測結果と、新しい起動役・Bootstrap 成果物の資産名と digest を対象版へ更新する手順が記載されている

#### Scenario: 正式再測定の完了条件
- **WHEN** 正式再測定を実行する
- **THEN** 一次検証と正式再測定の2回で、対象の承認済み commit から成果物を再生成し、終了コード0・必須観測の `confirmed`・`failed` 0 が確認される

#### Scenario: 失敗時とパスの扱い
- **WHEN** 依存導入・overlay digest・相対パスのいずれかで手順が失敗する
- **THEN** 固定値はコミットされず、ライフサイクルスクリプトは走らず、overlay は生成された `package.json` から測り、パスは絶対パスか確定する変数で示される

#### Scenario: Bootstrap の生成と記録
- **WHEN** 起動役と Bootstrap 成果物を再生成する
- **THEN** 通常の起動役はコンパイルせず、Bootstrap だけがコンパイルされ、その `.sha256` と資産名・digest が記録される

### Requirement: 公式型による型検査
システムは、`packages/spirits` の固定した公式パッケージ (`@earendil-works/pi-coding-agent` / `@earendil-works/pi-tui`) を devDependency として完全一致で保持し、ホストの型を実型として `tsc --noEmit` で検査しなければならない。(SHALL) `packages/spirits/src/types/` にホスト型の再宣言 (型ミラー) を置いてはならない。(MUST) ホストへ渡してホストが所有する値を返す契約 (描画 component など) を `packages/spirits/src` の他の場所の手書き interface で再宣言してはならない。(MUST) この境界の規約は `docs/architecture/convention-registry.md` の `ARCH-PI-BOUNDARY` を正とする。(SHALL) `packages/spirits` の解決が root の workspace 経由で fork のソースへ向いてはならない。(MUST) `scripts/check-pi-type-mirror.ts` を置いてはならない。(MUST)

#### Scenario: 実型で検査する
- **WHEN** `packages/spirits` で `bun run check` を実行する
- **THEN** ホストの公開型を固定 devDependency の実体から解決し、型エラーが 0 件である

#### Scenario: 型ミラーを置かない
- **WHEN** `packages/spirits/src/types/` を調べる
- **THEN** ホスト API の再宣言 (型ミラー) が無い

#### Scenario: 公開面の外は失敗する
- **WHEN** `@earendil-works/pi-coding-agent/core/session` のように `exports` に無い subpath を import する
- **THEN** `tsc` はその specifier を解決できず失敗する

#### Scenario: component 契約を handwritten にしない
- **WHEN** 起動ヘッダ、TODO パネル、`/spirits-role` の一覧が実装する描画 component の契約を調べる
- **THEN** いずれもホストの公開 export から導いた component 型に代入可能であり、手書きの component interface は `packages/spirits/src` に存在しない
- **AND** ホストが所有する返り値の配列を in-place で変更するコードを `tsc --noEmit` が失敗させることを、一時の編集ではなく test に残した用例で継続的に検証している
- **AND** 代入可能性の用例は、実装から受け取った component を cast せずにホスト由来の型で受け、未捕捉を失敗として扱う (cast は代入可能性を証明しない)

### Requirement: 公式 artifact での互換性実測
システムは、ホストの版を更新したとき、固定した公式 artifact と対象 commit の拡張 bundle で互換性ランナーの公式モードを実行し、必須観測が `confirmed` であり、失敗が 0 件であることを確認しなければならない。(SHALL) 必須観測の `limited` / `unavailable` / `not-run` を成功として扱ってはならない。(MUST NOT) 判定はランナーの `Compatibility met` を正とし、`managed-pi-compatibility` の「必須観測の `limited` を成功に数えない」と食い違わない形にしなければならない。(SHALL)

#### Scenario: 公式モードの成功
- **WHEN** 公式 artifact で互換性ランナーを実行する
- **THEN** 必須観測がすべて `confirmed` で `failed` が無く、結果に公式モードの識別情報が記録される

#### Scenario: 必須観測の未実行
- **WHEN** 必須観測の一部が `not-run` になる
- **THEN** 互換性確認は成功として報告されない

#### Scenario: 必須観測が limited
- **WHEN** 必須観測の一部が `limited` または `unavailable` になり、失敗が 0 件である
- **THEN** 互換性確認は成功として報告されない

### Requirement: ホストの推移依存の採用
システムは、ホストの版が連れてくる実行時依存を、対象版の公式配布物と公式型パッケージが宣言する集合としてそのまま採用し、spirits 側に依存ごとのラッパーまたは互換層を追加してはならない。(MUST) 変更は、前の版との差分として増減した推移依存、およびその版で利用者に見える形で挙動を変える上流の変更を記録し、採用を取り消す条件を記録しなければならない。(MUST)

#### Scenario: 差分の記録
- **WHEN** 更新の変更の記録を読む
- **THEN** 前の版と対象版で増減した推移依存の Package 名と版、`bun.lock` の移動として現れる範囲、および上流の挙動変更のうち利用者に影響するものが記載されている

#### Scenario: ラッパーを増やさない
- **WHEN** 対象版の推移依存を受けるための新しい層または interface を変更内の計画で調べる
- **THEN** 依存ごとのラッパーまたは互換層は追加されていない

#### Scenario: 取り消す条件
- **WHEN** 採用の記録を読む
- **THEN** どのような実測結果が出たら対象版の採用を取り消して前の pin に戻すかが記載されている

### Requirement: tmux 検証
システムは、ホストの版を更新したとき、ビルドした起動役と対象版の managed 一式を tmux 検証ランナーで起動し、起動ヘッダ、`/spirits-clear` による会話境界、`tsrepl` のセル実行、`/spirits-role` の一覧と status 行の追従、TODO パネルの表示と折りたたみキーを確認しなければならない。(SHALL)
検証は据え置いた対象版の一式が実際に使われる環境で行い、同一 pane の観測を終えてその pane を終了した後、ランナーの回収を確認しなければならない。(MUST)
pane を終わらせるコマンドは新版 host の `/quit` とし、効かない場合の代替 (`C-d`) を併記しなければならない。(MUST)
起動引数を変える観測は別の run で起動し、各 run を同じ手順で回収しなければならない。(MUST)
隔離と回収の証拠は「tmux 検証の隔離と証拠」の要件に従う。(MUST)
検証ランナーは検証後にプロセスと一時リソースを回収しなければならない。(MUST)

#### Scenario: 対話起動の確認
- **WHEN** ビルドした起動役を対象版の一式が据わった隔離環境で tmux 検証ランナーから起動する
- **THEN** 起動ヘッダと `tsrepl` のツール登録が確認でき、起動した一式が対象版であることを表示された版から確認できる

#### Scenario: 検証後の回収
- **WHEN** 同一 pane での観測を終了した後に tmux 検証ランナーの回収確認を実行する
- **THEN** ペインのプロセス、セッション、確保した一時リソースやポートが残っていない
- **AND** 回収確認は `run --port` がセッション記録に保存したポートを検査した結果であり、`check` 自身にはポートを渡さない (`check` にポート指定の引数は無い)

#### Scenario: 終了コマンド
- **WHEN** 手順書の tmux 検証で pane を終わらせる手順を読む
- **THEN** 新版 host の終了コマンドが書かれており、終了が効かない場合の代替が書かれている
- **AND** 起動引数を変える観測を別の run として起動し、その run も回収することが同じ節に書かれている

#### Scenario: spirits が登録する描画面の確認
- **WHEN** tmux 検証の pane で `/spirits-clear` を打ち、`/spirits-role` の一覧を開いて role lock を変え、TODO を追加して折りたたみキーを送る
- **THEN** 会話境界が切れたこと、一覧の各行、status 行の badge の追従、TODO パネルの項目と折りたたまれた表示が画面に現れる
- **AND** 対象版でモデル選択が正常な起動に警告が現れず、一致しないモデル指定を伴う起動では警告が起動時に 1 回だけ現れ、セッションの置き換え後に再掲されない

### Requirement: tmux 検証の隔離と証拠
tmux 検証は、ランナー・pane を操作するコマンド・回収確認がすべて同じ隔離した tmux サーバーと検証ランナーの状態置き場を使う形でなければならない。(MUST)
ランナーは検証対象の環境変数を継承せずに起動し、tmux ソケットと検証ランナーの状態置き場を隔離先に固定し、後続の tmux 操作は同じソケットを明示しなければならない。(MUST)
検証に使うポートは `run` に予約させ、回収確認はセッション記録に保存されたポートを検査する (`check` 自身にはポートを渡さない)。
回収の証拠は `run` の実終了コード (正常終了 0、timeout 124、残留 1) と回収確認の出力 (残留行の有無) としなければならない。(MUST)

#### Scenario: 隔離サーバーと状態置き場の指定
- **WHEN** tmux 検証の `run` と、その pane に対する resize / send-keys / capture-pane、後続の回収確認の手順を読む
- **THEN** すべてが同じ隔離 tmux ソケットと検証ランナーの状態置き場 (`SPIRITS_VERIFY_STATE_DIR`) を指している
- **AND** runner は `$TMUX` などの検証対象の環境変数を継承せず (`env -i` で) 起動することが書かれている

#### Scenario: 実終了コードとポートの証拠
- **WHEN** tmux 検証の終了と回収の結果を読む
- **THEN** `run` の実終了コードと、セッション記録のポートを検査した回収確認の結果 (残留 0 件) が並んでいる
- **AND** 回収確認にポートを渡した記録を回収の証拠として使っていない

### Requirement: 旧版への戻し方
リポジトリは、新しい起動役が動かないときの戻し方を文書に保持しなければならない。(SHALL) 文書は、`~/.spirits/bin` の退避、直前の spirits リリースの実行ファイルと managed 一式の双方を同じリリースから、SHA256 を検証して戻す手順、戻した後に起動役と導入済みの一式の版がどちらも期待どおりであるのを確認する手順、および `~/.spirits/agent` のデータが消えないことを含まなければならない。(MUST) 導入済みの set を作り直すコマンドが現在の set を基準にすること、および agent dir のデータが消えないことと旧版がそのデータを読めることが別の事実であることを文書は明示しなければならない。(MUST) 文書は、廃止した fork 経路 (`SPIRITS_ROUTE`) を戻し方として案内してはならない。(MUST NOT)

戻し方は、検証が通るまで既存のファイルを差し替えてはならない。(MUST NOT) SHA256 の検証が失敗したときに、配置や削除の命令へ進まないことを、検証の終了コードで示さなければならない。(MUST) 戻し方は、検証した配布物と同じ組を導入することを以て成立とし、導入コマンドが別の配信元や現在の set を基準に再取得する経路に乗らないことを示さなければならない。(MUST) 戻し方は、managed agent root 配下の agent dir (`~/.spirits/managed-pi/agent`) に置かれた設定とセッションを削除してはならない。(MUST NOT) 戻し方の正本が 1 つであり、他の文書は同じ検証・同じ差し替え順序と食い違わない案内にとどめなければならない。(MUST)

#### Scenario: 検証が失敗したら配置しない
- **WHEN** 戻し方のコマンドで SHA256 の検証が失敗する
- **THEN** 実行ファイルも一式も配置されておらず、既存の起動役と導入済みの一式がそのまま残っている
- **AND** 検証のコマンドと配置のコマンドが同じ論理的な块になっており、検証の失敗が配置へ流れないことがコマンドの形で読み取れる

#### Scenario: 検証した組を導入する
- **WHEN** 戻し方で managed 一式を導入する手順を読む
- **THEN** 検証済みの manifest と bundle を明示した導入であり、既定の配信元解決や `SPIRITS_MANAGED_PI_MANIFEST_URL` の値に左右される案内になっていない

#### Scenario: 一式の削除で隔離データが消えない
- **WHEN** 戻し方の削除・置換の対象を読む
- **THEN** `~/.spirits/managed-pi/agent` 配下の設定とセッションを対象に含めないことが書かれており、導入済み一式の差し替えが隔離した agent dir を消さないことが確認できる

#### Scenario: 戻し方の確認
- **WHEN** リリース後の手順書を確認する
- **THEN** `~/.spirits/bin` の退避先、直前のリリースの実行ファイルと managed 一式の取得元と SHA256 検証、一式を作り直すコマンド、`~/.spirits/agent` を消さない旨が記載されている
- **AND** 戻した後の起動役の版と導入済みの一式が指すホスト版の両方を確認する手順が記載されている

#### Scenario: 一式の作り直しでは戻らない
- **WHEN** 手順書の managed 一式の作り直しの扱いを読む
- **THEN** そのコマンドが導入済みの set を基準にするため、実行ファイルだけを戻した場合にそれを走らせると新しい版の一式が再導入され得る旨と、同じリリースの一式を明示して戻す方法が記載されている

#### Scenario: fork 経路を案内しない
- **WHEN** 手順書の戻し方を読む
- **THEN** `SPIRITS_ROUTE` を戻し方として指定する案内が無く、フォーク Era の実行ファイルの再ビルドは managed 経路の戻し方の後続に歴史的な手段として置かれている

### Requirement: 自己更新経路の検証
システムは、ホストの版と起動役を更新したとき、実際の直前リリース（この change では公開済み最新の `spirits-v0.9.14`）のコンパイル済み `spirits` 実行ファイルから `spirits update` を実行し、新しいスクリプト形の起動役へ更新され、同じリリースの managed 一式が導入されることを確認しなければならない。(SHALL) 段1・段2は main に入っているが未リリースのため、移行元の条件に含めない。検証では実際の前リリースを用い、隔離 HOME の `~/.spirits/bin/spirits` と fixture の release URL を全起動に渡さなければならない。(MUST)
更新後は既定経路・隔離経路の双方が新しいシェル入口で動き、`scripts/self-update-smoke.sh` が終了コード 0 になることを確認しなければならない。(MUST)

#### Scenario: 旧版からの更新
- **WHEN** 公開済み最新リリース `spirits-v0.9.14` のコンパイル済み実行ファイルで `spirits update` を実行する
- **THEN** 新しいシェル入口へ置き換わり、同じリリースの manifest と bundle が managed root に導入され、取得・保存状態を確認したうえで隔離 HOME の `~/.spirits/bin/spirits` が既定経路・隔離経路で動き、`scripts/self-update-smoke.sh` が終了コード 0 になる
