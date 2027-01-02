import type { getD1 } from "../../db";
import { fileOf } from "./ministry-file-link";
import { groupScheduleResources, type ScheduleResourceLink } from "./schedule-resources";
import type { SecretaryScheduleDetail } from "./secretary-schedule";

type Database = ReturnType<typeof getD1>;
export type SongLink = { id: string; tipo: string; titulo: string; url: string };
export type Repertoire = { musicas: { titulo: string; links: SongLink[] }[]; outros: SongLink[] };
export type ReadingTeam = { id: number; nome: string; cor: string; destino: string; encontro: string; pessoas: { id: number; nome: string; funcao: string; estado: string; eu: boolean }[] };
export type Reading = {
  titulo: string; ministerio: string; comunidade: string; inicio: string; fim: string; local: string; responsavel: string;
  repertorio: Repertoire; equipes: ReadingTeam[]; tarefas: { id: number; tarefa: string; quem: string; estado: string }[];
};

const text = (value: unknown) => String(value ?? "").trim();
const list = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  try { const parsed = JSON.parse(String(value || "[]")); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
};

/** Músicas com os seus links. Só passam endereços http(s). */
export function readRepertoire(names: unknown, links: unknown): Repertoire {
  const clean = list(links).filter((item): item is ScheduleResourceLink => Boolean(item && typeof item === "object" && text((item as ScheduleResourceLink).url)))
    .map((item) => ({ id: text(item.id), tipo: text(item.tipo), titulo: text(item.titulo), url: text(item.url) }));
  const { groups, unmatched } = groupScheduleResources(list(names).filter((item): item is string => typeof item === "string"), clean);
  return { musicas: groups.map((group) => ({ titulo: group.title, links: group.links as SongLink[] })), outros: unmatched as SongLink[] };
}

/** Repertório e local para quem está na escala ensaiar antes. Quem chama já conferiu a pessoa. */
export async function loadRehearsal(db: Database, scheduleId: number, communityId: number) {
  const row = await db.prepare("SELECT local, repertorio, links_recursos FROM escalas_ministerio WHERE id = ? AND comunidade_id = ? AND status = 'PUBLICADA'")
    .bind(scheduleId, communityId).first<{ local: string; repertorio: string; links_recursos: string }>();
  return row ? { local: text(row.local), repertorio: readRepertoire(row.repertorio, row.links_recursos) } : null;
}

/** A escala como ela aparece em modo leitura: sem contato de ninguém. */
export function readSchedule(schedule: SecretaryScheduleDetail, me = 0): Reading {
  const known = new Set(schedule.equipes.map((team) => team.equipe_id)), local = text(schedule.local);
  const people = (team: number | null) => schedule.designacoes.filter((item) => team === null ? !known.has(Number(item.equipe_id || 0)) : Number(item.equipe_id || 0) === team)
    .map((item) => ({ id: Number(item.id), nome: text(item.nome), funcao: text(item.funcao), estado: text(item.status), eu: me > 0 && Number(item.usuario_id) === me }));
  const loose = people(null);
  return {
    titulo: schedule.titulo, ministerio: schedule.ministerio_nome, comunidade: schedule.comunidade_nome, inicio: schedule.inicia_em, fim: schedule.termina_em, local, responsavel: text(schedule.responsavel_nome),
    // Arquivo do ministério só abre com a conta: nem o nome dele vai para quem entra por link.
    repertorio: readRepertoire(schedule.repertorio, list(schedule.links_recursos).filter((item) => !fileOf(text((item as ScheduleResourceLink | null)?.url)))),
    // A equipe que ainda não recebeu ninguém também aparece: assim fica claro onde falta gente.
    equipes: [
      ...schedule.equipes.map((team) => ({ id: team.equipe_id, nome: team.equipe_nome, cor: /^#[0-9a-f]{6}$/i.test(team.equipe_cor) ? team.equipe_cor : "", destino: text(team.funcao) || local,
        encontro: [text(team.ponto_encontro), text(team.horario_encontro) && `às ${text(team.horario_encontro)}`].filter(Boolean).join(", "), pessoas: people(team.equipe_id) })),
      ...(loose.length ? [{ id: 0, nome: schedule.equipes.length ? "Sem equipe definida" : "Quem serve", cor: "", destino: local, encontro: "", pessoas: loose }] : []),
    ],
    tarefas: schedule.checklist.map((item) => ({ id: Number(item.id), tarefa: text(item.tarefa), quem: text(item.responsavel_nome), estado: text(item.status) })),
  };
}
