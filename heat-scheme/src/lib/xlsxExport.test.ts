import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { CalcResult, ConsumerResult, EdgeResult, NetworkResult } from '../types'
import { createProject } from './project'
import { buildResultsXlsx } from './xlsxExport'

function network(overrides: Partial<NetworkResult> = {}): NetworkResult {
  return {
    network: 'heating',
    q: 302.38,
    flow: 10.4,
    volumeFlow: 10.666,
    dn: 80,
    outerDiameter: 89,
    wallThickness: 5,
    innerDiameter: 79,
    velocity: 0.604,
    reynolds: 50000,
    frictionFactor: 0.02,
    specificLoss: 71.25,
    pressureDrop: 93,
    manual: false,
    severity: 'ok',
    messages: [],
    ...overrides,
  }
}

function consumer(): ConsumerResult {
  return {
    nodeId: 'c1',
    name: 'д.6А',
    consumerType: 'residential',
    qHeating: 302.38,
    qDHW: 116.3,
    qDHWMax: 255.86,
    kDHW: 2.2,
    qVentilation: 0,
    flowHeating: 10.4,
    flowDHW: 4,
    flowVentilation: 0,
    flowTotal: 14.4,
    connected: true,
  }
}

function edge(): EdgeResult {
  return {
    edgeId: 'e1',
    fromNodeId: 's',
    fromName: 'ЦТП №05-03-0214/071',
    toNodeId: 'c1',
    toName: 'Камера 1',
    length: 1,
    networks: [network()],
    severity: 'ok',
    messages: [],
  }
}

function result(): CalcResult {
  return {
    edges: [edge()],
    consumers: [consumer()],
    totalHeating: 302.38,
    totalDHW: 116.3,
    totalDHWMax: 255.86,
    totalVentilation: 0,
    totalFlowHeating: 10.4,
    totalFlowDHW: 4,
    totalFlowVentilation: 0,
    totalFlow: 14.4,
    networks: ['heating'],
    piezometry: [],
    errors: [],
    warnings: [],
    calculatedAt: new Date('2026-12-02T10:00:00Z').toISOString(),
  }
}

function project() {
  const value = createProject('ул. Чистова д.6А, стр.2-результаты')
  value.settings = {
    ...value.settings,
    unit: 'Gcal',
    tSupply: 95,
    tReturn: 70,
    tDHWSupply: 60,
    tDHWCold: 5,
    tVentSupply: 95,
    tVentReturn: 70,
    maxVelocity: 1.2,
    minVelocity: 0.3,
    maxSpecificFriction: 10,
  }
  return value
}

describe('упрощённый отчёт XLSX', () => {
  it('содержит только три требуемые таблицы', () => {
    const files = unzipSync(buildResultsXlsx(project(), result()))
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])

    expect(sheet).toContain('1. Параметры расчёта')
    expect(sheet).toContain('2. Потребители')
    expect(sheet).toContain('3. Результаты расчета')
    expect(sheet).toContain('Единицы тепловой нагрузки')
    expect(sheet).toContain('Сети в расчёте')
    expect(sheet).toContain('Максимальные удельные потери на трение')
    expect(sheet).toContain('д.6А')
    expect(sheet).toContain('Жилой дом')
    expect(sheet).toContain('Q ГВС макс., Гкал/ч')
    expect(sheet).toContain('ЦТП №05-03-0214/071 → Камера 1')
    expect(sheet).toContain('Δh, м вод. ст.')
    expect(sheet).not.toContain('Ошибки расчёта')
    expect(sheet).not.toContain('Предупреждения')
    expect(sheet).not.toContain('Пьезометрический')
  })

  it('задаёт имя листа по названию проекта и не длиннее 31 символа', () => {
    const files = unzipSync(buildResultsXlsx(project(), result()))
    const workbook = strFromU8(files['xl/workbook.xml'])
    expect(workbook).toContain('sheet name="ул. Чистова д.6А, стр.2-результ"')
  })

  it('содержит корректную структуру XLSX и форматы чисел', () => {
    const files = unzipSync(buildResultsXlsx(project(), result()))
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/worksheets/sheet1.xml',
        'xl/styles.xml',
      ]),
    )
    const styles = strFromU8(files['xl/styles.xml'])
    expect(styles).toContain('numFmtId="165" formatCode="0.000000"')
    expect(styles).toContain('numFmtId="166" formatCode="0"')
  })
})
