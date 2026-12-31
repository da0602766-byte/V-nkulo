"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { dropCopies } from "../lib/navigation-copy";

/** Fora da comunidade não existe cópia dela: vale para o botão Sair e para sessão vencida. */
export default function NavigationCopyKeeper() {
  const path = usePathname();
  useEffect(() => { if (["/login", "/sem-comunidade", "/acesso-negado"].includes(path || "")) void dropCopies(); }, [path]);
  useEffect(() => {
    const leaving = (event: Event) => { const form = event.target; if (form instanceof HTMLFormElement && new URL(form.action, location.origin).pathname === "/api/auth/logout") void dropCopies(); };
    document.addEventListener("submit", leaving, true);
    return () => document.removeEventListener("submit", leaving, true);
  }, []);
  return null;
}
