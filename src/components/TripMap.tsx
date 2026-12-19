import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Navigation, X } from 'lucide-react';
import type { MapPlace, StayOption } from '../types';

export type MapFilter = 'all' | 'stay' | 'place';

interface RouteSummary {
  distanceKm: string;
  durationMin: number;
  toName: string;
}

interface TripMapProps {
  destination: string;
  destinationCoords?: { lat: number; lng: number };
  stays: StayOption[];
  placeQueries: string[];
  focusedPlaceId: string | null;
  routeTarget: MapPlace | null;
  selectedStayName: string | null;
  onSelectPlace: (place: MapPlace) => void;
  onRouteTo: (place: MapPlace) => void;
  onClearRoute: () => void;
  onPlacesResolved: (places: MapPlace[]) => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceeded')
  );
}

interface MarkerItemProps {
  place: MapPlace;
  index: number;
  isSelected: boolean;
  onOpen: (place: MapPlace) => void;
  onRouteTo: (place: MapPlace) => void;
  onCloseInfo: () => void;
  isInfoOpen: boolean;
}

function MarkerItem({
  place,
  index,
  isSelected,
  onOpen,
  onRouteTo,
  onCloseInfo,
  isInfoOpen,
}: MarkerItemProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const isStay = place.category === 'stay';
  const bgColor = isSelected ? '#1D4ED8' : isStay ? '#111827' : '#FFFFFF';
  const borderColor = isSelected ? '#1E40AF' : '#111827';
  const glyphColor = isSelected || isStay ? '#FFFFFF' : '#111827';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        title={place.name}
        onClick={() => onOpen(place)}
        zIndex={isSelected ? 40 : isStay ? 30 : 10 + index}
      >
        <Pin
          background={bgColor}
          borderColor={borderColor}
          glyphColor={glyphColor}
          glyphText={isStay ? 'H' : String(index + 1)}
          scale={isSelected ? 1.15 : 0.95}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={onCloseInfo}>
          <div className="p-0.5 font-sans text-neutral-900">
            <div className="text-sm font-semibold leading-snug">{place.name}</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500">
              <span>{isStay ? 'Stay' : 'Place'}</span>
              {place.rating != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-neutral-700">
                    {place.rating.toFixed(1)}
                  </span>
                </>
              )}
              {place.priceLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-neutral-700">
                    {place.priceLabel}
                  </span>
                </>
              )}
            </div>
            {place.address && (
              <p className="mt-1.5 text-xs text-neutral-600 leading-relaxed line-clamp-2">
                {place.address}
              </p>
            )}
            <div className="mt-2.5 flex items-center gap-3 text-xs font-medium">
              <button
                type="button"
                onClick={() => onRouteTo(place)}
                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                <Navigation className="w-3 h-3" />
                Route
              </button>
              {place.googleMapsUri && (
                <a
                  href={place.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-neutral-600 hover:text-neutral-900"
                >
                  <ExternalLink className="w-3 h-3" />
                  Maps
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface RouteOverlayProps {
  origin: MapPlace | null;
  destination: MapPlace | null;
  onSummary: (summary: RouteSummary | null) => void;
  onError: (msg: string | null) => void;
}

function RouteOverlay({ origin, destination, onSummary, onError }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);

  const onSummaryRef = useRef(onSummary);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onSummaryRef.current = onSummary;
    onErrorRef.current = onError;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination
    ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
    : '';
  const destName = destination?.name ?? '';

  useEffect(() => {
    if (!originKey || !destKey || originKey === destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onSummaryRef.current(null);
      onErrorRef.current(null);
      return;
    }

    if (!routesLib || !map || !origin || !destination) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onErrorRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;

        const primary = routes?.[0];
        if (!primary) {
          onSummaryRef.current(null);
          onErrorRef.current('No route found');
          return;
        }

        const newLines = primary.createPolylines();
        newLines.forEach((line) => {
          line.setOptions({ strokeColor: '#1D4ED8', strokeWeight: 5, strokeOpacity: 0.9 });
          line.setMap(map);
        });
        polylinesRef.current = newLines;

        if (primary.viewport) {
          map.fitBounds(primary.viewport, 60);
        }

        onSummaryRef.current({
          distanceKm: ((primary.distanceMeters ?? 0) / 1000).toFixed(1),
          durationMin: Math.max(1, Math.round((primary.durationMillis ?? 0) / 60000)),
          toName: destName,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSummaryRef.current(null);
        onErrorRef.current('Route unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, destName, origin, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface PlacesSyncProps {
  destination: string;
  destinationCoords?: { lat: number; lng: number };
  staysKey: string;
  stays: StayOption[];
  queriesKey: string;
  placeQueries: string[];
  onResolved: (places: MapPlace[]) => void;
}

function PlacesSync({
  destination,
  destinationCoords,
  staysKey,
  stays,
  queriesKey,
  placeQueries,
  onResolved,
}: PlacesSyncProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const coreLib = useMapsLibrary('core');

  const resolvedDestRef = useRef<string>('');
  const resolvedListKeyRef = useRef<string>('');
  const destCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  const onResolvedRef = useRef(onResolved);
  const staysRef = useRef(stays);
  const queriesRef = useRef(placeQueries);

  useEffect(() => {
    onResolvedRef.current = onResolved;
    staysRef.current = stays;
    queriesRef.current = placeQueries;
  });

  // Step 1: Center map on authoritative destination location
  useEffect(() => {
    const cleanDest = destination.trim();
    if (!cleanDest || !map) return;

    if (destinationCoords && Number.isFinite(destinationCoords.lat)) {
      destCenterRef.current = destinationCoords;
      if (resolvedDestRef.current !== cleanDest) {
        resolvedDestRef.current = cleanDest;
        map.panTo(destinationCoords);
        map.setZoom(12);
      }
      return;
    }

    if (!placesLib || resolvedDestRef.current === cleanDest) return;
    resolvedDestRef.current = cleanDest;

    let cancelled = false;
    placesLib.Place.searchByText({
      textQuery: cleanDest,
      fields: ['displayName', 'location', 'viewport'],
      maxResultCount: 1,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const first = places?.[0];
        if (!first?.location) return;
        const center = { lat: first.location.lat(), lng: first.location.lng() };
        destCenterRef.current = center;
        if (first.viewport) {
          map.fitBounds(first.viewport);
        } else {
          map.panTo(center);
          map.setZoom(12);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [destination, destinationCoords?.lat, destinationCoords?.lng, map, placesLib]);

  // Step 2: Resolve authoritative stays + attraction pins via Places API (New)
  useEffect(() => {
    const cleanDest = destination.trim();
    if (!cleanDest || !placesLib || !map) return;

    const batchKey = `${cleanDest}::${staysKey}::${queriesKey}`;
    if (resolvedListKeyRef.current === batchKey) return;
    resolvedListKeyRef.current = batchKey;

    let cancelled = false;

    const fetchAll = async () => {
      const results: MapPlace[] = [];
      const seenNames = new Set<string>();
      const bias = destCenterRef.current
        ? { center: destCenterRef.current, radius: 18000 }
        : undefined;

      const lookupStay = async (stay: StayOption): Promise<MapPlace | null> => {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: `${stay.name} ${cleanDest}`,
            fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'googleMapsURI'],
            maxResultCount: 1,
            ...(bias ? { locationBias: bias } : {}),
          });
          const p = places?.[0];
          if (!p?.location) return null;
          return {
            id: stay.id,
            name: p.displayName || stay.name,
            category: 'stay',
            address: p.formattedAddress ?? undefined,
            rating: p.rating ?? stay.rating,
            userRatingCount: p.userRatingCount ?? undefined,
            lat: p.location.lat(),
            lng: p.location.lng(),
            googleMapsUri: p.googleMapsURI ?? undefined,
            priceLabel: stay.pricePerNight > 0 ? `$${stay.pricePerNight}/n` : undefined,
          };
        } catch (err) {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          return null;
        }
      };

      // Lookup up to 4 stays for clean map pin count & demo quota efficiency
      const staysToFetch = staysRef.current.slice(0, 4);
      const stayResults = await Promise.all(staysToFetch.map(lookupStay));
      for (const s of stayResults) {
        if (s && !seenNames.has(s.name.toLowerCase())) {
          seenNames.add(s.name.toLowerCase());
          results.push(s);
        }
      }

      // Lookup up to 6 key attractions via single efficient query + specific top picks
      try {
        const { places } = await placesLib.Place.searchByText({
          textQuery: `top attractions in ${cleanDest}`,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'googleMapsURI'],
          maxResultCount: 6,
          ...(bias ? { locationBias: bias } : {}),
        });
        for (const p of places ?? []) {
          if (!p.location) continue;
          const name = p.displayName || 'Attraction';
          if (seenNames.has(name.toLowerCase())) continue;
          seenNames.add(name.toLowerCase());
          results.push({
            id: p.id || `place-${results.length}`,
            name,
            category: 'place',
            address: p.formattedAddress ?? undefined,
            rating: p.rating ?? undefined,
            userRatingCount: p.userRatingCount ?? undefined,
            lat: p.location.lat(),
            lng: p.location.lng(),
            googleMapsUri: p.googleMapsURI ?? undefined,
          });
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }

      // If AI grounded queries exist and map still has few pins, resolve top 2
      if (results.filter((r) => r.category === 'place').length < 4 && queriesRef.current.length > 0) {
        for (const q of queriesRef.current.slice(0, 3)) {
          try {
            const { places } = await placesLib.Place.searchByText({
              textQuery: q,
              fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'googleMapsURI'],
              maxResultCount: 1,
            });
            const p = places?.[0];
            if (!p?.location) continue;
            const name = p.displayName || q;
            if (seenNames.has(name.toLowerCase())) continue;
            seenNames.add(name.toLowerCase());
            results.push({
              id: p.id || `qplace-${results.length}`,
              name,
              category: 'place',
              address: p.formattedAddress ?? undefined,
              rating: p.rating ?? undefined,
              userRatingCount: p.userRatingCount ?? undefined,
              lat: p.location.lat(),
              lng: p.location.lng(),
              googleMapsUri: p.googleMapsURI ?? undefined,
            });
          } catch {
            // Skip failed optional query
          }
        }
      }

      if (cancelled) return;
      onResolvedRef.current(results);

      if (results.length > 0 && coreLib) {
        const bounds = new coreLib.LatLngBounds();
        results.forEach((r) => bounds.extend({ lat: r.lat, lng: r.lng }));
        map.fitBounds(bounds, 56);
      }
    };

    void fetchAll();

    return () => {
      cancelled = true;
    };
  }, [destination, staysKey, queriesKey, placesLib, coreLib, map]);

  return null;
}

export function TripMap({
  destination,
  destinationCoords,
  stays,
  placeQueries,
  focusedPlaceId,
  routeTarget,
  selectedStayName,
  onSelectPlace,
  onRouteTo,
  onClearRoute,
  onPlacesResolved,
}: TripMapProps) {
  const [mapPlaces, setMapPlaces] = useState<MapPlace[]>([]);
  const [filter, setFilter] = useState<MapFilter>('all');
  const [infoPlaceId, setInfoPlaceId] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const staysKey = useMemo(() => stays.map((s) => s.name).slice(0, 4).join('|'), [stays]);
  const queriesKey = useMemo(() => placeQueries.slice(0, 4).join('|'), [placeQueries]);

  const handleResolved = (places: MapPlace[]) => {
    setMapPlaces(places);
    onPlacesResolved(places);
  };

  useEffect(() => {
    if (focusedPlaceId) {
      setInfoPlaceId(focusedPlaceId);
    }
  }, [focusedPlaceId]);

  const visiblePlaces = useMemo(() => {
    if (filter === 'all') return mapPlaces;
    return mapPlaces.filter((p) => p.category === filter);
  }, [mapPlaces, filter]);

  const routeOrigin = useMemo<MapPlace | null>(() => {
    if (!routeTarget) return null;
    if (selectedStayName) {
      const stay = mapPlaces.find(
        (p) =>
          p.category === 'stay' &&
          p.name.toLowerCase().includes(selectedStayName.toLowerCase().split(' ')[0])
      );
      if (stay && stay.id !== routeTarget.id) return stay;
    }
    const anyStay = mapPlaces.find((p) => p.category === 'stay' && p.id !== routeTarget.id);
    if (anyStay) return anyStay;
    return mapPlaces.find((p) => p.id !== routeTarget.id) ?? null;
  }, [routeTarget, selectedStayName, mapPlaces]);

  const defaultCenter = destinationCoords ?? { lat: 35.0116, lng: 135.7681 };

  return (
    <div className="relative w-full h-full min-h-[420px] bg-neutral-100 rounded-xl overflow-hidden border border-neutral-200">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={defaultCenter}
        defaultZoom={11}
        gestureHandling="greedy"
        disableDefaultUI
        zoomControl
        fullscreenControl={false}
        mapTypeControl={false}
        streetViewControl={false}
        style={{ width: '100%', height: '100%' }}
      >
        <PlacesSync
          destination={destination}
          destinationCoords={destinationCoords}
          staysKey={staysKey}
          stays={stays}
          queriesKey={queriesKey}
          placeQueries={placeQueries}
          onResolved={handleResolved}
        />

        <RouteOverlay
          origin={routeOrigin}
          destination={routeTarget}
          onSummary={setRouteSummary}
          onError={setRouteError}
        />

        {visiblePlaces.map((place, idx) => (
          <MarkerItem
            key={place.id}
            place={place}
            index={idx}
            isSelected={infoPlaceId === place.id || routeTarget?.id === place.id}
            isInfoOpen={infoPlaceId === place.id}
            onOpen={(p) => {
              setInfoPlaceId(p.id);
              onSelectPlace(p);
            }}
            onRouteTo={(p) => {
              onRouteTo(p);
            }}
            onCloseInfo={() => setInfoPlaceId(null)}
          />
        ))}
      </GoogleMap>

      {/* Top-left minimal segmented filter */}
      <div className="absolute top-3 left-3 flex items-center gap-0.5 p-1 bg-white/95 backdrop-blur-sm border border-neutral-200 rounded-lg shadow-sm">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'stay', label: 'Stays' },
            { id: 'place', label: 'Places' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.id
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Bottom-left compact route summary */}
      {(routeSummary || routeError) && (
        <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-white/95 backdrop-blur-sm border border-neutral-200 rounded-lg shadow-sm px-3.5 py-2 flex items-center justify-between gap-4">
          {routeSummary ? (
            <div className="min-w-0">
              <div className="text-xs font-medium text-neutral-900 truncate">
                {routeOrigin ? `${routeOrigin.name} → ` : ''}
                {routeSummary.toName}
              </div>
              <div className="text-xs font-mono tabular-nums text-neutral-500 mt-0.5">
                {routeSummary.distanceKm} km · {routeSummary.durationMin} min
              </div>
            </div>
          ) : (
            <span className="text-xs text-neutral-600">{routeError}</span>
          )}
          <button
            type="button"
            onClick={onClearRoute}
            aria-label="Clear route"
            className="p-1 text-neutral-400 hover:text-neutral-900 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
