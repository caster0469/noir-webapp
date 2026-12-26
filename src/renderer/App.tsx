import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
  X
} from 'lucide-react'
import type { AppSettings, AppTheme, UpdateSettingsInput, WebAppRecord } from '../shared/types'
import { AppModal } from './components/AppModal'
import { AppTile } from './components/AppTile'
import type { MenuAnchor } from './components/AppTile'
import { DeleteModal } from './components/DeleteModal'
import { SettingsDrawer } from './components/SettingsDrawer'

const FALLBACK_SETTINGS: AppSettings = {
  theme: 'noir-dark',
  topbarHeight: 28,
  defaultWindowWidth: 1120,
  defaultWindowHeight: 720,
  monochromeIcons: true,
  hardwareAcceleration: true,
  language: 'ja'
}

function applyTheme(theme: AppTheme): void {
  document.documentElement.dataset.theme = theme === 'noir-light' ? 'light' : 'dark'
}

interface TileMenuState {
  app: WebAppRecord
  x: number
  y: number
}

const MENU_WIDTH = 132
const MENU_HEIGHT = 114

function clampMenuPosition(anchor: MenuAnchor): { x: number; y: number } {
  const maxX = Math.max(8, window.innerWidth - MENU_WIDTH - 8)
  const maxY = Math.max(8, window.innerHeight - MENU_HEIGHT - 8)
  return {
    x: Math.min(Math.max(8, anchor.x), maxX),
    y: Math.min(Math.max(8, anchor.y), maxY)
  }
}

