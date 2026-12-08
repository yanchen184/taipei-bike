import { useSyncExternalStore } from 'react'
import type { CloudSync } from '../net/cloudSave'

/** 遊戲中雲端存檔上傳失敗時的提示；本機存檔照常寫入 */
export function CloudBanner({ cloud }: { cloud: CloudSync }) {
  const status = useSyncExternalStore(
    (listener) => cloud.subscribe(listener),
    () => cloud.status,
  )
  if (status !== 'error') return null
  return (
    <p role="status" data-testid="cloud-error" className="pointer-events-none absolute right-4 top-4 max-w-[12.5rem] rounded-xl bg-stone-900/75 px-4 py-2 text-sm text-amber-200 backdrop-blur sm:bottom-12 sm:left-1/2 sm:right-auto sm:top-auto sm:max-w-none sm:-translate-x-1/2 sm:rounded-full">
      雲端存檔暫時無法同步，進度先存在這台裝置
    </p>
  )
}
