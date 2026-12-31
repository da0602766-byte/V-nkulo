/**
 * Fios soltos que se juntam no V. O CPF une o lado roxo, a senha une o azul e, na
 * entrada, o V cresce até virar a porta por onde se vê a comunidade.
 */
const VERTEX = `#version 300 es
precision highp float;
in vec2 v;uniform vec2 uR,uC,uM,uT;uniform vec4 uF;uniform float uS,uTime,uL,uK,uSide,uDpr,uZ,uShake,uIn,uN,uTop;out vec4 pos,tom;
float h(float n){return fract(sin(n*127.1)*43758.5453);}
float S(float a,float b,float x){return smoothstep(a,b,x);}
vec3 ponto(float t,float s,vec3 r,float c){
 float sa=sqrt(t*t+.004)-.063,d=abs(t),k=1.-c,f=S(.0,1.7,d);
 vec3 p=vec3((s-.5)*.66+t*.71,-.73+1.46*sa,.05*sin(t*3.+uTime*.7)+(t>0.?.12:-.06)*S(0.,.4,d));
 float w=uTime;
 p.x+=k*((r.x-.5)*(.28+1.9*f)+(.05+.24*f)*sin(t*2.1+w*.33+r.y*6.28));
 p.y+=k*((r.y-.5)*(.20+1.0*f)+(.04+.17*f)*sin(t*3.3-w*.27+r.z*6.28));
 p.z+=k*((r.z-.5)*(.5+1.5*f)+.25*sin(t*1.7+w*.4+r.x*6.28));
 p.x+=uShake*.05*sin(t*40.+r.x*30.);
 return p;}
vec2 tela(vec3 p){
 float a=uT.x,b=uT.y;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;p.yz=mat2(cos(b),-sin(b),sin(b),cos(b))*p.yz;
 float q=1./(1.-clamp(p.z,-2.,1.6)*.3);return uC+vec2(p.x,-p.y)*uS*q;}
void main(){
 float id=float(gl_InstanceID),s=(id+.5)/uN;vec3 r=vec3(h(id+1.),h(id+57.3),h(id+131.7));
 float t=uSide*v.x*2.5,P=t<0.?uL:uK,o=mix(uL,uK,S(-.12,.12,t));
 float c=S(r.x*.82,r.x*.82+.18,o);c=mix(c,1.,S(.9,1.,o));c=mix(.22+.10*r.y,1.,c)*uIn;
 vec2 a=tela(ponto(t,s,r,c)),b=tela(ponto(t+.012*(uSide),s,r,c));
 vec2 m=a-uM;float g=exp(-dot(m,m)/(uS*uS*.10));vec2 emp=normalize(m+.001)*g*uS*.13*(1.-.72*c);a+=emp;b+=emp;
 vec2 n=normalize(b-a+.0001);n=vec2(-n.y,n.x);
 float base=uS*.66/uN,larg=mix(.55*uDpr+.0009*uS,base*1.9+.6*uDpr,S(.72,1.,c));
 a+=n*v.y*larg;
 float sg=t<0.?-1.:1.,dt=-n.y*v.y*larg/(uS*1.46)*sg,ds=(n.x*v.y*larg/uS-.71*dt)/.66;
 pos=vec4(sg*max(sg*(t+dt*c),.001),s+ds*c,c,1.-S(1.3,2.45,abs(t)));
 float pulso=pow(fract(t*.23*uSide-uTime*(.05+.06*r.z)+r.y),22.);
 float ex=uF.x>.5?a.x:a.y,fd=mix(1.,uF.w,S(uF.y,uF.z,ex))*mix(mix(.10,1.,S(uTop*.6,uTop*2.2,a.y)),1.,S(0.,.1,uZ))*(1.-S(.55,1.,uZ));
 tom=vec4(pulso,g,(.35+.65*S(0.,.25,uIn)),fd);
 gl_Position=vec4(a/uR*2.-1.,0,1);gl_Position.y*=-1.;}`;
