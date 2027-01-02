import { getD1 } from "../../../../../db";
import { canViewMinistry } from "../../../../lib/ministry-access";
import { countSend, DAY, limitResponse, overLimit, per } from "../../../../lib/send-limits";
import { cleanSongQuery, findVideo, nameFromLink, searchSongs, songLink, videoKept } from "../../../../lib/song-search";
import { requireTenantPermission } from "../../../../lib/tenant";
import { readYouTubeKey, youTubeKeyStatus } from "../../../../lib/youtube-key";

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });

/** Busca de músicas para quem monta o repertório. Só lê: nada é salvo aqui. */
export async function GET(request: Request) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access.error;
  const db = getD1(), params = new URL(request.url).searchParams, ministryId = Number(params.get("ministerioId"));
  const ministry = Number.isSafeInteger(ministryId) && ministryId > 0 && access.context.communityAccess !== "FEED_ONLY"
    && await db.prepare("SELECT id FROM ministerios_comunidade WHERE id=? AND comunidade_id=? AND categoria='LOUVOR' AND status='ATIVO'").bind(ministryId, access.context.comunidadeId).first()
    && await canViewMinistry(db, access.context, access.user.id, ministryId);
  if (!ministry) return fail("A busca de músicas é do ministério de Louvor do qual você participa.", 403);

  const pasted = params.get("link"), wanted = cleanSongQuery(params.get("video"));
  if (pasted) {
    const link = songLink(pasted);
    if (!link) return fail("Cole o link de um vídeo do YouTube ou de uma música do Spotify.");
    const blocked = await overLimit(db, "musica", access.user.id);
    if (blocked) return blocked;
    const name = await nameFromLink(link);
    return Response.json({ link, titulo: name.ok ? name.value : "" }, { headers });
  }
  if (wanted) {
    const key = await readYouTubeKey();
    if (!key) return Response.json({ video: null }, { headers });
    // O Google dá 100 buscas por dia para a plataforma inteira: nenhuma pessoa gasta tudo.
    if (!videoKept(wanted)) {
      const mine = await countSend(db, "musica:video", access.user.id, per(0, 15, 30));
      if (!mine.ok) return limitResponse(mine, "achar vídeos");
      const everyone = await countSend(db, "musica:video:todos", "plataforma", [{ max: 95, seconds: DAY }]);
      if (!everyone.ok) return Response.json({ video: null }, { headers });
    }
    const found = await findVideo(wanted, key);
    return Response.json({ video: found.ok ? found.value : null }, { headers });
  }
  const query = cleanSongQuery(params.get("q"));
  if (query.length < 3) return fail("Digite pelo menos 3 letras.");
  const blocked = await overLimit(db, "musica", access.user.id);
  if (blocked) return blocked;
  const found = await searchSongs(query);
  return found.ok ? Response.json({ songs: found.value, video: (await youTubeKeyStatus()).configured }, { headers }) : fail("A busca não respondeu agora. Você pode adicionar só pelo nome.", 503);
}
