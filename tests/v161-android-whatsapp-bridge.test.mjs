import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the bridge opens WhatsApp directly and falls back to a WhatsApp deep link", async () => {
  const bridge = await read("app/lib/androidNativeBridge.ts");
  assert.match(bridge, /window\.VinkuloAndroid\?\.shareToWhatsApp/);
  assert.match(bridge, /share\(message\);\s*return true;/);
  assert.match(bridge, /intent:\/\/send\?text=/);
  assert.match(bridge, /https:\/\/api\.whatsapp\.com\/send\?text=/);
  assert.doesNotMatch(bridge, /navigator\.clipboard/);
});

test("Android reception prioritizes the installable PWA for background notifications and hides the prompt inside the native app", async () => {
  const install = await read("app/components/MobileAppInstall.tsx");
  assert.match(install, /Boolean\(window\.VinkuloAndroid\)/);
  assert.match(install, /avisos mesmo com o Vínkulo fechado/);
  assert.match(install, /beforeinstallprompt/);
  assert.match(install, /Como instalar/);
});
