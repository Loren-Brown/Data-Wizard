/** Shared step for the warehouse endpoints: load a connection the service can use. */
import { notFound } from "../http.ts";
import type { Connection } from "../types.ts";
import type { UsersClient } from "../clients/users-client.ts";
import { requirePostgresAddress } from "../validation.ts";

/**
 * Fetches a connection from the users service and checks its address.
 * @param users - Users service client.
 * @param connectionId - Validated connection UUID.
 * @throws {HttpError} `404` unknown connection, `422` unsupported address, `502` users service down.
 */
export async function loadPostgresConnection(users: UsersClient, connectionId: string): Promise<Connection> {
  const connection = await users.getConnection(connectionId);
  if (connection === null) throw notFound("Warehouse connection");
  requirePostgresAddress(connection.address);
  return connection;
}
