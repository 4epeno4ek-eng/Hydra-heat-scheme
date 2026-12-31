import { getNodesBounds, getViewportForBounds } from '@xyflow/react'
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import boldFontUrl from '../assets/fonts/PT_Sans-Web-Bold.ttf?url'
import regularFontUrl from '../assets/fonts/PT_Sans-Web-Regular.ttf?url'
import type { CalcResult, PiezometrySeries, Project } from '../types'
import type { SaveOutcome, SaveTarget } from './fileIO'
import { getSchemeNodes } from './flowRegistry'
import { buildReportSections } from './reportSections'
import { fmtFixed, kpaToKgfM2, kpaToWaterColumn } from './format'
import { useProjectStore } from '../store/useProjectStore'
import type { ReportSection } from './reportSections'

const MARGIN = 10
const SCHEME_WIDTH = 1800
const SCHEME_HEIGHT = 1100

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

async function fetchFontBase64(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Не удалось загрузить шрифт для PDF')
  return arrayBufferToBase64(await response.arrayBuffer())
}

/**
 * Снимок всей схемы с холста (не только видимой области).
 * Фоновая подложка намеренно скрывается и в PDF не попадает.
 */
async function captureScheme(): Promise<string> {
  const nodes = getSchemeNodes()
  if (nodes.length === 0) throw new Error('На холсте нет элементов схемы')
  const element = document.querySelector<HTMLElement>('.react-flow__viewport')
  if (!element) throw new Error('Не найден холст схемы')

  const bounds = getNodesBounds(nodes)
  const viewport = getViewportForBounds(bounds, SCHEME_WIDTH, SCHEME_HEIGHT, 0.05, 2, 0.08)
  const backdrop = document.querySelector<HTMLElement>('.canvas-backdrop')
  const previousDisplay = backdrop?.style.display
  const previousBackgroundImage = backdrop?.style.backgroundImage
  if (backdrop) {
    backdrop.style.display = 'none'
    // html-to-image клонирует вычисленные стили, включая data-URL подложки
    // (до ~1.8 МБ). Даже скрытый элемент попадает в клон, и картинку
    // приходится заново декодировать/кодировать при съёмке — из-за этого
    // экспорт PDF заметно подвисал на схемах с фоном.
    backdrop.style.backgroundImage = 'none'
  }
  element.classList.add('pdf-scheme-capture')

  try {
    return await toPng(element, {
      backgroundColor: '#ffffff',
      width: SCHEME_WIDTH,
      height: SCHEME_HEIGHT,
      pixelRatio: 2,
      style: {
        width: `${SCHEME_WIDTH}px`,
        height: `${SCHEME_HEIGHT}px`,
        transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
      },
    })
  } finally {
    element.classList.remove('pdf-scheme-capture')
    if (backdrop) {
      backdrop.style.display = previousDisplay ?? ''
      backdrop.style.backgroundImage = previousBackgroundImage ?? ''
    }
  }
}

function loadImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.width, height: image.height })
    image.onerror = () => reject(new Error('Не удалось прочитать изображение схемы'))
    image.src = dataUrl
  })
}

