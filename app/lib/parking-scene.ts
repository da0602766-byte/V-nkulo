import { accessoryGroups, accessoryKinds } from "./parking-shop-accessories.mjs";

/** Shared, serializable scene model. Coordinates are drawing units, not surveyed metres. */
export const SCENE_KINDS = [
  "space",
  "road",
  "tree",
  "planter",
  "lamp",
  "sign",
  "gate",
  "building",
  "wall",
  "crosswalk",
  "arrow",
] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];
export const SCENE_LABELS: Record<SceneKind, string> = {
  space: "Vaga",
  road: "Piso / corredor",
  tree: "Árvore",
  planter: "Canteiro",
  lamp: "Poste",
  sign: "Placa",
  gate: "Entrada / saída",
  building: "Construção",
  wall: "Muro",
  crosswalk: "Faixa de pedestres",
  arrow: "Seta",
};
export type SceneObject = {
  id: string;
  kind: SceneKind;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  color: string;
  locked: boolean;
  catalogId?: string;
  sectorId?: string;
  spaceId?: number;
  spaceType?: string;
};
export type CatalogCategoryId =
  | "igreja"
  | "coberturas"
  | "circulacao"
  | "muros"
  | "paisagismo"
  | "iluminacao"
  | "sinalizacao"
  | "veiculos";

export type CatalogCategory = {
  id: CatalogCategoryId;
  label: string;
};

export const CATALOG_CATEGORIES: readonly CatalogCategory[] = [
  { id: "igreja", label: "Igreja e Prédios" },
  { id: "coberturas", label: "Coberturas e Rampas" },
  { id: "circulacao", label: "Acessos e Circulação" },
  { id: "muros", label: "Muros e Divisórias" },
  { id: "paisagismo", label: "Paisagismo e Jardins" },
  { id: "iluminacao", label: "Iluminação e Energia" },
  { id: "sinalizacao", label: "Sinalização e Apoio" },
  { id: "veiculos", label: "Veículos e Referência" },
] as const;

export type CatalogShapeType =
  | "church"
  | "chapel"
  | "hall"
  | "booth"
  | "kiosk"
  | "ramp"
  | "canopy"
  | "solar_canopy"
  | "pergola"
  | "tent"
  | "portal"
  | "gate_arm"
  | "gate_slide"
  | "road_strip"
  | "crosswalk"
  | "arrow"
  | "roundabout"
  | "bump"
  | "wall_solid"
  | "wall_fence"
  | "hedge"
  | "bollard"
  | "cone"
  | "tree_round"
  | "tree_palm"
  | "tree_cypress"
  | "tree_bloom"
  | "planter_box"
  | "fountain"
  | "bench"
  | "lamp_single"
  | "lamp_double"
  | "lamp_tower"
  | "ev_charger"
  | "sign_post"
  | "totem"
  | "bike_rack"
  | "trash_set"
  | "car"
  | "van"
  | "bus"
  | "moto";

export type CatalogModelItem = {
  key: string;
  name: string;
  category: CatalogCategoryId;
  kind: SceneKind;
  shapeType: CatalogShapeType;
  width: number;
  depth: number;
  height: number;
  color: string;
  accentColor: string;
  defaultPriceCents: number;
  tags: string[];
};

type RawCatalogTuple = [
  key: string,
  name: string,
  category: CatalogCategoryId,
  kind: SceneKind,
  shapeType: CatalogShapeType,
  width: number,
  depth: number,
  height: number,
  color: string,
  accentColor: string,
  tags: string,
];

