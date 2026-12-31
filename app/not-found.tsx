import StableLink from "./components/StableLink";
import { k } from "./vk/k";
import { Stopped } from "./vk/open/Access";

export const metadata = { title: "Endereço não encontrado | Vínkulo" };

export default function NotFound() {
  return <Stopped t="Este endereço não está disponível" s="O link pode ter vencido, já ter sido usado ou estar incompleto. Se alguém enviou para você, peça um novo.">
    <StableLink className={k("btn w")} href="/"><span className={k("lbl")}>Voltar ao início</span></StableLink></Stopped>;
}
