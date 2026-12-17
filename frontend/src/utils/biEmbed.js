// Small helpers for the BI dashboards page (kept apart so they are easy to test).

const ID_RE = /^[0-9a-f]{32}$/i
const LINK_RE = /\/dashboardsv3\/([0-9a-f]{32})/i

// The dashboard ID from a pasted link or a bare ID, or '' when it is neither.
export function dashboardIdFrom(ref = '') {
  const text = ref.trim()
  if (ID_RE.test(text)) return text.toLowerCase()
  const match = text.match(LINK_RE)
  return match ? match[1].toLowerCase() : ''
}

// Options for the embedded viewer (@databricks/aibi-client), from the backend's embed answer.
export function viewerOptions(embed, container, getNewToken, dark = false) {
  return {
    instanceUrl: embed.instance_url,
    workspaceId: String(embed.workspace_id),
    dashboardId: embed.dashboard_id,
    pageId: embed.page_id || undefined,
    token: embed.token,
    container,
    colorScheme: dark ? 'dark' : 'light',
    getNewToken,
  }
}
