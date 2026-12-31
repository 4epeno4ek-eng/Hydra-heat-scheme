import { describe, expect, it } from 'vitest'
import {
  fmtDateTime,
  fmtFixed,
  fmtLoadValue,
  fmtPower,
  fmtSpecificFriction,
} from './format'

describe('формат тепловых нагрузок', () => {
  it('всегда выводит ровно 6 знаков после запятой', () => {
    expect(fmtLoadValue(100)).toBe('100,000000')
    expect(fmtLoadValue(0.08598452278589854)).toBe('0,085985')
    expect(fmtLoadValue(0)).toBe('0,000000')
  })

  it('добавляет единицу измерения проекта', () => {
    expect(fmtPower(0.08598452278589854, 'Gcal')).toBe('0,085985 Гкал/ч')
    expect(fmtPower(12, 'kW')).toBe('12,000000 кВт')
  })
})

describe('удельные потери на трение', () => {
  it('переводит Па/м в кгс/м²·м', () => {
    expect(fmtSpecificFriction(9.80665)).toBe('1,000 кгс/м²·м')
    expect(fmtSpecificFriction(98.0665)).toBe('10,000 кгс/м²·м')
  })
})

describe('число для таблиц', () => {
  it('пишет запятую и не добавляет разделитель разрядов', () => {
    expect(fmtFixed(1234.5678, 2)).toBe('1234,57')
    expect(fmtFixed(0, 3)).toBe('0,000')
    expect(fmtFixed(-12.5, 1)).toBe('-12,5')
  })

  it('пустое значение и нечисло дают пустую строку', () => {
    expect(fmtFixed(null)).toBe('')
    expect(fmtFixed(undefined)).toBe('')
    expect(fmtFixed(Number.NaN)).toBe('')
  })
})

describe('дата расчёта', () => {
  it('выводит дату и время с секундами', () => {
    expect(fmtDateTime('2026-11-02T19:35:29+03:00')).toMatch(
      /^02\.11\.2026, \d{2}:35:29$/,
    )
  })

  it('не портит нераспознанную строку', () => {
    expect(fmtDateTime('не дата')).toBe('не дата')
  })
})
