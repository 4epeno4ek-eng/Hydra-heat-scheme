import { CP, GRAVITY, NETWORK_LABELS, UNIT_LABELS } from '../constants'
import type { CalcResult, Project } from '../types'
import {
  networkDeltaT,
  networkTemperature,
  powerFromKw,
  waterViscosity,
} from './calc'
import { LOAD_DIGITS, fmtFixed } from './format'

/** В выкладках пустая ячейка заменяется прочерком. */
function num(value: number | null | undefined, digits = 3): string {
  return fmtFixed(value, digits) || '—'
}

/**
 * Подробные выкладки к таблице участков для PDF.
 *
 * Каждая труба (участок + сеть) даёт несколько строк: исходные данные,
 * подстановка в формулы и итоговые значения. Латиницей обозначены lambda,
 * rho и nu: в PT Sans нет соответствующих греческих глифов, а подменять
 * их в тексте PDF нечем.
 */
export interface DetailedCalculationSection {
  title: string
  rows: string[][]
}

export function buildDetailedCalculationSections(
  project: Project,
  result: CalcResult,
): DetailedCalculationSection[] {
  const settings = project.settings
  const sections: DetailedCalculationSection[] = []

  for (const item of result.edges) {
    for (const net of item.networks) {
      const rows: string[][] = []
      const inner = net.innerDiameter
      const velocity = net.velocity
      if (inner == null || velocity == null) continue

      const d = inner / 1000
      const dt = networkDeltaT(net.network, settings)
      const temperature = networkTemperature(net.network, settings)
      const viscosity = waterViscosity(temperature)
      const roughness = (settings.roughness ?? 0) / 1000
      const localShare = settings.localLossShare
      const maxVelocity = settings.maxVelocity
      const maxSpecific = settings.maxSpecificFriction
      const requiredDiameter =
        maxVelocity > 0
          ? Math.sqrt((4 * (net.volumeFlow / 3600)) / (Math.PI * maxVelocity)) * 1000
          : 0
      const qValue = num(net.q, 3)
      const qUnit =
        settings.unit === 'Gcal'
          ? ` (${num(powerFromKw(net.q, settings), LOAD_DIGITS)} ${UNIT_LABELS[settings.unit]})`
          : ''

      const details: { label: string; formula: string }[] = [
        {
          label: 'Тепловая нагрузка',
          formula: `Q = ${qValue} кВт${qUnit}`,
        },
        {
          label: 'Длина участка',
          formula: `L = ${num(item.length, 1)} м`,
        },
        {
          label: 'Расход теплоносителя',
          formula: `G = 3,6·Q/(c·Δt)·kзап = 3,6·${qValue}/(${num(CP, 3)}·${num(dt, 1)})·${num(settings.reserve, 2)} = ${num(net.flow, 3)} т/ч`,
        },
        {
          label: 'Объёмный расход',
          formula: `V = G·1000/rho = ${num(net.flow, 3)}·1000/${num(settings.density, 1)} = ${num(net.volumeFlow, 3)} м³/ч`,
        },
      ]

      if (maxVelocity > 0) {
        details.push({
          label: 'Требуемый диаметр',
          formula: `d_треб = (4·(V/3600)/(π·v_доп))^0,5·1000 = (4·(${num(net.volumeFlow, 3)}/3600)/(π·${num(maxVelocity, 2)}))^0,5·1000 = ${num(requiredDiameter, 1)} мм`,
        })
      }

      details.push(
        {
          label: 'Принятый диаметр',
          formula: `DN ${net.dn ?? '—'}, d = ${num(inner, 1)} мм${net.manual ? ' (диаметр задан вручную)' : ''}`,
        },
        {
          label: 'Скорость',
          formula: `v = 4·(V/3600)/(π·d²) = 4·(${num(net.volumeFlow, 3)}/3600)/(π·${num(d, 4)}²) = ${num(velocity, 3)} м/с`,
        },
        {
          label: 'Число Рейнольдса',
          formula: `Re = v·d/nu = ${num(velocity, 3)}·${num(d, 4)}/${num(viscosity, 8)} = ${num(net.reynolds, 0)}`,
        },
      )

      if (net.reynolds < 2300) {
        details.push({
          label: 'Коэффициент трения',
          formula: `lambda = 64/Re = 64/${num(net.reynolds, 0)} = ${num(net.frictionFactor, 4)}`,
        })
      } else {
        details.push({
          label: 'Коэффициент трения',
          formula: `lambda = 0,11·(k/d + 68/Re)^0,25 = 0,11·(${num(roughness, 6)}/${num(d, 4)} + 68/${num(net.reynolds, 0)})^0,25 = ${num(net.frictionFactor, 4)}`,
        })
      }

      details.push(
        {
          label: 'Удельные потери на трение, Па/м',
          formula: `R = lambda·rho·v²/(2·d) = ${num(net.frictionFactor, 4)}·${num(settings.density, 1)}·${num(velocity, 3)}²/(2·${num(d, 4)}) = ${num(net.specificLoss, 3)} Па/м`,
        },
        {
          label: 'Удельные потери на трение, кгс/м²·м',
          formula: `R = ${num(net.specificLoss, 3)}/${num(GRAVITY, 5)} = ${num(net.specificLoss / GRAVITY, 3)} кгс/м²·м`,
        },
        {
          label: 'Потери давления',
          formula: `ΔP = R·L·(1 + kмс) = ${num(net.specificLoss, 3)}·${num(item.length, 1)}·(1 + ${num(localShare, 2)}) = ${num(net.pressureDrop, 0)} Па = ${num(net.pressureDrop / 1000, 3)} кПа`,
        },
        {
          label: 'Потери напора, кгс/м²',
          formula: `ΔH = ΔP/${num(GRAVITY, 5)} = ${num(net.pressureDrop / GRAVITY, 1)} кгс/м²`,
        },
        {
          label: 'Потери напора, м вод. ст.',
          formula: `Δh = ΔP/(rho·${num(GRAVITY, 5)}) = ${num(net.pressureDrop / (settings.density * GRAVITY), 3)} м вод. ст.`,
        },
      )

      const velocityCheck =
        maxVelocity > 0
          ? `v = ${num(velocity, 3)} ${velocity <= maxVelocity + 1e-9 ? 'не выше' : 'выше'} ${num(maxVelocity, 2)} м/с`
          : ''
      const frictionCheck =
        maxSpecific > 0
          ? `R = ${num(net.specificLoss / GRAVITY, 3)} ${net.specificLoss / GRAVITY <= maxSpecific + 1e-9 ? 'не выше' : 'выше'} ${num(maxSpecific, 3)} кгс/м²·м`
          : ''
      const checkText = [velocityCheck, frictionCheck].filter(Boolean).join('; ')
      if (checkText) {
        details.push({
          label: 'Проверка критериев',
          formula: checkText,
        })
      }

      details.forEach((detail) => {
        rows.push([detail.label, detail.formula])
      })

      sections.push({
        title: `Участок: ${item.fromName} — ${item.toName} · сеть ${NETWORK_LABELS[net.network]}`,
        rows,
      })
    }
  }

  return sections
}
