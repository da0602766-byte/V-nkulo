"use client";
import "../../components/parking/parking.css";
import "./editor.css";
import ParkingSceneEditor from "../../components/parking/ParkingSceneEditor";
import { useParam, visit } from "../nav";
import type { Space } from "./model";

/** O estúdio do mapa: as mesmas ferramentas de antes, vestidas pelo editor.css. */
export default function Editor({ spaces, onChanged, onLock, onBack }: { spaces: Space[]; onChanged: () => void; onLock: (dirty: boolean) => void; onBack: () => void }) {
  const shop = useParam("loja") === "retorno";
  return <div className="vk-old vk-estudio"><ParkingSceneEditor spaces={spaces} onPublished={onChanged} onDirtyChange={onLock} fromParkingCheckout={shop}
    onBack={() => { onLock(false); if (shop) visit({ loja: null, aba: "operacao" }, "pop", true); else onBack(); }} /></div>;
}