const RAW_CATALOG: readonly RawCatalogTuple[] = [
  // 1. Igreja e Prédios (18)
  ["church_nave", "Nave Principal da Igreja", "igreja", "building", "church", 18, 26, 9.5, "#e6dfd3", "#7c3aed", "igreja templo santuario predio cruz"],
  ["church_modern", "Templo Contemporâneo", "igreja", "building", "church", 22, 18, 8.2, "#d7dee8", "#4f46e5", "igreja templo moderno fachada"],
  ["church_chapel", "Capela com Torre", "igreja", "building", "chapel", 11, 15, 11.0, "#ede5d8", "#9f6b47", "capela torre sino igreja"],
  ["church_social_hall", "Salão Social", "igreja", "building", "hall", 16, 12, 5.2, "#dce1e9", "#64748b", "salao eventos convivencia predio"],
  ["church_auditorium", "Auditório Anexo", "igreja", "building", "hall", 18, 14, 6.4, "#cbd5e1", "#334155", "auditorio anexo culto"],
  ["church_office", "Secretaria Paroquial", "igreja", "building", "hall", 9, 7, 3.8, "#e2e8f0", "#475569", "secretaria escritorio administracao"],
  ["church_guardhouse", "Guarita de Segurança", "igreja", "building", "booth", 3.2, 3.2, 3.0, "#cfd8e3", "#1e3a5f", "guarita seguranca portaria controle"],
  ["church_reception_porch", "Portaria Coberta", "igreja", "building", "booth", 6.0, 4.2, 3.6, "#dbe2ec", "#6d28d9", "portaria recepcao entrada"],
  ["church_welcome_kiosk", "Quiosque de Acolhimento", "igreja", "building", "kiosk", 4.2, 4.2, 3.2, "#e8dfd0", "#7c3aed", "quiosque visitantes boas vindas"],
  ["church_storage", "Depósito de Apoio", "igreja", "building", "hall", 6.5, 4.5, 3.2, "#b8c2cf", "#475569", "deposito apoio materiais"],
  ["church_pastoral_house", "Casa Pastoral", "igreja", "building", "hall", 11, 9, 4.6, "#ebe2d4", "#9a5b3b", "casa pastoral residencia"],
  ["church_kids_wing", "Espaço Kids", "igreja", "building", "hall", 10, 8, 4.0, "#f3e8ff", "#7c3aed", "criancas kids ministerio infantil"],
  ["church_canteen", "Cantina Comunitária", "igreja", "building", "kiosk", 8.5, 6.0, 3.6, "#f2e5d5", "#c26d3a", "cantina cafe alimentacao"],
  ["church_bookstore", "Livraria e Café", "igreja", "building", "kiosk", 7.5, 5.5, 3.6, "#e6e0d4", "#5b21b6", "livraria loja cafe"],
  ["church_media_booth", "Cabine de Som e Mídia", "igreja", "building", "booth", 4.0, 3.0, 3.0, "#334155", "#8b5cf6", "midia som transmissao"],
  ["church_restrooms", "Banheiros Externos", "igreja", "building", "hall", 7.0, 4.5, 3.2, "#dce3ec", "#3b82f6", "banheiro sanitario externo"],
  ["church_generator", "Casa de Máquinas / Gerador", "igreja", "building", "booth", 4.5, 3.5, 2.8, "#94a3b8", "#f59e0b", "gerador energia maquinas"],
  ["church_totem", "Totem Monumental da Igreja", "igreja", "sign", "totem", 2.0, 0.8, 5.8, "#1e293b", "#8b5cf6", "totem fachada placa principal"],

  // 2. Coberturas e Rampas (16)
  ["ramp_vehicle", "Rampa de Acesso Veicular", "coberturas", "road", "ramp", 6.5, 10.0, 1.4, "#7c8594", "#fbbf24", "rampa acesso veiculo subida descida"],
  ["ramp_pcd", "Rampa de Acessibilidade PCD", "coberturas", "road", "ramp", 2.2, 6.5, 0.8, "#64748b", "#38bdf8", "rampa pcd acessibilidade cadeirante"],
  ["ramp_double", "Rampa Dupla com Guarda-Corpo", "coberturas", "road", "ramp", 8.5, 12.0, 1.8, "#6b7280", "#e2e8f0", "rampa dupla garagem subsolo"],
  ["canopy_2bay", "Cobertura Metálica 2 Vagas", "coberturas", "building", "canopy", 6.6, 5.6, 3.1, "#475569", "#cbd5e1", "cobertura metalica toldo sombra"],
  ["canopy_4bay", "Cobertura Metálica 4 Vagas", "coberturas", "building", "canopy", 13.0, 5.6, 3.2, "#475569", "#cbd5e1", "cobertura 4 vagas garagem"],
  ["canopy_solar_4", "Cobertura Solar Fotovoltaica", "coberturas", "building", "solar_canopy", 13.0, 5.8, 3.4, "#1e3a5f", "#38bdf8", "solar placa energia cobertura"],
  ["canopy_solar_8", "Cobertura Solar Dupla 8 Vagas", "coberturas", "building", "solar_canopy", 13.0, 11.4, 3.6, "#1e3a5f", "#60a5fa", "solar dupla energia cobertura"],
  ["canopy_pergola", "Pergolado de Madeira", "coberturas", "building", "pergola", 6.5, 5.0, 3.0, "#8c5a36", "#65a30d", "pergolado madeira jardim sombra"],
  ["canopy_tent_6x6", "Tenda de Eventos 6x6 m", "coberturas", "building", "tent", 6.0, 6.0, 3.8, "#f8fafc", "#7c3aed", "tenda evento cobertura piramidal"],
  ["canopy_tent_10x6", "Tenda Comunitária 10x6 m", "coberturas", "building", "tent", 10.0, 6.0, 4.2, "#f1f5f9", "#6d28d9", "tenda grande evento"],
  ["canopy_marquee", "Marquise de Embarque", "coberturas", "building", "canopy", 10.0, 4.2, 3.6, "#cbd5e1", "#1e293b", "marquise embarque chuva entrada"],
  ["canopy_portal_in", "Pórtico de Entrada", "coberturas", "gate", "portal", 8.0, 1.6, 4.8, "#1e293b", "#7c3aed", "portico arco entrada identificacao"],
  ["canopy_portal_out", "Pórtico de Saída", "coberturas", "gate", "portal", 8.0, 1.6, 4.8, "#1e293b", "#0ea5e9", "portico arco saida"],
  ["canopy_walkway", "Passarela Coberta", "coberturas", "building", "canopy", 3.0, 12.0, 3.0, "#64748b", "#e2e8f0", "passarela coberta pedestres chuva"],
  ["canopy_moto", "Abrigo para Motos", "coberturas", "building", "canopy", 6.0, 3.2, 2.6, "#525e70", "#94a3b8", "abrigo moto cobertura"],
  ["canopy_open_shed", "Galpão Aberto de Apoio", "coberturas", "building", "canopy", 12.0, 8.0, 4.5, "#64748b", "#cbd5e1", "galpao aberto estrutura"],

  // 3. Acessos e Circulação (18)
  ["gate_barrier_in", "Cancela Automática Entrada", "circulacao", "gate", "gate_arm", 5.2, 0.8, 1.4, "#f59e0b", "#ef4444", "cancela entrada acesso portaria"],
  ["gate_barrier_out", "Cancela Automática Saída", "circulacao", "gate", "gate_arm", 5.2, 0.8, 1.4, "#0ea5e9", "#f8fafc", "cancela saida acesso"],
  ["gate_sliding", "Portão Deslizante Metálico", "circulacao", "gate", "gate_slide", 6.5, 0.5, 2.2, "#334155", "#94a3b8", "portao correr deslizante entrada"],
  ["gate_double_leaf", "Portão Duplo de Ferro", "circulacao", "gate", "gate_slide", 7.0, 0.5, 2.4, "#1e293b", "#64748b", "portao duplo ferro acesso"],
  ["road_main_aisle", "Corredor Principal 18 m", "circulacao", "road", "road_strip", 18.0, 6.5, 0.04, "#3b4252", "#f8fafc", "corredor via pista asfalto"],
  ["road_double_lane", "Avenida Interna Dupla", "circulacao", "road", "road_strip", 24.0, 9.0, 0.04, "#363d4c", "#fbbf24", "avenida pista dupla mao"],
  ["road_turn_pad", "Área de Manobra 10x10 m", "circulacao", "road", "road_strip", 10.0, 10.0, 0.04, "#404859", "#cbd5e1", "manobra retorno patio"],
  ["road_roundabout", "Rotatória Compacta", "circulacao", "road", "roundabout", 10.0, 10.0, 0.35, "#475569", "#5c8c53", "rotatoria retorno circulacao"],
  ["road_crosswalk", "Faixa de Pedestres", "circulacao", "crosswalk", "crosswalk", 6.0, 3.0, 0.05, "#f8fafc", "#e2e8f0", "faixa pedestre travessia"],
  ["road_raised_crosswalk", "Lombofaixa Elevada", "circulacao", "crosswalk", "bump", 6.5, 3.6, 0.16, "#e2e8f0", "#f59e0b", "lombofaixa travessia elevada"],
  ["road_speed_bump", "Lombada / Quebra-Molas", "circulacao", "wall", "bump", 6.0, 0.9, 0.18, "#eab308", "#1e293b", "lombada quebra molas redutor"],
  ["arrow_straight", "Seta Sentido Reto", "circulacao", "arrow", "arrow", 1.3, 3.2, 0.05, "#f8fafc", "#cbd5e1", "seta direcao fluxo reto"],
  ["arrow_right", "Seta Virar à Direita", "circulacao", "arrow", "arrow", 1.5, 3.2, 0.05, "#f8fafc", "#cbd5e1", "seta direita curva"],
  ["arrow_left", "Seta Virar à Esquerda", "circulacao", "arrow", "arrow", 1.5, 3.2, 0.05, "#f8fafc", "#cbd5e1", "seta esquerda curva"],
  ["arrow_exit", "Seta Saída Destacada", "circulacao", "arrow", "arrow", 1.6, 3.5, 0.05, "#fbbf24", "#fef08a", "seta saida amarela"],
  ["bay_dropoff", "Área Embarque e Desembarque", "circulacao", "road", "road_strip", 10.0, 4.0, 0.05, "#2a4c78", "#93c5fd", "embarque desembarque acesso"],
  ["bay_bus", "Baia para Ônibus / Caravana", "circulacao", "road", "road_strip", 14.0, 4.2, 0.05, "#3a4b63", "#fbbf24", "baia onibus caravana"],
  ["bay_loading", "Baia Carga e Descarga", "circulacao", "road", "road_strip", 9.0, 4.0, 0.05, "#4b4a3f", "#f59e0b", "carga descarga servico"],

  // 4. Muros e Divisórias (14)
  ["wall_masonry", "Muro de Alvenaria 10 m", "muros", "wall", "wall_solid", 10.0, 0.45, 2.2, "#cbd5e1", "#94a3b8", "muro alvenaria parede divisa"],
  ["wall_brick", "Muro Tijolo Aparente", "muros", "wall", "wall_solid", 10.0, 0.45, 2.2, "#a15c43", "#7c3f2c", "muro tijolo rustico"],
  ["wall_glass_metal", "Muro com Gradil Metálico", "muros", "wall", "wall_fence", 10.0, 0.35, 2.3, "#334155", "#cbd5e1", "muro gradil grade ferro"],
  ["wall_fence_mesh", "Alambrado / Gradil 8 m", "muros", "wall", "wall_fence", 8.0, 0.25, 2.0, "#475569", "#94a3b8", "alambrado cerca tela"],
  ["wall_low_curb", "Mureta de Concreto Baixa", "muros", "wall", "wall_solid", 8.0, 0.4, 0.85, "#b8c0cc", "#94a3b8", "mureta concreto meio fio"],
  ["wall_jersey", "Barreira New Jersey", "muros", "wall", "wall_solid", 3.2, 0.65, 0.9, "#cbd5e1", "#f59e0b", "barreira concreto divisoria"],
  ["wall_hedge_high", "Cerca Viva Alta", "muros", "planter", "hedge", 8.0, 1.0, 1.8, "#3f7a44", "#5c9e58", "cerca viva sebe verde"],
  ["wall_hedge_low", "Cerca Viva Baixa", "muros", "planter", "hedge", 6.0, 0.85, 0.95, "#4d8a50", "#76b86f", "cerca viva baixa jardim"],
  ["wall_bollard_row", "Sequência de Balizadores", "muros", "wall", "bollard", 5.0, 0.4, 0.95, "#334155", "#fbbf24", "balizador calcada protecao"],
  ["wall_bollard_single", "Balizador Metálico", "muros", "wall", "bollard", 0.45, 0.45, 0.95, "#1e293b", "#f59e0b", "balizador pino"],
  ["wall_cone", "Cone de Sinalização", "muros", "sign", "cone", 0.55, 0.55, 0.85, "#f97316", "#f8fafc", "cone sinalizacao desvio"],
  ["wall_cone_trio", "Trio de Cones de Fluxo", "muros", "sign", "cone", 2.4, 0.6, 0.85, "#f97316", "#f8fafc", "cones bloqueio fluxo"],
  ["wall_guardrail", "Guarda-Corpo Metálico", "muros", "wall", "wall_fence", 6.0, 0.25, 1.15, "#64748b", "#e2e8f0", "guarda corpo corrimao"],
  ["wall_sector_divider", "Divisória de Setor", "muros", "wall", "wall_solid", 6.0, 0.35, 0.5, "#6d28d9", "#c4b5fd", "divisoria setor guia"],

  // 5. Paisagismo e Jardins (18)
  ["tree_ipe_yellow", "Ipê Amarelo", "paisagismo", "tree", "tree_bloom", 3.6, 3.6, 5.8, "#eab308", "#7c5838", "ipe amarelo arvore flor"],
  ["tree_ipe_purple", "Ipê Roxo", "paisagismo", "tree", "tree_bloom", 3.6, 3.6, 5.8, "#9333ea", "#7c5838", "ipe roxo arvore vinkulo"],
  ["tree_ipe_pink", "Ipê Rosa", "paisagismo", "tree", "tree_bloom", 3.5, 3.5, 5.6, "#ec4899", "#7c5838", "ipe rosa arvore flor"],
  ["tree_palm_imperial", "Palmeira Imperial", "paisagismo", "tree", "tree_palm", 3.2, 3.2, 8.8, "#3e8244", "#9c8f7d", "palmeira imperial entrada"],
  ["tree_palm_royal", "Palmeira Real Compacta", "paisagismo", "tree", "tree_palm", 2.6, 2.6, 6.2, "#4a8f4e", "#8f816f", "palmeira real paisagismo"],
  ["tree_canopy_shade", "Árvore Frondosa de Sombra", "paisagismo", "tree", "tree_round", 4.6, 4.6, 6.6, "#3f7d44", "#6e5135", "arvore sombra copa grande"],
  ["tree_medium", "Árvore Média Ornamental", "paisagismo", "tree", "tree_round", 3.0, 3.0, 5.0, "#4f8b4b", "#7a5b3c", "arvore media verde"],
  ["tree_compact", "Árvore de Copa Compacta", "paisagismo", "tree", "tree_round", 2.2, 2.2, 3.8, "#5d9954", "#7a5b3c", "arvore pequena calcada"],
  ["tree_cypress", "Cipreste Ornamental", "paisagismo", "tree", "tree_cypress", 1.8, 1.8, 5.6, "#2e6338", "#6b4f35", "cipreste pinheiro estreito"],
  ["tree_shrub_round", "Arbusto Esférico", "paisagismo", "tree", "tree_round", 1.4, 1.4, 1.3, "#4d8a4b", "#6aa862", "arbusto bola jardim"],
  ["planter_rect", "Canteiro Retangular 7 m", "paisagismo", "planter", "planter_box", 7.0, 2.0, 0.45, "#b8c0b8", "#558b4e", "canteiro grama jardim"],
  ["planter_island", "Ilha Ajardinada Central", "paisagismo", "planter", "planter_box", 8.0, 3.2, 0.5, "#cbd5e1", "#4b8547", "ilha canteiro central"],
  ["planter_flowerbed", "Canteiro Florido Entrada", "paisagismo", "planter", "planter_box", 5.5, 2.2, 0.55, "#d6ccc2", "#a855f7", "canteiro flores entrada"],
  ["planter_concrete_pot", "Vaso Ornamental Grande", "paisagismo", "planter", "planter_box", 1.4, 1.4, 1.1, "#cbd5e1", "#4f8b4b", "vaso concreto planta"],
  ["planter_lawn", "Gramado Decorativo 10x6 m", "paisagismo", "planter", "planter_box", 10.0, 6.0, 0.12, "#5c8c50", "#73a862", "gramado area verde"],
  ["garden_fountain", "Espelho d'Água / Fonte", "paisagismo", "planter", "fountain", 5.0, 5.0, 0.9, "#cbd5e1", "#38bdf8", "fonte agua espelho jardim"],
  ["garden_bench_wood", "Banco de Praça Madeira", "paisagismo", "planter", "bench", 2.4, 0.9, 0.9, "#8c5a36", "#334155", "banco madeira praca descanso"],
  ["garden_bench_concrete", "Banco de Concreto Moderno", "paisagismo", "planter", "bench", 2.8, 0.95, 0.65, "#cbd5e1", "#64748b", "banco concreto convivencia"],

  // 6. Iluminação e Energia (12)
  ["lamp_led_single", "Poste Simples LED", "iluminacao", "lamp", "lamp_single", 0.5, 0.5, 6.2, "#475569", "#fef08a", "poste luz led iluminacao"],
  ["lamp_led_double", "Poste Duplo Central", "iluminacao", "lamp", "lamp_double", 1.4, 0.5, 6.8, "#334155", "#fef08a", "poste duplo iluminacao corredor"],
  ["lamp_solar", "Poste Solar Autônomo", "iluminacao", "lamp", "lamp_single", 0.7, 0.7, 6.0, "#1e3a5f", "#38bdf8", "poste solar placa energia"],
  ["lamp_flood_tower", "Torre de Refletores", "iluminacao", "lamp", "lamp_tower", 1.4, 1.4, 10.5, "#334155", "#fff7d6", "torre refletor holofote"],
  ["lamp_bollard_light", "Balizador Luminoso de Piso", "iluminacao", "lamp", "bollard", 0.4, 0.4, 1.0, "#1e293b", "#fde68a", "balizador luz jardim caminho"],
  ["lamp_colonial", "Luminária Colonial", "iluminacao", "lamp", "lamp_single", 0.55, 0.55, 4.2, "#1f2937", "#fed7aa", "luminaria colonial classica"],
  ["lamp_cctv", "Poste com Câmera CFTV", "iluminacao", "lamp", "lamp_single", 0.55, 0.55, 5.8, "#475569", "#38bdf8", "camera seguranca cftv poste"],
  ["ev_charger_single", "Carregador Elétrico EV Simples", "iluminacao", "lamp", "ev_charger", 0.8, 0.7, 1.9, "#0f172a", "#22c55e", "carregador carro eletrico ev"],
  ["ev_charger_double", "Estação Carregamento EV Dupla", "iluminacao", "lamp", "ev_charger", 1.5, 0.8, 2.1, "#0f172a", "#38bdf8", "estacao eletrica ev rapida"],
  ["energy_solar_ground", "Painel Solar de Solo", "iluminacao", "building", "solar_canopy", 4.5, 2.5, 1.8, "#1e3a5f", "#60a5fa", "painel solar fotovoltaico"],
  ["energy_panel_box", "Quadro Elétrico Protegido", "iluminacao", "building", "booth", 1.6, 0.9, 1.9, "#64748b", "#f59e0b", "quadro eletrico disjuntor"],
  ["lamp_pathway_pair", "Par de Luminárias de Jardim", "iluminacao", "lamp", "lamp_double", 3.0, 0.5, 2.6, "#334155", "#fde68a", "luminaria jardim par"],

  // 7. Sinalização e Apoio (12)
  ["sign_entry", "Placa de Entrada", "sinalizacao", "sign", "sign_post", 2.2, 0.35, 2.7, "#16a34a", "#f8fafc", "placa entrada acesso"],
  ["sign_exit", "Placa de Saída", "sinalizacao", "sign", "sign_post", 2.2, 0.35, 2.7, "#2563eb", "#f8fafc", "placa saida acesso"],
  ["sign_pcd", "Placa Vaga PCD", "sinalizacao", "sign", "sign_post", 1.4, 0.3, 2.5, "#1d4ed8", "#ffffff", "placa pcd acessivel"],
  ["sign_senior", "Placa Vaga Idoso 60+", "sinalizacao", "sign", "sign_post", 1.4, 0.3, 2.5, "#3b82f6", "#ffffff", "placa idoso preferencial"],
  ["sign_visitors", "Placa Visitantes", "sinalizacao", "sign", "sign_post", 2.0, 0.3, 2.6, "#7c3aed", "#ffffff", "placa visitantes acolhimento"],
  ["sign_speed_10", "Placa Velocidade 10 km/h", "sinalizacao", "sign", "sign_post", 1.2, 0.3, 2.5, "#f8fafc", "#dc2626", "placa velocidade 10 limite"],
  ["sign_no_park", "Placa Proibido Estacionar", "sinalizacao", "sign", "sign_post", 1.2, 0.3, 2.5, "#dc2626", "#ffffff", "placa proibido estacionar"],
  ["sign_sector", "Placa Indicadora de Setor", "sinalizacao", "sign", "totem", 1.8, 0.45, 3.2, "#1e293b", "#8b5cf6", "placa setor direcional"],
  ["sign_directional_totem", "Totem Direcional Iluminado", "sinalizacao", "sign", "totem", 1.4, 0.55, 3.6, "#0f172a", "#a78bfa", "totem direcional mapa"],
  ["sign_convex_mirror", "Espelho Convexo de Curva", "sinalizacao", "sign", "sign_post", 1.0, 0.4, 2.6, "#f97316", "#e2e8f0", "espelho convexo curva seguranca"],
  ["support_bike_rack", "Bicicletário 6 Vagas", "sinalizacao", "planter", "bike_rack", 4.2, 2.0, 0.9, "#475569", "#94a3b8", "bicicletario bike bicicletas"],
  ["support_trash_set", "Conjunto Lixeiras Seletivas", "sinalizacao", "planter", "trash_set", 2.8, 0.9, 1.2, "#334155", "#22c55e", "lixeira coleta seletiva reciclagem"],

  // 8. Veículos e Referência (9)
  ["veh_hatch", "Carro Hatch Referência", "veiculos", "building", "car", 2.0, 4.1, 1.5, "#64748b", "#cbd5e1", "carro hatch veiculo referencia"],
  ["veh_sedan", "Carro Sedan Referência", "veiculos", "building", "car", 2.1, 4.6, 1.5, "#3b82f6", "#e2e8f0", "carro sedan veiculo"],
  ["veh_suv", "SUV Familiar Referência", "veiculos", "building", "car", 2.2, 4.8, 1.85, "#1e293b", "#94a3b8", "suv carro grande"],
  ["veh_pickup", "Picape / Utilitário", "veiculos", "building", "car", 2.2, 5.2, 1.9, "#9a3412", "#cbd5e1", "picape caminhonete utilitario"],
  ["veh_van", "Van Comunitária", "veiculos", "building", "van", 2.3, 5.8, 2.4, "#f8fafc", "#7c3aed", "van transporte igreja"],
  ["veh_bus", "Ônibus de Caravana", "veiculos", "building", "bus", 2.6, 11.5, 3.3, "#e2e8f0", "#4f46e5", "onibus caravana excursao"],
  ["veh_moto", "Motocicleta Referência", "veiculos", "building", "moto", 0.95, 2.2, 1.2, "#dc2626", "#1e293b", "moto motocicleta"],
  ["veh_ambulance", "Viatura de Apoio / Emergência", "veiculos", "building", "van", 2.3, 5.6, 2.5, "#ffffff", "#ef4444", "ambulancia emergencia apoio"],
  ["veh_service_cart", "Carrinho Elétrico de Apoio", "veiculos", "building", "moto", 1.5, 2.8, 1.85, "#e2e8f0", "#22c55e", "carrinho apoio transporte idoso"],
];

