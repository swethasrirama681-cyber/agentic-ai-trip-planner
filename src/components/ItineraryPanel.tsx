import { MapPin } from 'lucide-react';
import type { ItineraryResponse } from '../types';

interface ItineraryPanelProps {
  data: ItineraryResponse | null;
  loading: boolean;
  error: string | null;
  onStopClick: (query: string) => void;
  onRetry: () => void;
}

export function ItineraryPanel({
  data,
  loading,
  error,
  onStopClick,
  onRetry,
}: ItineraryPanelProps) {
  if (loading) {
    return (
      <div className="space-y-6">
        {[0, 1].map((d) => (
          <div key={d} className="space-y-3 animate-pulse">
            <div className="h-4 bg-neutral-200 rounded w-32" />
            <div className="space-y-2">
              <div className="h-3 bg-neutral-100 rounded w-full" />
              <div className="h-3 bg-neutral-100 rounded w-5/6" />
              <div className="h-3 bg-neutral-100 rounded w-4/6" />
            </div>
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

  if (!data || data.days.length === 0) {
    return (
      <div className="py-10 text-sm text-neutral-500">
        Your day-by-day plan will appear here.
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {data.days.map((day) => (
        <section key={day.day}>
          <div className="flex items-baseline gap-2 pb-2.5 border-b border-neutral-200">
            <h3 className="text-sm font-semibold text-neutral-900">Day {day.day}</h3>
            <span className="text-xs text-neutral-500">{day.label}</span>
          </div>
          <div className="divide-y divide-neutral-100">
            {day.stops.map((stop, idx) => (
              <div
                key={`${day.day}-${idx}`}
                className="py-3 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <span className="text-xs font-mono tabular-nums text-neutral-500 pt-0.5 w-11 shrink-0">
                    {stop.time}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-neutral-900">
                      {stop.title}
                    </div>
                    {stop.note && (
                      <div className="text-xs text-neutral-500 mt-0.5">{stop.note}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStopClick(stop.query)}
                  aria-label={`Locate ${stop.title} on map`}
                  className="p-1.5 text-neutral-400 hover:text-neutral-900 transition-colors shrink-0 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
