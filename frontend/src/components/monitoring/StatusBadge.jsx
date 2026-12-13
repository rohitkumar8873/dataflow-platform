import { RUNNING_STYLE, STATUS_STYLES } from '../../utils/monitoringFormat'

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] ?? RUNNING_STYLE
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}>
      {status ?? 'UNKNOWN'}
    </span>
  )
}