export const STUDIO_MODELS: readonly CatalogModelItem[] = RAW_CATALOG.map(
  ([
    key,
    name,
    category,
    kind,
    shapeType,
    width,
    depth,
    height,
    color,
    accentColor,
    tags,
  ]) => ({
    key,
    name,
    category,
    kind,
    shapeType,
    width,
    depth,
    height,
    color,
    accentColor,
    defaultPriceCents: ({ igreja: 990, coberturas: 990, circulacao: 290, muros: 590, paisagismo: 590, iluminacao: 790, sinalizacao: 290, veiculos: 990 })[category],
    tags: tags.split(" ").filter(Boolean),
  }),
);

export const PARKING_SHOP_CATEGORIES = [...new Set([...accessoryGroups.map(group => group.category), ...CATALOG_CATEGORIES.map(group => group.label)])];

export type ParkingShopItem = {
  id: string;
  name: string;
  description?: string;
  symbol: string;
  category: string;
  price: number;
  kind: SceneKind;
  model?: string;
  finish: Pick<SceneObject, "width" | "depth" | "height" | "color">;
};

export const PARKING_SHOP_ITEMS: readonly ParkingShopItem[] = [
  {
    id: "cone",
    name: "Cone refletivo",
    description: "Delimite o tráfego e as áreas de manutenção.",
    symbol: "🚧",
    category: "Sinalização",
    price: 290,
    kind: "sign",
    finish: { width: 0.85, depth: 0.85, height: 1.2, color: "#f57c26" },
  },
  {
    id: "placa-direcional",
    name: "Placa direcional",
    description: "Indique rotas, setores e acessos.",
    symbol: "🪧",
    category: "Sinalização",
    price: 290,
    kind: "sign",
    finish: { width: 2.5, depth: 0.25, height: 2.8, color: "#246990" },
  },
  {
    id: "banco",
    name: "Banco de praça",
    description: "Crie um ponto de descanso nas áreas de pedestres.",
    symbol: "🪑",
    category: "Paisagismo",
    price: 590,
    kind: "planter",
    finish: { width: 2.7, depth: 0.8, height: 1, color: "#97633c" },
  },
  {
    id: "palmeira",
    name: "Palmeira imperial",
    description: "Marque entradas e passeios com uma árvore alta.",
    symbol: "🌴",
    category: "Paisagismo",
    price: 590,
    kind: "tree",
    finish: { width: 3.8, depth: 3.8, height: 7.5, color: "#487a3e" },
  },
  {
    id: "jardineira",
    name: "Jardineira florida",
    description: "Separe caminhos com um canteiro baixo.",
    symbol: "🌼",
    category: "Paisagismo",
    price: 590,
    kind: "planter",
    finish: { width: 3.6, depth: 1.5, height: 0.55, color: "#937254" },
  },
  {
    id: "cancela",
    name: "Cancela de acesso",
    description: "Destaque o ponto de entrada para veículos.",
    symbol: "🚗",
    category: "Estruturas",
    price: 990,
    kind: "gate",
    finish: { width: 5.6, depth: 0.7, height: 1.35, color: "#da5450" },
  },
  {
    id: "guarita",
    name: "Guarita de portaria",
    description: "Sinalize o posto da equipe do estacionamento.",
    symbol: "🏠",
    category: "Estruturas",
    price: 990,
    kind: "building",
    finish: { width: 3.8, depth: 3, height: 3, color: "#60788c" },
  },
  ...STUDIO_MODELS.map(item => ({ id: item.key, name: item.name, category: CATALOG_CATEGORIES.find(c => c.id === item.category)!.label, kind: item.kind, price: item.defaultPriceCents, symbol: "◇", finish: { width: item.width, depth: item.depth, height: item.height, color: item.color } })),
  ...accessoryGroups.flatMap(({ items, category, symbol, price }) =>
    items.map(([id, name, model, width, depth, height, color]) => ({
      id, name, model, category, symbol, price,
      kind: accessoryKinds[model],
      finish: { width, depth, height, color },
    })),
  ),
];

