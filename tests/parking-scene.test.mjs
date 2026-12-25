import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createPilotD1, createPilotUser } from "./helpers/sqlite-d1.mjs";
import { cpfLoginRequest } from "./helpers/cpf-login.mjs";
import {
  parseParkingScene,
  seedParkingScene,
  newSceneObject,
  sceneIssues,
  generateSpaceMatrix,
  autoRenumberSpaces,
  fitSceneToObjects,
  getParkingShapePolygon,
  isPointInsideShape,
  SCENE_KINDS,
  SCENE_SHAPES,
  GRAPHIC_THEMES,
  PARKING_SHOP_ITEMS,
  parkingDragIds,
  parkingGroupOffset,
  parkingRotation,
} from "../app/lib/parking-scene.ts";
const worker = (await import("../dist/server/index.js")).default;
const ctx = {
  waitUntil(p) {
    p.catch(() => {});
  },
  passThroughOnException() {},
};
async function setup(t) {
  const { database: db, d1 } = await createPilotD1();
  t.after(() => db.close());
  const batch = d1.batch.bind(d1);
  let queue = Promise.resolve();
  d1.batch = (statements) => {
    const next = queue.then(() => batch(statements));
    queue = next.catch(() => {});
    return next;
  };
  const env = {
    DB: d1,
    AUTH_SECRET: "parking-scene-isolated-test",
    ASSETS: { fetch: async () => new Response("", { status: 404 }) },
  };
  async function login(name, community, role) {
    const email = name + "@example.invalid";
    await createPilotUser(db, {
      nome: name,
      email,
      senha: "Teste123!",
      memberships: [{ comunidadeId: community, papel: role }],
    });
    const req = await cpfLoginRequest(
      env,
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, senha: "Teste123!" }),
      }),
    );
    const r = await worker.fetch(req, env, ctx);
    assert.equal(r.status, 200);
    const session = r.headers.getSetCookie().find(
      (cookie) => cookie.startsWith("__Host-adote_session="),
    );
    assert.ok(session);
    assert.match(session, /; HttpOnly(?:;|$)/);
    assert.match(session, /; Secure(?:;|$)/);
    assert.match(session, /; SameSite=Lax(?:;|$)/);
    return session.split(";", 1)[0];
  }
  const admin = await login("GestorCena", 1, "ADMIN_COMUNIDADE"),
    member = await login("MembroCena", 1, "MEMBRO"),
    other = await login("OutraCena", 2, "ADMIN_COMUNIDADE");
  db.exec(
    "DELETE FROM estacionamento_reservas; DELETE FROM estacionamento_movimentacoes; DELETE FROM estacionamento_vagas; DELETE FROM estacionamento_setores;",
  );
  const sector = Number(
    db
      .prepare(
        "INSERT INTO estacionamento_setores(comunidade_id,nome) VALUES(1,'Setor A')",
      )
      .run().lastInsertRowid,
  );
  const slot = Number(
    db
      .prepare(
        "INSERT INTO estacionamento_vagas(comunidade_id,setor_id,codigo,posicao_x,posicao_y) VALUES(1,?,'A01',20,20)",
      )
      .run(sector).lastInsertRowid,
  );
  async function call(
    cookie = admin,
    method = "GET",
    body,
    query = "?editor=1",
  ) {
    const r = await worker.fetch(
      new Request("http://localhost/api/pilot/estacionamento/cenario" + query, {
        method,
        headers: {
          ...(cookie ? { cookie } : {}),
          "content-type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
      ctx,
    );
    const text = await r.text();
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error(`HTTP ${r.status}: ${text.slice(0, 500)}`);
    }
    return { status: r.status, ...value };
  }
  const initial = await call();
  assert.equal(initial.status, 200, JSON.stringify(initial));
  const save = (d, scene = d.draft, publish = false) =>
    call(
      admin,
      "PUT",
      { scene, revision: d.revision, fingerprint: d.fingerprint, publish },
      "",
    );
  return { db, env, admin, member, other, slot, sector, call, save, initial, login };
}

test("loja: checkout confere preço, pagamento e acesso da comunidade", async (t) => {
  const { env, admin, member, other, login, call, initial, save } = await setup(t);
  env.SYSTEM_OWNER_EMAIL = "proprietario-loja@example.invalid";
  env.SYSTEM_OWNER_LOCKED_BEFORE = "2099-01-01";
  const owner = await login("proprietario-loja", 1, "MEMBRO");
  const base = "http://localhost/api/pilot/estacionamento/loja";
  const token = "test-marketplace-token";
  const secret = "test-signature";
  const providerId = "ORD456789ABCDEFGHIJKLMNOP";
  let reference;
  let totalPaid = "0.00";
  let status = "created";
  let creates = 0;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.mercadopago.com/v1/orders"))
      return originalFetch(url, init);
    assert.equal(init.headers.Authorization, "Bearer " + token);
    if (init.method === "POST") {
      creates++;
      const body = JSON.parse(init.body);
      assert.equal(body.total_amount, "2.90");
      assert.equal(body.items[0].title, "Cone refletivo");
      assert.equal(init.headers["X-Idempotency-Key"], body.external_reference);
      reference = body.external_reference;
    } else assert.equal(url, "https://api.mercadopago.com/v1/orders/" + providerId);
    return Response.json({
      id: providerId, currency: "BRL", type: "online", processing_mode: "manual",
      status, status_detail: status === "processed" ? "accredited" : "created",
      external_reference: reference, total_amount: "2.90", total_paid_amount: totalPaid,
      checkout_url: "https://www.mercadopago.com.br/checkout/v1/redirect",
    });
  };
  function shop(cookie, payload) {
    return worker.fetch(new Request(base, {
      method: payload ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      ...(payload && { body: JSON.stringify(payload) }),
    }), env, ctx);
  }
  function webhook(signature, ts, requestId) {
    return worker.fetch(new Request(base + "/webhook?type=order&data.id=" + providerId, {
      method: "POST",
      headers: { "x-request-id": requestId, "x-signature": `ts=${ts},v1=${signature}` },
    }), env, ctx);
  }
  assert.equal((await shop(member)).status, 403);
  const free = await (await shop(admin)).json();
  assert.equal(free.mode, "free");
  assert.equal(free.available, false);
  assert.equal(free.canManagePricing, false);
  assert.equal((await (await shop(owner)).json()).canManagePricing, true);
  const enable = { action: "pricing", paid: true };
  assert.equal((await shop(admin, enable)).status, 403);
  assert.equal((await shop(owner, enable)).status, 409);
  assert.equal((await shop(admin, { action: "buy", itemId: "cone" })).status, 409);

  const freeAsset = { ...newSceneObject("sign", "cone-gratuito", 10, 10), catalogId: "cone" };
  assert.equal((await save(initial, { ...initial.draft, objects: [...initial.draft.objects, freeAsset] })).status, 200);
  const withFreeAsset = await call();
  env.MERCADO_PAGO_ACCESS_TOKEN = token;
  env.MERCADO_PAGO_WEBHOOK_SECRET = secret;
  assert.equal((await (await shop(owner, enable)).json()).mode, "paid");
  assert.equal((await (await shop(other)).json()).mode, "paid");

  const asset = { ...newSceneObject("sign", "cone-teste", 12, 10), catalogId: "cone" };
  const draft = { ...withFreeAsset.draft, objects: [...withFreeAsset.draft.objects, asset] };
  assert.equal((await save(withFreeAsset, draft)).status, 403);
  assert.equal((await save(withFreeAsset)).status, 200);
  const latest = await call();
  const payload = { action: "buy", itemId: "cone", price: 1 };
  assert.match((await (await shop(admin, payload)).json()).checkoutUrl, /mercadopago\.com\.br/);
  assert.equal((await shop(admin, payload)).status, 200);
  assert.equal(creates, 1);

  status = "processed";
  totalPaid = "1.00";
  assert.deepEqual((await (await shop(admin, { action: "refresh" })).json()).owned, []);
  const ts = String(Date.now());
  const requestId = "qa-signed-request";
  assert.equal((await webhook("a".repeat(64), ts, requestId)).status, 401);
  totalPaid = "2.90";
  const digest = createHmac("sha256", secret)
    .update(`id:${providerId.toLowerCase()};request-id:${requestId};ts:${ts};`).digest("hex");
  assert.equal((await webhook(digest, ts, requestId)).status, 200);
  assert.equal((await webhook(digest, ts, requestId)).status, 200);
  assert.deepEqual((await (await shop(admin)).json()).owned, ["cone"]);
  assert.deepEqual((await (await shop(other)).json()).owned, []);
  assert.equal((await save(latest, draft)).status, 200);
  assert.equal((await (await shop(owner, { action: "pricing", paid: false })).json()).mode, "free");
});

