import { Position } from '@xyflow/react'
import {
  CONSUMER_TYPE_LABELS,
  NETWORK_LABELS,
  UNIT_LABELS,
} from '../constants'
import type {
  AppEdge,
  AppNode,
  CalcResult,
  CanvasResultMode,
  NetworkKind,
  NetworkView,
  Project,
  SourceNodeType,
  ConsumerNodeType,
  JunctionNodeType,
  CommentNodeType,
} from '../types'
import { buildEdgeLabels } from './canvasLabels'
import type { LabelLine } from './canvasLabels'
import type { SaveOutcome, SaveTarget } from './fileIO'
import { fmtLoadValue, fmtValue } from './format'
import { computePipeGeometry } from './pipeGeometry'
import type { Point } from './pipeGeometry'

/**
 * Оформление по эталону заказчика:
 * - геометрия уменьшена в 2 раза;
 * - весь текст — PSM_PROFIL (ISOCPEUR), высота 5, ширина 0.8;
 * - текст лежит на слое PROFILE-TABLE;
 * - рамки узлов без заливки, обычные трубы — тонкие серые.
 */
const DRAW_SCALE = 0.5
const TEXT_HEIGHT = 5
const TEXT_WIDTH_FACTOR = 0.8
const TEXT_LAYER = 'PROFILE-TABLE'
const TEXT_STYLE = 'PSM_PROFIL'

const LAYERS = {
  edges: 'EDGES',
  nodes: 'NODES',
  labels: 'LABELS',
  text: TEXT_LAYER,
  comments: 'COMMENTS',
} as const

const ACI = {
  red: 1,
  blue: 5,
  green: 3,
  magenta: 6,
  orange: 30,
  gray: 8,
  lightGray: 254,
} as const

/** UTF-8 → Windows-1251: R12 DXF хранит кириллицу в кодовой странице ANSI_1251. */
const CP1251_EXTRA: Record<string, number> = {
  'Ё': 0xa8,
  'ё': 0xb8,
  '«': 0xab,
  '»': 0xbb,
  '№': 0xb9,
  '·': 0xb7,
  '—': 0x97,
  '–': 0x96,
  '…': 0x85,
  '°': 0xb0,
  '²': 0xb2,
  '³': 0xb3,
  '©': 0xa9,
}

const CP1251_REPLACEMENTS: Record<string, string> = {
  'Δ': 'd',
  'Σ': 'S',
  'Ø': '%%c',
  'λ': 'l',
  '≥': '>=',
  '≤': '<=',
  '±': '+/-',
  '×': 'x',
  '→': '->',
  '←': '<-',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
}

function cp1251Byte(char: string): number {
  const code = char.codePointAt(0) ?? 0
  if (code < 128) return code
  if (code >= 0x410 && code <= 0x44f) return 0xc0 + (code - 0x410)
  return CP1251_EXTRA[char] ?? 0x3f
}

export function encodeCp1251(text: string): Uint8Array {
  const normalized = Array.from(text, (char) => CP1251_REPLACEMENTS[char] ?? char).join('')
  const bytes: number[] = []
  for (const char of normalized) {
    bytes.push(cp1251Byte(char))
  }
  return Uint8Array.from(bytes)
}

function num(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Number(value.toFixed(4)).toString()
}

function singleLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim()
}

class DxfWriter {
  private parts: string[] = []

  add(code: number | string, value: string | number): void {
    this.parts.push(String(code).padStart(3, ' '), String(value))
  }

  toString(): string {
    return `${this.parts.join('\r\n')}\r\n`
  }
}

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

const EMPTY_BOUNDS: Bounds = {
  minX: Number.POSITIVE_INFINITY,
  minY: Number.POSITIVE_INFINITY,
  maxX: Number.NEGATIVE_INFINITY,
  maxY: Number.NEGATIVE_INFINITY,
}

function track(bounds: Bounds, x: number, y: number): void {
  if (x < bounds.minX) bounds.minX = x
  if (x > bounds.maxX) bounds.maxX = x
  if (y < bounds.minY) bounds.minY = y
  if (y > bounds.maxY) bounds.maxY = y
}

