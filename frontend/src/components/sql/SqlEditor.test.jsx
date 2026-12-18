import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SqlEditor from './SqlEditor'

describe('SqlEditor', () => {
  it('shows the SQL, inserts at the cursor and hands back what to run', () => {
    const ref = createRef()
    const onChange = vi.fn()
    render(<SqlEditor ref={ref} value="SELECT 1" onChange={onChange} schema={{}} />)
    expect(screen.getByLabelText('SQL editor')).toHaveTextContent('SELECT 1')
    expect(ref.current.runText()).toBe('SELECT 1')
    ref.current.insert(' -- hi')
    expect(onChange).toHaveBeenCalledWith(' -- hiSELECT 1')
  })
})