function getGridColumnCount(gridEl: HTMLDivElement | null): number {
  if (gridEl) {
    const template = window.getComputedStyle(gridEl).gridTemplateColumns
    const count = template.split(' ').filter((token) => token.trim().length > 0).length
    if (count > 0) return count
  }
  if (window.innerWidth <= 599) return 2
  if (window.innerWidth <= 859) return 3
  return 4
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)

  const [apps, setApps] = useState<WebAppRecord[]>([])
  const [runningIds, setRunningIds] = useState<string[]>([])
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [isMaximized, setIsMaximized] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingApp, setEditingApp] = useState<WebAppRecord | null>(null)
  const [deletingApp, setDeletingApp] = useState<WebAppRecord | null>(null)
  const [menuState, setMenuState] = useState<TileMenuState | null>(null)

  const defaultMonochrome = settings.monochromeIcons

  useEffect(() => {
    applyTheme(settings.theme)
  }, [settings.theme])

  useEffect(() => {
    let active = true

    void Promise.all([
      window.noirApi.listApps(),
      window.noirApi.listRunningApps(),
      window.noirApi.getSettings()
    ])
      .then(([loadedApps, running, loadedSettings]) => {
        if (!active) return
        setApps(loadedApps)
        setRunningIds(running)
        setSettings(loadedSettings)
        applyTheme(loadedSettings.theme)
      })
      .catch((error: unknown) => {
        console.error('[launcher] Failed to load initial state:', error)
      })

    const unsubscribeRunning = window.noirApi.onRunningChanged((nextRunning) => {
      setRunningIds(nextRunning)
    })
    const unsubscribeSettings = window.noirApi.onSettingsChanged((nextSettings) => {
      setSettings(nextSettings)
      applyTheme(nextSettings.theme)
    })

    return () => {
      active = false
      unsubscribeRunning()
      unsubscribeSettings()
    }
  }, [])

  const runningSet = useMemo(() => new Set(runningIds), [runningIds])
  const runningCount = useMemo(
    () => apps.reduce((count, item) => (runningSet.has(item.id) ? count + 1 : count), 0),
    [apps, runningSet]
  )

  const filteredApps = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return apps
    return apps.filter(
      (item) =>
        item.name.toLowerCase().includes(query) || item.url.toLowerCase().includes(query)
    )
  }, [apps, searchQuery])

  // Index 0..filteredApps.length-1 are app tiles; index filteredApps.length is the "+ Add" tile.
  const totalTiles = filteredApps.length + 1

  useEffect(() => {
    setSelectedIndex((prev) => {
      if (totalTiles <= 0) return 0
      if (prev >= totalTiles) return totalTiles - 1
      if (prev < 0) return 0
      return prev
    })
  }, [totalTiles])

  const openAddModal = useCallback((): void => {
    setMenuState(null)
    setSettingsOpen(false)
    setEditingApp(null)
    setModalOpen(true)
  }, [])

  const openEditModal = useCallback((app: WebAppRecord): void => {
    setMenuState(null)
    setSettingsOpen(false)
    setEditingApp(app)
    setModalOpen(true)
  }, [])

  const closeModal = useCallback((): void => {
    setModalOpen(false)
    setEditingApp(null)
  }, [])

  const openDeleteModal = useCallback((app: WebAppRecord): void => {
    setMenuState(null)
    setSettingsOpen(false)
    setModalOpen(false)
    setEditingApp(null)
    setDeletingApp(app)
  }, [])

  const closeDeleteModal = useCallback((): void => {
    setDeletingApp(null)
  }, [])

  const toggleSettingsDrawer = useCallback((): void => {
    setMenuState(null)
    setModalOpen(false)
    setEditingApp(null)
    setDeletingApp(null)
    setSettingsOpen((prev) => !prev)
  }, [])

  const closeSettingsDrawer = useCallback((): void => {
    setSettingsOpen(false)
  }, [])

  const handleUpdateSettings = useCallback(async (patch: UpdateSettingsInput): Promise<void> => {
    const next = await window.noirApi.updateSettings(patch)
    setSettings(next)
    applyTheme(next.theme)
  }, [])

  const handleImportedConfig = useCallback(
    (nextApps: WebAppRecord[], nextSettings: AppSettings): void => {
      setApps(nextApps)
      setSettings(nextSettings)
      applyTheme(nextSettings.theme)
    },
    []
  )

  const handleDeletedApps = useCallback((nextApps: WebAppRecord[]): void => {
    setApps(nextApps)
    setDeletingApp(null)
  }, [])

  const handleSavedApp = useCallback((saved: WebAppRecord): void => {
    setApps((prev) => {
      const idx = prev.findIndex((item) => item.id === saved.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = saved
        return next
      }
      return [...prev, saved]
    })
  }, [])

  const handleLaunch = useCallback((appId: string): void => {
    setMenuState(null)
    void window.noirApi.launchApp(appId).catch((error: unknown) => {
      console.error(`[launcher] Failed to launch app ${appId}:`, error)
    })
  }, [])

  const handleOpenMenu = useCallback((app: WebAppRecord, anchor: MenuAnchor): void => {
    const pos = clampMenuPosition(anchor)
    setMenuState({ app, x: pos.x, y: pos.y })
  }, [])

  const handleToggleMaximize = useCallback((): void => {
    void window.noirApi
      .toggleMaximizeWindow()
      .then((next) => setIsMaximized(next))
      .catch((error: unknown) => {
        console.error('[launcher] Failed to toggle maximize:', error)
      })
  }, [])

  // Close floating tile menu on outside click or scroll.
  useEffect(() => {
    if (!menuState) return

    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('.tile-menu')) return
      setMenuState(null)
    }

    const handleScroll = (): void => {
      setMenuState(null)
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [menuState])

  // Global keyboard navigation and shortcuts.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) return

      const key = event.key
      const hasPrimary = event.ctrlKey || event.metaKey

      if (hasPrimary && !event.altKey && !event.shiftKey && key.toLowerCase() === 'n') {
        event.preventDefault()
        openAddModal()
        return
      }

      if (key === 'Escape') {
        if (menuState) {
          event.preventDefault()
          setMenuState(null)
          return
        }
        if (deletingApp) {
          event.preventDefault()
          closeDeleteModal()
          return
        }
        if (modalOpen) {
          event.preventDefault()
          closeModal()
          return
        }
        if (settingsOpen) {
          event.preventDefault()
          closeSettingsDrawer()
          return
        }
        if (searchQuery) {
          event.preventDefault()
          setSearchQuery('')
          setSelectedIndex(0)
          return
        }
        if (document.activeElement === searchInputRef.current) {
          event.preventDefault()
          searchInputRef.current?.blur()
        }
        return
      }

      if (modalOpen || deletingApp || settingsOpen) return

      const inEditable = isEditableElement(event.target)
      const inSearch = event.target === searchInputRef.current

      if (key === '/' && !hasPrimary && !event.altKey && !inEditable) {
        event.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
        return
      }

      if (menuState) return

      if (
        key === 'ArrowLeft' ||
        key === 'ArrowRight' ||
        key === 'ArrowUp' ||
        key === 'ArrowDown'
      ) {
        if (inEditable && !inSearch) return
        if (inSearch && (key === 'ArrowLeft' || key === 'ArrowRight') && searchQuery.length > 0) {
          return
        }

        event.preventDefault()
        const columns = getGridColumnCount(gridRef.current)

        setSelectedIndex((current) => {
          if (key === 'ArrowRight') return Math.min(totalTiles - 1, current + 1)
          if (key === 'ArrowLeft') return Math.max(0, current - 1)
          if (key === 'ArrowDown') return Math.min(totalTiles - 1, current + columns)
          return Math.max(0, current - columns)
        })
        return
      }

      if (key === 'Enter' && !hasPrimary && !event.altKey) {
        const target = event.target
        if (
          target instanceof HTMLElement &&
          (target.tagName === 'BUTTON' || target.closest('.launcher-topbar'))
        ) {
          return
        }

        if (selectedIndex >= 0 && selectedIndex < filteredApps.length) {
          event.preventDefault()
          handleLaunch(filteredApps[selectedIndex].id)
        } else if (selectedIndex === filteredApps.length) {
          event.preventDefault()
          openAddModal()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    closeDeleteModal,
    closeModal,
    closeSettingsDrawer,
    deletingApp,
    filteredApps,
    handleLaunch,
    menuState,
    modalOpen,
    openAddModal,
    searchQuery,
    selectedIndex,
    settingsOpen,
    totalTiles
  ])

  const isAddTileSelected = selectedIndex === filteredApps.length

  return (
    <div className="launcher-shell">
      <header className="launcher-topbar">
        <span className="launcher-brand">NoirWebApp</span>

        <div className="launcher-topbar-actions">
          <button
            type="button"
            className="launcher-topbar-add"
            onClick={openAddModal}
            title="アプリを追加 (Ctrl/Cmd+N)"
          >
            <Plus size={13} strokeWidth={1.75} />
            <span>Add</span>
          </button>

          <button
            type="button"
            className={settingsOpen ? 'launcher-topbar-btn is-active' : 'launcher-topbar-btn'}
            aria-label="設定"
            aria-expanded={settingsOpen}
            title="設定"
            onClick={toggleSettingsDrawer}
          >
            <Settings size={13} strokeWidth={1.75} />
          </button>

          <span className="launcher-topbar-divider" aria-hidden="true" />

          <button
            type="button"
            className="launcher-topbar-btn"
            aria-label="最小化"
            title="最小化"
            onClick={() => void window.noirApi.minimizeWindow()}
          >
            <Minus size={13} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            className="launcher-topbar-btn"
            aria-label={isMaximized ? '元に戻す' : '最大化'}
            title={isMaximized ? '元に戻す' : '最大化'}
            onClick={handleToggleMaximize}
          >
            {isMaximized ? (
              <Copy size={11} strokeWidth={1.75} />
            ) : (
              <Square size={11} strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            className="launcher-topbar-btn launcher-topbar-btn--close"
            aria-label="閉じる"
            title="閉じる"
            onClick={() => void window.noirApi.closeWindow()}
          >
            <X size={13} strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <main className="launcher-main">
        <div className="launcher-search-wrap">
          <Search size={14} strokeWidth={1.75} className="launcher-search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="text"
            className="launcher-search-input"
            placeholder="/ Search apps..."
            aria-label="アプリを検索"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value)
              setSelectedIndex(0)
            }}
          />
          {searchQuery && (
            <button
              type="button"
              className="launcher-search-clear"
              aria-label="検索をクリア"
              onClick={() => {
                setSearchQuery('')
                setSelectedIndex(0)
                searchInputRef.current?.focus()
              }}
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          )}
        </div>

        <section className="launcher-grid-wrap" aria-label="アプリ一覧">
          <div ref={gridRef} className="launcher-grid">
            {filteredApps.map((app, index) => (
              <AppTile
                key={app.id}
                app={app}
                isRunning={runningSet.has(app.id)}
                isSelected={selectedIndex === index}
                isMenuOpen={menuState?.app.id === app.id}
                defaultMonochrome={defaultMonochrome}
                onLaunch={handleLaunch}
                onSelect={() => setSelectedIndex(index)}
                onOpenMenu={handleOpenMenu}
              />
            ))}

            <button
              type="button"
              className={
                isAddTileSelected
                  ? 'app-tile app-tile--add is-selected'
                  : 'app-tile app-tile--add'
              }
              aria-label="アプリを追加"
              aria-selected={isAddTileSelected}
              onClick={openAddModal}
              onMouseEnter={() => setSelectedIndex(filteredApps.length)}
            >
              <Plus size={18} strokeWidth={1.5} />
              <span className="app-tile-add-label">Add</span>
            </button>
          </div>

          {searchQuery.trim() && filteredApps.length === 0 && (
            <p className="launcher-empty-hint">「{searchQuery.trim()}」に一致するアプリはありません</p>
          )}
        </section>
      </main>

      <footer className="launcher-bottombar">
        <span>
          {apps.length} apps · {runningCount} running
        </span>
        <span className="launcher-shortcuts">/ search  Enter launch</span>
      </footer>

      {menuState && (
        <div
          className="tile-menu"
          role="menu"
          style={{ left: `${menuState.x}px`, top: `${menuState.y}px` }}
        >
          <button
            type="button"
            role="menuitem"
            className="tile-menu-item"
            onClick={() => handleLaunch(menuState.app.id)}
          >
            <ExternalLink size={13} strokeWidth={1.75} />
            <span>開く</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="tile-menu-item"
            onClick={() => openEditModal(menuState.app)}
          >
            <Pencil size={13} strokeWidth={1.75} />
            <span>編集</span>
          </button>
          <div className="tile-menu-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="tile-menu-item"
            onClick={() => openDeleteModal(menuState.app)}
          >
            <Trash2 size={13} strokeWidth={1.75} />
            <span>削除</span>
          </button>
        </div>
      )}

      <AppModal
        open={modalOpen}
        initialApp={editingApp}
        defaultMonochrome={defaultMonochrome}
        onClose={closeModal}
        onSaved={handleSavedApp}
        onRequestDelete={openDeleteModal}
      />

      <DeleteModal
        app={deletingApp}
        onCancel={closeDeleteModal}
        onDeleted={handleDeletedApps}
      />

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onClose={closeSettingsDrawer}
        onUpdateSettings={handleUpdateSettings}
        onImported={handleImportedConfig}
      />
    </div>
  )
}