const FRAGMENT = `#version 300 es
precision highp float;in vec4 pos,tom;uniform float uDark;out vec4 o;
float S(float a,float b,float x){return smoothstep(a,b,x);}
vec3 matiz(float t,float s){
 float u=min(abs(t),1.);
 if(t<0.){float b=.4*S(1.02,.62,u);vec3 a=mix(vec3(.40,.05,.86),vec3(1.,.27,.98),S(0.,1.,u));vec3 e=mix(vec3(.13,.0,.42),vec3(.72,.09,.95),u*u);return mix(e,a,S(b-.006,b+.006,s));}
 float b=S(.42,.95,u)*1.03-.03;vec3 a=mix(vec3(.0,.52,1.),vec3(.0,.93,1.),S(.45,.95,u));vec3 e=mix(vec3(.76,.20,1.),vec3(.27,.17,.98),S(0.,.5,u));e=mix(e,vec3(.08,.36,.96),S(.6,1.,u));
 e*=mix(1.,.62,S(.18,.0,s-b)*S(.35,.6,u));return mix(a,e,S(b-.006,b+.006,s));}
void main(){
 float t=pos.x,s=clamp(pos.y,0.,1.),c=pos.z,solto=1.-S(.6,1.,c),d=abs(t);vec3 k=matiz(t,s);
 float dentro=t<0.?s:1.-s,q=clamp((dentro-.42)/.58,0.,.9995),lim=1.-.30*(1.-sqrt(1.-q*q)),w=fwidth(d)+.002;
 float al=mix(1.,.34,solto)*mix(1.,1.-S(lim-w,lim+w,d),S(.55,.98,c))*pos.w*tom.z;
 k=mix(k,vec3(1.),uDark*(tom.x*.85*solto+tom.y*.25*solto));k*=1.+.15*uDark*solto;k+=uDark*(1.-solto)*tom.x*.28;
 al=clamp(al+(tom.x*.55+tom.y*.2)*solto*pos.w,0.,1.);if(uDark<.5)al*=1.+.25*solto;al=min(al,1.)*tom.w;
 o=vec4(min(k,1.)*al,al*mix(1.,.12,solto*uDark));}`;

type Options = {
  canvas: HTMLCanvasElement; /** Espaço reservado ao V. */ art: HTMLElement; /** Foto que aparece pela porta. */ photo: HTMLElement;
  /** Peso inicial (0 a 2) e aviso quando o aparelho pede um mais leve. */ weight: number; onWeight: (weight: number) => void;
  dark: () => boolean; moving: () => boolean; /** O aparelho perdeu o desenho: mostra a versão simples. */ onLost: () => void;
};
export type Threads = { set: (left: number, right: number) => void; flow: (speed: number) => void; shake: () => void; door: (ms: number, onPart: (part: number) => void) => Promise<void>; refresh: () => void; reset: () => void; destroy: () => void; /** Aparelho fraco: a passagem deve ser curta. */ slow: () => boolean };

const clamp = (value: number) => Math.max(0, Math.min(1, value));

const nextFrame = () => new Promise<void>((resolve) => { const limit = window.setTimeout(resolve, 60); requestAnimationFrame(() => { window.clearTimeout(limit); resolve(); }); });

