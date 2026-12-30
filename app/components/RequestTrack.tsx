import { requestProgress, type RequestType } from "../lib/request-look";

/** Barra do andamento: cada trecho é uma etapa, com o nome da atual escrito. */
export default function RequestTrack({ item }: { item: { tipo: RequestType; status: string; operacional_status?: string | null; responsavel_usuario_id?: number | null } }) {
  const { labels, at, done } = requestProgress(item);
  return <span className="rq-track">
    <span aria-hidden="true">{labels.map((label, index) => <i key={label} className={index <= at ? "on" : index === at + 1 && !done ? "now" : ""} />)}</span>
    <small>{labels[at]}{done ? "" : ` · próxima etapa: ${labels[at + 1].toLocaleLowerCase("pt-BR")}`}</small>
  </span>;
}
