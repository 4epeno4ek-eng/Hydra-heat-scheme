import type { Node } from '@xyflow/react'

type NodesGetter = () => Node[]

let nodesGetter: NodesGetter | null = null

/** Canvas регистрирует здесь доступ к узлам, чтобы экспорт мог снять всю схему. */
export function registerNodesGetter(getter: NodesGetter): void {
  nodesGetter = getter
}

export function getSchemeNodes(): Node[] {
  return nodesGetter ? nodesGetter() : []
}
