# AI娯楽時間連携

娯楽時間はAI連携サーバーが付与した残高からのみ開始できます。開始時に残高を全額消費します。途中終了時の未使用分は返却しません。

## 構成

- aiBridge: Bearer 認証付き JSON-RPC の MCP ツール get_context / grant_entertainment を提供します。
- startEntertainment / finishEntertainment: Firebase Auth の本人のみ利用できます。
- entitlements: クライアントからの書き込みは禁止です。付与履歴は requestId で重複を防止します。

## 設定

Firebase Functions のシークレット TIME_ATLAS_AI_CONFIG に JSON を設定します。形式は {"uid":"本人のFirebase UID","token":"十分に長いランダムな秘密値"} です。秘密値は Git やチャットに保存しないでください。

対応する MCP クライアントに aiBridge の HTTPS URL と Bearer 認証を設定します。ChatGPT での接続方法は利用可能な認証方式に依存します。OAuth を要求するクライアントでは追加の認証ゲートウェイが必要です。

AI は本人の明示的な申請と生活記録を確認し、理由と秒数を指定して付与します。MCP サーバー自体は AI モデルを実行しません。勉強アプリのデータは別の連携から参照してください。

## 公開

Functions と Firestore rules の公開、および Hosting の更新が必要です。公開前に対象 Firebase プロジェクト、料金プラン、シークレットを確認してください。本番への公開はこの変更では実施していません。
