import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { MouseEvent } from 'react'
import type { WebAppRecord } from '../../shared/types'

interface DeleteModalProps {
  app: WebAppRecord | null
  onCancel: () => void
  onDeleted: (apps: WebAppRecord[]) => void
}

export function DeleteModal({ app, onCancel, onDeleted }: DeleteModalProps) {
  const backdropMouseDownRef = useRef(false)
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null)

  const [clearSessionData, setClearSessionData] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!app) return
    setClearSessionData(true)
    setDeleting(false)
    setError(null)

    const timer = window.setTimeout(() => {
      cancelButtonRef.current?.focus()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [app])

  if (!app) return null

  const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
    backdropMouseDownRef.current = event.target === event.currentTarget
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && backdropMouseDownRef.current && !deleting) {
      onCancel()
    }
    backdropMouseDownRef.current = false
  }

  const handleConfirm = async (): Promise<void> => {
    if (deleting) return
    setDeleting(true)
    setError(null)

    try {
      const nextApps = await window.noirApi.deleteApp(app.id, {
        clearSessionData: app.isolateSession ? clearSessionData : false
      })
      onDeleted(nextApps)
    } catch (err) {
      const message = err instanceof Error ? err.message : '削除に失敗しました。'
      setError(message)
      setDeleting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div className="modal-panel modal-panel--delete">
        <div className="modal-header modal-header--delete">
          <h2 id="delete-modal-title" className="modal-title">
            アプリを削除
          </h2>
          <button
            type="button"
            className="modal-close"
            aria-label="閉じる"
            onClick={onCancel}
            disabled={deleting}
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body modal-body--delete">
          {error && (
            <div className="modal-error" role="alert">
              {error}
            </div>
          )}

          <p className="delete-modal-message">
            「{app.name}」を削除しますか？
          </p>
          <p className="delete-modal-hint">
            起動中のウィンドウを閉じ、OS ショートカットとアイコンキャッシュも削除します。
          </p>

          {app.isolateSession && (
            <label className="delete-checkbox-row">
              <input
                type="checkbox"
                className="delete-checkbox"
                checked={clearSessionData}
                onChange={(event) => setClearSessionData(event.target.checked)}
                disabled={deleting}
              />
              <span className="delete-checkbox-label">
                ログイン情報・キャッシュも完全に削除する
              </span>
            </label>
          )}
        </div>

        <div className="modal-footer modal-footer--delete">
          <button
            ref={cancelButtonRef}
            type="button"
            className="btn btn--secondary"
            onClick={onCancel}
            disabled={deleting}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleConfirm()}
            disabled={deleting}
          >
            {deleting ? '削除中…' : '削除する'}
          </button>
        </div>
      </div>
    </div>
  )
}
