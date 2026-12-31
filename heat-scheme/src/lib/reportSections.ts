import {
  CONSUMER_TYPE_LABELS,
  GRAVITY,
  NETWORK_KINDS,
  NETWORK_LABELS,
  SEVERITY_LABELS,
  UNIT_LABELS,
} from '../constants'
import type { CalcResult, NetworkKind, Project } from '../types'
import { powerFromKw } from './calc'
import {
  LOAD_DIGITS,
  fmtDateTime,
  fmtFixed as num,
  kpaToKgfM2,
  kpaToWaterColumn,
} from './format'
import { buildDetailedCalculationSections } from './calcDetails'

/**
 * Таблицы отчёта для PDF. Набор и порядок разделов повторяют CSV-выгрузку
 * (см. buildResultsCsv в resultsExport.ts) — при изменении одного файла
 * поправьте и второй.
 */
export interface ReportSection {
  title: string
  /** Заголовок таблицы; если не задан — раздел выводится как «ключ — значение» или текстом. */
  head?: string[]
  rows: string[][]
  /** Для пьезометрических разделов — сеть, чтобы PDF мог нарисовать график. */
  network?: NetworkKind
}

export function buildReportSections(project: Project, result: CalcResult): ReportSection[] {
  const settings = project.settings
  const unitLabel = UNIT_LABELS[settings.unit]
  const power = (kw: number) => num(powerFromKw(kw, settings), LOAD_DIGITS)

  const sections: ReportSection[] = []

  sections.push({
    title: 'Отчёт по расчёту тепловой схемы',
    rows: [
      ['Проект', project.name.trim() || 'Без названия'],
      ['Дата расчёта', fmtDateTime(result.calculatedAt)],
    ],
  })

  sections.push({
    title: 'Параметры расчёта',
    head: ['Показатель', 'Значение'],
    rows: [
      ['Единицы тепловой нагрузки', unitLabel],
      [
        'Сети в расчёте',
        result.networks.length > 0
          ? result.networks.map((network) => NETWORK_LABELS[network]).join(', ')
          : 'нет нагрузок',
      ],
      ['Температура подачи, °C', num(settings.tSupply, 1)],
      ['Температура обратки, °C', num(settings.tReturn, 1)],
      ['Температура ГВС, °C', num(settings.tDHWSupply, 1)],
      ['Температура холодной воды, °C', num(settings.tDHWCold, 1)],
      ['Температура подачи вентиляции, °C', num(settings.tVentSupply, 1)],
      ['Температура обратки вентиляции, °C', num(settings.tVentReturn, 1)],
      ['Напор в подаче ЦО, м', num(settings.headSupply, 1)],
      ['Напор в обратке ЦО, м', num(settings.headReturn, 1)],
      ['Напор в подаче ГВС, м', num(settings.headSupplyDHW, 1)],
      ['Напор в обратке ГВС, м', num(settings.headReturnDHW, 1)],
      ['Напор в подаче ВЕНТ, м', num(settings.headSupplyVent, 1)],
      ['Напор в обратке ВЕНТ, м', num(settings.headReturnVent, 1)],
      ['Максимальная скорость, м/с', num(settings.maxVelocity, 3)],
      ['Минимальная скорость, м/с', num(settings.minVelocity, 3)],
      [
        'Максимальные удельные потери на трение, кгс/м²·м',
        settings.maxSpecificFriction > 0
          ? num(settings.maxSpecificFriction, 3)
          : 'без ограничения',
      ],
      ['Коэффициент запаса', num(settings.reserve, 2)],
      ['Плотность, кг/м³', num(settings.density, 1)],
      ['Шероховатость, мм', num(settings.roughness, 2)],
      ['Доля местных потерь', num(settings.localLossShare, 2)],
    ],
  })

  sections.push({
    title: 'Итоги',
    head: ['Показатель', 'Значение', 'Ед. изм.'],
    rows: [
      ['ΣQ отопления', power(result.totalHeating), unitLabel],
      ['ΣQ ГВС (средняя)', power(result.totalDHW), unitLabel],
      ['ΣQ ГВС макс.', power(result.totalDHWMax), unitLabel],
      ['ΣQ вентиляции', power(result.totalVentilation), unitLabel],
      ['ΣG потребителей ЦО', num(result.totalFlowHeating, 3), 'т/ч'],
      ['ΣG потребителей ГВС', num(result.totalFlowDHW, 3), 'т/ч'],
      ['ΣG потребителей вентиляции', num(result.totalFlowVentilation, 3), 'т/ч'],
      ['ΣG потребителей всего', num(result.totalFlow, 3), 'т/ч'],
      ['Потребителей', String(result.consumers.length), ''],
      ['Участков', String(result.edges.length), ''],
    ],
  })

  sections.push({
    title: 'Потребители',
    head: [
      'Потребитель',
      'Тип',
      `Q отопления, ${unitLabel}`,
      `Q ГВС средняя, ${unitLabel}`,
      'k ГВС',
      `Q ГВС макс., ${unitLabel}`,
      `Q вентиляции, ${unitLabel}`,
      'G отопления, т/ч',
      'G ГВС, т/ч',
      'G вентиляции, т/ч',
      'G суммарный, т/ч',
      'Подключён',
    ],
    rows: result.consumers.map((item) => [
      item.name,
      CONSUMER_TYPE_LABELS[item.consumerType],
      power(item.qHeating),
      power(item.qDHW),
      num(item.kDHW, 2),
      power(item.qDHWMax),
      power(item.qVentilation),
      num(item.flowHeating, 3),
      num(item.flowDHW, 3),
      num(item.flowVentilation, 3),
      num(item.flowTotal, 3),
      item.connected ? 'да' : 'нет',
    ]),
  })

  const edgeRows: string[][] = []
  for (const item of result.edges) {
    const route = `${item.fromName} — ${item.toName}`
    if (item.networks.length === 0) {
      edgeRows.push([
        route,
        '—',
        item.fromName,
        item.toName,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        num(item.length, 1),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        SEVERITY_LABELS[item.severity],
        item.messages.join('; '),
      ])
      continue
    }
    for (const net of item.networks) {
      edgeRows.push([
        route,
        NETWORK_LABELS[net.network],
        item.fromName,
        item.toName,
        power(net.q),
        num(net.flow, 3),
        num(net.volumeFlow, 3),
        net.dn == null ? '' : String(net.dn),
        net.outerDiameter == null ? '' : String(net.outerDiameter),
        net.wallThickness == null ? '' : String(net.wallThickness),
        net.innerDiameter == null ? '' : String(net.innerDiameter),
        num(net.velocity, 3),
        num(item.length, 1),
        num(net.reynolds, 0),
        num(net.frictionFactor, 4),
        num(net.specificLoss, 3),
        num(net.specificLoss / GRAVITY, 3),
        num(net.pressureDrop / 1000, 3),
        num(kpaToKgfM2(net.pressureDrop / 1000), 1),
        num(kpaToWaterColumn(net.pressureDrop / 1000, settings.density), 3),
        net.manual ? 'да' : 'нет',
        SEVERITY_LABELS[net.severity],
        net.messages.join('; '),
      ])
    }
  }

  sections.push({
    title: 'Участки сети',
    head: [
      'Участок',
      'Сеть',
      'От',
      'До',
      `Q, ${unitLabel}`,
      'G, т/ч',
      'V, м³/ч',
      'DN',
      'Dн, мм',
      's, мм',
      'd внутр., мм',
      'v, м/с',
      'L, м',
      'Re',
      'λ',
      'R, Па/м',
      'R, кгс/м²·м',
      'ΔP, кПа',
      'ΔH, кгс/м²',
      'Δh, м вод. ст.',
      'Диаметр вручную',
      'Статус',
      'Сообщения',
    ],
    rows: edgeRows,
  })

  for (const detail of buildDetailedCalculationSections(project, result)) {
    sections.push({
      title: detail.title,
      head: ['Что рассчитывается', 'Формулы и подстановка'],
      rows: detail.rows,
    })
  }

  for (const network of NETWORK_KINDS) {
    const seriesList = result.piezometry.filter((item) => item.network === network)
    if (seriesList.length === 0) continue

    const heads = seriesList[0].points[0]
    sections.push({
      title: `Пьезометрический график (сеть ${NETWORK_LABELS[network]})`,
      network,
      rows: [
        ['Напор в подаче на источнике, м', num(heads.headSupply, 1)],
        ['Напор в обратке на источнике, м', num(heads.headReturn, 1)],
      ],
    })

    const rows: string[][] = []
    for (const series of seriesList) {
      for (const point of series.points) {
        rows.push([
          series.consumerName,
          point.name,
          num(point.distance, 1),
          num(point.sectionLoss, 3),
          num(kpaToKgfM2(point.sectionLoss), 1),
          num(kpaToWaterColumn(point.sectionLoss, settings.density), 3),
          num(point.totalLoss, 3),
          num(point.headSupply, 2),
          num(point.headReturn, 2),
          num(point.available, 2),
        ])
      }
    }

    sections.push({
      title: '',
      head: [
        'Потребитель',
        'Узел',
        'Расстояние от источника, м',
        'Потери на участке, кПа',
        'Потери на участке, кгс/м²',
        'Потери на участке, м вод. ст.',
        'Суммарные потери, кПа',
        'Напор в подаче, м',
        'Напор в обратке, м',
        'Располагаемый напор, м',
      ],
      rows,
    })
  }

  sections.push({
    title: 'Ошибки расчёта',
    rows: result.errors.length > 0 ? result.errors.map((message) => [message]) : [['нет']],
  })

  sections.push({
    title: 'Предупреждения',
    rows:
      result.warnings.length > 0 ? result.warnings.map((message) => [message]) : [['нет']],
  })

  return sections
}
