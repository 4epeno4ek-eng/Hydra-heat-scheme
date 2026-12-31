import {
  CP,
  DEFAULT_DHW_MAX_COEFFICIENT,
  DEFAULT_LOCAL_LOSS_SHARE,
  DEFAULT_PIPE_LENGTH,
  DEFAULT_ROUGHNESS,
  DN_TABLE,
  GCAL_TO_KW,
  GRAVITY,
  MIN_VELOCITY,
  NETWORK_KINDS,
  NETWORK_LABELS,
} from '../constants'
import { fmt } from './format'
import type {
  AppEdge,
  AppNode,
  CalcResult,
  CalcSeverity,
  ConsumerNodeType,
  ConsumerResult,
  EdgeResult,
  NetworkKind,
  NetworkResult,
  PiezometryPoint,
  PiezometrySeries,
  Project,
  ProjectSettings,
} from '../types'

interface Load {
  qHeating: number
  /** Средняя нагрузка ГВС, кВт. */
  qDHW: number
  /** Максимальная нагрузка ГВС, по которой считается гидравлика, кВт. */
  qDHWMax: number
  qVentilation: number
}

interface Sizing {
  dn: number
  outer: number
  wall: number
  inner: number
  velocity: number
  severity: CalcSeverity
  messages: string[]
}

interface Hydraulics {
  reynolds: number
  frictionFactor: number
  specificLoss: number
  pressureDrop: number
}

function powerToKw(value: number, settings: ProjectSettings): number {
  return settings.unit === 'Gcal' ? value * GCAL_TO_KW : value
}

export function powerFromKw(value: number, settings: ProjectSettings): number {
  return settings.unit === 'Gcal' ? value / GCAL_TO_KW : value
}

/** Потери давления (кПа) в метрах водяного столба при заданной плотности. */
function headFromPressure(kpa: number, density: number): number {
  if (!(density > 0)) return 0
  return (kpa * 1000) / (density * GRAVITY)
}

/** Перепад температур, по которому считается расход в данной сети. */
export function networkDeltaT(network: NetworkKind, settings: ProjectSettings): number {
  switch (network) {
    case 'heating':
      return settings.tSupply - settings.tReturn
    case 'dhw':
      return settings.tDHWSupply - settings.tDHWCold
    case 'ventilation':
      return settings.tVentSupply - settings.tVentReturn
  }
}

/** Расчётная температура теплоносителя в данной сети (для вязкости). */
export function networkTemperature(network: NetworkKind, settings: ProjectSettings): number {
  switch (network) {
    case 'heating':
      return (settings.tSupply + settings.tReturn) / 2
    case 'dhw':
      return (settings.tDHWSupply + settings.tDHWCold) / 2
    case 'ventilation':
      return (settings.tVentSupply + settings.tVentReturn) / 2
  }
}

/** Напоры на источнике для сети: подача и обратка, м вод. ст. */
function networkSourceHeads(
  network: NetworkKind,
  settings: ProjectSettings,
): { supply: number; return: number } {
  switch (network) {
    case 'heating':
      return { supply: settings.headSupply, return: settings.headReturn }
    case 'dhw':
      return { supply: settings.headSupplyDHW, return: settings.headReturnDHW }
    case 'ventilation':
      return { supply: settings.headSupplyVent, return: settings.headReturnVent }
  }
}

function networkLoad(load: Load, network: NetworkKind): number {
  switch (network) {
    case 'heating':
      return load.qHeating
    case 'dhw':
      return load.qDHWMax
    case 'ventilation':
      return load.qVentilation
  }
}

/** Коэффициент перехода от средней нагрузки ГВС к максимальной. */
export function dhwCoefficient(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : DEFAULT_DHW_MAX_COEFFICIENT
}

function emptyLoad(): Load {
  return { qHeating: 0, qDHW: 0, qDHWMax: 0, qVentilation: 0 }
}

