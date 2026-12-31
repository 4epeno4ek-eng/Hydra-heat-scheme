import { z } from 'zod'
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_LOCAL_LOSS_SHARE,
  DEFAULT_PIPE_LENGTH,
  DEFAULT_ROUGHNESS,
  DEFAULT_SETTINGS,
  MIN_VELOCITY,
} from '../constants'
import type { Notice, Project } from '../types'
import { safeFileName, saveTextToFile } from './fileIO'
import type { SaveOutcome } from './fileIO'
import { normalizeProject } from './project'

const settingsSchema = z.object({
  unit: z.enum(['kW', 'Gcal']),
  headUnit: z.enum(['m', 'atm']).default('m'),
  tSupply: z.number(),
  tReturn: z.number(),
  tDHWSupply: z.number(),
  tDHWCold: z.number().default(DEFAULT_SETTINGS.tDHWCold),
  tVentSupply: z.number().default(DEFAULT_SETTINGS.tVentSupply),
  tVentReturn: z.number().default(DEFAULT_SETTINGS.tVentReturn),
  headSupply: z.number().default(DEFAULT_SETTINGS.headSupply),
  headReturn: z.number().default(DEFAULT_SETTINGS.headReturn),
  headSupplyDHW: z.number().default(DEFAULT_SETTINGS.headSupplyDHW),
  headReturnDHW: z.number().default(DEFAULT_SETTINGS.headReturnDHW),
  headSupplyVent: z.number().default(DEFAULT_SETTINGS.headSupplyVent),
  headReturnVent: z.number().default(DEFAULT_SETTINGS.headReturnVent),
  maxVelocity: z.number(),
  minVelocity: z.number().nonnegative().default(MIN_VELOCITY),
  maxSpecificFriction: z.number().nonnegative().default(DEFAULT_SETTINGS.maxSpecificFriction),
  snapRadius: z.number().default(DEFAULT_SETTINGS.snapRadius),
  reserve: z.number(),
  density: z.number(),
  roughness: z.number().nonnegative().default(DEFAULT_ROUGHNESS),
  localLossShare: z.number().nonnegative().default(DEFAULT_LOCAL_LOSS_SHARE),
})

const sourceDataSchema = z.object({
  kind: z.literal('source'),
  name: z.string(),
})

const consumerDataSchema = z.object({
  kind: z.literal('consumer'),
  name: z.string(),
  consumerType: z.enum([
    'residential',
    'public',
    'educational',
    'industrial',
    'kindergarten',
    'bathhouse',
    'swimmingPool',
    'administrative',
    'shop',
    'school',
    'hospital',
    'polyclinic',
    'other',
  ]),
  qHeating: z.number().nonnegative('Нагрузка отопления не может быть отрицательной'),
  qDHW: z.number().nonnegative('Нагрузка ГВС не может быть отрицательной'),
  kDHW: z.number().optional(),
  qVentilation: z.number().nonnegative('Нагрузка вентиляции не может быть отрицательной').default(0),
})

const junctionDataSchema = z.object({
  kind: z.literal('junction'),
  name: z.string(),
})

const commentDataSchema = z.object({
  kind: z.literal('comment'),
  text: z.string(),
  printInPdf: z.boolean().optional(),
  locked: z.boolean().optional(),
})

const nodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['source', 'consumer', 'junction', 'comment']),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.union([
    sourceDataSchema,
    consumerDataSchema,
    junctionDataSchema,
    commentDataSchema,
  ]),
})

const edgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().nullish(),
  targetHandle: z.string().nullish(),
  data: z
    .object({
      kind: z.enum(['pipe', 'illustration']).optional(),
      highlighted: z.boolean().optional(),
      hideResultsOnCanvas: z.boolean().optional(),
      routeOffset: z
        .object({ x: z.number(), y: z.number() })
        .optional(),
      labelOffset: z
        .object({ x: z.number(), y: z.number() })
        .optional(),
      highlightColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional().catch(DEFAULT_HIGHLIGHT_COLOR),
      // manualDn — устаревшее поле старых файлов, переносится в обе сети.
      manualDn: z.number().nullable().optional(),
      manualDnHeating: z.number().nullable().optional(),
      manualDnDHW: z.number().nullable().optional(),
      manualDnVentilation: z.number().nullable().optional(),
      length: z.number().nonnegative().default(DEFAULT_PIPE_LENGTH),
    })
    .optional(),
})

const projectSchema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1),
    name: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    settings: settingsSchema,
    nodes: z.array(nodeSchema),
    edges: z.array(edgeSchema),
    // Фон — необязательное оформление: старый или повреждённый проект
    // должен загрузиться и без него.
    backgroundImage: z.string().nullable().optional().catch(null),
    backgroundScale: z.number().optional().catch(100),
    backgroundTransparency: z.number().optional().catch(50),
  })
  .superRefine((value, ctx) => {
    value.nodes.forEach((node, index) => {
      if (node.type !== node.data.kind) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `тип узла «${node.type}» не совпадает с данными «${node.data.kind}»`,
          path: ['nodes', index],
        })
      }
    })
  })

type ParseResult =
  | { ok: true; project: Project }
  | { ok: false; error: string }

export function parseProject(raw: unknown): ParseResult {
  const parsed = projectSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path.join('.') ?? ''
    return {
      ok: false,
      error: `Некорректный файл проекта${path ? ` (${path})` : ''}: ${issue?.message ?? 'неизвестная ошибка'}`,
    }
  }
  return { ok: true, project: normalizeProject(parsed.data as unknown as Project) }
}

export async function saveProjectToFile(project: Project): Promise<SaveOutcome> {
  return saveTextToFile({
    fileName: `${safeFileName(project.name, 'схема')}.json`,
    text: JSON.stringify({ ...project, updatedAt: new Date().toISOString() }, null, 2),
    description: 'Проект гидравлической схемы',
    mime: 'application/json',
    extension: '.json',
  })
}

/**
 * Сохраняет схему в файл и сообщает результат пользователю.
 * Одна точка входа для кнопки «Сохранить» и сочетания Ctrl+S.
 */
export async function saveProjectWithNotice(
  project: Project,
  setNotice: (notice: Notice | null) => void,
): Promise<void> {
  const outcome = await saveProjectToFile(project)
  if (outcome === 'saved') {
    setNotice({ kind: 'info', text: 'Файл сохранён' })
  } else if (outcome === 'downloaded') {
    setNotice({
      kind: 'info',
      text: 'Браузер не умеет выбирать папку — файл скачан в «Загрузки»',
    })
  }
}
