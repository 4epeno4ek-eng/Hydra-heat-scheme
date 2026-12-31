import { Handle, Position } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import type { SourceNodeType } from '../../types'

export function SourceNode({ data, selected }: NodeProps<SourceNodeType>) {
  return (
    <div className={`flow-node source-node${selected ? ' is-selected' : ''}`}>
      <div className="source-kicker">Источник тепла</div>
      <div className="source-title">{data.name || 'Без названия'}</div>

      <Handle
        type="source"
        position={Position.Right}
        id="out"
        className="handle-out"
        style={{ top: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out-right-2"
        className="handle-out"
        style={{ top: '68%' }}
      />

      <Handle
        type="source"
        position={Position.Left}
        id="out-left"
        className="handle-out"
        style={{ top: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Left}
        id="out-left-2"
        className="handle-out"
        style={{ top: '68%' }}
      />

      <Handle
        type="source"
        position={Position.Top}
        id="out-top"
        className="handle-out"
        style={{ left: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Top}
        id="out-top-2"
        className="handle-out"
        style={{ left: '68%' }}
      />

      <Handle
        type="source"
        position={Position.Bottom}
        id="out-bottom"
        className="handle-out"
        style={{ left: '32%' }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="out-bottom-2"
        className="handle-out"
        style={{ left: '68%' }}
      />
    </div>
  )
}
