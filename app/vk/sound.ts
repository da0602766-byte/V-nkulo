// Sons do Vínkulo: feitos no aparelho, sem arquivos nem rede. O motivo desce e
// sobe, como o V. A preferência vale só para este aparelho.
export type SoundName = "aviso" | "cuidado" | "msg" | "env" | "pub" | "amem" | "ok" | "trava" | "vaga" | "desf" | "erro" | "entrar" | "toque";
type Group = "aviso" | "msg" | "pub" | "acao" | "toque";
export type SoundPreference = { on: boolean; vol: number; noite: boolean } & Record<Group, boolean>;

export const SOUND_EVENT = "vinkulo:sound-preference";
const KEY = "vinkulo:sons";
const DEFAULTS: SoundPreference = { on: true, vol: .7, aviso: true, msg: true, pub: true, acao: true, toque: false, noite: false };
let preference: SoundPreference | null = null;
let context: AudioContext | null = null;
let output: GainNode | null = null;
let listening = false;
const last: Partial<Record<SoundName, number>> = {};
const NOTE = { E4: 329.63, Gs4: 415.3, B4: 493.88, Cs5: 554.37, E5: 659.25, Gs5: 830.61, B5: 987.77 };

export function soundPreference(): SoundPreference {
  if (preference) return preference;
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || "{}") as Record<string, unknown>;
    const next = { ...DEFAULTS };
    for (const name of Object.keys(DEFAULTS) as (keyof SoundPreference)[]) {
      if (typeof saved?.[name] === typeof DEFAULTS[name]) (next as Record<string, unknown>)[name] = saved[name];
    }
    next.vol = Math.min(1, Math.max(0, next.vol));
    preference = next;
  } catch { preference = { ...DEFAULTS }; }
  return preference;
}

export function setSoundPreference(change: Partial<SoundPreference>) {
  preference = { ...soundPreference(), ...change };
  try { window.localStorage.setItem(KEY, JSON.stringify(preference)); } catch { /* Vale nesta visita. */ }
  window.dispatchEvent(new Event(SOUND_EVENT));
}

export const subscribeSound = (change: () => void) => {
  window.addEventListener(SOUND_EVENT, change);
  return () => window.removeEventListener(SOUND_EVENT, change);
};

/* saída: volume, sala curta e limitador */
function buildOutput(audio: AudioContext, volume: number) {
  const gain = audio.createGain(), limiter = audio.createDynamicsCompressor(), wet = audio.createGain(), room = audio.createConvolver();
  gain.gain.value = volume;
  const size = Math.floor(audio.sampleRate * .85), impulse = audio.createBuffer(2, size, audio.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let index = 0; index < size; index++) data[index] = (Math.random() * 2 - 1) * Math.pow(1 - index / size, 3.4);
  }
  room.buffer = impulse; wet.gain.value = .16; limiter.threshold.value = -14; limiter.ratio.value = 5;
  gain.connect(limiter); gain.connect(room); room.connect(wet); wet.connect(limiter); limiter.connect(audio.destination);
  return gain;
}
type Player = (audio: AudioContext, out: AudioNode, at: number) => void;
const bell = (x: AudioContext, o: AudioNode, t: number, f: number, v = .2, d = .7) =>
  ([[1, 1, 1], [2.005, .26, .55], [3.01, .09, .3]] as const).forEach(([ratio, level, length]) => {
    const source = x.createOscillator(), gain = x.createGain();
    source.frequency.value = f * ratio;
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(v * level, t + .008); gain.gain.exponentialRampToValueAtTime(.0001, t + d * length);
    source.connect(gain).connect(o); source.start(t); source.stop(t + d * length + .03);
  });
