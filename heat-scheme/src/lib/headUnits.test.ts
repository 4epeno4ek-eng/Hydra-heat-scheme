import { describe, expect, it } from 'vitest'
import {
  METERS_PER_ATMOSPHERE,
  headFromAtmospheres,
  headInputToMeters,
  headInputValue,
  headToAtmospheres,
} from './headUnits'

describe('единицы напора', () => {
  it('переводит атмосферы в метры водяного столба', () => {
    expect(METERS_PER_ATMOSPHERE).toBe(10.332)
    expect(headFromAtmospheres(1)).toBeCloseTo(10.332, 6)
    expect(headFromAtmospheres(5)).toBeCloseTo(51.66, 6)
  })

  it('переводит метры водяного столба в атмосферы', () => {
    expect(headToAtmospheres(10.332)).toBeCloseTo(1, 6)
    expect(headToAtmospheres(60)).toBeCloseTo(5.8072, 4)
  })

  it('готовит компактное значение для поля и возвращает метры', () => {
    expect(headInputValue(60, 'm')).toBe(60)
    expect(headInputValue(60, 'atm')).toBe(5.807)
    expect(headInputToMeters(5.807, 'atm')).toBeCloseTo(59.9979, 4)
    expect(headInputToMeters(60, 'm')).toBe(60)
  })
})
