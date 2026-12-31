import { describe, expect, it } from 'vitest'
import { calculateProject } from './calc'
import { DEFAULT_DHW_MAX_COEFFICIENT, DEFAULT_SETTINGS } from '../constants'
import type {
  AppEdge,
  AppNode,
  EdgeKind,
  EdgeResult,
  NetworkKind,
  NetworkResult,
  Project,
  ProjectSettings,
} from '../types'

function source(id: string, name = 'ЦТП'): AppNode {
  return {
    id,
    type: 'source',
    position: { x: 0, y: 0 },
    data: { kind: 'source', name },
  }
}

function consumer(
  id: string,
  qHeating: number,
  qDHW: number,
  qVentilation = 0,
  kDHW = DEFAULT_DHW_MAX_COEFFICIENT,
  name = id,
): AppNode {
  return {
    id,
    type: 'consumer',
    position: { x: 0, y: 0 },
    data: {
      kind: 'consumer',
      name,
      consumerType: 'residential',
      qHeating,
      qDHW,
      kDHW,
      qVentilation,
    },
  }
}

function edge(
  id: string,
  from: string,
  to: string,
  manualDnHeating: number | null = null,
  length = 10,
  manualDnDHW: number | null = null,
  manualDnVentilation: number | null = null,
  kind: EdgeKind = 'pipe',
): AppEdge {
  return {
    id,
    source: from,
    target: to,
    data: { kind, manualDnHeating, manualDnDHW, manualDnVentilation, length },
  }
}

function project(
  nodes: AppNode[],
  edges: AppEdge[],
  settings: Partial<ProjectSettings> = {},
): Project {
  return {
    version: 1,
    id: 'test',
    name: 'test',
    createdAt: '',
    updatedAt: '',
    settings: { ...DEFAULT_SETTINGS, unit: 'kW', ...settings },
    nodes,
    edges,
  }
}

function net(item: EdgeResult, network: NetworkKind): NetworkResult {
  const found = item.networks.find((row) => row.network === network)
  if (!found) throw new Error(`На участке ${item.edgeId} нет сети ${network}`)
  return found
}

