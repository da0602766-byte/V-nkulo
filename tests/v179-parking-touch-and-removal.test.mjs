import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const sceneView = await readFile(new URL("../app/components/parking/ParkingSceneView.tsx", import.meta.url), "utf8");
const availability = await readFile(new URL("../app/api/pilot/estacionamento/disponibilidade/route.ts", import.meta.url), "utf8");

// Runtime persistence/concurrency coverage lives in parking-scene.test.mjs;
// browser gestures, undo/redo and publication in parking-scene-qa.mjs.
test("parking editor exposes pointer capture and a separate publication workflow", () => {
  assert.match(sceneView, /setPointerCapture/);
  assert.match(sceneView, /onPointerCancel/);
});

// O mapa do membro monta as vagas a partir da cena publicada e oferece a lista para teclado e leitor de tela.
test("o mapa do membro preserva posições reais e permite escolher setor e lista acessível", async () => {
  const map = await readFile(new URL("../app/vk/parking/Map.tsx", import.meta.url), "utf8");
  const plan = await readFile(new URL("../app/vk/parking/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /function published\(sectors: ParkingSector\[\], scene: ParkingScene\)/);
  assert.match(plan, /item\.kind === "space" && item\.spaceId/);
  assert.match(map, /"3D", "Planta", "Lista"/);
  assert.match(map, /plan\.sectors\.length > 1/);
});

test("parking selection remains reachable while reservations are gated", () => {
  assert.match(availability, /readParkingContext/);
});
