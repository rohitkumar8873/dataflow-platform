import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CheckFixPanel from './CheckFixPanel'
import { suggestCheckFix } from '../../services/aiSuggestService'
import { saveSilverConfig } from '../../services/silverService'

vi.mock('../../services/aiSuggestService', () => ({ suggestCheckFix: vi.fn() }))
vi.mock('../../services/silverService', () => ({ saveSilverConfig: vi.fn() }))

const FIX = {
  source_name: 'geo', check: 'valid_time', verdict: 'fix', explanation: 'The time is sent in milliseconds.',
  before: { condition: 'properties_time IS NOT NULL', action: 'warn', failing_rows: 219 },
  after: { condition: 'event_time IS NOT NULL', action: 'warn', failing_rows: 0 },
  rows_checked: 219,
  changes: [{ kind: 'derived', name: 'event_time', before: null, after: 'timestamp_millis(properties_time)' }],
  config: { expectations: [{ name: 'valid_time' }] },
}

describe('CheckFixPanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the dry-run before and after, and saves only on Apply', async () => {
    suggestCheckFix.mockResolvedValue(FIX)
    saveSilverConfig.mockResolvedValue({})
    render(<CheckFixPanel source="geo" check="valid_time" />)
    fireEvent.click(screen.getByRole('button', { name: /Suggest a fix with AI/ }))
    expect(await screen.findByText('The time is sent in milliseconds.')).toBeInTheDocument()
    expect(suggestCheckFix).toHaveBeenCalledWith('geo', 'valid_time')
    expect(screen.getByText('219 of 219')).toBeInTheDocument()
    expect(screen.getByText('0 of 219')).toBeInTheDocument()
    expect(screen.getByText('timestamp_millis(properties_time)')).toBeInTheDocument()
    expect(saveSilverConfig).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Apply fix' }))
    expect(await screen.findByText(/takes effect on the next pipeline run/)).toBeInTheDocument()
    expect(saveSilverConfig).toHaveBeenCalledWith('geo', FIX.config)
  })

  it('offers nothing to apply when the data itself is bad', async () => {
    suggestCheckFix.mockResolvedValue({ ...FIX, verdict: 'data_is_bad', explanation: 'Real nulls.', changes: [] })
    render(<CheckFixPanel source="geo" check="valid_time" />)
    fireEvent.click(screen.getByRole('button', { name: /Suggest a fix with AI/ }))
    expect(await screen.findByText(/the data itself is bad/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply fix' })).not.toBeInTheDocument()
  })

  it('shows why the AI could not help', async () => {
    suggestCheckFix.mockRejectedValue(new Error("The AI's fix didn't work (bad SQL)."))
    render(<CheckFixPanel source="geo" check="valid_time" />)
    fireEvent.click(screen.getByRole('button', { name: /Suggest a fix with AI/ }))
    expect(await screen.findByText(/didn't work/)).toBeInTheDocument()
  })
})