const parkingShopById = new Map(PARKING_SHOP_ITEMS.map((item) => [item.id, item]));
export function parkingShopItem(id: unknown) {
  return typeof id === "string" ? parkingShopById.get(id) : undefined;
}

export type ParkingShopStatus = {
  mode: "free" | "paid";
  available: boolean;
  canManagePricing: boolean;
  owned: string[];
  pending: string[];
};

export type SceneSector = {
  id: string;
  dbId?: number;
  name: string;
  color: string;
};
export const SCENE_SHAPES = [
  "rectangle",
  "l-shape",
  "u-shape",
  "t-shape",
  "arena",
  "corner-cut",
] as const;
export type ParkingShape = (typeof SCENE_SHAPES)[number];
export const SCENE_SHAPE_LABELS: Record<ParkingShape, string> = {
  rectangle: "Retangular clássico",
  "l-shape": "Formato em L",
  "u-shape": "Formato em U (Pátio)",
  "t-shape": "Formato em T",
  arena: "Arena / Cinema (Chanfrado)",
  "corner-cut": "Esquina recortada",
};

export const GRAPHIC_THEMES = [
  "asphalt",
  "concrete",
  "cinema",
  "blueprint",
  "eco",
] as const;
export type GraphicTheme = (typeof GRAPHIC_THEMES)[number];
export const GRAPHIC_THEME_PRESETS: Record<
  GraphicTheme,
  { label: string; ground: string; light: number; sky: string; line: string }
