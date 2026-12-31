import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import type { CalcResult, Project } from '../types'
import { buildReportSections } from './reportSections'
import { buildResultsCsv } from './resultsExport'

const project: Project = {
  version: 1,
  id: 'p1',
  name: 'Тест',
  createdAt: '2026-10-23T10:00:00.000Z',
  updatedAt: '2026-10-23T10:00:00.000Z',
  settings: { ...DEFAULT_SETTINGS },
  nodes: [],
  edges: [],
}

const result: CalcResult = {
  edges: [
    {
      edgeId: 'e1',
      fromNodeId: 's',
      fromName: 'Источник тепла',
      toNodeId: 'c1',
      toName: 'Дом',
      length: 120,
      networks: [
        {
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
          specificLoss: 100,
          pressureDrop: 1300,
          manual: false,
          severity: 'ok',
          messages: [],
        },
      ],
      severity: 'ok',
      messages: [],
    },
  ],
  consumers: [
    {
      nodeId: 'c1',
      name: 'Дом',
      consumerType: 'residential',
      qHeating: 100,
      qDHW: 0,
      qDHWMax: 0,
      kDHW: 2.2,
      qVentilation: 0,
      flowHeating: 1.2,
      flowDHW: 0,
      flowVentilation: 0,
      flowTotal: 1.2,
      connected: true,
    },
  ],
  totalHeating: 100,
  totalDHW: 0,
  totalDHWMax: 0,
  totalVentilation: 0,
  totalFlowHeating: 1.2,
  totalFlowDHW: 0,
  totalFlowVentilation: 0,
  totalFlow: 1.2,
  networks: ['heating'],
  piezometry: [
    {
      network: 'heating',
      consumerId: 'c1',
      consumerName: 'Дом',
      points: [
        {
          nodeId: 's',
          name: 'Источник тепла',
          distance: 0,
          sectionLoss: 0,
          totalLoss: 0,
          headSupply: 60,
          headReturn: 40,
          available: 20,
        },
        {
          nodeId: 'c1',
          name: 'Дом',
          distance: 120,
          sectionLoss: 1.3,
          totalLoss: 1.3,
          headSupply: 59.86,
          headReturn: 40.14,
          available: 19.72,
        },
      ],
    },
  ],
  errors: [],
  warnings: ['Проверьте данные'],
  calculatedAt: '2026-10-23T12:00:00.000Z',
}

describe('buildReportSections', () => {
  it('содержит обязательные разделы отчёта', () => {
    const titles = buildReportSections(project, result).map((section) => section.title)

    expect(titles).toEqual([
      'Отчёт по расчёту тепловой схемы',
      'Параметры расчёта',
      'Итоги',
      'Потребители',
      'Участки сети',
      'Участок: Источник тепла — Дом · сеть ЦО',
      'Пьезометрический график (сеть ЦО)',
      '',
      'Ошибки расчёта',
      'Предупреждения',
    ])
  })

  it('переносит строки таблиц и напоры на источнике', () => {
    const sections = buildReportSections(project, result)

    const params = sections.find((section) => section.title === 'Параметры расчёта')!
    expect(params.rows.some((row) => row[0] === 'Напор в подаче ЦО, м')).toBe(true)
    expect(params.rows.some((row) => row[0] === 'Напор в обратке ВЕНТ, м')).toBe(true)

    const details = sections.find((section) => section.title === 'Участок: Источник тепла — Дом · сеть ЦО')!
    expect(details.head).toEqual(['Что рассчитывается', 'Формулы и подстановка'])
    expect(details.rows.length).toBeGreaterThan(0)
    expect(details.rows[0][0]).toBe('Тепловая нагрузка')
    expect(details.rows.some((row) => row[1].includes('R ='))).toBe(true)
    expect(details.rows.some((row) => row[1].includes('ΔP ='))).toBe(true)

    const consumers = sections.find((section) => section.title === 'Потребители')!
    expect(consumers.rows).toHaveLength(1)
    expect(consumers.rows[0][0]).toBe('Дом')

    const edges = sections.find((section) => section.title === 'Участки сети')!
    expect(edges.head).toContain('λ')
    expect(edges.rows).toHaveLength(1)
    expect(edges.rows[0][1]).toBe('ЦО')
    expect(edges.rows[0][12]).toBe('120,0')
    expect(edges.rows[0][15]).toBe('100,000')
    expect(edges.rows[0][16]).toBe('10,197')
    expect(edges.rows[0][17]).toBe('1,300')
    expect(edges.rows[0][18]).toBe('132,6')
    expect(edges.rows[0][19]).toBe('0,136')

    const piezoHeads = sections.find(
      (section) => section.title === 'Пьезометрический график (сеть ЦО)',
    )!
    expect(piezoHeads.rows).toEqual([
      ['Напор в подаче на источнике, м', '60,0'],
      ['Напор в обратке на источнике, м', '40,0'],
    ])

    const piezoTable = sections.find(
      (section) => section.head?.[2] === 'Расстояние от источника, м',
    )!
    expect(piezoTable.rows).toHaveLength(2)
    expect(piezoTable.rows[1][2]).toBe('120,0')
    expect(piezoTable.rows[1][3]).toBe('1,300')
    expect(piezoTable.rows[1][4]).toBe('132,6')
    expect(piezoTable.rows[1][5]).toBe('0,136')
    expect(piezoTable.rows[1][9]).toBe('19,72')
  })

  it('таблица потребителей совпадает с CSV-выгрузкой', () => {
    const consumers = buildReportSections(project, result).find(
      (section) => section.title === 'Потребители',
    )!
    const csvRows = buildResultsCsv(project, result)
      .replace(/^\uFEFF/, '')
      .split('\r\n')
    const headerIndex = csvRows.findIndex((row) => row.startsWith('Потребитель;Тип;'))

    expect(headerIndex).toBeGreaterThan(-1)
    expect(consumers.head).toEqual(csvRows[headerIndex].split(';'))
    expect(consumers.rows[0]).toEqual(csvRows[headerIndex + 1].split(';'))
    expect(consumers.rows[0][2]).toMatch(/^\d+,\d{6}$/)
    expect(consumers.rows[0][3]).toMatch(/^\d+,\d{6}$/)
    expect(consumers.rows[0][5]).toMatch(/^\d+,\d{6}$/)
    expect(consumers.rows[0][6]).toMatch(/^\d+,\d{6}$/)
  })
})
