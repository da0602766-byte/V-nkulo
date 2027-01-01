import { BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Matrix4, Shape, TorusGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { SceneShape } from "./parking-objects";

type Line = readonly (readonly number[])[];
/** Contorno: dois números fazem uma reta, quatro fazem uma curva. */
const outline = (points: Line) => {
  const shape = new Shape(); shape.moveTo(points[0][0], points[0][1]);
  for (const point of points.slice(1)) if (point.length === 4) shape.quadraticCurveTo(point[0], point[1], point[2], point[3]); else shape.lineTo(point[0], point[1]);
  shape.closePath(); return shape;
};
const slab = (points: Line, depth: number, bevel = 0, curves = 8) => {
  const geometry = new ExtrudeGeometry(outline(points), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: curves });
  geometry.translate(0, 0, -depth / 2); return geometry;
};
const join = (parts: BufferGeometry[]) => { const loose = parts.map((part) => part.index ? part.toNonIndexed() : part), merged = mergeGeometries(loose)!; new Set([...parts, ...loose]).forEach((part) => part.dispose()); return merged; };

/** Veículo de lado (x = frente). Cada peça sai na mesma caixa de 1×1×1, para esticar junto sem desencaixar. */
function vehicle(long: number, tall: number, wide: number, { body, top, glass, axles, wheel, side = -0.12 }: { body: Line; top?: Line; glass: Line; axles: readonly [number, number]; wheel: number; /** Quanto o vidro passa da lataria. */ side?: number }) {
  const unit = new Matrix4().makeRotationY(Math.PI / 2).multiply(new Matrix4().makeScale(1 / long, 1 / tall, 1 / wide)).multiply(new Matrix4().makeTranslation(0, -tall / 2, 0));
  const fit = (geometry: BufferGeometry) => geometry.applyMatrix4(unit);
  const tyres = (radius: number, width: number, sides: number) => axles.flatMap((x) => [-1, 1].map((z) => { const disc = new CylinderGeometry(radius, radius, width, sides); disc.rotateX(Math.PI / 2); disc.translate(x, wheel, z * (wide / 2 - 0.13)); return disc; }));
  return {
    body: fit(join([slab(body, wide - 0.24, 0.08), ...(top ? [slab(top, wide * 0.68, 0.05)] : [])])), glass: fit(slab(glass, wide + side * 2 - 0.1, 0.05)),
    tyre: fit(join(tyres(wheel, 0.24, 18))), rim: fit(join(tyres(wheel * 0.58, 0.27, 10))),
  };
}

/** Folhagem facetada: mesma deformação para cada ponto, sem abrir frestas. */
function foliage(detail: number) {
  const geometry = new IcosahedronGeometry(1, detail), at = geometry.getAttribute("position");
  for (let index = 0; index < at.count; index++) {
    const x = at.getX(index), y = at.getY(index), z = at.getZ(index), by = 1 + 0.1 * Math.sin(x * 5.1 + y * 3.7) + 0.09 * Math.sin(z * 6.3 - y * 4.1);
    at.setXYZ(index, x * by, y * by * (y < 0 ? 0.82 : 1), z * by);
  }
  geometry.computeVertexNormals(); return geometry;
}

/** Folha de palmeira: sai da origem em +z e cai na ponta. */
function frond() {
  const steps = 7, at: number[] = [];
  const row = (index: number) => { const t = index / steps, half = 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)), y = 0.28 * Math.sin(t * 2.2) - t * t * 0.95; return [[-half, y - half * 0.35, t], [0, y, t], [half, y - half * 0.35, t]]; };
  const quad = (a: number[], b: number[], c: number[], d: number[]) => at.push(...a, ...b, ...c, ...b, ...d, ...c, ...a, ...c, ...b, ...b, ...c, ...d);
  for (let index = 0; index < steps; index++) { const near = row(index), far = row(index + 1); quad(near[0], near[1], far[0], far[1]); quad(near[1], near[2], far[1], far[2]); }
  const geometry = new BufferGeometry(); geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3)); geometry.computeVertexNormals(); return geometry;
}

