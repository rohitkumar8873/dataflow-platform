import { useState } from 'react'
import { ChevronRight, Database, FolderTree, HardDrive, Plus, RefreshCw } from 'lucide-react'
import Card from '../components/ui/Card'
import StatusBadge from '../components/ui/StatusBadge'
import ObjectCard from '../components/catalog/ObjectCard'
import CreateObjectModal from '../components/catalog/CreateObjectModal'
import { useAsyncData } from '../hooks/useAsyncData'
import * as dbx from '../services/databricksService'
import WorkspaceSetupCard from '../components/setup/WorkspaceSetupCard'
import BundleCard from '../components/setup/BundleCard'
import GitHubCard from '../components/setup/GitHubCard'
import ProjectCard from '../components/project/ProjectCard'

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50'
const primaryButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700'

// Shows Loading / error / empty consistently for every list
function LoadState({ loading, error, empty, children }) {
  if (loading) return <p className="text-sm text-slate-500">Loading...</p>
  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (empty) return <p className="text-sm text-slate-500">Nothing here yet.</p>
  return children
}

// ---------- Connection status ----------
function ConnectionCard() {
  const { data, error, loading, reload } = useAsyncData(dbx.getDatabricksStatus)

  const badge = loading ? (
    <StatusBadge status="running" label="Checking..." />
  ) : error || !data?.configured ? (
    <StatusBadge status="failed" label="Not connected" />
  ) : (
    <StatusBadge status="success" label="Connected" />
  )

  return (
    <Card title="Databricks connection" action={badge}>
      <div className="flex items-start justify-between gap-4">
        <LoadState loading={loading} error={error}>
          {data?.configured ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-slate-500">Workspace</dt>
              <dd className="truncate text-slate-800">{data.host}</dd>
              <dt className="text-slate-500">User</dt>
              <dd className="text-slate-800">{data.user}</dd>
              <dt className="text-slate-500">SQL warehouse</dt>
              <dd className="text-slate-800">
                {data.warehouse?.name} · {data.warehouse?.size} · {data.warehouse?.state}
              </dd>
              <dt className="text-slate-500">Default catalog</dt>
              <dd className="font-mono text-slate-800">{data.default_catalog}</dd>
              <dt className="text-slate-500">Landing volume</dt>
              <dd className="font-mono text-slate-800">{data.landing_volume_path}</dd>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">Databricks is not configured. Check backend/.env.</p>
          )}
        </LoadState>
        <button onClick={reload} className={buttonClass}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>
    </Card>
  )
}

// ---------- Volumes inside one schema ----------
function VolumeList({ catalog, schema }) {
  const { data, error, loading } = useAsyncData(() => dbx.listVolumes(catalog, schema), [catalog, schema])
  return (
    <LoadState loading={loading} error={error} empty={data?.length === 0}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((v) => (
          <ObjectCard key={v.name} icon={HardDrive} name={v.name} subtitle={v.path} />
        ))}
      </div>
    </LoadState>
  )
}

// ---------- Schemas inside one catalog ----------
function SchemaGrid({ catalog, onSelect }) {
  const { data, error, loading, reload } = useAsyncData(() => dbx.listSchemas(catalog), [catalog])
  const [showCreate, setShowCreate] = useState(false)

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button onClick={() => setShowCreate(true)} className={primaryButtonClass}>
          <Plus className="h-4 w-4" /> New schema
        </button>
      </div>
      <LoadState loading={loading} error={error} empty={data?.length === 0}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data?.map((s) => (
            <ObjectCard key={s.name} icon={FolderTree} name={s.name} subtitle={s.comment} onClick={() => onSelect(s.name)} />
          ))}
        </div>
      </LoadState>
      {showCreate && (
        <CreateObjectModal
          objectType="Schema"
          parentLabel={catalog}
          onCreate={async (payload) => {
            await dbx.createSchema(catalog, payload)
            reload()
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  )
}

// ---------- Explorer: catalogs -> schemas -> volumes ----------
function CatalogExplorer() {
  const catalogs = useAsyncData(dbx.listCatalogs)
  const [catalog, setCatalog] = useState(null) // null = show catalog cards
  const [schema, setSchema] = useState(null) // null = show schema cards
  const [showCreate, setShowCreate] = useState(false)

  const crumb = 'text-indigo-600 hover:underline'

  return (
    <Card
      title="Unity Catalog explorer"
      action={
        !catalog && (
          <button onClick={() => setShowCreate(true)} className={primaryButtonClass}>
            <Plus className="h-4 w-4" /> New catalog
          </button>
        )
      }
    >
      <nav className="mb-4 flex items-center gap-1 text-sm">
        <button
          onClick={() => {
            setCatalog(null)
            setSchema(null)
          }}
          className={catalog ? crumb : 'font-medium text-slate-800'}
        >
          Catalogs
        </button>
        {catalog && (
          <>
            <ChevronRight className="h-4 w-4 text-slate-400" />
            <button onClick={() => setSchema(null)} className={schema ? crumb : 'font-medium text-slate-800'}>
              {catalog}
            </button>
          </>
        )}
        {schema && (
          <>
            <ChevronRight className="h-4 w-4 text-slate-400" />
            <span className="font-medium text-slate-800">{schema}</span>
          </>
        )}
      </nav>

      {!catalog && (
        <LoadState loading={catalogs.loading} error={catalogs.error} empty={catalogs.data?.length === 0}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {catalogs.data?.map((c) => (
              <ObjectCard
                key={c.name}
                icon={Database}
                name={c.name}
                subtitle={c.comment}
                badge={c.type?.startsWith('SYSTEM') && <StatusBadge status="planned" label="system" />}
                onClick={() => setCatalog(c.name)}
              />
            ))}
          </div>
        </LoadState>
      )}

      {catalog && !schema && <SchemaGrid key={catalog} catalog={catalog} onSelect={setSchema} />}
      {catalog && schema && <VolumeList key={`${catalog}.${schema}`} catalog={catalog} schema={schema} />}

      {showCreate && (
        <CreateObjectModal
          objectType="Catalog"
          onCreate={async (payload) => {
            await dbx.createCatalog(payload)
            catalogs.reload()
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </Card>
  )
}

function SettingsPage() {
  return (
    <div className="space-y-6">
      <ProjectCard />
      <ConnectionCard />
      <WorkspaceSetupCard />
      <BundleCard />
      <GitHubCard />
      <CatalogExplorer />
    </div>
  )
}

export default SettingsPage