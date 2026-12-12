import { createElement } from 'react'

// Native form controls with the app's default styling.
// Pass your own className to change the look.
const base = 'w-full rounded border border-gray-300 px-2 py-1 text-sm'

export const TextField = ({ className = base, ...props }) => createElement('input', { className, ...props })
export const Dropdown = ({ className = base, ...props }) => createElement('select', { className, ...props })
export const Choice = (props) => createElement('option', props)