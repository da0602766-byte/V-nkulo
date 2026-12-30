"use client";
import SafeImage from "./SafeImage";
import { initials, personLevel } from "../lib/people-look";
import "./hierarchy.css";
import "./people.css";

/** Foto com o anel do metal do nível. Membro não tem anel. */
export default function PersonAvatar({ person, size = 48 }: {
  person: { nome: string; foto_perfil?: string | null; titulo_oficial: string; papel: string }; size?: number;
}) {
  const level = personLevel(person);
  return <span className="pp-av" data-h={level || undefined} style={{ width: size, height: size, padding: level ? Math.max(2.5, size * .055) : 0 }} aria-hidden="true">
    <span>{person.foto_perfil ? <SafeImage loading="lazy" fallbackName={person.nome} fallbackKind="avatar" src={person.foto_perfil} alt="" /> : initials(person.nome)}</span>
  </span>;
}