/** Рисует пьезометрический график векторно и возвращает новый курсор по Y. */
function drawPiezoChart(
  doc: jsPDF,
  series: PiezometrySeries,
  fallback: boolean,
  density: number,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const points = series.points
  const lastDistance = points[points.length - 1]?.distance ?? 0
  const xMax = lastDistance > 0 ? lastDistance : 1
  const heads = points.flatMap((point) => [point.headSupply, point.headReturn])
  let yMin = Math.min(...heads)
  let yMax = Math.max(...heads)
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0
    yMax = 10
  }
  if (yMax - yMin < 2) {
    const middle = (yMax + yMin) / 2
    yMin = middle - 1
    yMax = middle + 1
  }
  const padY = (yMax - yMin) * 0.38
  yMin -= padY
  yMax += padY

  const plotX = x + 16
  const plotY = y + 3
  const plotW = width - 19
  const plotH = height - 18
  const sx = (distance: number) => plotX + (distance / xMax) * plotW
  const sy = (head: number) => plotY + plotH - ((head - yMin) / (yMax - yMin)) * plotH

  doc.setDrawColor(148, 163, 184)
  doc.setLineWidth(0.2)
  doc.line(plotX, plotY, plotX, plotY + plotH)
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH)

  doc.setFontSize(6.5)
  const ticks = 4
  for (let index = 0; index <= ticks; index += 1) {
    const value = yMin + ((yMax - yMin) * index) / ticks
    const tickY = sy(value)
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.1)
    doc.line(plotX, tickY, plotX + plotW, tickY)
    doc.setTextColor(100, 116, 139)
    doc.text(fmtFixed(value, 1), plotX - 2, tickY + 1.1, { align: 'right' })
  }

  doc.setTextColor(100, 116, 139)
  doc.text('0', plotX, plotY + plotH + 4)
  doc.text(`${fmtFixed(lastDistance, 0)} м`, plotX + plotW, plotY + plotH + 4, {
    align: 'right',
  })
  doc.text('м', plotX - 2, plotY - 1.4, { align: 'right' })

  doc.setDrawColor(37, 99, 235)
  doc.setLineWidth(0.5)
  for (let index = 1; index < points.length; index += 1) {
    doc.line(
      sx(points[index - 1].distance),
      sy(points[index - 1].headSupply),
      sx(points[index].distance),
      sy(points[index].headSupply),
    )
  }

  doc.setLineDashPattern([1.2, 0.9], 0)
  for (let index = 1; index < points.length; index += 1) {
    doc.line(
      sx(points[index - 1].distance),
      sy(points[index - 1].headReturn),
      sx(points[index].distance),
      sy(points[index].headReturn),
    )
  }
  doc.setLineDashPattern([], 0)

  doc.setDrawColor(37, 99, 235)
  doc.setLineWidth(0.3)
  for (const point of points) {
    doc.setFillColor(37, 99, 235)
    doc.circle(sx(point.distance), sy(point.headSupply), 0.55, 'F')
    doc.setFillColor(255, 255, 255)
    doc.circle(sx(point.distance), sy(point.headReturn), 0.55, 'FD')
  }

  const fontSize = 5.6
  const lineHeight = 3.05
  doc.setFontSize(fontSize)

  const withOpacity = (opacity: number, draw: () => void) => {
    const api = doc as unknown as {
      GState?: new (options: { opacity: number }) => unknown
      setGState?: (gState: unknown) => void
    }
    if (api.GState && api.setGState) {
      api.setGState(new api.GState({ opacity }))
      draw()
      api.setGState(new api.GState({ opacity: 1 }))
      return
    }
    draw()
  }

  const drawLabel = (
    lines: string[],
    centerX: number,
    side: 'above' | 'below',
    anchorTop: number,
    anchorBottom: number,
  ) => {
    const textWidth = Math.max(...lines.map((line) => doc.getTextWidth(line)))
    const boxWidth = textWidth + 2.4
    const boxHeight = 1.6 + lines.length * lineHeight
    const minY = plotY + 0.5
    const maxY = plotY + plotH - 0.5

    let boxY = side === 'above' ? anchorTop - boxHeight - 2.5 : anchorBottom + 2.5
    if (side === 'above' && boxY < minY) boxY = anchorBottom + 2.5
    if (side === 'below' && boxY + boxHeight > maxY) boxY = anchorTop - boxHeight - 2.5
    boxY = Math.max(minY, Math.min(boxY, maxY - boxHeight))

    let boxX = centerX - boxWidth / 2
    boxX = Math.max(plotX + 0.5, Math.min(boxX, plotX + plotW - boxWidth - 0.5))

    // разводим карточки, чтобы они не накладывались друг на друга
    const overlaps = (x: number, y: number) =>
      placed.some(
        (rect) =>
          x < rect.x + rect.w + 1.5 &&
          x + boxWidth > rect.x - 1.5 &&
          y < rect.y + rect.h + 1.5 &&
          y + boxHeight > rect.y - 1.5,
      )

    let attempt = 0
    while (overlaps(boxX, boxY) && attempt < 6) {
      attempt += 1
      const step = boxHeight + 2
      if (side === 'above') {
        if (boxY - step >= minY) {
          boxY -= step
          continue
        }
        boxY = Math.min(boxY + step, maxY - boxHeight)
        continue
      }
      if (boxY + step + boxHeight <= maxY) {
        boxY += step
        continue
      }
      boxY = Math.max(minY, boxY - step)
    }

    while (overlaps(boxX, boxY) && boxX + boxWidth + 2 <= plotX + plotW - 0.5) {
      boxX += 2
    }

    placed.push({ x: boxX, y: boxY, w: boxWidth, h: boxHeight })

    withOpacity(0.68, () => {
      doc.setFillColor(255, 255, 255)
      doc.rect(boxX, boxY, boxWidth, boxHeight, 'F')
    })

    doc.setTextColor(30, 41, 59)
    lines.forEach((line, index) => {
      doc.text(line, boxX + 1.2, boxY + 3.2 + index * lineHeight)
    })
  }

  const safeDensity = density > 0 ? density : 1000
  const placed: { x: number; y: number; w: number; h: number }[] = []
  points.forEach((point, index) => {
    const lines = [
      `${point.name.slice(0, 20)} · L ${fmtFixed(point.distance, 0)} м`,
      `Hп ${fmtFixed(point.headSupply, 2)} м · Hо ${fmtFixed(point.headReturn, 2)} м`,
      `ΔH ${fmtFixed(point.available, 2)} м · ΔP ${fmtFixed(point.sectionLoss, 3)} кПа`,
      `(${fmtFixed(kpaToKgfM2(point.sectionLoss), 1)} кгс/м² · ${fmtFixed(kpaToWaterColumn(point.sectionLoss, safeDensity), 3)} м вод. ст.)`,
    ]
    drawLabel(
      lines,
      sx(point.distance),
      index % 2 === 0 ? 'above' : 'below',
      sy(point.headSupply),
      sy(point.headReturn),
    )
  })

  doc.setTextColor(30, 41, 59)
  doc.setFontSize(7)
  doc.text(
    `Магистраль: ${points[0]?.name ?? 'Источник'} — ${series.consumerName} · ${fmtFixed(lastDistance, 0)} м`,
    x,
    y + height + 3.5,
  )
  doc.setTextColor(100, 116, 139)
  doc.setFontSize(6.5)
  doc.text(
    fallback
      ? 'выбранный потребитель не найден в этой сети — показана ветка с наибольшими потерями; подача — сплошная, обратка — пунктир'
      : 'подача — сплошная, обратка — пунктир; карточки точек чередуются — над кривыми и под ними, чтобы не накладываться',
    x,
    y + height + 7.5,
  )

  return y + height + 11
}

