import { useEffect, useState } from 'react'
import { exportSchemeToDxf } from '../lib/dxfExport'
import { prepareFileSave, safeFileName } from '../lib/fileIO'
import { exportResultsToFile } from '../lib/resultsExport'
import { exportResultsToXlsx } from '../lib/xlsxExport'
import { useProjectStore } from '../store/useProjectStore'
import type { NetworkView } from '../types'

const NETWORK_VIEWS: { value: NetworkView; label: string; title: string }[] = [
  { value: 'both', label: 'Все сети', title: 'Показывать ЦО, ГВС и вентиляцию' },
  { value: 'heating', label: 'ЦО', title: 'Показывать только отопление' },
  { value: 'dhw', label: 'ГВС', title: 'Показывать только ГВС' },
  { value: 'ventilation', label: 'ВЕНТ', title: 'Показывать только вентиляцию' },
]

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="7" y="7" width="9" height="9" rx="2" />
      <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
    </svg>
  )
}

function CutIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="5" cy="5" r="2" />
      <circle cx="5" cy="15" r="2" />
      <path d="M7 6.2 16 14M7 13.8 16 6" />
    </svg>
  )
}

function PasteIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M7 4H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
      <rect x="7" y="2.5" width="6" height="4" rx="1.5" />
    </svg>
  )
}

