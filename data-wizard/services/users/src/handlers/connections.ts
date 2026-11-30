/** Warehouse connection endpoints. */
import { notFound, readJson } from "../http.ts";
import { parseConnectionCreate, parseConnectionUpdate, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** GET /users/connections/{userId}: lists the user's connections. */
export const listConnections: Handler = async ({ params, repository }) => {
  const userId = requireUuidParam(params.userId, "userId");
  if (!(await repository.userExists(userId))) throw notFound("User");
  return { status: 200, body: { connections: await repository.listConnections(userId) } };
};

/** POST /users/connection: creates a connection for the user in the body. */
export const createConnection: Handler = async ({ request, repository }) => {
  const input = parseConnectionCreate(await readJson(request));
  if (!(await repository.userExists(input.userId))) throw notFound("User");
  return { status: 201, body: await repository.createConnection(input) };
};

/** GET /users/connection/{connectionId}. */
export const getConnection: Handler = async ({ params, repository }) => {
  const id = requireUuidParam(params.connectionId, "connectionId");
  const connection = await repository.getConnection(id);
  if (!connection) throw notFound("Connection");
  return { status: 200, body: connection };
};

/** PUT /users/connection/{connectionId}: replaces the editable fields. */
export const updateConnection: Handler = async ({ params, request, repository }) => {
  const id = requireUuidParam(params.connectionId, "connectionId");
  const fields = parseConnectionUpdate(await readJson(request));
  const connection = await repository.updateConnection(id, fields);
  if (!connection) throw notFound("Connection");
  return { status: 200, body: connection };
};

/** DELETE /users/connection/{connectionId}. */
export const deleteConnection: Handler = async ({ params, repository }) => {
  const id = requireUuidParam(params.connectionId, "connectionId");
  if (!(await repository.deleteConnection(id))) throw notFound("Connection");
  return { status: 204 };
};
