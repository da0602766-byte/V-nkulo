/** Decorative placeholders only: no sample names, numbers or fake records. */
export default function InternalSkeleton({ label = "Carregando esta área…", className = "", variant = "cards" }: {
  label?: string; className?: string; variant?: "cards" | "list";
}) {
  return <section className={`internal-skeleton ${className}`} data-motion-skeleton data-vinkulo-content-loading="true" data-skeleton-variant={variant} aria-busy="true" role="status" aria-live="polite">
    <strong className="internal-skeleton-label">{label}</strong>
    <div className="internal-skeleton-visual" aria-hidden="true">
      <div className="internal-skeleton-heading"><i/><i/></div>
      {variant === "cards" && <div className="internal-skeleton-cards">{[0,1,2].map(i => <div key={i}><i/><i/><i/></div>)}</div>}
      <div className="internal-skeleton-list">{[0,1,2].map(i => <div key={i}><i/><span><i/><i/></span><i/></div>)}</div>
    </div>
  </section>;
}
