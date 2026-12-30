"use client";
import { authorizeGoogle } from "../../lib/google-authorization-client";
import { ask } from "../api";
import { Btn, Note } from "../ui";

export type Provider = "LOCAL" | "GOOGLE_DRIVE";
export type StorageData = {
  userId: number; needsOnboarding: boolean; profilePhoto: string; googleAvailable: boolean;
  google: null | { email: string; linked: boolean; connected: boolean; connectedAt: string; scopes: string };
  preference: { provider: Provider; auto_load_recent: number; auto_download_files: number };
  communityStorage: null | { status_migracao: string; migrado_em: string | null; proprietario_nome: string };
  canConfigureCommunity: boolean;
};
export const readStorage = (signal?: AbortSignal) => ask<StorageData>("/api/storage/preferences", { signal, fallback: "Não foi possível carregar seus arquivos." });
export const saveStorage = (body: { provider: Provider; autoLoadRecent: boolean; autoDownloadFiles: boolean }) => ask("/api/storage/preferences", { method: "PATCH", body, fallback: "Não foi possível salvar sua escolha. Tente novamente." });
/** O consentimento só é gravado quando o Google devolve a autorização. */
export const connectDrive = () => authorizeGoogle("/api/auth/google/start?purpose=drive&returnTo=%2Fpainel%3Fview%3Dconta");

/** Primeira escolha: levar os arquivos no Drive ou deixá-los neste aparelho. */
export function DriveChoice({ available, connected, onDone }: { available: boolean; connected: boolean; onDone: () => void }) {
  const save = (provider: Provider) => async () => { await saveStorage({ provider, autoLoadRecent: true, autoDownloadFiles: false }); return onDone; };
  return <>{!available && <Note i="info">A conexão com o Google Drive ainda não foi ativada nesta plataforma.</Note>}
    <Btn c="w" i="link" disabled={!available} run={connected ? save("GOOGLE_DRIVE") : async () => { await connectDrive(); return false; }}>Usar o Google Drive</Btn>
    <Btn c="s w" i="phone" run={save("LOCAL")}>Manter neste aparelho</Btn></>;
}
