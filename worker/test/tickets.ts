/** 測試用：產生大廳簽章金鑰並簽發 ES256 票證 */
export const ISSUER = 'http://lobby.test'

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
const b64json = (value: unknown) => b64(new TextEncoder().encode(JSON.stringify(value)))

export async function createSigner(kid = 'test-key') {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const exported = await crypto.subtle.exportKey('jwk', publicKey)
  const jwk = { kty: exported.kty!, crv: exported.crv!, x: exported.x!, y: exported.y!, kid, alg: 'ES256', use: 'sig' }
  const sign = async (payload: Record<string, unknown>, header: Record<string, unknown> = {}) => {
    const body = `${b64json({ alg: 'ES256', typ: 'JWT', kid, ...header })}.${b64json(payload)}`
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(body))
    return `${body}.${b64(new Uint8Array(signature))}`
  }
  return { jwk, sign }
}

export const nowSeconds = () => Math.floor(Date.now() / 1000)

export const claims = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  iss: ISSUER,
  sub: 'user-a',
  aud: 'taipei-bike',
  name: '阿明',
  iat: nowSeconds(),
  exp: nowSeconds() + 300,
  jti: crypto.randomUUID(),
  ...overrides,
})

/** 記憶體版 Durable Object storage */
export function memoryStorage() {
  const map = new Map<string, unknown>()
  let puts = 0
  return {
    map,
    puts: () => puts,
    get: async <T,>(key: string) => structuredClone(map.get(key)) as T | undefined,
    put: async <T,>(key: string, value: T) => {
      puts += 1
      map.set(key, structuredClone(value))
    },
  }
}