> = {
  asphalt: {
    label: "Asfalto padrão",
    ground: "#424753",
    light: 1,
    sky: "#f1f1f8",
    line: "#f2f2ee",
  },
  concrete: {
    label: "Concreto claro",
    ground: "#8c939e",
    light: 1.25,
    sky: "#f6f7fb",
    line: "#ffffff",
  },
  cinema: {
    label: "Sala de Cinema / Noite",
    ground: "#1d1b2e",
    light: 0.78,
    sky: "#141225",
    line: "#c4b5fd",
  },
  blueprint: {
    label: "Planta Técnica (CAD)",
    ground: "#16355c",
    light: 1.15,
    sky: "#0f2440",
    line: "#93c5fd",
  },
  eco: {
    label: "Pátio Arborizado",
    ground: "#4d594a",
    light: 1.15,
    sky: "#eef5ec",
    line: "#f4f7f2",
  },
};

export type ParkingScene = {
  schema: 1;
  name: string;
  width: number;
  depth: number;
  ground: string;
  light: number;
  angle: number;
  shape?: ParkingShape;
  graphic?: GraphicTheme;
  sectors: SceneSector[];
  objects: SceneObject[];
};
export type SceneSpace = {
  id: number;
  codigo: string;
  tipo: string;
  setor_id: number;
  setor_nome: string;
  setor_cor: string;
  posicao_x: number;
  posicao_y: number;
  scene_key?: string | null;
};
const color = /^#[0-9a-f]{6}$/i;
const key = /^[a-zA-Z0-9_-]{1,80}$/;

export function getParkingShapePolygon(
  width: number,
  depth: number,
  shape: ParkingShape = "rectangle",
): Array<[number, number]> {
  const w = width;
  const d = depth;
  switch (shape) {
    case "l-shape":
      return [
        [0, 0],
        [w * 0.62, 0],
        [w * 0.62, d * 0.42],
        [w, d * 0.42],
        [w, d],
        [0, d],
      ];
    case "u-shape":
      return [
        [0, 0],
        [w * 0.32, 0],
        [w * 0.32, d * 0.4],
        [w * 0.68, d * 0.4],
        [w * 0.68, 0],
        [w, 0],
        [w, d],
        [0, d],
      ];
    case "t-shape":
      return [
        [0, 0],
        [w, 0],
        [w, d * 0.46],
        [w * 0.76, d * 0.46],
        [w * 0.76, d],
        [w * 0.24, d],
        [w * 0.24, d * 0.46],
        [0, d * 0.46],
      ];
    case "arena": {
      const c = Math.min(w, d) * 0.18;
      return [
        [c, 0],
        [w - c, 0],
        [w, c],
        [w, d - c * 0.5],
        [w - c * 0.5, d],
        [c * 0.5, d],
        [0, d - c * 0.5],
        [0, c],
      ];
    }
    case "corner-cut": {
      const c = Math.min(w, d) * 0.3;
      return [
        [0, 0],
        [w - c, 0],
        [w, c],
        [w, d],
        [0, d],
      ];
    }
    default:
      return [
        [0, 0],
        [w, 0],
        [w, d],
        [0, d],
      ];
  }
}

