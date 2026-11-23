export interface Warehouse {
  id: string;
  name: string;
  type: "postgres" | "snowflake" | "bigquery" | "redshift";
}

export interface WarehouseDefinition extends Warehouse {
  /** Only real warehouses are backed by a live connection; the rest are demo placeholders. */
  real: boolean;
}

export const WAREHOUSES: WarehouseDefinition[] = [
  { id: "local-postgres", name: "Local Postgres (Mock Warehouse)", type: "postgres", real: true },
  { id: "snowflake-prod", name: "Snowflake (Production)", type: "snowflake", real: false },
  { id: "bigquery-analytics", name: "BigQuery (Analytics)", type: "bigquery", real: false },
  { id: "redshift-legacy", name: "Redshift (Legacy)", type: "redshift", real: false },
];

export const findWarehouse = (id: string) => WAREHOUSES.find((w) => w.id === id);

export const toPublic = ({ id, name, type }: WarehouseDefinition): Warehouse => ({ id, name, type });
