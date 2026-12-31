import { useEffect, useRef, useState } from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import {
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  clampPanelWidth,
  defaultWorkspaceLayout,
  limitWorkspaceLayout,
  maxPanelWidth,
} from '../lib/workspaceLayout'
import type { WorkspaceLayout } from '../lib/workspaceLayout'
import { Canvas } from './Canvas'
import { LeftPanel } from './LeftPanel'
import { RightPanel } from './RightPanel'

const LAYOUT_KEY = 'heat-scheme:workspace-layout'
type Side = 'left' | 'right'

interface DragState {
  side: Side
  startX: number
  startLeft: number
  startRight: number
  workspaceWidth: number
}

function readInitialLayout(): WorkspaceLayout {
  const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
  const fallback = defaultWorkspaceLayout(viewportWidth)
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (!raw) return limitWorkspaceLayout(fallback, viewportWidth)
    const stored = JSON.parse(raw) as Partial<WorkspaceLayout>
    if (typeof stored.left !== 'number' || typeof stored.right !== 'number') {
      return limitWorkspaceLayout(fallback, viewportWidth)
    }
    return limitWorkspaceLayout(
      { left: stored.left, right: stored.right },
      viewportWidth,
    )
  } catch {
    return limitWorkspaceLayout(fallback, viewportWidth)
  }
}

export function Workspace() {
  const [layout, setLayout] = useState<WorkspaceLayout>(readInitialLayout)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
      } catch {
        /* размеры просто не сохранятся */
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [layout])

  useEffect(() => {
    const element = workspaceRef.current
    if (!element) return

    const applyLimits = () => {
      const width = element.clientWidth
      setLayout((previous) => {
        const next = limitWorkspaceLayout(previous, width)
        return next.left === previous.left && next.right === previous.right
          ? previous
          : next
      })
    }

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', applyLimits)
      return () => window.removeEventListener('resize', applyLimits)
    }

    const observer = new ResizeObserver(applyLimits)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => document.body.classList.remove('resizing-panels'), [])

  const beginResize = (side: Side, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !workspaceRef.current) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      side,
      startX: event.clientX,
      startLeft: layout.left,
      startRight: layout.right,
      workspaceWidth: workspaceRef.current.clientWidth,
    }
    document.body.classList.add('resizing-panels')
  }

  const continueResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const delta = event.clientX - drag.startX

    if (drag.side === 'left') {
      const maxLeft = Math.max(
        LEFT_PANEL_MIN,
        Math.min(
          LEFT_PANEL_MAX,
          maxPanelWidth(drag.workspaceWidth, drag.startRight),
        ),
      )
      setLayout({
        left: clampPanelWidth(drag.startLeft + delta, LEFT_PANEL_MIN, maxLeft),
        right: drag.startRight,
      })
      return
    }

    const maxRight = Math.max(
      RIGHT_PANEL_MIN,
      Math.min(
        RIGHT_PANEL_MAX,
        maxPanelWidth(drag.workspaceWidth, drag.startLeft),
      ),
    )
    setLayout({
      left: drag.startLeft,
      right: clampPanelWidth(drag.startRight - delta, RIGHT_PANEL_MIN, maxRight),
    })
  }

  const endResize = () => {
    dragRef.current = null
    document.body.classList.remove('resizing-panels')
  }

  const nudge = (side: Side, delta: number) => {
    const width = workspaceRef.current?.clientWidth
    if (!width) return
    setLayout((previous) => {
      if (side === 'left') {
        const maxLeft = Math.max(
          LEFT_PANEL_MIN,
          Math.min(LEFT_PANEL_MAX, maxPanelWidth(width, previous.right)),
        )
        return {
          ...previous,
          left: clampPanelWidth(previous.left + delta, LEFT_PANEL_MIN, maxLeft),
        }
      }
      const maxRight = Math.max(
        RIGHT_PANEL_MIN,
        Math.min(RIGHT_PANEL_MAX, maxPanelWidth(width, previous.left)),
      )
      return {
        ...previous,
        right: clampPanelWidth(previous.right + delta, RIGHT_PANEL_MIN, maxRight),
      }
    })
  }

  const handleKeyDown = (side: Side, event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    // У правой границы стрелка влево расширяет панель.
    nudge(side, (side === 'left' ? direction : -direction) * 16)
  }

  const renderResizer = (side: Side) => {
    const value = side === 'left' ? layout.left : layout.right
    const min = side === 'left' ? LEFT_PANEL_MIN : RIGHT_PANEL_MIN
    const max = side === 'left' ? LEFT_PANEL_MAX : RIGHT_PANEL_MAX
    return (
      <div
        className={`panel-resizer ${side}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={
          side === 'left'
            ? 'Изменить ширину левой панели'
            : 'Изменить ширину правой панели'
        }
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={0}
        title="Потяните влево или вправо, чтобы изменить ширину. Стрелки на клавиатуре — точнее."
        onPointerDown={(event) => beginResize(side, event)}
        onPointerMove={continueResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onLostPointerCapture={endResize}
        onKeyDown={(event) => handleKeyDown(side, event)}
      >
        <span className="panel-resizer-grip" aria-hidden="true" />
      </div>
    )
  }

  const style = {
    '--panel-left-width': `${layout.left}px`,
    '--panel-right-width': `${layout.right}px`,
  } as CSSProperties

  return (
    <div className="workspace" ref={workspaceRef} style={style}>
      <LeftPanel />
      {renderResizer('left')}
      <Canvas />
      {renderResizer('right')}
      <RightPanel />
    </div>
  )
}
