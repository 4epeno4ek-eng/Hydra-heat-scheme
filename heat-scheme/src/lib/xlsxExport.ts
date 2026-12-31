import { strToU8, zipSync } from 'fflate'
import {
  CONSUMER_TYPE_LABELS,
  GRAVITY,
  NETWORK_LABELS,
  UNIT_LABELS,
} from '../constants'
import type { CalcResult, Project } from '../types'
import { powerFromKw } from './calc'
import type { SaveOutcome, SaveTarget } from './fileIO'
import { prepareFileSave, safeFileName } from './fileIO'
import { kpaToKgfM2, kpaToWaterColumn } from './format'

/** Номера форматов чисел в styles.xml. */
const FMT_3 = 164
const FMT_6 = 165
const FMT_0 = 166
const FMT_1 = 167

/** Стили ячеек в styles.xml. */
const STYLE_TITLE = 1
const STYLE_HEADER = 2
const STYLE_TEXT = 3
const STYLE_TEXT_CENTER = 4
const STYLE_NUM_3 = 5
const STYLE_NUM_6 = 6
const STYLE_NUM_0 = 7
const STYLE_NUM_1 = 8

type CellValue = string | number | null

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function columnName(index: number): string {
  let value = index
  let name = ''
  while (value >= 0) {
    name = String.fromCharCode(65 + (value % 26)) + name
    value = Math.floor(value / 26) - 1
  }
  return name
}

function cellXml(row: number, column: number, value: CellValue, style: number): string {
  const ref = `${columnName(column)}${row}`
  if (value === null || value === '') {
    return `<c r="${ref}" s="${style}"/>`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
  }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    String(value),
  )}</t></is></c>`
}

function rowXml(
  row: number,
  cells: (string | null)[],
  height?: number,
): string {
  const attrs = height ? ` ht="${height}" customHeight="1"` : ''
  return `<row r="${row}"${attrs}>${cells.filter(Boolean).join('')}</row>`
}

function safeSheetName(name: string): string {
  const cleaned = name
    .replace(/[[\]:*?/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31)
  return cleaned || 'Результаты'
}

function contentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
}

function workbookXml(sheetName: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
}

function workbookRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
}

function corePropsXml(): string {
  const stamp = new Date().toISOString()
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:creator>Гидравлические схемы</dc:creator>
<cp:lastModifiedBy>Гидравлические схемы</cp:lastModifiedBy>
<dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created>
<dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified>
</cp:coreProperties>`
}

function appPropsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Гидравлические схемы</Application></Properties>`
}

function stylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4">
<numFmt numFmtId="${FMT_3}" formatCode="0.000"/>
<numFmt numFmtId="${FMT_6}" formatCode="0.000000"/>
<numFmt numFmtId="${FMT_0}" formatCode="0"/>
<numFmt numFmtId="${FMT_1}" formatCode="0.0"/>
</numFmts>
<fonts count="4">
<font><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FF1F4E79"/><name val="Calibri"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFB2B2B2"/></left><right style="thin"><color rgb="FFB2B2B2"/></right><top style="thin"><color rgb="FFB2B2B2"/></top><bottom style="thin"><color rgb="FFB2B2B2"/></bottom><diagonal/></border>
<border><left/><right/><top/><bottom style="medium"><color rgb="FF7F7F7F"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="${FMT_3}" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="${FMT_6}" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="${FMT_0}" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="${FMT_1}" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
}

interface ParameterRow {
  label: string
  value: string | number
  numeric?: boolean
  digits?: 0 | 1 | 3 | 6
}

function parameterRows(project: Project, result: CalcResult): ParameterRow[] {
  const settings = project.settings
  return [
    {
      label: 'Единицы тепловой нагрузки',
      value: UNIT_LABELS[settings.unit],
    },
    {
      label: 'Сети в расчёте',
      value: result.networks.map((network) => NETWORK_LABELS[network]).join(', '),
    },
    {
      label: 'Температура подачи, °C',
      value: settings.tSupply,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Температура обратки, °C',
      value: settings.tReturn,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Температура ГВС, °C',
      value: settings.tDHWSupply,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Температура холодной воды, °C',
      value: settings.tDHWCold,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Температура подачи вентиляции, °C',
      value: settings.tVentSupply,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Температура обратки вентиляции, °C',
      value: settings.tVentReturn,
      numeric: true,
      digits: 0,
    },
    {
      label: 'Максимальная скорость, м/с',
      value: settings.maxVelocity,
      numeric: true,
      digits: 3,
    },
    {
      label: 'Минимальная скорость, м/с',
      value: settings.minVelocity,
      numeric: true,
      digits: 3,
    },
    {
      label: 'Максимальные удельные потери на трение, кгс/м²·м',
      value: settings.maxSpecificFriction,
      numeric: true,
      digits: 0,
    },
  ]
}

function numberStyle(digits: 0 | 1 | 3 | 6 | undefined): number {
  if (digits === 0) return STYLE_NUM_0
  if (digits === 1) return STYLE_NUM_1
  if (digits === 6) return STYLE_NUM_6
  return STYLE_NUM_3
}

function sheetXml(project: Project, result: CalcResult): string {
  const rows: string[] = []
  const merges: string[] = []
  const settings = project.settings
  let rowNumber = 1

  const addMerge = (ref: string) => merges.push(ref)

  // 1. Параметры расчёта
  const titleCells: (string | null)[] = []
  for (let column = 0; column < 5; column += 1) {
    titleCells.push(
      cellXml(rowNumber, column, column === 0 ? '1. Параметры расчёта' : null, STYLE_TITLE),
    )
  }
  rows.push(rowXml(rowNumber, titleCells, 22))
  addMerge('A1:E1')
  rowNumber += 1

  const headerCells: (string | null)[] = []
  for (let column = 0; column < 5; column += 1) {
    headerCells.push(
      cellXml(
        rowNumber,
        column,
        column === 0 ? 'Показатель' : column === 4 ? 'Значение' : null,
        STYLE_HEADER,
      ),
    )
  }
  rows.push(rowXml(rowNumber, headerCells, 22))
  addMerge('A2:D2')
  rowNumber += 1

  for (const row of parameterRows(project, result)) {
    const cells: (string | null)[] = []
    for (let column = 0; column < 5; column += 1) {
      cells.push(
        cellXml(
          rowNumber,
          column,
          column === 0 ? row.label : column === 4 ? row.value : null,
          column === 4
            ? row.numeric
              ? numberStyle(row.digits)
              : STYLE_TEXT_CENTER
            : STYLE_TEXT,
        ),
      )
    }
    rows.push(rowXml(rowNumber, cells, 28))
    addMerge(`A${rowNumber}:D${rowNumber}`)
    rowNumber += 1
  }

  rowNumber += 1 // пустая строка перед следующей таблицей

  // 2. Потребители
  const consumersTitle: (string | null)[] = []
  for (let column = 0; column < 11; column += 1) {
    consumersTitle.push(
      cellXml(
        rowNumber,
        column,
        column === 0 ? '2. Потребители' : null,
        STYLE_TITLE,
      ),
    )
  }
  rows.push(rowXml(rowNumber, consumersTitle, 22))
  addMerge(`A${rowNumber}:K${rowNumber}`)
  rowNumber += 1

  const consumerHeaders = [
    'Потребитель',
    'Тип',
    'Q отопления, Гкал/ч',
    'Q ГВС средняя, Гкал/ч',
    'k ГВС',
    'Q ГВС макс., Гкал/ч',
    'Q вентиляции, Гкал/ч',
    'G отопления, т/ч',
    'G ГВС, т/ч',
    'G вентиляции, т/ч',
    'G суммарный, т/ч',
  ]
  rows.push(
    rowXml(
      rowNumber,
      consumerHeaders.map((header, column) =>
        cellXml(rowNumber, column, header, STYLE_HEADER),
      ),
      45,
    ),
  )
  rowNumber += 1

  for (const consumer of result.consumers) {
    const values: CellValue[] = [
      consumer.name,
      CONSUMER_TYPE_LABELS[consumer.consumerType] ?? 'Другое',
      powerFromKw(consumer.qHeating, settings),
      powerFromKw(consumer.qDHW, settings),
      consumer.kDHW,
      powerFromKw(consumer.qDHWMax, settings),
      powerFromKw(consumer.qVentilation, settings),
      consumer.flowHeating,
      consumer.flowDHW,
      consumer.flowVentilation,
      consumer.flowTotal,
    ]
    const styles = [
      STYLE_TEXT,
      STYLE_TEXT,
      STYLE_NUM_6,
      STYLE_NUM_6,
      STYLE_NUM_1,
      STYLE_NUM_6,
      STYLE_NUM_6,
      STYLE_NUM_3,
      STYLE_NUM_3,
      STYLE_NUM_3,
      STYLE_NUM_3,
    ]
    rows.push(
      rowXml(
        rowNumber,
        values.map((value, column) =>
          cellXml(rowNumber, column, value, styles[column] ?? STYLE_TEXT),
        ),
        24,
      ),
    )
    rowNumber += 1
  }

  rowNumber += 1 // пустая строка перед следующей таблицей

  // 3. Результаты расчёта
  const resultsTitle: (string | null)[] = []
  for (let column = 0; column < 15; column += 1) {
    resultsTitle.push(
      cellXml(
        rowNumber,
        column,
        column === 0 ? '3. Результаты расчета' : null,
        STYLE_TITLE,
      ),
    )
  }
  rows.push(rowXml(rowNumber, resultsTitle, 22))
  addMerge(`A${rowNumber}:O${rowNumber}`)
  rowNumber += 1

  const resultHeaders = [
    'Участок',
    'Сеть',
    'Q, Гкал/ч',
    'G, т/ч',
    'V, м³/ч',
    'DN',
    'Dн, мм',
    's, мм',
    'd внутр., мм',
    'v, м/с',
    'R, Па/м',
    'R, кгс/м²·м',
    'ΔP, кПа',
    'ΔH, кгс/м²',
    'Δh, м вод. ст.',
  ]
  rows.push(
    rowXml(
      rowNumber,
      resultHeaders.map((header, column) =>
        cellXml(rowNumber, column, header, STYLE_HEADER),
      ),
      45,
    ),
  )
  rowNumber += 1

  for (const edge of result.edges) {
    for (const net of edge.networks) {
      const pressureKpa = net.pressureDrop / 1000
      const values: CellValue[] = [
        `${edge.fromName} → ${edge.toName}`,
        NETWORK_LABELS[net.network],
        powerFromKw(net.q, settings),
        net.flow,
        net.volumeFlow,
        net.dn,
        net.outerDiameter,
        net.wallThickness,
        net.innerDiameter,
        net.velocity,
        net.specificLoss,
        net.specificLoss / GRAVITY,
        pressureKpa,
        kpaToKgfM2(pressureKpa),
        kpaToWaterColumn(pressureKpa, settings.density),
      ]
      const styles = [
        STYLE_TEXT,
        STYLE_TEXT_CENTER,
        STYLE_NUM_6,
        STYLE_NUM_3,
        STYLE_NUM_3,
        STYLE_NUM_0,
        STYLE_NUM_0,
        STYLE_NUM_0,
        STYLE_NUM_0,
        STYLE_NUM_3,
        STYLE_NUM_3,
        STYLE_NUM_3,
        STYLE_NUM_3,
        STYLE_NUM_1,
        STYLE_NUM_3,
      ]
      rows.push(
        rowXml(
          rowNumber,
          values.map((value, column) =>
            cellXml(rowNumber, column, value, styles[column] ?? STYLE_TEXT),
          ),
          30,
        ),
      )
      rowNumber += 1
    }
  }

  const lastRow = Math.max(1, rowNumber - 1)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:O${lastRow}"/>
<sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/><col min="3" max="15" width="14" customWidth="1"/></cols>
<sheetData>${rows.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges
    .map((ref) => `<mergeCell ref="${ref}"/>`)
    .join('')}</mergeCells>
<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="portrait"/>
</worksheet>`
}

