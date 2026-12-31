import { GRAVITY, UNIT_LABELS } from '../constants'
import type { PowerUnit } from '../types'

/** Знаков после запятой для расхода, скорости и потерь давления. */
const FLOW_DIGITS = 3
const VELOCITY_DIGITS = 3
const PRESSURE_DIGITS = 3
/** Тепловые нагрузки во всех таблицах и на карточках. */
export const LOAD_DIGITS = 6

export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function fmtValue(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 6 })
}

/**
 * Число с фиксированным числом знаков и запятой вместо точки — для таблиц
 * CSV и PDF, где разделитель разрядов не нужен. Нечисло даёт пустую строку.
 */
export function fmtFixed(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return ''
  return value.toFixed(digits).replace('.', ',')
}

/** Дата и время расчёта для шапки отчёта: «02.11.2026, 19:35:29». */
export function fmtDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/** Нагрузка без единицы измерения: всегда ровно 6 знаков после запятой. */
export function fmtLoadValue(value: number): string {
  return fmt(value, LOAD_DIGITS)
}

export function fmtPower(value: number, unit: PowerUnit): string {
  return `${fmtLoadValue(value)} ${UNIT_LABELS[unit]}`
}

/** Потери давления (кПа) в напоре, кгс/м². */
export function kpaToKgfM2(kpa: number): number {
  return (kpa * 1000) / GRAVITY
}

/** Расход, т/ч. */
export function fmtFlow(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${fmt(value, FLOW_DIGITS)} т/ч`
}

/** Скорость среды, м/с. */
export function fmtVelocity(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${fmt(value, VELOCITY_DIGITS)} м/с`
}

/** Напор в метрах водяного столба при заданной плотности (по умолчанию 1000 кг/м³). */
export function kpaToWaterColumn(kpa: number, density = 1000): number {
  const safe = density > 0 ? density : 1000
  return (kpa * 1000) / (safe * GRAVITY)
}

/** Только перепад давления: «36,730 кПа». */
export function fmtPressureValue(kpa: number | null | undefined): string {
  if (kpa == null || !Number.isFinite(kpa)) return '—'
  return `${fmt(kpa, PRESSURE_DIGITS)} кПа`
}

/** Только напор для скобок: «3 745,4 кгс/м² · 3,841 м вод. ст.». */
export function fmtPressureHead(kpa: number | null | undefined, density = 1000): string {
  if (kpa == null || !Number.isFinite(kpa)) return '—'
  const head = fmt(kpaToWaterColumn(kpa, density), 3)
  return `${fmt(kpaToKgfM2(kpa), 1)} кгс/м² · ${head} м вод. ст.`
}

/** Удельные потери на трение, кгс/м² на 1 м (на входе — Па/м). */
export function fmtSpecificFriction(paPerMeter: number | null | undefined): string {
  if (paPerMeter == null || !Number.isFinite(paPerMeter)) return '—'
  return `${fmt(paPerMeter / GRAVITY, 3)} кгс/м²·м`
}
