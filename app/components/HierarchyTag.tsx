import { formatOfficialTitle, officialBadge } from "../lib/official-badge";
import { HierarchyGlyph } from "./HierarchyMedal";
import "./hierarchy.css";

/** Título com o metal do nível. Funções sem nível (líder, secretaria) ficam neutras. */
export default function HierarchyTag({ title }: { title?: string | null }) {
  const badge = officialBadge(title);
  if (!badge) return null;
  return (
    <span className="hq-tag" data-h={badge.level}>
      {badge.level > 0 && <HierarchyGlyph level={badge.level} />}
      {formatOfficialTitle(title)}
    </span>
  );
}