/** Координата X из системы холста в систему DXF. */
function outX(x: number): number {
  return x * DRAW_SCALE
}

/** Координата Y из системы холста в систему DXF (ось Y направлена вверх). */
function outY(y: number): number {
  return -y * DRAW_SCALE
}

function trackPoint(bounds: Bounds, x: number, y: number): void {
  track(bounds, outX(x), outY(y))
}

interface LineOptions {
  color?: number
  dashed?: boolean
}

function addLine(
  writer: DxfWriter,
  bounds: Bounds,
  a: Point,
  b: Point,
  layer: string,
  options: LineOptions = {},
): void {
  writer.add(0, 'LINE')
  writer.add(8, layer)
  if (options.color !== undefined) writer.add(62, options.color)
  if (options.dashed) writer.add(6, 'DASHED')
  writer.add(10, num(outX(a.x)))
  writer.add(20, num(outY(a.y)))
  writer.add(30, 0)
  writer.add(11, num(outX(b.x)))
  writer.add(21, num(outY(b.y)))
  writer.add(31, 0)
  trackPoint(bounds, a.x, a.y)
  trackPoint(bounds, b.x, b.y)
}

function addRect(
  writer: DxfWriter,
  bounds: Bounds,
  x: number,
  y: number,
  width: number,
  height: number,
  layer: string,
  options: LineOptions = {},
): void {
  addLine(writer, bounds, { x, y }, { x: x + width, y }, layer, options)
  addLine(
    writer,
    bounds,
    { x: x + width, y },
    { x: x + width, y: y + height },
    layer,
    options,
  )
  addLine(
    writer,
    bounds,
    { x: x + width, y: y + height },
    { x, y: y + height },
    layer,
    options,
  )
  addLine(writer, bounds, { x, y: y + height }, { x, y }, layer, options)
}

function addSolid(
  writer: DxfWriter,
  bounds: Bounds,
  points: Point[],
  layer: string,
  color: number,
): void {
  const fill = [...points]
  while (fill.length < 4) fill.push(fill[fill.length - 1])
  // В SOLID третья и четвёртая точки задаются в обратном порядке.
  const ordered = [fill[0], fill[1], fill[3], fill[2]]
  writer.add(0, 'SOLID')
  writer.add(8, layer)
  writer.add(62, color)
  ordered.forEach((point, index) => {
    writer.add(10 + index, num(outX(point.x)))
    writer.add(20 + index, num(outY(point.y)))
    writer.add(30 + index, 0)
    trackPoint(bounds, point.x, point.y)
  })
}

/**
 * В DXF R12 нет веса линии (код 370 не поддерживается). Проектируемый участок
 * рисуется залитой полосой, чтобы в AutoCAD он выглядел толстым.
 */
function addThickSegment(
  writer: DxfWriter,
  bounds: Bounds,
  a: Point,
  b: Point,
  layer: string,
  color: number,
  width = 0.7,
): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (length < 0.01) return
  const half = (width / DRAW_SCALE) / 2
  const px = (-dy / length) * half
  const py = (dx / length) * half
  addSolid(
    writer,
    bounds,
    [
      { x: a.x + px, y: a.y + py },
      { x: b.x + px, y: b.y + py },
      { x: b.x - px, y: b.y - py },
      { x: a.x - px, y: a.y - py },
    ],
    layer,
    color,
  )
}

function addCircle(
  writer: DxfWriter,
  bounds: Bounds,
  center: Point,
  radius: number,
  layer: string,
  options: LineOptions = {},
): void {  writer.add(0, 'CIRCLE')
  writer.add(8, layer)
  if (options.color !== undefined) writer.add(62, options.color)
  writer.add(10, num(outX(center.x)))
  writer.add(20, num(outY(center.y)))
  writer.add(30, 0)
  writer.add(40, num(radius * DRAW_SCALE))
  track(bounds, outX(center.x - radius), outY(center.y - radius))
  track(bounds, outX(center.x + radius), outY(center.y + radius))
}

