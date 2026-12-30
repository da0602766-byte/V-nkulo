import "./hierarchy.css";

const GLYPHS = [
  <g key="0"><circle cx="12" cy="8.5" r="3.5" /><path d="M5.5 20c.7-3.6 3.2-5.5 6.5-5.5s5.8 1.9 6.5 5.5" /></g>,
  <path key="1" d="m5 15 7-6 7 6" />,
  <path key="2" d="m5 12 7-6 7 6M5 19l7-6 7 6" />,
  <path key="3" d="m5 9.5 7-6 7 6M5 15.5l7-6 7 6M5 21.5l7-6 7 6" />,
  <path key="4" fill="currentColor" strokeWidth="1.5" d="m12 2.5 2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z" />,
  <path key="5" strokeWidth="2.6" d="M7 3.5h10l4.5 6L12 21.5 2.5 9.5zM2.5 9.5h19M12 21.5l-4-12L12 3.5l4 6z" />,
];

/** Desenho de cada nível: a forma também conta o nível, não só a cor. */
export function HierarchyGlyph({ level }: { level: number }) {
  return (
    <svg className="hq-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {GLYPHS[level] || GLYPHS[0]}
    </svg>
  );
}

/** Medalha do nível. É decorativa: o nome do nível sempre vem escrito ao lado. */
export default function HierarchyMedal({ level, size = 40, shine = false }: { level: number; size?: number; shine?: boolean }) {
  return (
    <span className={`hq-medal${shine && level ? " shine" : ""}`} data-h={level} style={{ width: size, height: size }} aria-hidden="true">
      <i><HierarchyGlyph level={level} /></i>
    </span>
  );
}
