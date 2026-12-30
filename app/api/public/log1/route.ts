import { getD1 } from '../../../../db';
import { normalizeCpf, validBirthDate } from '../../../lib/cpf';
import { normalizeBrazilianPhone } from '../../../lib/brazilian-validation';
import { privateHash, rateLimit, secureToken } from '../../../lib/access-security';
import { purgeAccessRequests } from '../../../lib/access-retention';

export async function POST(request:Request) {
  const body=await request.json().catch(()=>null);
  const cpf=normalizeCpf(body?.cpf);
  if(!await rateLimit(request,'log1',cpf||'invalid',4)) return Response.json({error:'Aguarde 15 minutos para enviar uma nova solicitação.'},{status:429});
  const nome=String(body?.nome||'').trim(); const telefone=normalizeBrazilianPhone(body?.telefone); const nascimento=String(body?.nascimento||'');
  const nivel=body?.nivel===undefined?0:Number(body.nivel);
  if(!Number.isInteger(nivel)||nivel<0||nivel>5) return Response.json({error:'Escolha sua hierarquia na comunidade.'},{status:400});
  if(nome.length<5||nome.length>120||!telefone||!validBirthDate(nascimento)||!cpf||body?.aceite!==true) return Response.json({error:'Revise nome completo, telefone, nascimento, CPF e o aceite de privacidade.'},{status:400});
  const db=getD1();
  // Retain only the period necessary for review; no user or community is created here.
  await purgeAccessRequests(db);
  const protocolo=secureToken().slice(0,16).toUpperCase();
  const cpfHash=await privateHash('cpf',cpf);
  const created=await db.prepare(`INSERT INTO solicitacoes_log1(protocolo,nome,telefone,nascimento,cpf_hash,cpf_finais) VALUES (?,?,?,?,?,?)
    ON CONFLICT DO NOTHING`).bind(protocolo,nome,telefone,nascimento,cpfHash,cpf.slice(-2)).run();
  if(created.meta.changes) await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) SELECT 'request_level:'||id,?,'' FROM solicitacoes_log1 WHERE protocolo=? ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").bind(String(nivel),protocolo).run();
  const kept=await db.prepare('SELECT protocolo FROM solicitacoes_log1 WHERE cpf_hash=? ORDER BY id DESC LIMIT 1').bind(cpfHash).first<{protocolo:string}>();
  // The same response for duplicate identities avoids account/request enumeration.
  return Response.json({ok:true,protocolo:kept?.protocolo||protocolo,message:'Solicitação recebida. Se já existe uma solicitação em andamento, ela será mantida. Entraremos em contato pelo telefone informado.'},{status:202});
}
