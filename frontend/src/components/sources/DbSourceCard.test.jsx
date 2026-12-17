import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DbSourceCard from './DbSourceCard'
import { browseDatabase, previewDbTable, pullDbSource, saveDbSource } from '../../services/dbSourceService'
import { suggestSourceName } from '../../utils/dbEngines'

vi.mock('../../services/dbSourceService', () => ({
  browseDatabase: vi.fn(),
  previewDbTable: vi.fn(),
  saveDbSource: vi.fn(),
  pullDbSource: vi.fn(),
}))

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('DbSourceCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    browseDatabase.mockResolvedValue({
      count: 2,
      tables: [{ schema: 'sales', table: 'orders', kind: 'table' }, { schema: 'public', table: 'big_orders', kind: 'view' }],
    })
    previewDbTable.mockResolvedValue({
      schema: 'sales', table: 'orders',
      columns: [{ name: 'order_id', type: 'integer' }, { name: 'customer', type: 'text' }],
      incremental_candidates: ['order_id'],
      rows: [{ order_id: 1, customer: 'cust_1' }],
    })
    saveDbSource.mockResolvedValue({ source_name: 'shop_orders' })
    pullDbSource.mockResolvedValue({
      rows: 250, stored_path: '/Volumes/dataflow/landing/raw_files/shop_orders/x.parquet',
      bronze_table: 'dataflow.bronze.shop_orders', pipeline_update_id: 'u1', watermark: '250', more: false,
    })
  })

  it('connects, previews a table, saves it and pulls it into Bronze', async () => {
    const onSaved = vi.fn()
    render(<DbSourceCard onSaved={onSaved} />)
    const connect = screen.getByRole('button', { name: 'Connect and list tables' })
    expect(connect).toBeDisabled() // needs host, database, user and password
    type('Host', 'db.example.com')
    type('Database', 'shop')
    type('User', 'dataflow_reader')
    type('Password', 'pw')
    expect(screen.getByLabelText('Port')).toHaveAttribute('placeholder', '5432')
    fireEvent.click(connect)
    expect(await screen.findByText('public.big_orders (view)')).toBeInTheDocument()
    expect(browseDatabase).toHaveBeenCalledWith(expect.objectContaining({ engine: 'postgresql', host: 'db.example.com', tls: 'verify' }))

    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'sales.orders' } })
    expect(await screen.findByText('cust_1')).toBeInTheDocument()
    expect(previewDbTable).toHaveBeenCalledWith(expect.anything(), 'sales', 'orders')
    expect(screen.getByLabelText('Source name')).toHaveValue('shop_orders')
    expect(screen.getByLabelText('Incremental column')).toHaveValue('order_id')

    fireEvent.change(screen.getByLabelText('Refresh'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and pull now' }))
    expect(await screen.findByText(/Landed 250 rows as Parquet/)).toBeInTheDocument()
    expect(screen.getByText(/the pipeline started/)).toBeInTheDocument()
    expect(saveDbSource).toHaveBeenCalledWith('shop_orders', expect.objectContaining({ password: 'pw' }), {
      schema_name: 'sales', table: 'orders', incremental_column: 'order_id', refresh_hours: 6, on_schedule: true,
    })
    expect(pullDbSource).toHaveBeenCalledWith('shop_orders', true)
    expect(screen.getByLabelText('Password')).toHaveValue('') // kept in the secret scope, not in the page
    expect(onSaved).toHaveBeenCalled()
  })

  it('uses the default port of the chosen database and shows connection errors', async () => {
    browseDatabase.mockRejectedValue(new Error('Could not connect to MySQL at db.example.com:3306: Access denied'))
    render(<DbSourceCard />)
    type('Database type', 'mysql')
    expect(screen.getByLabelText('Port')).toHaveAttribute('placeholder', '3306')
    type('Host', 'db.example.com')
    type('Database', 'shop')
    type('User', 'u')
    type('Password', 'bad')
    fireEvent.click(screen.getByRole('button', { name: 'Connect and list tables' }))
    expect(await screen.findByText(/Access denied/)).toBeInTheDocument()
  })

  it('suggests valid source names', () => {
    expect(suggestSourceName('Shop', 'Order Items')).toBe('shop_order_items')
    expect(suggestSourceName('123db', 'x')).toBe('db_x')
  })
})