function addArc(
  writer: DxfWriter,
  bounds: Bounds,
  center: Point,
  radius: number,
  startAngle: number,
  endAngle: number,
  layer: string,
  options: LineOptions = {},
): void {
  writer.add(0, 'ARC')
  writer.add(8, layer)
  if (options.color !== undefined) writer.add(62, options.color)
  writer.add(10, num(outX(center.x)))
  writer.add(20, num(outY(center.y)))
  writer.add(30, 0)
  writer.add(40, num(radius * DRAW_SCALE))
  writer.add(50, num(startAngle))
  writer.add(51, num(endAngle))
  track(bounds, outX(center.x - radius), outY(center.y - radius))
  track(bounds, outX(center.x + radius), outY(center.y + radius))
}

function charWidth(char: string): number {
  if (char === ' ') return 0.28
  if ('..,:;|·'.includes(char)) return 0.3
  if (/[A-ZА-ЯЁ]/.test(char)) return 0.66
  if (/[a-zа-яё]/.test(char)) return 0.52
  if (/[0-9]/.test(char)) return 0.56
  return 0.58
}

function textWidth(text: string, height: number, bold = false): number {
  let factor = 0
  for (const char of text) factor += charWidth(char)
  return factor * height * (bold ? 1.04 : 1)
}

/**
 * Добавляет строку текста эталонным стилем. `layoutHeight` задаёт положение
 * базовой линии по прежней раскладке холста; сам текст всегда высотой 5.
 */
function addText(
  writer: DxfWriter,
  bounds: Bounds,
  x: number,
  yTop: number,
  text: string,
  layoutHeight: number,
): void {
  const value = singleLine(text)
  if (!value) return
  const xOut = outX(x)
  const baseline = outY(yTop + layoutHeight)
  writer.add(0, 'TEXT')
  writer.add(8, TEXT_LAYER)
  writer.add(10, num(xOut))
  writer.add(20, num(baseline))
  writer.add(30, 0)
  writer.add(40, TEXT_HEIGHT)
  writer.add(1, value)
  writer.add(7, TEXT_STYLE)
  writer.add(41, TEXT_WIDTH_FACTOR)
  writer.add(72, 0)
  const width = textWidth(value, TEXT_HEIGHT) * TEXT_WIDTH_FACTOR
  track(bounds, xOut, baseline)
  track(bounds, xOut + width, baseline + TEXT_HEIGHT)
}

function wrapText(text: string, maxWidth: number, height: number, bold = false): string[] {
  const words = singleLine(text).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (current && textWidth(candidate, height, bold) > maxWidth) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawArrow(
  writer: DxfWriter,
  bounds: Bounds,
  tip: Point,
  from: Point,
  color: number,
  size: number,
): void {
  const dx = tip.x - from.x
  const dy = tip.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 0.01) return
  const ux = dx / length
  const uy = dy / length
  const base = { x: tip.x - ux * size, y: tip.y - uy * size }
  const left = { x: base.x - uy * size * 0.45, y: base.y + ux * size * 0.45 }
  const right = { x: base.x + uy * size * 0.45, y: base.y - ux * size * 0.45 }
  addSolid(writer, bounds, [tip, left, right], LAYERS.edges, color)
}

interface Anchor {
  point: Point
  position: Position
}

const SOURCE_NODE_HANDLES: Record<string, { position: Position; fraction: number }> = {
  out: { position: Position.Right, fraction: 0.32 },
  'out-right-2': { position: Position.Right, fraction: 0.68 },
  'out-left': { position: Position.Left, fraction: 0.32 },
  'out-left-2': { position: Position.Left, fraction: 0.68 },
  'out-top': { position: Position.Top, fraction: 0.32 },
  'out-top-2': { position: Position.Top, fraction: 0.68 },
  'out-bottom': { position: Position.Bottom, fraction: 0.32 },
  'out-bottom-2': { position: Position.Bottom, fraction: 0.68 },
}

