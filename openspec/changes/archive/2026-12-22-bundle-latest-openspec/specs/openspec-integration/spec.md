# Spec Delta

## MODIFIED Requirements

### Requirement: OpenSpec の有無でほかの機能が落ちない
OpenSpec の取得、存在しない、検出できない、供給が失敗した場合でも、システムはセッションの開始と他の機能を維持しなければならない。(SHALL)
取得に失敗した場合は既存ファイルを保持し、CLI の使用可否は「OpenSpec CLI の検出」の PATH・実行可否・2.1.0 以上の検出要件に従う。(SHALL)
Pi が展開できる同名の step starter を持たない OpenSpec 手順について、システムはその step を開始しない。(SHALL) 保証するのは step が開かないことだけで、入力のそのあとの扱い（他の出所の同名 prompt が展開される場合を含む）は扱わない。

#### Scenario: OpenSpec が無くてもセッションは動く
- **WHEN** OpenSpec が導入されていない環境で spirits を起動する
- **THEN** セッションは開始し、`tsrepl` とメモリ・スキル関連の機能はそのまま使える

#### Scenario: 自動取得に失敗してもセッションは動く
- **WHEN** `install.sh` または `spirits update` で OpenSpec のリリース解決・download・checksum・展開・配置のいずれかが失敗する
- **THEN** 既存ファイルは保持され、`PATH` 上で実行可能かつ版が 2.1.0 以上の OpenSpec があればそれを使い続け、それ以外は従来の未導入として扱い、Pi と spirits の起動と他の機能は維持される

#### Scenario: 展開できる starter が無い step は開かない
- **WHEN** Pi が展開できる `/opsx-ff` の prompt template を持たない環境で step starter の `/opsx-ff` を入力する
- **THEN** その OpenSpec の step は開かず run も始まらず、セッションはそのまま続く
