"use client";

import {type FormEvent, type ReactNode, useEffect, useRef, useState} from "react";
import {weeklyDates} from "../lib/ministry-recurrence";
import "./ministry-quick.css";

type Props = {
  open: boolean;
  sections: ReactNode[];
  teams: {nome:string; total:number; funcao:string; encontro:string}[];
  participants: {id:number; name:string; role:string}[];
  fio: string[];
  people: number;
  tasks: number;
  materials: number;
  busy: boolean;
  error: string;
  problem: string;
  start: string;
  end: string;
  count: number;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};
const steps = ["Quando", "Equipe", "Revisão"];
const titles = ["Quando será a escala?", "Quem vai servir?", "Confira antes de salvar"];
const format = (v:string) => new Date(v).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const quantity = (value: number, singular: string, plural: string) => `${value} ${value === 1 ? singular : plural}`;

export default function MinistryScheduleWizard({open,sections,teams,participants,fio,people,tasks,materials,busy,error,problem,start,end,count,onClose,onSubmit}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = useRef(false);
  const pending = useRef(false);
  const [step,setStep] = useState(0);
  const [warning,setWarning] = useState("");
  const [ask,setAsk] = useState<"leave"|"save"|null>(null);
  const [values,setValues] = useState<Record<string,string>>({});
  const dates = weeklyDates(start,end,count);
  const batch = count>1;
  const status = values.status || "PUBLICADA";
  const action = status==="AGENDADA" ? "Agendar publicação" : batch ? "Publicar "+count+" escalas" : "Publicar escala";
  const [draft,setDraft] = useState(false);
  function read() {
    const f=form.current;
    if(!f) return;
    const fields = new FormData(f);
    const select=f.querySelector<HTMLSelectElement>('[name="responsavelUsuarioId"]');
    setValues({titulo:String(fields.get("titulo")||""),local:String(fields.get("local")||""),
      status:String(fields.get("status")||""), publicarEm:String(fields.get("publicarEm")||""),
      lead:select?.value ? select.selectedOptions[0]?.text : "", notes:String(fields.get("observacoes")||"")});
  }
  useEffect(()=>{
    if(!open) return;
    const d=dialog.current!;
    const original=document.body.style.overflow;
    document.body.style.overflow="hidden";
    d.showModal();
    const id=requestAnimationFrame(()=>{read();heading.current?.focus({preventScroll:true})});
    const viewport = window.visualViewport;
    let viewportFrame = 0;
    const fitViewport = () => {
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(() => {
        if (!viewport || viewport.scale !== 1) {
          d.style.removeProperty("--mq-viewport-height");
          d.style.removeProperty("--mq-viewport-bottom");
          return;
        }
        d.style.setProperty("--mq-viewport-height", `${viewport.height}px`);
        const bottom = document.documentElement.clientHeight - viewport.height - viewport.offsetTop;
        d.style.setProperty("--mq-viewport-bottom", `${Math.max(0, bottom)}px`);
        const field = document.activeElement;
        if (!pane.current || !(field instanceof HTMLElement) || !pane.current.contains(field)) return;
        const bounds = field.getBoundingClientRect();
        const paneBounds = pane.current.getBoundingClientRect();
        if (bounds.top < paneBounds.top || bounds.bottom > Math.min(paneBounds.bottom, viewport.offsetTop + viewport.height)) {
          field.scrollIntoView({ block: "nearest" });
        }
      });
    };
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    const guard=(e:BeforeUnloadEvent)=>{if(dirty.current || pending.current)e.preventDefault()};
    window.addEventListener("beforeunload",guard);
    return () => {
      cancelAnimationFrame(id);
      cancelAnimationFrame(viewportFrame);
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      window.removeEventListener("beforeunload", guard);
      d.close();
      document.body.style.overflow = original;
    };
  },[open]);
  useEffect(()=>{
    if(ask) dialog.current?.querySelector<HTMLButtonElement>(".mq-question button")?.focus();
  },[ask]);
  function go(i:number, message=""){
    read();setWarning(message);setStep(i);
    requestAnimationFrame(()=>{pane.current?.scrollTo(0,0);heading.current?.focus({preventScroll:true})});
  }
  function close(){
    if(busy || pending.current)return;
    if(ask) setAsk(null);
    else if(dirty.current || teams.length || people || tasks || materials || start) setAsk("leave");
    else onClose();
  }
  function valid(isDraft:boolean, final:boolean) {
    const f=form.current!;
    const data=new FormData(f);
    if(!String(data.get("titulo")||"").trim()) {go(0,"Informe o título da escala.");return false}
    if(!dates.length){go(0,"Revise o início e o fim. As semanas não podem se sobrepor.");return false}
    if(!final && step===0)return true;
    if(problem){go(1,problem);return false}
    if(final && !isDraft && (!people || !Number(data.get("responsavelUsuarioId")))){go(1,"Escolha quem vai servir e indique o responsável.");return false}
    if(!isDraft && final && data.get("status")==="AGENDADA"){
      const release=Date.parse(String(data.get("publicarEm")));
      if(!(release>Date.now() && release<Date.parse(start))){go(2,"Escolha uma liberação futura, anterior ao primeiro encontro.");return false}
    }
    const invalid=f.querySelector<HTMLElement>("input:invalid,select:invalid,textarea:invalid");
    if(invalid){
      const panel=invalid.closest<HTMLElement>("[data-phase]");
      go(Number(panel?.dataset.phase??0),"Revise o campo indicado.");
      invalid.closest("details")?.setAttribute("open","");
      requestAnimationFrame(()=>invalid.focus());return false;
    }
    return true;
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    if(!submitter || busy || pending.current)return;
    const isDraft=submitter.getAttribute("value")==="RASCUNHO";
    if(!isDraft && step!==2)return;
    read();
    if(!valid(isDraft,true)){setAsk(null);return}
    if(ask!=="save" && (!isDraft || batch)){setDraft(isDraft);setAsk("save");return}
    pending.current=true;setAsk(null);setWarning("");
    try {await onSubmit(event)} finally {pending.current=false}
  }
  const peopleLabel = quantity(people, "integrante", "integrantes");
  const recap = <div className="mq-recap">
    <section>
      <div className="mq-recap-heading"><h4>Encontro</h4><button type="button" onClick={() => go(0)} aria-label="Editar encontro">Editar</button></div>
      <strong>{values.titulo?.trim() || "Nova escala"}</strong>
      {dates.length ? <ul className="mq-recap-dates">{dates.map(date => {
        const from = new Date(date.iniciaEm);
        const to = new Date(date.terminaEm);
        const day = dayFormat.format(from);
        return <li key={date.iniciaEm}>
          {day === dayFormat.format(to) ? <>
            <time dateTime={date.iniciaEm}>{day}</time>
            <span>{timeFormat.formatRange(from, to)}</span>
          </> : <span><time dateTime={date.iniciaEm}>{format(date.iniciaEm)}</time> a <time dateTime={date.terminaEm}>{format(date.terminaEm)}</time></span>}
        </li>;
      })}</ul> : <small>Data e horário a definir</small>}
      <small>{values.local?.trim() || "Local a definir"}</small>
      {values.notes && <p className="mq-recap-note">{values.notes}</p>}
    </section>
    <section>
      <div className="mq-recap-heading"><h4>Equipe</h4>{step > 0 && <button type="button" onClick={() => go(1)} aria-label="Editar equipe">Editar</button>}</div>
      <strong>{peopleLabel}</strong>
      <p className={!values.lead ? "mq-recap-pending" : undefined}>{values.lead ? `Responsável: ${values.lead}` : "Responsável a definir"}</p>
      {teams.length > 0 && <ul className="mq-recap-teams">{teams.map(team => <li key={team.nome}>
        <strong>{team.nome}</strong>
        {(team.funcao || team.encontro) && <small>{[team.funcao, team.encontro].filter(Boolean).join(" · ")}</small>}
      </li>)}</ul>}
      {participants.length > 0 && <ul className="mq-recap-people">{participants.map(person => <li key={person.id}>
        <strong>{person.name}</strong>{person.role && <small>{person.role}</small>}
      </li>)}</ul>}
    </section>
    <section>
      <div className="mq-recap-heading"><h4>Preparação</h4></div>
      <p>{quantity(tasks, "tarefa", "tarefas")} · {quantity(materials, "material", "materiais")}</p>
      {fio.length > 0 && <><strong>Fio do Ministério</strong><ul className="mq-recap-thread">
        {fio.map((title, index) => <li key={`${index}-${title}`}>{title}</li>)}
      </ul></>}
    </section>
  </div>;
  return <dialog className="mq-dialog" aria-labelledby="mq-heading" ref={dialog} onCancel={e=>{e.preventDefault();close()}}>
    <form noValidate ref={form} onSubmit={save} onKeyDown={e=>{if(e.key==="Enter" && e.target instanceof HTMLInputElement)e.preventDefault()}}
      onChange={()=>{dirty.current=true;setWarning("");read()}} onClickCapture={e=>{if((e.target as HTMLElement).closest(".mq-pane button"))dirty.current=true}}>
      <div className="mq-frame" inert={!!ask || busy}>
        <header><div><small>Nova escala</small><h2 id="mq-heading" tabIndex={-1} ref={heading}>{titles[step]}</h2></div>
        <button type="button" onClick={close} aria-label="Fechar criação">×</button></header>
        <nav aria-label="Etapas da escala">{steps.map((s,i)=><button type="button" key={s} disabled={i>step} aria-current={step===i?"step":undefined} onClick={()=>go(i)}>{i<step?"✓ ":""}{s}</button>)}</nav>
        <div className="mq-content">
          <div className="mq-pane" ref={pane}>
            {sections.map((content,i)=><section key={i} data-phase={i} hidden={step!==i}>
              {i===2 && <div className="mq-mobile-review">{recap}</div>}{content}
            </section>)}
          </div>
          <aside aria-label="Resumo da escala"><h3>Resumo</h3>{recap}</aside>
        </div>
        {(warning||error) && <div className="mq-alert" role="alert">
          <strong>{warning ? "Revise a escala" : "Não foi possível salvar a escala"}</strong>
          <p>{warning || error}</p>
        </div>}
        <footer>
          {step===1 && <small aria-live="polite">{peopleLabel} · {values.lead || "Responsável a definir"}</small>}
          <div><button type="button" onClick={()=>step?go(step-1):close()}>{step?"Voltar":"Sair"}</button>
          <button type="submit" name="intent" value="RASCUNHO" aria-label="Salvar rascunho">Rascunho</button>
          {step<2?<button key="go" type="button" className="mq-main" onClick={()=>{if(valid(false,false))go(step+1)}}>{step?"Revisar":"Escolher equipe"}</button>:
          <button key="publish" type="submit" value="publish" className="mq-main">{action}</button>}</div>
        </footer>
      </div>
      {busy && <div className="mq-question" role="status">Salvando escalas…</div>}
      {ask && <div className="mq-question" role="alertdialog" aria-modal="true" aria-labelledby="mq-confirm"><section>
        <h3 id="mq-confirm">{ask==="leave"?"Descartar alterações?":draft?"Salvar "+count+" rascunhos?":action+"?"}</h3>
        <p>{values.titulo}</p>
        {ask==="save" && <><p>{people} integrantes por encontro. {draft?"Sem avisos à equipe.":status==="AGENDADA"?"Liberação prevista para "+format(values.publicarEm):"A equipe poderá consultar as escalas e receber avisos."}</p>
          {dates.map(d=><div key={d.iniciaEm}>{format(d.iniciaEm)}</div>)}
          {batch && <p>As datas são salvas em sequência. Se ocorrer um erro, as anteriores continuarão salvas.</p>}</>}
        <button type="button" onClick={()=>setAsk(null)}>Continuar editando</button>
        {ask==="leave"?<button type="button" onClick={onClose}>Descartar</button>:
        <button type="submit" name="intent" value={draft?"RASCUNHO":"publish"} className="mq-main">Confirmar</button>}
      </section></div>}
    </form>
  </dialog>;
}
