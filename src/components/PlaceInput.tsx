import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';

interface PlaceInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string, coords?: { lat: number; lng: number }) => void;
  mapsReady: boolean;
}

export function PlaceInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  mapsReady,
}: PlaceInputProps) {
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const placesLib = useMapsLibrary('places');

  const { suggestions, resetSession } = useAutocompleteSuggestions(
    value,
    mapsReady && focused
  );

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    const pred = suggestion.placePrediction;
    if (!pred) return;
    const text = pred.text.text;
    setFocused(false);

    if (placesLib) {
      try {
        const place = pred.toPlace();
        await place.fetchFields({ fields: ['location', 'displayName'] });
        const loc = place.location;
        resetSession();
        if (loc) {
          onChange(text, { lat: loc.lat(), lng: loc.lng() });
          return;
        }
      } catch {
        resetSession();
      }
    }
    onChange(text);
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <label
        htmlFor={id}
        className="block text-[11px] font-medium text-neutral-500 mb-1"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onFocus={() => setFocused(true)}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full bg-transparent text-sm font-medium text-neutral-900 placeholder:text-neutral-400 focus:outline-none truncate"
      />
      {focused && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full mt-3 z-40 bg-white border border-neutral-200 rounded-xl shadow-lg overflow-hidden min-w-[240px]"
        >
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelect(suggestion);
                  }}
                  className="w-full text-left px-3.5 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 flex items-center gap-2.5 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span className="truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
