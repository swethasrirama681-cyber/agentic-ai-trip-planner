import { ArrowUpRight, Check, MapPin } from 'lucide-react';
import type { StayOption, StaysResponse } from '../types';

interface StaysPanelProps {
  data: StaysResponse | null;
  loading: boolean;
  error: string | null;
  nights: number;
  selectedId: string | null;
  onSelect: (stay: StayOption) => void;
  onFocusOnMap: (stay: StayOption) => void;
  onRetry: () => void;
}

export function StaysPanel({
  data,
  loading,
  error,
  nights,
  selectedId,
  onSelect,
  onFocusOnMap,
  onRetry,
}: StaysPanelProps) {
  const stays = data?.stays ?? [];

  if (loading) {
    return (
      <div className="divide-y divide-neutral-200">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="py-4 flex items-center justify-between gap-4 animate-pulse">
            <div className="space-y-2 flex-1">
              <div className="h-4 bg-neutral-200 rounded w-44" />
              <div className="h-3 bg-neutral-100 rounded w-60" />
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

  if (stays.length === 0) {
    return (
      <div className="py-10 text-sm text-neutral-500">
        No hotel availability returned for these dates.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200 text-xs text-neutral-500">
        <span>
          {stays.length} stays · {nights} {nights === 1 ? 'night' : 'nights'}
        </span>
        <span>Per night</span>
      </div>

      <div className="divide-y divide-neutral-200">
        {stays.map((stay) => {
          const isSelected = stay.id === selectedId;
          return (
            <div
              key={stay.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                  <button
                    type="button"
                    onClick={() => onFocusOnMap(stay)}
                    className="text-left hover:underline underline-offset-2 truncate cursor-pointer"
                  >
                    {stay.name}
                  </button>
                  {stay.rating != null && (
                    <span className="text-xs font-mono tabular-nums text-neutral-600 shrink-0">
                      {stay.rating.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                  <span>{stay.area}</span>
                  <span aria-hidden="true">·</span>
                  <span>{stay.highlight}</span>
                  <span aria-hidden="true">·</span>
                  <span>{stay.availability}</span>
                </div>
                {stay.pricePerNight > 0 && nights > 1 && (
                  <div className="mt-1 text-xs font-mono tabular-nums text-neutral-500">
                    ${stay.pricePerNight * nights} total est.
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-sm font-semibold font-mono tabular-nums text-neutral-900 mr-1">
                  {stay.pricePerNight > 0 ? `$${stay.pricePerNight}` : 'Live'}
                </span>
                <button
                  type="button"
                  onClick={() => onFocusOnMap(stay)}
                  aria-label={`Show ${stay.name} on map`}
                  className="p-1.5 text-neutral-500 hover:text-neutral-900 border border-neutral-200 rounded-md hover:bg-neutral-50 transition-colors cursor-pointer shrink-0"
                >
                  <MapPin className="w-3.5 h-3.5" />
                </button>
                {stay.bookingUrl && (
                  <a
                    href={stay.bookingUrl}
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
                  onClick={() => onSelect(stay)}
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
