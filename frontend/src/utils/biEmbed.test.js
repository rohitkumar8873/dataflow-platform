import { describe, expect, it } from 'vitest'
import { dashboardIdFrom, viewerOptions } from './biEmbed'

const ID = '01ef0123456789abcdef0123456789ab'

describe('biEmbed', () => {
  it('reads the dashboard ID from a link or an ID', () => {
    expect(dashboardIdFrom(` ${ID.toUpperCase()} `)).toBe(ID)
    expect(dashboardIdFrom(`https://dbc-1.cloud.databricks.com/dashboardsv3/${ID}/published?o=1`)).toBe(ID)
    expect(dashboardIdFrom('https://example.com/dashboards/123')).toBe('')
    expect(dashboardIdFrom()).toBe('')
  })

  it('builds the viewer options', () => {
    const box = {}
    const refresh = async () => 't2'
    const out = viewerOptions({ instance_url: 'https://h', workspace_id: 74, dashboard_id: ID, page_id: '', token: 't1' }, box, refresh, true)
    expect(out).toEqual({ instanceUrl: 'https://h', workspaceId: '74', dashboardId: ID, pageId: undefined, token: 't1',
      container: box, colorScheme: 'dark', getNewToken: refresh })
  })
})
