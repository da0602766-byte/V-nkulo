import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("landing móvel usa a identidade real e mantém a página sem overflow", async () => {
  const [page, landing, header, styles, landingStyles] = await Promise.all([source("app/page.tsx"), source("app/components/LandingPageExperience.tsx"), source("app/components/PublicHeader.tsx"), source("app/globals.css"), source("app/landing-vinkulo.css")]);
  assert.match(page, /LandingPageExperience/);
  assert.match(await source("app/vk/site/parts.tsx"), /<VinkuloMark logoUrl=\{logoUrl\}/);
  assert.match(landing, /ref=\{opening\} className=\{k\("wbi"\)\}/);
  assert.match(header, /<VinkuloMark logoUrl=\{branding\.logoUrl\}/);
  const mark = await source("app/components/VinkuloMark.tsx");
  assert.match(mark, /src=\{VINKULO_LOGO\}/);
  assert.match(mark, /objectFit: "contain"/);
  assert.match(landingStyles, /overflow-x:clip/);
  assert.match(await source("app/vk/site/site.css"), /@media\(max-width:700px\)/);
  assert.match(styles, /overflow-x:clip/);
});
