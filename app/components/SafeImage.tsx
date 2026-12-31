"use client";
import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { imagePlaceholder, reportMediaFailure } from "../lib/media-feedback";
import { localPhoto } from "../lib/google-photo";
import { readLocalMedia } from "../lib/local-media";

type Props = ImgHTMLAttributes<HTMLImageElement> & { fallbackName?: string; fallbackKind?: "avatar" | "image"; /** Chamado quando a imagem não abre, inclusive antes de a tela ficar interativa. */ onMissing?: () => void };

/** Keeps existing image geometry and retries automatically when the source changes. */
export default function SafeImage({ src, ...rest }: Props) {
  const props: Props = { ...rest, src: typeof src === "string" ? localPhoto(src) : src };
  if (typeof props.src === "string" && props.src.startsWith("/local-media/")) return <LocalImage key={props.src} {...props} />;
  return <ImageWithFallback key={`${props.src}:${props.srcSet}`} {...props} />;
}

function LocalImage(props: Props) {
  const [source, setSource] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    void readLocalMedia(String(props.src)).then(record => {
      if (!active) return;
      objectUrl = URL.createObjectURL(record.blob);
      setSource(objectUrl);
    }).catch(() => { if (active) setSource(imagePlaceholder(props.fallbackName, props.fallbackKind)); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [props.src, props.fallbackName, props.fallbackKind]);
  return <ImageWithFallback key={source} {...props} src={source || imagePlaceholder(props.fallbackName, props.fallbackKind)} srcSet={undefined} />;
}

function ImageWithFallback({ src, srcSet, alt = "", fallbackName, fallbackKind = "image", onMissing, onError, onLoad, style, ...props }: Props) {
  const [failed, setFailed] = useState(!src);
  const [loaded, setLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null), missing = useRef(onMissing);
  useEffect(() => { missing.current = onMissing; });
  useEffect(() => {
    // Cached images may finish (or fail) before React attaches its event handlers.
    const frame = requestAnimationFrame(() => {
      const image = imageRef.current;
      if (!image?.complete) return;
      if (image.naturalWidth > 0) setLoaded(true);
      else if (src) {
        setFailed(true);
        missing.current?.();
        void reportMediaFailure(image.currentSrc || String(src), window.location.origin);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} ref={imageRef} alt={alt} src={failed ? imagePlaceholder(fallbackName, fallbackKind) : src}
      srcSet={failed ? undefined : srcSet}
      data-image-fallback={failed || undefined}
      style={{ ...style, backgroundColor: failed ? "#eee8f6" : style?.backgroundColor, opacity: loaded ? style?.opacity : 0 }}
      onLoad={event => { setLoaded(true); if (!failed) onLoad?.(event); }}
      onError={event => {
        // Hide synchronously, before React commits, so the browser error icon never paints.
        event.currentTarget.style.opacity = "0";
        if (failed) return;
        setLoaded(false);
        setFailed(true);
        void reportMediaFailure(event.currentTarget.currentSrc || String(src || ""), window.location.origin);
        onMissing?.();
        onError?.(event);
      }} />
  );
}