export function Toolbar() {
  const [pdfBusy, setPdfBusy] = useState(false)
  const [dxfBusy, setDxfBusy] = useState(false)
  const [xlsxBusy, setXlsxBusy] = useState(false)
  const projectName = useProjectStore((state) => state.project.name)
  const result = useProjectStore((state) => state.result)
  const notice = useProjectStore((state) => state.notice)
  const networkView = useProjectStore((state) => state.networkView)
  const setNetworkView = useProjectStore((state) => state.setNetworkView)
  const calculate = useProjectStore((state) => state.calculate)
  const clearResult = useProjectStore((state) => state.clearResult)
  const undo = useProjectStore((state) => state.undo)
  const redo = useProjectStore((state) => state.redo)
  const selectedNodeId = useProjectStore((state) => state.selectedNodeId)
  const clipboard = useProjectStore((state) => state.clipboard)
  const copySelectedNode = useProjectStore((state) => state.copySelectedNode)
  const cutSelectedNode = useProjectStore((state) => state.cutSelectedNode)
  const pasteNode = useProjectStore((state) => state.pasteNode)
  const canUndo = useProjectStore((state) => state.past.length > 0)
  const canRedo = useProjectStore((state) => state.future.length > 0)
  const canvasResultMode = useProjectStore((state) => state.canvasResultMode)
  const setCanvasResultMode = useProjectStore(
    (state) => state.setCanvasResultMode,
  )
  const canShowDiameters = Boolean(result && result.errors.length === 0)
  const activeResultMode = canShowDiameters ? canvasResultMode : 'full'
  const renameProject = useProjectStore((state) => state.renameProject)
  const setNotice = useProjectStore((state) => state.setNotice)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3500)
    return () => clearTimeout(timer)
  }, [notice, setNotice])

  const handleExport = async () => {
    if (!result) return
    const project = useProjectStore.getState().project
    const outcome = await exportResultsToFile(project, result)
    if (outcome === 'saved') {
      setNotice({ kind: 'info', text: 'Результаты сохранены в файл' })
    } else if (outcome === 'downloaded') {
      setNotice({
        kind: 'info',
        text: 'Браузер не умеет выбирать папку — файл скачан в «Загрузки»',
      })
    }
  }

  const handleXlsx = async () => {
    if (!result || xlsxBusy) return
    const project = useProjectStore.getState().project
    setXlsxBusy(true)
    try {
      const outcome = await exportResultsToXlsx(project, result)
      if (outcome === 'saved') {
        setNotice({ kind: 'info', text: 'Отчёт сохранён в Excel' })
      } else if (outcome === 'downloaded') {
        setNotice({
          kind: 'info',
          text: 'Браузер не умеет выбирать папку — XLSX скачан в «Загрузки»',
        })
      }
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Не удалось сохранить Excel',
      })
    } finally {
      setXlsxBusy(false)
    }
  }

  const handleDxf = async () => {
    if (dxfBusy) return
    const project = useProjectStore.getState().project
    setDxfBusy(true)
    try {
      // Диалог сохранения открываем сразу: браузер разрешает его только
      // пока жива пользовательская активация после нажатия кнопки.
      const saveTarget = await prepareFileSave({
        fileName: `${safeFileName(project.name, 'схема')}-схема.dxf`,
        description: 'Схема с результатами расчёта (DXF)',
        mime: 'application/dxf',
        extension: '.dxf',
      })
      if (!saveTarget) return

      const outcome = await exportSchemeToDxf(
        project,
        result,
        networkView,
        activeResultMode,
        saveTarget,
      )
      if (outcome === 'saved') {
        setNotice({ kind: 'info', text: 'DXF сохранён' })
      } else if (outcome === 'downloaded') {
        setNotice({
          kind: 'info',
          text: 'Браузер не умеет выбирать папку — DXF скачан в «Загрузки»',
        })
      }
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Не удалось сохранить DXF',
      })
    } finally {
      setDxfBusy(false)
    }
  }

  const handlePdf = async () => {
    if (pdfBusy) return
    const project = useProjectStore.getState().project
    setPdfBusy(true)
    try {
      // Сначала диалог сохранения, потом тяжёлая генерация PDF — иначе
      // браузер теряет пользовательскую активацию и уходит в «Загрузки».
      const saveTarget = await prepareFileSave({
        fileName: `${safeFileName(project.name, 'схема')}-схема.pdf`,
        description: 'Схема и результаты расчёта (PDF)',
        mime: 'application/pdf',
        extension: '.pdf',
      })
      if (!saveTarget) return

      const { exportSchemeToPdf } = await import('../lib/pdfExport')
      const outcome = await exportSchemeToPdf(project, result, saveTarget)
      if (outcome === 'saved') {
        setNotice({ kind: 'info', text: 'PDF сохранён' })
      } else if (outcome === 'downloaded') {
        setNotice({
          kind: 'info',
          text: 'Браузер не умеет выбирать папку — PDF скачан в «Загрузки»',
        })
      }
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Не удалось сохранить PDF',
      })
    } finally {
      setPdfBusy(false)
    }
  }

  return (

    <header className="toolbar">
      <div className="brand">
        <div className="brand-mark">ГС</div>
        <div className="brand-text">
          <div className="brand-title">Гидравлические схемы</div>
          <div className="brand-sub">расчёт расходов и диаметров</div>
        </div>
      </div>
      <input
        className="project-name"
        type="text"
        value={projectName}
        placeholder="Название проекта"
        title="Название проекта"
        aria-label="Название проекта"
        onChange={(event) => renameProject(event.target.value)}
      />
      <div className="history-actions" role="group" aria-label="История изменений">
        <button
          className="btn btn-icon"
          onClick={undo}
          disabled={!canUndo}
          aria-label="Отменить"
          title="Отменить последнее изменение (Ctrl+Z)"
        >
          ↶
        </button>
        <button
          className="btn btn-icon"
          onClick={redo}
          disabled={!canRedo}
          aria-label="Повторить"
          title="Повторить отменённое изменение (Ctrl+Y или Ctrl+Shift+Z)"
        >
          ↷
        </button>
      </div>
      <div className="clipboard-actions" role="group" aria-label="Буфер обмена">
        <button
          className="btn btn-icon"
          onClick={copySelectedNode}
          disabled={!selectedNodeId}
          aria-label="Копировать выбранный объект"
          title="Копировать выбранный объект (Ctrl+C)"
        >
          <CopyIcon />
        </button>
        <button
          className="btn btn-icon"
          onClick={cutSelectedNode}
          disabled={!selectedNodeId}
          aria-label="Вырезать выбранный объект"
          title="Вырезать выбранный объект (Ctrl+X)"
        >
          <CutIcon />
        </button>
        <button
          className="btn btn-icon"
          onClick={pasteNode}
          disabled={!clipboard}
          aria-label="Вставить объект из буфера"
          title="Вставить объект из буфера (Ctrl+V)"
        >
          <PasteIcon />
        </button>
      </div>
      <div className="toolbar-spacer" />
      <div className="segmented" role="group" aria-label="Отображение сетей на схеме">
        <span className="segmented-label">Сети:</span>
        {NETWORK_VIEWS.map((item) => (
          <button
            key={item.value}
            className={`segmented-btn${networkView === item.value ? ' active' : ''}`}
            onClick={() => setNetworkView(item.value)}
            title={item.title}
            aria-pressed={networkView === item.value}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        className="segmented result-mode"
        role="group"
        aria-label="Подписи результатов на холсте"
      >
        <span className="segmented-label">Подписи:</span>
        <button
          className={`segmented-btn${activeResultMode === 'full' ? ' active' : ''}`}
          onClick={() => setCanvasResultMode('full')}
          aria-pressed={activeResultMode === 'full'}
          title="Показывать на холсте все результаты расчёта"
        >
          Все
        </button>
        <button
          className={`segmented-btn${activeResultMode === 'fullNoLength' ? ' active' : ''}`}
          onClick={() => setCanvasResultMode('fullNoLength')}
          disabled={!canShowDiameters}
          aria-pressed={activeResultMode === 'fullNoLength'}
          title={
            canShowDiameters
              ? 'Показывать все результаты расчёта, кроме длины участка; влияет на PDF'
              : 'Сначала выполните расчёт без ошибок'
          }
        >
          Без L
        </button>
        <button
          className={`segmented-btn${activeResultMode === 'dn' ? ' active' : ''}`}
          onClick={() => setCanvasResultMode('dn')}
          disabled={!canShowDiameters}
          aria-pressed={activeResultMode === 'dn'}
          title={
            canShowDiameters
              ? 'Показывать только диаметры; влияет на PDF'
              : 'Сначала выполните расчёт без ошибок'
          }
        >
          DN
        </button>
        <button
          className={`segmented-btn${activeResultMode === 'compact' ? ' active' : ''}`}
          onClick={() => setCanvasResultMode('compact')}
          disabled={!canShowDiameters}
          aria-pressed={activeResultMode === 'compact'}
          title={
            canShowDiameters
              ? 'Показывать только диаметры и длины участков; влияет на PDF'
              : 'Сначала выполните расчёт без ошибок'
          }
        >
          DN + L
        </button>
      </div>
      <span
        className={`status-chip${result ? ' ready' : ''}`}
        title={
          result
            ? `Рассчитано: ${new Date(result.calculatedAt).toLocaleString('ru-RU')}`
            : 'Расчёт не выполнен'
        }
      >
        {result
          ? new Date(result.calculatedAt).toLocaleTimeString('ru-RU', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : '—'}
      </span>
      <button
        className="btn btn-sm"
        onClick={handleExport}
        disabled={!result}
        title={result ? 'Экспорт результатов в CSV' : 'Сначала выполните расчёт'}
      >
        CSV
      </button>
      <button
        className="btn btn-sm"
        onClick={handleXlsx}
        disabled={!result || xlsxBusy}
        title={
          result
            ? 'Экспорт упрощённого отчёта расчёта в Excel (XLSX)'
            : 'Сначала выполните расчёт'
        }
      >
        {xlsxBusy ? 'XLSX…' : 'XLSX'}
      </button>
      <button
        className="btn btn-sm"
        onClick={handleDxf}
        disabled={dxfBusy}
        title="Сохранить схему с результатами расчёта в DXF"
      >
        {dxfBusy ? 'DXF…' : 'DXF'}
      </button>
      <button
        className="btn btn-sm"
        onClick={handlePdf}
        disabled={pdfBusy}
        title="Сохранить схему и таблицы расчёта в PDF"
      >
        {pdfBusy ? 'PDF…' : 'PDF'}
      </button>
      <button
        className="btn btn-sm"
        onClick={clearResult}
        disabled={!result}
        title={
          result
            ? 'Убрать с холста подписи, цвета и статусы расчёта. Схема и исходные данные останутся'
            : 'Сначала выполните расчёт'
        }
      >
        Очистить
      </button>
      <button className="btn btn-primary" onClick={calculate}>
        Рассчитать
      </button>
      {notice && <div className={`toast ${notice.kind}`}>{notice.text}</div>}
    </header>
  )
}
