import { deserializeSave, serializeSave } from '../core/save-data'
import type { SaveData } from '../core/save-data'

const SAVE_KEY = 'witch-xiii.exploration'

export function createLocalSave() {
  return {
    read(): SaveData | null {
      try {
        return deserializeSave(window.localStorage.getItem(SAVE_KEY))
      } catch {
        return null
      }
    },
    write(save: SaveData): boolean {
      try {
        window.localStorage.setItem(SAVE_KEY, serializeSave(save))
        return true
      } catch {
        return false
      }
    },
    clear(): boolean {
      try {
        window.localStorage.removeItem(SAVE_KEY)
        return true
      } catch {
        return false
      }
    },
  }
}
