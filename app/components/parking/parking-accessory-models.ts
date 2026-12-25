export type AccessoryGeometry = "box" | "cylinder" | "sphere" | "cone" | "roof" | "ramp";
type Part = (geometry: AccessoryGeometry, color: string, x: number, y: number, z: number, width: number, height: number, depth: number) => void;

export function drawParkingAccessory(model: string, color: string, part: Part) {
  const metal = "#444d59", light = "#fff4d4", wood = "#866347", display = "#a4c5d7";
  switch (model) {
    case "barrier":
      part("box", color, 0, 0, .25, 1, .5, 1);
      part("box", color, 0, 0, .72, .96, .55, .68);
      break;
    case "bollard":
    case "beacon":
      part("cylinder", metal, 0, 0, .055, 1, .11, 1);
      part("cylinder", color, 0, 0, .51, .75, .87, .75);
      part("cylinder", model === "beacon" ? light : "#ced8db", 0, 0, .9, .77, .16, .77);
      break;
    case "fence":
      for (const x of [-.44, .44]) part("box", metal, x, 0, .49, .08, .98, .4);
      for (const z of [.44, .83]) part("box", color, 0, 0, z, .95, .13, .5);
      for (const x of [-.24, 0, .24]) part("box", color, x, 0, .63, .04, .46, .3);
      break;
    case "mirror":
      part("cylinder", metal, 0, 0, .42, .14, .84, .53);
      part("sphere", color, 0, 0, .83, .5, .17, .48);
      part("sphere", display, 0, .18, .83, .44, .15, .39);
      break;
    case "station":
      part("box", metal, 0, 0, .06, 1, .12, 1);
      part("box", color, 0, 0, .55, .83, .9, .82);
      part("box", display, 0, .41, .76, .62, .24, .045);
      break;
    case "pine":
      part("cylinder", wood, 0, 0, .31, .092, .61, .092);
      for (const [z, width] of [[.37, .95], [.54, .77], [.71, .58], [.85, .38]])
        part("cone", color, 0, 0, z, width, .29, width);
      break;
    case "palm":
      part("cylinder", wood, 0, 0, .44, .12, .88, .12);
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        part("sphere", color, Math.cos(angle) * .29, Math.sin(angle) * .29, .86, .21, .044, .21);
      }
      break;
    case "hedge":
      for (const x of [-.28, 0, .28]) part("sphere", color, x, 0, .49, .216, .48, .49);
      break;
    case "portal":
      for (const x of [-.43, .43]) part("box", metal, x, 0, .46, .13, .92, .87);
      part("box", color, 0, 0, .93, 1, .14, 1);
      break;
    case "canopy":
    case "tent": {
      const roof = model === "tent" ? .24 : .1;
      for (const x of [-.43, .43]) {
        for (const y of [-.43, .43]) part("box", metal, x, y, (1 - roof) / 2, .042, 1 - roof, .052);
      }
      part(model === "tent" ? "roof" : "box", color, 0, 0, 1 - roof / 2, 1, roof, 1);
      break;
    }
    case "kiosk":
      part("box", color, 0, 0, .46, .91, .92, .91);
      part("box", metal, 0, 0, .94, 1, .12, 1);
      part("box", display, .13, .46, .6, .52, .29, .035);
      break;
    case "lamp":
    case "doubleLamp":
      part("cylinder", metal, 0, 0, .48, .17, .96, .29);
      part("box", color, 0, 0, .94, .89, .045, .65);
      for (const x of model === "lamp" ? [.27] : [-.33, .33])
        part("box", light, x, 0, .91, .27, .037, .68);
      break;
    case "ramp":
      part("ramp", color, 0, 0, .5, 1, 1, 1);
      break;
    case "seat":
    case "backless":
    case "table": {
      const height = model === "seat" ? .58 : .93;
      part("box", color, 0, 0, height, 1, .13, .9);
      for (const x of [-.39, .39]) part("box", metal, x, 0, (height - .05) / 2, .085, height - .05, .72);
      if (model === "seat") part("box", color, 0, -.4, .81, .95, .33, .15);
      break;
    }
    case "bin":
    case "bins": {
      const bins = model === "bins"
        ? [[-.34, "#3377a3"], [0, "#4a9059"], [.34, "#b57637"]] as const
        : [[0, color]] as const;
      const width = model === "bins" ? .3 : .9;
      for (const [x, binColor] of bins) {
        part("box", binColor, x, 0, .44, width, .88, .91);
        part("box", metal, x, 0, .93, width, .14, 1);
      }
      break;
    }
    case "rack":
      part("box", metal, 0, 0, .11, 1, .22, .8);
      for (const x of [-.41, -.25, -.08, .08, .25, .41])
        part("box", color, x, 0, .56, .07, .88, .75);
      break;
    case "flag":
      part("cylinder", metal, -.38, 0, .5, .12, 1, .26);
      part("box", color, .02, 0, .84, .83, .23, .12);
      break;
    default:
      return false;
  }
  return true;
}

export function drawParkingMarking(ctx: CanvasRenderingContext2D, model: string, width: number, depth: number) {
  switch (model) {
    case "dashed":
      for (let i = 0; i < 6; i++) ctx.fillRect(-width / 2, -depth / 2 + depth * i / 6, width, depth / 11);
      return true;
    case "doubleLine":
      for (const side of [-.45, .2]) ctx.fillRect(width * side, -depth / 2, width / 4, depth);
      return true;
    case "stripes":
      ctx.save();
      ctx.beginPath();
      ctx.rect(-width / 2, -depth / 2, width, depth);
      ctx.clip();
      ctx.rotate(Math.PI / 5);
      for (let y = -width - depth; y < width + depth; y += .65)
        ctx.fillRect(-width - depth, y, 2 * (width + depth), .22);
      ctx.restore();
      return true;
    case "turn":
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = width * .19;
      ctx.beginPath();
      ctx.moveTo(-width * .25, depth / 2);
      ctx.lineTo(-width * .25, 0);
      ctx.quadraticCurveTo(-width * .25, -depth * .2, 0, -depth * .2);
      ctx.lineTo(width * .3, -depth * .2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(width / 2, -depth * .2);
      ctx.lineTo(width * .19, -depth * .43);
      ctx.lineTo(width * .19, depth * .03);
      ctx.fill();
      return true;
    case "doubleArrow":
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * width / 4, 0);
        ctx.scale(1, side);
        ctx.fillRect(-width * .05, -depth * .23, width * .1, depth * .7);
        ctx.beginPath();
        ctx.moveTo(0, -depth * .48);
        ctx.lineTo(width * .18, -depth * .15);
        ctx.lineTo(-width * .18, -depth * .15);
        ctx.fill();
        ctx.restore();
      }
      return true;
    default:
      return false;
  }
}
