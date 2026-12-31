/**
 * Conversa com o app Android para guardar um arquivo: foto vai para a galeria
 * (álbum Vínkulo) e documento para Downloads. O arquivo segue em pedaços e o app
 * confirma cada um, então a tela só diz "salvo" quando ele está mesmo no celular.
 */
type Port = { postMessage: (message: string) => void; onmessage: ((event: { data: string }) => void) | null };
declare global { interface Window { VinkuloFiles?: Port } }
export type SavedWhere = "galeria" | "downloads";
type Reply = { id: string; state: "next" | "saved" | "error"; index?: number; where?: SavedWhere; error?: string };

export const NATIVE_CHUNK = 360_000; // múltiplo de 3: cada pedaço vira base64 sem sobra
const waiting = new Map<string, (reply: Reply) => void>();
export const nativeFilesReady = () => typeof window !== "undefined" && typeof window.VinkuloFiles?.postMessage === "function";

const base64 = (bytes: Uint8Array) => { let text = ""; for (let at = 0; at < bytes.length; at += 8190) text += String.fromCharCode(...bytes.subarray(at, at + 8190)); return btoa(text); };

export async function saveNatively(file: File, timeout = 30_000): Promise<SavedWhere> {
  const port = window.VinkuloFiles!, id = crypto.randomUUID();
  port.onmessage = (event) => { try { const reply = JSON.parse(event.data) as Reply; waiting.get(reply.id)?.(reply); } catch { /* Mensagem que não é nossa. */ } };
  const send = (message: Record<string, unknown>, wait = timeout) => new Promise<Reply>((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error("O aplicativo não respondeu. Tente salvar de novo.")); }, wait);
    waiting.set(id, (reply) => { clearTimeout(timer); waiting.delete(id); if (reply.state === "error") reject(new Error(reply.error || "O celular não conseguiu guardar o arquivo.")); else resolve(reply); });
    port.postMessage(JSON.stringify({ id, ...message }));
  });
  // A primeira resposta pode esperar a pessoa aceitar a permissão do Android.
  await send({ action: "begin", name: file.name, type: file.type, size: file.size }, Math.max(timeout, 120_000));
  try {
    for (let at = 0, index = 0; at < file.size; at += NATIVE_CHUNK, index++) await send({ action: "chunk", index, data: base64(new Uint8Array(await file.slice(at, at + NATIVE_CHUNK).arrayBuffer())) });
    return (await send({ action: "end" })).where === "galeria" ? "galeria" : "downloads";
  } catch (error) { port.postMessage(JSON.stringify({ id, action: "cancel" })); throw error; }
}