test("catálogo e seleção: modelos únicos, rotação nos dois sentidos e limite aplicado ao grupo", () => {
  const scene = { ...seedParkingScene([], []), width: 60, depth: 60 };
  const catalog = PARKING_SHOP_ITEMS.map((item) => ({
    ...newSceneObject(item.kind, item.id, 30, 30), ...item.finish, catalogId: item.id,
  }));
  assert.equal(catalog.length, 234);
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
  assert.equal(parseParkingScene({ ...scene, objects: catalog }).objects.length, catalog.length);
  assert.equal(parkingRotation(-45), 315);
  assert.equal(parkingRotation(390), 30);
  const a = newSceneObject("space", "a", 9, 12);
  const b = { ...newSceneObject("space", "b", 54, 40), rotation: 135 };
  assert.deepEqual(parkingDragIds(["a"], "b", true), ["a", "b"]);
  assert.deepEqual(parkingDragIds(["a", "b"], "b", false), ["a", "b"]);
  const offset = parkingGroupOffset(scene, [a, b], 30, -30);
  assert.ok(offset.x > 0 && offset.x < 5);
  assert.equal(offset.y, -9.25);
});
test("cena: validação estrutural, códigos, rotação e volume", () => {
  const scene = seedParkingScene([], []);
  scene.sectors = [{ id: "s", name: "A", color: "#123456" }];
  scene.width = 100;
  scene.depth = 100;
  const a = {
    ...newSceneObject("space", "a", 10, 10),
    name: "A01",
    sectorId: "s",
    rotation: 45,
  };
  scene.objects = [a];
  assert.equal(sceneIssues(parseParkingScene(scene)).length, 0);
  assert.throws(() => parseParkingScene({ ...scene, width: NaN }));
  assert.throws(() => parseParkingScene({ ...scene, ground: [scene.ground] }));
  assert.throws(() => parseParkingScene({ ...scene, objects: [{ ...a, id: 1 }] }));
  assert.throws(() =>
    parseParkingScene({ ...scene, objects: [a, { ...a, id: "b" }] }),
  );
  assert.ok(
    sceneIssues({
      ...scene,
      objects: [a, { ...a, id: "b", name: "A02", x: 10.1 }],
    }).length,
  );
  assert.ok(sceneIssues({ ...scene, objects: [{ ...a, x: 0 }] }).length);
  scene.width = 300;
  scene.depth = 300;
  scene.objects = Array.from({ length: 500 }, (_, i) => ({
    ...a,
    id: "v" + i,
    name: "V" + i,
    rotation: 0,
    x: 5 + (i % 25) * 5,
    y: 5 + Math.floor(i / 25) * 8,
  }));
  assert.equal(sceneIssues(parseParkingScene(scene)).length, 0);
});
test("rascunho privado, permissão, publicação e persistência com IDs estáveis", async (t) => {
  const f = await setup(t);
  assert.equal((await f.call(f.member)).status, 403);
  assert.equal((await f.call(null)).status, 401);
  const draft = structuredClone(f.initial.draft);
  draft.objects.push(newSceneObject("tree", "tree-1", 3, 3));
  assert.equal((await f.save(f.initial, draft)).status, 200);
  assert.equal((await f.call(f.member, "GET", undefined, "")).published, null);
  let current = await f.call();
  assert.ok(current.draft.objects.some((o) => o.id === "tree-1"));
  const pub = await f.save(current, current.draft, true);
  assert.equal(pub.status, 200, JSON.stringify(pub));
  const visible = await f.call(f.member, "GET", undefined, "");
  assert.equal(
    visible.published.objects.find((o) => o.kind === "space").spaceId,
    f.slot,
  );
  assert.equal(visible.draft, undefined);
  assert.equal(visible.fingerprint, undefined);
  assert.equal((await f.call(f.other, "GET", undefined, "")).published, null);
  current = await f.call();
  assert.equal(current.history.length, 1);
  assert.equal(
    f.db
      .prepare("SELECT ativo FROM estacionamento_vagas WHERE id=?")
      .get(f.slot).ativo,
    1,
  );
});
test("novos setores e vagas só existem operacionalmente após publicar; republicar não duplica", async (t) => {
  const f = await setup(t),
    draft = structuredClone(f.initial.draft);
  draft.sectors.push({ id: "new-sector", name: "Setor B", color: "#567890" });
  draft.objects.push({
    ...newSceneObject("space", "new-space", 20, 20),
    name: "B01",
    sectorId: "new-sector",
  });
  assert.equal((await f.save(f.initial, draft)).status, 200);
  assert.equal(
    f.db
      .prepare("SELECT count(*) n FROM estacionamento_vagas WHERE codigo='B01'")
      .get().n,
    0,
  );
  let current = await f.call();
  const p = await f.save(current, current.draft, true);
  assert.equal(p.status, 200, JSON.stringify(p));
  current = await f.call();
  assert.ok(current.draft.objects.find((o) => o.id === "new-space").spaceId);
  assert.ok(current.draft.sectors.find((s) => s.id === "new-sector").dbId);
  assert.equal((await f.save(current, current.draft, true)).status, 200);
  assert.equal(
    f.db
      .prepare("SELECT count(*) n FROM estacionamento_vagas WHERE codigo='B01'")
      .get().n,
    1,
  );
});
test("ocupação impede remoção ou mudança de tipo, mas permite reorganização visual", async (t) => {
  const f = await setup(t);
  f.db
    .prepare("UPDATE estacionamento_vagas SET status='OCUPADA' WHERE id=?")
    .run(f.slot);
  const empty = { ...f.initial.draft, objects: [] };
  assert.equal((await f.save(f.initial, empty, true)).status, 409);
  assert.equal((await f.call()).revision, 0);
  const moved = structuredClone(f.initial.draft);
  moved.objects[0].x += 4;
  assert.equal((await f.save(f.initial, moved, true)).status, 200);
  const current = await f.call();
  current.draft.objects[0].spaceType = "PCD";
  assert.equal((await f.save(current, current.draft, true)).status, 409);
  assert.equal(
    f.db
      .prepare("SELECT tipo,status,ativo FROM estacionamento_vagas WHERE id=?")
      .get(f.slot).status,
    "OCUPADA",
  );
});
test("reserva criada depois de abrir editor impede arquivamento e preserva versão publicada", async (t) => {
  const f = await setup(t);
  const user = f.db
    .prepare("SELECT id FROM usuarios WHERE email='MembroCena@example.invalid'")
    .get().id;
  f.db
    .prepare(
      `INSERT INTO estacionamento_reservas(comunidade_id,vaga_id,usuario_id,nome_completo,email,telefone,placa_veiculo,tipo_veiculo,documento_hash,documento_mascarado,inicio_em,fim_em,codigo,status) VALUES(1,?,?,'Teste','test@example.invalid','123','ABC1234','CARRO','hash','***',datetime('now'),datetime('now','+1 day'),'CODE','CONFIRMADA')`,
    )
    .run(f.slot, user);
  const result = await f.save(
    f.initial,
    { ...f.initial.draft, objects: [] },
    true,
  );
  assert.equal(result.status, 409, JSON.stringify(result));
  assert.equal(
    f.db
      .prepare("SELECT ativo FROM estacionamento_vagas WHERE id=?")
      .get(f.slot).ativo,
    1,
  );
});
test("concorrência: apenas uma gravação vence; alterações operacionais estruturais rejeitam draft antigo", async (t) => {
  const f = await setup(t);
  const outcomes = await Promise.all([f.save(f.initial), f.save(f.initial)]);
  assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409]);
  const d = await f.call();
  f.db
    .prepare("UPDATE estacionamento_vagas SET codigo='EDITADO' WHERE id=?")
    .run(f.slot);
  assert.equal((await f.save(d)).status, 409);
});
test("referência de outra comunidade, JSON inválido e publicação com sobreposição são recusados", async (t) => {
  const f = await setup(t);
  const draft = structuredClone(f.initial.draft);
  draft.objects[0].spaceId = 999999;
  assert.equal((await f.save(f.initial, draft, true)).status, 400);
  const overlap = structuredClone(f.initial.draft);
  overlap.objects.push({
    ...overlap.objects[0],
    id: "duplicated",
    spaceId: undefined,
    name: "A02",
  });
  assert.equal((await f.save(f.initial, overlap, false)).status, 200);
  const current = await f.call();
  assert.equal((await f.save(current, current.draft, true)).status, 400);
});
test("arquivamento mantém histórico, restauração reativa a mesma vaga", async (t) => {
  const f = await setup(t);
  assert.equal((await f.save(f.initial, f.initial.draft, true)).status, 200);
  let current = await f.call();
  const history = current.history[0].id;
  assert.equal(
    (await f.save(current, { ...current.draft, objects: [] }, true)).status,
    200,
  );
  assert.equal(
    f.db
      .prepare("SELECT ativo FROM estacionamento_vagas WHERE id=?")
      .get(f.slot).ativo,
    0,
  );
  current = await f.call();
  const restored = await f.call(
    f.admin,
    "GET",
    undefined,
    `?editor=1&history=${history}`,
  );
  assert.equal((await f.save(current, restored.draft, true)).status, 200);
  assert.equal(
    f.db
      .prepare("SELECT ativo FROM estacionamento_vagas WHERE id=?")
      .get(f.slot).ativo,
    1,
  );
});