const CONSUMER_SOURCE_HANDLES: Record<string, { position: Position; fraction: number }> = {
  out: { position: Position.Right, fraction: 0.68 },
  'l-out': { position: Position.Left, fraction: 0.68 },
  't-out': { position: Position.Top, fraction: 0.68 },
  'b-out': { position: Position.Bottom, fraction: 0.68 },
}

const JUNCTION_SOURCE_HANDLES: Record<string, { position: Position; fraction: number }> = {
  r: { position: Position.Right, fraction: 0.68 },
  'l-out': { position: Position.Left, fraction: 0.68 },
  't-out': { position: Position.Top, fraction: 0.68 },
  b: { position: Position.Bottom, fraction: 0.68 },
}

const CONSUMER_TARGET_HANDLES: Record<string, { position: Position; fraction: number }> = {
  in: { position: Position.Left, fraction: 0.32 },
  'r-in': { position: Position.Right, fraction: 0.32 },
  't-in': { position: Position.Top, fraction: 0.32 },
  'b-in': { position: Position.Bottom, fraction: 0.32 },
}

const JUNCTION_TARGET_HANDLES: Record<string, { position: Position; fraction: number }> = {
  l: { position: Position.Left, fraction: 0.32 },
  'r-in': { position: Position.Right, fraction: 0.32 },
  t: { position: Position.Top, fraction: 0.32 },
  b: { position: Position.Bottom, fraction: 0.32 },
}

function nodeSize(node: AppNode): { width: number; height: number } {
  const measured = (node as AppNode & {
    measured?: { width?: number; height?: number }
  }).measured
  const fallback =
    node.type === 'source'
      ? { width: 190, height: 62 }
      : node.type === 'consumer'
        ? { width: 212, height: 130 }
        : node.type === 'junction'
          ? {
              width: Math.max(
                104,
                8 + 26 + 8 + textWidth(String(node.data.name || 'Узел'), 12) + 14,
              ),
              height: 44,
            }
          : { width: 240, height: 150 }
  return {
    width: measured?.width && measured.width > 0 ? measured.width : fallback.width,
    height: measured?.height && measured.height > 0 ? measured.height : fallback.height,
  }
}

function anchorOnNode(
  node: AppNode,
  handle: string | null | undefined,
  kind: 'source' | 'target',
): Anchor {
  const size = nodeSize(node)
  const map =
    kind === 'source'
      ? node.type === 'source'
        ? SOURCE_NODE_HANDLES
        : node.type === 'consumer'
          ? CONSUMER_SOURCE_HANDLES
          : JUNCTION_SOURCE_HANDLES
      : node.type === 'consumer'
        ? CONSUMER_TARGET_HANDLES
        : JUNCTION_TARGET_HANDLES
  const spec =
    (handle ? map[handle] : undefined) ??
    (kind === 'source'
      ? { position: Position.Right, fraction: 0.5 }
      : { position: Position.Left, fraction: 0.5 })
  const { position, fraction } = spec
  let x = node.position.x
  let y = node.position.y
  if (position === Position.Left) y += size.height * fraction
  else if (position === Position.Right) {
    x += size.width
    y += size.height * fraction
  } else if (position === Position.Top) x += size.width * fraction
  else {
    x += size.width * fraction
    y += size.height
  }
  return { point: { x, y }, position }
}

function highlightAci(hex: string | undefined): number {
  switch ((hex ?? '#dc2626').toLowerCase()) {
    case '#ea580c':
    case '#d97706':
      return ACI.orange
    case '#16a34a':
      return ACI.green
    case '#2563eb':
      return ACI.blue
    case '#7c3aed':
      return ACI.magenta
    default:
      return ACI.red
  }
}

function edgeColor(edge: AppEdge): number {
  if (edge.data?.highlighted === true) {
    return highlightAci(edge.data?.highlightColor)
  }
  if (edge.data?.kind === 'illustration') return ACI.gray
  return ACI.lightGray
}

interface EdgeLabelJob {
  anchor: Point
  offset: { x: number; y: number }
  lines: LabelLine[]
}

