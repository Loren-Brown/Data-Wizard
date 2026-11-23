import type { Express } from "@data-wizard/service-common";
import { z } from "zod";

export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

export interface User {
  firstName: string;
  lastName: string;
  email: string;
  darkMode: boolean;
  devMode: boolean;
}

export interface UserPreferences {
  darkMode: boolean;
  devMode: boolean;
}

const SELECT_USERS = "SELECT first_name, last_name, email, dark_mode, dev_mode FROM users";
const SELECT_PREFERENCES = "SELECT dark_mode, dev_mode FROM users WHERE email = $1";
const UPDATE_PREFERENCES = `
  UPDATE users SET
    dark_mode = COALESCE($1::boolean, dark_mode),
    dev_mode = COALESCE($2::boolean, dev_mode)
  WHERE email = $3
  RETURNING dark_mode, dev_mode`;

export const toUser = (row: Record<string, unknown>): User => ({
  firstName: String(row.first_name),
  lastName: String(row.last_name),
  email: String(row.email),
  darkMode: Boolean(row.dark_mode),
  devMode: Boolean(row.dev_mode),
});

export const toPreferences = (row: Record<string, unknown>): UserPreferences => ({
  darkMode: Boolean(row.dark_mode),
  devMode: Boolean(row.dev_mode),
});

const UNAVAILABLE = { error: "Users database unavailable" };
const NOT_FOUND = { error: "User not found" };

const preferencesSchema = z
  .object({
    darkMode: z.boolean().optional(),
    devMode: z.boolean().optional(),
  })
  .refine((body) => body.darkMode !== undefined || body.devMode !== undefined, {
    message: 'Body must include {"darkMode": boolean} and/or {"devMode": boolean}',
  });

export function registerUserRoutes(app: Express, query: Query): void {
  app.get("/users", async (_req, res) => {
    try {
      res.json((await query(`${SELECT_USERS} ORDER BY email`)).rows.map(toUser));
    } catch {
      res.status(503).json(UNAVAILABLE);
    }
  });

  app.get("/users/:email", async (req, res) => {
    try {
      const [row] = (await query(`${SELECT_USERS} WHERE email = $1`, [req.params.email])).rows;
      if (row) res.json(toUser(row));
      else res.status(404).json(NOT_FOUND);
    } catch {
      res.status(503).json(UNAVAILABLE);
    }
  });

  app.get("/users/:email/preferences", async (req, res) => {
    try {
      const [row] = (await query(SELECT_PREFERENCES, [req.params.email])).rows;
      if (row) res.json(toPreferences(row));
      else res.status(404).json(NOT_FOUND);
    } catch {
      res.status(503).json(UNAVAILABLE);
    }
  });

  app.put("/users/:email/preferences", async (req, res) => {
    const body = preferencesSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Body must include {"darkMode": boolean} and/or {"devMode": boolean}' });
      return;
    }
    try {
      const [row] = (
        await query(UPDATE_PREFERENCES, [
          body.data.darkMode ?? null,
          body.data.devMode ?? null,
          req.params.email,
        ])
      ).rows;
      if (row) res.json(toPreferences(row));
      else res.status(404).json(NOT_FOUND);
    } catch {
      res.status(503).json(UNAVAILABLE);
    }
  });
}
