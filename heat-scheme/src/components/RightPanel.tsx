import { memo, useEffect, useMemo, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { ChangeEvent } from 'react'
import {
  CONSUMER_TYPES,
  CONSUMER_TYPE_LABELS,
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PIPE_LENGTH,
  DN_TABLE,
  HIGHLIGHT_COLORS,
  NETWORK_COLORS,
  NETWORK_FULL_LABELS,
  NETWORK_KINDS,
  NETWORK_LABELS,
  SNAP_RADIUS_MAX,
  SNAP_RADIUS_MIN,
  UNIT_LABELS,
  defaultDHWCoefficient,
} from '../constants'
import { findNetwork, powerFromKw } from '../lib/calc'
import {
  normalizeBackgroundScale,
  normalizeBackgroundTransparency,
  prepareCanvasBackground,
} from '../lib/canvasBackground'
import {
  fmt,
  fmtFlow,
  fmtPower,
  fmtPressureHead,
  fmtPressureValue,
  fmtSpecificFriction,
  fmtVelocity,
} from '../lib/format'
import { HEAD_UNIT_LABELS, headInputToMeters, headInputValue } from '../lib/headUnits'
import { edgeManualDn } from '../lib/project'
import { useProjectStore } from '../store/useProjectStore'
import type {
  AppEdge,
  AppNode,
  CommentNodeType,
  ConsumerNodeType,
  ConsumerType,
  EdgeResult,
  JunctionNodeType,
  NetworkKind,
  NetworkResult,
  ProjectSettings,
  SourceNodeType,
} from '../types'
import { FormulasHelp } from './FormulasHelp'
import { PiezometryBlock } from './PiezometryChart'
import { NumberField, TextField } from './fields'

type Tab = 'props' | 'results' | 'settings'

const SEVERITY_LABELS = {
  ok: 'ок',
  warning: 'внимание',
  error: 'ошибка',
} as const

export const RightPanel = memo(function RightPanel() {
  const result = useProjectStore((state) => state.result)
  const [tab, setTab] = useState<Tab>('props')

  useEffect(() => {
    if (result) setTab('results')
  }, [result])

  // Ищем выбранный элемент точечно: подписка на весь project заставляла панель
  // (вместе с таблицей результатов) перерисовываться на каждом кадре
  // перемещения узла, хотя координаты узлов панели не нужны.
  const node = useProjectStore((state) => {
    const id = state.selectedNodeId
    return id ? (state.project.nodes.find((item) => item.id === id) ?? null) : null
  })
  const edge = useProjectStore((state) => {
    const id = state.selectedEdgeId
    return id ? (state.project.edges.find((item) => item.id === id) ?? null) : null
  })

  return (
    <aside className="panel right">
      <div className="tabs">
        <button
          className={`tab${tab === 'props' ? ' active' : ''}`}
          onClick={() => setTab('props')}
        >
          Свойства
        </button>
        <button
          className={`tab${tab === 'results' ? ' active' : ''}`}
          onClick={() => setTab('results')}
        >
          Результаты
          {result && result.errors.length > 0 && (
            <span className="tab-badge">{result.errors.length}</span>
          )}
        </button>
        <button
          className={`tab${tab === 'settings' ? ' active' : ''}`}
          onClick={() => setTab('settings')}
        >
          Настройки
        </button>
      </div>
      <div className="panel-scroll">
        {tab === 'props' && <PropertiesTab node={node} edge={edge} />}
        {tab === 'results' && <MemoResultsTab />}
        {tab === 'settings' && <MemoSettingsTab />}
      </div>
    </aside>
  )
})

function PropertiesTab({ node, edge }: { node: AppNode | null; edge: AppEdge | null }) {
  if (node) {
    switch (node.type) {
      case 'consumer':
        return <ConsumerForm node={node} />
      case 'source':
        return <SourceForm node={node} />
      case 'junction':
        return <JunctionForm node={node} />
      case 'comment':
        return <CommentForm node={node} />
    }
  }
  if (edge) return <EdgeForm edge={edge} />
  return (
    <div className="empty-state">
      <b>Ничего не выбрано</b>
      <span>Кликните по узлу или трубопроводу на схеме, чтобы изменить параметры</span>
    </div>
  )
}

function ConsumerForm({ node }: { node: ConsumerNodeType }) {
  const settings = useProjectStore((state) => state.project.settings)
  const unit = settings.unit
  const edges = useProjectStore((state) => state.project.edges)
  const updateNodeData = useProjectStore((state) => state.updateNodeData)
  const removeNode = useProjectStore((state) => state.removeNode)
  const links = edges.filter((edge) => edge.source === node.id || edge.target === node.id).length
  const qDHWMax = node.data.qDHW * Math.max(0, node.data.kDHW)

  return (
    <div className="props">
      <div className="props-head">
        <span className="dot consumer" />
        <h2>{node.data.name || 'Потребитель'}</h2>
      </div>
      <TextField
        label="Имя / адрес"
        value={node.data.name}
        placeholder="Например, ул. Ленина, 12"
        onChange={(name) => updateNodeData(node.id, { name })}
      />
      <label className="field">
        <span>Тип потребителя</span>
        <select
          className="select"
          value={node.data.consumerType}
          onChange={(event) =>
            updateNodeData(node.id, { consumerType: event.target.value as ConsumerType })
          }
        >
          {CONSUMER_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="field-grid">
        <NumberField
          label="Q отопления"
          unit={UNIT_LABELS[unit]}
          value={node.data.qHeating}
          onChange={(value) => updateNodeData(node.id, { qHeating: Math.max(0, value) })}
        />
        <NumberField
          label="Q ГВС (средняя)"
          unit={UNIT_LABELS[unit]}
          value={node.data.qDHW}
          onChange={(value) => updateNodeData(node.id, { qDHW: Math.max(0, value) })}
        />
        <NumberField
          label="Коэф. k ГВС"
          value={node.data.kDHW}
          onChange={(value) => updateNodeData(node.id, { kDHW: Math.max(0, value) })}
        />
        <NumberField
          label="Q вентиляции"
          unit={UNIT_LABELS[unit]}
          value={node.data.qVentilation}
          onChange={(value) => updateNodeData(node.id, { qVentilation: Math.max(0, value) })}
        />
      </div>
      <p className="note">
        Максимальная нагрузка ГВС для гидравлики: Qгвс · k ={' '}
        {fmtPower(powerFromKw(qDHWMax, settings), unit)}. Коэффициент по умолчанию для типа
        «{CONSUMER_TYPE_LABELS[node.data.consumerType]}»:{' '}
        {fmt(defaultDHWCoefficient(node.data.consumerType), 1)}.
      </p>
      <div className="meta-line">
        <span>Связей: {links}</span>
        <span>{CONSUMER_TYPE_LABELS[node.data.consumerType]}</span>
      </div>
      <button className="btn btn-danger" onClick={() => removeNode(node.id)}>
        Удалить потребителя
      </button>
    </div>
  )
}

function SourceForm({ node }: { node: SourceNodeType }) {
  const edges = useProjectStore((state) => state.project.edges)
  const updateNodeData = useProjectStore((state) => state.updateNodeData)
  const removeNode = useProjectStore((state) => state.removeNode)
  const links = edges.filter((edge) => edge.source === node.id || edge.target === node.id).length

  return (
    <div className="props">
      <div className="props-head">
        <span className="dot source" />
        <h2>Источник тепла</h2>
      </div>
      <TextField
        label="Название"
        value={node.data.name}
        placeholder="Например, котельная"
        onChange={(name) => updateNodeData(node.id, { name })}
      />
      <div className="meta-line">
        <span>Связей: {links}</span>
        <span>Источник тепла</span>
      </div>
      <p className="note">
        Подключайте потребителей и узлы к любой из четырёх точек выхода источника —
        сверху, снизу, слева или справа. Нагрузка на участках считается от потребителей
        к источнику.
      </p>
      <button className="btn btn-danger" onClick={() => removeNode(node.id)}>
        Удалить источник
      </button>
    </div>
  )
}

function JunctionForm({ node }: { node: JunctionNodeType }) {
  const edges = useProjectStore((state) => state.project.edges)
  const updateNodeData = useProjectStore((state) => state.updateNodeData)
  const removeNode = useProjectStore((state) => state.removeNode)
  const links = edges.filter(
    (edge) => edge.source === node.id || edge.target === node.id,
  ).length

  return (
    <div className="props">
      <div className="props-head">
        <span className="dot junction" />
        <h2>Узел / тройник</h2>
      </div>
      <TextField
        label="Название"
        value={node.data.name}
        placeholder="Узел"
        onChange={(name) => updateNodeData(node.id, { name })}
      />
      <div className="meta-line">
        <span>Связей: {links}</span>
        <span>Ветвление</span>
      </div>
      <p className="note">
        Точки на всех сторонах узла позволяют присоединять трубы с разных направлений.
      </p>
      <button className="btn btn-danger" onClick={() => removeNode(node.id)}>
        Удалить узел
      </button>
    </div>
  )
}

function CommentForm({ node }: { node: CommentNodeType }) {
  const updateCommentText = useProjectStore((state) => state.updateCommentText)
  const updateCommentPrint = useProjectStore((state) => state.updateCommentPrint)
  const updateCommentLocked = useProjectStore((state) => state.updateCommentLocked)
  const removeNode = useProjectStore((state) => state.removeNode)
  const locked = node.data.locked === true

  return (
    <div className="props">
      <div className="props-head">
        <span className="dot comment" />
        <h2>Комментарий</h2>
      </div>
      <textarea
        className={`comment-editor${locked ? ' is-locked' : ''}`}
        value={node.data.text}
        readOnly={locked}
        placeholder="Введите текст комментария…"
        onChange={(event) => updateCommentText(node.id, event.target.value)}
      />
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={locked}
          onChange={(event) =>
            updateCommentLocked(node.id, event.target.checked)
          }
        />
        <span>Закрепить на холсте</span>
      </label>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={node.data.printInPdf === true}
          onChange={(event) =>
            updateCommentPrint(node.id, event.target.checked)
          }
        />
        <span>Печатать в PDF</span>
      </label>
      <p className="note">
        Закреплённый комментарий нельзя перемещать и редактировать на холсте.
        Печать в PDF настраивается отдельно.
      </p>
      <button
        className="btn btn-danger"
        onClick={() => removeNode(node.id)}
        disabled={locked}
        title={locked ? 'Сначала открепите комментарий' : undefined}
      >
        Удалить комментарий
      </button>
    </div>
  )
}

function HighlightField({ edge }: { edge: AppEdge }) {
  const updateEdgeHighlight = useProjectStore((state) => state.updateEdgeHighlight)
  const highlighted = edge.data?.highlighted === true
  const color = edge.data?.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR
  const colorNames = ['Красный', 'Оранжевый', 'Зелёный', 'Синий', 'Фиолетовый']

  return (
    <div className="highlight-field">
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={highlighted}
          onChange={(event) =>
            updateEdgeHighlight(edge.id, event.target.checked, color)
          }
        />
        <span>Проектируемый участок</span>
      </label>
      {highlighted && (
        <div className="color-swatches" role="group" aria-label="Цвет выделения">
          {HIGHLIGHT_COLORS.map((item, index) => (
            <button
              key={item}
              type="button"
              className={`color-swatch${item === color ? ' active' : ''}`}
              style={{ background: item }}
              onClick={() => updateEdgeHighlight(edge.id, true, item)}
              aria-label={colorNames[index] ?? item}
              aria-pressed={item === color}
              title={colorNames[index] ?? item}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function HideResultsField({ edge }: { edge: AppEdge }) {
  const updateEdgeHideResults = useProjectStore((state) => state.updateEdgeHideResults)

  return (
    <label className="checkbox-row">
      <input
        type="checkbox"
        checked={edge.data?.hideResultsOnCanvas === true}
        onChange={(event) =>
          updateEdgeHideResults(edge.id, event.target.checked)
        }
      />
      <span>Не показывать на схеме результаты расчёта</span>
    </label>
  )
}

function RouteField({ edge }: { edge: AppEdge }) {
  const updateEdgeRoute = useProjectStore((state) => state.updateEdgeRoute)
  const offset = edge.data?.routeOffset
  const hasOffset =
    Math.abs(offset?.x ?? 0) > 0.01 || Math.abs(offset?.y ?? 0) > 0.01

  return (
    <div className="route-field">
      <p className="note">
        Выберите связь и потяните маркер на её среднем участке: горизонтальная полка двигается по вертикали, вертикальная — по горизонтали.
      </p>
      {hasOffset && (
        <button
          className="btn btn-sm"
          onClick={() => updateEdgeRoute(edge.id, { x: 0, y: 0 })}
        >
          Сбросить изгиб
        </button>
      )}
    </div>
  )
}

function EdgeForm({ edge }: { edge: AppEdge }) {
  const nodes = useProjectStore((state) => state.project.nodes)
  const result = useProjectStore((state) => state.result)
  const updateEdgeManualDn = useProjectStore((state) => state.updateEdgeManualDn)
  const updateEdgeLength = useProjectStore((state) => state.updateEdgeLength)
  const removeEdge = useProjectStore((state) => state.removeEdge)
  const settings = useProjectStore((state) => state.project.settings)
  const edgeResult = result?.edges.find((item) => item.edgeId === edge.id) ?? null
  const sourceName =
    String(nodes.find((node) => node.id === edge.source)?.data.name ?? '') || 'Источник'
  const targetName =
    String(nodes.find((node) => node.id === edge.target)?.data.name ?? '') || 'Потребитель'
  const illustrative = edge.data?.kind === 'illustration'

  if (illustrative) {
    return (
      <div className="props">
        <div className="props-head">
          <span className="dot illustration" />
          <h2>Иллюстративная связь</h2>
        </div>
        <div className="edge-route">
          <span>{sourceName}</span>
          <span className="arrow">→</span>
          <span>{targetName}</span>
        </div>
        <p className="note">
          Пунктирная связь только иллюстрирует схему: она не участвует в расчёте,
          не влияет на диаметры, длины и пьезометрию.
        </p>
        <HighlightField edge={edge} />
        <RouteField edge={edge} />
        <button className="btn btn-danger" onClick={() => removeEdge(edge.id)}>
          Удалить связь
        </button>
      </div>
    )
  }

  return (
    <div className="props">
      <div className="props-head">
        <span className="dot edge" />
        <h2>Трубопровод</h2>
      </div>
      <div className="edge-route">
        <span>{sourceName}</span>
        <span className="arrow">→</span>
        <span>{targetName}</span>
      </div>
      <HighlightField edge={edge} />
      <RouteField edge={edge} />
      <HideResultsField edge={edge} />
      <NumberField
        label="Длина участка"
        unit="м"
        value={edge.data?.length ?? DEFAULT_PIPE_LENGTH}
        onChange={(value) => updateEdgeLength(edge.id, Math.max(0, value))}
      />
      <p className="note">
        По трассе прокладываются независимые трубы — ЦО, ГВС и вентиляция. В блоках
        ниже задаётся диаметр <b>подающего</b> трубопровода для каждой представленной
        сети; обратный трубопровод принимается того же диаметра.
      </p>
      {NETWORK_KINDS.map((network) => (
        <NetworkBlock
          key={network}
          edge={edge}
          network={network}
          edgeResult={edgeResult}
          settings={settings}
          onChange={(dn) => updateEdgeManualDn(edge.id, network, dn)}
        />
      ))}
      <button className="btn btn-danger" onClick={() => removeEdge(edge.id)}>
        Удалить трубопровод
      </button>
    </div>
  )
}

interface NetworkBlockProps {
  edge: AppEdge
  network: NetworkKind
  edgeResult: EdgeResult | null
  settings: ProjectSettings
  onChange: (dn: number | null) => void
}

function NetworkBlock({ edge, network, edgeResult, settings, onChange }: NetworkBlockProps) {
  const manualDn = edgeManualDn(edge.data, network)
  const netResult: NetworkResult | null = edgeResult ? findNetwork(edgeResult, network) : null
  const selectedDn = manualDn ?? netResult?.dn ?? null
  const selectedSize =
    selectedDn != null ? (DN_TABLE.find((row) => row.dn === selectedDn) ?? null) : null

  return (
    <div className={`network-block ${network}`}>
      <div className="network-head">
        <span className="network-badge" style={{ background: NETWORK_COLORS[network] }}>
          {NETWORK_LABELS[network]}
        </span>
        <span className="network-title">{NETWORK_FULL_LABELS[network]}</span>
      </div>
      <label className="field">
        <span>Диаметр подачи {NETWORK_LABELS[network]}</span>
        <select
          className="select"
          value={manualDn != null ? String(manualDn) : 'auto'}
          onChange={(event) =>
            onChange(event.target.value === 'auto' ? null : Number(event.target.value))
          }
        >
          <option value="auto">Авто (по расходу)</option>
          {DN_TABLE.map((row) => (
            <option key={row.dn} value={row.dn}>
              DN {row.dn}
            </option>
          ))}
        </select>
      </label>
      {selectedSize && (
        <p className="note">
          Труба Ø{selectedSize.outer}×{selectedSize.wall} мм · d внутр. {selectedSize.inner} мм
        </p>
      )}
      {netResult ? (
        <div className={`edge-preview ${netResult.severity}`}>
          <div className="result-values">
            <span>
              G <b>{fmtFlow(netResult.flow)}</b>
            </span>
            <span>
              DN <b>{netResult.dn ?? '—'}</b>
            </span>
            <span>
              v{' '}
              <b>{fmtVelocity(netResult.velocity)}</b>
            </span>
            <span>
              R <b>{fmtSpecificFriction(netResult.specificLoss)}</b>
            </span>
            <span className="result-pressure">
              <span>
                ΔP <b>{fmtPressureValue(netResult.pressureDrop / 1000)}</b>
              </span>
              <em className="pressure-head">
                ({fmtPressureHead(netResult.pressureDrop / 1000, settings.density)})
              </em>
            </span>
          </div>
          <div className="result-sub">
            L {fmt(edgeResult?.length ?? DEFAULT_PIPE_LENGTH, 1)} м · Q{' '}
            {fmtPower(powerFromKw(netResult.q, settings), settings.unit)}
            {netResult.outerDiameter != null && netResult.wallThickness != null
              ? ` · Ø${netResult.outerDiameter}×${netResult.wallThickness} мм`
              : ''}
            {netResult.manual ? ' · диаметр задан вручную' : ''}
          </div>
          {netResult.messages.map((message) => (
            <div key={message} className="result-message">
              {message}
            </div>
          ))}
        </div>
      ) : edgeResult ? (
        <p className="note">
          Нагрузка {NETWORK_LABELS[network]} на этом участке отсутствует — труба не
          требуется.
        </p>
      ) : (
        <p className="note">Результат появится после нажатия «Рассчитать».</p>
      )}
    </div>
  )
}

function ResultsTab() {
  const settings = useProjectStore((state) => state.project.settings)
  const edges = useProjectStore((state) => state.project.edges)
  const result = useProjectStore((state) => state.result)
  const selectEdge = useProjectStore((state) => state.selectEdge)
  const selectNode = useProjectStore((state) => state.selectNode)
  const { getNode, getZoom, setCenter } = useReactFlow()
  const unit = settings.unit
  /** Данные связей по id: нужны, чтобы отметить проектируемые участки. */
  const pipeDataByEdge = useMemo(
    () => new Map(edges.map((item) => [item.id, item.data])),
    [edges],
  )

  const focusEdge = (edgeId: string) => {
    selectEdge(edgeId)
    const edge = edges.find((item) => item.id === edgeId)
    if (!edge) return
    const source = getNode(edge.source)
    const target = getNode(edge.target)
    if (!source || !target) return
    const sourceX = source.position.x + (source.measured?.width ?? 0) / 2
    const sourceY = source.position.y + (source.measured?.height ?? 0) / 2
    const targetX = target.position.x + (target.measured?.width ?? 0) / 2
    const targetY = target.position.y + (target.measured?.height ?? 0) / 2
    void setCenter((sourceX + targetX) / 2, (sourceY + targetY) / 2, {
      zoom: Math.max(getZoom(), 0.8),
      duration: 300,
    })
  }

  if (!result) {
    return (
      <div className="empty-state">
        <b>Расчёт не выполнен</b>
        <span>Задайте нагрузки потребителям и нажмите «Рассчитать»</span>
      </div>
    )
  }

  return (
    <div className="results">
      <div className="summary-grid">
        <div>
          <span>ΣQ отопления</span>
          <b>{fmtPower(powerFromKw(result.totalHeating, settings), unit)}</b>
        </div>
        <div>
          <span>ΣQ ГВС (средняя)</span>
          <b>{fmtPower(powerFromKw(result.totalDHW, settings), unit)}</b>
        </div>
        <div>
          <span>ΣQ ГВС макс.</span>
          <b>{fmtPower(powerFromKw(result.totalDHWMax, settings), unit)}</b>
        </div>
        <div>
          <span>ΣQ вентиляции</span>
          <b>{fmtPower(powerFromKw(result.totalVentilation, settings), unit)}</b>
        </div>
        <div>
          <span>ΣG ЦО</span>
          <b>{fmtFlow(result.totalFlowHeating)}</b>
        </div>
        <div>
          <span>ΣG ГВС</span>
          <b>{fmtFlow(result.totalFlowDHW)}</b>
        </div>
        <div>
          <span>ΣG вентиляции</span>
          <b>{fmtFlow(result.totalFlowVentilation)}</b>
        </div>
        <div>
          <span>ΣG всего</span>
          <b>{fmtFlow(result.totalFlow)}</b>
        </div>
        <div>
          <span>Потребителей</span>
          <b>{result.consumers.length}</b>
        </div>
        <div>
          <span>Участков</span>
          <b>{result.edges.length}</b>
        </div>
      </div>

      {result.errors.length > 0 && (
        <div className="alert error">
          <b>Ошибки расчёта</b>
          <ul>
            {result.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {result.warnings.length > 0 && (
        <div className="alert warning">
          <b>Предупреждения</b>
          <ul>
            {result.warnings.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {result.piezometry.length > 0 && <PiezometryBlock series={result.piezometry} />}

      <div className="section-label">Участки сети</div>
      {result.edges.length === 0 && (
        <div className="muted">Нет рассчитанных участков. Проверьте связи на схеме.</div>
      )}
      {result.edges.map((item) => {
        const pipeData = pipeDataByEdge.get(item.edgeId)
        const projected = pipeData?.highlighted === true
        const projectedColor = pipeData?.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR

        return (
          <button
            key={item.edgeId}
            className={`result-card ${item.severity}${projected ? ' projected' : ''}`}
            onClick={() => selectEdge(item.edgeId)}
            onDoubleClick={() => focusEdge(item.edgeId)}
          >
            <div className="result-top">
              <b>
                {item.fromName} → {item.toName}
              </b>
              <span className="result-tags">
                {projected && (
                  <span
                    className="projected-tag"
                    style={{ borderColor: projectedColor, color: projectedColor }}
                    title="Проектируемый участок"
                  >
                    <i style={{ background: projectedColor }} />
                    проектируемый
                  </span>
                )}
                <span className={`sev ${item.severity}`}>{SEVERITY_LABELS[item.severity]}</span>
              </span>
            </div>
            <div className="result-sub">
              L {fmt(item.length, 1)} м
              {item.networks.length > 0
                ? ` · сетей: ${item.networks.length}`
                : ' · нагрузок нет'}
            </div>
            {item.networks.map((net) => (
              <div key={net.network} className={`network-row ${net.severity}`}>
                <div className="network-row-head">
                  <span
                    className="network-badge"
                    style={{ background: NETWORK_COLORS[net.network] }}
                  >
                    {NETWORK_LABELS[net.network]}
                  </span>
                  <span className={`sev ${net.severity}`}>{SEVERITY_LABELS[net.severity]}</span>
                </div>
                <div className="result-values">
                  <span>
                    Q <b>{fmtPower(powerFromKw(net.q, settings), unit)}</b>
                  </span>
                  <span>
                    G <b>{fmtFlow(net.flow)}</b>
                  </span>
                  <span>
                    DN <b>{net.dn ?? '—'}</b>
                  </span>
                  <span>
                    v{' '}
                    <b>{fmtVelocity(net.velocity)}</b>
                  </span>
                  <span>
                    R <b>{fmtSpecificFriction(net.specificLoss)}</b>
                  </span>
                  <span className="result-pressure">
                    <span>
                      ΔP <b>{fmtPressureValue(net.pressureDrop / 1000)}</b>
                    </span>
                    <em className="pressure-head">
                      ({fmtPressureHead(net.pressureDrop / 1000, settings.density)})
                    </em>
                  </span>
                </div>
                <div className="result-sub">
                  {net.outerDiameter != null && net.wallThickness != null
                    ? `Ø${net.outerDiameter}×${net.wallThickness} мм · d ${net.innerDiameter} мм`
                    : ''}
                  {net.manual ? ' · диаметр задан вручную' : ''}
                </div>
                {net.messages.length > 0 && (
                  <ul className="result-messages">
                    {net.messages.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {item.messages.length > 0 && (
              <ul className="result-messages">
                {item.messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            )}
          </button>
        )
      })}

      <div className="section-label">Потребители</div>
      {result.consumers.map((item) => (
        <button
          key={item.nodeId}
          className="result-card consumer"
          onClick={() => selectNode(item.nodeId)}
        >
          <div className="result-top">
            <b>{item.name}</b>
            <span className={`sev ${item.connected ? 'ok' : 'error'}`}>
              {item.connected ? 'подключён' : 'нет связи'}
            </span>
          </div>
          <div className="result-sub">
            {CONSUMER_TYPE_LABELS[item.consumerType]} · Qот{' '}
            {fmtPower(powerFromKw(item.qHeating, settings), unit)} · Qгвс ср.{' '}
            {fmtPower(powerFromKw(item.qDHW, settings), unit)} · k{' '}
            {fmt(item.kDHW, 2)} · Qгвс макс.{' '}
            {fmtPower(powerFromKw(item.qDHWMax, settings), unit)} · Qвент{' '}
            {fmtPower(powerFromKw(item.qVentilation, settings), unit)}
          </div>
          <div className="result-values">
            <span>
              G <b>{fmtFlow(item.flowTotal)}</b>
            </span>
          </div>
        </button>
      ))}
    </div>
  )
}

/**
 * Тяжёлые вкладки мемоизированы: смена выделения/перемещение узла не должны
 * заново собирать сотни карточек результатов и SVG-график.
 */
const MemoResultsTab = memo(ResultsTab)

type HeadSettingKey =
  | 'headSupply'
  | 'headReturn'
  | 'headSupplyDHW'
  | 'headReturnDHW'
  | 'headSupplyVent'
  | 'headReturnVent'

function SettingsTab() {
  const settings = useProjectStore((state) => state.project.settings)
  const projectId = useProjectStore((state) => state.project.id)
  const rawBackgroundImage = useProjectStore(
    (state) => state.project.backgroundImage,
  )
  const rawBackgroundScale = useProjectStore(
    (state) => state.project.backgroundScale,
  )
  const rawBackgroundTransparency = useProjectStore(
    (state) => state.project.backgroundTransparency,
  )
  const updateSettings = useProjectStore((state) => state.updateSettings)
  const showSnapRadiusPreview = useProjectStore(
    (state) => state.showSnapRadiusPreview,
  )
  const setBackgroundImage = useProjectStore((state) => state.setBackgroundImage)
  const setBackgroundScale = useProjectStore((state) => state.setBackgroundScale)
  const setBackgroundTransparency = useProjectStore(
    (state) => state.setBackgroundTransparency,
  )
  const backgroundImage = rawBackgroundImage ?? null
  const backgroundScale = normalizeBackgroundScale(rawBackgroundScale)
  const backgroundTransparency = normalizeBackgroundTransparency(
    rawBackgroundTransparency,
  )
  const backgroundOpacity = 100 - backgroundTransparency
  const setHeadUnit = useProjectStore((state) => state.setHeadUnit)
  const headUnit = settings.headUnit
  const backgroundBusy = useProjectStore((state) => state.backgroundBusy)
  const setBackgroundBusy = useProjectStore((state) => state.setBackgroundBusy)
  const [backgroundError, setBackgroundError] = useState('')

  const updateHead = (key: HeadSettingKey, value: number) => {
    const meters = headInputToMeters(value, headUnit)
    if (key === 'headSupply') updateSettings({ headSupply: meters })
    else if (key === 'headReturn') updateSettings({ headReturn: meters })
    else if (key === 'headSupplyDHW') updateSettings({ headSupplyDHW: meters })
    else if (key === 'headReturnDHW') updateSettings({ headReturnDHW: meters })
    else if (key === 'headSupplyVent') updateSettings({ headSupplyVent: meters })
    else updateSettings({ headReturnVent: meters })
  }

  const headField = (key: HeadSettingKey, label: string) => (
    <NumberField
      label={label}
      unit={HEAD_UNIT_LABELS[headUnit]}
      value={headInputValue(settings[key], headUnit)}
      onChange={(value) => updateHead(key, value)}
    />
  )

  const handleBackground = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    // Пока картинка готовится, схему могут заменить кнопкой «Новая» —
    // тогда готовое изображение уже не к чему прикладывать.
    setBackgroundBusy(true)
    setBackgroundError('')
    try {
      const image = await prepareCanvasBackground(file)
      if (useProjectStore.getState().project.id === projectId) {
        setBackgroundImage(image)
      }
    } catch (error) {
      setBackgroundError(
        error instanceof Error ? error.message : 'Не удалось подготовить изображение',
      )
    } finally {
      setBackgroundBusy(false)
    }
  }

  return (
    <div className="settings">
      <label className="field">
        <span>Единицы тепловой нагрузки</span>
        <select
          className="select"
          value={settings.unit}
          onChange={(event) =>
            updateSettings({ unit: event.target.value as 'kW' | 'Gcal' })
          }
        >
          <option value="Gcal">Гкал/ч</option>
          <option value="kW">кВт</option>
        </select>
      </label>

      <div className="section-label">Температурный график, °C</div>
      <div className="field-grid">
        <NumberField
          label="Отопление: подача"
          value={settings.tSupply}
          onChange={(value) => updateSettings({ tSupply: value })}
        />
        <NumberField
          label="Отопление: обратка"
          value={settings.tReturn}
          onChange={(value) => updateSettings({ tReturn: value })}
        />
        <NumberField
          label="ГВС: подача"
          value={settings.tDHWSupply}
          onChange={(value) => updateSettings({ tDHWSupply: value })}
        />
        <NumberField
          label="ХВС:"
          value={settings.tDHWCold}
          onChange={(value) => updateSettings({ tDHWCold: value })}
        />
        <NumberField
          label="Вентиляция: подача"
          value={settings.tVentSupply}
          onChange={(value) => updateSettings({ tVentSupply: value })}
        />
        <NumberField
          label="Вентиляция: обратка"
          value={settings.tVentReturn}
          onChange={(value) => updateSettings({ tVentReturn: value })}
        />
      </div>

      <div className="section-label">Напоры на источнике</div>
      <div className="head-unit-row">
        <div className="segmented" role="group" aria-label="Единицы напора на источнике">
          <button
            className={`segmented-btn${headUnit === 'm' ? ' active' : ''}`}
            onClick={() => setHeadUnit('m')}
            aria-pressed={headUnit === 'm'}
          >
            м вод. ст.
          </button>
          <button
            className={`segmented-btn${headUnit === 'atm' ? ' active' : ''}`}
            onClick={() => setHeadUnit('atm')}
            aria-pressed={headUnit === 'atm'}
          >
            атм
          </button>
        </div>
        <span className="note">
          {headUnit === 'atm'
            ? '1 атм = 10,332 м вод. ст.'
            : 'Значения хранятся в метрах водяного столба'}
        </span>
      </div>
      <div className="field-grid">
        {headField('headSupply', 'ЦО: подача')}
        {headField('headReturn', 'ЦО: обратка')}
        {headField('headSupplyDHW', 'ГВС: подача')}
        {headField('headReturnDHW', 'ГВС: обратка')}
        {headField('headSupplyVent', 'ВЕНТ: подача')}
        {headField('headReturnVent', 'ВЕНТ: обратка')}
      </div>

      <div className="section-label">Параметры расчёта</div>
      <div className="field-grid">
        <NumberField
          label="Макс. скорость"
          unit="м/с"
          value={settings.maxVelocity}
          onChange={(value) => updateSettings({ maxVelocity: value })}
        />
        <NumberField
          label="Мин. скорость"
          unit="м/с"
          value={settings.minVelocity}
          onChange={(value) =>
            updateSettings({ minVelocity: Math.max(0, value) })
          }
        />
        <NumberField
          label="Макс. удельные потери на трение"
          unit="кгс/м²·м"
          hint="0 — отключает проверку"
          value={settings.maxSpecificFriction}
          onChange={(value) =>
            updateSettings({ maxSpecificFriction: Math.max(0, value) })
          }
        />
        <NumberField
          label="Коэф. запаса"
          value={settings.reserve}
          onChange={(value) => updateSettings({ reserve: value })}
        />
        <NumberField
          label="Плотность"
          unit="кг/м³"
          value={settings.density}
          onChange={(value) => updateSettings({ density: value })}
        />
        <NumberField
          label="Шероховатость"
          unit="мм"
          value={settings.roughness}
          onChange={(value) => updateSettings({ roughness: Math.max(0, value) })}
        />
        <NumberField
          label="Местные потери"
          unit="доля"
          value={settings.localLossShare}
          onChange={(value) => updateSettings({ localLossShare: Math.max(0, value) })}
        />
      </div>
      <label className="field settings-range">
        <span>
          Радиус сглаживания полок (схема)
          <i>{settings.snapRadius} px</i>
        </span>
        <input
          type="range"
          min={SNAP_RADIUS_MIN}
          max={SNAP_RADIUS_MAX}
          step={1}
          value={settings.snapRadius}
          onChange={(event) => {
            const value = Number(event.target.value)
            updateSettings({ snapRadius: value })
            showSnapRadiusPreview(value)
          }}
        />
      </label>
      <p className="note">
        Радиус задаётся в координатах схемы и не зависит от масштаба холста.
      </p>

      <div className="section-label">Фон холста (подложка)</div>
      <div className="background-actions">
        <label className={`background-file${backgroundBusy ? ' busy' : ''}`}>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
            onChange={handleBackground}
            disabled={backgroundBusy}
          />
          <span className="btn btn-sm">
            {backgroundBusy
              ? 'Готовлю изображение…'
              : backgroundImage
                ? 'Заменить изображение'
                : 'Выбрать изображение'}
          </span>
        </label>
        {backgroundImage && (
          <button
            className="btn btn-sm btn-danger-ghost"
            onClick={() => setBackgroundImage(null)}
            title="Убрать подложку с холста"
          >
            Удалить изображение
          </button>
        )}
      </div>
      {backgroundImage && (
        <div className="background-preview">
          <img src={backgroundImage} alt="Фоновая подложка холста" />
        </div>
      )}
      {backgroundImage && (
        <div className="background-scale">
          <label className="field">
            <span>
              Масштаб изображения <i>{backgroundScale}%</i>
            </span>
            <input
              type="range"
              min={100}
              max={1000}
              step={10}
              value={backgroundScale}
              onChange={(event) => setBackgroundScale(Number(event.target.value))}
            />
          </label>
          <div className="background-scale-ends">
            <span>100%</span>
            <span>1000%</span>
          </div>
        </div>
      )}
      {backgroundImage && (
        <div className="background-scale">
          <label className="field">
            <span>
              Непрозрачность изображения <i>{backgroundOpacity}%</i>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={backgroundOpacity}
              onChange={(event) =>
                setBackgroundTransparency(100 - Number(event.target.value))
              }
            />
          </label>
          <div className="background-scale-ends">
            <span>0% — прозрачно</span>
            <span>100% — видно</span>
          </div>
        </div>
      )}
      {backgroundError && (
        <p className="note background-error" role="alert">
          {backgroundError}
        </p>
      )}
      <p className="note">
        Картинка отображается под схемой, подгоняется под её область и
        масштабируется вместе с холстом. Ползунок масштаба увеличивает её от 100 %
        (по размеру схемы) до 1000 %. Непрозрачность 0 % — подложка полностью
        прозрачна, 100 % — полностью видима. Настройки сохраняются вместе с
        проектом; в PDF подложка не экспортируется.
      </p>

      <FormulasHelp />
    </div>
  )
}

const MemoSettingsTab = memo(SettingsTab)