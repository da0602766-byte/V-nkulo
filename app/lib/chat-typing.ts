// "Digitando" vive só na memória do servidor, por poucos segundos: não vai para
// o banco, não vira histórico e some sozinho quando a pessoa para de escrever.
const TYPING_MS = 6500;
const LIMIT = 2000;
const typing = new Map<string, number>();
const keyOf = (conversationId: number, userId: number) => `${conversationId}:${userId}`;

export function markTyping(conversationId: number, userId: number, now = Date.now()) {
  if (typing.size >= LIMIT) for (const [key, until] of typing) if (until <= now) typing.delete(key);
  if (typing.size < LIMIT) typing.set(keyOf(conversationId, userId), now + TYPING_MS);
}
export const clearTyping = (conversationId: number, userId: number) => { typing.delete(keyOf(conversationId, userId)); };
export function isTyping(conversationId: number, userId: number, now = Date.now()) {
  return (typing.get(keyOf(conversationId, userId)) || 0) > now;
}
