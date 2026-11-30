/** Tests for quoteIdentifier and the warehouse error mapping (no database). */
import { describe, expect, test } from "bun:test";
import { quoteIdentifier, toWarehouseError } from "../../../src/gateway/sql-warehouse-gateway.ts";

describe("quoteIdentifier", () => {
  test.each([
    ["movies", '"movies"'],
    ["MixedCase", '"MixedCase"'],
    ["with space", '"with space"'],
    ['say "hi"', '"say ""hi"""'],
    ['x"; DROP TABLE y; --', '"x""; DROP TABLE y; --"'],
  ])("quotes %j as %s", (name, quoted) => {
    expect(quoteIdentifier(name)).toBe(quoted);
  });
});

describe("toWarehouseError", () => {
  /**
   * Builds an error shaped like Bun.sql's PostgresError.
   * @param code - Bun error code.
   * @param errno - SQLSTATE, if any.
   */
  function postgresError(code: string, errno?: string): Error {
    return Object.assign(new Error("raw message with postgresql://admin:secret@host/db"), { code, errno });
  }

  test.each([
    ["ERR_POSTGRES_CONNECTION_REFUSED", undefined, "connection refused"],
    ["ERR_POSTGRES_CONNECTION_TIMEOUT", undefined, "connection timed out"],
    ["ERR_POSTGRES_CONNECTION_CLOSED", undefined, "connection failed"],
    ["ERR_POSTGRES_SERVER_ERROR", "3D000", "database does not exist"],
    ["ERR_POSTGRES_SERVER_ERROR", "28P01", "login rejected"],
    ["ERR_POSTGRES_SERVER_ERROR", "57014", "query timed out"],
  ])("maps %s %s to 502 '%s' without the raw message", (code, errno, reason) => {
    const mapped = toWarehouseError(postgresError(code, errno));
    expect(mapped?.status).toBe(502);
    expect(mapped?.code).toBe("warehouse_unavailable");
    expect(mapped?.message).toContain(reason);
    expect(mapped?.message).not.toContain("secret");
  });

  test("returns null for other errors, so they become 500s", () => {
    expect(toWarehouseError(postgresError("ERR_POSTGRES_SERVER_ERROR", "42601"))).toBeNull();
    expect(toWarehouseError(new Error("boom"))).toBeNull();
  });
});