/** Расход в сети по нагрузке в кВт, т/ч (без коэффициента запаса). */
function flowForNetwork(
  network: NetworkKind,
  qKw: number,
  settings: ProjectSettings,
): number {
  const dt = networkDeltaT(network, settings)
  if (!(dt > 0)) return 0
  return (3.6 * qKw) / (CP * dt)
}

function flowFromLoad(
  load: Load,
  settings: ProjectSettings,
): { h: number; d: number; v: number } {
  return {
    h: flowForNetwork('heating', load.qHeating, settings),
    d: flowForNetwork('dhw', load.qDHWMax, settings),
    v: flowForNetwork('ventilation', load.qVentilation, settings),
  }
}

/** Найти результат конкретной сети на участке. */
export function findNetwork(
  result: { networks: NetworkResult[] },
  network: NetworkKind,
): NetworkResult | null {
  return result.networks.find((item) => item.network === network) ?? null
}

export function waterViscosity(temperature: number): number {
  const t = Math.min(100, Math.max(0, temperature))
  return 1.792e-6 / (1 + 0.0337 * t + 0.000221 * t * t)
}

function pipeVelocity(volumeFlow: number, innerMm: number): number {
  if (!(volumeFlow > 0) || !(innerMm > 0)) return 0
  return (4 * (volumeFlow / 3600)) / (Math.PI * Math.pow(innerMm / 1000, 2))
}

function computeFriction(
  velocity: number,
  innerMm: number,
  settings: ProjectSettings,
  temperature: number,
): Pick<Hydraulics, 'reynolds' | 'frictionFactor' | 'specificLoss'> {
  const inner = innerMm / 1000
  if (velocity <= 0 || inner <= 0) {
    return { reynolds: 0, frictionFactor: 0, specificLoss: 0 }
  }

  const viscosity = waterViscosity(temperature)
  const reynolds = (velocity * inner) / viscosity

  let frictionFactor: number
  if (reynolds < 2300) {
    frictionFactor = 64 / reynolds
  } else {
    const roughness = (settings.roughness ?? DEFAULT_ROUGHNESS) / 1000
    frictionFactor = 0.11 * Math.pow(roughness / inner + 68 / reynolds, 0.25)
  }

  const specificLoss =
    (frictionFactor * settings.density * velocity * velocity) / (2 * inner)
  return { reynolds, frictionFactor, specificLoss }
}

function computeHydraulics(
  velocity: number,
  innerMm: number,
  length: number,
  settings: ProjectSettings,
  temperature: number,
): Hydraulics {
  const friction = computeFriction(velocity, innerMm, settings, temperature)
  const localLossShare = settings.localLossShare ?? DEFAULT_LOCAL_LOSS_SHARE
  const pressureDrop =
    friction.specificLoss * Math.max(0, length) * (1 + Math.max(0, localLossShare))
  return { ...friction, pressureDrop }
}

function nodeDisplayName(node: AppNode): string {
  const name = typeof node.data.name === 'string' ? node.data.name.trim() : ''
  if (name) return name
  if (node.type === 'source') return 'Источник тепла'
  if (node.type === 'consumer') return 'Потребитель'
  return 'Узел'
}

