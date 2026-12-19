import { ArrowUpRight, MapPin, Navigation } from 'lucide-react';
import type { MapPlace, PlacesResponse } from '../types';

interface PlacesPanelProps {
  data: PlacesResponse | null;
  mapPlaces: MapPlace[];
  loading: boolean;
  error: string | null;
  onFocusPlace: (place: MapPlace) => void;
  onRouteTo: (place: MapPlace) => void;
  onRetry: () => void;
}

export function PlacesPanel({
  data,
  mapPlaces,
  loading,
  error,
  onFocusPlace,
  onRouteTo,
  onRetry,
}: PlacesPanelProps) {
  const attractions = mapPlaces.filter((p) => p.category === 'place');
  const groundedPlaces = data?.places ?? [];

  if (loading && attractions.length === 0) {
    return (
      <div className="divide-y divide-neutral-200">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="py-4 space-y-2 animate-pulse">
            <div className="h-4 bg-neutral-200 rounded w-44" />
            <div className="h-3 bg-neutral-100 rounded w-64" />
          </div>
        ))}
      </div>
    );
  }

  if (error && attractions.length === 0 && groundedPlaces.length === 0) {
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

  return (
    <div className="space-y-6">
      {attractions.length > 0 && (
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200 text-xs text-neutral-500">
            <span>On map · {attractions.length} places</span>
            <span>Verified via Google Maps</span>
          </div>
          <div className="divide-y divide-neutral-200">
            {attractions.map((place, idx) => (
              <div
                key={place.id}
                className="py-3.5 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                    <span className="text-xs font-mono tabular-nums text-neutral-400 w-4 shrink-0">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onFocusPlace(place)}
                      className="text-left hover:underline underline-offset-2 truncate cursor-pointer"
                    >
                      {place.name}
                    </button>
                    {place.rating != null && (
                      <span className="text-xs font-mono tabular-nums text-neutral-600 shrink-0">
                        {place.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  {place.address && (
                    <p className="mt-1 pl-6 text-xs text-neutral-500 truncate">
                      {place.address}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onFocusPlace(place)}
                    aria-label={`Locate ${place.name}`}
                    className="p-1.5 text-neutral-500 hover:text-neutral-900 border border-neutral-200 rounded-md hover:bg-neutral-50 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRouteTo(place)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 bg-blue-50/70 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Navigation className="w-3 h-3" />
                    Route
                  </button>
                  {place.googleMapsUri && (
                    <a
                      href={place.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {groundedPlaces.length > 0 && (
        <div>
          <div className="pb-3 border-b border-neutral-200 text-xs text-neutral-500">
            Suggested highlights
          </div>
          <div className="divide-y divide-neutral-200">
            {groundedPlaces.map((item) => (
              <div
                key={item.url}
                className="py-3 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-neutral-900 hover:underline underline-offset-2 inline-flex items-center gap-1"
                  >
                    <span className="truncate">{item.name}</span>
                    <ArrowUpRight className="w-3 h-3 text-neutral-400 shrink-0" />
                  </a>
                  {item.snippet && (
                    <p className="mt-1 text-xs text-neutral-500 leading-relaxed line-clamp-2">
                      “{item.snippet}”
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {attractions.length === 0 && groundedPlaces.length === 0 && !loading && (
        <div className="py-8 text-sm text-neutral-500">No places loaded yet.</div>
      )}
    </div>
  );
}
