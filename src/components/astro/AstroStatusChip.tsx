import { normalizeAstroUxdsStatus, type AstroUxdsStatus } from '../../astro/tokens.ts';

interface AstroStatusChipProps {
  status: AstroUxdsStatus | string;
  label: string;
  detail?: string;
  title?: string;
  pulse?: boolean;
  className?: string;
}

export function AstroStatusChip({
  status,
  label,
  detail,
  title,
  pulse = false,
  className = '',
}: AstroStatusChipProps) {
  const normalizedStatus = normalizeAstroUxdsStatus(status);
  const detailText = detail ? String(detail).toUpperCase() : '';

  return (
    <div
      className={`inline-flex h-7 min-w-[92px] max-w-[152px] items-center gap-1.5 rounded border border-astro-border/70 bg-astro-surface/45 px-2 font-mono text-[10px] uppercase tracking-wider text-gray-300 ${className}`}
      title={title}
      data-astro-status-chip="true"
      data-astro-status={normalizedStatus}
      data-astro-status-label={label}
      data-astro-status-detail={detailText}
    >
      <rux-status status={normalizedStatus} className={pulse ? 'animate-pulse' : undefined}></rux-status>
      <span className="shrink-0 text-gray-500">{label}</span>
      {detailText && <span className="min-w-0 truncate text-gray-300">{detailText}</span>}
    </div>
  );
}
