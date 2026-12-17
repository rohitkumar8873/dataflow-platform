// Turn a React element into a PNG picture, entirely in the browser: the element is drawn off-screen at a
// fixed width, given time for charts to finish animating, then copied with its styles (html-to-image).
// Nothing is sent anywhere until the caller uploads the result.
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { toBlob } from 'html-to-image'

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // the showcase limit per image
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Text inside an SVG is styled by CSS classes (size, weight, capitals), which the copy loses; write them on the element
const TEXT_STYLES = ['font-size', 'font-weight', 'font-family', 'text-transform', 'letter-spacing']
function inlineSvgText(host) {
  host.querySelectorAll('svg text, svg tspan').forEach((el) => {
    const computed = getComputedStyle(el)
    TEXT_STYLES.forEach((name) => el.style.setProperty(name, computed.getPropertyValue(name)))
  })
}

export async function captureElement(element, { width = 1200, wait = 2500 } = {}) {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;background:#ffffff;`
  host.setAttribute('aria-hidden', 'true')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(element))
    await pause(wait)
    inlineSvgText(host)
    const node = host.firstElementChild || host
    // Sharp first; smaller if the picture would pass the 3 MB limit
    for (const pixelRatio of [2, 1.5, 1]) {
      const blob = await toBlob(node, { pixelRatio, backgroundColor: '#ffffff', skipFonts: true })
      if (blob && blob.size <= MAX_IMAGE_BYTES) return blob
    }
    throw new Error('The picture is larger than 3 MB even at normal size.')
  } finally {
    root.unmount()
    host.remove()
  }
}

export const pngFile = (blob, name) => new File([blob], `${name}.png`, { type: 'image/png' })
