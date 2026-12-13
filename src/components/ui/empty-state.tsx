interface EmptyStateProps {
  icon: string;
  title: string;
  text: string;
  cta?: React.ReactNode;
}

export function EmptyState({ icon, title, text, cta }: EmptyStateProps) {
  return (
    <div className="empty">
      <div className="ic" aria-hidden>
        {icon}
      </div>
      <b className="text-ink">{title}</b>
      <p className="mt-1 text-sm">{text}</p>
      {cta ? <div className="mt-4">{cta}</div> : null}
    </div>
  );
}