test("todos os objetos decorativos preservam nome, posição, dimensão, cor, rotação e bloqueio", async (t) => {
  const f = await setup(t),
    draft = structuredClone(f.initial.draft);
  draft.width = 100;
  draft.depth = 100;
  for (const [i, kind] of SCENE_KINDS.filter((k) => k !== "space").entries())
    draft.objects.push({
      ...newSceneObject(kind, "decor-" + i, 20 + i * 6, 30),
      name: "Objeto " + i,
      rotation: 25,
      color: "#abcdef",
      locked: true,
    });
  const result = await f.save(f.initial, draft, true);
  assert.equal(result.status, 200, JSON.stringify(result));
  const current = await f.call();
  for (const original of draft.objects.filter((o) => o.id.startsWith("decor-")))
    assert.deepEqual(
      current.published.objects.find((o) => o.id === original.id),
      original,
    );
});
test("módulo desativado impede salvar e publicar; API antiga não altera um cenário versionado", async (t) => {
  const f = await setup(t);
  assert.equal((await f.save(f.initial)).status, 200);
  const r = await worker.fetch(
    new Request("http://localhost/api/pilot/estacionamento/mapa", {
      method: "POST",
      headers: { cookie: f.admin, "content-type": "application/json" },
      body: JSON.stringify({
        action: "CRIAR_SETOR",
        nome: "Não criar",
        cor: "#123456",
        ordem: 1,
      }),
    }),
    f.env,
    ctx,
  );
  assert.equal(r.status, 409);
  const current = await f.call();
  f.db.exec(
    "UPDATE estacionamento_configuracoes SET ativo=0 WHERE comunidade_id=1",
  );
  assert.equal((await f.save(current)).status, 423);
});

