import { DEFAULT_PIPE_LENGTH, NETWORK_KINDS } from '../constants'
import type {
  AppEdge,
  CalcSeverity,
  CanvasResultMode,
  EdgeResult,
  NetworkKind,
} from '../types'
import {
  fmt,
  fmtFlow,
  fmtPressureHead,
  fmtPressureValue,
  fmtSpecificFriction,
  fmtVelocity,
} from './format'
import { edgeManualDn } from './project'

/** Одна строка плашки с результатами на связи. */
export interface LabelLine {
  network: NetworkKind
  text: string
  /** Диаметр выводится отдельно, чтобы пометить автоматический подбор. */
  dn?: string
  autoDn?: boolean
  /** Строка-продолжение: напор под перепадом давления. */
  muted?: boolean
  /** Нейтральная подпись без привязки к сети (до расчёта). */
  neutral?: boolean
}

/** Подписи одной связи и худшая серьёзность по видимым сетям. */
export interface EdgeLabels {
  lines: LabelLine[]
  severity: CalcSeverity
}

export interface EdgeLabelsInput {
  edge: AppEdge
  item: EdgeResult | undefined
  mode: CanvasResultMode
  /** Какие сети показывать на холсте. */
  isNetworkVisible: (network: NetworkKind) => boolean
  /** Плотность теплоносителя, кг/м³ — для перевода кПа в напор. */
  density: number
}

function worstSeverity(left: CalcSeverity, right: CalcSeverity): CalcSeverity {
  if (left === 'error' || right === 'error') return 'error'
  if (left === 'warning' || right === 'warning') return 'warning'
  return 'ok'
}

/**
 * Собирает строки плашки на связи для выбранного режима подписей.
 *
 * Режимы: «Все» — полный набор параметров, «Без L» — то же без длины участка,
 * «DN» — только диаметры, «DN + L» — диаметры и длины. Длина участка берётся
 * из результата расчёта, а до расчёта — из свойств связи.
 */
export function buildEdgeLabels({
  edge,
  item,
  mode,
  isNetworkVisible,
  density,
}: EdgeLabelsInput): EdgeLabels {
  const illustrative = edge.data?.kind === 'illustration'
  const compact = mode === 'compact'
  const noLength = mode === 'fullNoLength'
  const dnOnly = mode === 'dn'
  const lines: LabelLine[] = []
  let severity: CalcSeverity = item?.severity ?? 'ok'

  // Для участка можно скрыть поясняющую карточку целиком — например, чтобы
  // не загромождать схему. Цвет связи при этом по-прежнему отражает расчёт.
  if (edge.data?.hideResultsOnCanvas === true) {
    return { lines, severity }
  }

  const length = item?.length ?? edge.data?.length ?? DEFAULT_PIPE_LENGTH
  const lengthText = Number.isInteger(length) ? String(length) : fmt(length, 1)

  if (!illustrative && item) {
    severity = 'ok'
    for (const net of item.networks) {
      if (!isNetworkVisible(net.network)) continue
      if (compact || dnOnly) {
        lines.push({
          network: net.network,
          dn: net.dn != null ? `DN ${net.dn}` : '—',
          autoDn: net.dn != null && !net.manual,
          text: compact ? `· L ${lengthText} м` : '',
        })
      } else {
        // «Без L» — тот же полный набор параметров, но без длины участка.
        const parts = noLength ? [] : [`L ${lengthText} м`]
        parts.push(fmtFlow(net.flow))
        if (net.velocity != null) parts.push(`v ${fmtVelocity(net.velocity)}`)
        lines.push({
          network: net.network,
          dn: net.dn != null ? `DN ${net.dn}` : '—',
          autoDn: net.dn != null && !net.manual,
          text: `· ${parts.join(' · ')}`,
        })
        lines.push({
          network: net.network,
          text: `ΔP ${fmtPressureValue(net.pressureDrop / 1000)} (${fmtPressureHead(net.pressureDrop / 1000, density)})`,
          muted: true,
        })
        lines.push({
          network: net.network,
          text: `R ${fmtSpecificFriction(net.specificLoss)}`,
          muted: true,
        })
      }
      severity = worstSeverity(severity, net.severity)
    }
    if (
      !compact &&
      !dnOnly &&
      item.networks.length === 0 &&
      item.messages.length > 0
    ) {
      lines.push({ network: 'heating', text: item.messages[0] })
    }
  } else if (!illustrative) {
    for (const network of NETWORK_KINDS) {
      if (!isNetworkVisible(network)) continue
      const manualDn = edgeManualDn(edge.data, network)
      if (manualDn == null) continue
      if (dnOnly) {
        lines.push({ network, dn: `DN ${manualDn}`, text: '' })
      } else {
        const lengthPart = noLength ? '' : ` · L ${lengthText} м`
        lines.push({ network, text: `DN ${manualDn}${lengthPart}` })
      }
    }
    if (lines.length === 0) {
      lines.push({
        network: 'heating',
        neutral: true,
        text: noLength ? 'Без расчёта' : `Без расчёта · L ${lengthText} м`,
      })
    }
  }

  return { lines, severity }
}
