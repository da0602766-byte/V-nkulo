"use client";

import { useSyncExternalStore } from "react";
import { getMotionSnapshot, setMotionPreference, subscribeMotion, type MotionPreference } from "../lib/motion-preference";

const serverSnapshot = () => "auto:normal";

function useMotionSetting() {
  const snapshot = useSyncExternalStore(subscribeMotion, getMotionSnapshot, serverSnapshot);
  const [preference, source] = snapshot.split(":");
  return { preference: preference as MotionPreference, source };
}

export default function MotionPreferenceControl() {
  const { preference, source } = useMotionSetting();
  return <label className="vm-motion-setting">
    <span>Animações</span>
    <select aria-label="Intensidade das animações" value={preference} onChange={event => setMotionPreference(event.target.value as MotionPreference)}>
      <option value="auto">Automáticas (do aparelho)</option>
      <option value="full">Intensas</option>
      <option value="reduced">Reduzidas</option>
    </select>
    <small>{preference === "full" ? "Efeitos completos neste navegador." : preference === "reduced" ? "Sem movimentos decorativos." : source === "system" ? "O aparelho prefere movimento reduzido." : source === "economy" ? "O modo econômico reduz os efeitos." : "Acompanha a preferência do aparelho."}</small>
  </label>;
}

export function MotionActivationNotice() {
  const { preference, source } = useMotionSetting();
  if (preference !== "auto" || source === "normal") return null;
  return <div className="vm-motion-notice" role="status">
    <span><strong>Animações reduzidas</strong><small>{source === "system" ? "Preferência de movimento do aparelho." : "Modo econômico de conexão."}</small></span>
    <button type="button" onClick={() => setMotionPreference("full")}>Ativar animações intensas</button>
  </div>;
}