/** Собирает упрощённый отчёт: три таблицы, без ошибок и предупреждений. */
export function buildResultsXlsx(project: Project, result: CalcResult): Uint8Array {
  const files = {
    '[Content_Types].xml': strToU8(contentTypesXml()),
    '_rels/.rels': strToU8(rootRelsXml()),
    'xl/workbook.xml': strToU8(workbookXml(safeSheetName(project.name))),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml()),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml(project, result)),
    'xl/styles.xml': strToU8(stylesXml()),
    'docProps/core.xml': strToU8(corePropsXml()),
    'docProps/app.xml': strToU8(appPropsXml()),
  }
  return zipSync(files, { level: 6 })
}

export async function exportResultsToXlsx(
  project: Project,
  result: CalcResult,
): Promise<SaveOutcome> {
  const saveTarget: SaveTarget | null = await prepareFileSave({
    fileName: `${safeFileName(project.name, 'схема')}-результаты.xlsx`,
    description: 'Упрощённый отчёт расчёта (Excel)',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: '.xlsx',
  })
  if (!saveTarget) return 'cancelled'
  const bytes = buildResultsXlsx(project, result)
  const buffer = new ArrayBuffer(bytes.length)
  new Uint8Array(buffer).set(bytes)
  return saveTarget.write(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
}
