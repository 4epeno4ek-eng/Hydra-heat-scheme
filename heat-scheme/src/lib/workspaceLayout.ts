export interface WorkspaceLayout {
  left: number
  right: number
}

export const LEFT_PANEL_MIN = 220
export const LEFT_PANEL_MAX = 520
export const RIGHT_PANEL_MIN = 300
export const RIGHT_PANEL_MAX = 680
export const CANVAS_MIN = 400
const PANEL_RESIZER_WIDTH = 10
export const PANEL_RESIZERS_TOTAL = PANEL_RESIZER_WIDTH * 2

export function clampPanelWidth(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.round(Math.max(min, Math.min(max, value)))
}

/** Стартовые ширины повторяют прежние адаптивные значения. */
export function defaultWorkspaceLayout(viewportWidth: number): WorkspaceLayout {
  if (viewportWidth <= 1000) return { left: 220, right: 340 }
  if (viewportWidth <= 1280) return { left: 248, right: 340 }
  return { left: 272, right: 382 }
}

/** Не даёт панелям суммарно занять весь холст. */
export function limitWorkspaceLayout(
  layout: WorkspaceLayout,
  workspaceWidth: number,
): WorkspaceLayout {
  let left = clampPanelWidth(layout.left, LEFT_PANEL_MIN, LEFT_PANEL_MAX)
  let right = clampPanelWidth(layout.right, RIGHT_PANEL_MIN, RIGHT_PANEL_MAX)
  const maxPanels = workspaceWidth - PANEL_RESIZERS_TOTAL - CANVAS_MIN

  if (left + right > maxPanels) {
    right = Math.max(RIGHT_PANEL_MIN, Math.min(right, maxPanels - left))
    left = Math.max(LEFT_PANEL_MIN, Math.min(left, maxPanels - right))
  }

  return { left, right }
}

/** Предел для одной панели с учётом уже занятой ширины второй панели. */
export function maxPanelWidth(
  workspaceWidth: number,
  otherPanelWidth: number,
): number {
  return workspaceWidth - PANEL_RESIZERS_TOTAL - CANVAS_MIN - otherPanelWidth
}
