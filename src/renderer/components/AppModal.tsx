import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { FormEvent, MouseEvent } from 'react'
import type { AppIconMode, WebAppRecord } from '../../shared/types'
import { getAppInitial } from './AppTile'

type SizePreset = 'normal' | 'compact' | 'maximized'

const SIZE_PRESETS: ReadonlyArray<{
  key: SizePreset
  label: string
  width: number
  height: number
  maximized: boolean
}> = [
  { key: 'normal', label: 'Normal 1200×800', width: 1200, height: 800, maximized: false },
  { key: 'compact', label: 'Compact 960×680', width: 960, height: 680, maximized: false },
  { key: 'maximized', label: 'Maximized', width: 1200, height: 800, maximized: true }
]

interface AppModalProps {
  open: boolean
  initialApp: WebAppRecord | null
  defaultMonochrome: boolean
  onClose: () => void
  onSaved: (saved: WebAppRecord) => void
  onRequestDelete?: (app: WebAppRecord) => void
}

function normalizeUrlInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function deriveNameFromHostname(hostname: string): string {
  const withoutWww = hostname.replace(/^www\./i, '')
  const primary = withoutWww.split('.')[0] ?? withoutWww
  if (!primary) return withoutWww
  return primary.charAt(0).toUpperCase() + primary.slice(1)
}

function detectSizePreset(app: WebAppRecord | null): SizePreset {
  if (!app) return 'normal'
  if (app.window.maximized) return 'maximized'
  if (app.window.width === 960 && app.window.height === 680) return 'compact'
  return 'normal'
}

