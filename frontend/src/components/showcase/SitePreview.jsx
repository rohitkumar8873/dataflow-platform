import { createElement as h } from 'react'

// The generated site, shown in a sandboxed frame: scripts run (tabs, diagrams), but it can't reach the app
export default function SitePreview({ html }) {
  return h('iframe', {
    title: 'Showcase site preview',
    srcDoc: html,
    sandbox: 'allow-scripts',
    className: 'h-[720px] w-full rounded-lg border border-slate-200 bg-white',
  })
}
