import type { NoirApi } from '../shared/types'

declare global {
  interface Window {
    readonly noirApi: NoirApi
  }
}

export {}
