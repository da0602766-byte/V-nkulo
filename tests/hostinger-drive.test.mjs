import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { SignJWT, generateKeyPair, exportJWK } from "jose";
import { journeyFixture } from "./helpers/role-journey.mjs";
import { safeRelativeReturnPath } from "../app/lib/safe-return-path.ts";

test("OAuth returns only to an application page", () => {
  for (const value of ["//external.invalid", "/x/..//external.invalid", "/api/auth/google/start", "/login"]) {
    assert.equal(safeRelativeReturnPath(value, "/painel"), "/painel");
  }
});

test("compiled Drive routes: signed consent, partial grants, permissions, copy, download, revocation and reconnect", async t => {
  const f = await journeyFixture();
  const { admin, outside } = f.accounts;
  const savedFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = savedFetch; f.db.close(); });
  Object.assign(f.env, { GOOGLE_CLIENT_ID: "qa-client", GOOGLE_CLIENT_SECRET: randomUUID(), GOOGLE_CREDENTIALS_SECRET: randomUUID() });
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...await exportJWK(publicKey), kid: "qa", alg: "RS256" };
  const scope = "https://www.googleapis.com/auth/drive.file";
  let nonce, granted = scope, expired = false, revoked = false, stored, mediaReads = 0;
  const refresh = randomUUID();
  const conn = () => f.db.prepare("SELECT * FROM google_connections WHERE usuario_id=?").get(admin.id);
  const bytes = new Uint8Array(1024 * 1024 + 500).fill(42);
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.pathname === "/oauth2/v3/certs") return Response.json({ keys: [jwk] });
    if (url.origin === "https://oauth2.googleapis.com" && url.pathname === "/token") {
      if (options.body.get("grant_type") === "refresh_token") {
        assert.ok(options.body.get("refresh_token") === refresh);
        return expired ? Response.json({ error: "invalid_grant" }, { status: 400 }) : Response.json({ access_token: "isolated" });
      }
      const id_token = await new SignJWT({ email: admin.email, email_verified: true, nonce })
        .setProtectedHeader({ alg: "RS256", kid: "qa" }).setIssuedAt().setExpirationTime("5m")
        .setIssuer("https://accounts.google.com").setAudience(f.env.GOOGLE_CLIENT_ID).setSubject("qa-subject").sign(privateKey);
      return Response.json({ id_token, refresh_token: refresh, scope: granted });
    }
    if (url.pathname === "/revoke") { revoked = options.body.get("token") === refresh; return new Response(""); }
    if (url.pathname.endsWith("/generateIds")) return Response.json({ ids: ["qa-copy"] });
    if (url.pathname === "/upload/drive/v3/files") return new Response("", { headers: { Location: "https://www.googleapis.com/upload-session" } });
    if (url.pathname === "/upload-session") { stored = await options.body.arrayBuffer(); return Response.json({}); }
    if (url.pathname.endsWith("/qa-copy")) return stored ? new Response(stored) : new Response("", { status: 404 });
    if (url.pathname.endsWith("/qa-image")) {
      if (url.searchParams.has("fields")) return Response.json({ appProperties: { vinkuloManaged: "true", purpose: "community-logo", communityId: "1" } });
      mediaReads++;
      return new Response("image", { headers: { "Content-Type": "image/png" } });
    }
    throw Error("Unexpected external operation");
  };
  async function consent(wrongNonce = false) {
    const start = await f.as("admin", "/api/auth/google/start?purpose=drive&returnTo=%2Fpainel%3Fview%3Dconta");
    assert.equal(start.status, 303);
    const google = new URL(start.headers.get("location"));
    const p = google.searchParams;
    assert.equal(p.get("redirect_uri"), "https://audit.invalid/api/auth/google/callback");
    assert.equal(p.get("scope"), "openid email profile " + scope);
    assert.equal(p.get("access_type"), "offline");
    nonce = wrongNonce ? "wrong" : p.get("nonce");
    const cookie = admin.cookie + "; " + start.headers.getSetCookie().find(c => c.startsWith("__Host-vinkulo_google_state=")).split(";")[0];
    const result = await f.call("/api/auth/google/callback?code=isolated&state=" + p.get("state"), { cookie });
    assert.equal(result.status, 303);
    return new URL(result.headers.get("location"));
  }
  assert.ok((await consent(true)).searchParams.has("googleErro"));
  granted = "openid email";
  assert.ok((await consent()).searchParams.has("googleErro"));
  assert.equal(conn(), undefined);
  granted = scope;
  assert.equal((await consent()).href, "https://audit.invalid/painel?view=conta&google=connected");
  assert.ok(conn().refresh_token_ciphertext && conn().refresh_token_ciphertext !== refresh);
  const copies = "/api/storage/copies";
  const form = new FormData();
  form.set("file", new File([bytes], "documento.pdf", { type: "application/pdf" }));
  const request = new Request("https://audit.invalid" + copies, { method: "PUT", body: form, headers: { cookie: admin.cookie, origin: "https://audit.invalid" } });
  request.headers.set("content-length", String((await request.clone().arrayBuffer()).byteLength));
  const upload = await f.worker.fetch(request, f.env, f.context);
  assert.equal(upload.status, 200, upload.ok ? "" : (await upload.clone().text()).slice(0,100));
  const { hash } = await upload.json();
  assert.ok(hash);
  const download = await f.as("admin", copies + "?file=" + hash);
  assert.match(download.headers.get("content-disposition"), /attachment/);
  assert.ok(Buffer.from(await download.arrayBuffer()).equals(Buffer.from(bytes)));
  assert.notEqual((await f.as("outside", copies + "?file=" + hash)).status, 200);
  f.db.prepare("INSERT INTO community_drive_storage(comunidade_id,proprietario_usuario_id,pasta_raiz_id,pasta_midias_id,pasta_conversas_id) VALUES(1,?,'root','media','chat')").run(admin.id);
  const media = scope => {
    const raw = scope + ":" + admin.id + ":qa-image";
    return "/api/storage/media/" + Buffer.from(raw).toString("base64url") + "." +
      createHmac("sha256", f.env.GOOGLE_CREDENTIALS_SECRET).update(raw).digest("base64url");
  };
  for (const kind of ["community-1", "public"]) {
    const url = media(kind);
    const before = mediaReads;
    assert.equal((await f.call(url)).status, 404);
    assert.equal((await f.as("outside", url)).status, 404);
    assert.equal((await f.as("outside", url, "HEAD")).status, 404);
    assert.equal(mediaReads, before);
    const view = await f.as("member", url);
    assert.equal(view.status, 200);
    assert.match(view.headers.get("cache-control"), /no-store/);
    assert.equal(await view.text(), "image");
  }
  assert.equal((await f.as("member", media("registration-1-" + admin.id))).status, 404);
  assert.equal((await f.as("admin", media("community-1") + ".more")).status, 400);
  assert.notEqual(outside.id, admin.id);
  expired = true;
  assert.equal((await f.as("admin", media("community-1"))).status, 409);
  assert.equal(conn().drive_enabled, 0);
  assert.equal(conn().refresh_token_ciphertext, null);
  expired = false;
  assert.equal((await consent()).searchParams.get("google"), "connected");
  assert.equal((await f.as("admin", copies + "?file=" + hash)).status, 200);
  assert.equal((await f.as("admin", "/api/storage/preferences", "DELETE")).status, 200);
  assert.ok(revoked);
  assert.equal(conn().drive_enabled, 0);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM user_file_copies WHERE usuario_id=?").get(admin.id).n, 1);
  const audit = f.db.prepare("SELECT evento,metadados FROM auditoria_piloto WHERE evento LIKE '%DRIVE%'").all();
  assert.ok(audit.some(a => a.evento === "DRIVE_MEDIA_DENIED"));
  assert.ok(!JSON.stringify(audit).includes(refresh));
});
