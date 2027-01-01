import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

// O editor é TypeScript para o navegador: junta só as contas e os desenhos, sem tela nem rede.
const bundle = await build({
  stdin: { contents: 'export * from "./app/lib/parking-edit"; export * from "./app/lib/parking-catalog"; export * from "./app/lib/parking-scene"; export * from "./app/components/parking/parking-objects"; export * from "./app/components/parking/parking-forms"; export * from "./app/components/parking/parking-solids";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent",
});
const kit = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
const space = (id, x, y, more = {}) => ({ ...kit.newSceneObject("space", id, x, y), name: id, width: 3, depth: 5, ...more });
const scene = (objects) => ({ schema: 1, name: "Teste", width: 60, depth: 40, ground: "#444444", light: 1, angle: 35, sectors: [{ id: "s", name: "S", color: "#7c3aed" }], objects });
/** Caneta que aceita qualquer comando, para contar só as peças com volume. */
const pen = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 1 }) : key === "canvas" ? { width: 1, height: 1 } : () => ({ addColorStop() {} }), set: () => true });

test("ímã encosta no vizinho, mostra a guia e ignora o que está longe", () => {
  const near = kit.magnet(scene([space("a", 10, 10), space("b", 20, 10)]), ["b"], -6.8, 0.3);
  assert.ok(Math.abs(near.dx - -7) < 1e-9); assert.ok(Math.abs(near.dy) < 1e-9); assert.equal(near.guides.length, 2);
  const far = kit.magnet(scene([space("a", 10, 10), space("b", 50, 32)]), ["b"], 1, 1);
  assert.deepEqual(far, { dx: 1, dy: 1, guides: [] });
});

test("redimensionar mantém o lado oposto parado, mesmo com o item girado", () => {
  assert.deepEqual(kit.resizeObject(space("a", 10, 10), "side", 13.5, 10, 0.5), { width: 5, depth: 5, x: 11, y: 10 });
  const turned = kit.resizeObject(space("a", 10, 10, { rotation: 90 }), "side", 10, 13.5, 0.5);
  assert.deepEqual(turned, { width: 5, depth: 5, x: 10, y: 11 });
  assert.ok(kit.resizeObject(space("a", 10, 10), "corner", -500, -500, 0.5).width >= 0.5);
});

test("alinhar e espaçar usam as bordas reais e respeitam o que está fixado", () => {
  const list = scene([space("a", 10, 10), space("b", 20, 14, { locked: true }), space("c", 34, 18)]), ids = ["a", "b", "c"];
  const top = kit.alignObjects(list, ids, "top").objects.map((item) => item.y); assert.deepEqual(top, [10, 14, 10]);
  const spread = kit.distributeObjects(scene([space("a", 10, 10), space("b", 13, 10), space("c", 34, 10)]), ids, "x").objects.map((item) => item.x); assert.deepEqual(spread, [10, 22, 34]);
});

test("duplicar continua a fileira, pula o lugar ocupado e não sai do terreno", () => {
  assert.deepEqual(kit.repeatOffset(scene([space("a", 10, 10)]), [space("a", 10, 10)]), { dx: 3, dy: 0 });
  const row = [space("a", 10, 10), space("b", 13, 10)]; assert.deepEqual(kit.repeatOffset(scene(row), [row[0]]), { dx: 6, dy: 0 });
  const edge = space("z", 58.4, 10), next = kit.repeatOffset(scene([edge]), [edge]); assert.deepEqual(next, { dx: -3, dy: 0 });
});

test("girar em grupo volta ao mesmo lugar depois de quatro quartos de volta", () => {
  let list = scene([space("a", 20, 20), space("b", 26, 20)]); for (let turn = 0; turn < 4; turn++) list = kit.turnObjects(list, ["a", "b"], 90);
  assert.deepEqual(list.objects.map(({ x, y, rotation }) => [x, y, rotation]), [[20, 20, 0], [26, 20, 0]]);
});

test("todo item do catálogo desenha peças válidas e nunca sai muito da própria medida", () => {
  const solids = kit.createSolids(true); assert.ok(kit.PARKING_CATALOG_ITEMS.length > 200);
  for (const item of kit.PARKING_CATALOG_ITEMS) {
    let parts = 0;
    const part = (shape, color, x, h, z, w, height, d, extra = 0) => {
      parts++; assert.ok(solids[shape], `${item.key}: forma ${shape}`); assert.match(color, /^#[0-9a-f]{3,8}$/i, item.key);
      for (const value of [x, h, z, w, height, d, extra]) assert.ok(Number.isFinite(value), item.key);
      assert.ok(Math.abs(x) <= item.width + 2 && Math.abs(z) <= item.depth + 2 && h <= Math.max(5, item.height * 1.6 + 1.5), `${item.key}: ${shape} fora da medida`);
    };
    const object = kit.ghostObject({ kind: item.kind, name: item.name, width: item.width, depth: item.depth, height: item.height, color: item.color, rotation: 0, modelKey: item.key });
    assert.doesNotThrow(() => kit.drawSceneObject(pen, object, part), item.key);
    if (item.height > 0.2) assert.ok(parts > 0, `${item.key} sem volume`);
    assert.ok(parts < 260, `${item.key}: ${parts} peças pesam demais`);
  }
});

test("o Esc do editor não vaza para o site e o painel de cor mostra a cor", async () => {
  const editor = await readFile("app/components/parking/ParkingSceneEditor.tsx", "utf8"), styles = await readFile("app/components/parking/parking-scene.css", "utf8");
  assert.match(editor, /key === "escape"\) \{ e\.stopImmediatePropagation\(\)/); assert.match(editor, /addEventListener\("keydown", onKeyDown, true\)/);
  assert.match(styles, /\.pbe-input:not\(\.vk-cfield\)/);
});
