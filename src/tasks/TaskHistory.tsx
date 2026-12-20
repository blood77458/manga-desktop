import { useStudio } from '../studio/store'
import { Task } from './Task'
export function TaskHistory() {
  const { d, jobs } = useStudio()
  const history = jobs.filter((j) => j.book === d.id).reverse()
  return (
    <>
      {!history.length && <p>还没有生成任务。</p>}
      {history.map((j) => (
        <Task key={j.id} job={j} />
      ))}
    </>
  )
}
