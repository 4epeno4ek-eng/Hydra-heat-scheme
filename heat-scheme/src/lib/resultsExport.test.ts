import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import type { CalcResult, Project } from '../types'
import { buildResultsCsv } from './resultsExport'

const project: Project = {
  version: 1,
  id: 'project-1',
  name: 'Тест; схема',
  createdAt: '2026-10-23T10:00:00.000Z',
  updatedAt: '2026-10-23T10:00:00.000Z',
  settings: { ...DEFAULT_SETTINGS, unit: 'kW' },
  nodes: [],
  edges: [],
}

const result: CalcResult = {
  edges: [
    {
      edgeId: 'edge-1',
      fromNodeId: 'source-1',
      fromName: 'ЦТП',
      toNodeId: 'consumer-1',
      toName: 'Дом',
      length: 10,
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
          severity: 'warning',
          messages: ['Скорость; проверьте'],
        },
        {
          network: 'dhw',
          q: 50,
          flow: 0.5,
          volumeFlow: 0.51,
          dn: 32,
          outerDiameter: 42,
          wallThickness: 4,
          innerDiameter: 34,
          velocity: 0.6,
          reynolds: 20000,
          frictionFactor: 0.025,
          specificLoss: 60,
          pressureDrop: 700,
          manual: false,
          severity: 'ok',
          messages: [],
        },
        {
          network: 'ventilation',
          q: 25,
          flow: 0.25,
          volumeFlow: 0.26,
          dn: 32,
          outerDiameter: 42,
          wallThickness: 4,
          innerDiameter: 34,
          velocity: 0.4,
          reynolds: 12000,
          frictionFactor: 0.03,
          specificLoss: 30,
          pressureDrop: 350,
          manual: false,
          severity: 'ok',
          messages: [],
        },
      ],
      severity: 'warning',
      messages: [],
    },
  ],
  consumers: [
    {
      nodeId: 'consumer-1',
      name: 'Дом',
      consumerType: 'residential',
      qHeating: 100,
      qDHW: 50,
      qDHWMax: 110,
      kDHW: 2.2,
      qVentilation: 25,
      flowHeating: 1.2,
      flowDHW: 0.5,
      flowVentilation: 0.25,
      flowTotal: 1.95,
      connected: true,
    },
  ],
  totalHeating: 100,
  totalDHW: 50,
  totalDHWMax: 110,
  totalVentilation: 25,
  totalFlowHeating: 1.2,
  totalFlowDHW: 0.5,
  totalFlowVentilation: 0.25,
  totalFlow: 1.95,
  networks: ['heating', 'dhw', 'ventilation'],
  piezometry: [
    {
      network: 'heating',
      consumerId: 'consumer-1',
      consumerName: 'Дом',
      points: [
        {
          nodeId: 'source-1',
          name: 'ЦТП',
          distance: 0,
          sectionLoss: 0,
          totalLoss: 0,
          headSupply: 60,
          headReturn: 40,
          available: 20,
        },
        {
          nodeId: 'consumer-1',
          name: 'Дом',
          distance: 10,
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
  warnings: ['Проверьте исходные данные'],
  calculatedAt: '2026-10-23T12:00:00.000Z',
}

describe('buildResultsCsv', () => {
  it('builds an Excel-friendly CSV with BOM, sections and escaped values', () => {
    const csv = buildResultsCsv(project, result)

    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('Отчёт по расчёту тепловой схемы')
    expect(csv).toContain('Проект;"Тест; схема"')
    expect(csv).toContain('Потребители')
    expect(csv).toContain('Участки сети')
    expect(csv).toContain('R, кгс/м²·м')
    expect(csv).toContain('10,197')
    expect(csv).toContain('Dн, мм')
    expect(csv).toContain('s, мм')
    expect(csv).toContain('Жилой дом')
    expect(csv).toContain('1,95')
    expect(csv).toContain('"Скорость; проверьте"')
    expect(csv).toContain('1,30')
    expect(csv).toContain('Проверьте исходные данные')
    expect(csv).toContain('нет')
  })

  it('указывает сеть в каждой строке участков', () => {
    const csv = buildResultsCsv(project, result)
    const rows = csv.split('\r\n')
    const headerIndex = rows.findIndex((row) => row.startsWith('Участок;Сеть;'))

    expect(headerIndex).toBeGreaterThan(-1)

    const heatingRow = rows[headerIndex + 1]
    const dhwRow = rows[headerIndex + 2]
    const ventilationRow = rows[headerIndex + 3]

    expect(heatingRow).toContain(';ЦО;')
    expect(dhwRow).toContain(';ГВС;')
    expect(ventilationRow).toContain(';ВЕНТ;')
    expect(heatingRow).toContain(';50;')
    expect(dhwRow).toContain(';32;')
  })

  it('перечисляет сети в параметрах и итогах', () => {
    const csv = buildResultsCsv(project, result)

    expect(csv).toContain('Сети в расчёте;ЦО, ГВС, ВЕНТ')
    expect(csv).toContain('ΣQ ГВС (средняя);50,000000')
    expect(csv).toContain('ΣQ ГВС макс.;110,000000')
    expect(csv).toContain('k ГВС')
    expect(csv).toContain('ΣG потребителей ЦО;1,20')
    expect(csv).toContain('ΣG потребителей ГВС;0,50')
    expect(csv).toContain('ΣG потребителей вентиляции;0,25')
  })

  it('выгружает таблицу для пьезометрического графика', () => {
    const csv = buildResultsCsv(project, result)
    const rows = csv.split('\r\n')
    const headerIndex = rows.findIndex((row) => row.startsWith('Потребитель;Узел;'))

    expect(csv).toContain('Пьезометрический график (сеть ЦО)')
    expect(csv).toContain('Напор в подаче ЦО, м;60,0')
    expect(csv).toContain('Напор в обратке ЦО, м;40,0')
    expect(csv).toContain('Напор в подаче ГВС, м;60,0')
    expect(csv).toContain('Напор в подаче ВЕНТ, м;60,0')
    expect(headerIndex).toBeGreaterThan(-1)

    const sourceRow = rows[headerIndex + 1]
    const consumerRow = rows[headerIndex + 2]

    expect(sourceRow).toContain('ЦТП')
    expect(sourceRow).toContain(';20,00')
    expect(consumerRow).toContain('Дом')
    expect(consumerRow).toContain(';10,0;')
    expect(consumerRow).toContain(';19,72')
  })

  it('converts power values back to the project units', () => {
    const gcalProject: Project = {
      ...project,
      settings: { ...project.settings, unit: 'Gcal' },
    }
    const csv = buildResultsCsv(gcalProject, result)

    expect(csv).toContain('0,085985')
    expect(csv).toContain('Гкал/ч')
    expect(csv).toContain('Дом;Жилой дом;0,085985;0,042992;2,20;0,094583;0,021496;')
  })
})
