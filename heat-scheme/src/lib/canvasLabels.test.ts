import { describe, expect, it } from 'vitest'
import type { AppEdge, CanvasResultMode, EdgeResult, NetworkResult } from '../types'
import { buildEdgeLabels } from './canvasLabels'

function net(overrides: Partial<NetworkResult> = {}): NetworkResult {
  return {
    network: 'heating',
    q: 100,
    flow: 1.2,
    volumeFlow: 1.23,
    dn: 50,
    outerDiameter: 57,
    wallThickness: 4,
    innerDiameter: 49,
    velocity: 0.8,
    reynolds: 40000,
    frictionFactor: 0.02,
    specificLoss: 9.80665,
    pressureDrop: 12.5,
    manual: false,
    severity: 'ok',
    messages: [],
    ...overrides,
  }
}

function edge(overrides: Partial<AppEdge['data']> = {}): AppEdge {
  return {
    id: 'e1',
    source: 's',
    target: 'c1',
    data: {
      manualDnHeating: null,
      manualDnDHW: null,
      manualDnVentilation: null,
      length: 120,
      ...overrides,
    },
  }
}

function item(overrides: Partial<EdgeResult> = {}): EdgeResult {
  return {
    edgeId: 'e1',
    fromNodeId: 's',
    fromName: 'Источник тепла',
    toNodeId: 'c1',
    toName: 'Дом',
    length: 120,
    networks: [net()],
    severity: 'ok',
    messages: [],
    ...overrides,
  }
}

function labels(mode: CanvasResultMode, options: {
  edge?: AppEdge
  item?: EdgeResult
  visible?: (network: NetworkResult['network']) => boolean
} = {}) {
  return buildEdgeLabels({
    edge: options.edge ?? edge(),
    item: 'item' in options ? options.item : item(),
    mode,
    isNetworkVisible: options.visible ?? (() => true),
    density: 1000,
  })
}

describe('подписи связей на холсте', () => {
  it('«Все» показывает диаметр, длину, расход, скорость, потери и удельные потери', () => {
    const result = labels('full')
    expect(result.lines).toHaveLength(3)
    expect(result.lines[0]).toMatchObject({
      network: 'heating',
      dn: 'DN 50',
      autoDn: true,
      text: '· L 120 м · 1,200 т/ч · v 0,800 м/с',
    })
    expect(result.lines[1].text).toMatch(/^ΔP /)
    expect(result.lines[1].muted).toBe(true)
    expect(result.lines[2].text).toMatch(/^R /)
    expect(result.lines[2].muted).toBe(true)
  })

  it('«Без L» — тот же набор, что «Все», но без длины участка', () => {
    const full = labels('full')
    const noLength = labels('fullNoLength')

    expect(noLength.lines).toHaveLength(full.lines.length)
    expect(noLength.lines[0]).toMatchObject({
      network: 'heating',
      dn: 'DN 50',
      autoDn: true,
      text: '· 1,200 т/ч · v 0,800 м/с',
    })
    expect(noLength.lines[1].text).toBe(full.lines[1].text)
    expect(noLength.lines[2].text).toBe(full.lines[2].text)
    for (const line of noLength.lines) {
      expect(line.text).not.toContain('L ')
    }
  })

  it('«Без L» использует нецелую длину только в других режимах', () => {
    const result = labels('fullNoLength', { item: item({ length: 120.5 }) })
    expect(result.lines[0].text).toBe('· 1,200 т/ч · v 0,800 м/с')
    expect(labels('full', { item: item({ length: 120.5 }) }).lines[0].text).toBe(
      '· L 120,5 м · 1,200 т/ч · v 0,800 м/с',
    )
  })

  it('«DN» оставляет только диаметр', () => {
    const result = labels('dn')
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toMatchObject({ dn: 'DN 50', text: '' })
  })

  it('«DN + L» оставляет диаметр и длину', () => {
    const result = labels('compact')
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toMatchObject({ dn: 'DN 50', text: '· L 120 м' })
  })

  it('ручной диаметр не помечается звёздочкой', () => {
    const result = labels('fullNoLength', {
      item: item({ networks: [net({ manual: true })] }),
    })
    expect(result.lines[0].autoDn).toBe(false)
  })

  it('до расчёта «Без L» пишет только ручной диаметр', () => {
    const result = labels('fullNoLength', {
      item: undefined,
      edge: edge({ manualDnHeating: 80 }),
    })
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toMatchObject({ network: 'heating', text: 'DN 80' })
  })

  it('без результата и без диаметров «Без L» пишет «Без расчёта»', () => {
    const result = labels('fullNoLength', { item: undefined })
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0]).toMatchObject({ text: 'Без расчёта', neutral: true })
  })

  it('скрытые сети не попадают в подписи и не влияют на цвет', () => {
    const result = labels('fullNoLength', {
      item: item({
        networks: [net(), net({ network: 'dhw', dn: 32 })],
        severity: 'warning',
      }),
      visible: (network) => network === 'dhw',
    })
    expect(result.lines).toHaveLength(3)
    expect(result.lines.every((line) => line.network === 'dhw')).toBe(true)
    expect(result.severity).toBe('ok')
  })

  it('не выводит карточку, если для участка скрыты результаты', () => {
    const result = labels('full', { edge: edge({ hideResultsOnCanvas: true }) })
    expect(result.lines).toHaveLength(0)
    expect(result.severity).toBe('ok')
  })

  it('скрытая карточка не отменяет цвет серьёзности связи', () => {
    const result = labels('full', {
      edge: edge({ hideResultsOnCanvas: true }),
      item: item({ severity: 'warning' }),
    })
    expect(result.lines).toHaveLength(0)
    expect(result.severity).toBe('warning')
  })

  it('худшая серьёзность по видимым сетям определяет цвет связи', () => {
    const result = labels('full', {
      item: item({
        networks: [net({ severity: 'ok' }), net({ network: 'dhw', severity: 'error' })],
      }),
    })
    expect(result.severity).toBe('error')
  })
})
