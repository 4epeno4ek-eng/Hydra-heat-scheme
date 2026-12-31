import type {
  CalcSeverity,
  ConsumerType,
  NetworkKind,
  PowerUnit,
  ProjectSettings,
} from '../types'

/** Репозиторий проекта на GitHub. */
export const REPO_URL = 'https://github.com/4epeno4ek-eng/Hydra-heat-scheme'

/** Версия программы и дата выпуска (версия package.json — 1.0.0). */
export const APP_VERSION = '1.0'
export const APP_RELEASE_DATE = '01.01.2027'

export const CP = 4.187
export const GCAL_TO_KW = 1163
export const MIN_VELOCITY = 0.3
export const SNAP_RADIUS_MIN = 0
export const SNAP_RADIUS_MAX = 150
export const DEFAULT_SNAP_RADIUS = 0
/** Ускорение свободного падения, м/с² (для перевода кПа в метры вод. ст.). */
export const GRAVITY = 9.80665

/** Порядок сетей во всех списках и отчётах: ЦО, ГВС, затем вентиляция. */
export const NETWORK_KINDS: NetworkKind[] = ['heating', 'dhw', 'ventilation']

export const NETWORK_LABELS: Record<NetworkKind, string> = {
  heating: 'ЦО',
  dhw: 'ГВС',
  ventilation: 'ВЕНТ',
}

export const NETWORK_FULL_LABELS: Record<NetworkKind, string> = {
  heating: 'Отопление (ЦО)',
  dhw: 'Горячее водоснабжение (ГВС)',
  ventilation: 'Вентиляция (ВЕНТ)',
}

/** Цвета подписей сетей на схеме: ЦО — синий, ГВС — бирюзовый, ВЕНТ — фиолетовый. */
export const NETWORK_COLORS: Record<NetworkKind, string> = {
  heating: '#2563eb',
  dhw: '#0f766e',
  ventilation: '#7c3aed',
}

/** Статус участка в таблицах CSV и PDF. */
export const SEVERITY_LABELS: Record<CalcSeverity, string> = {
  ok: 'ОК',
  warning: 'Предупреждение',
  error: 'Ошибка',
}

/** Цвета выделения проектируемых участков. */
export const HIGHLIGHT_COLORS = [
  '#dc2626',
  '#ea580c',
  '#16a34a',
  '#2563eb',
  '#7c3aed',
] as const
export const DEFAULT_HIGHLIGHT_COLOR = HIGHLIGHT_COLORS[0]

export const DEFAULT_PIPE_LENGTH = 1
export const DEFAULT_ROUGHNESS = 0.5
export const DEFAULT_LOCAL_LOSS_SHARE = 0.3
/** Коэффициент перехода от средней нагрузки ГВС к максимальной. */
export const DEFAULT_DHW_MAX_COEFFICIENT = 2.2

export const UNIT_LABELS: Record<PowerUnit, string> = {
  kW: 'кВт',
  Gcal: 'Гкал/ч',
}

export const CONSUMER_TYPES: {
  value: ConsumerType
  label: string
  dhwCoefficient: number
}[] = [
  { value: 'residential', label: 'Жилой дом', dhwCoefficient: 2.2 },
  { value: 'public', label: 'Общественное здание', dhwCoefficient: 3.5 },
  { value: 'educational', label: 'Учебное заведение', dhwCoefficient: 3.5 },
  { value: 'industrial', label: 'Промышленное предприятие', dhwCoefficient: 2.6 },
  { value: 'kindergarten', label: 'Детский сад/ясли', dhwCoefficient: 3.0 },
  { value: 'bathhouse', label: 'Баня', dhwCoefficient: 1.5 },
  { value: 'swimmingPool', label: 'Бассейн', dhwCoefficient: 1.0 },
]

export const CONSUMER_TYPE_LABELS: Record<ConsumerType, string> = Object.fromEntries(
  CONSUMER_TYPES.map((item) => [item.value, item.label]),
) as Record<ConsumerType, string>

/** Коэффициент k ГВС по умолчанию для каждого типа здания. */
export const CONSUMER_TYPE_DHW_COEFFICIENTS: Record<ConsumerType, number> =
  Object.fromEntries(
    CONSUMER_TYPES.map((item) => [item.value, item.dhwCoefficient]),
  ) as Record<ConsumerType, number>

export function defaultDHWCoefficient(type: ConsumerType): number {
  return CONSUMER_TYPE_DHW_COEFFICIENTS[type] ?? DEFAULT_DHW_MAX_COEFFICIENT
}

/** Типы зданий из старых файлов: приводятся к новому списку при загрузке. */
export const LEGACY_CONSUMER_TYPE_MAP: Record<string, ConsumerType> = {
  administrative: 'public',
  shop: 'public',
  school: 'educational',
  hospital: 'public',
  polyclinic: 'public',
  other: 'public',
}

const MOEK_PIPE_TABLE: { dn: number; outer: number; wall: number }[] = [
  { dn: 25, outer: 32, wall: 3 },
  { dn: 32, outer: 42, wall: 4 },
  { dn: 40, outer: 45, wall: 4 },
  { dn: 50, outer: 57, wall: 4 },
  { dn: 65, outer: 76, wall: 4 },
  { dn: 80, outer: 89, wall: 5 },
  { dn: 100, outer: 108, wall: 5 },
  { dn: 125, outer: 133, wall: 5 },
  { dn: 150, outer: 159, wall: 5 },
  { dn: 200, outer: 219, wall: 6 },
  { dn: 250, outer: 273, wall: 7 },
  { dn: 300, outer: 325, wall: 8 },
  { dn: 400, outer: 426, wall: 8 },
  { dn: 500, outer: 530, wall: 9 },
  { dn: 600, outer: 630, wall: 9 },
  { dn: 700, outer: 720, wall: 9 },
  { dn: 800, outer: 820, wall: 10 },
  { dn: 900, outer: 920, wall: 11 },
  { dn: 1000, outer: 1020, wall: 11 },
  { dn: 1200, outer: 1220, wall: 12 },
  { dn: 1400, outer: 1420, wall: 14 },
]

export const DN_TABLE = MOEK_PIPE_TABLE.map((row) => ({
  ...row,
  inner: row.outer - 2 * row.wall,
}))

export const DEFAULT_SETTINGS: ProjectSettings = {
  unit: 'Gcal',
  headUnit: 'm',
  tSupply: 95,
  tReturn: 70,
  tDHWSupply: 60,
  tDHWCold: 5,
  tVentSupply: 95,
  tVentReturn: 70,
  headSupply: 60,
  headReturn: 40,
  headSupplyDHW: 60,
  headReturnDHW: 40,
  headSupplyVent: 60,
  headReturnVent: 40,
  maxVelocity: 1.2,
  minVelocity: MIN_VELOCITY,
  maxSpecificFriction: 10,
  snapRadius: DEFAULT_SNAP_RADIUS,
  reserve: 1,
  density: 975,
  roughness: DEFAULT_ROUGHNESS,
  localLossShare: DEFAULT_LOCAL_LOSS_SHARE,
}