describe('calculateProject', () => {
  it('суммирует нагрузки потребителей по направлению к источнику', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 100, 20), consumer('b', 50, 10)],
        [edge('e1', 's', 'a'), edge('e2', 'a', 'b')],
      ),
    )

    const e1 = result.edges.find((item) => item.edgeId === 'e1')!
    const e2 = result.edges.find((item) => item.edgeId === 'e2')!

    expect(result.errors).toEqual([])
    expect(net(e1, 'heating').q).toBeCloseTo(150)
    expect(net(e1, 'dhw').q).toBeCloseTo(66)
    expect(net(e2, 'heating').q).toBeCloseTo(50)
    expect(net(e2, 'dhw').q).toBeCloseTo(22)
    expect(e1.fromNodeId).toBe('s')
    expect(e1.toNodeId).toBe('a')
    expect(result.totalHeating).toBeCloseTo(150)
    expect(result.totalDHW).toBeCloseTo(30)
    expect(result.totalDHWMax).toBeCloseTo(66)
  })

  it('использует максимальную нагрузку ГВС по коэффициенту k', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 0, 100, 0, 3)],
        [edge('e1', 's', 'a')],
      ),
    )
    const dhw = net(result.edges[0], 'dhw')
    const a = result.consumers.find((item) => item.nodeId === 'a')!

    expect(a.qDHW).toBeCloseTo(100)
    expect(a.qDHWMax).toBeCloseTo(300)
    expect(a.kDHW).toBe(3)
    expect(dhw.q).toBeCloseTo(300)
    expect(dhw.flow).toBeCloseTo((3.6 * 300) / (4.187 * 55), 4)
    expect(result.totalDHWMax).toBeCloseTo(300)
  })

  it('подбирает диаметр так, чтобы скорость не превышала допустимую', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 1200, 300)], [edge('e1', 's', 'a')], {
        maxVelocity: 1.5,
      }),
    )
    const heating = net(result.edges[0], 'heating')

    expect(heating.dn).not.toBeNull()
    expect(heating.velocity).not.toBeNull()
    expect(heating.velocity!).toBeLessThanOrEqual(1.5 + 1e-9)
    expect(result.edges[0].severity).toBe('ok')
  })

  it('учитывает максимальные удельные потери при подборе диаметра', () => {
    const base = calculateProject(
      project(
        [source('s'), consumer('a', 1200, 0)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const limited = calculateProject(
      project(
        [source('s'), consumer('a', 1200, 0)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 5 },
      ),
    )
    const baseHeating = net(base.edges[0], 'heating')
    const limitedHeating = net(limited.edges[0], 'heating')

    expect(limitedHeating.dn!).toBeGreaterThan(baseHeating.dn!)
    expect(limitedHeating.specificLoss / 9.80665).toBeLessThanOrEqual(
      5 + 1e-6,
    )
    expect(limited.edges[0].severity).toBe('ok')
  })

  it('по умолчанию ограничивает скорость 1,2 м/с и R 10 кгс/м²·м', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 300, 0)], [edge('e1', 's', 'a')]),
    )
    const heating = net(result.edges[0], 'heating')

    expect(DEFAULT_SETTINGS.maxVelocity).toBe(1.2)
    expect(DEFAULT_SETTINGS.maxSpecificFriction).toBe(10)
    expect(heating.dn).toBe(80)
    expect(heating.velocity!).toBeLessThanOrEqual(1.2 + 1e-9)
    expect(heating.specificLoss / 9.80665).toBeLessThanOrEqual(10 + 1e-6)
  })

  it('считает скорость и потери давления по длине участка', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 1200, 300)], [edge('e1', 's', 'a', null, 120)]),
    )
    const heating = net(result.edges[0], 'heating')

    expect(heating.velocity).toBeGreaterThan(0)
    expect(result.edges[0].length).toBe(120)
    expect(heating.reynolds).toBeGreaterThan(2300)
    expect(heating.specificLoss).toBeGreaterThan(0)
    expect(heating.pressureDrop).toBeCloseTo(
      heating.specificLoss * 120 * (1 + DEFAULT_SETTINGS.localLossShare),
      6,
    )
  })

  it('использует минимальную скорость из настроек', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 10, 0)],
        [edge('e1', 's', 'a')],
        { minVelocity: 5, maxVelocity: 10 },
      ),
    )
    const heating = net(result.edges[0], 'heating')

    expect(result.edges[0].severity).toBe('warning')
    expect(heating.messages.join(' ')).toContain('ниже 5.00 м/с')
  })

  it('не допускает минимальную скорость выше максимальной', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a')], {
        minVelocity: 2,
        maxVelocity: 1,
      }),
    )

    expect(result.errors.join(' ')).toContain(
      'Минимальная скорость не может быть выше максимальной',
    )
  })

  it('предупреждает о завышенной скорости при ручном диаметре', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 1200, 300)],
        [edge('e1', 's', 'a', 25, 10, 25)],
      ),
    )
    const heating = net(result.edges[0], 'heating')

    expect(heating.dn).toBe(25)
    expect(heating.manual).toBe(true)
    expect(result.edges[0].severity).toBe('warning')
    expect(heating.messages.join(' ')).toContain('выше допустимой')
  })

  it('определяет внутренний диаметр по сортаменту МОЭК', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a', 50)]),
    )
    const heating = net(result.edges[0], 'heating')

    expect(heating.dn).toBe(50)
    expect(heating.outerDiameter).toBe(57)
    expect(heating.wallThickness).toBe(4)
    expect(heating.innerDiameter).toBe(49)
  })

  it('пересчитывает Гкал/ч в кВт', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0.1, 0)], [edge('e1', 's', 'a')], {
        unit: 'Gcal',
      }),
    )
    const heating = net(result.edges[0], 'heating')

    expect(heating.q).toBeCloseTo(116.3)
    expect(heating.flow).toBeCloseTo((3.6 * 116.3) / (4.187 * 25), 4)
  })

  it('считает только ЦО, если задана лишь нагрузка отопления', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 300, 0)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const item = result.edges[0]

    expect(item.networks).toHaveLength(1)
    expect(item.networks[0].network).toBe('heating')
    expect(item.networks[0].dn).toBe(65)
    expect(result.networks).toEqual(['heating'])
  })

  it('считает только ГВС, если задана лишь нагрузка ГВС', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 0, 300, 0, 1)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const item = result.edges[0]

    expect(item.networks).toHaveLength(1)
    expect(item.networks[0].network).toBe('dhw')
    expect(item.networks[0].dn).toBe(32)
    expect(result.networks).toEqual(['dhw'])
  })

  it('считает только вентиляцию, если задана лишь её нагрузка', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0, 0, 300)], [edge('e1', 's', 'a')]),
    )
    const item = result.edges[0]

    expect(item.networks).toHaveLength(1)
    expect(item.networks[0].network).toBe('ventilation')
    expect(result.networks).toEqual(['ventilation'])
    expect(result.totalVentilation).toBeCloseTo(300)
  })

  it('считает все три сети с отдельными диаметрами', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 300, 100, 300)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const item = result.edges[0]

    expect(item.networks.map((row) => row.network)).toEqual([
      'heating',
      'dhw',
      'ventilation',
    ])
    expect(net(item, 'heating').dn).toBe(65)
    expect(net(item, 'dhw').dn).toBe(32)
    expect(net(item, 'ventilation').dn).toBe(65)
    expect(result.networks).toEqual(['heating', 'dhw', 'ventilation'])
  })

  it('считает обе сети с разными диаметрами при двух нагрузках', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 300, 100)],
        [edge('e1', 's', 'a')],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const item = result.edges[0]

    expect(item.networks.map((row) => row.network)).toEqual(['heating', 'dhw'])
    expect(net(item, 'heating').dn).toBe(65)
    expect(net(item, 'dhw').dn).toBe(32)
    expect(net(item, 'heating').dn).not.toBe(net(item, 'dhw').dn)
    expect(result.networks).toEqual(['heating', 'dhw'])
  })

  it('задаёт ручной диаметр независимо для каждой сети', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 300, 300, 300)],
        [edge('e1', 's', 'a', 50, 10, null, 40)],
        { maxVelocity: 1.5, maxSpecificFriction: 0 },
      ),
    )
    const item = result.edges[0]

    expect(net(item, 'heating').dn).toBe(50)
    expect(net(item, 'heating').manual).toBe(true)
    expect(net(item, 'dhw').dn).toBe(65)
    expect(net(item, 'dhw').manual).toBe(false)
    expect(net(item, 'ventilation').dn).toBe(40)
    expect(net(item, 'ventilation').manual).toBe(true)
  })

  it('считает расход ГВС по своему температурному перепаду', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0, 100, 0, 1)], [edge('e1', 's', 'a')], {
        tDHWSupply: 65,
        tDHWCold: 5,
      }),
    )
    const dhw = net(result.edges[0], 'dhw')

    expect(dhw.flow).toBeCloseTo((3.6 * 100) / (4.187 * 60), 4)
  })

  it('считает расход вентиляции по своему температурному перепаду', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0, 0, 100)], [edge('e1', 's', 'a')], {
        tVentSupply: 80,
        tVentReturn: 60,
      }),
    )
    const ventilation = net(result.edges[0], 'ventilation')

    expect(ventilation.flow).toBeCloseTo((3.6 * 100) / (4.187 * 20), 4)
  })

  it('не учитывает комментарии в расчёте', () => {
    const comment: AppNode = {
      id: 'note',
      type: 'comment',
      position: { x: 20, y: 20 },
      data: { kind: 'comment', text: 'Проверить трассу' },
    }
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 100, 0), comment],
        [edge('e1', 's', 'a')],
      ),
    )

    expect(result.errors).toEqual([])
    expect(result.edges.map((item) => item.edgeId)).toEqual(['e1'])
  })

  it('находит замкнутый контур', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 100, 0), consumer('b', 100, 0)],
        [edge('e1', 's', 'a'), edge('e2', 'a', 'b'), edge('e3', 'b', 's')],
      ),
    )
    expect(result.errors.join(' ')).toContain('замкнутый контур')
    expect(result.edges.some((item) => item.severity === 'error')).toBe(true)
  })

  it('не учитывает иллюстративные связи в гидравлике', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 100, 0), consumer('b', 50, 0)],
        [
          edge('e1', 's', 'a', null, 120),
          edge('e2', 'a', 'b', null, 80),
          edge('e3', 'b', 's', null, 60, null, null, 'illustration'),
        ],
      ),
    )

    expect(result.errors.join(' ')).not.toContain('замкнутый контур')
    expect(result.edges.map((item) => item.edgeId)).toEqual(['e1', 'e2'])
  })

  it('отмечает потребителя без связи с источником', () => {
    const result = calculateProject(project([source('s'), consumer('a', 100, 10)], []))
    const a = result.consumers.find((item) => item.nodeId === 'a')!

    expect(a.connected).toBe(false)
    expect(result.errors.join(' ')).toContain('без источника')
    expect(result.warnings.join(' ')).toContain('не подключён')
  })

  it('не допускает несколько источников в одной сети', () => {
    const result = calculateProject(
      project(
        [source('s1'), source('s2'), consumer('a', 100, 0)],
        [edge('e1', 's1', 'a'), edge('e2', 's2', 'a')],
      ),
    )
    expect(result.errors.join(' ')).toContain('несколько источников')
  })

  it('возвращает ошибку при некорректном температурном графике', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a')], {
        tSupply: 70,
        tReturn: 95,
      }),
    )
    expect(result.edges).toEqual([])
    expect(result.errors.join(' ')).toMatch(/температурный график/i)
  })

  it('возвращает ошибку при некорректном графике вентиляции', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0, 0, 100)], [edge('e1', 's', 'a')], {
        tVentSupply: 60,
        tVentReturn: 80,
      }),
    )
    expect(result.edges).toEqual([])
    expect(result.errors.join(' ')).toMatch(/вентиляции/i)
  })

  it('не требует графика ГВС, если нагрузка ГВС отсутствует', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a')], {
        tDHWSupply: 40,
        tDHWCold: 60,
      }),
    )
    expect(result.errors).toEqual([])
    expect(result.edges[0].networks).toHaveLength(1)
  })

  it('помечает нулевой расход', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 0, 0)], [edge('e1', 's', 'a')]),
    )
    expect(result.edges[0].networks).toEqual([])
    expect(result.edges[0].severity).toBe('warning')
    expect(result.edges[0].messages.join(' ')).toContain('Нулевой расход')
  })

  it.each([
    ['отопления', consumer('a', -100, 0)],
    ['ГВС', consumer('a', 0, -10)],
    ['вентиляции', consumer('a', 0, 0, -10)],
  ])('отклоняет отрицательную нагрузку %s до расчёта', (label, node) => {
    const result = calculateProject(project([source('s'), node], [edge('e1', 's', 'a')]))

    expect(result.edges).toEqual([])
    expect(result.consumers).toEqual([])
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('Потребитель «a»')
    expect(result.errors[0]).toContain(`нагрузка ${label} не может быть отрицательной`)
  })

  it('не суммирует отрицательную нагрузку с нагрузками других потребителей', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', -100, 0), consumer('b', 200, 0)],
        [edge('e1', 's', 'a'), edge('e2', 'a', 'b')],
      ),
    )

    expect(result.edges).toEqual([])
    expect(result.totalHeating).toBe(0)
    expect(result.errors.join(' ')).toContain('Потребитель «a»')
  })

  it('предупреждает о нехватке напора у потребителя в метрах и кПа', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 300, 0)], [edge('e1', 's', 'a', null, 2000)]),
    )

    const end = result.piezometry[0].points.at(-1)!
    expect(end.available).toBeLessThan(0)
    expect(result.errors).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('Недостаточный напор у потребителя «a» (ЦО)')
    expect(result.warnings[0]).toContain('не хватает 18,15 м')
    expect(result.warnings[0]).toContain('кПа')
  })

  it('не сообщает о нехватке напора в сети, которую потребитель не использует', () => {
    const junction: AppNode = {
      id: 'j',
      type: 'junction',
      position: { x: 0, y: 0 },
      data: { kind: 'junction', name: 'Узел' },
    }
    const result = calculateProject(
      project(
        [source('s'), junction, consumer('a', 300, 0), consumer('b', 0, 100)],
        [
          edge('e1', 's', 'j', null, 2000),
          edge('e2', 'j', 'a', null, 10),
          edge('e3', 'j', 'b', null, 10),
        ],
      ),
    )

    expect(result.warnings.some((message) => message.includes('«a» (ЦО)'))).toBe(true)
    expect(result.warnings.some((message) => message.includes('«b» (ЦО)'))).toBe(false)
  })

  it('строит пьезометрическую магистраль от источника до потребителя', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a', null, 200)]),
    )

    expect(result.piezometry).toHaveLength(1)
    const series = result.piezometry[0]
    expect(series.consumerName).toBe('a')
    expect(series.points).toHaveLength(2)

    const [start, end] = series.points
    expect(start.distance).toBe(0)
    expect(start.headSupply).toBeCloseTo(60)
    expect(start.headReturn).toBeCloseTo(40)
    expect(start.available).toBeCloseTo(20)

    expect(end.distance).toBeCloseTo(200)
    expect(end.sectionLoss).toBeCloseTo(net(result.edges[0], 'heating').pressureDrop / 1000)
    expect(end.headSupply).toBeLessThan(start.headSupply)
    expect(end.headReturn).toBeGreaterThan(start.headReturn)
    expect(end.available).toBeLessThan(start.available)
    expect(end.available).toBeCloseTo(end.headSupply - end.headReturn)
  })

  it('учитывает напоры на источнике из настроек', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 0)], [edge('e1', 's', 'a')], {
        headSupply: 70,
        headReturn: 30,
      }),
    )

    const [start] = result.piezometry[0].points
    expect(start.headSupply).toBeCloseTo(70)
    expect(start.headReturn).toBeCloseTo(30)
    expect(start.available).toBeCloseTo(40)
  })

  it('складывает длины участков по пути до потребителя', () => {
    const junction: AppNode = {
      id: 'j',
      type: 'junction',
      position: { x: 0, y: 0 },
      data: { kind: 'junction', name: 'Узел' },
    }
    const result = calculateProject(
      project(
        [source('s'), junction, consumer('a', 100, 0)],
        [edge('e1', 's', 'j', null, 120), edge('e2', 'j', 'a', null, 80)],
      ),
    )

    const points = result.piezometry[0].points
    expect(points.map((point) => point.name)).toEqual(['ЦТП', 'Узел', 'a'])
    expect(points[2].distance).toBeCloseTo(200)
  })

  it('строит магистрали для всех сетей с нагрузками', () => {
    const result = calculateProject(
      project(
        [source('s'), consumer('a', 100, 50, 60)],
        [edge('e1', 's', 'a', null, 150)],
      ),
    )

    expect(result.piezometry.map((item) => item.network)).toEqual([
      'heating',
      'dhw',
      'ventilation',
    ])

    const dhw = result.piezometry.find((item) => item.network === 'dhw')!
    expect(dhw.points[1].distance).toBeCloseTo(150)
    expect(dhw.points[1].sectionLoss).toBeCloseTo(
      net(result.edges[0], 'dhw').pressureDrop / 1000,
    )

    const vent = result.piezometry.find((item) => item.network === 'ventilation')!
    expect(vent.points[1].sectionLoss).toBeCloseTo(
      net(result.edges[0], 'ventilation').pressureDrop / 1000,
    )
    expect(vent.points[1].totalLoss).toBeCloseTo(
      net(result.edges[0], 'ventilation').pressureDrop / 1000,
    )
  })

  it('берёт отдельные напоры на источнике для каждой сети', () => {
    const result = calculateProject(
      project([source('s'), consumer('a', 100, 50, 60)], [edge('e1', 's', 'a')], {
        headSupply: 70,
        headReturn: 30,
        headSupplyDHW: 55,
        headReturnDHW: 35,
        headSupplyVent: 45,
        headReturnVent: 25,
      }),
    )

    const byNetwork = new Map(result.piezometry.map((item) => [item.network, item]))
    expect(byNetwork.get('heating')!.points[0].available).toBeCloseTo(40)
    expect(byNetwork.get('dhw')!.points[0].headSupply).toBeCloseTo(55)
    expect(byNetwork.get('dhw')!.points[0].available).toBeCloseTo(20)
    expect(byNetwork.get('ventilation')!.points[0].headSupply).toBeCloseTo(45)
    expect(byNetwork.get('ventilation')!.points[0].available).toBeCloseTo(20)
  })
})