function lastTableY(doc: jsPDF, fallback: number): number {
  const store = doc as unknown as { lastAutoTable?: { finalY?: number } }
  const finalY = store.lastAutoTable?.finalY
  return typeof finalY === 'number' ? finalY : fallback
}

/** Рисует раздел отчёта, начиная с курсора startY, и возвращает новый курсор. */
function renderSection(
  doc: jsPDF,
  section: ReportSection,
  pageWidth: number,
  pageHeight: number,
  startY: number,
): number {
  let y = startY
  doc.setFont('PT Sans', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(15, 23, 42)
  if (section.title) {
    doc.text(section.title, MARGIN, y + 6)
    y += 11
  }
  doc.setFont('PT Sans', 'normal')

  const textOnly = !section.head && section.rows.every((row) => row.length <= 1)
  if (textOnly) {
    doc.setFontSize(9)
    for (const row of section.rows) {
      const lines = doc.splitTextToSize(row[0] ?? '', pageWidth - MARGIN * 2) as string[]
      for (const line of lines) {
        if (y > pageHeight - MARGIN - 4) {
          doc.addPage('a4', 'landscape')
          y = MARGIN
        }
        doc.text(line, MARGIN, y + 4)
        y += 4.6
      }
    }
    return y + 4
  }

  autoTable(doc, {
    startY: y,
    head: section.head ? [section.head] : undefined,
    body: section.rows,
    margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: MARGIN },
    didParseCell: (data) => {
      // В PT Sans нет греческой λ. В стандартном PDF-шрифте Symbol
      // строчная «l» соответствует λ, поэтому подменяем только отрисовку.
      if (data.section === 'head' && data.cell.text.includes('λ')) {
        data.cell.text = ['l']
        data.cell.styles.font = 'symbol'
        data.cell.styles.fontStyle = 'normal'
      }
    },
    styles: {
      font: 'PT Sans',
      fontSize: 7.5,
      cellPadding: 1.3,
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
      textColor: [30, 41, 59],
    },
    headStyles: {
      font: 'PT Sans',
      fontStyle: 'bold',
      fontSize: 7.5,
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
    },
    alternateRowStyles: { fillColor: [246, 248, 252] },
    columnStyles: section.head ? undefined : { 0: { fontStyle: 'bold', cellWidth: 95 } },
    horizontalPageBreak: Boolean(section.head && section.head.length > 8),
    horizontalPageBreakRepeat: 0,
  })

  return lastTableY(doc, pageHeight) + 8
}

