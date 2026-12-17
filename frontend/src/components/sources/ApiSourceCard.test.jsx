import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ApiSourceCard from './ApiSourceCard'
import { detectApiRecords, getNotebookRun, saveApiSource, startNotebookRun } from '../../services/apiSourceService'

vi.mock('../../services/apiSourceService', () => ({
  detectApiRecords: vi.fn(),
  startNotebookRun: vi.fn(),
  getNotebookRun: vi.fn(),
  fetchApiSource: vi.fn(),
  forgetApiKey: vi.fn(),
  saveApiSource: vi.fn(),
}))

const fill = () => {
  fireEvent.change(screen.getByLabelText(/^Source name/), { target: { value: 'weather_delhi' } })
  fireEvent.change(screen.getByLabelText(/^API URL/), { target: { value: 'https://api.open-meteo.com/v1/forecast' } })
  fireEvent.change(screen.getByLabelText(/^API key/), { target: { value: 'sk-1' } })
}

describe('ApiSourceCard', () => {
  it('lets the AI find column-style records, shows a preview and fills the path', async () => {
    detectApiRecords.mockResolvedValue({
      plan: { layout: 'columns', path: 'hourly', keep: ['latitude'], explanation: 'Hourly forecast lists.' },
      ai_used: true, note: '', rows: 48, columns: ['time', 'temperature_2m', 'latitude'],
      preview: [{ time: '2026-12-16T00:00', temperature_2m: 12.5, latitude: 28.6 }],
    })
    render(<ApiSourceCard />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: /Find records with AI/ }))
    expect(await screen.findByText(/The AI found/)).toHaveTextContent('48 rows as column-style lists')
    expect(screen.getByText('12.5')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Records path/)).toHaveValue('hourly')
    expect(screen.getByLabelText(/^API key/)).toHaveValue('') // key cleared from the page
    expect(detectApiRecords.mock.calls[0][0].api_key).toBe('sk-1')
  })

  it('runs the notebook in Databricks and follows it until the tables are building', async () => {
    const onLanded = vi.fn()
    startNotebookRun.mockResolvedValue({ run_id: 42, state: 'PENDING', done: false, ok: false, run_page_url: 'https://dbc/run/42' })
    getNotebookRun.mockResolvedValue({
      run_id: 42, state: 'TERMINATED', done: true, ok: true, run_page_url: 'https://dbc/run/42',
      output: { rows: 48, plan_from: 'the AI', bronze_table: 'demo1.bronze.weather_delhi', pipeline_update_id: 'u1' },
    })
    render(<ApiSourceCard onLanded={onLanded} pollMs={20} />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Run in Databricks' }))
    expect(await screen.findByText(/The notebook is running in Databricks/)).toBeInTheDocument()
    expect(startNotebookRun.mock.calls[0][0]).toMatchObject({ source_name: 'weather_delhi', run_pipeline: true, use_ai: true })

    expect(await screen.findByText((_, el) => el?.tagName === 'P' && /Landed 48 rows \(plan from the AI\) and registered demo1\.bronze\.weather_delhi/.test(el.textContent))).toBeInTheDocument()
    expect(screen.getByText(/building the Bronze, Silver and Gold tables/)).toBeInTheDocument()
    await waitFor(() => expect(onLanded).toHaveBeenCalledWith(expect.objectContaining({ rows: 48 })))
  })

  it('shows why a notebook run failed', async () => {
    startNotebookRun.mockResolvedValue({ run_id: 7, state: 'TERMINATED', done: true, ok: false,
      error: 'RuntimeError: Databricks could not reach x.example.com' })
    render(<ApiSourceCard />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Run in Databricks' }))
    expect(await screen.findByText(/The notebook run failed: RuntimeError: Databricks could not reach/)).toBeInTheDocument()
  })

  it('saves the found plan for scheduled refresh with an incremental column', async () => {
    const onSaved = vi.fn()
    detectApiRecords.mockResolvedValue({
      plan: { layout: 'columns', path: 'hourly', keep: ['latitude'], explanation: '' },
      ai_used: true, note: '', rows: 48, columns: ['time', 'temperature_2m', 'latitude'], preview: [],
    })
    saveApiSource.mockResolvedValue({ source_name: 'weather_delhi', on_schedule: true })
    render(<ApiSourceCard onSaved={onSaved} />)
    fill()
    expect(screen.queryByText('Save for scheduled refresh')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Find records with AI/ }))
    await screen.findByText('Save for scheduled refresh')
    fireEvent.change(screen.getByLabelText('Incremental column'), { target: { value: 'time' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save API source' }))
    expect(await screen.findByText(/Saved weather_delhi/)).toBeInTheDocument()
    const [name, config] = saveApiSource.mock.calls.at(-1)
    expect(name).toBe('weather_delhi')
    expect(config).toEqual({
      url: 'https://api.open-meteo.com/v1/forecast', records_path: 'hourly', layout: 'columns', keep: ['latitude'],
      auth_header: 'Authorization', incremental_column: 'time', on_schedule: true,
    })
    expect(config).not.toHaveProperty('api_key') // the key stays in the secret scope
    expect(onSaved).toHaveBeenCalled()
  })
})
