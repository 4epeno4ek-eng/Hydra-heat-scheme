import { useEffect, useRef, useState } from 'react'
import { stripExtension, withExtension } from '../lib/fileIO'
import { resolveSaveName, subscribeSaveDialog } from '../lib/saveDialog'
import type { SaveNameRequest } from '../lib/saveDialog'

/**
 * Окно «Сохранить как» для браузеров без File System Access API.
 *
 * Системный диалог выбора папки из страницы вызвать нельзя, поэтому имя файла
 * спрашиваем сами, а файл затем скачивается в папку «Загрузки».
 */
export function SaveNameDialog() {
  const [request, setRequest] = useState<SaveNameRequest | null>(null)
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(
    () =>
      subscribeSaveDialog((next) => {
        setRequest(next)
        setName(next ? stripExtension(next.fileName, next.extension) : '')
      }),
    [],
  )

  useEffect(() => {
    if (!request) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [request])

  if (!request) return null

  const trimmed = name.trim()
  const confirm = () => {
    if (!trimmed) return
    resolveSaveName(withExtension(name, request.extension))
  }
  const cancel = () => resolveSaveName(null)

  return (
    <div className="modal-backdrop" onMouseDown={cancel}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-title" id="save-dialog-title">
          Сохранить как
        </div>
        <p className="modal-text">
          {request.description ? <b>{request.description}. </b> : null}
          Задайте имя файла. Папку выбрать нельзя — браузер не позволяет, файл
          сохранится в «Загрузки».
        </p>
        <label className="field">
          <span>Имя файла</span>
          <div className="name-row">
            <input
              ref={inputRef}
              type="text"
              value={name}
              placeholder="без названия"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  confirm()
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  cancel()
                }
              }}
            />
            <span className="name-ext">{request.extension}</span>
          </div>
        </label>
        <div className="modal-actions">
          <button className="btn" onClick={cancel}>
            Отмена
          </button>
          <button className="btn btn-primary" onClick={confirm} disabled={!trimmed}>
            Сохранить
          </button>
        </div>
      </div>
    </div>
  )
}
