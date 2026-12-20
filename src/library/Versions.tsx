import { useStudio, modal } from '../studio/store'
import { useState, useEffect } from 'react'
import { type Book } from '../studio/types'
import { api } from '../studio/api'
import { Board } from '../canvas/Board'
import { change, go } from '../studio/document'
import { ArrowLeftRight } from 'lucide-react'

export function Versions() {
  const { d, index } = useStudio(),
    [rows, list] = useState<any[]>([]),
    [v, pick] = useState<Book>()
  useEffect(() => {
    void api.history(d.id).then(list)
  }, [d.id])
  return (
    <>
      <div className="row">
        {v && (
          <>
            {[d, v].map((x, k) => (
              <div key={k}>
                <small>{k ? '历史版本' : '当前版本'}</small>
                <Board p={x.pages[index] || x.pages[0]} scale={0.205} />
              </div>
            ))}
          </>
        )}
      </div>
      {v && (
        <button
          className="primary"
          onClick={() => {
            change(v, '恢复历史版本')
            go(Math.min(index, v.pages.length - 1))
            modal()
          }}
        >
          恢复此版本
        </button>
      )}
      <section className="versions">
        {rows.map((r) => (
          <button className="wide" key={r.id} onClick={async () => pick(await api.version(r.id))}>
            <ArrowLeftRight size={14} />
            {r.label}
            <span className="grow" />
            {new Date(r.created).toLocaleString()}
          </button>
        ))}
      </section>
    </>
  )
}