function labelText(line: LabelLine): string {
  if (line.muted) return line.text
  const dn = line.dn ? ` ${line.dn}${line.autoDn ? '*' : ''}` : ''
  return `${NETWORK_LABELS[line.network]}:${dn}${line.text ? ` ${line.text}` : ''}`
}

function drawLabel(
  writer: DxfWriter,
  bounds: Bounds,
  job: EdgeLabelJob,
): void {
  const prepared = job.lines.map(labelText).filter(Boolean)
  if (prepared.length === 0) return

  const padding = 6
  const lineHeight = 12
  const layoutHeight = 9.5
  const widths = prepared.map(
    (text) =>
      (textWidth(text, TEXT_HEIGHT) * TEXT_WIDTH_FACTOR) / DRAW_SCALE,
  )
  const width = Math.max(30, ...widths)
  const cardWidth = width + padding * 2
  const cardHeight = prepared.length * lineHeight + padding
  const center = {
    x: job.anchor.x + job.offset.x,
    y: job.anchor.y + job.offset.y,
  }
  const left = center.x - cardWidth / 2
  const top = center.y - cardHeight / 2

  const moved = Math.abs(job.offset.x) > 0.5 || Math.abs(job.offset.y) > 0.5
  if (moved) {
    addLine(
      writer,
      bounds,
      job.anchor,
      { x: left, y: center.y },
      LAYERS.labels,
      { color: ACI.gray, dashed: true },
    )
    addCircle(writer, bounds, job.anchor, 3.5, LAYERS.labels, {
      color: ACI.gray,
    })
  }

  prepared.forEach((text, index) => {
    addText(
      writer,
      bounds,
      left + padding,
      top + 3 + index * lineHeight,
      text,
      layoutHeight,
    )
  })
}

function drawSourceNode(
  writer: DxfWriter,
  bounds: Bounds,
  node: SourceNodeType,
): void {
  const { width, height } = nodeSize(node)
  const x = node.position.x
  const y = node.position.y
  addRect(writer, bounds, x, y, width, height, '0')
  addText(writer, bounds, x + 14, y + 12, 'ИСТОЧНИК ТЕПЛА', 9)
  addText(
    writer,
    bounds,
    x + 14,
    y + 24,
    String(node.data.name || 'Без названия'),
    22,
  )
}

function drawConsumerNode(
  writer: DxfWriter,
  bounds: Bounds,
  node: ConsumerNodeType,
  unit: keyof typeof UNIT_LABELS,
): void {
  const { width, height } = nodeSize(node)
  const x = node.position.x
  const y = node.position.y
  const data = node.data
  addRect(writer, bounds, x, y, width, height, '0')

  const contentX = x + 16
  const contentRight = x + width - 12
  addText(writer, bounds, contentX, y + 11, 'ПОТРЕБИТЕЛЬ', 9)
  addText(
    writer,
    bounds,
    contentX,
    y + 24,
    String(data.name || 'Без названия'),
    13,
  )
  addText(
    writer,
    bounds,
    contentX,
    y + 41,
    CONSUMER_TYPE_LABELS[data.consumerType] ?? 'Другое',
    10.5,
  )

  addLine(
    writer,
    bounds,
    { x: contentX, y: y + 55 },
    { x: contentRight, y: y + 55 },
    LAYERS.nodes,
    { color: ACI.lightGray, dashed: true },
  )

  const totalLoad =
    data.qHeating + data.qDHW * Math.max(0, data.kDHW) + data.qVentilation
  const unitLabel = UNIT_LABELS[unit]
  const loads = [
    `Qот=${fmtLoadValue(data.qHeating)} ${unitLabel};`,
    `Qгвс=${fmtLoadValue(data.qDHW)} х ${fmtValue(data.kDHW)} ${unitLabel};`,
    `Qвент=${fmtLoadValue(data.qVentilation)} ${unitLabel};`,
    `Qсумм.расч.=${fmtLoadValue(totalLoad)} ${unitLabel}`,
  ]
  let loadsTop = y + 72.5
  for (const line of loads) {
    addText(writer, bounds, contentX, loadsTop, line, 10.5)
    loadsTop += 13
  }
}

