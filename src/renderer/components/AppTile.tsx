import { useEffect, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import type { MouseEvent } from 'react'
import type { WebAppRecord } from '../../shared/types'

export function getAppInitial(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  const first = Array.from(trimmed)[0]
  return first ? first.toUpperCase() : '?'
}

export interface MenuAnchor {
  x: number
  y: number
}

interface AppTileProps {
  app: WebAppRecord
  isRunning: boolean
  isSelected: boolean
  isMenuOpen: boolean
  defaultMonochrome: boolean
  onLaunch: (appId: string) => void
  onSelect: () => void
  onOpenMenu: (app: WebAppRecord, anchor: MenuAnchor) => void
}

export function AppTile({
  app,
  isRunning,
  isSelected,
  isMenuOpen,
  defaultMonochrome,
  onLaunch,
  onSelect,
  onOpenMenu
}: AppTileProps) {
  const [faviconFailed, setFaviconFailed] = useState(false)

  useEffect(() => {
    setFaviconFailed(false)
  }, [app.icon, app.iconMode])

  const iconMode = app.iconMode ?? 'favicon'
  const isMonochrome = defaultMonochrome ? (app.monochromeIcon ?? true) : false
  const showFavicon = iconMode === 'favicon' && Boolean(app.icon) && !faviconFailed

  const handleTileClick = (): void => {
    onSelect()
    onLaunch(app.id)
  }

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    onSelect()
    onOpenMenu(app, { x: event.clientX, y: event.clientY })
  }

  const handleMenuButtonClick = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    onSelect()
    const rect = event.currentTarget.getBoundingClientRect()
    onOpenMenu(app, { x: rect.right, y: rect.bottom + 4 })
  }

  const classNames = ['app-tile']
  if (isSelected) classNames.push('is-selected')
  if (isMenuOpen) classNames.push('is-menu-open')

  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label={app.name}
      aria-selected={isSelected}
      className={classNames.join(' ')}
      onClick={handleTileClick}
      onContextMenu={handleContextMenu}
      onMouseEnter={onSelect}
    >
      {isRunning && (
        <span className="app-tile-running-dot" aria-label="起動中" title="起動中" />
      )}

      <button
        type="button"
        className="app-tile-menu-trigger"
        aria-label={`${app.name} のメニュー`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onClick={handleMenuButtonClick}
      >
        <MoreHorizontal size={14} strokeWidth={1.75} />
      </button>

      <div className="app-tile-icon-box" aria-hidden="true">
        {showFavicon ? (
          <img
            src={app.icon ?? ''}
            alt=""
            className={isMonochrome ? 'app-tile-favicon is-monochrome' : 'app-tile-favicon'}
            onError={() => setFaviconFailed(true)}
            draggable={false}
          />
        ) : (
          <span className="app-tile-initial">{getAppInitial(app.name)}</span>
        )}
      </div>

      <span className="app-tile-name" title={app.name}>
        {app.name}
      </span>
    </div>
  )
}
