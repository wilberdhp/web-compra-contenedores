type Tone = "ok" | "warn" | "danger" | "info" | "neutral" | "primary";

const tones: Record<Tone, string> = {
  ok: "badge-ok",
  warn: "badge-warn",
  danger: "badge-danger",
  info: "badge-info",
  neutral: "badge-neutral",
  primary: "badge-primary",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`badge ${tones[tone]}`}>{children}</span>;
}

export function Panel({ title, children, right }: { title?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="panel">
      {title ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[15.5px] font-bold">{title}</h2>
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}
