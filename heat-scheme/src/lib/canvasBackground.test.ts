import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BACKGROUND_SCALE,
  DEFAULT_BACKGROUND_TRANSPARENCY,
  EMPTY_BACKDROP_FRAME,
  MAX_BACKGROUND_SCALE,
  MAX_BACKGROUND_TRANSPARENCY,
  MIN_BACKGROUND_SCALE,
  MIN_BACKGROUND_TRANSPARENCY,
  backdropFrameForBounds,
  normalizeBackgroundScale,
  normalizeBackgroundTransparency,
} from './canvasBackground'

describe('рамка фоновой подложки', () => {
  it('добавляет поля вокруг области схемы', () => {
    expect(backdropFrameForBounds({ x: 100, y: 50, width: 600, height: 400 })).toEqual({
      x: -60,
      y: -110,
      width: 920,
      height: 720,
    })
  })

  it('ограничивает поля для крупной схемы', () => {
    expect(backdropFrameForBounds({ x: 0, y: 0, width: 5000, height: 3000 })).toEqual({
      x: -600,
      y: -600,
      width: 6200,
      height: 4200,
    })
  })

  it('использует запасную рамку для пустой схемы', () => {
    expect(backdropFrameForBounds(null)).toEqual(EMPTY_BACKDROP_FRAME)
    expect(backdropFrameForBounds({ x: 0, y: 0, width: 0, height: 0 })).toEqual(
      EMPTY_BACKDROP_FRAME,
    )
  })
})

describe('масштаб фоновой подложки', () => {
  it('ограничивает значение диапазоном 100…1000 %', () => {
    expect(normalizeBackgroundScale(350)).toBe(350)
    expect(normalizeBackgroundScale(50)).toBe(MIN_BACKGROUND_SCALE)
    expect(normalizeBackgroundScale(5000)).toBe(MAX_BACKGROUND_SCALE)
    expect(normalizeBackgroundScale(Number.NaN)).toBe(DEFAULT_BACKGROUND_SCALE)
    expect(normalizeBackgroundScale(undefined)).toBe(DEFAULT_BACKGROUND_SCALE)
  })
})

describe('прозрачность фоновой подложки', () => {
  it('ограничивает значение диапазоном 0…100 %', () => {
    expect(normalizeBackgroundTransparency(35)).toBe(35)
    expect(normalizeBackgroundTransparency(-10)).toBe(
      MIN_BACKGROUND_TRANSPARENCY,
    )
    expect(normalizeBackgroundTransparency(150)).toBe(
      MAX_BACKGROUND_TRANSPARENCY,
    )
    expect(normalizeBackgroundTransparency(Number.NaN)).toBe(
      DEFAULT_BACKGROUND_TRANSPARENCY,
    )
    expect(normalizeBackgroundTransparency(undefined)).toBe(
      DEFAULT_BACKGROUND_TRANSPARENCY,
    )
  })
})
