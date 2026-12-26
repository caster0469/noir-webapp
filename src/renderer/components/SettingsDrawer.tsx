import { useEffect, useRef, useState } from 'react'
import { Download, Upload, X } from 'lucide-react'
import type { KeyboardEvent, MouseEvent } from 'react'
import type { AppSettings, AppTheme, UpdateSettingsInput, WebAppRecord } from '../../shared/types'

const MIN_WINDOW_WIDTH = 320
const MIN_WINDOW_HEIGHT = 240

interface InlineNotice {
  kind: 'success' | 'error'
  text: string
}

interface SettingsDrawerProps {
  open: boolean
  settings: AppSettings
  onClose: () => void
  onUpdateSettings: (patch: UpdateSettingsInput) => Promise<void>
  onImported: (apps: WebAppRecord[], settings: AppSettings) => void
}

export function SettingsDrawer({
  open,
  settings,
  onClose,
  onUpdateSettings,
  onImported
}: SettingsDrawerProps) {
  const backdropMouseDownRef = useRef(false)
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  const [widthText, setWidthText] = useState(String(settings.defaultWindowWidth))
  const [heightText, setHeightText] = useState(String(settings.defaultWindowHeight))
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const [notice, setNotice] = useState<InlineNotice | null>(null)

  useEffect(() => {
    setWidthText(String(settings.defaultWindowWidth))
    setHeightText(String(settings.defaultWindowHeight))
  }, [settings.defaultWindowWidth, settings.defaultWindowHeight])

  useEffect(() => {
    if (!open) return
    setNotice(null)
    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!open) return null

  const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
    backdropMouseDownRef.current = event.target === event.currentTarget
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && backdropMouseDownRef.current) {
      onClose()
    }
    backdropMouseDownRef.current = false
  }

  const handleThemeChange = (theme: AppTheme): void => {
    if (settings.theme === theme) return
    setNotice(null)
    void onUpdateSettings({ theme }).catch(() => {
      setNotice({ kind: 'error', text: 'テーマの保存に失敗しました。' })
    })
  }

  const handleMonochromeToggle = (): void => {
    setNotice(null)
    void onUpdateSettings({ monochromeIcons: !settings.monochromeIcons }).catch(() => {
      setNotice({ kind: 'error', text: '設定の保存に失敗しました。' })
    })
  }

  const handleHardwareAccelToggle = (): void => {
    setNotice(null)
    void onUpdateSettings({ hardwareAcceleration: !settings.hardwareAcceleration }).catch(() => {
      setNotice({ kind: 'error', text: '設定の保存に失敗しました。' })
    })
  }

  const commitDimension = (field: 'width' | 'height'): void => {
    const raw = field === 'width' ? widthText : heightText
    const min = field === 'width' ? MIN_WINDOW_WIDTH : MIN_WINDOW_HEIGHT
    const current = field === 'width' ? settings.defaultWindowWidth : settings.defaultWindowHeight
    const parsed = Number(raw.trim())

    if (!raw.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      if (field === 'width') {
        setWidthText(String(current))
      } else {
        setHeightText(String(current))
      }
      return
    }

    const clamped = Math.max(min, Math.round(parsed))
    if (field === 'width') {
      setWidthText(String(clamped))
      if (clamped !== current) {
        void onUpdateSettings({ defaultWindowWidth: clamped }).catch(() => {
          setWidthText(String(current))
          setNotice({ kind: 'error', text: '起動幅の保存に失敗しました。' })
        })
      }
    } else {
      setHeightText(String(clamped))
      if (clamped !== current) {
        void onUpdateSettings({ defaultWindowHeight: clamped }).catch(() => {
          setHeightText(String(current))
          setNotice({ kind: 'error', text: '起動高さの保存に失敗しました。' })
        })
      }
    }
  }

  const handleDimensionKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    field: 'width' | 'height'
  ): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitDimension(field)
      event.currentTarget.blur()
    }
  }

  const handleExport = async (): Promise<void> => {
    if (busy) return
    setBusy('export')
    setNotice(null)
    try {
      const result = await window.noirApi.exportConfig()
      if (!result.canceled) {
        setNotice({ kind: 'success', text: 'バックアップJSONをエクスポートしました。' })
      }
    } catch {
      setNotice({ kind: 'error', text: 'エクスポートに失敗しました。' })
    } finally {
      setBusy(null)
    }
  }

  const handleImport = async (): Promise<void> => {
    if (busy) return
    setBusy('import')
    setNotice(null)
    try {
      const result = await window.noirApi.importConfig()
      if (result.canceled) return
      if (result.error || !result.apps || !result.settings) {
        setNotice({ kind: 'error', text: result.error ?? 'インポートに失敗しました。' })
        return
      }
      onImported(result.apps, result.settings)
      setNotice({
        kind: 'success',
        text: `${result.apps.length} 件のアプリと設定をインポートしました。`
      })
    } catch {
      setNotice({ kind: 'error', text: 'インポートに失敗しました。' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <aside className="drawer-panel">
        <div className="drawer-header">
          <h2 id="settings-drawer-title" className="modal-title">
            設定
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close"
            aria-label="閉じる"
            onClick={onClose}
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="drawer-body">
          <section className="drawer-section">
            <span className="form-label">テーマ</span>
            <div className="segmented" role="group" aria-label="テーマ">
              <button
                type="button"
                className={
                  settings.theme === 'noir-dark' ? 'segmented-btn is-active' : 'segmented-btn'
                }
                aria-pressed={settings.theme === 'noir-dark'}
                onClick={() => handleThemeChange('noir-dark')}
              >
                Dark
              </button>
              <button
                type="button"
                className={
                  settings.theme === 'noir-light' ? 'segmented-btn is-active' : 'segmented-btn'
                }
                aria-pressed={settings.theme === 'noir-light'}
                onClick={() => handleThemeChange('noir-light')}
              >
                Light
              </button>
            </div>
          </section>

          <section className="drawer-section">
            <div className="toggle-row" onClick={handleMonochromeToggle}>
              <div className="toggle-meta">
                <span className="toggle-title">アイコンをモノクロ表示</span>
                <span className="toggle-desc">ランチャー一覧のアイコンへ即時反映されます</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.monochromeIcons}
                aria-label="アイコンをモノクロ表示"
                className={settings.monochromeIcons ? 'toggle-switch is-on' : 'toggle-switch'}
                onClick={(event) => {
                  event.stopPropagation()
                  handleMonochromeToggle()
                }}
              />
            </div>
          </section>

          <section className="drawer-section">
            <span className="form-label">デフォルト起動サイズ</span>
            <div className="drawer-size-grid">
              <label className="form-field">
                <span className="form-label-muted">幅 (px)</span>
                <input
                  type="number"
                  min={MIN_WINDOW_WIDTH}
                  step={1}
                  className="form-input drawer-size-input"
                  aria-label="デフォルト起動幅"
                  value={widthText}
                  onChange={(event) => setWidthText(event.target.value)}
                  onBlur={() => commitDimension('width')}
                  onKeyDown={(event) => handleDimensionKeyDown(event, 'width')}
                />
              </label>

              <label className="form-field">
                <span className="form-label-muted">高さ (px)</span>
                <input
                  type="number"
                  min={MIN_WINDOW_HEIGHT}
                  step={1}
                  className="form-input drawer-size-input"
                  aria-label="デフォルト起動高さ"
                  value={heightText}
                  onChange={(event) => setHeightText(event.target.value)}
                  onBlur={() => commitDimension('height')}
                  onKeyDown={(event) => handleDimensionKeyDown(event, 'height')}
                />
              </label>
            </div>
          </section>

          <section className="drawer-section">
            <div className="toggle-row" onClick={handleHardwareAccelToggle}>
              <div className="toggle-meta">
                <span className="toggle-title">ハードウェアアクセラレーション</span>
                <span className="toggle-desc">次回起動時に反映</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.hardwareAcceleration}
                aria-label="ハードウェアアクセラレーション"
                className={settings.hardwareAcceleration ? 'toggle-switch is-on' : 'toggle-switch'}
                onClick={(event) => {
                  event.stopPropagation()
                  handleHardwareAccelToggle()
                }}
              />
            </div>
          </section>

          <section className="drawer-section">
            <span className="form-label">データ管理</span>
            <div className="drawer-data-actions">
              <button
                type="button"
                className="btn btn--secondary drawer-data-btn"
                disabled={busy !== null}
                onClick={() => void handleExport()}
              >
                <Download size={13} strokeWidth={1.75} />
                <span>{busy === 'export' ? 'エクスポート中…' : 'JSONをエクスポート'}</span>
              </button>
              <button
                type="button"
                className="btn btn--secondary drawer-data-btn"
                disabled={busy !== null}
                onClick={() => void handleImport()}
              >
                <Upload size={13} strokeWidth={1.75} />
                <span>{busy === 'import' ? 'インポート中…' : 'JSONをインポート'}</span>
              </button>
            </div>

            {notice && (
              <p
                className={
                  notice.kind === 'error'
                    ? 'drawer-notice drawer-notice--error'
                    : 'drawer-notice'
                }
                role="status"
                aria-live="polite"
              >
                {notice.text}
              </p>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
