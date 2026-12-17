import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import ApiHelpPanel from './ApiHelpPanel'
import { API_PROBLEMS, API_STEPS } from '../../config/apiHelp'

const show = () => render(<MemoryRouter><ApiHelpPanel /></MemoryRouter>)

describe('ApiHelpPanel', () => {
  beforeEach(() => localStorage.clear())

  it('shows the steps, the fixes and a link to the full guide', () => {
    show()
    expect(screen.getByText(`${API_STEPS[2][0]}.`)).toBeInTheDocument()
    expect(screen.getByText('HTTP 429 or "too many requests".')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(API_STEPS.length + API_PROBLEMS.length)
    expect(screen.getByRole('link', { name: 'full guide' })).toHaveAttribute('href', '/guide#api')
  })

  it('folds away and remembers it', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /How to pull data from an API/ }))
    expect(screen.queryByText('If something goes wrong')).not.toBeInTheDocument()
    expect(localStorage.getItem('dataflow.apiHelpOpen')).toBe('closed')
  })

  it('stays folded on the next visit', () => {
    localStorage.setItem('dataflow.apiHelpOpen', 'closed')
    show()
    expect(screen.getByRole('button', { name: /How to pull data from an API/ })).toHaveAttribute('aria-expanded', 'false')
  })
})
