import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StatusBadge from './StatusBadge'

describe('StatusBadge', () => {
  it('always shows the status as text, not only as a colour', () => {
    render(<StatusBadge status="FAILED" />)
    expect(screen.getByText('FAILED')).toBeInTheDocument()
  })
  it('shows UNKNOWN when there is no status', () => {
    render(<StatusBadge status={null} />)
    expect(screen.getByText('UNKNOWN')).toBeInTheDocument()
  })
})