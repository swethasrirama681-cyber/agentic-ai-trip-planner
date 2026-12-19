import { useMemo, useState } from 'react';
import { ArrowUpRight, Bus, Check, Plane, TrainFront } from 'lucide-react';
import type { TransitMode, TransitOption, TransitResponse } from '../types';

interface TransitPanelProps {
  data: TransitResponse | null;
  loading: boolean;
  error: string | null;
  travelers: number;
  selectedId: string | null;
  onSelect: (option: TransitOption) => void;
  onRetry: () => void;
}

const MODE_ICON = {
  flight: Plane,
  train: TrainFront,
  bus: Bus,
};

export function TransitPanel({
  data,
  loading,
  error,
  travelers,
  selectedId,
  onSelect,
  onRetry,
}: TransitPanelProps) {
  const [filter, setFilter] = useState<'all' | TransitMode>('all');

  const options = data?.options ?? [];
  const filtered = useMemo(() => {
    if (filter === 'all') return options;
    return options.filter((o) => o.mode === filter);
  }, [options, filter]);

  const counts = useMemo(
    () => ({
      all: options.length,
      flight: options.filter((o) => o.mode === 'flight').length,
      train: options.filter((o) => o.mode === 'train').length,
      bus: options.filter((o) => o.mode === 'bus').length,
    }),
    [options]
  );

  if (loading) {
    return (
      <div className="divide-y divide-neutral-200">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="py-4 flex items-center justify-between gap-4 animate-pulse">
            <div className="space-y-2 flex-1">
              <div className="h-4 bg-neutral-200 rounded w-40" />
              <div className="h-3 bg-neutral-100 rounded w-56" />
            </div>
            <div className="h-5 bg-neutral-200 rounded w-16" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8 text-sm text-neutral-600 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium text-neutral-900 border border-neutral-300 rounded-md hover:bg-neutral-50 cursor-pointer shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  if (options.length === 0) {
    return (
      <div className="py-10 text-sm text-neutral-500">
        No live transit options returned for this route.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-neutral-200">
        <div className="inline-flex items-center gap-0.5 p-1 bg-neutral-100 rounded-lg">
          {(
            [
              { id: 'all', label: `All ${counts.all}` },
              { id: 'flight', label: `Flights ${counts.flight}` },
              { id: 'train', label: `Trains ${counts.train}` },
              { id: 'bus', label: `Buses ${counts.bus}` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                filter === item.id
                  ? 'bg-white text-neutral-900 shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-neutral-500 whitespace-nowrap shrink-0">
          Est. per person
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="py-8 text-sm text-neutral-500">No {filter} options on this route.</div>
      ) : (
        <div className="divide-y divide-neutral-200">
          {filtered.map((opt) => {
            const Icon = MODE_ICON[opt.mode];
            const isSelected = opt.id === selectedId;
            return (
              <div
                key={opt.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                    <Icon className="w-4 h-4 text-neutral-500 shrink-0" />
                    <span className="truncate">{opt.operator}</span>
                    <span className="text-xs font-mono text-neutral-500 shrink-0">
                      {opt.code}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 tabular-nums">
                    <span className="font-mono text-neutral-800">
                      {opt.departTime} – {opt.arriveTime}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {opt.from} → {opt.to}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{opt.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{opt.stops}</span>
                  </div>
                  <div className="mt-1 text-xs text-neutral-500">
                    <span>{opt.availability}</span>
                    {opt.pricePerPerson > 0 && travelers > 1 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          ${opt.pricePerPerson * travelers} for {travelers}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-semibold font-mono tabular-nums text-neutral-900">
                      {opt.pricePerPerson > 0 ? `$${opt.pricePerPerson}` : 'Live'}
                    </div>
                  </div>
                  {opt.bookingUrl && (
                    <a
                      href={opt.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 rounded-md hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      Book
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelect(opt)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-900 bg-neutral-100 hover:bg-neutral-200'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                    {isSelected ? 'Selected' : 'Select'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && data.sources.length > 0 && (
        <div className="pt-4 mt-2 border-t border-neutral-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          <span>Sources:</span>
          {data.sources.slice(0, 4).map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-neutral-900 underline underline-offset-2 truncate max-w-[180px]"
            >
              {src.title || src.url}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
