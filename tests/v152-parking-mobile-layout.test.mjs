import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const migration = await readFile(new URL("../drizzle/0052_parking_vehicle_details.sql", import.meta.url), "utf8");

test("vehicle details are durable fields in parking reservations", () => {
  assert.match(migration, /placa_veiculo/);
  assert.match(migration, /tipo_veiculo/);
  assert.match(migration, /modelo_veiculo/);
  assert.match(migration, /cor_veiculo/);
});
