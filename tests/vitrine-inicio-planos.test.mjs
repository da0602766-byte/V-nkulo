import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const url = (path) => new URL(`../${path}`, import.meta.url);
const source = (path) => readFile(url(path), "utf8");
const PUBLIC = ["app/components/LandingPageExperience.tsx", "app/vk/site/parts.tsx", "app/vk/site/Story.tsx", "app/vk/site/Plans.tsx", "app/planos/page.tsx"];

test("páginas de apresentação não usam nome interno nem números inventados", async () => {
  for (const path of PUBLIC) {
    const text = await source(path);
    assert.doesNotMatch(text, /LOG1/, path);
    assert.doesNotMatch(text, /depoimento|mais popular|\d+\s*(mil|k)\s+(igrejas|pessoas)|4[.,]9/i, path);
    assert.doesNotMatch(text, /dangerouslySetInnerHTML/, path);
  }
  assert.match(await source("app/vk/site/Story.tsx"), /Pessoas e dados fictícios/);
});

test("quem já entrou vai ao painel e quem chega vai ao pedido", async () => {
  const parts = await source("app/vk/site/parts.tsx");
  assert.match(parts, /signedIn \? panelHref : "\/log1"/);
  for (const href of ["/comunidades", "/contato", "/termos", "/privacidade", "/creditos"]) assert.ok(parts.includes(`href="${href}"`), href);
  assert.match(parts, /vinkulo:open-help/);
  assert.match(await source("app/components/GlobalFeedbackLauncher.tsx"), /\(\$\|planos\|login/);
});

test("planos mostram valor, limites e áreas sem expor condições internas", async () => {
  const lib = await source("app/lib/platform-plans.ts"), page = await source("app/planos/page.tsx");
  assert.match(lib, /p\.ativo&&p\.contratavel/);
  assert.match(lib, /limits:PLAN_LIMITS\.map/);
  assert.doesNotMatch(lib, /condicoes|versao/);
  assert.match(page, /signedIn=\{Boolean\(user\)\}/);
  assert.doesNotMatch(page, /user=\{user\}|email/);
});

test("abertura é leve no celular e respeita quem prefere sem movimento", async () => {
  let weight = 0;
  for (const name of ["culto-fundo-celular", "culto-pessoa-celular", "feixe-violeta", "feixe-azul", "nevoa"]) weight += (await stat(url(`public/site/${name}.webp`))).size;
  assert.ok(weight < 130_000, `abertura do celular pesa ${weight} bytes`);
  const css = await source("app/vk/site/site.css"), landing = await source("app/components/LandingPageExperience.tsx");
  assert.match(css, /prefers-reduced-motion:reduce/);
  // Sem esta marca, quem liga o movimento com o sistema em modo reduzido continua vendo tudo parado.
  assert.match(await source("app/vk/site/parts.tsx"), /data-motion-experience="premium"/);
  assert.match(css, /:not\(\[data-abertura-vista\]\) \.mobile-app-install\{visibility:hidden\}/);
  assert.match(landing, /<Scene \/>/);
  const scene = await source("app/vk/site/Scene.tsx");
  assert.match(scene, /IntersectionObserver/);
  assert.match(scene, /Pausar movimento/);
  // Observar a caixa de fora (display:contents, sem tamanho) deixava a cena sempre pausada.
  assert.match(scene, /box\.current\?\.firstElementChild/);
  // Só transform e opacidade: qualquer outra propriedade redesenha a tela inteira a cada quadro.
  for (const [, body] of css.matchAll(/@keyframes vk-wb[a-z0-9]+\{((?:[^{}]*\{[^{}]*\})+)\}/g)) for (const [, rule] of body.matchAll(/\{([^{}]*)\}/g)) for (const part of rule.split(";").filter(Boolean)) assert.match(part, /^(transform|opacity):/);
});

test("história funciona pelo teclado", async () => {
  const story = await source("app/vk/site/Story.tsx");
  assert.match(story, /role="tablist"/);
  assert.match(story, /aria-selected=\{at === index\}/);
  assert.match(story, /ArrowRight/);
  assert.match(story, /tabIndex=\{at === index \? 0 : -1\}/);
});