test("gerador de fileiras, renumeração em lote e ajuste de terreno produzem cenário válido", () => {
  const base = seedParkingScene([], []);
  base.sectors = [{ id: "sec1", name: "Principal", color: "#5b2fc4" }];
  base.width = 60;
  base.depth = 60;
  base.objects = [];
  const { scene: withMatrix, addedIds } = generateSpaceMatrix(base, {
    sectorId: "sec1",
    prefix: "C",
    startIndex: 1,
    rows: 2,
    cols: 4,
    spaceType: "COMUM",
    angle: 0,
    startX: 6,
    startY: 8,
    gapX: 0.8,
    gapY: 6.5,
    addAisleRoad: true,
  });
  assert.equal(addedIds.length, 8);
  assert.ok(withMatrix.objects.some((o) => o.kind === "road"));
  assert.equal(sceneIssues(parseParkingScene(withMatrix)).length, 0);

  const renumbered = autoRenumberSpaces(withMatrix, addedIds, "VIP", 10);
  const vipNames = renumbered.objects
    .filter((o) => addedIds.includes(o.id))
    .map((o) => o.name);
  assert.deepEqual(vipNames, [
    "VIP10",
    "VIP11",
    "VIP12",
    "VIP13",
    "VIP14",
    "VIP15",
    "VIP16",
    "VIP17",
  ]);
  const fitted = fitSceneToObjects(renumbered, 6);
  assert.ok(fitted.width >= 20 && fitted.depth >= 20);
  assert.equal(sceneIssues(parseParkingScene(fitted)).length, 0);
});

