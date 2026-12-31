import { Handle, Position } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import { CONSUMER_TYPE_LABELS, UNIT_LABELS } from '../../constants'
import { fmtLoadValue, fmtValue } from '../../lib/format'
import { useProjectStore } from '../../store/useProjectStore'
import type { ConsumerNodeType } from '../../types'

export function ConsumerNode({ data, selected }: NodeProps<ConsumerNodeType>) {
  const unit = useProjectStore((state) => state.project.settings.unit)
  const totalLoad =
    data.qHeating + data.qDHW * Math.max(0, data.kDHW) + data.qVentilation

  return (
    <div className={`flow-node consumer-node${selected ? ' is-selected' : ''}`}>
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        className="handle-in"
        style={{ top: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l-out"
        className="handle-out"
        style={{ top: '68%' }}
      />
      <Handle
        type="target"
        position={Position.Right}
        id="r-in"
        className="handle-in"
        style={{ top: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        className="handle-out"
        style={{ top: '68%' }}
      />
      <Handle
        type="target"
        position={Position.Top}
        id="t-in"
        className="handle-in"
        style={{ left: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Top}
        id="t-out"
        className="handle-out"
        style={{ left: '68%' }}
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="b-in"
        className="handle-in"
        style={{ left: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-out"
        className="handle-out"
        style={{ left: '68%' }}
      />
      <div className="node-kicker">Потребитель</div>
      <div className="node-title">{data.name || 'Без названия'}</div>
      <div className="node-subtitle">
        {CONSUMER_TYPE_LABELS[data.consumerType] ?? 'Другое'}
      </div>
      <div className="node-loads">
        <span>
          Qот <b>{fmtLoadValue(data.qHeating)}</b>
        </span>
        <span>
          Qгвс <b>{fmtLoadValue(data.qDHW)}</b>{' '}
          <em>×{fmtValue(data.kDHW)}</em>
        </span>
        <span>
          Qвент <b>{fmtLoadValue(data.qVentilation)}</b>
        </span>
        <span
          className="node-total-load"
          title="Суммарная расчётная нагрузка: Qот + Qгвс · k + Qвент"
        >
          ΣQ расч. <b>{fmtLoadValue(totalLoad)}</b>
          <span className="node-total-unit">{UNIT_LABELS[unit]}</span>
        </span>
      </div>
    </div>
  )
}
