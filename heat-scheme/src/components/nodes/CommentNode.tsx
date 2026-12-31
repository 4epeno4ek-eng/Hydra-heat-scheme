import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { NodeProps } from '@xyflow/react'
import { useProjectStore } from '../../store/useProjectStore'
import type { CommentNodeType } from '../../types'

export function CommentNode({ id, data, selected }: NodeProps<CommentNodeType>) {
  const updateCommentText = useProjectStore((state) => state.updateCommentText)
  const updateCommentPrint = useProjectStore((state) => state.updateCommentPrint)
  const updateCommentLocked = useProjectStore((state) => state.updateCommentLocked)
  const removeNode = useProjectStore((state) => state.removeNode)
  const [draft, setDraft] = useState(data.text)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const selectionRef = useRef<{ start: number; end: number } | null>(null)
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) setDraft(data.text)
  }, [data.text])

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const selection = selectionRef.current
    if (
      !textarea ||
      !selection ||
      document.activeElement !== textarea
    ) {
      return
    }
    textarea.setSelectionRange(selection.start, selection.end)
  }, [draft])

  return (
    <div
      className={`flow-node comment-node${selected ? ' is-selected' : ''}${data.printInPdf ? ' print-in-pdf' : ''}${data.locked ? ' is-locked nodrag' : ''}`}
    >
      <div className="comment-head">
        <span>Комментарий</span>
        <div className="comment-controls">
          <label
            className="comment-pdf-toggle nodrag nopan"
            title="Печатать комментарий при экспорте в PDF"
          >
            <input
              type="checkbox"
              checked={data.printInPdf === true}
              onChange={(event) =>
                updateCommentPrint(id, event.target.checked)
              }
            />
            PDF
          </label>
          <button
            className={`comment-lock nodrag nopan${data.locked ? ' active' : ''}`}
            onClick={(event) => {
              event.stopPropagation()
              updateCommentLocked(id, !data.locked)
            }}
            aria-label={
              data.locked ? 'Открепить комментарий' : 'Закрепить комментарий'
            }
            title={
              data.locked ? 'Открепить комментарий' : 'Закрепить комментарий'
            }
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <rect x="5" y="9" width="10" height="8" rx="2" />
              <path d="M7 9V6a3 3 0 0 1 6 0v3" />
            </svg>
          </button>
          {!data.locked ? (
            <button
              className="comment-remove nodrag nopan"
              onClick={(event) => {
                event.stopPropagation()
                removeNode(id)
              }}
              aria-label="Удалить комментарий"
              title="Удалить комментарий"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>
      {data.locked ? (
        <div className="comment-locked-text">
          {data.text || 'Пустой комментарий'}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          className="comment-text nodrag nowheel"
          value={draft}
          autoFocus={Boolean(selected) && !data.text}
          placeholder="Введите текст комментария…"
          onFocus={() => {
            focusedRef.current = true
          }}
          onBlur={() => {
            focusedRef.current = false
            setDraft(data.text)
          }}
          onSelect={(event) => {
            selectionRef.current = {
              start: event.currentTarget.selectionStart,
              end: event.currentTarget.selectionEnd,
            }
          }}
          onChange={(event) => {
            const value = event.target.value
            selectionRef.current = {
              start: event.target.selectionStart,
              end: event.target.selectionEnd,
            }
            setDraft(value)
            updateCommentText(id, value)
          }}
        />
      )}
      <div className="comment-print-text">{data.text}</div>
    </div>
  )
}
