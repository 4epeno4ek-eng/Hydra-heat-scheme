import { useEffect } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { SaveNameDialog } from './components/SaveNameDialog'
import { Toolbar } from './components/Toolbar'
import { Workspace } from './components/Workspace'
import { saveProjectWithNotice } from './lib/projectIO'
import { isSaveDialogOpen } from './lib/saveDialog'
import { useProjectStore } from './store/useProjectStore'

export default function App() {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target
      const editable =
        target instanceof HTMLElement &&
        Boolean(
          target.closest(
            'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
          ),
        )

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        const state = useProjectStore.getState()
        if (isSaveDialogOpen()) return
        if (state.backgroundBusy) {
          state.setNotice({
            kind: 'info',
            text: 'Дождитесь, пока подложка подготовится, — иначе она не попадёт в файл',
          })
          return
        }
        void saveProjectWithNotice(state.project, state.setNotice)
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        useProjectStore.getState().calculate()
      }
      if ((event.ctrlKey || event.metaKey) && !editable) {
        const key = event.key.toLowerCase()
        const state = useProjectStore.getState()
        if (key === 'z' || key === 'y') {
          const redoAction = key === 'y' || event.shiftKey
          if (redoAction && state.future.length > 0) {
            event.preventDefault()
            state.redo()
          } else if (!redoAction && state.past.length > 0) {
            event.preventDefault()
            state.undo()
          }
        } else if (
          (key === 'c' || key === 'x') &&
          state.selectedNodeId &&
          !window.getSelection()?.toString()
        ) {
          event.preventDefault()
          if (key === 'c') state.copySelectedNode()
          else state.cutSelectedNode()
        } else if (key === 'v' && state.clipboard) {
          event.preventDefault()
          state.pasteNode()
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  return (
    <ReactFlowProvider>
      <div className="app">
        <Toolbar />
        <Workspace />
        <SaveNameDialog />
      </div>
    </ReactFlowProvider>
  )
}