function drawJunctionNode(
  writer: DxfWriter,
  bounds: Bounds,
  node: JunctionNodeType,
): void {
  const { width, height } = nodeSize(node)
  const x = node.position.x
  const y = node.position.y
  const radius = Math.min(height / 2, width / 2)
  const centerY = y + height / 2

  addLine(
    writer,
    bounds,
    { x: x + radius, y },
    { x: x + width - radius, y },
    LAYERS.nodes,
    { color: ACI.gray },
  )
  addLine(
    writer,
    bounds,
    { x: x + radius, y: y + height },
    { x: x + width - radius, y: y + height },
    LAYERS.nodes,
    { color: ACI.gray },
  )
  if (radius > 0) {
    addArc(
      writer,
      bounds,
      { x: x + radius, y: centerY },
      radius,
      90,
      270,
      LAYERS.nodes,
      { color: ACI.gray },
    )
    addArc(
      writer,
      bounds,
      { x: x + width - radius, y: centerY },
      radius,
      270,
      90,
      LAYERS.nodes,
      { color: ACI.gray },
    )
  }

  addText(
    writer,
    bounds,
    x + 10.5,
    centerY - 1.5,
    String(node.data.name || 'Узел'),
    5,
  )
}

function drawCommentNode(
  writer: DxfWriter,
  bounds: Bounds,
  node: CommentNodeType,
): void {
  const { width, height } = nodeSize(node)
  const x = node.position.x
  const y = node.position.y
  addRect(writer, bounds, x, y, width, height, '0')
  addText(writer, bounds, x + 8, y + 8, 'КОММЕНТАРИЙ', 9)

  const text = String(node.data.text ?? '')
  const lines = wrapText(text || 'Пустой комментарий', width - 16, 12.5)
  let cursor = y + 28
  for (const line of lines) {
    if (cursor + 12 > y + height) break
    addText(writer, bounds, x + 8, cursor, line, 12.5)
    cursor += 18
  }
}

export interface DxfExportInput {
  project: Project
  result: CalcResult | null
  networkView: NetworkView
  canvasResultMode: CanvasResultMode
}

/**
 * Собирает DXF-схему из текущих данных холста: те же сети, режим подписей,
 * скрытые карточки и результаты, что пользователь видит в этот момент.
 */
