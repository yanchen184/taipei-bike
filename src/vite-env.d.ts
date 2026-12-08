/// <reference types="vite/client" />
/// <reference types="@react-three/fiber" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_FIREBASE_DATABASE_URL?: string
  readonly VITE_USE_EMULATOR?: string
  readonly VITE_LOBBY_ORIGIN?: string
  readonly VITE_SAVE_API_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
