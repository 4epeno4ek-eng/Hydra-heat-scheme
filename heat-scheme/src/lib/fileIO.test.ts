import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  prepareFileSave,
  safeFileName,
  stripExtension,
  withExtension,
} from './fileIO'

describe('safeFileName', () => {
  it('заменяет запрещённые в Windows символы', () => {
    expect(safeFileName('схема/дом:1')).toBe('схема_дом_1')
  })

  it('подставляет запасное имя для пустой строки', () => {
    expect(safeFileName('   ')).toBe('файл')
  })
})

describe('stripExtension', () => {
  it('убирает совпадающее расширение', () => {
    expect(stripExtension('схема.json', '.json')).toBe('схема')
  })

  it('не трогает другое расширение', () => {
    expect(stripExtension('схема.csv', '.json')).toBe('схема.csv')
  })

  it('сравнивает без учёта регистра', () => {
    expect(stripExtension('СХЕМА.JSON', '.json')).toBe('СХЕМА')
  })

  it('обрезает пробелы по краям', () => {
    expect(stripExtension('  схема.json  ', '.json')).toBe('схема')
  })
})

describe('withExtension', () => {
  it('добавляет расширение', () => {
    expect(withExtension('схема', '.json')).toBe('схема.json')
  })

  it('не дублирует уже введённое расширение', () => {
    expect(withExtension('схема.json', '.json')).toBe('схема.json')
  })

  it('чистит запрещённые символы', () => {
    expect(withExtension('a/b:c', '.csv')).toBe('a_b_c.csv')
  })

  it('возвращает запасное имя для пустого ввода', () => {
    expect(withExtension('   ', '.json')).toBe('файл.json')
  })

  it('не оставляет файл без имени, если ввели только расширение', () => {
    expect(withExtension('.json', '.json')).toBe('файл.json')
  })

  it('сохраняет пробелы внутри имени', () => {
    expect(withExtension('Тепловая схема', '.json')).toBe('Тепловая схема.json')
  })
})

const saveOptions = {
  fileName: 'схема.pdf',
  description: 'Схема и результаты расчёта (PDF)',
  mime: 'application/pdf',
  extension: '.pdf',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('prepareFileSave', () => {
  it('сначала выбирает место, а данные записывает позже', async () => {
    const writes: (string | Blob)[] = []
    let closed = false
    const showSaveFilePicker = vi.fn(async () => ({
      createWritable: async () => ({
        write: async (data: string | Blob) => {
          writes.push(data)
        },
        close: async () => {
          closed = true
        },
      }),
    }))
    vi.stubGlobal('window', { showSaveFilePicker })

    const target = await prepareFileSave(saveOptions)

    expect(showSaveFilePicker).toHaveBeenCalledOnce()
    expect(target).not.toBeNull()
    expect(closed).toBe(false)

    await target!.write('готовый pdf')

    expect(writes).toEqual(['готовый pdf'])
    expect(closed).toBe(true)
  })

  it('возвращает null, если выбор файла отменён', async () => {
    vi.stubGlobal('window', {
      showSaveFilePicker: async () => {
        throw Object.assign(new Error('cancelled'), { name: 'AbortError' })
      },
    })

    expect(await prepareFileSave(saveOptions)).toBeNull()
  })
})
