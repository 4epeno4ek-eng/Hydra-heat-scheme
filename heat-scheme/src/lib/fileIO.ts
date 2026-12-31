import { askSaveName } from './saveDialog'

export type SaveOutcome = 'saved' | 'cancelled' | 'downloaded'

export function safeFileName(name: string, fallback = 'файл'): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || fallback
}

/** Убирает хвостовое расширение: «схема.json» + «.json» → «схема». */
export function stripExtension(name: string, extension: string): string {
  const trimmed = name.trim()
  const lower = trimmed.toLowerCase()
  const ext = extension.toLowerCase()
  return lower.endsWith(ext) ? trimmed.slice(0, trimmed.length - extension.length) : trimmed
}

/** Собирает имя файла: чистит запрещённые символы и не дублирует расширение. */
export function withExtension(name: string, extension: string, fallback = 'файл'): string {
  return `${safeFileName(stripExtension(name, extension), fallback)}${extension}`
}

interface SaveFilePickerOptions {
  suggestedName?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}

interface WritableStreamLike {
  write(data: string | Blob): Promise<void>
  close(): Promise<void>
}

interface FileHandleLike {
  createWritable(): Promise<WritableStreamLike>
}

type SaveFilePicker = (options?: SaveFilePickerOptions) => Promise<FileHandleLike>

interface SaveFileOptions {
  fileName: string
  description: string
  mime: string
  extension: string
}

interface SaveTextOptions extends SaveFileOptions {
  text: string
}

/** Выбранное место сохранения, готовое принять данные позже. */
export interface SaveTarget {
  write(data: string | Blob): Promise<SaveOutcome>
}

function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function isAbortError(error: unknown): boolean {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : ''
  return name === 'AbortError'
}

/**
 * Открывает системный диалог сохранения сразу, до подготовки содержимого.
 * Это важно для PDF: браузер разрешает showSaveFilePicker только пока живёт
 * пользовательская активация после нажатия кнопки.
 */
export async function prepareFileSave(
  options: SaveFileOptions,
): Promise<SaveTarget | null> {
  const pickerWindow = window as unknown as { showSaveFilePicker?: SaveFilePicker }

  if (pickerWindow.showSaveFilePicker) {
    try {
      const handle = await pickerWindow.showSaveFilePicker({
        suggestedName: options.fileName,
        types: [
          {
            description: options.description,
            accept: { [options.mime]: [options.extension] },
          },
        ],
      })
      return {
        write: async (data) => {
          const writable = await handle.createWritable()
          await writable.write(data)
          await writable.close()
          return 'saved'
        },
      }
    } catch (error) {
      if (isAbortError(error)) return null
    }
  }

  const name = await askSaveName({
    fileName: options.fileName,
    extension: options.extension,
    description: options.description,
  })
  if (!name) return null

  return {
    write: async (data) => {
      downloadBlob(
        name,
        data instanceof Blob ? data : new Blob([data], { type: options.mime }),
      )
      return 'downloaded'
    },
  }
}

export async function saveTextToFile(options: SaveTextOptions): Promise<SaveOutcome> {
  const target = await prepareFileSave(options)
  return target ? target.write(options.text) : 'cancelled'
}

