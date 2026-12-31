export interface SaveNameRequest {
  /** Имя файла с расширением — им предзаполняется поле ввода. */
  fileName: string
  /** Расширение, которое добавляется к введённому имени. */
  extension: string
  /** Подпись вида файла, например «Проект гидравлической схемы». */
  description?: string
}

type Listener = (request: SaveNameRequest | null) => void

let current: SaveNameRequest | null = null
let listener: Listener | null = null
let resolveCurrent: ((name: string | null) => void) | null = null

/**
 * Мост между кодом сохранения и окном «Сохранить как».
 *
 * В браузерах без File System Access API (Firefox) показать системное окно
 * выбора папки нельзя, поэтому имя спрашивает само приложение. Окно живёт
 * в React-дереве, а сохранение ждёт ответа через промис.
 */
export function subscribeSaveDialog(next: Listener): () => void {
  listener = next
  next(current)
  return () => {
    if (listener === next) listener = null
  }
}

export function isSaveDialogOpen(): boolean {
  return current !== null
}

export function askSaveName(request: SaveNameRequest): Promise<string | null> {
  // если окно уже открыто, предыдущий запрос считается отменённым
  resolveCurrent?.(null)
  current = request
  return new Promise<string | null>((resolve) => {
    resolveCurrent = resolve
    listener?.(current)
  })
}

export function resolveSaveName(name: string | null): void {
  const resolve = resolveCurrent
  resolveCurrent = null
  current = null
  listener?.(null)
  resolve?.(name)
}