export function buildSchemeDxf({
  project,
  result,
  networkView,
  canvasResultMode,
}: DxfExportInput): string {
  if (project.nodes.filter((node) => node.type !== 'comment').length === 0) {
    throw new Error('На холсте нет элементов схемы')
  }

  const effectiveMode: CanvasResultMode =
    result && result.errors.length === 0 ? canvasResultMode : 'full'
  const visible = (network: NetworkKind) =>
    networkView === 'both' || networkView === network
  const resultByEdge = new Map(
    (result?.edges ?? []).map((item) => [item.edgeId, item]),
  )
  const nodeById = new Map(project.nodes.map((node) => [node.id, node]))
  const writer = new DxfWriter()
  const bounds: Bounds = { ...EMPTY_BOUNDS }
  const labelJobs: EdgeLabelJob[] = []

  writer.add(0, 'SECTION')
  writer.add(2, 'ENTITIES')

  for (const edge of project.edges) {
    const source = nodeById.get(edge.source)
    const target = nodeById.get(edge.target)
    if (!source || !target) continue

    const sourceAnchor = anchorOnNode(source, edge.sourceHandle, 'source')
    const targetAnchor = anchorOnNode(target, edge.targetHandle, 'target')
    const geometry = computePipeGeometry({
      sourceX: sourceAnchor.point.x,
      sourceY: sourceAnchor.point.y,
      targetX: targetAnchor.point.x,
      targetY: targetAnchor.point.y,
      sourcePosition: sourceAnchor.position,
      targetPosition: targetAnchor.position,
      routeOffset: edge.data?.routeOffset ?? { x: 0, y: 0 },
      snapRadius: project.settings.snapRadius,
    })

    const item = resultByEdge.get(edge.id)
    const { lines } = buildEdgeLabels({
      edge,
      item,
      mode: effectiveMode,
      isNetworkVisible: visible,
      density: project.settings.density,
    })
    const color = edgeColor(edge)
    const illustrative = edge.data?.kind === 'illustration'
    const highlighted = edge.data?.highlighted === true

    for (let index = 1; index < geometry.points.length; index += 1) {
      const from = geometry.points[index - 1]
      const to = geometry.points[index]
      if (highlighted) {
        addThickSegment(writer, bounds, from, to, LAYERS.edges, color)
      }
      addLine(writer, bounds, from, to, LAYERS.edges, {
        color,
        dashed: illustrative,
      })
    }

    if (geometry.points.length >= 2) {
      const reversed = item ? item.fromNodeId !== edge.source : false
      const tip = reversed
        ? geometry.points[0]
        : geometry.points[geometry.points.length - 1]
      const from = reversed
        ? geometry.points[1]
        : geometry.points[geometry.points.length - 2]
      drawArrow(writer, bounds, tip, from, color, highlighted ? 28 : 14)
    }

    if (lines.length > 0) {
      labelJobs.push({
        anchor: geometry.labelAnchor,
        offset: edge.data?.labelOffset ?? { x: 0, y: 0 },
        lines,
      })
    }
  }

  for (const node of project.nodes) {
    if (node.type === 'source') drawSourceNode(writer, bounds, node)
    else if (node.type === 'consumer') {
      drawConsumerNode(writer, bounds, node, project.settings.unit)
    } else if (node.type === 'junction') drawJunctionNode(writer, bounds, node)
    else if (node.type === 'comment') drawCommentNode(writer, bounds, node)
  }

  for (const job of labelJobs) drawLabel(writer, bounds, job)

  writer.add(0, 'ENDSEC')
  const entities = writer.toString()
  return `${headerSection(bounds)}${tablesSection()}${entities}0\r\nEOF\r\n`
}

function headerSection(bounds: Bounds): string {
  const writer = new DxfWriter()
  const hasBounds =
    Number.isFinite(bounds.minX) &&
    Number.isFinite(bounds.minY) &&
    Number.isFinite(bounds.maxX) &&
    Number.isFinite(bounds.maxY)
  const minX = hasBounds ? bounds.minX : 0
  const minY = hasBounds ? bounds.minY : 0
  const maxX = hasBounds ? bounds.maxX : 100
  const maxY = hasBounds ? bounds.maxY : 100

  writer.add(0, 'SECTION')
  writer.add(2, 'HEADER')
  writer.add(9, '$ACADVER')
  writer.add(1, 'AC1009')
  writer.add(9, '$DWGCODEPAGE')
  writer.add(3, 'ANSI_1251')
  writer.add(9, '$INSBASE')
  writer.add(10, 0)
  writer.add(20, 0)
  writer.add(30, 0)
  writer.add(9, '$EXTMIN')
  writer.add(10, num(minX))
  writer.add(20, num(minY))
  writer.add(30, 0)
  writer.add(9, '$EXTMAX')
  writer.add(10, num(maxX))
  writer.add(20, num(maxY))
  writer.add(30, 0)
  writer.add(9, '$LIMMIN')
  writer.add(10, num(minX))
  writer.add(20, num(minY))
  writer.add(9, '$LIMMAX')
  writer.add(10, num(maxX))
  writer.add(20, num(maxY))
  writer.add(9, '$LTSCALE')
  writer.add(40, 1)
  writer.add(9, '$TEXTSIZE')
  writer.add(40, TEXT_HEIGHT)
  writer.add(9, '$CLAYER')
  writer.add(8, '0')
  writer.add(9, '$INSUNITS')
  writer.add(70, 4)
  writer.add(9, '$MEASUREMENT')
  writer.add(70, 1)
  writer.add(9, '$LUNITS')
  writer.add(70, 2)
  writer.add(9, '$LUPREC')
  writer.add(70, 4)
  writer.add(9, '$DIMSCALE')
  writer.add(40, 1)
  writer.add(9, '$DIMTXT')
  writer.add(40, TEXT_HEIGHT)
  writer.add(9, '$DIMASZ')
  writer.add(40, 2.5)
  writer.add(9, '$DIMEXO')
  writer.add(40, 0)
  writer.add(9, '$DIMEXE')
  writer.add(40, 0)
  writer.add(9, '$DIMGAP')
  writer.add(40, 0.625)
  writer.add(9, '$DIMTIH')
  writer.add(70, 0)
  writer.add(9, '$DIMTOH')
  writer.add(70, 0)
  writer.add(0, 'ENDSEC')
  return writer.toString()
}