export function isPointInsideShape(
  x: number,
  y: number,
  width: number,
  depth: number,
  shape: ParkingShape = "rectangle",
): boolean {
  if (x < 0 || y < 0 || x > width || y > depth) return false;
  if (shape === "rectangle") return true;
  const poly = getParkingShapePolygon(width, depth, shape);
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
export function newSceneObject(
  kind: SceneKind,
  id: string,
  x = 12,
  y = 12,
): SceneObject {
  const sizes: Record<SceneKind, number[]> = {
    space: [3, 5.5, 0.04],
    road: [14, 7, 0.03],
    tree: [3, 3, 5],
    planter: [7, 2, 0.4],
    lamp: [0.35, 0.35, 6],
    sign: [2, 0.25, 2.5],
    gate: [5, 0.3, 1.5],
    building: [9, 7, 4],
    wall: [8, 0.4, 1.5],
    crosswalk: [5, 3, 0.05],
    arrow: [1.2, 3, 0.06],
  };
  const [width, depth, height] = sizes[kind];
  return {
    id,
    kind,
    name: SCENE_LABELS[kind],
    x,
    y,
    width,
    depth,
    height,
    rotation: 0,
    color:
      kind === "tree" || kind === "planter"
        ? "#54864b"
        : kind === "road"
          ? "#454a55"
          : "#e4e7ee",
    locked: false,
    ...(kind === "space" ? { spaceType: "COMUM" } : {}),
  };
}
export function seedParkingScene(
  spaces: SceneSpace[],
  sectors: { id: number; nome: string; cor: string }[] = [],
): ParkingScene {
  const groups = new Map<number, SceneSector>();
  sectors.forEach((s) =>
    groups.set(s.id, {
      id: `s${s.id}`,
      dbId: s.id,
      name: s.nome,
      color: s.cor,
    }),
  );
  spaces.forEach((s) =>
    groups.set(s.setor_id, {
      id: `s${s.setor_id}`,
      dbId: s.setor_id,
      name: s.setor_nome,
      color: s.setor_cor || "#5b2fc4",
    }),
  );
  const objects: SceneObject[] = [];
  let offset = 8,
    extent = 40;
  for (const sector of groups.values()) {
    const rows = spaces.filter((s) => s.setor_id === sector.dbId);
    const custom =
      new Set(rows.map((s) => `${s.posicao_x},${s.posicao_y}`)).size ===
      rows.length;
    let bottom = offset + 12;
    rows.forEach((s, i) => {
      const x = custom ? s.posicao_x * 0.1 + 8 : 8 + (i % 8) * 4;
      const y = custom
        ? s.posicao_y * 0.1 + offset
        : offset + Math.floor(i / 8) * 13;
      objects.push({
        ...newSceneObject("space", `v${s.id}`, x, y),
        name: s.codigo,
        spaceId: s.id,
        sectorId: sector.id,
        spaceType: s.tipo,
      });
      bottom = Math.max(bottom, y + 8);
      extent = Math.max(extent, x + 8);
    });
    offset = bottom + 8;
  }
  const width = Math.min(1400, extent),
    depth = Math.min(1400, Math.max(32, offset));
  // A light, editable perimeter gives imported layouts context without moving bays.
  for (let y = 6; y < depth - 5; y += 12)
    for (const x of [2.5, width - 2.5]) {
      objects.push({
        ...newSceneObject("planter", `garden-${objects.length}`, x, y),
        width: 3,
        depth: 7,
        color: "#b8c0b8",
      });
      objects.push({
        ...newSceneObject("tree", `tree-${objects.length}`, x, y),
        width: 2.8,
        depth: 2.8,
      });
    }
  objects.push(
    {
      ...newSceneObject("gate", "entry", width / 2, depth - 2),
      name: "ENTRADA",
      color: "#ece6cf",
    },
    {
      ...newSceneObject("crosswalk", "walk", width / 2, depth - 6),
      width: 6,
      depth: 2,
    },
  );
  for (const x of [6, width - 6])
    objects.push({
      ...newSceneObject("lamp", `lamp-${objects.length}`, x, depth - 5),
      color: "#596477",
    });
  return {
    schema: 1,
    name: "Estacionamento",
    width,
    depth,
    ground: "#424753",
    light: 1,
    angle: 35,
    sectors: [...groups.values()],
    objects,
  };
}
export function sceneBounds(o: SceneObject) {
  const r = (o.rotation * Math.PI) / 180;
  return {
    x:
      (Math.abs(Math.cos(r)) * o.width) / 2 +
      (Math.abs(Math.sin(r)) * o.depth) / 2,
    y:
      (Math.abs(Math.sin(r)) * o.width) / 2 +
      (Math.abs(Math.cos(r)) * o.depth) / 2,
  };
}
export function parkingDragIds(selected: string[], id: string, additive: boolean) {
  if (selected.includes(id)) return selected;
  return additive ? [...selected, id] : [id];
}

export type SceneScreenBox = { left: number; top: number; width: number; height: number };

export function sceneScreenBox(x: number, y: number, clientX: number, clientY: number): SceneScreenBox {
  return {
    left: Math.min(x, clientX),
    top: Math.min(y, clientY),
    width: Math.abs(clientX - x),
    height: Math.abs(clientY - y),
  };
}

export function parkingGroupOffset(scene: ParkingScene, objects: SceneObject[], dx: number, dy: number) {
  let left = -Infinity, right = Infinity, top = -Infinity, bottom = Infinity;
  for (const object of objects) {
    const { x, y } = sceneBounds(object);
    left = Math.max(left, Math.min(0, x - object.x));
    right = Math.min(right, Math.max(0, scene.width - x - object.x));
    top = Math.max(top, Math.min(0, y - object.y));
    bottom = Math.min(bottom, Math.max(0, scene.depth - y - object.y));
  }
  return {
    x: Math.max(left, Math.min(right, dx)),
    y: Math.max(top, Math.min(bottom, dy)),
  };
}

export const PARKING_ORIENTATIONS = [
  0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330,
];

export function parkingRotation(angle: number) {
  return ((angle % 360) + 360) % 360;
}

export function sceneObjectsOverlap(a: SceneObject, b: SceneObject) {
  // Separating-axis test: rotated bays may touch, but must not overlap.
  const axes = [a.rotation, a.rotation + 90, b.rotation, b.rotation + 90].map(
    (d) => ({
      x: Math.cos((d * Math.PI) / 180),
      y: Math.sin((d * Math.PI) / 180),
    }),
  );
  const radius = (o: SceneObject, v: { x: number; y: number }) => {
    const r = (o.rotation * Math.PI) / 180;
    return (
      (Math.abs(v.x * Math.cos(r) + v.y * Math.sin(r)) * o.width) / 2 +
      (Math.abs(-v.x * Math.sin(r) + v.y * Math.cos(r)) * o.depth) / 2
    );
  };
  return axes.every(
    (v) =>
      Math.abs((a.x - b.x) * v.x + (a.y - b.y) * v.y) <
      radius(a, v) + radius(b, v) - 0.02,
  );
}
export type ParkingSceneIssue = {
  type: "bounds" | "overlap";
  objects: SceneObject[];
  message: string;
};

export function parkingSceneIssues(scene: ParkingScene, limit: number): ParkingSceneIssue[] {
  const errors: ParkingSceneIssue[] = [];
  const bays = scene.objects.filter((o) => o.kind === "space");
  const shape = scene.shape || "rectangle";
  for (const o of scene.objects) {
    const b = sceneBounds(o);
    if (
      o.x - b.x < 0 ||
      o.y - b.y < 0 ||
      o.x + b.x > scene.width ||
      o.y + b.y > scene.depth ||
      (shape !== "rectangle" &&
        !isPointInsideShape(o.x, o.y, scene.width, scene.depth, shape))
    ) {
      errors.push({
        type: "bounds",
        objects: [o],
        message: `${o.name}: fora dos limites do formato do terreno.`,
      });
      if (errors.length >= limit) return errors;
    }
  }
  for (let i = 0; i < bays.length; i++)
    for (let j = i + 1; j < bays.length; j++)
      if (sceneObjectsOverlap(bays[i], bays[j])) {
        errors.push({
          type: "overlap",
          objects: [bays[i], bays[j]],
          message: `Vagas ${bays[i].name} e ${bays[j].name} sobrepostas.`,
        });
        if (errors.length >= limit) return errors;
      }
  return errors;
}

export function sceneIssues(scene: ParkingScene): string[] {
  return parkingSceneIssues(scene, 30).map((issue) => issue.message);
}

export type MatrixGeneratorConfig = {
  sectorId: string;
  prefix: string;
  startIndex: number;
  rows: number;
  cols: number;
  spaceType: "COMUM" | "RESERVADA" | "IDOSO" | "PCD";
  angle: number;
  startX: number;
  startY: number;
  gapX: number;
  gapY: number;
  spaceWidth?: number;
  spaceDepth?: number;
  addAisleRoad?: boolean;
};

export function normalizeAngle(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod * 10) / 10;
}

