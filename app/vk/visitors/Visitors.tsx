"use client";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { VisitorArea } from "../../lib/visitor-area";
import Notes from "../fio/Notes";
import { first } from "../face";
import { k } from "../k";
import { leave, useParam, visit } from "../nav";
import Page from "../page";
import { say, sayError } from "../say";
import { Btn, Empty, Head, Wait } from "../ui";
import Birthdays from "./Birthdays";
import Care, { careCount } from "./Care";
import Categories from "./Categories";
import ContactSheet from "./Contact";
import type { Pessoa } from "./data";
import VisitorForm from "./Form";
import VisitorList from "./List";
import Lists from "./Lists";
import { MyStorage, Setup } from "./Mine";
import { allows, birthdaysSoon, chooseList, type Change } from "./model";
import { usePersonal } from "./personal";
import Sub from "./Sub";
import VisitorSheet, { ChangeSheet } from "./Record";
import { useShared } from "./shared";
import Sharing from "./Sharing";
import Storage from "./Storage";
const Transfer = lazy(() => import("./Transfer"));

export type Part = "pessoas" | "relacionamento" | "aniversarios" | "categorias" | "anotacoes" | "compartilhar" | "listas" | "planilha" | "armazenamento";
const PARTS: Part[] = ["pessoas", "relacionamento", "aniversarios", "categorias", "anotacoes", "compartilhar", "listas", "planilha", "armazenamento"];
const INSIDE = { section: null, visitante: null, categoria: null, anotacao: null, novo: null } as const;

