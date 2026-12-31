import { describe, expect, it } from 'vitest'
import { Position } from '@xyflow/react'
import { computePipeGeometry, orthogonalPath } from './pipeGeometry'

const base = {
  sourceX: 190,
  sourceY: 30,
  targetX: 400,
  targetY: 30,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
  routeOffset: { x: 0, y: 0 },
  snapRadius: 0,
}

describe('геометрия связи', () => {
  it('рисует прямую горизонтальную линию без изгиба', () => {
    const geometry = computePipeGeometry(base)

    expect(geometry.points).toEqual([
      { x: 190, y: 30 },
      { x: 400, y: 30 },
    ])
    expect(geometry.path).toBe('M190,30 L400,30')
    expect(geometry.labelAnchor).toEqual({ x: 295, y: 30 })
    expect(geometry.handlePoint).toBeNull()
    expect(geometry.movable).toBe(false)
  })

  it('смещает среднюю полку на заданное значение', () => {
    const geometry = computePipeGeometry({
      ...base,
      targetY: 100,
      routeOffset: { x: 20, y: 0 },
    })

    expect(geometry.points).toEqual([
      { x: 190, y: 30 },
      { x: 315, y: 30 },
      { x: 315, y: 100 },
      { x: 400, y: 100 },
    ])
    expect(geometry.labelAnchor).toEqual({ x: 315, y: 65 })
    expect(geometry.handlePoint).toEqual({ x: 315, y: 65 })
    expect(geometry.movableAxis).toBe('x')
    expect(geometry.movable).toBe(true)
  })

  it('строит угловую трассу для перпендикулярных точек подключения', () => {
    const geometry = computePipeGeometry({
      ...base,
      targetX: 400,
      targetY: 200,
      targetPosition: Position.Top,
    })

    expect(geometry.points).toEqual([
      { x: 190, y: 30 },
      { x: 400, y: 30 },
      { x: 400, y: 200 },
    ])
    expect(geometry.movableAxis).toBeNull()
    expect(geometry.movable).toBe(false)
  })

  it('скругляет углы в SVG-пути', () => {
    expect(
      orthogonalPath(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
        ],
        5,
      ),
    ).toBe('M0,0 L95,0 Q100,0 100,5 L100,100')
  })
})
