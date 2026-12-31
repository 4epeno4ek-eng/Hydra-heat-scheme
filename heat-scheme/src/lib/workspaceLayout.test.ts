import { describe, expect, it } from 'vitest'
import {
  CANVAS_MIN,
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  PANEL_RESIZERS_TOTAL,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  clampPanelWidth,
  defaultWorkspaceLayout,
  limitWorkspaceLayout,
  maxPanelWidth,
} from './workspaceLayout'

describe('раскладка панелей', () => {
  it('ограничивает ширину панели разумными пределами', () => {
    expect(clampPanelWidth(100, LEFT_PANEL_MIN, LEFT_PANEL_MAX)).toBe(
      LEFT_PANEL_MIN,
    )
    expect(clampPanelWidth(999, LEFT_PANEL_MIN, LEFT_PANEL_MAX)).toBe(
      LEFT_PANEL_MAX,
    )
    expect(clampPanelWidth(320, LEFT_PANEL_MIN, LEFT_PANEL_MAX)).toBe(320)
  })

  it('рассчитывает предел панели с учётом второй панели и холста', () => {
    const limit = maxPanelWidth(1366, 382)

    expect(limit).toBe(1366 - PANEL_RESIZERS_TOTAL - CANVAS_MIN - 382)
    expect(limit).toBeGreaterThanOrEqual(LEFT_PANEL_MAX)
  })

  it('не даёт панелям занять минимальную ширину холста', () => {
    const layout = limitWorkspaceLayout({ left: 900, right: 900 }, 1600)

    expect(layout).toEqual({ left: 520, right: 660 })
    expect(layout.right).toBeLessThanOrEqual(RIGHT_PANEL_MAX)
    expect(layout.left + layout.right + PANEL_RESIZERS_TOTAL).toBe(
      1600 - CANVAS_MIN,
    )
  })

  it('уменьшает панели при сужении окна', () => {
    const layout = limitWorkspaceLayout({ left: 520, right: 680 }, 1000)

    expect(layout).toEqual({ left: 280, right: 300 })
    expect(layout.left).toBeGreaterThanOrEqual(LEFT_PANEL_MIN)
    expect(layout.right).toBeGreaterThanOrEqual(RIGHT_PANEL_MIN)
  })

  it('сохраняет прежние адаптивные стартовые ширины', () => {
    expect(defaultWorkspaceLayout(1600)).toEqual({ left: 272, right: 382 })
    expect(defaultWorkspaceLayout(1200)).toEqual({ left: 248, right: 340 })
    expect(defaultWorkspaceLayout(900)).toEqual({ left: 220, right: 340 })
  })
})