test("gestão pode bloquear/desbloquear vaga para manutenção e resolver/reabrir ocorrências", async (t) => {
  const f = await setup(t);
  const block = await worker.fetch(
    new Request("http://localhost/api/pilot/estacionamento/mapa", {
      method: "PATCH",
      headers: { cookie: f.admin, "content-type": "application/json" },
      body: JSON.stringify({
        action: "ALTERAR_STATUS_VAGA",
        vagaId: f.slot,
        status: "BLOQUEADA",
      }),
    }),
    f.env,
    ctx,
  );
  assert.equal(block.status, 200);
  assert.equal(
    f.db.prepare("SELECT status FROM estacionamento_vagas WHERE id=?").get(f.slot).status,
    "BLOQUEADA",
  );

  const unblock = await worker.fetch(
    new Request("http://localhost/api/pilot/estacionamento/mapa", {
      method: "PATCH",
      headers: { cookie: f.admin, "content-type": "application/json" },
      body: JSON.stringify({
        action: "ALTERAR_STATUS_VAGA",
        vagaId: f.slot,
        status: "LIVRE",
      }),
    }),
    f.env,
    ctx,
  );
  assert.equal(unblock.status, 200);
  assert.equal(
    f.db.prepare("SELECT status FROM estacionamento_vagas WHERE id=?").get(f.slot).status,
    "LIVRE",
  );

  const occCreate = await worker.fetch(
    new Request("http://localhost/api/pilot/estacionamento/ocorrencias", {
      method: "POST",
      headers: { cookie: f.admin, "content-type": "application/json" },
      body: JSON.stringify({
        tipo: "BLOQUEIO",
        gravidade: "MEDIA",
        descricao: "Cone danificado próximo à vaga A01",
      }),
    }),
    f.env,
    ctx,
  );
  assert.equal(occCreate.status, 201);
  const occBody = await occCreate.json();

  const occResolve = await worker.fetch(
    new Request("http://localhost/api/pilot/estacionamento/ocorrencias", {
      method: "PATCH",
      headers: { cookie: f.admin, "content-type": "application/json" },
      body: JSON.stringify({ id: occBody.id, status: "RESOLVIDA" }),
    }),
    f.env,
    ctx,
  );
  assert.equal(occResolve.status, 200);
  assert.equal(
    f.db.prepare("SELECT status FROM estacionamento_ocorrencias WHERE id=?").get(occBody.id).status,
    "RESOLVIDA",
  );
});

