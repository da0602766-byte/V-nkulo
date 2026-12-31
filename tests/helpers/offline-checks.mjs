// As conferências gratuitas de e-mail e CEP consultam serviços de fora. Nos testes elas
// respondem aqui: todo domínio recebe mensagens e todo CEP existe. O resto segue igual.
const network = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const { hostname, pathname } = new URL(String(input?.url || input));
  if (hostname === "cloudflare-dns.com") return Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mx.example." }] });
  if (hostname === "viacep.com.br") return Response.json({ cep: pathname.split("/")[2], logradouro: "Rua de Teste", bairro: "Centro", localidade: "São Paulo", uf: "SP" });
  return network(input, init);
};
