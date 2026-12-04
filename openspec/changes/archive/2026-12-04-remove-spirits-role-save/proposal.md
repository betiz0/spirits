# Proposal

## Why

`/spirits-role` の一覧では設定行を変更した時点で書き込むが、先頭の `save` はその編集の確定に見える。実際にはロールのロックとモデルのグローバル既定値を別途保存する操作であり、その大半は既存のロック変更と Pi 1.6.0 の `/model` に重なるため、非コアの専用操作を持ち続けない。

## What Changes

- **BREAKING** `/spirits-role save` を削除する。旧入力は既存の不正入力と同じ経路に落ち、対話 TUI と RPC では通知で使い方を伝え、print では何も出力しない。個別の案内や代替操作は追加せず、使い方の文言からも補完からも除く。
- 設定一覧から `save` と直後の区行を削除し、`role lock` を先頭にする。設定は従来どおり各編集で書き、反映を要する編集があれば閉じるときに一度だけ再読み込みする。その再読み込みが拒否されたときの通知は通常の編集のために残す。ロック変更による `models.role` の保存、`status`、設定変更時の警告は維持する。
- `save` 専用の検査・通知・書き込み経路を撤去する。既定ロールはロック変更、既定モデルは Pi の `/model` と Ctrl+S を案内する。RPC・print では `settings.json` の直接編集、または起動時の選択に `--model` を案内する。
- ロックと既定の分離、起動時の警告、RPC 向けの保存手段の追加、関係のない改名・文言変更・リファクタリングは行わない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `managed-commands`: 専用の `save` を廃止し、コマンド文法、一覧、通知、文書の契約を更新する。通常の書き込みと表示は維持する。

## Impact

- `packages/spirits/src/commands/`（`role.ts`、`register.ts`、`role-panel.ts`、`role-write.ts`、`settings-store.ts`）の文法・登録・一覧・設定保存、`packages/spirits/src/constants.ts` の専用定数、ロール関連テスト、README 4 言語、`docs/spirits-managed-pi.md` および `docs/spirits-host-upgrade.md` の現行手順が対象。`routing/resolve.ts` の `ModelLookup.getRegisteredProviderIds` は専用の保存検査からしか参照されないため、その検査と一緒に削除する。
- `scripts/managed-pi-compat/matrix.ts` の `default-save` は Pi 自身の既定保存を観測する行であり、spirits の `save` とは別物なのでこの変更では触らない。`docs/spirits-managed-pi-design.md` は冒頭で本文の書き換えを禁じているため、「書かれた時点からの状態」表に 1 行足すだけに留める。verify レポート保存（`src/verify/save.ts`）も別の機能なので対象外。本仕様は差分で指定し、アーカイブ済みの変更と歴史的な実測記録は変更しない。
- ホストの公開面: `@earendil-works/pi-coding-agent` の拡張コマンド・通知・設定取得と、`@earendil-works/pi-tui` の `SettingsList` を引き続き利用する。既定モデルの保存は Pi の標準 TUI 操作であり、spirits が新たな API を呼ぶことはない。ホストのソース差分はゼロ。
- 固定値・配布物: `save` 専用定数を削除する。拡張バンドルのコマンドと一覧は変わるが、ホストピン、依存、配布形式、設定キーは変えず、既存の設定ファイルも移行しない。
