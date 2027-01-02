"use client";
import { useState } from "react";
import { k } from "../k";
import { ago, moment } from "../time";
import { Btn, Chips, Ic, Icn, Item, Tag } from "../ui";
import { Columns, Growth, Ranks, type Point } from "./charts";
import { money, plural, type Go, type OwnerOverview } from "./model";
import { first } from "../face";

const month = (value: string, long = false) => new Date(`${value}-15T12:00:00`).toLocaleDateString("pt-BR", long ? { month: "long", year: "numeric" } : { month: "short" }).replace(".", "");
const week = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(/ de |\./g, " ").trim();
const SHOWN = 4;
/** Resposta curta à pergunta "está crescendo?": este mês contra o mês antes dele. */
function Delta({ now, before }: { now: number; before: number }) {
  return <small className={k(now > before ? "up" : "")}>{now > 0 && <Ic n="chart" s={14} />}{now ? `+${now} em 30 dias` : "Nada novo em 30 dias"}{before > 0 && now !== before ? ` · antes ${before}` : ""}</small>;
}
export const greet = (now: number) => { const hour = new Date(now).getHours(); return hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"; };

/** O que mudou, o que espera decisão e como a plataforma está indo. */
export default function Home({ data, name, go, now }: { data: OwnerOverview; name: string; go: Go; now: number }) {
  const [grow, setGrow] = useState<"pessoas" | "comunidades">("pessoas"), [all, setAll] = useState(false);
  const { numeros: n, avisos, pendentes } = data, urgent = avisos.filter((item) => item.nivel !== "info").length;
  const growth: Point[] = data.meses.map((item) => ({ label: month(item.mes), full: month(item.mes, true), value: grow === "pessoas" ? item.totalPessoas : item.totalComunidades, note: <small>+{grow === "pessoas" ? item.pessoas : item.comunidades} no mês</small> }));
  const weeks: Point[] = data.semanas.map((item) => ({ label: week(item.inicio), full: `Semana de ${week(item.inicio)}`, value: item.total, note: <small>{item.partes.filter((part) => part.n).map((part) => `${part.n} ${part.nome.toLocaleLowerCase("pt-BR")}`).join(" · ")}</small> }));
  const queue: [string, number, string, Parameters<typeof Icn>[0]["n"]][] = [["comunidades", pendentes.comunidades, "Comunidades novas", "people"], ["contratacoes", pendentes.contratacoes, "Contratações", "note"], ["planos", pendentes.planos, "Trocas de plano", "swap"], ["denuncias", pendentes.denuncias, "Denúncias", "flag"], ["mensagens", pendentes.mensagens, "Mensagens e ideias", "chat"]];
  const down = data.saude.filter((item) => item.estado === "atencao").length;
  return <div className={k("oh rise")}>
    <section className={k("ohero")} aria-label="Resumo do dia"><div><p>{greet(now)}, {first(name)}</p><h1>{urgent ? plural(urgent, "coisa precisa de você", "coisas precisam de você") : "Tudo em dia por aqui"}</h1><span>{urgent ? "Comece pelo que está no topo da lista." : "Nenhum pedido parado e nenhum alerta aberto."}</span></div>
      {avisos.length > 0 && <div className={k("owarn")}>{(all ? avisos : avisos.slice(0, SHOWN)).map((item) => <button key={item.id} type="button" data-n={item.nivel} onClick={() => go(item.ir, item.sub)}><i><Ic n={item.nivel === "alto" ? "alert" : item.nivel === "medio" ? "clock" : "info"} s={18} /></i><span className={k("g")}><b>{item.titulo}</b><small>{item.texto}</small></span><Ic n="next" s={18} /></button>)}
        {avisos.length > SHOWN && <button type="button" className={k("omore")} onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Mais ${avisos.length - SHOWN}`}</button>}</div>}</section>

    <section className={k("okpi")} aria-label="Números principais">
      <button type="button" onClick={() => go("comunidades")}><span><Ic n="people" s={18} />Comunidades</span><b className={k("num")}>{n.comunidades.toLocaleString("pt-BR")}</b><Delta now={n.comunidadesNovas} before={n.comunidadesAntes} /></button>
      <button type="button" onClick={() => go("pessoas")}><span><Ic n="card" s={18} />Pessoas</span><b className={k("num")}>{n.pessoas.toLocaleString("pt-BR")}</b><Delta now={n.pessoasNovas} before={n.pessoasAntes} /></button>
      <button type="button" onClick={() => go("planos")}><span><Ic n="star" s={18} />Receita prevista</span><b className={k("num")}>{money(n.receita)}</b><small>por mês, em {plural(n.assinaturas, "assinatura", "assinaturas")}</small></button>
      <button type="button" onClick={() => go("pessoas")}><span><Ic n="phone" s={18} />Entraram na semana</span><b className={k("num")}>{n.entraram.toLocaleString("pt-BR")}</b><small>{n.pessoas ? `${Math.round(Math.min(1, n.entraram / n.pessoas) * 100)}% das pessoas` : "Sem cadastros ainda"}</small></button>
    </section>

    <div className={k("ocols")}><div>
      <section className={k("ocard")}><header><div><h2>Crescimento</h2><p>Total nos últimos 12 meses</p></div><Chips label="O que mostrar" at={grow} go={setGrow} items={[{ id: "pessoas", t: "Pessoas" }, { id: "comunidades", t: "Comunidades" }]} /></header><Growth key={grow} points={growth} name={grow === "pessoas" ? "Pessoas cadastradas" : "Comunidades criadas"} unit={grow} /></section>
      <section className={k("ocard")}><header><div><h2>Uso por semana</h2><p>Publicações, escalas, eventos, pedidos e visitantes registrados</p></div></header><Columns points={weeks} name="Registros por semana" unit="registros" /></section>
      <section className={k("ocard")}><header><div><h2>Comunidades mais ativas</h2><p>Registros nos últimos 30 dias</p></div><button type="button" className={k("link")} onClick={() => go("comunidades")}>Ver todas</button></header>
        {data.movimento.length ? <Ranks items={data.movimento.map((item) => ({ id: item.id, name: item.nome, value: item.n, show: String(item.n), detail: plural(item.membros, "pessoa", "pessoas"), go: () => go("comunidades", `c-${item.id}`) }))} /> : <p className={k("mute")}>Quando a primeira comunidade entrar, o uso dela aparece aqui.</p>}</section>
    </div><div>
      <section className={k("ocard")}><header><div><h2>Pedidos</h2><p>{pendentes.total ? plural(pendentes.total, "esperando resposta", "esperando resposta") : "Nada esperando"}</p></div><button type="button" className={k("link")} onClick={() => go("pedidos")}>Abrir</button></header>
        <div className={k("list")}>{queue.map(([id, count, label, icon]) => <button key={id} type="button" className={k("item ln2")} onClick={() => go("pedidos", id)}><Icn n={icon} c={count ? "v" : ""} s={20} /><b className={k("b g")}>{label}</b><span className={k(count ? "ocount" : "mute sm", "num")}>{count}</span></button>)}</div></section>
      <section className={k("ocard")}><header><div><h2>Assinaturas a vencer</h2><p>Nos próximos 30 dias</p></div><button type="button" className={k("link")} onClick={() => go("planos")}>Abrir</button></header>
        {data.vencendo.length ? <div className={k("list")}>{data.vencendo.slice(0, 5).map((item) => <Item key={item.id} t={item.nome} s={item.plano} onClick={() => go("planos", `c-${item.id}`)} end={<Tag c={item.dias <= 7 ? "bad" : "warn"}>{item.dias ? plural(item.dias, "dia", "dias") : "Hoje"}</Tag>} />)}</div> : <p className={k("mute sm")}>Nenhuma vence neste mês.</p>}
        {n.semPlano > 0 && <button type="button" className={k("olinha")} onClick={() => go("planos", "sem-plano")}><Ic n="info" s={18} />{plural(n.semPlano, "comunidade sem plano definido", "comunidades sem plano definido")}</button>}</section>
      <section className={k("ocard")}><header><div><h2>Saúde do sistema</h2><p>{down ? plural(down, "ponto precisa de atenção", "pontos precisam de atenção") : "Funcionando normalmente"}</p></div><button type="button" className={k("link")} onClick={() => go("saude")}>Abrir</button></header>
        <ul className={k("osaude")}>{data.saude.map((item) => <li key={item.id} data-e={item.estado}><i /><span className={k("g")}>{item.nome}</span><small>{item.estado === "ok" ? "Certo" : item.estado === "atencao" ? "Atenção" : "Desligado"}</small></li>)}</ul></section>
      <section className={k("ocard oav")}><div><h2>Falar com as igrejas</h2><p>Manutenção, novidade ou renovação: o aviso chega no sino e no celular.</p></div><Btn i="send" onClick={() => go("avisos", "novo")}>Escrever aviso</Btn></section>
    </div></div>
    <p className={k("mute sm")} style={{ textAlign: "center" }}>Atualizado {ago(data.em, now) === "agora" ? "agora" : `há ${ago(data.em, now)}`}. A receita é a soma dos contratos ativos e não confirma pagamento.</p>
  </div>;
}
