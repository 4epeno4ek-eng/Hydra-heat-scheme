import { useState } from 'react'
import { NETWORK_FULL_LABELS, NETWORK_KINDS } from '../constants'
import { useProjectStore } from '../store/useProjectStore'
import { fmt, fmtPressureHead, fmtPressureValue } from '../lib/format'
import type { NetworkKind, PiezometrySeries } from '../types'

const WIDTH = 340
const HEIGHT = 210
const PAD = { top: 18, right: 10, bottom: 24, left: 32 }

interface Props {
  series: PiezometrySeries
}

/** Пьезометрический график по магистрали от источника до потребителя. */
function PiezometryChart({ series }: Props) {
  const density = useProjectStore((state) => state.project.settings.density)
  const [hovered, setHovered] = useState<number | null>(null)
  const points = series.points
  const innerW = WIDTH - PAD.left - PAD.right
  const innerH = HEIGHT - PAD.top - PAD.bottom

  const lastDistance = points[points.length - 1]?.distance ?? 0
  const xMax = lastDistance > 0 ? lastDistance : 1

  const heads = points.flatMap((point) => [point.headSupply, point.headReturn])
  let yMin = Math.min(...heads)
  let yMax = Math.max(...heads)
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0
    yMax = 10
  }
  if (yMax - yMin < 2) {
    const middle = (yMax + yMin) / 2
    yMin = middle - 1
    yMax = middle + 1
  }
  const padY = (yMax - yMin) * 0.18
  yMin -= padY
  yMax += padY

  const sx = (x: number) => PAD.left + (x / xMax) * innerW
  const sy = (y: number) => PAD.top + (1 - (y - yMin) / (yMax - yMin)) * innerH

  const supplyLine = points.map((point) => `${sx(point.distance)},${sy(point.headSupply)}`).join(' ')
  const returnLine = points.map((point) => `${sx(point.distance)},${sy(point.headReturn)}`).join(' ')
  const area = `${supplyLine} ${points
    .slice()
    .reverse()
    .map((point) => `${sx(point.distance)},${sy(point.headReturn)}`)
    .join(' ')}`

  const yTicks = 4
  const tickValues = Array.from({ length: yTicks + 1 }, (_, index) => {
    const value = yMin + ((yMax - yMin) * index) / yTicks
    return { value, y: sy(value) }
  })
  const yDigits = yMax - yMin < 12 ? 1 : 0
  const xLabel = (value: number) => fmt(value, value === Math.round(value) ? 0 : 1)

  const end = points[points.length - 1]

  const TIP_WIDTH = 176
  const TIP_LINE = 10
  const hoveredPoint = hovered != null ? (points[hovered] ?? null) : null
  const tooltipLines = hoveredPoint
    ? [
        hoveredPoint.name,
        `Путь от источника: ${fmt(hoveredPoint.distance, 1)} м`,
        `Напор в подаче: ${fmt(hoveredPoint.headSupply, 2)} м`,
        `Напор в обратке: ${fmt(hoveredPoint.headReturn, 2)} м`,
        `Располагаемый напор: ${fmt(hoveredPoint.available, 2)} м`,
        ...(hoveredPoint.sectionLoss > 0
          ? [
              `Потери на участке: ${fmtPressureValue(hoveredPoint.sectionLoss)}`,
              `(${fmtPressureHead(hoveredPoint.sectionLoss, density)})`,
            ]
          : []),
      ]
    : []
  const tipHeight = 6 + tooltipLines.length * TIP_LINE

  let tipX = 0
  let tipY = 0
  if (hoveredPoint) {
    const pointX = sx(hoveredPoint.distance)
    const topY = Math.min(sy(hoveredPoint.headSupply), sy(hoveredPoint.headReturn))
    const bottomY = Math.max(sy(hoveredPoint.headSupply), sy(hoveredPoint.headReturn))
    const lowestY = HEIGHT - PAD.bottom - tipHeight - 2

    tipX = pointX + 10
    if (tipX + TIP_WIDTH > WIDTH - 2) tipX = pointX - TIP_WIDTH - 10
    tipX = Math.max(2, Math.min(tipX, WIDTH - TIP_WIDTH - 2))

    tipY = topY - tipHeight - 6
    if (tipY < 4) {
      tipY = bottomY + 6
    }
    if (tipY + tipHeight > HEIGHT - 4) {
      tipY = Math.max(4, Math.min(lowestY, (topY + bottomY) / 2 - tipHeight / 2))
    }
  }

  return (
    <svg
      className="piezo-svg"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Пьезометрический график до потребителя ${series.consumerName}`}
      onMouseLeave={() => setHovered(null)}
      onClick={() => setHovered(null)}
    >
      {tickValues.map((tick) => (
        <g key={tick.value}>
          <line
            x1={PAD.left}
            y1={tick.y}
            x2={WIDTH - PAD.right}
            y2={tick.y}
            stroke="#e2e8f0"
            strokeWidth={1}
          />
          <text x={PAD.left - 5} y={tick.y + 3} textAnchor="end" fontSize={8} fill="#64748b">
            {fmt(tick.value, yDigits)}
          </text>
        </g>
      ))}

      <line
        x1={PAD.left}
        y1={HEIGHT - PAD.bottom}
        x2={WIDTH - PAD.right}
        y2={HEIGHT - PAD.bottom}
        stroke="#94a3b8"
        strokeWidth={1}
      />
      <line
        x1={PAD.left}
        y1={PAD.top}
        x2={PAD.left}
        y2={HEIGHT - PAD.bottom}
        stroke="#94a3b8"
        strokeWidth={1}
      />

      {points.length > 1 && <polygon points={area} fill="#2563eb" opacity={0.08} />}

      {points.length > 1 && (
        <polyline
          points={supplyLine}
          fill="none"
          stroke="#2563eb"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}
      {points.length > 1 && (
        <polyline
          points={returnLine}
          fill="none"
          stroke="#2563eb"
          strokeWidth={2}
          strokeDasharray="5 3"
          strokeLinejoin="round"
        />
      )}

      {points.map((point, index) => {
        const pointX = sx(point.distance)
        const pointSupply = sy(point.headSupply)
        const pointReturn = sy(point.headReturn)
        const active = hovered === index
        return (
          <g
            key={`${point.nodeId}-${point.distance}`}
            className="piezo-point"
            onMouseEnter={() => setHovered(index)}
            onMouseLeave={() => setHovered(null)}
            onClick={(event) => {
              event.stopPropagation()
              setHovered(index)
            }}
          >
            <rect
              x={pointX - 8}
              y={Math.min(pointSupply, pointReturn) - 8}
              width={16}
              height={Math.abs(pointSupply - pointReturn) + 16}
              fill="transparent"
            />
            <circle
              cx={pointX}
              cy={pointSupply}
              r={active ? 3.6 : 2.5}
              fill="#2563eb"
            />
            <circle
              cx={pointX}
              cy={pointReturn}
              r={active ? 3.6 : 2.5}
              fill="#fff"
              stroke="#2563eb"
              strokeWidth={1.5}
            />
          </g>
        )
      })}

      <text x={PAD.left - 5} y={9} textAnchor="end" fontSize={8} fill="#64748b">
        м
      </text>
      <text
        x={WIDTH - PAD.right}
        y={HEIGHT - PAD.bottom + 12}
        textAnchor="end"
        fontSize={8}
        fill="#64748b"
      >
        {xLabel(lastDistance)} м
      </text>
      <text x={PAD.left} y={HEIGHT - PAD.bottom + 12} fontSize={8} fill="#64748b">
        0
      </text>

      <text
        x={WIDTH - PAD.right - 2}
        y={PAD.top + 8}
        textAnchor="end"
        fontSize={8}
        fill="#334155"
      >
        {end.name.slice(0, 18)}
      </text>

      {hoveredPoint && (
        <g className="piezo-tip" pointerEvents="none">
          <rect
            x={tipX}
            y={tipY}
            width={TIP_WIDTH}
            height={tipHeight}
            rx={6}
            fill="#0f172a"
            opacity={0.93}
          />
          {tooltipLines.map((line, index) => (
            <text
              key={`${line}-${index}`}
              x={tipX + 8}
              y={tipY + 14 + index * TIP_LINE}
              fontSize={index === 0 ? 9 : 8.5}
              fontWeight={index === 0 ? 700 : 400}
              fill={index === 0 ? '#ffffff' : '#cbd5e1'}
            >
              {line}
            </text>
          ))}
        </g>
      )}
    </svg>
  )
}

interface BlockProps {
  series: PiezometrySeries[]
}

/** Раздел результатов: выбор сети и магистрали, график и подпись с напорами. */
export function PiezometryBlock({ series }: BlockProps) {
  const networks = NETWORK_KINDS.filter((network) =>
    series.some((item) => item.network === network),
  )
  const [selectedNetwork, setSelectedNetwork] = useState<NetworkKind>(
    networks[0] ?? 'heating',
  )
  // После пересчёта выбранной сети может уже не быть (например, убрали нагрузки
  // ГВС) — тогда показываем первую доступную, иначе график «залипал» пустым.
  const network = networks.includes(selectedNetwork)
    ? selectedNetwork
    : (networks[0] ?? 'heating')
  const density = useProjectStore((state) => state.project.settings.density)
  const consumerId = useProjectStore((state) => state.piezoConsumerId)
  const setConsumerId = useProjectStore((state) => state.setPiezoConsumerId)

  const available = series.filter((item) => item.network === network)
  const active = available.find((item) => item.consumerId === consumerId) ?? available[0]
  if (!active) return null

  const start = active.points[0]
  const last = active.points[active.points.length - 1]
  const totalLoss = last?.totalLoss ?? 0
  const availableHead = last?.available ?? 0
  const networkLabel = NETWORK_FULL_LABELS[active.network]

  return (
    <div className="piezo">
      <div className="section-label">Пьезометрический график</div>

      {networks.length > 1 && (
        <label className="field">
          <span>Сеть</span>
          <select
            className="select"
            value={network}
            onChange={(event) => setSelectedNetwork(event.target.value as NetworkKind)}
          >
            {networks.map((item) => (
              <option key={item} value={item}>
                {NETWORK_FULL_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
      )}

      {available.length > 1 && (
        <label className="field">
          <span>Магистраль до потребителя</span>
          <select
            className="select"
            value={active.consumerId}
            onChange={(event) => setConsumerId(event.target.value)}
          >
            {available.map((item) => (
              <option key={item.consumerId} value={item.consumerId}>
                {item.consumerName}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="piezo-route">
        {networkLabel} · {start?.name ?? 'Источник'} → {active.consumerName} ·{' '}
        {fmt(last?.distance ?? 0, 0)} м
      </div>

      <div className="piezo-plot">
        <PiezometryChart series={active} />
      </div>

      <div className="piezo-legend">
        <span>
          <i className="piezo-line supply" /> подача
        </span>
        <span>
          <i className="piezo-line return" /> обратка
        </span>
        <span className="piezo-hint">наведите на точку — покажет значения</span>
      </div>

      <p className="note">
        В PDF выгружаются графики для этой магистрали по всем сетям (ЦО, ГВС, ВЕНТ) — с
        подписями значений в точках.
      </p>

      <p className="note">
        На источнике: подача {fmt(start?.headSupply ?? 0, 1)} м, обратка{' '}
        {fmt(start?.headReturn ?? 0, 1)} м. Потери по пути {fmtPressureValue(totalLoss)};
        <br />({fmtPressureHead(totalLoss, density)}). Располагаемый напор у потребителя{' '}
        {fmt(availableHead, 1)} м.
      </p>

      {totalLoss <= 0 && (
        <p className="note">
          Потери по магистрали нулевые — на этом участке нет нагрузки сети «
          {networkLabel}» или участки не рассчитаны.
        </p>
      )}
    </div>
  )
}