/** Visitantes: receber bem, não esquecer ninguém e acompanhar até a pessoa se sentir em casa. */
export default function Visitors({ communityId, userId, userName, permissions, area }: { communityId: number; userId: number; userName: string; permissions: string[]; area: VisitorArea }) {
  const list = useParam("lista"), asked = useParam("section") as Part | null, setup = useParam("sheetSetup"), noteId = useParam("anotacao"), opened = useParam("visitante") || "", category = useParam("categoria") || "", create = useParam("novo") === "1";
  const { kind, denied, wantsMine } = chooseList(area, list, asked);
  const [form, setForm] = useState<{ person: Pessoa | null; step: number } | null>(null), [contact, setContact] = useState<Pessoa | null>(null), [change, setChange] = useState<{ people: Pessoa[]; action: Change } | null>(null);
  const shared = useShared(permissions, area.listName, kind === "shared" && area.shared), mine = usePersonal(userId, communityId, userName, kind === "personal" && area.personal, Boolean(form || contact || change));
  const store = kind === "personal" ? mine.store : shared, { can, ready } = store;
  // O acesso pode mudar com um formulário aberto: ele fecha e não volta sozinho.
  if (form && !(ready && (form.person ? can.edit : can.create))) setForm(null);
  if (contact && !(ready && can.contact)) setContact(null);
  if (change && !(ready && allows(can, change.action))) setChange(null);
  const part: Part = setup ? "planilha" : noteId && can.notes ? "anotacoes" : asked && PARTS.includes(asked) ? asked : "pessoas";
  const person = store.people.find((item) => item.id === opened) || null;
  const open = useCallback((target: Pessoa) => visit({ visitante: target.id }, "none"), []), close = useCallback(() => leave({ visitante: null }), []), drop = useCallback(() => visit({ visitante: null }, "none", true), []);
  const go = (next: Part) => visit({ ...INSIDE, section: next === "pessoas" ? null : next }), back = () => leave({ ...INSIDE });

  // "Novo visitante" chega pelo botão Criar, por um atalho ou por um endereço antigo.
  const latest = useRef({ ready, create: can.create });
  useEffect(() => { latest.current = { ready, create: can.create }; });
  useEffect(() => {
    const start = (event: Event) => { if (!latest.current.ready) return; event.preventDefault(); if (latest.current.create) setForm({ person: null, step: 0 }); else say({ i: "lock", t: "Seu acesso é só de consulta" }); };
    window.addEventListener("vinkulo:new-visitor", start);
    return () => window.removeEventListener("vinkulo:new-visitor", start);
  }, []);
  useEffect(() => { if (!create || !ready) return; const timer = window.setTimeout(() => { visit({ novo: null }, "none", true); if (can.create) setForm({ person: null, step: 0 }); }, 0); return () => window.clearTimeout(timer); }, [create, ready, can.create]);
  // Um link para uma ficha que saiu da lista avisa em vez de ficar parado.
  const missing = Boolean(opened) && ready && !person;
  useEffect(() => { if (!missing) return; const timer = window.setTimeout(() => { drop(); sayError(new Error("Esta ficha não está mais na lista.")); }, 400); return () => window.clearTimeout(timer); }, [missing, drop]);
  // A resposta do Google volta no endereço; a lista da comunidade cuida da dela em cada tela.
  useEffect(() => {
    if (kind !== "personal") return;
    const address = new URL(window.location.href), refused = address.searchParams.get("googleErro"), connected = address.searchParams.get("google") === "connected";
    if (!refused && !connected) return;
    address.searchParams.delete("google"); address.searchParams.delete("googleErro"); window.history.replaceState(window.history.state, "", address);
    if (refused) sayError(new Error(refused)); else say({ i: "check", t: "Conta Google conectada", s: "Agora escolha “Usar meu Drive”" });
  }, [kind]);

  const urgent = useMemo(() => careCount(store), [store]), soon = useMemo(() => birthdaysSoon(store.people).length, [store.people]);
  const parts = ([
    { id: "relacionamento", t: "Cuidado", s: urgent ? "Retornos para hoje" : "Quem precisa de uma palavra", i: "bell", n: urgent },
    { id: "aniversarios", t: "Aniversários", s: soon ? `${soon} nos próximos dias` : "Mensagens prontas para enviar", i: "star" },
    can.notes && { id: "anotacoes", t: "Post-its", s: "Só você vê", i: "note" },
    kind === "shared" && { id: "categorias", t: "Categorias", s: "Grupos e quem cuida", i: "flag" },
    area.shared && { id: "compartilhar", t: "Compartilhar lista", s: "Quem mais pode ver", i: "share" },
    { id: "listas", t: "Trocar de lista", s: "A sua e as que você recebeu", i: "list" },
    kind === "shared" && { id: "planilha", t: "Importar e exportar", s: "Excel, CSV e Google Planilhas", i: "dl" },
    { id: "armazenamento", t: "Onde as fichas ficam", s: kind === "personal" ? "Aparelho ou Drive, e backup" : shared.drive === "REVIEW" ? "Falta concluir a mudança" : "Drive e backup", i: "lock" },
  ] as (Parameters<typeof VisitorList>[0]["parts"][number] | false)[]).filter((item): item is Parameters<typeof VisitorList>[0]["parts"][number] => Boolean(item));
  const edit = (target: Pessoa, step = 0) => setForm({ person: target, step });

  if (denied && part !== "listas") return <Page title="Visitantes"><Empty i="lock" t={wantsMine ? "Lista pessoal indisponível nesta comunidade" : "Você não tem acesso a esta lista"} s={wantsMine ? "Escolha uma das listas que você pode abrir." : "O compartilhamento pode ter acabado. Fale com quem responde pelos visitantes."}><Btn c="s sml" onClick={() => go("listas")}>Ver listas disponíveis</Btn></Empty></Page>;
  if (kind === "personal" && !mine.doc && part !== "listas") return <Setup mine={mine} onLists={() => go("listas")} />;
  const lost = part !== "pessoas" && part !== "listas" && part !== "compartilhar" && part !== "armazenamento" && !ready;
  const screen = part === "listas" ? <Lists communityId={communityId} name={area.listName} shared={area.shared} personal={area.personal} at={kind} onBack={back} onShared={() => visit({ ...INSIDE, lista: "compartilhada" }, "fade")} onPersonal={() => visit({ ...INSIDE, lista: "pessoal" }, "fade")} />
    : part === "compartilhar" && kind === "shared" ? <Sharing onBack={back} onList={() => go("pessoas")} onStorage={() => go("armazenamento")} />
      : part === "compartilhar" ? null
        : part === "armazenamento" ? kind === "personal" ? <MyStorage mine={mine} onBack={back} /> : <Storage onBack={back} onShare={() => go("compartilhar")} onState={(state) => { shared.setDrive(state); void shared.reload(); }} />
          : lost ? <Page title="Visitantes" back={back}>{store.error ? <Empty i="alert" t="A lista não abriu" s={store.error}><Btn c="s sml" run={store.reload}>Tentar de novo</Btn></Empty> : <Wait label="Abrindo a lista" rows={6} />}</Page>
            : part === "relacionamento" ? <Care store={store} onBack={back} onOpen={open} onContact={setContact} onNote={(id) => visit({ ...INSIDE, section: "anotacoes", anotacao: id })} />
              : part === "aniversarios" ? <Birthdays store={store} onBack={back} onOpen={open} />
                : part === "categorias" && kind === "shared" ? <Categories store={store} onBack={back} onPick={(name) => visit({ ...INSIDE, categoria: name })} />
                  : part === "anotacoes" && can.notes ? <Sub title="Post-its" back={back}><Head t="Seus post-its" s="Lembretes de cuidado que só você vê." /><Notes full openSignal={0} /></Sub>
                    : part === "planilha" && kind === "shared" ? <Suspense fallback={<Wait label="Abrindo" rows={4} />}><Transfer store={store} drive={shared.drive} onBack={back} /></Suspense>
                      : <VisitorList store={store} category={category} parts={parts} canSwitch={area.shared && area.personal} onPart={go} onOpen={open} onNew={() => setForm({ person: null, step: 0 })} onEdit={edit} onContact={setContact} onChange={(people, action) => setChange({ people, action })} />;
  return <>{screen}
    {mine.moved && kind === "personal" && <div className={k("vmoved")} role="status"><span>Sua lista mudou em outro aparelho.</span><button type="button" className={k("link")} onClick={() => void store.reload()}>Atualizar</button></div>}
    {person && !form && !contact && !change && <VisitorSheet key={person.id} store={store} person={person} onClose={close} onEdit={(step) => edit(person, step)} onContact={() => setContact(person)} onChange={(action) => setChange({ people: [person], action })} />}
    {form && <VisitorForm key={form.person?.id || "novo"} store={store} person={form.person} step={form.step} onClose={() => setForm(null)} onDone={(id) => { const fresh = !form.person; setForm(null); if (fresh) visit({ visitante: id }, "none"); }} />}
    {contact && <ContactSheet key={contact.id} store={store} person={contact} onClose={() => setContact(null)} onDone={() => setContact(null)} />}
    {change && <ChangeSheet store={store} people={change.people} action={change.action} onClose={() => setChange(null)} onDone={() => { const gone = change.action !== "reativar"; setChange(null); if (opened && gone) drop(); }} />}
    <span className={k("vh")} role="status">{person ? `Ficha de ${first(person.nome)} aberta` : ""}</span></>;
}
