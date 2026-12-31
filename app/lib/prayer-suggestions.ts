import type { AppIconName } from "../components/AppIcon";

export type OutsideKind = "ORACAO" | "VISITA";
export type Suggestion = { id: string; t: string; i: AppIconName; /** Começo pronto, que a pessoa completa. */ text: string; /** Oração curta para fazer agora. */ pray?: string; verse?: string };

/** Ideias para quem não sabe por onde começar. Servem de ponto de partida, nunca são enviadas sozinhas. */
export const PRAYERS: Suggestion[] = [
  { id: "saude", t: "Saúde", i: "shield", text: "Peço oração pela saúde de ", pray: "Deus, coloco esta vida em tuas mãos. Traz alívio para a dor, sabedoria para quem cuida e paz enquanto esperamos. Amém.", verse: "Salmo 103:1-5" },
  { id: "familia", t: "Família", i: "people", text: "Peço oração pela minha família. Neste momento, precisamos de ", pray: "Deus, cuida da minha casa. Dá paciência às nossas conversas, perdão ao que nos feriu e união para seguirmos juntos. Amém.", verse: "Josué 24:15" },
  { id: "ansiedade", t: "Ansiedade", i: "sun", text: "Tenho sentido muita ansiedade por causa de ", pray: "Deus, tu conheces o que me tira o sono. Acalma meu coração, organiza meus pensamentos e me lembra de que não estou só. Amém.", verse: "Filipenses 4:6-7" },
  { id: "luto", t: "Luto", i: "smile", text: "Perdi alguém que amo e peço oração por ", pray: "Deus, a saudade é grande. Fica perto de nós, consola a nossa família e nos ajuda a guardar com gratidão o que vivemos. Amém.", verse: "Mateus 5:4" },
  { id: "trabalho", t: "Trabalho e sustento", i: "flag", text: "Peço oração pelo meu trabalho. Preciso de ", pray: "Deus, abre caminhos honestos para o meu sustento. Dá ânimo para continuar e sabedoria para cuidar do que tenho. Amém.", verse: "Provérbios 16:3" },
  { id: "casamento", t: "Casamento", i: "circle3", text: "Peço oração pelo meu casamento. Estamos passando por ", pray: "Deus, renova o nosso carinho. Ensina a ouvir antes de responder e a escolher um ao outro todos os dias. Amém.", verse: "1 Coríntios 13:4-7" },
  { id: "filhos", t: "Filhos", i: "kid", text: "Peço oração pelos meus filhos. Que Deus ", pray: "Deus, guarda os meus filhos por onde eu não posso ir. Dá bons amigos, boas escolhas e um coração que te conheça. Amém.", verse: "Provérbios 22:6" },
  { id: "decisao", t: "Uma decisão", i: "mapa", text: "Preciso tomar uma decisão sobre ", pray: "Deus, clareia os meus passos. Mostra o que é bom, fecha o que me faria mal e me dá paz para decidir. Amém.", verse: "Tiago 1:5" },
  { id: "gratidao", t: "Agradecer", i: "star", text: "Quero agradecer a Deus por ", pray: "Deus, obrigado. Pelo que recebi, pelo que ainda espero e por quem caminhou comigo até aqui. Amém.", verse: "1 Tessalonicenses 5:18" },
];
export const VISITS: Suggestion[] = [
  { id: "doente", t: "Alguém doente", i: "shield", text: "Gostaria de uma visita para uma pessoa doente. Ela " },
  { id: "conhecer", t: "Conhecer a igreja", i: "sala", text: "Quero conhecer melhor a comunidade e gostaria de receber uma visita. " },
  { id: "luto", t: "Luto", i: "smile", text: "Nossa família está de luto e gostaria de receber uma visita. " },
  { id: "idoso", t: "Pessoa idosa", i: "people", text: "Uma pessoa idosa da família não consegue sair de casa e gostaria de uma visita. " },
  { id: "conversar", t: "Conversar", i: "chat", text: "Preciso conversar com alguém. " },
  { id: "bencao", t: "Orar em casa", i: "hands", text: "Gostaria que viessem orar com a minha família em casa. " },
];
