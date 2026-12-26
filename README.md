# NoirWebApp

URLバー非表示の 28px モノクロバー付きデスクトップ Web アプリラッパーです。Widevine DRM 対応の castLabs Electron（Electron for Content Security）をベースにしています。

## 主な機能

- **28px 極薄モノクロバー・URL 非表示**: アドレスバーを排し、必要な操作（戻る／進む／再読み込み／常に最前面／外部ブラウザで開く／ウィンドウ操作）のみを 28px のバーに集約。現在の URL はショートカットでクリップボードへコピー可能。
- **Widevine DRM 対応**: castLabs Electron（Electron for Content Security）をベースにし、DRM 保護コンテンツの再生に対応。
- **OS ランチャー連携（`--app-id`）**: アプリごとに Linux（`.desktop`）／Windows（`.lnk`）のショートカットを生成し、`--app-id=<id>` 引数でランチャーを介さず単体起動可能。
- **関連データ込み完全削除**: アプリ削除時に起動中ウィンドウの終了、OS ショートカット・アイコンキャッシュの削除、および分離セッションの保存データ・キャッシュ削除に対応。
- **JSON バックアップ**: 設定ドロワーからアプリ一覧と設定を整形 JSON（`noir-webapp-backup.json`）としてエクスポート／インポートでき、復元時は OS ショートカットも再同期。
- **テーマ切替・起動設定**: Dark / Light のフラットモノクロテーマ即時切替、アイコンのモノクロ表示切替、デフォルト起動サイズ指定、ハードウェアアクセラレーション無効化（次回起動時に反映）に対応。

## ショートカット

### ランチャー

| キー | 操作 |
| --- | --- |
| `/` | 検索バーにフォーカス |
| `矢印キー` | アプリ選択を移動 |
| `Enter` | 選択中のアプリを起動（`Add` タイルでは追加モーダルを開く） |
| `Ctrl/Cmd + N` | アプリ追加モーダルを開く |
| `Esc` | メニュー／モーダル／設定ドロワーを閉じる、検索クリア・フォーカス解除 |

### アプリウィンドウ

| キー | 操作 |
| --- | --- |
| `Ctrl/Cmd + L` | 現在の URL をクリップボードにコピー |
| `Ctrl/Cmd + R` / `F5` | ページを再読み込み |
| `Alt + ←` | 戻る |
| `Alt + →` | 進む |

## 前提環境

- Node.js `>= 22.12.0`
- pnpm `>= 10`

## 開発

依存関係をインストールして開発サーバーを起動します。

```bash
pnpm install
pnpm dev
```

### Ubuntu (KDE Plasma / Wayland) での起動ヒント

Wayland 環境および日本語 IME を適切に利用する場合は、以下のフラグを付けて起動してください。

```bash
pnpm dev -- --ozone-platform-hint=auto --enable-wayland-ime
```

## 型チェック・ビルド

```bash
# TypeScript 型チェック
pnpm typecheck

# バンドルビルド（out/ に出力）
pnpm build
```

### パッケージ生成

```bash
# Linux (AppImage / deb)
pnpm package:linux

# Windows (NSIS)
pnpm package:win
```

生成物は `dist/` に出力されます。

## リリース手順（GitHub GUI）

1. GitHub リポジトリの **Actions** タブを開く
2. 左メニューから **Release** ワークフローを選択する
3. **Run workflow** をクリックし、`version`（例: `v0.1.0`）を入力して実行する