export function generateSpaceMatrix(
  scene: ParkingScene,
  config: MatrixGeneratorConfig,
): { scene: ParkingScene; addedIds: string[] } {
  const used = new Set(
    scene.objects.filter((o) => o.kind === "space").map((o) => o.name),
  );
  const cleanPrefix =
    config.prefix
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 8) || "A";
  let num = Math.max(1, Math.floor(config.startIndex || 1));
  const rows = Math.max(1, Math.min(20, Math.floor(config.rows || 1)));
  const cols = Math.max(1, Math.min(30, Math.floor(config.cols || 1)));
  const bayW = Math.max(2, Math.min(8, Number(config.spaceWidth) || 3));
  const bayD = Math.max(3.5, Math.min(14, Number(config.spaceDepth) || 5.5));
  const angle = normalizeAngle(Number(config.angle) || 0);
  const rad = (angle * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));

  // Minimum horizontal pitch along X that guarantees zero OBB overlap at any angle
  const minPitchX = Math.min(
    absCos > 0.05 ? bayW / absCos : Infinity,
    absSin > 0.05 ? bayD / absSin : Infinity,
  );
  const boundX = (absCos * bayW) / 2 + (absSin * bayD) / 2;
  const boundY = (absSin * bayW) / 2 + (absCos * bayD) / 2;
  const stepX = Math.max(minPitchX + 0.15, minPitchX + Math.max(0, config.gapX ?? 0.4));
  const stepY = Math.max(boundY * 2 + 1.2, boundY * 2 + Math.max(0, config.gapY ?? 6.2));

  const rowSpanX = (cols - 1) * stepX + boundX * 2;
  const blockSpanY = (rows - 1) * stepY + boundY * 2;
  const nextWidth = Math.min(
    1400,
    Math.max(scene.width, Math.ceil(rowSpanX + 3)),
  );
  const nextDepth = Math.min(
    1400,
    Math.max(scene.depth, Math.ceil(blockSpanY + 3)),
  );
  const maxStartX = Math.max(boundX + 1, nextWidth - boundX - 1 - (cols - 1) * stepX);
  const maxStartY = Math.max(boundY + 1, nextDepth - boundY - 1 - (rows - 1) * stepY);
  const originX = Math.max(boundX + 1, Math.min(config.startX, maxStartX));
  const originY = Math.max(boundY + 1, Math.min(config.startY, maxStartY));

  const added: SceneObject[] = [];
  const addedIds: string[] = [];

  for (let r = 0; r < rows; r++) {
    const y = originY + r * stepY;
    if (config.addAisleRoad && r > 0) {
      const roadY = originY + (r - 0.5) * stepY;
      const roadW = Math.min(nextWidth - 4, (cols - 1) * stepX + boundX * 2 + 2);
      const roadX = Math.min(
        nextWidth - roadW / 2 - 1,
        Math.max(roadW / 2 + 1, originX + ((cols - 1) * stepX) / 2),
      );
      added.push({
        ...newSceneObject("road", crypto.randomUUID(), roadX, roadY),
        name: `Corredor ${cleanPrefix}${r}`,
        width: Math.round(roadW * 10) / 10,
        depth: Math.max(3.6, Math.round((stepY - boundY * 2 - 0.4) * 10) / 10),
      });
    }
    for (let c = 0; c < cols; c++) {
      while (used.has(`${cleanPrefix}${String(num).padStart(2, "0")}`)) num++;
      const code = `${cleanPrefix}${String(num++).padStart(2, "0")}`.slice(0, 12);
      used.add(code);
      const x = originX + c * stepX;
      const id = crypto.randomUUID();
      addedIds.push(id);
      added.push({
        ...newSceneObject("space", id, Math.round(x * 10) / 10, Math.round(y * 10) / 10),
        name: code,
        width: bayW,
        depth: bayD,
        sectorId: config.sectorId,
        spaceType: config.spaceType,
        rotation: angle,
      });
    }
  }
  return {
    scene: {
      ...scene,
      width: nextWidth,
      depth: nextDepth,
      objects: [...scene.objects, ...added],
    },
    addedIds,
  };
}

export function autoRenumberSpaces(
  scene: ParkingScene,
  targetIds: string[],
  prefix: string,
  startIndex = 1,
): ParkingScene {
  const cleanPrefix =
    prefix
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 8) || "A";
  const targetSet = new Set(targetIds);
  const used = new Set(
    scene.objects
      .filter((o) => o.kind === "space" && !targetSet.has(o.id))
      .map((o) => o.name),
  );
  const targets = scene.objects
    .filter((o) => o.kind === "space" && targetSet.has(o.id) && !o.locked)
    .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
  let num = Math.max(1, Math.floor(startIndex));
  const nextNames = new Map<string, string>();
  for (const t of targets) {
    while (used.has(`${cleanPrefix}${String(num).padStart(2, "0")}`)) num++;
    const code = `${cleanPrefix}${String(num++).padStart(2, "0")}`.slice(0, 12);
    used.add(code);
    nextNames.set(t.id, code);
  }
  return {
    ...scene,
    objects: scene.objects.map((o) =>
      nextNames.has(o.id) ? { ...o, name: nextNames.get(o.id)! } : o,
    ),
  };
}

