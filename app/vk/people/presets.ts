import type { AppIconName } from "../../components/AppIcon";

/** Acessos sugeridos por título, para comunidades que ainda não definiram a hierarquia. */
export const PRESETS: Record<string, string[] | undefined> = {
  "ASPIRANTE": [],
  "LÍDER": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view", "feed.publish"],
  "DIÁCONO": ["visitors.view", "followups.view", "events.view", "ministries.view", "schedules.view", "parking.view", "parking.report"],
  "DIACONISA": ["visitors.view", "followups.view", "events.view", "ministries.view", "schedules.view", "parking.view", "parking.report"],
  "PRESBÍTERO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "feed.publish", "requests.manage"],
  "PRESBÍTERA": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "feed.publish", "requests.manage"],
  "PASTOR": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "parking.view", "feed.publish", "requests.manage"],
  "PASTORA": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "parking.view", "feed.publish", "requests.manage"],
  "COORDENADOR DE MINISTÉRIO": ["visitors.view", "followups.view", "cells.view", "events.view", "ministries.view", "schedules.view", "schedules.manage", "feed.publish"],
  "COORDENADORA DE MINISTÉRIO": ["visitors.view", "followups.view", "cells.view", "events.view", "ministries.view", "schedules.view", "schedules.manage", "feed.publish"],
  "SUPERVISOR DE CÉLULAS": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view"],
  "SUPERVISORA DE CÉLULAS": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view"],
  "GESTOR DE CUIDADO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "requests.manage"],
  "GESTORA DE CUIDADO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "requests.manage"],
};

export const GROUPS: { title: string; icon: AppIconName; permissions: string[] }[] = [
  { title: "Pessoas e cuidado", icon: "people", permissions: ["visitors.view", "visitors.create", "visitors.edit", "visitor.categories.manage", "followups.view", "followups.manage", "cells.view", "requests.manage"] },
  { title: "Agenda e equipes", icon: "cal", permissions: ["events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage"] },
  { title: "Diaconia e apoio", icon: "car", permissions: ["diaconia.view", "diaconia.checklist.update", "diaconia.manage", "diaconia.report", "parking.view", "parking.reserve", "parking.report"] },
  { title: "Comunicação", icon: "mega", permissions: ["feed.publish"] },
];
