"use client";
import { useEffect, useRef, useState } from "react";
import SafeImage from "../components/SafeImage";
import type { AppIconName } from "../components/AppIcon";
import { prepareImageForUpload } from "../lib/client-image";
import { k } from "./k";
import { say, sayError } from "./say";
import Sheet from "./Sheet";
import { Btn, Item, Note } from "./ui";
import "./vk.css";

export type FeedbackType = "PROBLEMA" | "SUGESTAO" | "MELHORIA" | "DENUNCIA";
export type HelpRequest = { type: FeedbackType | null; entityType: string; entityId: number | null };

const OPTIONS: { type: FeedbackType; t: string; s: string; i: AppIconName }[] = [
  { type: "PROBLEMA", t: "Reportar um problema", s: "Conte o que não funcionou. A foto é opcional", i: "alert" },
  { type: "SUGESTAO", t: "Enviar uma sugestão", s: "Compartilhe uma ideia nova", i: "sprout" },
  { type: "MELHORIA", t: "Propor uma melhoria", s: "Diga o que pode ficar mais fácil", i: "edit" },
];
const GENERAL: [string, string][] = [["ERRO_FUNCIONAL", "Erro em uma função"], ["PROBLEMA_VISUAL", "Problema visual"], ["DESEMPENHO", "Lentidão"], ["ACESSIBILIDADE", "Acessibilidade"], ["SEGURANCA_PRIVACIDADE", "Segurança ou privacidade"], ["NOVA_FUNCIONALIDADE", "Nova função"], ["USABILIDADE", "Facilidade de uso"], ["ORGANIZACAO", "Organização das informações"], ["OUTRO", "Outro"]];
const REPORT: [string, string][] = [["CONTEUDO_OFENSIVO", "Conteúdo ofensivo"], ["ASSEDIO_DISCRIMINACAO", "Assédio ou discriminação"], ["SPAM_FRAUDE", "Spam, golpe ou fraude"], ["INFORMACAO_FALSA", "Informação falsa"], ["DADOS_PESSOAIS", "Expõe dados pessoais"], ["DIREITOS_AUTORAIS", "Direitos autorais"], ["CONTEUDO_IMPROPRIO", "Conteúdo impróprio"], ["OUTRO", "Outro motivo"]];
const PLACE: Record<FeedbackType, string> = { PROBLEMA: "O que você tentou fazer e o que aconteceu?", SUGESTAO: "Como seria essa ideia?", MELHORIA: "O que mudaria e por quê?", DENUNCIA: "Explique o que há de errado nesta publicação" };

/** Ajuda, sugestões e denúncias. A mesma folha atende todas as telas. */
export default function Help({ request, onClose }: { request: HelpRequest; onClose: () => void }) {
  const [type, setType] = useState<FeedbackType | null>(request.type);
  if (!type) return <Sheet t="Ajuda" stepKey="inicio" onClose={onClose}><div className={k("list")}>{OPTIONS.map((item) => <Item key={item.type} i={item.i} ic="v" t={item.t} s={item.s} onClick={() => setType(item.type)} />)}</div></Sheet>;
  return <Form key={type} type={type} request={request} onBack={request.type ? undefined : () => setType(null)} onClose={onClose} />;
}

function Form({ type, request, onBack, onClose }: { type: FeedbackType; request: HelpRequest; onBack?: () => void; onClose: () => void }) {
  const report = type === "DENUNCIA", categories = report ? REPORT : GENERAL;
  const [category, setCategory] = useState(categories[0][0]), [text, setText] = useState(""), [photo, setPhoto] = useState<{ file: File; url: string } | null>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const pick = async (file?: File) => {
    if (!file) return;
    try { const ready = await prepareImageForUpload(file, "feedback-evidence"); setPhoto({ file: ready, url: URL.createObjectURL(ready) }); } catch (error) { sayError(error); }
  };
  const send = async () => {
    const form = new FormData();
    form.set("tipo", type); form.set("categoria", category); form.set("mensagem", text.trim());
    form.set("pagina", `${window.location.pathname}${window.location.search}`.slice(0, 300));
    if (request.entityType) form.set("entidadeTipo", request.entityType);
    if (request.entityId) form.set("entidadeId", String(request.entityId));
    if (photo) form.set("imagem", photo.file);
    const response = await fetch("/api/feedback", { method: "POST", body: form });
    const result = await response.json().catch(() => ({ error: "O servidor não respondeu como esperado." })) as { error?: string };
    if (!response.ok) throw new Error(result.error || "Não foi possível enviar.");
    return () => { onClose(); say({ snd: "env", i: "check", t: report ? "Denúncia enviada" : "Mensagem enviada", s: report ? "Só a administração do Vínkulo vê seu nome" : "Obrigado. A equipe vai analisar" }); };
  };
  return <Sheet t={report ? "Denunciar publicação" : OPTIONS.find((item) => item.type === type)!.t} stepKey={type} onBack={onBack} onClose={onClose} foot={<Btn i="send" c={report ? "bad" : ""} disabled={text.trim().length < 10} run={send}>Enviar</Btn>}>
    <div className={k("lab")} style={{ marginBottom: 8 }}>{report ? "O que há de errado?" : "Sobre o quê?"}</div>
    <div className={k("chips wrapc")} role="radiogroup" aria-label="Categoria">{categories.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={category === id} className={k("chip", category === id && "on")} onClick={() => setCategory(id)}>{label}</button>)}</div>
    <label className={k("field")} style={{ marginTop: 16 }}><span>Conte com detalhes</span><textarea style={{ minHeight: 120 }} maxLength={3000} placeholder={PLACE[type]} value={text} onChange={(event) => setText(event.target.value)} /></label>
    <input ref={input} type="file" hidden accept="image/*" aria-label="Anexar foto opcional" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
    <div className={k("row")} style={{ marginTop: 12, gap: 12 }}>{photo && <SafeImage src={photo.url} alt="Foto anexada" style={{ width: 64, height: 64, borderRadius: 16, objectFit: "cover" }} />}<Btn c="s sml" i="img" onClick={() => input.current?.click()}>{photo ? "Trocar foto" : "Juntar uma foto"}</Btn>{photo && <Btn c="s sml" onClick={() => setPhoto(null)}>Tirar</Btn>}</div>
    <div style={{ marginTop: 14 }}><Note i="lock">{report ? "A pessoa denunciada não vê seu nome. Quem analisa é a administração do Vínkulo." : "Seu nome e a tela em que você está vão junto. A foto fica no seu Google Drive conectado."}</Note></div>
  </Sheet>;
}
