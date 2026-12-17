// Kept in step with db_drivers.ENGINES and db_source_service.REFRESH_HOURS in the backend
export const ENGINES = [
  { key: 'postgresql', label: 'PostgreSQL', port: 5432 },
  { key: 'mysql', label: 'MySQL', port: 3306 },
  { key: 'mariadb', label: 'MariaDB', port: 3306 },
  { key: 'sqlserver', label: 'SQL Server / Azure SQL', port: 1433 },
]
export const REFRESH_HOURS = [1, 2, 3, 4, 6, 8, 12, 24]

export const engineLabel = (key) => ENGINES.find((e) => e.key === key)?.label ?? key

// "shop" + "Order Items" -> "shop_order_items": a valid source (and Bronze table) name
export const suggestSourceName = (database, table) =>
  `${database}_${table}`.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+/, '').replace(/_+$/, '').slice(0, 60)
