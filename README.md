# NoirWebApp

URLバー非表示の 28px モノクロバー付きデスクトップ Web アプリラッパーです。Widevine DRM 対応の castLabs Electron（Electron for Content Security）をベースにしています。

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
