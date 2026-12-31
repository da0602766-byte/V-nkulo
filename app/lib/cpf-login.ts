import { getD1 } from '../../db';
import { attachSessionCookie, createFirstAccessToken, createSession, isSystemOwnerAccount, verifyPassword } from './local-auth';
import { normalizeCpf } from './cpf';
import { privateHash, rateLimit, auditAccess } from './access-security';
import { safeRelativeReturnPath } from './safe-return-path';
import { loginPlace } from './login-place';
import { maskEmail, pendingConfirmation, sendConfirmation } from './email-confirmation';
import { AuthLinkError, linkAuthAfterVerifiedLogin } from './supabase-auth-link';

export async function loginWithCpf(request: Request, owner: boolean) {
  const form = /application\/x-www-form-urlencoded|multipart\/form-data/.test(request.headers.get('content-type') || '');
  const payload = await (form ? request.formData().then(x => Object.fromEntries(x.entries())) : request.json()).catch(() => null);
  const fail = (status = 401, message = 'CPF ou senha inválidos. Tente novamente ou recupere seu acesso.') => form
    ? new Response(null, {status:303, headers:{Location: new URL(`${owner ? '/proprietario/acesso' : '/login'}?erro=${encodeURIComponent(message)}`,request.url).toString()}})
    : Response.json({error:message},{status});
  const cpf = normalizeCpf(payload?.cpf);
  const senha = String(payload?.senha || '');
  if (!await rateLimit(request, 'login', cpf || 'invalid', 8)) return fail(429,'Muitas tentativas. Aguarde 15 minutos e tente novamente.');
  if (!cpf || !senha || senha.length > 256) return fail();
  const db = getD1();
  const user = await db.prepare(`SELECT u.id,u.nome,u.perfil,u.email,u.criado_em,u.ativo,u.senha_hash,u.senha_salt,u.bloqueado_ate,
    EXISTS(SELECT 1 FROM redefinicoes_senha r WHERE r.usuario_id=u.id AND r.usado=0 AND r.token_hash LIKE 'first:%') AS primeiro
    FROM identidades_cpf i JOIN usuarios u ON u.id=i.usuario_id WHERE i.cpf_hash=? LIMIT 1`)
    .bind(await privateHash('cpf',cpf)).first<{id:number;nome:string;perfil:string;email:string;criado_em:string;ativo:number;senha_hash:string|null;senha_salt:string|null;bloqueado_ate:string|null;primeiro:number}>();
  const valid = await verifyPassword(senha, user?.senha_salt || '0'.repeat(32), user?.senha_hash || '0'.repeat(64));
  if (!user?.ativo || !valid || (user.bloqueado_ate && Date.parse(user.bloqueado_ate)>Date.now()) || (owner && !isSystemOwnerAccount(user))) {
    await auditAccess(owner ? 'LOGIN_PROPRIETARIO' : 'LOGIN_CPF', null, {}, null, 'NEGADO');
    return fail();
  }
  const pending = await pendingConfirmation(db, user.id);
  if (pending) {
    const state = await sendConfirmation(user.id), email = maskEmail(user.email);
    await auditAccess('LOGIN_CPF', user.id, {motivo:'EMAIL_PENDENTE'}, null, 'NEGADO');
    const message = state === 'failed' ? 'Falta confirmar seu e-mail, mas o envio falhou agora. Tente de novo em alguns minutos.'
      : `Falta confirmar seu e-mail. Abra o link que enviamos para ${email}.`;
    return form ? fail(403, message) : Response.json({error:message,confirmar:{email,trocar:pending.trocar===true,enviado:state!=='failed'}},{status:403,headers:{'Cache-Control':'no-store'}});
  }
  await db.prepare('UPDATE usuarios SET tentativas_login=0,bloqueado_ate=NULL WHERE id=?').bind(user.id).run();
  let redirect = owner ? '/proprietario' : safeRelativeReturnPath(payload.returnTo, '/painel');
  if (user.primeiro) {
    const first = await createFirstAccessToken(user.id);
    redirect = `/primeiro-acesso?token=${encodeURIComponent(first.token)}&login=${encodeURIComponent(user.email)}`;
    return form ? new Response(null,{status:303,headers:{Location:new URL(redirect,request.url).toString()}}) : Response.json({ok:true,redirect});
  }
  const session = await createSession(user.id, owner ? 'owner' : 'member');
  try {
    const outcome = await linkAuthAfterVerifiedLogin(user.id, user.email, senha);
    if (outcome !== 'SKIPPED') await auditAccess('SUPABASE_AUTH_LINK', user.id, { outcome });
  } catch (error) {
    await auditAccess('SUPABASE_AUTH_LINK', user.id,
      { reason: error instanceof AuthLinkError ? error.code : 'UNAVAILABLE' }, null, 'ERRO').catch(() => {});
  }
  await auditAccess(owner ? 'LOGIN_PROPRIETARIO' : 'LOGIN_CPF', user.id);
  // Nome e comunidade só saem daqui com a senha certa; a tela usa para abrir a porta na igreja da pessoa.
  const pessoa = form || owner ? null : { nome: user.nome.trim().split(/\s+/)[0]?.slice(0, 40) || '', igreja: await loginPlace({ id: user.id, perfil: user.perfil, system_owner: false }) };
  return attachSessionCookie(form ? new Response(null,{status:303,headers:{Location:new URL(redirect,request.url).toString(),'Cache-Control':'no-store'}}) : Response.json({ok:true,redirect,...(pessoa ? {pessoa} : {})},{headers:{'Cache-Control':'no-store'}}),session);
}
