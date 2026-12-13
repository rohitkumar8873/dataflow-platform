import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AnswerCard from './AnswerCard'

const answer = {
  sql: 'SELECT city, SUM(revenue) AS revenue FROM dataflow.gold.sales_by_city GROUP BY city LIMIT 3',
  columns: ['city', 'revenue'],
  rows: [{ city: 'BENGALURU', revenue: 58298 }],
  row_count: 1,
}

describe('AnswerCard', () => {
  it('always shows the SQL that ran next to the results', () => {
    render(<AnswerCard item={{ question: 'Top cities', answer }} />)
    expect(screen.getByText(answer.sql)).toBeInTheDocument()
    expect(screen.getByText('BENGALURU')).toBeInTheDocument()
    expect(screen.getByText('58,298')).toBeInTheDocument()
    expect(screen.getByText('1 row')).toBeInTheDocument()
  })
  it('shows a refusal as an error, with no SQL block', () => {
    render(<AnswerCard item={{ question: 'Delete all customers', error: 'The assistant cannot change data.' }} />)
    expect(screen.getByText('The assistant cannot change data.')).toBeInTheDocument()
    expect(screen.queryByText(/SQL that ran/)).not.toBeInTheDocument()
  })
  it('shows a loading message while waiting', () => {
    render(<AnswerCard item={{ question: 'Top cities', loading: true }} />)
    expect(screen.getByText(/Thinking/)).toBeInTheDocument()
  })
})