import Link from "../components/StableLink";

export default function TermsPage() {
  return (
    <main className="pilot-legal-shell">
      <Link className="pilot-brand-inline" href="/"><span>V+</span><strong>Vínkulo</strong></Link>
      <article className="pilot-legal-card">
        <p className="pilot-kicker">DOCUMENTO DA PLATAFORMA</p><h1>Termos de Uso</h1>
        <p className="legal-updated">Última atualização: 2 de janeiro de 2027</p>
        <h2>1. Uso responsável</h2><p>O VÍNKULO organiza comunidades e ministérios. Cada organização deve usar somente dados necessários, manter informações sensíveis fora de recursos não homologados e respeitar a legislação aplicável.</p>
        <h2>2. Acesso</h2><p>Qualquer pessoa pode criar uma conta gratuita, com os próprios dados e informações verdadeiras. A mesma conta serve para participar de mais de uma comunidade.</p><p>A conta, sozinha, não abre nenhuma comunidade. Para participar, é preciso receber um convite ou um link de cadastro da liderança, ou fazer um pedido pela página da comunidade e ser aceito. O acesso interno depende de vínculo ativo, que a comunidade pode encerrar.</p><p>O usuário não deve compartilhar a senha nem um convite pessoal.</p>
        <h2>3. Perfis e permissões</h2><p>Cada perfil possui escopo próprio. Acesso a outra comunidade ou tentativa de contornar permissões pode bloquear a conta.</p>
        <h2>4. Funções controladas</h2><p>Não há processamento de pagamento. Recursos sensíveis, redes e integrações dependem de habilitação específica e validação no servidor.</p>
        <h2>5. Conteúdo editorial</h2><p>A automação editorial permanece em modo COM_REVISÃO. Nenhum rascunho será publicado automaticamente.</p>
        <h2>6. Continuidade</h2><p>Recursos podem ser pausados ou revertidos por segurança, manutenção ou exigência legal, preservando os registros sujeitos às políticas de retenção.</p>
        <h2>7. Conta Google e Google Drive</h2><p>O login com Google e a conexão do Google Drive são opcionais e independentes. O usuário pode solicitar a exclusão da conta e dos dados a qualquer momento, conforme a <Link href="/privacidade">Política de Privacidade</Link> e a página de <Link href="/exclusao-de-dados">Exclusão de conta e de dados</Link>.</p>
        <Link className="legal-back" href="/">Voltar ao início</Link>
      </article>
    </main>
  );
}
