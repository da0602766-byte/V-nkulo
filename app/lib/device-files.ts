"use client";
import { readLocalMedia } from "./local-media";
import { MAX_COPY_BYTES, safeFileName } from "./file-copy";
import { nativeFilesReady, saveNatively } from "./native-files";

export type SavedHow = "galeria" | "downloads" | "shared" | "started";
/** O que dizer depois de salvar: cada caminho deixa o arquivo em um lugar diferente. */
export const savedText = (how: SavedHow): { t: string; s: string } => ({
  galeria: { t: "Salvo na galeria", s: "Está no álbum Vínkulo do seu celular" }, downloads: { t: "Arquivo salvo", s: "Está em Downloads, na pasta Vínkulo" },
  shared: { t: "Arquivo enviado", s: "Para a opção que você escolheu" }, started: { t: "Download iniciado", s: "Confira a pasta Downloads" },
})[how];

export async function prepareDeviceFile(source: string, name = "arquivo") {
  const url = new URL(source, window.location.origin);
  if (url.origin === window.location.origin && url.pathname.startsWith("/local-media/")) {
    const saved = await readLocalMedia(url.pathname);
    return new File([saved.blob], safeFileName(saved.name, saved.type), { type: saved.type });
  }
  if (!["https:", "http:", "blob:"].includes(url.protocol)) throw new Error("Endereço do arquivo inválido.");
  const response = await fetch(url, { credentials: url.origin === window.location.origin ? "include" : "omit" });
  if (!response.ok) throw new Error(response.status === 401 ? "Entre novamente para baixar este arquivo." : "O arquivo não está disponível. Verifique a conexão e tente novamente.");
  if (response.headers.get("content-type")?.includes("text/html")) throw new Error("O endereço abriu uma página. Entre novamente e tente baixar o arquivo.");
  if (Number(response.headers.get("content-length")) > MAX_COPY_BYTES) throw new Error("Use arquivos de até 20 MB nesta opção.");
  const blob = await response.blob();
  if (!blob.size || blob.size > MAX_COPY_BYTES) throw new Error("Use arquivos de até 20 MB nesta opção.");
  const disposition = response.headers.get("content-disposition") || "";
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  let serverName = disposition.match(/filename="([^"]+)"/i)?.[1];
  if (encodedName) { try { serverName = decodeURIComponent(encodedName); } catch { /* Keep the supplied name. */ } }
  return new File([blob], safeFileName(serverName || name, blob.type), { type: blob.type || "application/octet-stream" });
}

/** Só o navegador do celular precisa de um segundo toque: é ele que abre a janela de compartilhar. */
export const needsFreshTap = () => !window.VinkuloAndroid && !nativeFilesReady() && Boolean(navigator.share) && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * Guarda no aparelho um arquivo já pronto. Chame a partir de um toque: a janela
 * de compartilhar do celular exige um gesto recente. `personal` marca o que não
 * pode passar pelo servidor, nem por um instante.
 */
export async function savePreparedFile(file: File, source?: string, personal = false): Promise<SavedHow> {
  if (nativeFilesReady()) return saveNatively(file);
  const from = source ? new URL(source, location.origin) : null, served = from?.origin === location.origin && from.pathname.startsWith("/api/") ? from : null;
  // App Android antigo: só baixa de um endereço do Vínkulo e recusa o que foi montado na tela.
  if (window.VinkuloAndroid) {
    if (!served && personal) throw new Error("Atualize o aplicativo Vínkulo para baixar este arquivo. Ele só existe neste aparelho e não passa pelo servidor.");
    const target = served || new URL(await handOff(file), location.origin);
    target.searchParams.set("download", "1");
    window.location.assign(target.href);
    return "started";
  }
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (mobile && navigator.share && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return "shared"; }
    // O toque ficou velho enquanto o arquivo era preparado: baixa direto.
    catch (error) { if ((error as Error).name !== "NotAllowedError") throw error; }
  }
  const objectUrl = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  // Prefer an attachment response for system files. Embedded browsers can
  // refuse blob downloads even when the regular browser handles them.
  if (served && /^\/api\/(pilot\/uploads\/|storage\/media\/|storage\/copies|pilot\/(escalas|diaconia)\/\d+\/pdf)/.test(served.pathname)) {
    served.searchParams.set("download", "1");
    anchor.href = served.href;
  } else anchor.href = objectUrl;
  anchor.download = file.name;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  return "started";
}

/** Entrega o arquivo ao servidor só para o app antigo baixar em seguida. */
async function handOff(file: File) {
  const response = await fetch("/api/storage/entrega", { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream", "X-Vinkulo-Name": encodeURIComponent(file.name) }, body: file });
  const data = await response.json().catch(() => null) as { url?: string; error?: string } | null;
  if (!response.ok || !data?.url) throw new Error(data?.error || "Não foi possível preparar o arquivo. Tente novamente.");
  return data.url;
}

/** Texto ou imagem montados na tela, prontos para salvar com o nome certo. */
export const saveMade = (parts: BlobPart[], name: string, type: string, personal = false) => savePreparedFile(new File(parts, name, { type }), undefined, personal);
/** Baixa de um endereço do Vínkulo e guarda no lugar certo do aparelho. */
export async function saveFrom(source: string, name: string) { return savePreparedFile(await prepareDeviceFile(source, name), source); }

export async function syncFileToDrive(file: File, notify = true) {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch("/api/storage/copies", { method: "PUT", body: form });
  if (response.status === 413) throw new Error("O servidor recusou o tamanho do arquivo. Use um arquivo de até 20 MB.");
  const result = await response.json().catch(() => { throw new Error("O Drive não confirmou o envio. Confira a conexão e tente novamente."); }) as { error?: string; reconnect?: boolean; alreadySaved?: boolean; id: string; hash: string };
  if (!response.ok) throw Object.assign(new Error(result.error || "Não foi possível salvar no Drive."), { reconnect: result.reconnect });
  if (notify) window.dispatchEvent(new Event("vinkulo:files-changed"));
  return result;
}
