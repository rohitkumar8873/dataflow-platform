// Download a chart's data as CSV, or its drawing as PNG. Everything happens in the browser:
// the rows are already loaded, so nothing new is sent to the backend or to Databricks.
import { formatNumber, pieSlices } from '../components/dashboard/chartTheme'

export const slug = (text) =>
  String(text || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'chart'

// A cell that starts like a formula (= + - @) is opened as text in Excel, never run (CSV injection)
export function csvCell(value) {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function chartCsv(chart, rows) {
  const metric = `${chart.agg}_${chart.metric}`
  const lines = chart.type === 'kpi'
    ? [[metric], ...rows.map((r) => [r.value])]
    : [[chart.dimension || 'label', metric], ...rows.map((r) => [r.label, r.value])]
  return lines.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsv(chart, rows) {
  // BOM first, so Excel reads non-English labels correctly
  downloadBlob(new Blob(['﻿', chartCsv(chart, rows)], { type: 'text/csv;charset=utf-8' }), `${slug(chart.title)}.csv`)
}

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The chart could not be turned into an image.'))
    img.src = src
  })

// The chart's SVG drawn on a white canvas, with the title on top (and the legend for a pie), at 2x for sharpness
export async function downloadPng(chart, rows, svg) {
  if (!svg) throw new Error('Nothing to draw yet.')
  const { width, height } = svg.getBoundingClientRect()
  const copy = svg.cloneNode(true)
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', width)
  copy.setAttribute('height', height)
  const svgText = new XMLSerializer().serializeToString(copy)
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`)

  const slices = chart.type === 'pie' ? pieSlices(rows) : []
  const top = 44
  const legend = slices.length * 22 + (slices.length ? 12 : 0)
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil((top + height + legend) * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, top + height + legend)
  ctx.fillStyle = '#111827'
  ctx.font = '600 16px Inter, system-ui, sans-serif'
  ctx.fillText(chart.title, 12, 26)
  ctx.drawImage(img, 0, top, width, height)
  ctx.font = '13px Inter, system-ui, sans-serif'
  slices.forEach((s, i) => {
    const y = top + height + 12 + i * 22
    ctx.fillStyle = s.fill
    ctx.fillRect(12, y, 12, 12)
    ctx.fillStyle = '#374151'
    ctx.fillText(`${s.label}: ${formatNumber(s.value)}`, 32, y + 11)
  })
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The chart could not be turned into an image.')
  downloadBlob(blob, `${slug(chart.title)}.png`)
}
