import type { Edge, Node } from '@xyflow/react'

export type ConsumerType =
  | 'residential'
  | 'public'
  | 'educational'
  | 'industrial'
  | 'kindergarten'
  | 'bathhouse'
  | 'swimmingPool'

export type PowerUnit = 'kW' | 'Gcal'

/**
 * Тип тепловой сети. Отопление (ЦО), горячее водоснабжение (ГВС) и
 * вентиляция (ВЕНТ) — это независимые сети, которые прокладываются по одной
 * трассе.
 */
export type NetworkKind = 'heating' | 'dhw' | 'ventilation'

/** Какие сети показывать на схеме: все, только ЦО, ГВС или вентиляцию. */
export type NetworkView = 'both' | NetworkKind

/** Подписи на холсте: полные результаты или только диаметры и длины. */
export type CanvasResultMode = 'full' | 'fullNoLength' | 'compact' | 'dn'

/** В каких единицах пользователь вводит напоры на источнике. */
export type HeadInputUnit = 'm' | 'atm'

export interface ProjectSettings {
  unit: PowerUnit
  headUnit: HeadInputUnit
  tSupply: number
  tReturn: number
  tDHWSupply: number
  tDHWCold: number
  tVentSupply: number
  tVentReturn: number
  /** Напор в подающем трубопроводе отопления на источнике, м вод. ст. */
  headSupply: number
  /** Напор в обратном трубопроводе отопления на источнике, м вод. ст. */
  headReturn: number
  /** Напор в подающем трубопроводе ГВС на источнике, м вод. ст. */
  headSupplyDHW: number
  /** Напор в обратном трубопроводе ГВС на источнике, м вод. ст. */
  headReturnDHW: number
  /** Напор в подающем трубопроводе вентиляции на источнике, м вод. ст. */
  headSupplyVent: number
  /** Напор в обратном трубопроводе вентиляции на источнике, м вод. ст. */
  headReturnVent: number
  maxVelocity: number
  /** Минимально допустимая скорость, м/с. */
  minVelocity: number
  /** Максимальные удельные потери на трение, кгс/м²·м; 0 — без ограничения. */
  maxSpecificFriction: number
  /** Радиус магнитного выравнивания узлов, px. */
  snapRadius: number
  reserve: number
  density: number
  roughness: number
  localLossShare: number
}

export interface SourceData extends Record<string, unknown> {
  kind: 'source'
  name: string
}

export interface ConsumerData extends Record<string, unknown> {
  kind: 'consumer'
  name: string
  consumerType: ConsumerType
  qHeating: number
  qDHW: number
  /** Коэффициент перехода от средней нагрузки ГВС к максимальной. */
  kDHW: number
  qVentilation: number
}

export interface JunctionData extends Record<string, unknown> {
  kind: 'junction'
  name: string
}

/** Текстовый комментарий на холсте: не узел схемы и не участвует в расчёте. */
export interface CommentData extends Record<string, unknown> {
  kind: 'comment'
  text: string
  /** Печатать комментарий на схеме в PDF. */
  printInPdf?: boolean
  /** Закрепить комментарий на холсте без перемещения и редактирования. */
  locked?: boolean
}

export type EdgeKind = 'pipe' | 'illustration'

/**
 * Участок трассы. По одной трассе прокладываются независимые трубы —
 * ЦО, ГВС и вентиляция, поэтому диаметр задаётся для каждой сети отдельно.
 * Иллюстративная связь рисуется пунктиром и в расчёте не участвует.
 */
export interface PipeData extends Record<string, unknown> {
  kind?: EdgeKind
  /** Проектируемый участок: выделяется цветом и толстой линией. */
  highlighted?: boolean
  highlightColor?: string
  /** Не показывать на схеме поясняющую карточку с результатами расчёта. */
  hideResultsOnCanvas?: boolean
  /** Ручное смещение середины траектории, в координатах схемы. */
  routeOffset?: { x: number; y: number }
  /** Смещение плашки с результатами относительно её места на связи. */
  labelOffset?: { x: number; y: number }
  manualDnHeating: number | null
  manualDnDHW: number | null
  manualDnVentilation: number | null
  length: number
}

