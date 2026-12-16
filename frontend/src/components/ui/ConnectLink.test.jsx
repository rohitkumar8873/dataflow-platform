import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ConnectLink from './ConnectLink'
import { CONTACT } from '../../config/contact'

describe('ConnectLink', () => {
  it('links to the contact page in a new tab', () => {
    render(<ConnectLink />)
    const link = screen.getByRole('link', { name: CONTACT.label })
    expect(link).toHaveAttribute('href', CONTACT.url)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })
})
