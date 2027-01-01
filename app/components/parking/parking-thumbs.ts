import { CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from "three";
import type { CatalogModelItem } from "../../lib/parking-catalog";
import { ghostObject } from "./parking-forms";
import { createAssembler } from "./parking-three";
import { createSolids } from "./parking-solids";

/** Miniaturas da loja feitas do próprio modelo 3D. Uma por vez, nos intervalos, e cada uma só uma vez. */
type Studio = { paint: (item: CatalogModelItem) => string };
const ready = new Map<string, string>(), queue: { item: CatalogModelItem; done: (url: string) => void }[] = [];
let studio: Studio | null | undefined, busy = false;

function open(): Studio | null {
  try {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new Scene(), camera = new PerspectiveCamera(26, 1.5, 0.1, 400);
    renderer.setPixelRatio(1); renderer.setSize(264, 176); renderer.toneMapping = NeutralToneMapping; renderer.outputColorSpace = SRGBColorSpace;
    const sun = new DirectionalLight("#fff3dd", 2.9); sun.position.set(-3, 6, 5); scene.add(new HemisphereLight("#fff", "#9a95a8", 2.1), sun);
    const assembler = createAssembler(createSolids(), false), direction = new Vector3(0.62, 0.6, 0.86).normalize(), corner = new Vector3(); assembler.setGlow(0.2);
    return { paint(item) {
      const object = ghostObject({ kind: item.kind, name: item.name, width: item.width, depth: item.depth, height: item.height, color: item.color, rotation: 0, modelKey: item.key }), reach = Math.hypot(item.width, item.depth) + 0.6, board = document.createElement("canvas"); board.width = board.height = 512; const pen = board.getContext("2d")!; pen.scale(512 / reach, 512 / reach); pen.translate(reach / 2, reach / 2);
      /* pintura clara em fundo claro some: ganha um pedaço de asfalto por baixo */
      if (item.height < 0.1) { pen.fillStyle = "#4a4f5c"; pen.beginPath(); pen.roundRect(-item.width / 2 - 0.2, -item.depth / 2 - 0.2, item.width + 0.4, item.depth + 0.4, 0.3); pen.fill(); }
      const parts = assembler.build([object], pen, () => ({ state: "available", line: "#fff" })), texture = new CanvasTexture(board); texture.colorSpace = SRGBColorSpace; const plate = new Mesh(new PlaneGeometry(reach, reach), new MeshBasicMaterial({ map: texture, transparent: true })); plate.rotation.x = -Math.PI / 2; scene.add(plate, parts.group);
      const aim = new Vector3(0, item.height * 0.5, 0); let far = Math.max(reach, item.height) * 2.6; for (let turn = 0; turn < 4; turn++) { camera.position.copy(aim).addScaledVector(direction, far); camera.lookAt(aim); camera.updateMatrixWorld(); let most = 0; for (const x of [-0.5, 0.5]) for (const y of [0, 1.06]) for (const z of [-0.5, 0.5]) { corner.set(x * item.width, y * item.height, z * item.depth).project(camera); most = Math.max(most, Math.abs(corner.x), Math.abs(corner.y)); } far *= most / 0.88; }
      renderer.render(scene, camera); const url = renderer.domElement.toDataURL("image/webp", 0.86); plate.removeFromParent(); plate.geometry.dispose(); (plate.material as MeshBasicMaterial).dispose(); texture.dispose(); parts.dispose(); return url;
    } };
  } catch { return null; }
}
function next() {
  const job = queue.shift(); if (!job) { busy = false; return; } busy = true; if (studio === undefined) studio = open(); let url = ready.get(job.item.key) || ""; if (!url && studio) { try { url = studio.paint(job.item); ready.set(job.item.key, url); } catch { studio = null; } } job.done(url); setTimeout(next, 8);
}
export function thumbnail(item: CatalogModelItem, done: (url: string) => void) {
  const cached = ready.get(item.key); if (cached) { done(cached); return () => undefined; } const job = { item, done }; queue.push(job); if (!busy) { busy = true; setTimeout(next, 0); }
  return () => { const at = queue.indexOf(job); if (at >= 0) queue.splice(at, 1); };
}
