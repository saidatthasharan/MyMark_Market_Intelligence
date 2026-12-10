import React from 'react';
import { Info } from 'lucide-react';
import { DEMO_PROVENANCE_NOTICE } from '../../data/demoData';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 pb-6 border-b border-slate-200 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">
          {subtitle}
        </p>
      </div>
      {actions && (
        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          {actions}
        </div>
      )}
    </div>
  );
}

export function DemoDataNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2.5 border border-slate-200 bg-slate-100/80 text-slate-700 rounded-md ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-xs'
      }`}
      role="note"
      aria-label="Demonstration data disclaimer"
    >
      <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        <strong className="font-semibold text-slate-800">Demonstration Dataset:</strong>{' '}
        {DEMO_PROVENANCE_NOTICE}
      </span>
    </div>
  );
}

export function KpiMetricCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  footnote,
  onClick,
}: {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'warning' | 'info' | 'neutral';
  footnote?: string;
  onClick?: () => void;
}) {
  const toneClass =
    deltaTone === 'positive'
      ? 'text-emerald-700'
      : deltaTone === 'negative'
      ? 'text-red-700'
      : deltaTone === 'warning'
      ? 'text-amber-700'
      : deltaTone === 'info'
      ? 'text-blue-700'
      : 'text-slate-600';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left bg-white border border-slate-200 rounded-lg p-5 transition-colors ${
        onClick ? 'hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer' : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums-mono">
        {value}
      </div>
      {(delta || footnote) && (
        <div className="mt-2 flex items-center gap-2 text-xs leading-tight flex-wrap">
          {delta && <span className={`font-medium tabular-nums-mono ${toneClass}`}>{delta}</span>}
          {delta && footnote && <span className="text-slate-300" aria-hidden="true">·</span>}
          {footnote && <span className="text-slate-500">{footnote}</span>}
        </div>
      )}
    </Wrapper>
  );
}

export function SectionPanel({
  title,
  description,
  headerRight,
  children,
  className = '',
  noPadding = false,
}: {
  title: string;
  description?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={`bg-white border border-slate-200 rounded-lg ${className}`}>
      <div className="flex flex-col gap-3 px-5 py-4 border-b border-slate-100 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 leading-snug">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
        </div>
        {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
      </div>
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200/80"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function StatusText({
  label,
  tone,
}: {
  label: string;
  tone: 'positive' | 'warning' | 'negative' | 'info' | 'neutral';
}) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'warning'
      ? 'text-amber-700'
      : tone === 'negative'
      ? 'text-red-700'
      : tone === 'info'
      ? 'text-blue-700'
      : 'text-slate-600';

  return <span className={`text-xs font-medium ${toneClass}`}>{label}</span>;
}

export function EmptyStateBox({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
