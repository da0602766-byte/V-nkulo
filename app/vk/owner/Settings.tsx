"use client";
import { type ComponentType, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { AppIconName } from "../../components/AppIcon";
import { ANDROID_OFFLINE_AVAILABLE } from "../../lib/android-offline-availability";
import type { PilotFeatureState } from "../../lib/pilot-data";
import { k } from "../k";
import { Block, Empty, Head, Item, Tag, Wait } from "../ui";
import type { Go } from "./model";
import YouTubeKey from "./YouTubeKey";

const loading = () => <Wait label="Abrindo" rows={5} />;
const Branding = dynamic(() => import("../../components/PlatformBrandingWorkspace"), { loading }), Portal = dynamic(() => import("../../components/LoginCustomizationWorkspace"), { loading }), Form = dynamic(() => import("../../components/CommunityCreationConfigWorkspace"), { loading });
const Look = dynamic(() => import("../../components/OwnerAppearanceWorkspace"), { loading }), Editorial = dynamic(() => import("../../components/EditorialAutomationWorkspace"), { loading }), Lab = dynamic(() => import("../../components/LabStudio"), { loading }), Network = dynamic(() => import("../../components/NetworkFeatureControl"), { loading });
const Android = dynamic(() => import("../../components/AndroidOfflineControl"), { loading }), Links = dynamic(() => import("../../components/OwnerIntegrationsWorkspace"), { loading }), Sync = dynamic(() => import("../../components/OwnerPublicationWorkspace"), { loading }), Reset = dynamic(() => import("../../components/OwnerResetWorkspace"), { loading });
const Lifecycle = dynamic(() => import("../../components/CommunityLifecycleWorkspace"), { loading });
type Part = { id: string; t: string; s: string; i: AppIconName; g: string; tag?: [string, string]; bad?: boolean; view: ReactNode };
const plain = (View: ComponentType) => <View />;

/** Telas de configuração, uma por assunto, com a mesma moldura do resto. */
export default function Settings({ sub, go, features, communityId, onChanged }: { sub: string; go: Go; features: PilotFeatureState; communityId: number; onChanged: () => void }) {
  const flag = (on: boolean): [string, string] => on ? ["Ligado", "ok"] : ["Desligado", ""];
  const parts: Part[] = [
    { id: "marca", t: "Marca do Vínkulo", s: "Nome, logotipo e contatos", i: "img", g: "Site e entrada", view: plain(Branding) },
    { id: "portal", t: "Tela de entrada", s: "Textos, cores e cadastro", i: "door", g: "Site e entrada", view: plain(Portal) },
    { id: "ficha", t: "Ficha de nova comunidade", s: "O que se pergunta a quem pede", i: "note", g: "Site e entrada", view: plain(Form) },
    { id: "aparencia", t: "Aparência geral", s: "Cores e estilo da plataforma", i: "cor", g: "Site e entrada", view: plain(Look) },
    { id: "editorial", t: "Publicações com IA", s: "Conteúdo automático das comunidades", i: "book", g: "Recursos", tag: flag(features.aiEditorialEnabled), view: plain(Editorial) },
    { id: "abas", t: "Criador de abas", s: "Áreas novas para as comunidades", i: "cubo", g: "Recursos", view: plain(Lab) },
    { id: "redes", t: "Redes de igrejas", s: "Sede e afiliadas", i: "share", g: "Recursos", tag: flag(features.networkModuleEnabled), view: plain(Network) },
    ...(ANDROID_OFFLINE_AVAILABLE ? [{ id: "android", t: "Aplicativo Android", s: "Uso sem internet", i: "phone", g: "Recursos", view: plain(Android) } as Part] : []),
    { id: "integracoes", t: "Integrações", s: "YouTube, notificações e serviços ligados", i: "link", g: "Conexões", view: <><YouTubeKey /><div style={{ height: 16 }} /><Old><Links /></Old></> },
    { id: "sincronizacao", t: "Cópia e sincronização", s: "Banco de dados de reserva", i: "cloud", g: "Conexões", view: plain(Sync) },
    { id: "encerramentos", t: "Encerrar ou reativar comunidade", s: "Pedidos que precisam de análise", i: "shield", g: "Cuidado", view: communityId ? <Lifecycle mode="support" currentCommunityId={communityId} /> : <Empty i="shield" t="Nenhuma comunidade aberta" s="Abra uma comunidade antes de analisar encerramentos." /> },
    { id: "reiniciar", t: "Reiniciar a plataforma", s: "Apaga as comunidades. Pede senha e confirmação.", i: "trash", g: "Cuidado", bad: true, view: <Reset onReset={onChanged} /> },
  ];
  const open = parts.find((part) => part.id === sub);
  if (open) return <><Head t={open.t} s={open.s} />{open.id === "integracoes" ? open.view : <Old>{open.view}</Old>}</>;
  return <><Head t="Ajustes" s="Aparência, recursos e conexões da plataforma." /><div className={k("oaj")}>{[...new Set(parts.map((part) => part.g))].map((group) => <Block key={group} t={group}><div className={k("list")}>{parts.filter((part) => part.g === group).map((part) => <Item key={part.id} i={part.i} ic={part.bad ? "bad" : ""} t={part.t} s={part.s} onClick={() => go("ajustes", part.id)} end={part.tag ? <Tag c={part.tag[1]}>{part.tag[0]}</Tag> : undefined} />)}</div></Block>)}</div></>;
}
export const isSetting = (sub: string) => ["marca", "portal", "ficha", "aparencia", "editorial", "abas", "redes", "android", "integracoes", "sincronizacao", "encerramentos", "reiniciar"].includes(sub);
/** Ferramentas que já existiam, com as cores e os tamanhos da nova moldura. */
function Old({ children }: { children: ReactNode }) {
  return <div className="vk-old owner-area owner-area-v3 owner-console" data-ui-version="owner-console"><div className="owner-workspace oc-content">{children}</div></div>;
}