export async function createThreads({ canvas, art, photo, weight, onWeight, dark, moving, onLost }: Options): Promise<Threads | null> {
  // No celular o desenho ocupa só o espaço do V, com menos fios e metade dos quadros quando ninguém mexe.
  const phone = window.innerWidth < 900 && window.matchMedia("(pointer: coarse)").matches, SEGMENTS = phone ? 64 : 110;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: phone ? "low-power" : "default" });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // O aparelho prepara o desenho por trás; perguntar antes da hora trava a tela.
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  for (let tries = 0; parallel && tries < 240 && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR); tries++) await nextFrame();
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const strip = new Float32Array((SEGMENTS + 1) * 4);
  for (let index = 0; index <= SEGMENTS; index++) strip.set([Math.pow(index / SEGMENTS, 1.15), -1, Math.pow(index / SEGMENTS, 1.15), 1], index * 4);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "v");
  gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name) ?? null; };
  const one = (name: string, value: number) => gl.uniform1f(at(name), value), two = (name: string, x: number, y: number) => gl.uniform2f(at(name), x, y);

  // O que se quer (L, K) e onde o desenho está agora (l, k).
  const now = { L: 0, K: 0, l: 0, k: 0, zoom: 0, flow: 1, speed: 1, shake: 0, born: 0, tiltX: 0, tiltY: 0, x: -9999, y: -9999, clock: 20 };
  const pointer = { x: -9999, y: -9999 };
  let width = 0, height = 0, ratio = 1, sharp = phone ? 1.5 : 2, count = phone ? 170 : window.innerWidth < 700 ? 260 : 380, whole = !phone, level = weight, knownWidth = 0, shift = 0, busyUntil = 0, drawn = 0, centerX = 0, centerY = 0, size = 1, top = 60, fade = [0, 0, 1, 1];
  let frame = 0, last = 0, sample = 0, slow = 0, frozen = weight > 1, gone = false;
  const lighten = () => { sharp = 1; count = phone ? 110 : 150; };
  if (level > 0) lighten();

  function measure() {
    if (gone) return;
    const page = art.parentElement;
    if (phone && !whole) {
      // O teclado só muda a altura: refazer o desenho nessa hora é o que engasga.
      if (knownWidth === window.innerWidth) return;
      knownWidth = window.innerWidth; page?.style.removeProperty("--arte");
    }
    const box = art.getBoundingClientRect(), wide = window.innerWidth >= 900, above = box.top + (whole ? 0 : window.scrollY);
    if (phone && !whole) page?.style.setProperty("--arte", `${Math.round(box.height)}px`);
    width = window.innerWidth; height = whole ? window.innerHeight : Math.ceil(above + box.height + 6); shift = whole ? 0 : 1;
    ratio = Math.min(window.devicePixelRatio || 1, whole && phone ? 1 : sharp);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    canvas.style.position = whole ? "" : "absolute"; canvas.style.height = whole ? "" : `${height}px`;
    centerX = box.left + box.width / 2; centerY = above + box.height / 2; top = wide ? 72 : 60;
    size = Math.max(1, Math.min(box.width / 2.35, box.height / (wide ? 1.95 : 1.76)));
    fade = wide ? [1, width * .55, width * .66, .1] : [0, above + box.height * .94, above + box.height + 4, 0];
    if (!frame) draw(performance.now());
  }

  function draw(time: number) {
    if (gone || !gl) return;
    const still = !moving(), step = Math.min(.05, (time - last) / 1000 || .016), near = (speed: number) => still ? 1 : 1 - Math.exp(-step * speed);
    last = time;
    now.speed += (now.flow - now.speed) * near(3); if (!still) now.clock += step * now.speed;
    now.l += (now.L - now.l) * near(3.4); now.k += (now.K - now.k) * near(3.4); now.born += (1 - now.born) * near(1.5); now.shake = still ? 0 : now.shake * Math.exp(-step * 7);
    now.x += (pointer.x - now.x) * near(9); now.y += (pointer.y - now.y) * near(9);
    const away = pointer.x < -999, calm = (1 - now.zoom) * (1 - .65 * Math.min(now.l, now.k));
    now.tiltX += (((away ? 0 : pointer.x / width - .4) * .5 + (still ? 0 : Math.sin(now.clock * .35) * .13)) * calm - now.tiltX) * near(2.5);
    now.tiltY += ((away ? 0 : pointer.y / height - .5) * .28 * calm - now.tiltY) * near(2.5);
    const pass = now.zoom * now.zoom * (3 - 2 * now.zoom), scale = size * (1 + Math.pow(pass, 2.2) * 26);
    const x = centerX + (width / 2 - centerX) * Math.min(1, pass * 1.4), y = centerY + (height / 2 - centerY) * Math.min(1, pass * 1.4) + scale * .34 * pass * Math.min(1, pass * 1.6);
    if (now.zoom > 0) {
      // A foto só aparece pelo vão do V, até ele passar da tela.
      const corners = [[0, -.26], [-1.6, 3.02], [1.6, 3.02]].map(([left, up]) => `${(x + left * scale).toFixed(1)}px ${(y - up * scale).toFixed(1)}px`);
      photo.style.visibility = "visible"; photo.style.clipPath = now.zoom >= 1 ? "none" : `polygon(${corners.join(",")})`; photo.style.transform = `scale(${1.16 - .16 * pass})`;
    } else photo.style.visibility = "hidden";
    const edge = now.zoom > .02 ? [0, 1e6, 1e7, 1] : fade;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    two("uR", canvas.width, canvas.height); two("uC", x * ratio, y * ratio); two("uM", now.x * ratio, now.y * ratio); two("uT", now.tiltX, now.tiltY);
    gl.uniform4f(at("uF"), edge[0], edge[1] * ratio, edge[2] * ratio, edge[3]);
    one("uS", scale * ratio); one("uTime", now.clock); one("uL", now.l); one("uK", now.k); one("uDark", dark() ? 1 : 0); one("uDpr", ratio); one("uZ", now.zoom); one("uShake", now.shake); one("uIn", now.born); one("uN", count); one("uTop", top * ratio);
    for (const side of [-1, 1]) { one("uSide", side); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, count); }
  }

  /** Aparelho lento recebe menos fios; se ainda assim pesar, o desenho só muda ao digitar. */
  function weigh(gap: number) {
    if (gap > 250) return;
    sample++; slow += gap;
    if (sample < 24) return;
    const average = slow / sample; sample = 0; slow = 0;
    if (average < 26 || now.zoom > 0) return;
    if (level < 1) { level = 1; lighten(); knownWidth = 0; measure(); onWeight(1); } else if (average > 40) { level = 2; frozen = true; now.l = now.L; now.k = now.K; now.born = 1; onWeight(2); }
  }
  let seen = performance.now();
  const wake = () => { busyUntil = performance.now() + 1600; };
  const loop = (time: number) => {
    if (gone) return;
    weigh(time - seen); seen = time;
    // Sem ninguém mexendo, 30 quadros por segundo bastam e poupam bateria.
    if (!phone || now.zoom > 0 || time < busyUntil || time - drawn > 30) { drawn = time; draw(time); }
    frame = frozen && now.zoom === 0 ? 0 : requestAnimationFrame(loop);
  };
  function refresh() {
    if (gone) return;
    cancelAnimationFrame(frame); frame = 0;
    if (!document.hidden && moving() && !frozen) { last = seen = performance.now(); frame = requestAnimationFrame(loop); }
    else { if (frozen) { now.l = now.L; now.k = now.K; } draw(performance.now()); }
  }
  const move = (event: PointerEvent) => { if (!moving()) return; wake(); pointer.x = event.clientX; pointer.y = event.clientY + shift * window.scrollY; if (now.x < -999) { now.x = pointer.x; now.y = pointer.y; } };
  const leave = () => { pointer.x = pointer.y = -9999; }, lift = (event: PointerEvent) => { if (event.pointerType !== "mouse") leave(); };
  const lost = (event: Event) => { event.preventDefault(); destroy(); onLost(); };
  const watcher = new ResizeObserver(measure);
  watcher.observe(art); window.addEventListener("resize", measure); document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pointermove", move, { passive: true }); window.addEventListener("pointerup", lift); window.addEventListener("pointercancel", lift); document.addEventListener("pointerleave", leave);
  canvas.addEventListener("webglcontextlost", lost);
  function destroy() {
    if (gone) return;
    gone = true; cancelAnimationFrame(frame); watcher.disconnect(); window.removeEventListener("resize", measure); document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", lift); window.removeEventListener("pointercancel", lift); document.removeEventListener("pointerleave", leave); canvas.removeEventListener("webglcontextlost", lost);
  }
  measure(); refresh();
  return {
    set: (left, right) => { wake(); now.L = clamp(left); now.K = clamp(right); if (!frame) refresh(); },
    flow: (speed) => { wake(); now.flow = speed; },
    shake: () => { wake(); now.shake = 1; },
    // O tempo limite garante a entrada mesmo se a tela parar de desenhar no meio.
    door: (ms, onPart) => new Promise((resolve) => {
      const start = performance.now(); let ended = false;
      const end = () => { if (ended) return; ended = true; window.clearTimeout(limit); now.zoom = 1; draw(performance.now()); onPart(1); resolve(); };
      const limit = window.setTimeout(end, ms + 500);
      now.L = now.K = 1;
      if (!whole) { whole = true; measure(); }
      const go = (time: number) => {
        if (ended || gone) return end();
        const part = clamp((time - start) / ms);
        if (part >= 1) return end();
        now.zoom = part; if (!frame) draw(time); onPart(part); requestAnimationFrame(go);
      };
      requestAnimationFrame(go);
    }),
    refresh,
    reset: () => { now.zoom = 0; now.flow = 1; if (phone) { whole = false; knownWidth = 0; measure(); } refresh(); },
    slow: () => level > 0,
    destroy,
  };
}
