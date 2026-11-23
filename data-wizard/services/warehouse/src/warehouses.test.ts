import { describe, expect, test } from "bun:test";
import { WAREHOUSES } from "./warehouses";

describe("warehouse registry", () => {
  test("contains four warehouses, exactly one real", () => {
    expect(WAREHOUSES).toHaveLength(4);
    expect(WAREHOUSES.filter((w) => w.real)).toHaveLength(1);
  });

  test("fake warehouses have unique ids and non-postgres types", () => {
    const fakes = WAREHOUSES.filter((w) => !w.real);
    expect(new Set(fakes.map((w) => w.id)).size).toBe(fakes.length);
    for (const fake of fakes) {
      expect(fake.type).not.toBe("postgres");
    }
  });
});