/** Собирает PDF: первая страница — схема, дальше таблицы отчёта (как в CSV). */
export async function exportSchemeToPdf(
  project: Project,
  result: CalcResult | null,
  saveTarget: SaveTarget,
): Promise<SaveOutcome> {
  const [image, regular, bold] = await Promise.all([
    captureScheme(),
    fetchFontBase64(regularFontUrl),
    fetchFontBase64(boldFontUrl),
  ])

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  doc.addFileToVFS('PT-Sans-Regular.ttf', regular)
  doc.addFont('PT-Sans-Regular.ttf', 'PT Sans', 'normal')
  doc.addFileToVFS('PT-Sans-Bold.ttf', bold)
  doc.addFont('PT-Sans-Bold.ttf', 'PT Sans', 'bold')

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()

  doc.setFont('PT Sans', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(15, 23, 42)
  doc.text(`Схема: ${project.name.trim() || 'Без названия'}`, MARGIN, MARGIN + 4)

  doc.setFont('PT Sans', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  const stamp = new Date().toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  doc.text(`Дата: ${stamp}`, MARGIN, MARGIN + 9.5)
  if (result) {
    doc.setFontSize(7.5)
    doc.text(
      'Примечание: * — диаметр подобран автоматически; диаметры без звёздочки заданы вручную.',
      MARGIN,
      MARGIN + 14.5,
    )
  }
  doc.setTextColor(15, 23, 42)

  const imageSize = await loadImageSize(image)
  const top = MARGIN + (result ? 18 : 13)
  const areaWidth = pageWidth - MARGIN * 2
  const areaHeight = pageHeight - top - MARGIN
  const scale = Math.min(areaWidth / imageSize.width, areaHeight / imageSize.height)
  const drawWidth = imageSize.width * scale
  const drawHeight = imageSize.height * scale
  doc.addImage(
    image,
    'PNG',
    MARGIN + (areaWidth - drawWidth) / 2,
    top + (areaHeight - drawHeight) / 2,
    drawWidth,
    drawHeight,
  )

  if (!result) {
    doc.addPage('a4', 'landscape')
    doc.setFont('PT Sans', 'bold')
    doc.setFontSize(12)
    doc.text('Таблицы не сформированы', MARGIN, MARGIN + 10)
    doc.setFont('PT Sans', 'normal')
    doc.setFontSize(9)
    doc.text(
      'Чтобы добавить в PDF результаты, выполните расчёт на верхней панели.',
      MARGIN,
      MARGIN + 17,
    )
  } else {
    doc.addPage('a4', 'landscape')
    let cursor = MARGIN
    for (const section of buildReportSections(project, result)) {
      const estimated =
        section.rows.length * 6.5 +
        (section.head ? 10 : 6) +
        (section.title ? 11 : 0) +
        (section.head && section.head.length > 8 ? 12 : 0)
      const remaining = pageHeight - MARGIN - cursor
      if (remaining < Math.min(estimated, pageHeight - MARGIN * 3) && cursor > MARGIN) {
        doc.addPage('a4', 'landscape')
        cursor = MARGIN
      }
      cursor = renderSection(doc, section, pageWidth, pageHeight, cursor)

      const piezoNetwork = section.network
      if (piezoNetwork && !section.head) {
        const seriesList = result.piezometry.filter((item) => item.network === piezoNetwork)
        const selectedId = useProjectStore.getState().piezoConsumerId
        const selected = selectedId
          ? seriesList.find((item) => item.consumerId === selectedId)
          : undefined
        let fallback = false
        let main = selected
        if (!main) {
          fallback = Boolean(selectedId)
          main = seriesList[0]
          for (const item of seriesList) {
            const last = item.points[item.points.length - 1]
            const best = main?.points[main.points.length - 1]
            if ((last?.totalLoss ?? 0) > (best?.totalLoss ?? 0)) main = item
          }
        }
        if (main) {
          const chartHeight = 100
          if (pageHeight - MARGIN - cursor < chartHeight + 18) {
            doc.addPage('a4', 'landscape')
            cursor = MARGIN
          }
          cursor = drawPiezoChart(
            doc,
            main,
            fallback,
            project.settings.density,
            MARGIN + 2,
            cursor + 2,
            pageWidth - MARGIN * 2 - 4,
            chartHeight,
          )
        }
      }
    }
  }

  return saveTarget.write(doc.output('blob'))
}

