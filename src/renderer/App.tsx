import { useEffect, useState } from 'react'

export function App() {
  const [version, setVersion] = useState<string>('')

  useEffect(() => {
    void window.noirApi.getAppVersion().then(setVersion)
  }, [])

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--noir-bg)',
        color: 'var(--noir-text)'
      }}
    >
      <header
        style={{
          height: 'var(--noir-topbar-height)',
          background: 'var(--noir-surface)',
          borderBottom: '1px solid var(--noir-border)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 12px',
          fontSize: '12px',
          color: 'var(--noir-text-muted)',
          WebkitAppRegion: 'drag'
        }}
      >
        <span>NoirWebApp</span>
      </header>
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}
      >
        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 500, letterSpacing: '0.04em' }}>
          NoirWebApp
        </h1>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--noir-text-muted)' }}>
          {version ? `v${version} · Ready` : 'Ready'}
        </p>
      </main>
    </div>
  )
}
