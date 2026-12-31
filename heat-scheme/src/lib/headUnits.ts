import type { HeadInputUnit } from '../types'

/** Метров водяного столба в одной физической атмосфере (по заданию пользователя). */
export const METERS_PER_ATMOSPHERE = 10.332

export const HEAD_UNIT_LABELS: Record<HeadInputUnit, string> = {
  m: 'м вод. ст.',
  atm: 'атм',
}

/** Напор из метров водяного столба в атмосферы. */
export function headToAtmospheres(headMeters: number): number {
  return headMeters / METERS_PER_ATMOSPHERE
}

/** Напор из атмосфер в метры водяного столба. */
export function headFromAtmospheres(headAtmospheres: number): number {
  return headAtmospheres * METERS_PER_ATMOSPHERE
}

/** Компактное значение для поля ввода без длинной дроби. */
export function headInputValue(headMeters: number, unit: HeadInputUnit): number {
  const value = unit === 'atm' ? headToAtmospheres(headMeters) : headMeters
  return Math.round(value * 1000) / 1000
}

/** Переводит введённое в поле значение обратно в метры водяного столба. */
export function headInputToMeters(value: number, unit: HeadInputUnit): number {
  return unit === 'atm' ? headFromAtmospheres(value) : value
}
