import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CapturePanel from './CapturePanel'
import { getChartData, listDashboards } from '../../services/dashboardService'
import { getLineage } from '../../services/lineageService'
import { deleteImage, uploadImage } from '../../services/showcaseService'
import { captureElement } from '../../utils/captureImage'

vi.mock('../../services/dashboardService', () => ({ getChartData: vi.fn(), listDashboards: vi.fn() }))
vi.mock('../../services/lineageService', () => ({ getLineage: vi.fn() }))
vi.mock('../../services/showcaseService', () => ({ deleteImage: vi.fn(), uploadImage: vi.fn() }))
vi.mock('../../utils/captureImage', () => ({
  captureElement: vi.fn(),
  pngFile: (blob, name) => ({ blob, name }),
}))

const GRAPH = { nodes: [{ id: 'source:orders', layer: 'source', name: 'orders', details: {} }], edges: [] }
const BAR = { title: 'Revenue', table: 'orders_by_region', type: 'bar', dimension: 'region', metric: 'amount', agg: 'sum' }

describe('CapturePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getLineage.mockResolvedValue(GRAPH)
    captureElement.mockResolvedValue('png-bytes')
    uploadImage.mockResolvedValue({})
    deleteImage.mockResolvedValue({})
    getChartData.mockResolvedValue({ rows: [{ label: 'NORTH', value: 1 }] })
  })

  it('captures the pipeline and every dashboard with charts, replacing old captures', async () => {
    listDashboards.mockResolvedValue([{ dashboard_name: 'sales', charts: [BAR] }, { dashboard_name: 'empty', charts: [] }])
    const onChanged = vi.fn()
    const images = [{ id: 'old', auto_key: 'dashboard:gone' }, { id: 'mine', kind: 'page' }]
    render(<CapturePanel title="Retail" images={images} onChanged={onChanged} />)
    fireEvent.click(screen.getByRole('button', { name: /Capture dashboards and pipeline/ }))
    expect(await screen.findByText('Captured the pipeline, dashboard sales.')).toBeInTheDocument()
    expect(uploadImage).toHaveBeenCalledTimes(2)
    expect(uploadImage.mock.calls[0].slice(1)).toEqual(['pipeline', expect.stringContaining('Data pipeline'), 'pipeline'])
    expect(uploadImage.mock.calls[1].slice(1)).toEqual(['dashboard', 'Dashboard: sales', 'dashboard:sales'])
    expect(getChartData).toHaveBeenCalledWith(BAR)
    expect(deleteImage).toHaveBeenCalledWith('old') // its dashboard no longer exists
    expect(deleteImage).not.toHaveBeenCalledWith('mine')
    expect(onChanged).toHaveBeenCalled()
  })

  it('reports what failed and keeps going', async () => {
    getLineage.mockResolvedValue({ nodes: [], edges: [] })
    listDashboards.mockResolvedValue([{ dashboard_name: 'sales', charts: [BAR] }])
    uploadImage.mockRejectedValueOnce(new Error('Up to 12 images. Delete one first.'))
    render(<CapturePanel title="Retail" images={[]} onChanged={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Capture dashboards and pipeline/ }))
    expect(await screen.findByText(/Pipeline: nothing to draw yet/)).toBeInTheDocument()
    expect(screen.getByText('Dashboard sales: Up to 12 images. Delete one first.')).toBeInTheDocument()
  })
})
