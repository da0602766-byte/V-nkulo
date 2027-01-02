/** Um motivo de oração por dia, para quem quer orar e não sabe por onde começar. */
const THEMES = [
  ["pelas famílias da igreja", "Que haja paz, perdão e tempo juntos em cada casa."], ["por quem está doente", "Que encontre cuidado, força e companhia."], ["pelas crianças e adolescentes", "Que cresçam seguros e cercados de bons exemplos."],
  ["por quem procura trabalho", "Que portas se abram e não falte o pão."], ["pelos pastores e líderes", "Que tenham descanso, sabedoria e bons amigos."], ["por quem está longe da igreja", "Que se lembre de que ainda há lugar à mesa."],
  ["por quem perdeu alguém", "Que o luto encontre consolo e presença."], ["pelos jovens", "Que façam boas escolhas e tenham com quem contar."], ["pelas equipes que servem", "Que sirvam com alegria e saibam descansar."],
  ["por quem vem pela primeira vez", "Que se sinta em casa desde a porta."], ["pelos casais", "Que se escutem e recomecem quantas vezes for preciso."], ["pelos idosos", "Que recebam visitas, respeito e cuidado."],
  ["por quem enfrenta ansiedade", "Que o coração encontre descanso hoje."], ["pelos missionários", "Que tenham proteção e não se sintam sozinhos."], ["pela nossa cidade", "Que haja justiça, segurança e oportunidade para todos."],
  ["por quem cuida de alguém", "Que também seja cuidado."], ["pelos estudantes", "Que tenham foco, ânimo e bons professores."], ["por quem está preso a um vício", "Que encontre ajuda e um novo começo."],
  ["pelos profissionais da saúde", "Que tenham forças em cada plantão."],
] as const;
export function prayerOfDay(date: Date) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000), [t, s] = THEMES[day % THEMES.length];
  return { t: `Ore hoje ${t}`, s };
}