export function fitSceneToObjects(scene: ParkingScene, margin = 6): ParkingScene {
  if (!scene.objects.length) return scene;
  const shape = scene.shape || "rectangle";
  let maxX = 24,
    maxY = 24;
  for (const o of scene.objects) {
    const b = sceneBounds(o);
    maxX = Math.max(maxX, Math.ceil(o.x + b.x + margin));
    maxY = Math.max(maxY, Math.ceil(o.y + b.y + margin));
  }
  const width = Math.min(1400, Math.max(20, maxX));
  const depth = Math.min(1400, Math.max(20, maxY));
  const targetX = width * 0.45;
  const targetY = depth * 0.68;
  const objects = scene.objects.map((o) => {
    const b = sceneBounds(o);
    let nx = Math.max(b.x + 0.5, Math.min(width - b.x - 0.5, o.x));
    let ny = Math.max(b.y + 0.5, Math.min(depth - b.y - 0.5, o.y));
    if (shape !== "rectangle") {
      for (let step = 0; step < 30; step++) {
        if (isPointInsideShape(nx, ny, width, depth, shape)) break;
        nx = Math.round((nx + (targetX - nx) * 0.18) * 10) / 10;
        ny = Math.round((ny + (targetY - ny) * 0.18) * 10) / 10;
      }
    }
    return nx === o.x && ny === o.y ? o : { ...o, x: nx, y: ny };
  });
  return {
    ...scene,
    width,
    depth,
    objects,
  };
}
export function parseParkingScene(value: unknown): ParkingScene {
  if (!value || typeof value !== "object") throw new Error("Cenário inválido.");
  const s = value as ParkingScene;
  const number = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const text = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (
    s.schema !== 1 ||
    !text(s.name, 80) ||
    !number(s.width, 10, 1400) ||
    !number(s.depth, 10, 1400) ||
    typeof s.ground !== "string" ||
    !color.test(s.ground) ||
    !number(s.light, 0.4, 2) ||
    !number(s.angle, 0, 360) ||
    (s.shape !== undefined && !SCENE_SHAPES.includes(s.shape)) ||
    (s.graphic !== undefined && !GRAPHIC_THEMES.includes(s.graphic)) ||
    !Array.isArray(s.sectors) ||
    s.sectors.length > 100 ||
    !Array.isArray(s.objects) ||
    s.objects.length > 1500
  )
    throw new Error(
      "Revise o terreno e o limite de 1.500 elementos / 100 setores.",
    );
  const sectors = new Set<string>(),
    dbSectors = new Set<number>();
  for (const t of s.sectors) {
    if (
      !t ||
      typeof t.id !== "string" ||
      !key.test(t.id) ||
      sectors.has(t.id) ||
      !text(t.name, 40) ||
      typeof t.color !== "string" ||
      !color.test(t.color) ||
      (t.dbId !== undefined &&
        (!Number.isSafeInteger(t.dbId) || t.dbId <= 0 || dbSectors.has(t.dbId)))
    )
      throw new Error("Setor inválido ou repetido.");
    sectors.add(t.id);
    if (t.dbId) dbSectors.add(t.dbId);
  }
  if (
    new Set(s.sectors.map((t) => t.name.trim().toLocaleLowerCase())).size !==
    s.sectors.length
  )
    throw new Error("Os nomes dos setores devem ser únicos.");
  const ids = new Set<string>(),
    codes = new Set<string>(),
    dbIds = new Set<number>();
  let count = 0;
  for (const o of s.objects) {
    if (
      !o ||
      typeof o.id !== "string" ||
      !key.test(o.id) ||
      ids.has(o.id) ||
      !SCENE_KINDS.includes(o.kind) ||
      !text(o.name, 60) ||
      !number(o.x, 0, 1400) ||
      !number(o.y, 0, 1400) ||
      !number(o.width, 0.1, 1400) ||
      !number(o.depth, 0.1, 1400) ||
      !number(o.height, 0.01, 30) ||
      !number(o.rotation, 0, 360) ||
      typeof o.color !== "string" ||
      !color.test(o.color) ||
      typeof o.locked !== "boolean" ||
      (o.catalogId !== undefined && parkingShopItem(o.catalogId)?.kind !== o.kind)
    )
      throw new Error("Elemento inválido ou repetido.");
    ids.add(o.id);
    if (o.kind === "space") {
      count++;
      if (
        !o.sectorId ||
        !sectors.has(o.sectorId) ||
        !["COMUM", "RESERVADA", "IDOSO", "PCD"].includes(o.spaceType || "") ||
        !/^[A-Z0-9-]{1,12}$/.test(o.name) ||
        codes.has(o.name) ||
        (o.spaceId !== undefined &&
          (!Number.isSafeInteger(o.spaceId) ||
            o.spaceId <= 0 ||
            dbIds.has(o.spaceId)))
      )
        throw new Error("Revise código único, tipo e setor das vagas.");
      codes.add(o.name);
      if (o.spaceId) dbIds.add(o.spaceId);
    }
  }
  if (count > 500) throw new Error("Use até 500 vagas por cenário.");
  // Copy only supported properties; never persist arbitrary user input.
  return {
    schema: 1,
    name: s.name.trim(),
    width: s.width,
    depth: s.depth,
    ground: s.ground,
    light: s.light,
    angle: s.angle,
    ...(s.shape && s.shape !== "rectangle" ? { shape: s.shape } : {}),
    ...(s.graphic && s.graphic !== "asphalt" ? { graphic: s.graphic } : {}),
    sectors: s.sectors.map((t) => ({
      id: t.id,
      ...(t.dbId ? { dbId: t.dbId } : {}),
      name: t.name.trim(),
      color: t.color,
    })),
    objects: s.objects.map((o) => ({
      id: o.id,
      kind: o.kind,
      name: o.name.trim(),
      x: o.x,
      y: o.y,
      width: o.width,
      depth: o.depth,
      height: o.height,
      rotation: o.rotation,
      color: o.color,
      locked: o.locked,
      ...(o.catalogId ? { catalogId: o.catalogId } : {}),
      ...(o.kind === "space"
        ? {
            sectorId: o.sectorId,
            spaceType: o.spaceType,
            ...(o.spaceId ? { spaceId: o.spaceId } : {}),
          }
        : {}),
    })),
  };
}

export type SceneIssueDetail = {
  id: string;
  kind: "bounds" | "overlap";
  message: string;
  objectIds: string[];
};

export function sceneIssueDetails(scene: ParkingScene): SceneIssueDetail[] {
  return parkingSceneIssues(scene, 30).map(({type, objects, message}) => ({
    id: type + ":" + objects.map(o => o.id).join(":"), kind: type, objectIds: objects.map(o => o.id), message,
  }));
}
