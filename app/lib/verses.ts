/**
 * Palavra do dia. Texto da Bíblia Livre, © 2018 Diego Santos, Mario Sérgio e Marco Teles,
 * licença Creative Commons Atribuição 3.0 Brasil. O crédito aparece no cartão e em /creditos.
 */
export type Verse = { r: string; t: string };
export const VERSE_CREDIT = "Bíblia Livre";
export const VERSES: readonly Verse[] = [
  { r: "Salmos 23:1", t: "O SENHOR é meu pastor, nada me faltará." },
  { r: "Salmos 46:1", t: "Deus é nosso refúgio e fortaleza, um socorro bem presente na angústia." },
  { r: "Salmos 118:24", t: "Este é o dia que o SENHOR fez; jubilemos e nos alegremos nele." },
  { r: "Salmos 119:105", t: "Tua palavra é lâmpada para os meus pés e luz para o meu caminho." },
  { r: "Salmos 121:2", t: "Meu socorro vem do SENHOR, que fez o céu e a terra." },
  { r: "Salmos 37:5", t: "Entrega teu caminho ao SENHOR; confia nele, e ele agirá." },
  { r: "Salmos 27:1", t: "O SENHOR é minha luz e minha salvação; a quem temerei? O SENHOR é a força da minha vida; de quem terei medo?" },
  { r: "Salmos 34:8", t: "Experimentai e vede que o SENHOR é bom; bem-aventurado é o homem que nele confia." },
  { r: "Salmos 100:5", t: "Pois o SENHOR é bom, seu leal amor dura para sempre; e sua fidelidade de geração em geração." },
  { r: "Salmos 133:1", t: "Vede como é bom e agradável que os irmãos vivam em união!" },
  { r: "Salmos 55:22", t: "Entrega tua carga sobre o SENHOR, e ele te sustentará; ele jamais permitirá que o justo venha a cair." },
  { r: "Salmos 145:18", t: "O SENHOR está perto de todos os que o invocam, de todos os que o invocam com sinceridade." },
  { r: "Salmos 90:12", t: "Ensina-nos a contar nossos dias, de maneira que alcancemos um coração sábio." },
  { r: "Provérbios 3:5", t: "Confia no SENHOR com todo o teu coração, e não te apoies no teu próprio entendimento." },
  { r: "Provérbios 16:3", t: "Confia tuas obras ao SENHOR, e teus pensamentos serão firmados." },
  { r: "Provérbios 17:17", t: "O amigo ama em todo tempo, e o irmão nasce para a adversidade." },
  { r: "Isaías 26:3", t: "Tu guardarás em completa paz aquele que tem firme entendimento, pois ele confia em ti." },
  { r: "Jeremias 33:3", t: "Clama a mim, e eu te responderei; e te direi coisas grandes e difíceis que tu não conheces." },
  { r: "Lamentações 3:22", t: "É pelas leais bondades do SENHOR que não somos consumidos, porque suas misericórdias não têm fim." },
  { r: "Lamentações 3:23", t: "Elas se renovam a cada manhã; grande é tua fidelidade." },
  { r: "Mateus 5:9", t: "Bem-aventurados os pacificadores, porque eles serão chamados filhos de Deus." },
  { r: "Mateus 6:33", t: "Mas buscai primeiramente o reino de Deus e sua justiça, e todas essas coisas vos serão acrescentadas." },
  { r: "Mateus 11:28", t: "Vinde a mim todos vós que estais cansados e sobrecarregados, e eu vos farei descansar." },
  { r: "Mateus 18:20", t: "Pois onde dois ou três estiverem reunidos em meu nome, ali eu estou no meio deles." },
  { r: "João 13:34", t: "Um novo mandamento eu vos dou: que vós ameis uns aos outros; assim como eu vos amei, também vós ameis uns aos outros." },
  { r: "João 14:27", t: "A paz eu vos deixo, minha paz eu vos dou; não dou como o mundo dá. Não se perturbe o vosso coração, nem tenha medo." },
  { r: "João 15:5", t: "Eu sou a videira, vós os ramos; quem está em mim, e eu nele, esse dá muito fruto; porque sem mim nada podeis fazer." },
  { r: "Romanos 12:12", t: "Alegrai-vos na esperança. Sede pacientes na aflição. Perseverai na oração." },
  { r: "Romanos 15:13", t: "O Deus da esperança vos encha de toda alegria e paz na fé, para que abundeis em esperança no poder do Espírito Santo." },
  { r: "1 Coríntios 13:13", t: "E agora continuam a fé, a esperança, e o amor, estes três; porém o maior destes é o amor." },
  { r: "1 Coríntios 16:14", t: "Todas as vossas coisas sejam feitas em amor." },
  { r: "2 Coríntios 5:17", t: "Portanto, se alguém está em Cristo, uma nova criatura é; as coisas velhas já passaram, eis que tudo se fez novo." },
  { r: "Gálatas 6:2", t: "Levai as cargas uns dos outros, e assim cumprireis a lei de Cristo." },
  { r: "Gálatas 6:9", t: "Porém não cansemos de fazer o bem, pois no tempo devido colheremos, se não desistirmos." },
  { r: "Filipenses 4:13", t: "Posso todas as coisas em Cristo que me fortalece." },
  { r: "Colossenses 3:23", t: "E tudo quanto fizerdes, fazei de coração, como para o Senhor, e não para as pessoas." },
  { r: "2 Timóteo 1:7", t: "Pois Deus não nos deu espírito de medo; mas sim de força, de amor, e de moderação." },
  { r: "Hebreus 11:1", t: "Ora, a fé é a certeza das coisas que se esperam, e a prova das coisas que não se veem." },
  { r: "1 Pedro 5:7", t: "Lançando sobre ele toda a vossa ansiedade; porque ele tem cuidado de vós." },
  { r: "1 João 4:19", t: "Nós o amamos, porque ele nos amou primeiro." },
];
/** Dias corridos no calendário de quem lê: muda à meia-noite dela, igual para toda a comunidade. */
const dayNumber = (date: Date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
export const verseOfDay = (date: Date) => VERSES[dayNumber(date) % VERSES.length];
