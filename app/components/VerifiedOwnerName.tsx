import {officialBadge} from "../lib/official-badge";
import { HierarchyGlyph } from "./HierarchyMedal";
import "./official-badge.css";
type VerifiedOwnerNameProps = {
  name: string;
  verified?: boolean;
  official?: boolean;
  officialTitle?: string | null;
  className?: string;
};

export default function VerifiedOwnerName({
  name,
  verified = false,
  official=false,
  officialTitle,
  className = "",
}: VerifiedOwnerNameProps) {
  const badge=officialBadge(officialTitle,official);
  const label=badge?.label || "Proprietário verificado";
  return (
    <span className={`verified-owner-name ${className}`.trim()}>
      <span>{name}</span>
      {(verified || badge) && (
        <span
          className="verified-owner-badge"
          data-rank={badge?.tone}
          role="img"
          title={label}
          aria-label={label}
        >
          {badge?.level ? <HierarchyGlyph level={badge.level} /> : <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m7.9 13.7-3.2-3.2 1.4-1.4 1.8 1.8 5.9-5.9 1.4 1.4-7.3 7.3Z" />
          </svg>}
        </span>
      )}
    </span>
  );
}
