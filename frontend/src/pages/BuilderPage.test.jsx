import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import BuilderPage from './BuilderPage'

describe('BuilderPage', () => {
  it('asks for a file first, then suggests a source name from it', () => {
    const { container } = render(<MemoryRouter><BuilderPage /></MemoryRouter>)
    const button = screen.getByRole('button', { name: /Make a plan/ })
    expect(button).toBeDisabled()

    const picker = container.querySelector('input[type="file"]')
    fireEvent.change(picker, { target: { files: [new File(['a,b\n1,2\n'], 'Sales Report 2024.xlsx')] } })
    expect(screen.getByLabelText('Source name')).toHaveValue('sales_report_2024')
    expect(button).toBeEnabled()
  })
})
