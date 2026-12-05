# Proposal

## Why

OpenSpec のワークフローは change 名を引数に取るが、入力欄でその名前を補完する手段が無い。利用者は `openspec list` を別に実行するか、ディレクトリ名を思い出して手で打つことになる。`@` のファイル補完と `/` のコマンド補完は既にあるため、同じ操作感で change 名を選べるようにする。名前を打ち間違えると `/opsx-apply` や検証スキルが対象を見つけられず、その場でやり直しになる。

## What Changes

- 入力欄で `%` を打った時点で未アーカイブの change 名の一覧を開き、語を打ち進めるたびに絞り込み、0 件で閉じる。一覧が開いている間の Tab と Enter は選択(挿入だけで送信しない)、閉じている間の Tab は候補が 1 件なら直接挿入する。操作は Pi の `/` のコマンド名補完と同じ動きに揃える。
- 選択すると `%` と打った語だけが change 名に置き換わり、前後の文はそのまま残る。候補を出したときの `%` 語が現在のカーソルの直前に当てはまらないときは入力を一切変えない。会話文の途中でも `/opsx-apply %` のようなコマンド行の引数位置でも同じように動く。
- 一覧を開いたあと、矢印キーで `%` 語の外へカーソルを動かすと一覧は閉じ、そのあとの Enter は Pi 既定の送信になる(Pi の `/` と `@` の一覧と同じ動きとして受け入れる)。`End`・`Home`・単語単位の移動は Pi が一覧を再検査しないので、確定時に `%` 語を再検査して入力を壊さない。
- 印と見なす位置は Pi の語の境界(行頭・空白・全角句読点)に従う。`100%` と `変更%` は対象外で、`変更 %` と `変更（%` は対象。`@src/%notes` のようなファイル補完の途中では `%` を解釈しない。
- 候補はセッションの作業ディレクトリで実行した `openspec list --json` が返す未アーカイブの change 名のうち、1 文字目が小文字の英数字で、残り小文字の英数字と `-` からなる形に合うものだけにする。形に合わない名前は候補の表示・挿入する値・通知のいずれにも渡さない。OpenSpec のルートとストアの解決は CLI の規則に従い、起動するのは `openspec list --json` だけで `--store` は渡さない。絞り込みと並び順は `/` のコマンド名補完と同じ `fuzzyFilter` の曖昧一致・スコア順にする。
- 候補は一覧を開いた時点で取得し、同じ語を打ち進めている間はそれを再利用する。取得に失敗した回は候補を出さず、以前の一覧は使わない。待機は補完の中断で解くが `pi.exec` には signal を渡さず、後続の `@` と `/` はタイムアウトを待たない。失敗の通知は 1 セッション 1 回までで、OpenSpec のルートが無い場合・中断・候補に使える名前が無い回は出さない。1 セッションは `session_start` での登録 1 回とし、通知の回数・取得の共有枠・保持する作業ディレクトリはその closure に置き、モジュールの変数には置かない。
- 実装は既存の `commands` 層の 1 ファイル(`packages/spirits/src/commands/change-completion.ts`)に置き、新しい層は作らない。規約正本と層表は変更しない。重複の ratchet(`docs/architecture/convention-registry.md` の基準値)も変更せず、新設ファイルが重複を増やしたときは新しいコード側を書き換えて解消する。`verify` 層の `openspec` CLI 起動も移設せず、補完はホストが公開している `pi.exec` を使う。
- README の機能一覧と `docs/spirits-managed-pi.md` の入力補完の記述を更新する。

## Capabilities

### New Capabilities

- `change-name-completion`: 入力欄の `%` を印に、OpenSpec の未アーカイブ change 名を候補として出し、選んだ名前だけを文中へ挿入する。

### Modified Capabilities

なし。検証レポート保存(`verify`)は変更しないので、その要件は変わらない。

## Impact

- ホストの公開面への依存: `ExtensionAPI.on` / `pi.exec` / `ctx.ui.addAutocompleteProvider`(pi-coding-agent)、`AutocompleteProvider` `AutocompleteItem` `AutocompleteSuggestions` `fuzzyFilter` `replaceControlCharacters`(pi-tui)。deep import はしない。Pi の語境界の正規表現 `autocompleteBoundaryRegex` は pi-tui のルート export に載らないため、規則を `constants.ts` に写してテストで留める。
- 固定値・配布物への影響: `PINNED_PI`(Pi の版と artifact の sha256)は変えず、取得の待ち時間は既存の `OPENSPEC_CLI_TIMEOUT_MS` を再利用する。印・語の境界・候補名として許す形の正規表現・通知文面は新版に依存しない実装の定数として `constants.ts` に置く。候補の表示件数は新しい固定値にせず Pi の `autocompleteMaxVisible` に任せる。依存追加なし。同梱スキルとプロンプトテンプレートは変わらないが、配布する拡張のコードは増えるので bundle の中身と checksum は変わる。
- コード: 新規 `packages/spirits/src/commands/change-completion.ts`、`packages/spirits/src/constants.ts`(定数)、`packages/spirits/src/index.ts`(登録 1 行)、`README.md`、`docs/spirits-managed-pi.md`、新規 `packages/spirits/test/change-completion.test.ts`。
- 外部: `openspec` CLI。無い場合と OpenSpec のルートが無い場合は候補が出ないだけで、`@` と `/` の補完、入力欄の操作、セッションの開始は動き続ける。
