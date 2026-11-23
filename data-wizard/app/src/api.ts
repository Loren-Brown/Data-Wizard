export const SERVICES = ["agent", "trino", "user", "warehouse", "data-quality"] as const;
export type ServiceName = (typeof SERVICES)[number];

export interface ServiceHealth {
  service: ServiceName;
  state: "healthy" | "degraded" | "unreachable";
  latencyMs?: number;
  errors: string[];
  checkedAt: string;
}

interface HealthBody {
  status?: string;
  dependencies?: Record<string, { status: string; error?: string }>;
}

export interface Warehouse {
  id: string;
  name: string;
  type: string;
}

export interface WarehouseStatus {
  id: string;
  status: "online" | "offline";
  checkedAt: string;
  latencyMs?: number;
  error?: string;
}

export interface SchemaTables {
  schema: string;
  tables: { name: string; type: string }[];
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function checkServiceHealth(service: ServiceName): Promise<ServiceHealth> {
  const started = performance.now();
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(`/api/${service}/health`);
    const latencyMs = Math.round(performance.now() - started);
    if (res.ok) return { service, state: "healthy", latencyMs, errors: [], checkedAt };

    const body = (await res.json().catch(() => ({}))) as HealthBody;
    if (res.status === 503 && body.status === "degraded") {
      const errors = Object.entries(body.dependencies ?? {})
        .filter(([, dep]) => dep.status === "down")
        .map(([name, dep]) => `${name}: ${dep.error ?? "down"}`);
      return { service, state: "degraded", latencyMs, errors, checkedAt };
    }
    return { service, state: "unreachable", errors: [`HTTP ${res.status}`], checkedAt };
  } catch (err) {
    return { service, state: "unreachable", errors: [errorMessage(err)], checkedAt };
  }
}

export interface User {
  firstName: string;
  lastName: string;
  email: string;
  darkMode: boolean;
  devMode: boolean;
}

export interface UserPreferences {
  darkMode?: boolean;
  devMode?: boolean;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

const warehouse = <T>(path: string) => requestJson<T>(`/api/warehouse${path}`);

export const fetchWarehouses = () => warehouse<Warehouse[]>("/warehouses");

export const fetchWarehouseStatus = (id: string) =>
  warehouse<WarehouseStatus>(`/warehouses/${encodeURIComponent(id)}/status`);

export const fetchWarehouseSchemas = (id: string) =>
  warehouse<SchemaTables[]>(`/warehouses/${encodeURIComponent(id)}/schemas`);

export const fetchUser = (email: string) =>
  requestJson<User>(`/api/user/users/${encodeURIComponent(email)}`);

export const updatePreferences = (email: string, preferences: UserPreferences) =>
  requestJson<UserPreferences>(`/api/user/users/${encodeURIComponent(email)}/preferences`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(preferences),
  });
