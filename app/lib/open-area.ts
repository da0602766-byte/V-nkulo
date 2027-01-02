// Atalho entre telas do painel: quem convida (mural, Fio) não precisa conhecer
// quem navega. O painel confere se a área existe e se a pessoa pode abri-la.
export const OPEN_AREA_EVENT = "vinkulo:open-area";
export type OpenAreaDetail = { view: string; event?: string };
export function openArea(view: string, event?: string) {
  window.dispatchEvent(new CustomEvent<OpenAreaDetail>(OPEN_AREA_EVENT, { detail: { view, event } }));
}

// Ações que a tela de destino confirma com preventDefault(). Numa conexão lenta
// ela ainda está carregando quando o pedido sai, então o pedido insiste.
export const CONFIRMED_ACTIONS = [
  "vinkulo:new-schedule", "vinkulo:new-event", "vinkulo:new-request",
  "vinkulo:new-visit-request", "vinkulo:new-thread-entry", "vinkulo:new-publication",
  "vinkulo:new-note", "vinkulo:new-cell-report", "vinkulo:new-cell", "vinkulo:new-chat", "vinkulo:parking-action", "vinkulo:outside-calendar",
];
let pending = 0;
export function cancelAction() { window.clearTimeout(pending); }
export function startAction(event: string, wait = 220) {
  cancelAction();
  let left = CONFIRMED_ACTIONS.includes(event) ? 50 : 1;
  const attempt = () => {
    const answered = !window.dispatchEvent(new CustomEvent(event, { cancelable: true }));
    left -= 1;
    if (!answered && left > 0) pending = window.setTimeout(attempt, 200);
  };
  pending = window.setTimeout(attempt, wait);
}
