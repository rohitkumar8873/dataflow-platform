import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AskPanel from './AskPanel'
import { getAskSettings, rotateAskKey, saveAskSettings, turnOffAsk } from '../../services/showcaseService'

vi.mock('../../services/showcaseService', () => ({
  getAskSettings: vi.fn(), saveAskSettings: vi.fn(), rotateAskKey: vi.fn(), turnOffAsk: vi.fn(),
}))

const LIMITS = { daily: [10, 500], per_visitor_per_minute: 4, per_visitor_per_day: 30, max_rows: 100 }
const OFF = { enabled: false, tables: [], daily_limit: 100, used_today: 0, available: ['sales_by_region', 'customer_list'], limits: LIMITS }

describe('AskPanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('turns the box on with the ticked tables and the daily limit', async () => {
    getAskSettings.mockResolvedValue(OFF)
    saveAskSettings.mockResolvedValue({ ...OFF, enabled: true, tables: ['sales_by_region'], daily_limit: 40 })
    render(<AskPanel readOnly={false} />)
    const on = await screen.findByRole('button', { name: 'Turn on' })
    expect(on).toBeDisabled() // nothing ticked yet
    expect(screen.getByText(/Cost: every question uses your Databricks AI model/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'sales_by_region' }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '40' } })
    fireEvent.click(on)
    expect(await screen.findByText(/Deploy the site again/)).toBeInTheDocument()
    expect(saveAskSettings).toHaveBeenCalledWith(['sales_by_region'], 40)
    expect(screen.getByText(/0 of 40 questions used today/)).toBeInTheDocument()
  })

  it('makes a new key and turns it off', async () => {
    const on = { ...OFF, enabled: true, tables: ['sales_by_region'] }
    getAskSettings.mockResolvedValue(on)
    rotateAskKey.mockResolvedValue(on)
    turnOffAsk.mockResolvedValue(OFF)
    render(<AskPanel readOnly={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Make a new key' }))
    expect(await screen.findByText(/The old one stopped working/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  it('shows no controls to guests', async () => {
    getAskSettings.mockResolvedValue(OFF)
    render(<AskPanel readOnly />)
    expect(await screen.findByText('customer_list')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
