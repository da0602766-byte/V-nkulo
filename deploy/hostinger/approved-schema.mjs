import { createHash } from 'node:crypto';

const digest = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
// Tables the application creates on first use, outside the migrations. Each group
// is the exact set of sqlite_schema rows produced by its installer. A partial group,
// a modified column, an extra index, a trigger or any other drift still fails.
const groups = [
  { // ensureEventVotingTables
    names: ['eventos_enquetes', 'eventos_enquetes_votos'],
    digest: '07f1055d983585a01a815de5432d437cfc3ed1524413cde6e587e66591be9df7',
  },
  { // ensureParkingShop
    names: ['estacionamento_loja_configuracao', 'estacionamento_loja_pedido_ativo', 'estacionamento_loja_pedidos'],
    digest: 'f4558922de3da6d232113b718b2213ce3e0c6289f473b2f53160166ef6ee3d90',
  },
];
export function approvedSchema(rows, approved) {
  if (digest(rows) === approved) return true;
  // A group may already be part of the approved installation, so accept the exact
  // schema with any combination of complete groups set aside, never a partial one.
  const present = groups.filter(group => {
    const found = rows.filter(row => group.names.includes(row.name));
    return found.length === group.names.length && digest(found) === group.digest;
  });
  for (let mask = 1; mask < 1 << present.length; mask += 1) {
    const aside = present.filter((_, index) => mask & (1 << index)).flatMap(group => group.names);
    if (digest(rows.filter(row => !aside.includes(row.name))) === approved) return true;
  }
  return false;
}
