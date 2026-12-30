const PATHS: Record<string, string> = {
  mur: "M4 10v4h3l8 4.5v-13L7 10zM18.5 9.5a3.5 3.5 0 0 1 0 5M8 14l1.5 5",
  fio: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7v5l3.5 2",
  mod: "M12 3 5 5.5V11c0 4.8 3 8 7 10 4-2 7-5.2 7-10V5.5zM9 11.8l2.2 2.2 4-4.3",
  eve: "M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4",
  esc: "M5 21V4h12l-2 4 2 4H5",
  min: "m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
  por: "M4 16v-3.5L6 7.5h12l2 5V16M3 16h18v2.5H3zM7 12.5h10M6.5 18.5V20M17.5 18.5V20",
  vis: "M12 20v-8M12 12C12 8 9 6 4.5 6c0 4 2.5 6.5 7.5 6zM12 10c0-3.5 2.5-5.5 7.5-5.5 0 4-2.5 6-7.5 5.5z",
  cel: "M12 3.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10.5 9.3l-3 4.5M13.5 9.3l3 4.5M9 16.5h6",
  pes: "M9 4.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zM2.5 20c.4-3.8 3-6 6.5-6s6.1 2.2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.5M18.2 14.6c2 .9 3.1 2.8 3.3 5.4",
  ent: "M6 21V4h9v17M3 21h18M15 7h3v14M11.5 12.5h.01",
  con: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  aco: "M4 20v-8l8-7 8 7v8h-5v-5H9v5z",
  ped: "M12 21C7 17.5 3 14 3 9.3A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 9 2.3C21 14 17 17.5 12 21z",
  pas: "M8 10.5h8a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3zM8 10.5V8a4 4 0 0 1 8 0v2.5",
  rel: "M4 20h16M7 20v-7M12 20V5M17 20v-10",
  apa: "M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8H18a2.5 2.5 0 0 0 2.5-2.5c0-5-3.8-9.5-8.5-9.5zM7.5 11h.01M10.5 7.5h.01M15 8h.01",
  hie: "M12 9.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8.5 10.5 5 3.5h4.5L12 9l2.5-5.5H19l-3.5 7M12 13v4",
  voltar: "M15 5l-7 7 7 7",
  avancar: "M9 5l7 7-7 7",
  abrir: "M5 9l7 7 7-7",
  certo: "M5 12.5l4.5 4.5L19 7.5",
};

export default function HierarchyIcon({ name, size = 19 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name === "cadeado" ? "pas" : name] || PATHS.hie} />
    </svg>
  );
}
