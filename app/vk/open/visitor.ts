import type { AppUser } from "../../lib/access";
import type { Visitor } from "./Open";

/** O que as páginas abertas precisam saber de quem já entrou. Nada além disso vai para a tela. */
export const visitorOf = (user: AppUser | null): Visitor =>
  user ? { id: user.id, nome: user.nome, email: user.email, foto: user.foto_perfil || "", dono: user.system_owner === true } : null;
