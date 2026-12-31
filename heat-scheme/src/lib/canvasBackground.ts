const MAX_INPUT_BYTES = 25 * 1024 * 1024
const MAX_DATA_URL_LENGTH = 1_800_000
const INITIAL_MAX_SIDE = 2400
const JPEG_QUALITY = 0.82
/** Предел ожидания декодирования картинки, мс. */
const IMAGE_LOAD_TIMEOUT_MS = 20_000

export const MIN_BACKGROUND_SCALE = 100
export const MAX_BACKGROUND_SCALE = 1000
export const DEFAULT_BACKGROUND_SCALE = 100

/** Приводит масштаб подложки к диапазону 100…1000 %. */
export function normalizeBackgroundScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_BACKGROUND_SCALE
  }
  return Math.round(
    Math.min(MAX_BACKGROUND_SCALE, Math.max(MIN_BACKGROUND_SCALE, value)),
  )
}

export const MIN_BACKGROUND_TRANSPARENCY = 0
export const MAX_BACKGROUND_TRANSPARENCY = 100
export const DEFAULT_BACKGROUND_TRANSPARENCY = 50

/**
 * Прозрачность подложки в процентах: 0 — непрозрачная, 100 — полностью
 * прозрачная. В CSS это opacity = 1 − прозрачность / 100.
 */
export function normalizeBackgroundTransparency(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_BACKGROUND_TRANSPARENCY
  }
  return Math.round(
    Math.min(
      MAX_BACKGROUND_TRANSPARENCY,
      Math.max(MIN_BACKGROUND_TRANSPARENCY, value),
    ),
  )
}

export interface CanvasBounds {
  x: number
  y: number
  width: number
  height: number
}

export const EMPTY_BACKDROP_FRAME: CanvasBounds = {
  x: -600,
  y: -400,
  width: 2400,
  height: 1600,
}

/**
 * Рамка подложки в координатах схемы: картинка растягивается на область
 * узлов с запасом и дальше масштабируется вместе с видом холста.
 */
export function backdropFrameForBounds(bounds: CanvasBounds | null): CanvasBounds {
  if (
    !bounds ||
    !(bounds.width > 0) ||
    !(bounds.height > 0) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height)
  ) {
    return { ...EMPTY_BACKDROP_FRAME }
  }
  const padding = Math.max(160, Math.min(600, Math.max(bounds.width, bounds.height) * 0.12))
  return {
    x: bounds.x - padding,
    y: bounds.y - padding,
    width: bounds.width + padding * 2,
    height: bounds.height + padding * 2,
  }
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    // Страховка от «зависшей» картинки: без таймаута подготовка подложки
    // не завершалась бы никогда, а вместе с ней оставалась заблокированной
    // кнопка «Сохранить».
    const timer = window.setTimeout(() => {
      reject(new Error('Не удалось прочитать изображение'))
    }, IMAGE_LOAD_TIMEOUT_MS)
    const done = (action: () => void) => {
      window.clearTimeout(timer)
      action()
    }
    image.onload = () => done(() => resolve(image))
    image.onerror = () =>
      done(() => reject(new Error('Не удалось прочитать изображение')))
    image.src = source
  })
}

/**
 * Готовит выбранную картинку для хранения в проекте: уменьшает сторону,
 * переводит в JPEG и держит data URL в разумных пределах, чтобы файл схемы
 * оставался лёгким и холст не тормозил.
 */
export async function prepareCanvasBackground(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Выберите изображение PNG, JPEG, WebP, GIF или BMP')
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Файл слишком большой — выберите изображение до 25 МБ')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImage(objectUrl)
    if (image.naturalWidth < 1 || image.naturalHeight < 1) {
      throw new Error('У изображения нулевой размер')
    }
    let maxSide = INITIAL_MAX_SIDE

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
      const width = Math.max(1, Math.round(image.naturalWidth * scale))
      const height = Math.max(1, Math.round(image.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Браузер не смог подготовить изображение')

      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.drawImage(image, 0, 0, width, height)
      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
      if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl
      maxSide = Math.round(maxSide * 0.72)
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }

  throw new Error('Не удалось уменьшить изображение — выберите картинку меньшего размера')
}