function sizePipe(
  volumeFlow: number,
  settings: ProjectSettings,
  manualDn: number | null,
  temperature: number,
): Sizing {
  const messages: string[] = []
  let severity: CalcSeverity = 'ok'
  let row = DN_TABLE[0]

  if (manualDn != null) {
    const found = DN_TABLE.find((item) => item.dn === manualDn)
    if (found) {
      row = found
    } else {
      severity = 'error'
      messages.push(`Условный проход DN ${manualDn} отсутствует в таблице стандартных диаметров`)
    }
  } else {
    const requiredMm =
      volumeFlow > 0
        ? Math.sqrt((4 * (volumeFlow / 3600)) / (Math.PI * settings.maxVelocity)) * 1000
        : 0
    const maxSpecific = settings.maxSpecificFriction ?? 0
    const found = DN_TABLE.find((item) => {
      const velocity = pipeVelocity(volumeFlow, item.inner)
      if (velocity > settings.maxVelocity + 1e-9) return false
      if (maxSpecific > 0) {
        const friction = computeFriction(
          velocity,
          item.inner,
          settings,
          temperature,
        )
        if (friction.specificLoss / GRAVITY > maxSpecific + 1e-9) return false
      }
      return true
    })
    if (found) {
      row = found
    } else {
      row = DN_TABLE[DN_TABLE.length - 1]
      severity = 'error'
      if (maxSpecific > 0) {
        messages.push(
          `Ни один диаметр не обеспечивает скорость ≤ ${settings.maxVelocity.toFixed(2)} м/с и удельные потери ≤ ${maxSpecific.toFixed(3)} кгс/м²·м`,
        )
      } else {
        messages.push(
          `Требуемый диаметр ${requiredMm.toFixed(0)} мм больше максимального DN ${row.dn}`,
        )
      }
    }
  }

  const velocity = pipeVelocity(volumeFlow, row.inner)
  const minVelocity = settings.minVelocity ?? MIN_VELOCITY

  if (volumeFlow <= 0) {
    if (severity !== 'error') severity = 'warning'
    messages.push('Нулевой расход на участке')
  } else if (velocity > settings.maxVelocity + 1e-9) {
    if (severity !== 'error') severity = 'warning'
    messages.push(
      `Скорость ${velocity.toFixed(2)} м/с выше допустимой ${settings.maxVelocity.toFixed(2)} м/с`,
    )
  } else if (velocity < minVelocity) {
    if (severity !== 'error') severity = 'warning'
    messages.push(`Скорость ${velocity.toFixed(2)} м/с ниже ${minVelocity.toFixed(2)} м/с`)
  }

  const maxSpecific = settings.maxSpecificFriction ?? 0
  if (volumeFlow > 0 && maxSpecific > 0) {
    const friction = computeFriction(velocity, row.inner, settings, temperature)
    const specificKgf = friction.specificLoss / GRAVITY
    if (specificKgf > maxSpecific + 1e-9) {
      if (severity !== 'error') severity = 'warning'
      messages.push(
        `Удельные потери на трение ${specificKgf.toFixed(3)} кгс/м²·м выше допустимых ${maxSpecific.toFixed(3)} кгс/м²·м`,
      )
    }
  }

  return {
    dn: row.dn,
    outer: row.outer,
    wall: row.wall,
    inner: row.inner,
    velocity,
    severity,
    messages,
  }
}

function worstSeverity(left: CalcSeverity, right: CalcSeverity): CalcSeverity {
  if (left === 'error' || right === 'error') return 'error'
  if (left === 'warning' || right === 'warning') return 'warning'
  return 'ok'
}

/**
 * Считает участок трассы. По трассе идут независимые трубы: ЦО, ГВС и
 * вентиляция. Труба рассчитывается только если по ней есть расход, поэтому
 * участок без нагрузки ГВС не получает диаметр ГВС и наоборот.
 */
