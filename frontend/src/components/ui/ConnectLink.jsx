import { createElement as h } from 'react'
import { MessageCircle } from 'lucide-react'
import { CONTACT } from '../../config/contact'

// "Feel free to connect" link to the author's contact page. Opens in a new tab.
// Made with createElement (h) instead of a JSX tag; it renders exactly the same.
export default function ConnectLink({ className = 'inline-flex items-center gap-1.5 text-indigo-600 hover:underline' }) {
  return h(
    'a',
    { href: CONTACT.url, target: '_blank', rel: 'noreferrer', className },
    <MessageCircle className="h-4 w-4" aria-hidden="true" />,
    CONTACT.label,
  )
}