test("formatos do estacionamento e temas gráficos validam limites poligonais e persistem na publicação", async (t) => {
  for (const sh of SCENE_SHAPES) {
    const poly = getParkingShapePolygon(100, 80, sh);
    assert.ok(poly.length >= 4, `Formato ${sh} deve gerar polígono válido`);
  }
  assert.equal(isPointInsideShape(20, 20, 100, 100, "l-shape"), true);
  assert.equal(isPointInsideShape(85, 15, 100, 100, "l-shape"), false);

  const lScene = seedParkingScene([], []);
  lScene.sectors = [{ id: "s1", name: "Principal", color: "#5b2fc4" }];
  lScene.width = 100;
  lScene.depth = 100;
  lScene.shape = "l-shape";
  lScene.graphic = "cinema";
  lScene.objects = [
    {
      ...newSceneObject("space", "out-bay", 85, 15),
      name: "A99",
      sectorId: "s1",
    },
  ];
  assert.ok(
    sceneIssues(parseParkingScene(lScene)).some((msg) =>
      msg.includes("fora dos limites do formato"),
    ),
  );
  assert.throws(() =>
    parseParkingScene({ ...lScene, shape: "invalid-shape" }),
  );
  assert.throws(() =>
    parseParkingScene({ ...lScene, graphic: "invalid-graphic" }),
  );

  const f = await setup(t);
  const draft = structuredClone(f.initial.draft);
  draft.width = 90;
  draft.depth = 90;
  draft.shape = "arena";
  draft.graphic = GRAPHIC_THEMES.includes("cinema") ? "cinema" : "asphalt";
  draft.ground = "#1d1b2e";
  draft.objects = draft.objects.filter((o) => o.kind === "space");
  draft.objects[0].x = 30;
  draft.objects[0].y = 30;
  draft.objects.push({
    ...newSceneObject("tree", "tree-arena-1", 20, 45),
    name: "Árvore Arena",
    color: "#2e7d32",
  });

  const saved = await f.save(f.initial, draft, true);
  assert.equal(saved.status, 200, JSON.stringify(saved));
  const publishedView = await f.call(f.member, "GET", undefined, "");
  assert.equal(publishedView.published.shape, "arena");
  assert.equal(publishedView.published.graphic, "cinema");
  assert.ok(
    publishedView.published.objects.some((o) => o.name === "Árvore Arena"),
  );
});