function buildEdgeResult(
  edge: AppEdge,
  from: AppNode,
  to: AppNode,
  load: Load,
  settings: ProjectSettings,
): EdgeResult {
  const length = edge.data?.length ?? DEFAULT_PIPE_LENGTH
  const networks: NetworkResult[] = []
  let severity: CalcSeverity = 'ok'

  for (const network of NETWORK_KINDS) {
    const q = networkLoad(load, network)
    const flow = flowForNetwork(network, q, settings) * settings.reserve
    if (!(flow > 0)) continue

    const volumeFlow = (flow * 1000) / settings.density
    const manualDn =
      network === 'heating'
        ? (edge.data?.manualDnHeating ?? null)
        : network === 'dhw'
          ? (edge.data?.manualDnDHW ?? null)
          : (edge.data?.manualDnVentilation ?? null)

    const sizing = sizePipe(
      volumeFlow,
      settings,
      manualDn,
      networkTemperature(network, settings),
    )
    const hydraulics = computeHydraulics(
      sizing.velocity,
      sizing.inner,
      length,
      settings,
      networkTemperature(network, settings),
    )

    severity = worstSeverity(severity, sizing.severity)
    networks.push({
      network,
      q,
      flow,
      volumeFlow,
      dn: sizing.dn,
      outerDiameter: sizing.outer,
      wallThickness: sizing.wall,
      innerDiameter: sizing.inner,
      velocity: sizing.velocity,
      reynolds: hydraulics.reynolds,
      frictionFactor: hydraulics.frictionFactor,
      specificLoss: hydraulics.specificLoss,
      pressureDrop: hydraulics.pressureDrop,
      manual: manualDn != null,
      severity: sizing.severity,
      messages: sizing.messages,
    })
  }

  const messages: string[] = []
  if (networks.length === 0) {
    severity = 'warning'
    messages.push('Нулевой расход на участке: нагрузки не заданы')
  }

  return {
    edgeId: edge.id,
    fromNodeId: from.id,
    fromName: nodeDisplayName(from),
    toNodeId: to.id,
    toName: nodeDisplayName(to),
    length,
    networks,
    severity,
    messages,
  }
}

