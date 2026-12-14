# 非公開GCS原稿の予約公開

## 調査

対象は Akarie-mpf-mockup/hrchat-site。2026-12-15確認時のmainは
46a4ff404903deb9b14ad0111dd16420717d331e（ローカルとリモート一致）。
従来はpublicをそのままGitHub Pagesへ配信。ビルド依存・記事一覧・記事詳細はなく、
sitemap.xmlはトップのみ。参考: https://github.com/Akarie-mpf-mockup/talentkeeper-site/pull/7

## 原稿の置き方

承認済み原稿専用の非公開prefixに置く。ドラフトや未承認原稿は混ぜない。

```
gs://BUCKET/approved/seo-001/article.md
gs://BUCKET/approved/seo-001/metadata.md
```

IDは英小文字・数字・ハイフン。同じIDは一度だけ取り込み、再利用不可。
metadata.mdは次の形式（title / descriptionでも可）。両ファイルが揃ったものだけ対象。
不完全ペアはスキップ、完全ペアの必須値欠落は処理全体を停止する。

```markdown
- SEOタイトル：テスト記事タイトル
- メタディスクリプション：記事の説明
```

本文は見出し、段落、箇条書きをサポートする制限付きMarkdown。
HTML・リンク・画像はテキスト扱い。画像等を配信したい場合は別途拡張が必要。
公開済みを含め取り込み後の原稿変更は自動反映しない。

## 永続性・公開制御

状態オブジェクトに予定日時、公開日時、タイトル、説明、本文のスナップショットを保存。
これは原稿と同等の機密データ。公開リポジトリ・Pages・Actions artifactには保存しない。
GCS世代番号による条件付き更新を使い、競合はデプロイ前に停止する。
状態の欠落・権限エラー時も既存サイトを上書きしない。通常実行で状態を自動初期化しない。

検出順（ID順）に09:00 JST枠へ最大2本を割り当てる。通常デプロイで09時以降に
新規検出した原稿は翌日以降。定時実行では当日09時枠から割り当てる。
一度割り当てた日時は変更しない。定時または明示した手動公開のみ、新規公開する。
停止後の未公開記事も、実際に公開扱いにする日は最大2本（過去分の一括公開をしない）。
通常pushは公開済みの全記事を状態スナップショットから再生成する。
GCS原稿が削除されても公開済み記事は消えない。状態オブジェクトの削除・巻き戻しは禁止。

公開先は /articles/ と /articles/ID/ 。未公開記事の本文・詳細・一覧リンク・サイトマップを生成しない。
公開状態の保存はPages配信前。配信が失敗しても同日の再実行で枠を追加消費せず、同じ成果物を復元できる。
公開日時は処理開始時刻であり、実際の閲覧開始はデプロイ完了後。

## 管理者への依頼（まだ設定・実接続・本番デプロイはしていない）

1. 非公開GCSバケットを用意。Public Access PreventionとUniform bucket-level accessを有効化。
   approved/（原稿）とstate/hrchat.json（永続状態）を分離。状態のObject Versioning・復元運用を準備。
   状態に削除系Lifecycleを適用しない。原稿投入担当者には原稿prefixのみの権限を与える。
2. 専用サービスアカウントとGitHub OIDC Workload Identity Federationを設定。
   信頼条件をこのリポジトリとrefs/heads/main、github-pages Environmentに限定。
   サービスアカウントのworkloadIdentityUserを当該principalに付与。
3. ActionsのSAに原稿prefixのstorage.objects.list/getと、状態オブジェクトのget/create/delete
   （既存オブジェクト上書きに必要）だけ付与。バケット全体の管理権限は不要。
   listはバケットレベル評価になるので、必要なら原稿用と状態用バケットを分ける。
4. GitHubのgithub-pages EnvironmentにSecretsを登録:
   GCP_WORKLOAD_IDENTITY_PROVIDER、GCP_SERVICE_ACCOUNT。
5. 同EnvironmentにVariablesを登録:
   HRCHAT_DRAFTS_GCS_URI = gs://BUCKET/approved
   HRCHAT_ARTICLE_STATE_GCS_URI = gs://BUCKET/state/hrchat.json
   状態オブジェクトは原稿同期元prefixの外に置く。
6. PagesのSourceをGitHub Actionsにし、Actions / Google認証アクションの使用を許可。
   OIDC id-token:write、pages:writeを許可（contentsはreadのみ）。main保護とPRテスト必須化を推奨。
7. ユーザー確認・マージ後に初回workflow_dispatchをmainで実行。
   initialize_state=true、publish=falseで初期状態を作成する。
   既存状態がある場合は上書き初期化しない。以降initialize_state=false。
   手動で公開する場合のみpublish=true。Environment承認ルールがある場合、毎朝の実行にも承認が必要。

毎日00:00 UTC（09:00 JST）に起動する。GitHubのcronは遅延・欠落する場合があり、
09:00ちょうどの配信は保証できない。厳密な時刻保証が必要ならCloud Scheduler等の外部起動を別途検討。
https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
GCSの更新前提条件: https://docs.cloud.google.com/storage/docs/request-preconditions

## ローカル検証

Node 22以上、外部npm依存なし。npm test。
ビルドはnpm run build。入力は.private/drafts/と.private/state.json（version:1、articles配列）。
出力distは空であること。環境変数ARTICLE_SOURCE / ARTICLE_STATEで入力を変更可能。
RELEASE_ARTICLES=trueは定時相当の公開判定。テストは一時ディレクトリの架空原稿のみ。

検証項目: 完全ペアのみ、予約維持、年越し、09時直前、同日再実行、遅延日の最大2本、
通常再デプロイ、原稿削除後の公開済み保持、未公開詳細ファイル不存在、一覧・サイトマップ除外、HTMLエスケープ。
実GCS認証とPages配信は管理者設定後に検証する。テスト原稿は本番GCSに投入しない。

## 今回の検証結果（2026-12-15）

- `npm test`: 6件成功。翌日に2本ずつ、再実行、未公開本文の非出力に加え、
  GCS 404時の明示初期化、既存状態の保持、世代固定読み取り、412競合停止、403停止を確認。
- `git diff --check`: 成功。エディターの診断エラーなし。
- github-pages EnvironmentのVariables/Secretsの登録名確認はGitHub API 403
  （管理者権限が必要）のため不可。設定済みとは判断していない。
- 実GCS接続・本番デプロイ・マージは未実施。GCS検証はモック応答を使用。
- 参考PR #7とは状態の保存先が異なる。mainへの自動コミットを避け、
  本文を含む状態を非公開GCSに保存し、世代番号で競合を検出する。