const thump = (x: AudioContext, o: AudioNode, t: number, from: number, to: number, v = .3, d = .16) => {
  const source = x.createOscillator(), gain = x.createGain();
  source.frequency.setValueAtTime(from, t); source.frequency.exponentialRampToValueAtTime(to, t + d);
  gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(v, t + .006); gain.gain.exponentialRampToValueAtTime(.0001, t + d);
  source.connect(gain).connect(o); source.start(t); source.stop(t + d + .02);
};
const air = (x: AudioContext, o: AudioNode, t: number, from: number, to: number, v = .12, d = .4) => {
  const size = Math.floor(x.sampleRate * d), buffer = x.createBuffer(1, size, x.sampleRate), data = buffer.getChannelData(0);
  for (let index = 0; index < size; index++) data[index] = Math.random() * 2 - 1;
  const source = x.createBufferSource(), filter = x.createBiquadFilter(), gain = x.createGain();
  source.buffer = buffer; filter.type = "bandpass"; filter.Q.value = 1.3;
  filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + d);
  gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(v, t + d * .45); gain.gain.exponentialRampToValueAtTime(.0001, t + d);
  source.connect(filter).connect(gain).connect(o); source.start(t);
};
const N = NOTE;
export const SOUNDS: Record<SoundName, [label: string, group: Group, play: Player]> = {
  aviso: ["Notificação", "aviso", (x, o, t) => { bell(x, o, t, N.E5, .2, .6); bell(x, o, t + .11, N.B4, .17, .55); bell(x, o, t + .23, N.Gs5, .22, 1); }],
  cuidado: ["Aviso de cuidado", "aviso", (x, o, t) => { bell(x, o, t, N.E4, .2, 1.1); bell(x, o, t + .2, N.B4, .17, 1.3); }],
  msg: ["Mensagem recebida", "msg", (x, o, t) => { bell(x, o, t, N.B4, .17, .35); bell(x, o, t + .085, N.Gs5, .2, .6); }],
  env: ["Mensagem enviada", "msg", (x, o, t) => { air(x, o, t, 900, 3200, .05, .16); bell(x, o, t + .05, N.E5, .13, .28); bell(x, o, t + .11, N.B5, .1, .34); }],
  pub: ["Publicação no ar", "pub", (x, o, t) => { air(x, o, t, 300, 4200, .12, .5); [N.B4, N.E5, N.Gs5, N.B5].forEach((f, i) => bell(x, o, t + .3 + i * .075, f, .17, .8 + i * .12)); }],
  amem: ["Amém", "pub", (x, o, t) => { thump(x, o, t, 220, 330, .14, .12); bell(x, o, t + .05, N.Cs5, .13, .5); }],
  ok: ["Ação concluída", "acao", (x, o, t) => { bell(x, o, t, N.E5, .16, .32); bell(x, o, t + .09, N.B5, .17, .65); }],
  trava: ["Pedido protegido", "acao", (x, o, t) => { thump(x, o, t, 190, 70, .34, .18); air(x, o, t, 2600, 1200, .05, .05); [N.E4, N.B4, N.Gs5].forEach((f, i) => bell(x, o, t + .16 + i * .05, f, .13, 1.2)); }],
  vaga: ["Vaga confirmada", "acao", (x, o, t) => { bell(x, o, t, N.B5, .13, .13); bell(x, o, t + .14, N.B5, .13, .13); bell(x, o, t + .3, N.E5, .16, .7); bell(x, o, t + .36, N.Gs5, .14, .8); }],
  desf: ["Desfazer", "acao", (x, o, t) => { bell(x, o, t, N.Gs5, .13, .25); bell(x, o, t + .08, N.E5, .12, .25); bell(x, o, t + .16, N.B4, .13, .45); }],
  erro: ["Algo deu errado", "acao", (x, o, t) => { thump(x, o, t, 196, 174, .26, .2); thump(x, o, t + .17, 165, 139, .28, .34); }],
  entrar: ["Boas-vindas", "acao", (x, o, t) => { bell(x, o, t, N.Gs5, .16, .7); bell(x, o, t + .13, N.E5, .15, .7); bell(x, o, t + .26, N.B4, .16, .9); bell(x, o, t + .4, N.E5, .16, .9); [N.E4, N.Gs5, N.B5].forEach((f) => bell(x, o, t + .55, f, .15, 1.7)); }],
  toque: ["Toque em botões", "toque", (x, o, t) => thump(x, o, t, 520, 300, .09, .045)],
};

function open() {
  try {
    if (!context) { context = new AudioContext(); output = buildOutput(context, soundPreference().vol); }
    if (context.state === "suspended") context.resume().catch(() => {});
  } catch { /* Sem áudio o aplicativo continua igual. */ }
}

/** O navegador só libera som depois do primeiro toque na tela. */
export function listenForSound() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pointerdown", open, { passive: true });
  window.addEventListener("keydown", open);
}

const quiet = (pref: SoundPreference) => { const hour = new Date().getHours(); return pref.noite && (hour >= 22 || hour < 7); };

/** `force` serve só para ouvir um exemplo na tela de sons. */
export function snd(name: SoundName, force = false) {
  const sound = SOUNDS[name], pref = soundPreference();
  if (!sound || typeof window === "undefined") return;
  if (!force && (!pref.on || !pref[sound[1]] || quiet(pref) || document.visibilityState !== "visible")) return;
  if (!context && !force && !navigator.userActivation?.hasBeenActive) return;
  open();
  if (!context || !output) return;
  const now = performance.now();
  if (now - (last[name] ?? -1e4) < 120) return;
  last[name] = now;
  const audio = context, out = output;
  const play = () => { try { out.gain.value = pref.vol; sound[2](audio, out, audio.currentTime + .012); } catch { /* idem */ } };
  if (audio.state === "running") play();
  else audio.resume().then(play, () => {});
}