function addStyle(
  writer: DxfWriter,
  name: string,
  font: string,
): void {
  writer.add(0, 'STYLE')
  writer.add(2, name)
  writer.add(70, 0)
  writer.add(40, 0)
  writer.add(41, 1)
  writer.add(50, 0)
  writer.add(71, 0)
  writer.add(42, 2.5)
  writer.add(3, font)
  writer.add(4, '')
}

function tablesSection(): string {
  const writer = new DxfWriter()
  writer.add(0, 'SECTION')
  writer.add(2, 'TABLES')

  writer.add(0, 'TABLE')
  writer.add(2, 'LTYPE')
  writer.add(70, 2)
  writer.add(0, 'LTYPE')
  writer.add(2, 'CONTINUOUS')
  writer.add(70, 0)
  writer.add(3, 'Solid line')
  writer.add(72, 65)
  writer.add(73, 0)
  writer.add(40, 0)
  writer.add(0, 'LTYPE')
  writer.add(2, 'DASHED')
  writer.add(70, 0)
  writer.add(3, 'Dashed __ __ __')
  writer.add(72, 65)
  writer.add(73, 2)
  writer.add(40, 7.5)
  writer.add(49, 5)
  writer.add(49, -2.5)
  writer.add(0, 'ENDTAB')

  const layers: { name: string; color: number }[] = [
    { name: '0', color: 7 },
    { name: LAYERS.edges, color: 7 },
    { name: LAYERS.nodes, color: 7 },
    { name: LAYERS.labels, color: 7 },
    { name: LAYERS.text, color: 7 },
    { name: LAYERS.comments, color: 2 },
  ]
  writer.add(0, 'TABLE')
  writer.add(2, 'LAYER')
  writer.add(70, layers.length)
  for (const layer of layers) {
    writer.add(0, 'LAYER')
    writer.add(2, layer.name)
    writer.add(70, 0)
    writer.add(62, layer.color)
    writer.add(6, 'CONTINUOUS')
  }
  writer.add(0, 'ENDTAB')

  writer.add(0, 'TABLE')
  writer.add(2, 'STYLE')
  writer.add(70, 2)
  addStyle(writer, 'Standard', 'arial.ttf')
  addStyle(writer, TEXT_STYLE, 'isocpeui.ttf')
  writer.add(0, 'ENDTAB')

  // DIMSTYLE намеренно не экспортируется: неполная таблица размерных стилей
  // заставляет AutoCAD 2022 отбрасывать весь файл. Для схемы она не нужна.
  writer.add(0, 'ENDSEC')
  // Пустая секция BLOCKS допустима и делает файл ближе к тому, что ожидают CAD.
  writer.add(0, 'SECTION')
  writer.add(2, 'BLOCKS')
  writer.add(0, 'ENDSEC')
  return writer.toString()
}

export async function exportSchemeToDxf(
  project: Project,
  result: CalcResult | null,
  networkView: NetworkView,
  canvasResultMode: CanvasResultMode,
  saveTarget: SaveTarget,
): Promise<SaveOutcome> {
  const text = buildSchemeDxf({
    project,
    result,
    networkView,
    canvasResultMode,
  })
  const bytes = encodeCp1251(text)
  const buffer = new ArrayBuffer(bytes.length)
  new Uint8Array(buffer).set(bytes)
  return saveTarget.write(new Blob([buffer], { type: 'application/dxf' }))
}