export function AppModal({
  open,
  initialApp,
  defaultMonochrome,
  onClose,
  onSaved,
  onRequestDelete
}: AppModalProps) {
  const urlInputRef = useRef<HTMLInputElement | null>(null)
  const backdropMouseDownRef = useRef(false)

  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [iconUrl, setIconUrl] = useState('')
  const [iconMode, setIconMode] = useState<AppIconMode>('favicon')
  const [monochromeIcon, setMonochromeIcon] = useState(true)
  const [sizePreset, setSizePreset] = useState<SizePreset>('normal')
  const [sizePresetChanged, setSizePresetChanged] = useState(false)
  const [allowedHostsText, setAllowedHostsText] = useState('')
  const [isolateSession, setIsolateSession] = useState(false)
  const [osShortcut, setOsShortcut] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return

    setUrl(initialApp?.url ?? '')
    setName(initialApp?.name ?? '')
    setIconUrl(initialApp?.icon ?? '')
    setIconMode(initialApp?.iconMode ?? 'favicon')
    setMonochromeIcon(initialApp?.monochromeIcon ?? defaultMonochrome)
    setSizePreset(detectSizePreset(initialApp))
    setSizePresetChanged(false)
    setAllowedHostsText(initialApp?.allowedHosts.join(', ') ?? '')
    setIsolateSession(initialApp?.isolateSession ?? false)
    setOsShortcut(initialApp?.osShortcut ?? false)
    setPreviewError(false)
    setError(null)
    setSubmitting(false)

    const timer = window.setTimeout(() => {
      urlInputRef.current?.focus()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [open, initialApp, defaultMonochrome])

  useEffect(() => {
    setPreviewError(false)
  }, [iconUrl, iconMode])

  if (!open) return null

  const handleUrlBlur = (): void => {
    const normalized = normalizeUrlInput(url)
    if (!normalized) return

    setUrl(normalized)
    try {
      const parsed = new URL(normalized)
      if (!name.trim()) {
        setName(deriveNameFromHostname(parsed.hostname))
      }
      if (!iconUrl.trim()) {
        setIconUrl(`https://${parsed.hostname}/favicon.ico`)
      }
    } catch {
      // Invalid URLs are surfaced on submit.
    }
  }

  const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
    backdropMouseDownRef.current = event.target === event.currentTarget
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && backdropMouseDownRef.current) {
      onClose()
    }
    backdropMouseDownRef.current = false
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (submitting) return

    const normalizedUrl = normalizeUrlInput(url)
    if (!normalizedUrl) {
      setError('有効なURL（http:// または https://）を入力してください。')
      return
    }

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('アプリ名を入力してください。')
      return
    }

    const presetConfig = SIZE_PRESETS.find((item) => item.key === sizePreset) ?? SIZE_PRESETS[0]
    const shouldPreserveCustomSize =
      Boolean(initialApp) &&
      !sizePresetChanged &&
      !initialApp?.window.maximized &&
      sizePreset === 'normal'

    const windowPayload = shouldPreserveCustomSize && initialApp
      ? {
          width: initialApp.window.width,
          height: initialApp.window.height,
          maximized: false
        }
      : {
          width: presetConfig.width,
          height: presetConfig.height,
          maximized: presetConfig.maximized
        }

    let resolvedIcon: string | null = iconUrl.trim() || null
    if (!resolvedIcon && iconMode === 'favicon') {
      try {
        resolvedIcon = `https://${new URL(normalizedUrl).hostname}/favicon.ico`
      } catch {
        resolvedIcon = null
      }
    }

    const allowedHosts = allowedHostsText
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)

    setError(null)
    setSubmitting(true)

    try {
      const saved = await window.noirApi.upsertApp({
        ...(initialApp ? { id: initialApp.id } : {}),
        name: trimmedName,
        url: normalizedUrl,
        icon: resolvedIcon,
        iconMode,
        monochromeIcon,
        window: windowPayload,
        allowedHosts,
        isolateSession,
        osShortcut
      })
      onSaved(saved)
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存に失敗しました。'
      setError(message)
      setSubmitting(false)
    }
  }

  const showPreviewFavicon = iconMode === 'favicon' && Boolean(iconUrl.trim()) && !previewError

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-modal-title"
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <form className="modal-panel" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="app-modal-title" className="modal-title">
            {initialApp ? 'アプリを編集' : 'アプリを追加'}
          </h2>
          <button
            type="button"
            className="modal-close"
            aria-label="閉じる"
            onClick={onClose}
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="modal-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="app-url-input" className="form-label">
              URL
              <span className="form-label-muted">必須</span>
            </label>
            <input
              ref={urlInputRef}
              id="app-url-input"
              type="url"
              className="form-input"
              placeholder="https://example.com"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onBlur={handleUrlBlur}
              required
            />
            <p className="form-hint">
              スキーム省略時は https:// を補完し、フォーカスアウト時に名前と Favicon を自動補完します。
            </p>
          </div>

          <div className="form-field">
            <label htmlFor="app-name-input" className="form-label">
              アプリ名
              <span className="form-label-muted">必須</span>
            </label>
            <input
              id="app-name-input"
              type="text"
              className="form-input"
              placeholder="例: Linear"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <span className="form-label">アイコン</span>
            <div className="icon-row">
              <div className="icon-preview" aria-hidden="true">
                {showPreviewFavicon ? (
                  <img
                    src={iconUrl.trim()}
                    alt=""
                    className={monochromeIcon ? 'app-tile-favicon is-monochrome' : 'app-tile-favicon'}
                    onError={() => setPreviewError(true)}
                    draggable={false}
                  />
                ) : (
                  <span className="app-tile-initial">{getAppInitial(name)}</span>
                )}
              </div>

              <div className="icon-controls">
                <div className="segmented" role="group" aria-label="アイコンモード">
                  <button
                    type="button"
                    className={iconMode === 'favicon' ? 'segmented-btn is-active' : 'segmented-btn'}
                    aria-pressed={iconMode === 'favicon'}
                    onClick={() => setIconMode('favicon')}
                  >
                    favicon
                  </button>
                  <button
                    type="button"
                    className={iconMode === 'initial' ? 'segmented-btn is-active' : 'segmented-btn'}
                    aria-pressed={iconMode === 'initial'}
                    onClick={() => setIconMode('initial')}
                  >
                    initial
                  </button>
                </div>

                <div className="toggle-inline">
                  <span className="toggle-inline-label">モノクロ化</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={monochromeIcon}
                    aria-label="アイコンをモノクロ化"
                    className={monochromeIcon ? 'toggle-switch is-on' : 'toggle-switch'}
                    onClick={() => setMonochromeIcon((prev) => !prev)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="form-field">
            <span className="form-label">起動サイズプリセット</span>
            <div className="segmented" role="group" aria-label="起動サイズプリセット">
              {SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={sizePreset === preset.key ? 'segmented-btn is-active' : 'segmented-btn'}
                  aria-pressed={sizePreset === preset.key}
                  onClick={() => {
                    setSizePreset(preset.key)
                    setSizePresetChanged(true)
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="app-allowed-hosts-input" className="form-label">
              許可ホスト
              <span className="form-label-muted">カンマ区切り・任意</span>
            </label>
            <input
              id="app-allowed-hosts-input"
              type="text"
              className="form-input"
              placeholder="accounts.google.com, *.example.com"
              value={allowedHostsText}
              onChange={(event) => setAllowedHostsText(event.target.value)}
            />
          </div>

          <div
            className="toggle-row"
            onClick={() => setIsolateSession((prev) => !prev)}
          >
            <div className="toggle-meta">
              <span className="toggle-title">セッション分離</span>
              <span className="toggle-desc">アプリ専用のログイン状態と Cookie を保持します</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isolateSession}
              aria-label="セッション分離"
              className={isolateSession ? 'toggle-switch is-on' : 'toggle-switch'}
              onClick={(event) => {
                event.stopPropagation()
                setIsolateSession((prev) => !prev)
              }}
            />
          </div>

          <div
            className="toggle-row"
            onClick={() => setOsShortcut((prev) => !prev)}
          >
            <div className="toggle-meta">
              <span className="toggle-title">OS ランチャーに登録</span>
              <span className="toggle-desc">OS のアプリ一覧にショートカットを自動作成します</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={osShortcut}
              aria-label="OS ランチャーに登録"
              className={osShortcut ? 'toggle-switch is-on' : 'toggle-switch'}
              onClick={(event) => {
                event.stopPropagation()
                setOsShortcut((prev) => !prev)
              }}
            />
          </div>
        </div>

        <div className="modal-footer">
          {initialApp && onRequestDelete && (
            <button
              type="button"
              className="btn btn--delete-link"
              onClick={() => onRequestDelete(initialApp)}
              disabled={submitting}
            >
              アプリを削除
            </button>
          )}
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {initialApp ? '保存' : '追加'}
          </button>
        </div>
      </form>
    </div>
  )
}
