import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import type { Project } from '../types'
import { exportSchemeToPdf } from './pdfExport'

const project: Project = {
  version: 1,
  id: 'project-1',
  name: 'Пустая схема',
  createdAt: '2026-11-02T10:00:00.000Z',
  updatedAt: '2026-11-02T10:00:00.000Z',
  settings: { ...DEFAULT_SETTINGS },
  nodes: [],
  edges: [],
}

describe('экспорт схемы в PDF', () => {
  it('сообщает, что на холсте нет элементов, и не пишет файл', async () => {
    let written = false
    const target = {
      write: async () => {
        written = true
        return 'saved' as const
      },
    }

    await expect(exportSchemeToPdf(project, null, target)).rejects.toThrow(
      'На холсте нет элементов схемы',
    )
    expect(written).toBe(false)
  })
})
