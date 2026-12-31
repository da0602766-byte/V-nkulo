"use client";
import { useState, type ReactNode } from "react";
import SafeImage from "../components/SafeImage";
import { k } from "./k";

/** Foto com plano B: se ela não abrir, aparece o que a tela já teria sem foto. */
export default function Pic({ src, children, full, lazy }: { src: string; children: ReactNode; /** Ocupa a capa inteira. */ full?: boolean; lazy?: boolean }) {
  const [missing, setMissing] = useState("");
  return src && missing !== src ? <SafeImage className={full ? k("cimg") : undefined} src={src} alt="" loading={lazy ? "lazy" : undefined} onMissing={() => setMissing(src)} /> : <>{children}</>;
}
