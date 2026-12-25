/** Enforce the byte limit while reading, including requests without Content-Length. */
export async function readParkingJson(request: Request, limit: number) {
  const tooLarge = () => new Error("A solicitação excede o tamanho permitido.");
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Envie os dados em JSON.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw tooLarge();
      }
      text += decoder.decode(value, {stream:true});
    }
  } finally {
    reader.releaseLock();
  }
  try { return JSON.parse(text + decoder.decode()); }
  catch { throw new Error("Envie um JSON válido."); }
}
