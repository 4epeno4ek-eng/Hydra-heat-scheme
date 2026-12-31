import { memo, useRef } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { ChangeEvent } from 'react'
import { APP_RELEASE_DATE, APP_VERSION, CONSUMER_TYPE_LABELS } from '../constants'
import { saveProjectWithNotice } from '../lib/projectIO'
import { useProjectStore } from '../store/useProjectStore'
import type { AppNode } from '../types'
import { GitHubLink } from './GitHubLink'

function nodeSubtitle(node: AppNode): string {
  switch (node.type) {
    case 'source':
      return 'Источник тепла'
    case 'consumer':
      return CONSUMER_TYPE_LABELS[node.data.consumerType] ?? 'Потребитель'
    case 'junction':
      return 'Узел / тройник'
    case 'comment':
      return 'Комментарий'
  }
}

export const LeftPanel = memo(function LeftPanel() {
  const nodes = useProjectStore((state) => state.project.nodes)
  const edgesCount = useProjectStore((state) => state.project.edges.length)
  const selectedNodeId = useProjectStore((state) => state.selectedNodeId)
  const createNewProject = useProjectStore((state) => state.createNewProject)
  const importProject = useProjectStore((state) => state.importProject)
  const setNotice = useProjectStore((state) => state.setNotice)
  const addSource = useProjectStore((state) => state.addSource)
  const addConsumer = useProjectStore((state) => state.addConsumer)
  const addJunction = useProjectStore((state) => state.addJunction)
  const connectionKind = useProjectStore((state) => state.connectionKind)
  const setConnectionKind = useProjectStore((state) => state.setConnectionKind)
  const backgroundBusy = useProjectStore((state) => state.backgroundBusy)
  const selectNode = useProjectStore((state) => state.selectNode)
  const { getNode, getZoom, setCenter } = useReactFlow()
  const fileRef = useRef<HTMLInputElement>(null)

  const objectNodes = nodes.filter((node) => node.type !== 'comment')
  const consumers = objectNodes.filter((node) => node.type === 'consumer').length
  const hasSource = objectNodes.some((node) => node.type === 'source')

  const handleNew = () => {
    if (
      nodes.length > 0 &&
      !window.confirm('Создать новую схему? Текущая схема будет очищена.')
    ) {
      return
    }
    createNewProject()
  }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const error = importProject(JSON.parse(text))
      if (error) setNotice({ kind: 'error', text: error })
    } catch {
      setNotice({ kind: 'error', text: 'Не удалось прочитать JSON-файл' })
    } finally {
      event.target.value = ''
    }
  }

  const focusNode = (id: string) => {
    selectNode(id)
    const node = getNode(id)
    if (!node) return
    const width = node.measured?.width ?? 0
    const height = node.measured?.height ?? 0
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: Math.max(getZoom(), 0.8),
      duration: 300,
    })
  }

  const handleSave = () =>
    saveProjectWithNotice(useProjectStore.getState().project, setNotice)

  return (
    <aside className="panel left">
      <div className="panel-section">
        <div className="section-label">Схема</div>
        <div className="button-row scheme-actions">
          <button className="btn btn-sm" onClick={handleNew}>
            Новая
          </button>
          <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
            Загрузить
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => void handleSave()}
            disabled={backgroundBusy}
            title={
              backgroundBusy
                ? 'Дождитесь, пока подложка подготовится, — иначе картинка не попадёт в файл'
                : 'Сохранить схему в файл .json'
            }
          >
            Сохранить
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={handleFile}
        />
      </div>

      <div className="panel-section">
        <div className="section-label">Добавить на схему</div>
        <button
          className="palette-btn"
          onClick={addSource}
          disabled={hasSource}
          title={hasSource ? 'Источник тепла уже добавлен — он может быть только один' : 'Добавить источник тепла'}
        >
          <span className="palette-icon source">И</span>
          <span className="palette-text">
            <b>Источник тепла</b>
            <small>{hasSource ? 'уже добавлен' : 'один на схему'}</small>
          </span>
        </button>
        <button className="palette-btn" onClick={addConsumer}>
          <span className="palette-icon consumer">П</span>
          <span className="palette-text">
            <b>Потребитель</b>
            <small>жилой дом, баня, бассейн…</small>
          </span>
        </button>
        <button className="palette-btn" onClick={addJunction}>
          <span className="palette-icon junction">У</span>
          <span className="palette-text">
            <b>Узел / тройник</b>
            <small>точка ветвления</small>
          </span>
        </button>
      </div>

      <div className="panel-section">
        <div className="section-label">Новая связь</div>
        <div
          className="connection-mode segmented"
          role="group"
          aria-label="Тип создаваемой связи"
        >
          <button
            className={`segmented-btn${connectionKind === 'pipe' ? ' active' : ''}`}
            onClick={() => setConnectionKind('pipe')}
            aria-pressed={connectionKind === 'pipe'}
          >
            Трубопровод
          </button>
          <button
            className={`segmented-btn${connectionKind === 'illustration' ? ' active' : ''}`}
            onClick={() => setConnectionKind('illustration')}
            aria-pressed={connectionKind === 'illustration'}
          >
            Пунктир
          </button>
        </div>
        <p className="note compact-note">Пунктир — без расчёта.</p>
      </div>

      <div className="panel-section grow">
        <div className="section-label">
          Объекты <span className="counter">{objectNodes.length}</span>
        </div>
        <div className="objects-list">
          {objectNodes.length === 0 && <div className="muted">Пока пусто</div>}
          {objectNodes.map((node) => (
            <button
              key={node.id}
              className={`object-item${selectedNodeId === node.id ? ' active' : ''}`}
              onClick={() => selectNode(node.id)}
              onDoubleClick={() => focusNode(node.id)}
            >
              <span className={`dot ${node.type}`} />
              <span className="object-text">
                <b>{String(node.data.name ?? '') || 'Без названия'}</b>
                <small>{nodeSubtitle(node)}</small>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="panel-foot">
        <div>
          {consumers} потр. · {edgesCount} связей
        </div>
        <GitHubLink />
        <div className="app-version">
          Версия {APP_VERSION} · {APP_RELEASE_DATE}
        </div>
        <div className="muted small">
          Соединяйте узлы, потянув за точку на карточке
        </div>
      </div>
    </aside>
  )
})
