import { createHash } from 'node:crypto';

const digest = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
// Exact sqlite_schema rows produced by ensureEventVotingTables after installation.
// A partial pair, modified column, extra index, trigger or other drift still fails.
const pollDigest = '07f1055d983585a01a815de5432d437cfc3ed1524413cde6e587e66591be9df7';
const isPoll = row => ['eventos_enquetes','eventos_enquetes_votos'].includes(row.name);
export function approvedSchema(rows, approved) {
  if (digest(rows) === approved) return true;
  const polls = rows.filter(isPoll);
  return polls.length === 2 && digest(polls) === pollDigest &&
    digest(rows.filter(row => !isPoll(row))) === approved;
}
