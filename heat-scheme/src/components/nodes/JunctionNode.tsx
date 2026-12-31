import { Handle, Position } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import type { JunctionNodeType } from '../../types'

export function JunctionNode({ data, selected }: NodeProps<JunctionNodeType>) {
  const name = data.name || 'Узел'

  return (
    <div
      className={`flow-node junction-node${selected ? ' is-selected' : ''}`}
      title={name}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="l"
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
        id="r"
        className="handle-out"
        style={{ top: '68%' }}
      />
      <Handle
        type="target"
        position={Position.Top}
        id="t"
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
        id="b"
        className="handle-out"
        style={{ left: '68%' }}
      />
      <span className="junction-badge">У</span>
      <span className="junction-name">{name}</span>
    </div>
  )
}
