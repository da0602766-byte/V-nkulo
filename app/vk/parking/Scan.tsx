"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { k } from "../k";
import { buzz } from "../nav";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic } from "../ui";
import { normalizeCode, vehicleName } from "./model";
import type { Gate } from "./store";

type Camera = "" | "on" | "denied" | "none";
/** Câmera ligada só enquanto procura; cada quadro é lido no próprio aparelho. */
function useCamera(video: RefObject<HTMLVideoElement | null>, active: boolean, onRead: (text: string) => void) {
  const found = useRef(onRead), [state, setState] = useState<Camera>(""), [turn, setTurn] = useState(0);
  useEffect(() => { found.current = onRead; });
  useEffect(() => {
    if (!active) return;
    let live = true, timer = 0, stream: MediaStream | null = null;
    const stop = () => { live = false; window.clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { setState("none"); return; }
      try {
        // A permissão é pedida antes de carregar o leitor, ainda ligada ao toque da pessoa.
        const asking = navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        const [media, { default: decode }] = await Promise.all([asking, import("jsqr")]);
        const screen = video.current;
        if (!live || !screen) { media.getTracks().forEach((track) => track.stop()); return; }
        stream = media; screen.srcObject = media; await screen.play(); setState("on");
        const board = document.createElement("canvas"), pen = board.getContext("2d", { willReadFrequently: true })!;
        const read = () => {
          if (!live) return;
          if (screen.readyState > 1 && screen.videoWidth) {
            const scale = Math.min(1, 720 / Math.max(screen.videoWidth, screen.videoHeight)), w = board.width = Math.round(screen.videoWidth * scale), h = board.height = Math.round(screen.videoHeight * scale);
            pen.drawImage(screen, 0, 0, w, h);
            const code = decode(pen.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
            if (code?.data) { stop(); setState(""); found.current(code.data); return; }
          }
          timer = window.setTimeout(read, 90);
        };
        read();
      } catch (error) { stream?.getTracks().forEach((track) => track.stop()); if (live) setState(["NotAllowedError", "SecurityError"].includes((error as Error).name) ? "denied" : "none"); }
    }
    const first = window.setTimeout(() => void start(), 0);
    return () => { window.clearTimeout(first); stop(); };
  }, [active, turn, video]);
  return { state, again: () => { setState(""); setTurn((value) => value + 1); } };
}

type Result = { ok: true; name: string; car: string; space: string } | { ok: false; text: string };
export default function Scan({ gate, onClose }: { gate: Gate; onClose: () => void }) {
  const [result, setResult] = useState<Result | null>(null), [typed, setTyped] = useState(""), [checking, setChecking] = useState(false);
  async function check(text: string) {
    const codigo = normalizeCode(text);
    if (!codigo) { snd("erro"); setResult({ ok: false, text: "Este código não é de uma reserva do Vínkulo." }); return; }
    setChecking(true);
    try {
      const item = await gate.checkin({ codigo });
      snd("vaga"); buzz([10, 50, 30]);
      setResult({ ok: true, name: item.nomeCompleto, car: vehicleName({ modelo: item.modeloVeiculo, cor: item.corVeiculo, tipo: item.tipoVeiculo }), space: item.vaga });
    } catch (error) { snd("erro"); buzz([40, 60, 40]); setResult({ ok: false, text: (error as Error).message }); }
    finally { setChecking(false); setTyped(""); }
  }
  const video = useRef<HTMLVideoElement>(null), camera = useCamera(video, !result && !checking, (text) => void check(text)), ready = Boolean(normalizeCode(typed));
  const next = () => { setResult(null); camera.again(); };
  return <Sheet full t="Ler QR Code" onClose={onClose} busy={checking} stepKey={result ? "fim" : "ler"} step={result ? 2 : 1}
    foot={result ? <Btn c="k" i="qr" onClick={next}>{result.ok ? "Ler próximo" : "Tentar de novo"}</Btn> : <Btn c="s" disabled={!ready || checking} onClick={() => void check(typed)}>{checking ? "Conferindo…" : "Conferir código"}</Btn>}>
    {result ? <div style={{ textAlign: "center" }} role="status"><div className={k("seal", !result.ok && "ruim")}><i className={k("rg")} /><i className={k("rg")} /><Ic n={result.ok ? "check" : "x"} s={44} /></div>
      <h1>{result.ok ? "Acesso liberado" : "Acesso não liberado"}</h1><p className={k("mute")} style={{ marginTop: 8 }}>{result.ok ? `${result.name} · ${result.car}` : result.text}</p>
      {result.ok && <b className={k("d")} style={{ fontSize: result.space.length > 5 ? 40 : 64, display: "block", marginTop: 14 }}>{result.space}</b>}</div>
      : <><div className={k("cam")}><video ref={video} muted playsInline aria-label="Imagem da câmera" hidden={camera.state !== "on"} />
        {camera.state === "denied" || camera.state === "none" ? <div className={k("camn")}><Ic n="cam" s={30} /><p>{camera.state === "denied" ? "A câmera está bloqueada. Libere a câmera nas permissões do site ou do aplicativo." : "Este aparelho não abriu a câmera. Digite o código abaixo."}</p><Btn c="s sml" onClick={camera.again}>Tentar de novo</Btn></div>
          : <><div className={k("fr")} />{!checking && <div className={k("ln")} />}</>}</div>
        <p className={k("mute")} style={{ textAlign: "center", margin: "16px 0" }} role="status">{checking ? "Conferindo a reserva…" : "Aponte para o código do motorista."}</p>
        <label className={k("field")}><span>Ou digite o código</span><input value={typed} placeholder="VK-" maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(event) => { const text = event.target.value.toUpperCase(); setTyped(/^[A-F0-9]{8,}/.test(text) ? `VK-${text}` : text.replace(/\s+/g, "")); }} onKeyDown={(event) => { if (event.key === "Enter" && ready) void check(typed); }} /></label></>}
  </Sheet>;
}
