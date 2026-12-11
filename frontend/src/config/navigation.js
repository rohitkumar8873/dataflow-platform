import {
  LayoutDashboard,
  Database,
  Upload,
  Layers,
  Filter,
  Sigma,
  ChartPie,
  Bot,
  Activity,
  Settings,
} from 'lucide-react'

// Single source of truth for every module in the app.
// The sidebar and the routes are both generated from this list.
export const navigationItems = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, phase: 2,
    description: 'Platform summary: sources, tables, pipelines and data quality at a glance.' },
  { path: '/sources', label: 'Data Sources', icon: Database, phase: 4,
    description: 'Register and manage data sources (files today; APIs and databases later).' },
  { path: '/upload', label: 'File Upload', icon: Upload, phase: 4,
    description: 'Upload CSV, JSON, Excel and Parquet files into Unity Catalog Volumes.' },
  { path: '/bronze', label: 'Bronze Layer', icon: Layers, phase: 5,
    description: 'Raw ingested data with audit columns, created by metadata-driven pipelines.' },
  { path: '/silver', label: 'Silver Layer', icon: Filter, phase: 6,
    description: 'Cleaned and validated data produced by configurable transformations.' },
  { path: '/gold', label: 'Gold Layer', icon: Sigma, phase: 7,
    description: 'Business aggregations built from Silver tables.' },
  { path: '/dashboards', label: 'Dashboard Builder', icon: ChartPie, phase: 8,
    description: 'Build interactive charts and KPI cards from Gold tables.' },
  { path: '/assistant', label: 'AI Data Assistant', icon: Bot, phase: 9,
    description: 'Ask questions about your datasets in plain English.' },
  { path: '/monitoring', label: 'Pipeline Monitoring', icon: Activity, phase: 10,
    description: 'Track pipeline executions, durations, failures and data quality.' },
  { path: '/settings', label: 'Settings', icon: Settings, phase: 3,
    description: 'Databricks connection, catalogs, schemas and app preferences.' },
]