export type SourceNodeType = Node<SourceData, 'source'>
export type ConsumerNodeType = Node<ConsumerData, 'consumer'>
export type JunctionNodeType = Node<JunctionData, 'junction'>
export type CommentNodeType = Node<CommentData, 'comment'>

export type AppNode =
  | SourceNodeType
  | ConsumerNodeType
  | JunctionNodeType
  | CommentNodeType
export type AppEdge = Edge<PipeData>

export interface Project {
  version: 1
  id: string
  name: string
  createdAt: string
  updatedAt: string
  settings: ProjectSettings
  nodes: AppNode[]
  edges: AppEdge[]
  /** Необязательная подложка холста в виде data URL. В PDF не экспортируется. */
  backgroundImage?: string | null
  /** Масштаб подложки в процентах: 100 — по области схемы, до 1000. */
  backgroundScale?: number
  /** Прозрачность подложки, %: 0 — непрозрачная, 100 — полностью прозрачная. */
  backgroundTransparency?: number
}

export type CalcSeverity = 'ok' | 'warning' | 'error'

/** Результат расчёта одной трубы (одной сети) на участке. */
export interface NetworkResult {
  network: NetworkKind
  /** Тепловая нагрузка, переносимая трубой, кВт. */
  q: number
  /** Расчётный расход с коэффициентом запаса, т/ч. */
  flow: number
  /** Объёмный расход, м³/ч. */
  volumeFlow: number
  dn: number | null
  outerDiameter: number | null
  wallThickness: number | null
  innerDiameter: number | null
  velocity: number | null
  reynolds: number
  frictionFactor: number
  specificLoss: number
  pressureDrop: number
  manual: boolean
  severity: CalcSeverity
  messages: string[]
}

/** Результат расчёта участка трассы: до трёх труб (ЦО, ГВС и вентиляция). */
export interface EdgeResult {
  edgeId: string
  fromNodeId: string
  fromName: string
  toNodeId: string
  toName: string
  length: number
  networks: NetworkResult[]
  severity: CalcSeverity
  messages: string[]
}

export interface ConsumerResult {
  nodeId: string
  name: string
  consumerType: ConsumerType
  qHeating: number
  /** Средняя нагрузка ГВС, кВт. */
  qDHW: number
  /** Максимальная нагрузка ГВС (qDHW · kDHW), кВт. */
  qDHWMax: number
  kDHW: number
  qVentilation: number
  flowHeating: number
  flowDHW: number
  flowVentilation: number
  flowTotal: number
  connected: boolean
}

/** Точка пьезометрического графика — узел на пути от источника до потребителя. */
export interface PiezometryPoint {
  nodeId: string
  name: string
  /** Длина пути от источника до узла, м. */
  distance: number
  /** Потери на участке, которым узел подключён к предыдущему, кПа. */
  sectionLoss: number
  /** Суммарные потери от источника до узла в этой сети, кПа. */
  totalLoss: number
  /** Напор в подающем трубопроводе в узле, м вод. ст. */
  headSupply: number
  /** Напор в обратном трубопроводе в узле, м вод. ст. */
  headReturn: number
  /** Располагаемый напор в узле, м вод. ст. */
  available: number
}

/** Пьезометрический график по расчётной магистрали до одного потребителя. */
export interface PiezometrySeries {
  /** Сеть, для которой построена магистраль. */
  network: NetworkKind
  consumerId: string
  consumerName: string
  points: PiezometryPoint[]
}

export interface CalcResult {
  edges: EdgeResult[]
  consumers: ConsumerResult[]
  totalHeating: number
  totalDHW: number
  totalDHWMax: number
  totalVentilation: number
  totalFlowHeating: number
  totalFlowDHW: number
  totalFlowVentilation: number
  totalFlow: number
  /** Сети, которые участвуют в расчёте (есть нагрузки). */
  networks: NetworkKind[]
  /** Магистрали до потребителей для пьезометрических графиков. */
  piezometry: PiezometrySeries[]
  errors: string[]
  warnings: string[]
  calculatedAt: string
}

export interface Notice {
  kind: 'info' | 'error'
  text: string
}
