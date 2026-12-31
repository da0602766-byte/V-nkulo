"use client";
import { useEffect, useState, type CSSProperties } from "react";
import FileSaveActions from "../../components/FileSaveActions";
import FeedImageLightbox from "../../components/feed/FeedImageLightbox";
import SafeImage from "../../components/SafeImage";
import { k } from "../k";
import Sheet from "../Sheet";
import { Btn, Ic } from "../ui";

/** Com economia de dados ou rede lenta, a imagem espera a pessoa pedir. */
function useDataSaver() {
  const [state, setState] = useState<"" | "on" | "off">("");
  useEffect(() => {
    const sync = () => { const { dataSaver, network } = document.documentElement.dataset; setState(dataSaver === "true" || network === "slow" ? "on" : "off"); };
    sync();
    window.addEventListener("vinkulo:network-mode", sync);
    return () => window.removeEventListener("vinkulo:network-mode", sync);
  }, []);
  return state;
}

/** Proporção da foto no mural: a imagem aparece inteira, sem cortar as bordas. */
export const shape = ({ w, h }: { w?: number; h?: number }) => w && h ? { "--r": Math.min(3, Math.max(.5, w / h)) } as CSSProperties : undefined;

/** Foto da publicação: toque amplia. As opções abrem pelo menu da publicação. */
export default function Photo({ src, thumbnail, alt, width, height, optionsOpen, onCloseOptions }: { src: string; thumbnail?: string; alt: string; width?: number; height?: number; optionsOpen: boolean; onCloseOptions: () => void }) {
  const saver = useDataSaver();
  const [asked, setAsked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [large, setLarge] = useState(false);
  // Publicações antigas não guardaram o tamanho: ele vem da própria imagem.
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const visible = asked || saver === "off";
  const show = () => { setFailed(false); setAsked(true); };
  return <>
    <div className={k("pic")} style={shape(width && height ? { w: width, h: height } : natural || {})}>{failed ? <button type="button" className={k("fot vaz")} onClick={show}><Ic n="alert" s={24} /><span>A imagem não abriu. Tentar de novo</span></button>
      : visible ? <button type="button" className={k("fot")} onClick={() => setLarge(true)} aria-label={`Ampliar imagem: ${alt || "publicação"}`}>
        <SafeImage src={saver === "on" && thumbnail ? thumbnail : src} srcSet={saver === "off" && thumbnail && thumbnail !== src ? `${thumbnail} 480w, ${src} 1280w` : undefined} sizes="(max-width: 680px) 100vw, 720px"
          alt={alt || "Imagem da publicação"} width={width || 1280} height={height || 720} loading="lazy" decoding="async" onError={() => setFailed(true)}
          onLoad={(event) => { const { naturalWidth: w, naturalHeight: h } = event.currentTarget; if (w && h) setNatural({ w, h }); }} /></button>
        : saver === "on" ? <button type="button" className={k("fot vaz")} onClick={show}><Ic n="img" s={24} /><span>Ver imagem</span></button> : <span className={k("fot")} role="status" aria-label="Preparando imagem" />}</div>
    {optionsOpen && <Sheet t="Imagem" onClose={onCloseOptions} foot={<Btn i="cheia" onClick={() => { onCloseOptions(); show(); setLarge(true); }}>Ampliar</Btn>}>
      <div className="vk-old vk-salvar"><FileSaveActions source={src} name="imagem-da-publicacao" imageToolbar inlineFeedback /></div></Sheet>}
    {large && <FeedImageLightbox src={src} alt={alt} onClose={() => setLarge(false)} />}
  </>;
}
