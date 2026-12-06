import { initializeApp, type FirebaseOptions } from 'firebase/app'
import {
  connectAuthEmulator,
  inMemoryPersistence,
  type Auth,
  initializeAuth,
  signInAnonymously,
  signInWithCustomToken,
  signOut,
} from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import type { RoomLink } from '../game/online'
import { AUTH_EMULATOR_URL, DATABASE_EMULATOR, EMULATOR_DATABASE_URL, EMULATOR_PROJECT_ID, FUNCTIONS_EMULATOR } from './emulator'
import { createRoomRepository, type RoomRepository } from './rooms'

const useEmulator = import.meta.env.VITE_USE_EMULATOR === 'true'

function readConfig(): FirebaseOptions {
  if (useEmulator) return { projectId: EMULATOR_PROJECT_ID, apiKey: 'demo-api-key', databaseURL: EMULATOR_DATABASE_URL }
  const env = import.meta.env
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  }
  const missing = Object.entries(config)
    .filter(([, value]) => !value)
    .map(([key]) => key)
  if (missing.length > 0) throw new Error(`Firebase 設定缺少：${missing.join(', ')}（請設定 VITE_FIREBASE_* 環境變數）`)
  return config
}

interface Services {
  auth: Auth
  functions: Functions
  rooms: RoomRepository
}

let services: Services | null = null

/** 登入狀態只存在記憶體，每個分頁是一位獨立的玩家；重新整理後要再登入 */
function getServices(): Services {
  if (services) return services
  const app = initializeApp(readConfig())
  const auth = initializeAuth(app, { persistence: inMemoryPersistence })
  const db = getDatabase(app)
  const functions = getFunctions(app)
  if (useEmulator) {
    connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true })
    connectDatabaseEmulator(db, DATABASE_EMULATOR.host, DATABASE_EMULATOR.port)
    connectFunctionsEmulator(functions, FUNCTIONS_EMULATOR.host, FUNCTIONS_EMULATOR.port)
  }
  services = { auth, functions, rooms: createRoomRepository(db) }
  return services
}

export interface Account {
  uid: string
  name: string | null
}

/** 用遊戲王大廳票證換成 lobby-<帳號 id> 身分登入 */
export async function signInWithLobbyTicket(ticket: string): Promise<Account> {
  const { auth, functions } = getServices()
  const login = httpsCallable<{ ticket: string }, { token: string; uid: string }>(functions, 'lobbyLogin')
  const { data } = await login({ ticket })
  const { user } = await signInWithCustomToken(auth, data.token)
  return { uid: user.uid, name: user.displayName }
}

/** 登出後下次連線會是新的匿名玩家 */
export async function signOutUser(): Promise<void> {
  await signOut(getServices().auth)
}

/** code 為 null 時建立新房間，否則加入該房間 */
export async function openRoom(name: string, code: string | null): Promise<RoomLink> {
  const { auth, rooms } = getServices()
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user
  return code === null ? rooms.createRoom(user.uid, name) : rooms.joinRoom(code, user.uid, name)
}
