/**
 * Arquivo do ministério usado como link de uma música. O endereço é o da rota
 * que confere o vínculo a cada abertura; o nome vai depois do "#", que o
 * navegador não manda ao servidor.
 */
const PATH = /^\/api\/pilot\/ministerios\/\d{1,10}\/documentos\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
/** Nome longo perde o meio: ficam o começo, que identifica, e a extensão. */
const short = (name: string) => { const letters = [...name.replace(/[\ud800-\udfff]/g, "")]; return letters.length > 50 ? `${letters.slice(0, 44).join("").trim()}…${letters.slice(-5).join("").replace(/^[^.]*(?=\.)/, "")}` : letters.join(""); };
export const fileLink = (host: string, ministryId: number, docId: string, name: string) => `https://${host}/api/pilot/ministerios/${ministryId}/documentos/${docId}?ver=1#${encodeURIComponent(short(name))}`;
/** Nome do arquivo, ou vazio quando o link é de outro tipo. */
export function fileOf(url: string) {
  try {
    const at = new URL(url);
    if (!PATH.test(at.pathname)) return "";
    return decodeURIComponent(at.hash.slice(1)).replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 60) || "Arquivo";
  } catch { return ""; }
}