/** Todas as peças usadas pelo mapa, prontas para desenho em série. `light` usa menos triângulos. */
export function createSolids(light = false): Record<SceneShape, BufferGeometry> {
  const sides = light ? 10 : 18;
  const car = vehicle(4.42, 1.6, 1.78, {
    body: [[-2.05, .36], [2, .36], [2.14, .4, 2.12, .62], [2.08, .82, 1.75, .88], [.95, .98], [-1.75, 1], [-2.1, .98, -2.12, .75]], top: [[.3, 1.45], [-.3, 1.54, -1, 1.47], [-1, 1.42], [.3, 1.4]],
    glass: [[1.02, .96], [.62, 1.38, .25, 1.45], [-.95, 1.46], [-1.42, 1.4, -1.72, .96]], axles: [-1.3, 1.32], wheel: .33,
  });
  const suv = vehicle(4.66, 1.86, 1.9, {
    body: [[-2.15, .42], [2.1, .42], [2.24, .46, 2.22, .8], [2.18, 1.02, 1.9, 1.08], [1, 1.16], [-2, 1.18], [-2.24, 1.14, -2.24, .85]], top: [[.45, 1.7], [-.6, 1.78, -1.9, 1.72], [-1.9, 1.66], [.45, 1.64]],
    glass: [[1.08, 1.14], [.72, 1.6, .4, 1.68], [-1.8, 1.7], [-2.06, 1.58, -2.14, 1.16]], axles: [-1.42, 1.42], wheel: .4,
  });
  const pickup = vehicle(5.24, 1.84, 1.94, {
    body: [[-2.46, .46], [2.38, .46], [2.55, .5, 2.52, .85], [2.48, 1.06, 2.15, 1.12], [1.2, 1.18], [-.52, 1.2], [-.56, 1.1], [-2.5, 1.1]], top: [[.6, 1.68], [.1, 1.76, -.3, 1.72], [-.3, 1.64], [.6, 1.62]],
    glass: [[1.25, 1.14], [.9, 1.6, .6, 1.67], [-.25, 1.69], [-.48, 1.66, -.5, 1.16]], axles: [-1.55, 1.6], wheel: .42,
  });
  const van = vehicle(5.7, 2.44, 2.04, {
    body: [[-2.66, .42], [2.58, .42], [2.76, .46, 2.74, .8], [2.7, 1.1, 2.46, 1.2], [1.94, 1.34], [1.4, 2.16], [1.24, 2.34, .95, 2.34], [-2.56, 2.34], [-2.74, 2.32, -2.74, 2.16]],
    glass: [[2, 1.38], [1.48, 2.14], [-2.3, 2.14], [-2.4, 2.1, -2.4, 2], [-2.4, 1.4]], axles: [-1.75, 1.7], wheel: .38, side: .035,
  });
  const bus = vehicle(11.4, 3.3, 2.56, {
    body: [[-5.5, .5], [5.5, .5], [5.66, .54, 5.66, .9], [5.6, 2.9], [5.56, 3.2, 5.2, 3.22], [-5.4, 3.22], [-5.62, 3.2, -5.62, 2.9], [-5.62, .7]], glass: [[5.72, 1.5], [5.66, 2.72], [-5.2, 2.72], [-5.3, 2.7, -5.3, 2.6], [-5.3, 1.7], [4.6, 1.7], [4.7, 1.5]], axles: [-3.4, 3.5], wheel: .5, side: .035,
  });
  const wheel = new CylinderGeometry(.5, .5, 1, sides + 4); wheel.rotateZ(Math.PI / 2);
  const wedge = new ExtrudeGeometry(outline([[-.5, -.5], [.5, -.5], [.5, .5]]), { depth: 1, bevelEnabled: false }); wedge.translate(0, 0, -.5); wedge.rotateY(Math.PI / 2);
  return {
    box: new RoundedBoxGeometry(1, 1, 1, light ? 1 : 2, .05), sharpBox: new BoxGeometry(1, 1, 1), sphere: new IcosahedronGeometry(1, light ? 1 : 3), cylinder: new CylinderGeometry(.5, .5, 1, sides), cone: new ConeGeometry(.5, 1, sides),
    /* pirâmide já com as faces retas: aceita base comprida sem entortar */ prism: new CylinderGeometry(.01, .7072, 1, 4).rotateY(Math.PI / 4) as CylinderGeometry, trunk: new CylinderGeometry(.3, .5, 1, 7), gable: slab([[-.5, -.5], [.5, -.5], [0, .5]], 1), wedge, arch: slab([[-.5, -.5], [.5, -.5], [.5, .08], [.48, .38, 0, .5], [-.48, .38, -.5, .08]], 1, 0, 6),
    leaf: foliage(light ? 1 : 2), frond: frond(), ring: new TorusGeometry(.45, .05, light ? 5 : 8, light ? 14 : 26), wheel,
    carBody: car.body, carGlass: car.glass, carTyre: car.tyre, carRim: car.rim, suvBody: suv.body, suvGlass: suv.glass, suvTyre: suv.tyre, suvRim: suv.rim, pickupBody: pickup.body, pickupGlass: pickup.glass, pickupTyre: pickup.tyre, pickupRim: pickup.rim,
    vanBody: van.body, vanGlass: van.glass, vanTyre: van.tyre, vanRim: van.rim, busBody: bus.body, busGlass: bus.glass, busTyre: bus.tyre, busRim: bus.rim,
  };
}
