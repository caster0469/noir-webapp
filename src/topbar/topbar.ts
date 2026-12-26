import type { AppTheme, TopbarApi, TopbarState } from '@shared/types'

declare global {
  interface Window {
    readonly topbarApi: TopbarApi
  }
}

const TOAST_DURATION_MS = 1500

let toastTimer: number | null = null

function applyTheme(theme: AppTheme): void {
  document.documentElement.dataset.theme = theme === 'noir-light' ? 'light' : 'dark'
}

function getRequiredElement<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null
}

function showCopiedToast(toastEl: HTMLElement | null): void {
  if (!toastEl) return
  toastEl.textContent = 'URL copied'
  toastEl.classList.add('is-visible')

  if (toastTimer !== null) {
    window.clearTimeout(toastTimer)
  }
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible')
    toastTimer = null
  }, TOAST_DURATION_MS)
}

function applyState(
  state: TopbarState,
  elements: {
    backBtn: HTMLButtonElement | null
    forwardBtn: HTMLButtonElement | null
    pinBtn: HTMLButtonElement | null
    maximizeBtn: HTMLButtonElement | null
  }
): void {
  if (elements.backBtn) {
    elements.backBtn.disabled = !state.canGoBack
  }
  if (elements.forwardBtn) {
    elements.forwardBtn.disabled = !state.canGoForward
  }
  if (elements.pinBtn) {
    elements.pinBtn.classList.toggle('is-active', state.alwaysOnTop)
    elements.pinBtn.setAttribute('aria-pressed', String(state.alwaysOnTop))
  }
  if (elements.maximizeBtn) {
    elements.maximizeBtn.classList.toggle('is-maximized', state.maximized)
    const label = state.maximized ? '復元' : '最大化'
    elements.maximizeBtn.title = label
    elements.maximizeBtn.setAttribute('aria-label', label)
  }
}

async function init(): Promise<void> {
  const root = getRequiredElement<HTMLDivElement>('topbar')
  const titleEl = getRequiredElement<HTMLSpanElement>('app-title')
  const toastEl = getRequiredElement<HTMLSpanElement>('toast')
  const backBtn = getRequiredElement<HTMLButtonElement>('btn-back')
  const forwardBtn = getRequiredElement<HTMLButtonElement>('btn-forward')
  const reloadBtn = getRequiredElement<HTMLButtonElement>('btn-reload')
  const pinBtn = getRequiredElement<HTMLButtonElement>('btn-pin')
  const externalBtn = getRequiredElement<HTMLButtonElement>('btn-external')
  const minimizeBtn = getRequiredElement<HTMLButtonElement>('btn-minimize')
  const maximizeBtn = getRequiredElement<HTMLButtonElement>('btn-maximize')
  const closeBtn = getRequiredElement<HTMLButtonElement>('btn-close')

  const params = new URLSearchParams(window.location.search)
  const appId = params.get('id')
  if (root && appId) {
    root.dataset.appId = appId
  }

  const controls = { backBtn, forwardBtn, pinBtn, maximizeBtn }
  const api = window.topbarApi

  root?.addEventListener('dblclick', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) {
      return
    }
    void api.toggleMaximize()
  })

  backBtn?.addEventListener('click', () => {
    void api.navBack()
  })
  forwardBtn?.addEventListener('click', () => {
    void api.navForward()
  })
  reloadBtn?.addEventListener('click', () => {
    void api.reload()
  })
  pinBtn?.addEventListener('click', () => {
    void api.togglePin().then((alwaysOnTop) => {
      if (pinBtn) {
        pinBtn.classList.toggle('is-active', alwaysOnTop)
        pinBtn.setAttribute('aria-pressed', String(alwaysOnTop))
      }
    })
  })
  externalBtn?.addEventListener('click', () => {
    void api.openExternal()
  })
  minimizeBtn?.addEventListener('click', () => {
    void api.minimize()
  })
  maximizeBtn?.addEventListener('click', () => {
    void api.toggleMaximize().then((maximized) => {
      if (maximizeBtn) {
        maximizeBtn.classList.toggle('is-maximized', maximized)
        const label = maximized ? '復元' : '最大化'
        maximizeBtn.title = label
        maximizeBtn.setAttribute('aria-label', label)
      }
    })
  })
  closeBtn?.addEventListener('click', () => {
    void api.close()
  })

  const unsubscribeCopied = api.onUrlCopied(() => {
    showCopiedToast(toastEl)
  })
  const unsubscribeState = api.onStateChange((state) => {
    applyState(state, controls)
  })
  const unsubscribeSettings = api.onSettingsChanged((settings) => {
    applyTheme(settings.theme)
  })

  window.addEventListener('beforeunload', () => {
    unsubscribeCopied()
    unsubscribeState()
    unsubscribeSettings()
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer)
      toastTimer = null
    }
  })

  try {
    const meta = await api.getMeta()
    if (meta) {
      applyTheme(meta.theme)
      if (titleEl) {
        titleEl.textContent = meta.name
        titleEl.title = meta.name
      }
      document.title = meta.name
      applyState(meta, controls)
    }
  } catch (error) {
    console.error('[topbar] Failed to load app meta:', error)
  }

  if (root) {
    root.dataset.ready = 'true'
  }
}

void init()