export function calculateProject(project: Project): CalcResult {
  const settings = project.settings
  const errors: string[] = []
  const warnings: string[] = []
  const calculatedAt = new Date().toISOString()

  // Комментарии — элементы оформления, в гидравлике не участвуют.
  const calcNodes = project.nodes.filter((node) => node.type !== 'comment')
  const nodeById = new Map(calcNodes.map((node) => [node.id, node]))
  // Иллюстративные связи показываются на схеме, но в гидравлику не входят.
  const calcEdges = project.edges.filter(
    (edge) => edge.data?.kind !== 'illustration',
  )
  const edgeById = new Map(calcEdges.map((edge) => [edge.id, edge]))
  const consumerNodes = calcNodes.filter(
    (node): node is ConsumerNodeType => node.type === 'consumer',
  )

  const consumerLoads = new Map<string, Load>()
  for (const node of consumerNodes) {
    const inputLoads = [
      { value: node.data.qHeating, label: 'отопления' },
      { value: node.data.qDHW, label: 'ГВС' },
      { value: node.data.qVentilation, label: 'вентиляции' },
    ]
    for (const load of inputLoads) {
      if (load.value < 0) {
        errors.push(
          `Потребитель «${nodeDisplayName(node)}»: нагрузка ${load.label} не может быть отрицательной`,
        )
      }
    }

    const qDHW = powerToKw(node.data.qDHW, settings)
    consumerLoads.set(node.id, {
      qHeating: powerToKw(node.data.qHeating, settings),
      qDHW,
      qDHWMax: qDHW * Math.max(0, dhwCoefficient(node.data.kDHW)),
      qVentilation: powerToKw(node.data.qVentilation, settings),
    })
  }

  const totalHeating = [...consumerLoads.values()].reduce((sum, item) => sum + item.qHeating, 0)
  const totalDHW = [...consumerLoads.values()].reduce((sum, item) => sum + item.qDHW, 0)
  const totalDHWMax = [...consumerLoads.values()].reduce(
    (sum, item) => sum + item.qDHWMax,
    0,
  )
  const totalVentilation = [...consumerLoads.values()].reduce(
    (sum, item) => sum + item.qVentilation,
    0,
  )
  const usedNetworks: NetworkKind[] = []
  if (totalHeating > 0) usedNetworks.push('heating')
  if (totalDHWMax > 0) usedNetworks.push('dhw')
  if (totalVentilation > 0) usedNetworks.push('ventilation')

  const dtHeating = settings.tSupply - settings.tReturn
  const dtDHW = settings.tDHWSupply - settings.tDHWCold
  const dtVentilation = settings.tVentSupply - settings.tVentReturn

  if (totalHeating > 0 && !(dtHeating > 0)) {
    errors.push(
      'Температурный график отопления задан неверно: подача должна быть выше обратки',
    )
  }
  if (totalDHWMax > 0 && !(dtDHW > 0)) {
    errors.push('Температуры ГВС заданы неверно: подача должна быть выше холодной воды')
  }
  if (totalVentilation > 0 && !(dtVentilation > 0)) {
    errors.push(
      'Температурный график вентиляции задан неверно: подача должна быть выше обратки',
    )
  }
  if (!(settings.maxVelocity > 0)) {
    errors.push('Допустимая скорость должна быть больше нуля')
  }
  if (!(settings.maxSpecificFriction >= 0)) {
    errors.push('Максимальные удельные потери на трение не могут быть отрицательными')
  }
  if (!(settings.minVelocity >= 0)) {
    errors.push('Минимальная скорость не может быть отрицательной')
  }
  if (settings.minVelocity > settings.maxVelocity) {
    errors.push('Минимальная скорость не может быть выше максимальной')
  }
  if (!(settings.density > 0)) {
    errors.push('Плотность теплоносителя должна быть больше нуля')
  }
  if (!(settings.reserve > 0)) {
    errors.push('Коэффициент запаса должен быть больше нуля')
  }
  if (calcNodes.length === 0) {
    errors.push('Схема пуста: добавьте источник тепла и потребителей')
  }

  if (errors.length > 0) {
    return {
      edges: [],
      consumers: [],
      totalHeating: 0,
      totalDHW: 0,
      totalDHWMax: 0,
      totalVentilation: 0,
      totalFlowHeating: 0,
      totalFlowDHW: 0,
      totalFlowVentilation: 0,
      totalFlow: 0,
      networks: [],
      piezometry: [],
      errors,
      warnings,
      calculatedAt,
    }
  }

  const adjacency = new Map<string, { edgeId: string; other: string }[]>()
  for (const node of calcNodes) adjacency.set(node.id, [])

  for (const edge of calcEdges) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) {
      errors.push('Связь ссылается на несуществующий элемент схемы')
      continue
    }
    adjacency.get(edge.source)!.push({ edgeId: edge.id, other: edge.target })
    adjacency.get(edge.target)!.push({ edgeId: edge.id, other: edge.source })
  }

  const visited = new Set<string>()
  const components: string[][] = []
  for (const node of calcNodes) {
    if (visited.has(node.id)) continue
    const stack = [node.id]
    const component: string[] = []
    visited.add(node.id)
    while (stack.length > 0) {
      const id = stack.pop()!
      component.push(id)
      for (const link of adjacency.get(id) ?? []) {
        if (!visited.has(link.other)) {
          visited.add(link.other)
          stack.push(link.other)
        }
      }
    }
    components.push(component)
  }

  const edgeResults: EdgeResult[] = []
  const connectedNodes = new Set<string>()
  // Для каждой ветки — связь с родительским узлом: по ней строится путь от источника.
  const treeParent = new Map<string, { nodeId: string; edgeId: string }>()

  for (const component of components) {
    const sources = component.filter((id) => nodeById.get(id)!.type === 'source')
    const names = component.map((id) => nodeDisplayName(nodeById.get(id)!)).join(', ')

    if (sources.length === 0) {
      errors.push(`Сеть без источника тепла: ${names}`)
      continue
    }
    if (sources.length > 1) {
      errors.push(
        `В одной сети несколько источников тепла (${sources
          .map((id) => nodeDisplayName(nodeById.get(id)!))
          .join(', ')}). В схеме должен быть один источник тепла`,
      )
      continue
    }

    const sourceId = sources[0]
    const sourceName = nodeDisplayName(nodeById.get(sourceId)!)

    const order: string[] = []
    const parent = new Map<string, { nodeId: string; edgeId: string }>()
    const oriented = new Map<string, { from: string; to: string }>()
    const treeEdges = new Set<string>()
    const cycleEdges = new Set<string>()
    const seen = new Set([sourceId])
    const queue = [sourceId]

    while (queue.length > 0) {
      const current = queue.shift()!
      order.push(current)
      connectedNodes.add(current)
      for (const link of adjacency.get(current) ?? []) {
        if (!seen.has(link.other)) {
          seen.add(link.other)
          parent.set(link.other, { nodeId: current, edgeId: link.edgeId })
          oriented.set(link.edgeId, { from: current, to: link.other })
          treeEdges.add(link.edgeId)
          queue.push(link.other)
        } else if (!treeEdges.has(link.edgeId)) {
          cycleEdges.add(link.edgeId)
        }
      }
    }

    if (cycleEdges.size > 0) {
      errors.push(
        `В сети «${sourceName}» обнаружен замкнутый контур. Расчёт кольцевых сетей не поддерживается`,
      )
    }

    for (const [childId, link] of parent) {
      treeParent.set(childId, link)
    }

    const loads = new Map<string, Load>()
    for (const id of component) {
      const node = nodeById.get(id)!
      if (node.type === 'consumer') {
        loads.set(id, { ...(consumerLoads.get(id) ?? emptyLoad()) })
      } else {
        loads.set(id, emptyLoad())
      }
    }

    const edgeLoads = new Map<string, Load>()
    for (let index = order.length - 1; index >= 0; index -= 1) {
      const id = order[index]
      const parentLink = parent.get(id)
      if (!parentLink) continue
      const load = loads.get(id)!
      edgeLoads.set(parentLink.edgeId, { ...load })
      const parentLoad = loads.get(parentLink.nodeId)!
      parentLoad.qHeating += load.qHeating
      parentLoad.qDHW += load.qDHW
      parentLoad.qDHWMax += load.qDHWMax
      parentLoad.qVentilation += load.qVentilation
    }

    for (const [edgeId, direction] of oriented) {
      const edge = edgeById.get(edgeId)
      if (!edge) continue
      const load = edgeLoads.get(edgeId) ?? emptyLoad()
      edgeResults.push(
        buildEdgeResult(
          edge,
          nodeById.get(direction.from)!,
          nodeById.get(direction.to)!,
          load,
          settings,
        ),
      )
    }

    for (const edgeId of cycleEdges) {
      const edge = edgeById.get(edgeId)
      if (!edge) continue
      const from = nodeById.get(edge.source)!
      const to = nodeById.get(edge.target)!
      edgeResults.push({
        edgeId,
        fromNodeId: from.id,
        fromName: nodeDisplayName(from),
        toNodeId: to.id,
        toName: nodeDisplayName(to),
        length: edge.data?.length ?? DEFAULT_PIPE_LENGTH,
        networks: [],
        severity: 'error',
        messages: ['Участок входит в замкнутый контур — расчёт невозможен'],
      })
    }
  }

  const edgeOrder = new Map(calcEdges.map((edge, index) => [edge.id, index]))
  edgeResults.sort(
    (a, b) => (edgeOrder.get(a.edgeId) ?? 0) - (edgeOrder.get(b.edgeId) ?? 0),
  )

  const edgeResultById = new Map(edgeResults.map((item) => [item.edgeId, item]))

  const buildPiezometrySeries = (
    consumer: ConsumerResult,
    network: NetworkKind,
  ): PiezometrySeries | null => {
    const heads = networkSourceHeads(network, settings)
    const chain: { edgeId: string; nodeId: string }[] = []
    let current = consumer.nodeId
    let guard = 0
    while (guard <= calcNodes.length) {
      const link = treeParent.get(current)
      if (!link) break
      chain.push({ edgeId: link.edgeId, nodeId: current })
      current = link.nodeId
      guard += 1
    }
    if (chain.length === 0) return null
    chain.reverse()

    const startName = nodeDisplayName(nodeById.get(current)!)
    const points: PiezometryPoint[] = [
      {
        nodeId: current,
        name: startName,
        distance: 0,
        sectionLoss: 0,
        totalLoss: 0,
        headSupply: heads.supply,
        headReturn: heads.return,
        available: heads.supply - heads.return,
      },
    ]

    let distance = 0
    let totalLoss = 0
    for (const step of chain) {
      const edgeResult = edgeResultById.get(step.edgeId)
      distance += edgeResult?.length ?? 0
      const section = edgeResult ? findNetwork(edgeResult, network) : null
      const sectionLoss = section ? section.pressureDrop / 1000 : 0
      totalLoss += sectionLoss
      const lossHead = headFromPressure(totalLoss, settings.density)
      const headSupply = heads.supply - lossHead
      const headReturn = heads.return + lossHead
      points.push({
        nodeId: step.nodeId,
        name: nodeDisplayName(nodeById.get(step.nodeId)!),
        distance,
        sectionLoss,
        totalLoss,
        headSupply,
        headReturn,
        available: headSupply - headReturn,
      })
    }

    return { network, consumerId: consumer.nodeId, consumerName: consumer.name, points }
  }

  const consumers: ConsumerResult[] = consumerNodes.map((node) => {
    const load = consumerLoads.get(node.id) ?? emptyLoad()
    const flow = flowFromLoad(load, settings)
    return {
      nodeId: node.id,
      name: nodeDisplayName(node),
      consumerType: node.data.consumerType,
      qHeating: load.qHeating,
      qDHW: load.qDHW,
      qDHWMax: load.qDHWMax,
      kDHW: dhwCoefficient(node.data.kDHW),
      qVentilation: load.qVentilation,
      flowHeating: flow.h,
      flowDHW: flow.d,
      flowVentilation: flow.v,
      flowTotal: flow.h + flow.d + flow.v,
      connected: connectedNodes.has(node.id),
    }
  })

  for (const consumer of consumers) {
    if (!consumer.connected) {
      warnings.push(`Потребитель «${consumer.name}» не подключён к источнику тепла`)
    }
    if (consumer.qHeating <= 0 && consumer.qDHW <= 0 && consumer.qVentilation <= 0) {
      warnings.push(`Потребитель «${consumer.name}»: тепловые нагрузки не заданы`)
    }
    if (consumer.qDHW > 0 && !(consumer.kDHW > 0)) {
      warnings.push(
        `Потребитель «${consumer.name}»: коэффициент k ГВС должен быть больше нуля`,
      )
    }
  }

  const totalFlowHeating = consumers.reduce((sum, item) => sum + item.flowHeating, 0)
  const totalFlowDHW = consumers.reduce((sum, item) => sum + item.flowDHW, 0)
  const totalFlowVentilation = consumers.reduce(
    (sum, item) => sum + item.flowVentilation,
    0,
  )

  const piezometry: PiezometrySeries[] = []
  for (const network of usedNetworks) {
    const heads = networkSourceHeads(network, settings)
    if (!(heads.supply > heads.return)) {
      warnings.push(
        `Напор в подаче на источнике (${NETWORK_LABELS[network]}) должен быть больше напора в обратке — иначе пьезометрический график некорректен`,
      )
    }
    for (const consumer of consumers) {
      if (!consumer.connected) continue
      const series = buildPiezometrySeries(consumer, network)
      if (!series) continue
      piezometry.push(series)

      const end = series.points[series.points.length - 1]
      if (networkLoad(consumer, network) > 0 && end.available < 0) {
        const deficitHead = -end.available
        const deficitPressure = (deficitHead * settings.density * GRAVITY) / 1000
        warnings.push(
          `Недостаточный напор у потребителя «${consumer.name}» (${NETWORK_LABELS[network]}): ` +
            `не хватает ${fmt(deficitHead, 2)} м (${fmt(deficitPressure, 2)} кПа). ` +
            'Увеличьте напор на источнике или диаметр труб на магистрали',
        )
      }
    }
  }

  return {
    edges: edgeResults,
    consumers,
    totalHeating,
    totalDHW,
    totalDHWMax,
    totalVentilation,
    totalFlowHeating,
    totalFlowDHW,
    totalFlowVentilation,
    totalFlow: totalFlowHeating + totalFlowDHW + totalFlowVentilation,
    networks: usedNetworks,
    piezometry,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    calculatedAt,
  }
}
