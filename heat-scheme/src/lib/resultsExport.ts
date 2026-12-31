import {
  CONSUMER_TYPE_LABELS,
  GRAVITY,
  NETWORK_KINDS,
  NETWORK_LABELS,
  SEVERITY_LABELS,
  UNIT_LABELS,
} from '../constants'
import type { CalcResult, Project } from '../types'
import { powerFromKw } from './calc'
import {
  LOAD_DIGITS,
  fmtDateTime,
  fmtFixed as num,
  kpaToKgfM2,
  kpaToWaterColumn,
} from './format'
import { safeFileName, saveTextToFile } from './fileIO'
import type { SaveOutcome } from './fileIO'

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value)
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(';')
}

export function buildResultsCsv(project: Project, result: CalcResult): string {
  const settings = project.settings
  const unitLabel = UNIT_LABELS[settings.unit]
  const rows: string[] = []
  const push = (...cells: (string | number | null | undefined)[]) =>
    rows.push(csvRow(cells))

  push('Отчёт по расчёту тепловой схемы')
  push('Проект', project.name.trim() || 'Без названия')
  push('Дата расчёта', fmtDateTime(result.calculatedAt))
  push()

  push('Параметры расчёта')
  push('Показатель', 'Значение')
  push('Единицы тепловой нагрузки', unitLabel)
  push(
    'Сети в расчёте',
    result.networks.length > 0
      ? result.networks.map((network) => NETWORK_LABELS[network]).join(', ')
      : 'нет нагрузок',
  )
  push('Температура подачи, °C', num(settings.tSupply, 1))
  push('Температура обратки, °C', num(settings.tReturn, 1))
  push('Температура ГВС, °C', num(settings.tDHWSupply, 1))
  push('Температура холодной воды, °C', num(settings.tDHWCold, 1))
  push('Температура подачи вентиляции, °C', num(settings.tVentSupply, 1))
  push('Температура обратки вентиляции, °C', num(settings.tVentReturn, 1))
  push('Максимальная скорость, м/с', num(settings.maxVelocity, 3))
  push('Минимальная скорость, м/с', num(settings.minVelocity, 3))
  push(
    'Максимальные удельные потери на трение, кгс/м²·м',
    settings.maxSpecificFriction > 0
      ? num(settings.maxSpecificFriction, 3)
      : 'без ограничения',
  )
  push('Коэффициент запаса', num(settings.reserve, 2))
  push('Плотность, кг/м³', num(settings.density, 1))
  push('Шероховатость, мм', num(settings.roughness, 2))
  push('Доля местных потерь', num(settings.localLossShare, 2))
  push('Напор в подаче ЦО, м', num(settings.headSupply, 1))
  push('Напор в обратке ЦО, м', num(settings.headReturn, 1))
  push('Напор в подаче ГВС, м', num(settings.headSupplyDHW, 1))
  push('Напор в обратке ГВС, м', num(settings.headReturnDHW, 1))
  push('Напор в подаче ВЕНТ, м', num(settings.headSupplyVent, 1))
  push('Напор в обратке ВЕНТ, м', num(settings.headReturnVent, 1))
  push()

  push('Итоги')
  push('Показатель', 'Значение', 'Ед. изм.')
  push(
    'ΣQ отопления',
    num(powerFromKw(result.totalHeating, settings), LOAD_DIGITS),
    unitLabel,
  )
  push(
    'ΣQ ГВС (средняя)',
    num(powerFromKw(result.totalDHW, settings), LOAD_DIGITS),
    unitLabel,
  )
  push(
    'ΣQ ГВС макс.',
    num(powerFromKw(result.totalDHWMax, settings), LOAD_DIGITS),
    unitLabel,
  )
  push(
    'ΣQ вентиляции',
    num(powerFromKw(result.totalVentilation, settings), LOAD_DIGITS),
    unitLabel,
  )
  push('ΣG потребителей ЦО', num(result.totalFlowHeating, 3), 'т/ч')
  push('ΣG потребителей ГВС', num(result.totalFlowDHW, 3), 'т/ч')
  push('ΣG потребителей вентиляции', num(result.totalFlowVentilation, 3), 'т/ч')
  push('ΣG потребителей всего', num(result.totalFlow, 3), 'т/ч')
  push('Потребителей', result.consumers.length)
  push('Участков', result.edges.length)
  push()

  push('Потребители')
  push(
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
  )
  for (const item of result.consumers) {
    push(
      item.name,
      CONSUMER_TYPE_LABELS[item.consumerType],
      num(powerFromKw(item.qHeating, settings), LOAD_DIGITS),
      num(powerFromKw(item.qDHW, settings), LOAD_DIGITS),
      num(item.kDHW, 2),
      num(powerFromKw(item.qDHWMax, settings), LOAD_DIGITS),
      num(powerFromKw(item.qVentilation, settings), LOAD_DIGITS),
      num(item.flowHeating, 3),
      num(item.flowDHW, 3),
      num(item.flowVentilation, 3),
      num(item.flowTotal, 3),
      item.connected ? 'да' : 'нет',
    )
  }
  push()

  push('Участки сети')
  push(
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
  )
  for (const item of result.edges) {
    const route = `${item.fromName} → ${item.toName}`

    if (item.networks.length === 0) {
      push(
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
      )
      continue
    }

    for (const net of item.networks) {
      push(
        route,
        NETWORK_LABELS[net.network],
        item.fromName,
        item.toName,
        num(powerFromKw(net.q, settings), LOAD_DIGITS),
        num(net.flow, 3),
        num(net.volumeFlow, 3),
        net.dn ?? '',
        net.outerDiameter ?? '',
        net.wallThickness ?? '',
        net.innerDiameter ?? '',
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
      )
    }
  }
  push()

  for (const network of NETWORK_KINDS) {
    const seriesList = result.piezometry.filter((item) => item.network === network)
    if (seriesList.length === 0) continue

    const heads = seriesList[0].points[0]
    push(`Пьезометрический график (сеть ${NETWORK_LABELS[network]})`)
    push('Напор в подаче на источнике, м', num(heads.headSupply, 1))
    push('Напор в обратке на источнике, м', num(heads.headReturn, 1))
    push()
    push(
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
    )
    for (const series of seriesList) {
      for (const point of series.points) {
        push(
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
        )
      }
    }
    push()
  }

  push('Ошибки расчёта')
  if (result.errors.length > 0) {
    for (const message of result.errors) push(message)
  } else {
    push('нет')
  }
  push()

  push('Предупреждения')
  if (result.warnings.length > 0) {
    for (const message of result.warnings) push(message)
  } else {
    push('нет')
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`
}

export async function exportResultsToFile(
  project: Project,
  result: CalcResult,
): Promise<SaveOutcome> {
  return saveTextToFile({
    fileName: `${safeFileName(project.name, 'схема')}-результаты.csv`,
    text: buildResultsCsv(project, result),
    description: 'Результаты расчёта (CSV)',
    mime: 'text/csv',
    extension: '.csv',
  })
}
