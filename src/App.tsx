import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Bus,
  Check,
  Loader2,
  Navigation,
  Plane,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { Header, type ActiveTab } from './components/Header';
import { PlaceInput } from './components/PlaceInput';
import { TripMap } from './components/TripMap';
import { TransitPanel } from './components/TransitPanel';
import { StaysPanel } from './components/StaysPanel';
import { PlacesPanel } from './components/PlacesPanel';
import { ItineraryPanel } from './components/ItineraryPanel';
import type {
  ItineraryResponse,
  MapPlace,
  PlacesResponse,
  SavedTrip,
  StayOption,
  StaysResponse,
  TransitOption,
  TransitResponse,
  TripQuery,
} from './types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';
const HERO_IMAGE = '/src/assets/images/hero_minimal_travel_1797688228018.jpg';
const STORAGE_KEY = 'waygo_saved_trips_v1';

const QUICK_DESTINATIONS = ['Kyoto', 'Paris', 'Goa', 'Lisbon'];

function addDaysIso(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

function calcNights(startDate: string, endDate: string): number {
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 3;
  return Math.max(1, Math.min(30, Math.round((e.getTime() - s.getTime()) / 86400000)));
}

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function loadSavedTrips(): SavedTrip[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTripsToStorage(trips: SavedTrip[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trips.slice(0, 10)));
  } catch {
    // Ignore storage quota issues
  }
}

const MODE_ICON = {
  flight: Plane,
  train: TrainFront,
  bus: Bus,
};

interface PlannerAppProps {
  mapsEnabled: boolean;
}

function PlannerApp({ mapsEnabled }: PlannerAppProps) {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Search form state
  const [origin, setOrigin] = useState('London');
  const [destination, setDestination] = useState('');
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | undefined>();
  const [startDate, setStartDate] = useState(() => addDaysIso(14));
  const [endDate, setEndDate] = useState(() => addDaysIso(18));
  const [travelers, setTravelers] = useState(2);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Active trip state
  const [activeQuery, setActiveQuery] = useState<TripQuery | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [refineText, setRefineText] = useState('');

  // Autonomous agent results
  const [transit, setTransit] = useState<TransitResponse | null>(null);
  const [transitLoading, setTransitLoading] = useState(false);
  const [transitError, setTransitError] = useState<string | null>(null);

  const [stays, setStays] = useState<StaysResponse | null>(null);
  const [staysLoading, setStaysLoading] = useState(false);
  const [staysError, setStaysError] = useState<string | null>(null);

  const [places, setPlaces] = useState<PlacesResponse | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);

  const [itinerary, setItinerary] = useState<ItineraryResponse | null>(null);
  const [itineraryLoading, setItineraryLoading] = useState(false);
  const [itineraryError, setItineraryError] = useState<string | null>(null);

  // Selection & map state
  const [selectedTransitId, setSelectedTransitId] = useState<string | null>(null);
  const [selectedStayId, setSelectedStayId] = useState<string | null>(null);
  const [mapPlaces, setMapPlaces] = useState<MapPlace[]>([]);
  const [focusedPlaceId, setFocusedPlaceId] = useState<string | null>(null);
  const [routeTarget, setRouteTarget] = useState<MapPlace | null>(null);

  // Saved trips
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(() => loadSavedTrips());
  const [justSaved, setJustSaved] = useState(false);

  // Track user coordinates optionally for Maps grounding
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const runIdRef = useRef(0);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const fetchTransit = useCallback(async (query: TripQuery, runId: number) => {
    setTransitLoading(true);
    setTransitError(null);
    try {
      const res = await fetch('/api/transit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(query),
      });
      const json = await res.json();
      if (runIdRef.current !== runId) return;
      if (!res.ok) throw new Error(json.error || 'Transit search failed');
      const data = json as TransitResponse;
      setTransit(data);
      if (data.options.length > 0) {
        setSelectedTransitId((prev) => prev ?? data.options[0].id);
      }
    } catch (err) {
      if (runIdRef.current !== runId) return;
      setTransitError(err instanceof Error ? err.message : 'Transit unavailable');
    } finally {
      if (runIdRef.current === runId) setTransitLoading(false);
    }
  }, []);

  const fetchStays = useCallback(async (query: TripQuery, runId: number) => {
    setStaysLoading(true);
    setStaysError(null);
    try {
      const res = await fetch('/api/stays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(query),
      });
      const json = await res.json();
      if (runIdRef.current !== runId) return;
      if (!res.ok) throw new Error(json.error || 'Hotel search failed');
      const data = json as StaysResponse;
      setStays(data);
      if (data.stays.length > 0) {
        setSelectedStayId((prev) => prev ?? data.stays[0].id);
      }
    } catch (err) {
      if (runIdRef.current !== runId) return;
      setStaysError(err instanceof Error ? err.message : 'Stays unavailable');
    } finally {
      if (runIdRef.current === runId) setStaysLoading(false);
    }
  }, []);

  const fetchPlaces = useCallback(async (query: TripQuery, runId: number): Promise<string[]> => {
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const coords = userCoordsRef.current;
      const res = await fetch('/api/places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: query.destination,
          note: query.note,
          ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
        }),
      });
      const json = await res.json();
      if (runIdRef.current !== runId) return [];
      if (!res.ok) throw new Error(json.error || 'Places search failed');
      const data = json as PlacesResponse;
      setPlaces(data);
      return data.places.map((p) => p.name);
    } catch (err) {
      if (runIdRef.current !== runId) return [];
      setPlacesError(err instanceof Error ? err.message : 'Places unavailable');
      return [];
    } finally {
      if (runIdRef.current === runId) setPlacesLoading(false);
    }
  }, []);

  const fetchItinerary = useCallback(
    async (query: TripQuery, placeNames: string[], runId: number) => {
      setItineraryLoading(true);
      setItineraryError(null);
      try {
        const res = await fetch('/api/itinerary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...query,
            placeNames,
          }),
        });
        const json = await res.json();
        if (runIdRef.current !== runId) return;
        if (!res.ok) throw new Error(json.error || 'Plan generation failed');
        setItinerary(json as ItineraryResponse);
      } catch (err) {
        if (runIdRef.current !== runId) return;
        setItineraryError(err instanceof Error ? err.message : 'Plan unavailable');
      } finally {
        if (runIdRef.current === runId) setItineraryLoading(false);
      }
    },
    []
  );

  const runAutonomousPlan = useCallback(
    (query: TripQuery) => {
      const nextRunId = runIdRef.current + 1;
      runIdRef.current = nextRunId;

      setActiveQuery(query);
      setActiveTab('overview');
      setTransit(null);
      setStays(null);
      setPlaces(null);
      setItinerary(null);
      setSelectedTransitId(null);
      setSelectedStayId(null);
      setMapPlaces([]);
      setFocusedPlaceId(null);
      setRouteTarget(null);
      setJustSaved(false);

      // Run transit, stays, and grounded places autonomously in parallel
      void fetchTransit(query, nextRunId);
      void fetchStays(query, nextRunId);
      void fetchPlaces(query, nextRunId).then((placeNames) => {
        if (runIdRef.current === nextRunId) {
          void fetchItinerary(query, placeNames, nextRunId);
        }
      });
    },
    [fetchTransit, fetchStays, fetchPlaces, fetchItinerary]
  );

  const handlePlanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOrigin = origin.trim() || 'London';
    const cleanDest = destination.trim();
    if (!cleanDest) return;
    runAutonomousPlan({
      origin: cleanOrigin,
      destination: cleanDest,
      startDate,
      endDate,
      travelers,
    });
  };

  const handleQuickPreset = (city: string) => {
    setDestination(city);
    setDestCoords(undefined);
    runAutonomousPlan({
      origin: origin.trim() || 'London',
      destination: city,
      startDate,
      endDate,
      travelers,
    });
  };

  const handleRefineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const note = refineText.trim();
    if (!activeQuery || !note) return;
    setRefineText('');
    runAutonomousPlan({
      ...activeQuery,
      note,
    });
  };

  const handleNewTrip = () => {
    runIdRef.current += 1;
    setActiveQuery(null);
    setDestination('');
    setDestCoords(undefined);
    setRouteTarget(null);
    setFocusedPlaceId(null);
    setActiveTab('overview');
  };

  const handleSaveTrip = () => {
    if (!activeQuery) return;
    const id = `${activeQuery.destination.toLowerCase()}-${activeQuery.startDate}`;
    const entry: SavedTrip = {
      id,
      query: activeQuery,
      transit,
      stays,
      places,
      itinerary,
      selectedTransitId,
      selectedStayId,
      savedAt: new Date().toISOString(),
    };
    const next = [entry, ...savedTrips.filter((t) => t.id !== id)].slice(0, 8);
    setSavedTrips(next);
    saveTripsToStorage(next);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const handleOpenSaved = (saved: SavedTrip) => {
    runIdRef.current += 1;
    setOrigin(saved.query.origin);
    setDestination(saved.query.destination);
    setStartDate(saved.query.startDate);
    setEndDate(saved.query.endDate);
    setTravelers(saved.query.travelers);
    setActiveQuery(saved.query);
    setTransit(saved.transit);
    setStays(saved.stays);
    setPlaces(saved.places);
    setItinerary(saved.itinerary);
    setSelectedTransitId(saved.selectedTransitId);
    setSelectedStayId(saved.selectedStayId);
    setTransitError(null);
    setStaysError(null);
    setPlacesError(null);
    setItineraryError(null);
    setRouteTarget(null);
    setFocusedPlaceId(null);
    setActiveTab('overview');
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedTrips.filter((t) => t.id !== id);
    setSavedTrips(next);
    saveTripsToStorage(next);
  };

  const nights = activeQuery ? calcNights(activeQuery.startDate, activeQuery.endDate) : calcNights(startDate, endDate);

  const selectedTransit: TransitOption | null = useMemo(
    () => transit?.options.find((o) => o.id === selectedTransitId) ?? transit?.options[0] ?? null,
    [transit, selectedTransitId]
  );

  const selectedStay: StayOption | null = useMemo(
    () => stays?.stays.find((s) => s.id === selectedStayId) ?? stays?.stays[0] ?? null,
    [stays, selectedStayId]
  );

  const estimatedTotal = useMemo(() => {
    if (!activeQuery) return 0;
    const transitCost = (selectedTransit?.pricePerPerson ?? 0) * activeQuery.travelers;
    const stayCost = (selectedStay?.pricePerNight ?? 0) * nights;
    return transitCost + stayCost;
  }, [activeQuery, selectedTransit, selectedStay, nights]);

  const handleFocusStayOnMap = useCallback(
    (stay: StayOption) => {
      const match =
        mapPlaces.find((p) => p.id === stay.id) ??
        mapPlaces.find(
          (p) =>
            p.category === 'stay' &&
            p.name.toLowerCase().includes(stay.name.toLowerCase().split(' ')[0])
        );
      if (match) {
        setFocusedPlaceId(match.id);
      }
    },
    [mapPlaces]
  );

  const handleFocusStopQuery = useCallback(
    (query: string) => {
      const firstWord = query.toLowerCase().split(' ')[0];
      const match = mapPlaces.find((p) => p.name.toLowerCase().includes(firstWord));
      if (match) {
        setFocusedPlaceId(match.id);
        setRouteTarget(match);
      }
    },
    [mapPlaces]
  );

  const isAnyLoading = transitLoading || staysLoading || placesLoading || itineraryLoading;
  const attractionsOnMap = useMemo(
    () => mapPlaces.filter((p) => p.category === 'place'),
    [mapPlaces]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-neutral-900">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Header
        hasTrip={Boolean(activeQuery)}
        activeTab={activeTab}
        onNavigate={setActiveTab}
        onNewTrip={handleNewTrip}
      />

      {!activeQuery ? (
        /* ---------- Minimal Landing & Autonomous Search ---------- */
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 pt-14 pb-16">
          <div className="max-w-2xl">
            <h1
              className="text-4xl sm:text-5xl font-semibold tracking-tight text-neutral-900 leading-[1.08]"
              style={{ textWrap: 'balance' }}
            >
              Where to next?
            </h1>
            <p className="mt-3 text-base text-neutral-500">
              Flights, trains, buses, stays, and maps planned in one step.
            </p>
          </div>

          {/* Unified minimal planner bar */}
          <form
            onSubmit={handlePlanSubmit}
            className="mt-8 bg-white border border-neutral-200 rounded-2xl p-2 shadow-sm flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-0"
          >
            <div className="flex-1 px-4 py-2.5 min-w-0 lg:border-r lg:border-neutral-200">
              <PlaceInput
                id="trip-origin"
                label="From"
                placeholder="City"
                value={origin}
                onChange={(val) => setOrigin(val)}
                mapsReady={mapsEnabled}
              />
            </div>

            <div className="flex-1 px-4 py-2.5 min-w-0 lg:border-r lg:border-neutral-200">
              <PlaceInput
                id="trip-destination"
                label="To"
                placeholder="Destination"
                value={destination}
                onChange={(val, coords) => {
                  setDestination(val);
                  setDestCoords(coords);
                }}
                mapsReady={mapsEnabled}
              />
            </div>

            <div className="grid grid-cols-2 lg:flex lg:items-center">
              <div className="px-4 py-2.5 lg:border-r lg:border-neutral-200">
                <label
                  htmlFor="trip-start"
                  className="block text-[11px] font-medium text-neutral-500 mb-1"
                >
                  Depart
                </label>
                <input
                  id="trip-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent text-xs font-mono tabular-nums text-neutral-900 focus:outline-none w-full"
                />
              </div>

              <div className="px-4 py-2.5 lg:border-r lg:border-neutral-200">
                <label
                  htmlFor="trip-end"
                  className="block text-[11px] font-medium text-neutral-500 mb-1"
                >
                  Return
                </label>
                <input
                  id="trip-end"
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent text-xs font-mono tabular-nums text-neutral-900 focus:outline-none w-full"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-2.5 lg:pl-4 lg:pr-2">
              <div className="min-w-[68px]">
                <label
                  htmlFor="trip-travelers"
                  className="block text-[11px] font-medium text-neutral-500 mb-1"
                >
                  Guests
                </label>
                <select
                  id="trip-travelers"
                  value={travelers}
                  onChange={(e) => setTravelers(Number(e.target.value))}
                  className="bg-transparent text-sm font-medium text-neutral-900 focus:outline-none cursor-pointer"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={!destination.trim()}
                className="px-6 py-3 text-sm font-medium text-white bg-neutral-900 rounded-xl hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Plan
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Subtle quick destinations */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-500">
            <span>Try</span>
            {QUICK_DESTINATIONS.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => handleQuickPreset(city)}
                className="text-neutral-700 hover:text-neutral-900 underline underline-offset-4 decoration-neutral-300 hover:decoration-neutral-900 transition-colors cursor-pointer"
              >
                {city}
              </button>
            ))}
          </div>

          {/* Serene architectural travel visual */}
          <div className="mt-10 rounded-2xl overflow-hidden border border-neutral-200 bg-gradient-to-br from-neutral-200 via-neutral-100 to-slate-200 aspect-[16/7] max-h-[420px] w-full">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE}
                alt="Minimalist coastal train terrace overlooking calm water"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-end p-8 text-neutral-500 text-sm">
                Autonomous travel planning
              </div>
            )}
          </div>

          {/* Saved trips list (only when populated) */}
          {savedTrips.length > 0 && (
            <section className="mt-12">
              <h2 className="text-sm font-semibold text-neutral-900 pb-3 border-b border-neutral-200">
                Saved trips
              </h2>
              <div className="divide-y divide-neutral-200">
                {savedTrips.map((trip) => (
                  <div
                    key={trip.id}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenSaved(trip)}
                      className="text-left min-w-0 flex-1 hover:opacity-75 transition-opacity cursor-pointer"
                    >
                      <div className="text-sm font-medium text-neutral-900 truncate">
                        {trip.query.origin} → {trip.query.destination}
                      </div>
                      <div className="text-xs text-neutral-500 tabular-nums mt-0.5">
                        {formatShortDate(trip.query.startDate)} – {formatShortDate(trip.query.endDate)} · {trip.query.travelers} {trip.query.travelers === 1 ? 'guest' : 'guests'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(trip.id)}
                      aria-label={`Delete ${trip.query.destination} trip`}
                      className="p-1.5 text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      ) : (
        /* ---------- Autonomous Split-Pane Workspace ---------- */
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Workspace Column */}
          <div className="lg:col-span-5 xl:col-span-5 flex flex-col min-w-0">
            {/* Trip header */}
            <div className="pb-4 border-b border-neutral-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 truncate">
                  {activeQuery.destination}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 tabular-nums">
                  <span>{activeQuery.origin}</span>
                  <span aria-hidden="true">→</span>
                  <span>
                    {formatShortDate(activeQuery.startDate)} – {formatShortDate(activeQuery.endDate)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeQuery.travelers} {activeQuery.travelers === 1 ? 'guest' : 'guests'}
                  </span>
                  {estimatedTotal > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-neutral-900">
                        ${estimatedTotal.toLocaleString()} est.
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveTrip}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 bg-white rounded-lg hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {justSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                {justSaved ? 'Saved' : 'Save'}
              </button>
            </div>

            {/* Quiet autonomous progress line */}
            {isAnyLoading && (
              <div className="py-3 border-b border-neutral-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500">
                {(
                  [
                    { label: 'Transit', loading: transitLoading, done: Boolean(transit) },
                    { label: 'Stays', loading: staysLoading, done: Boolean(stays) },
                    { label: 'Places', loading: placesLoading, done: Boolean(places) },
                    { label: 'Plan', loading: itineraryLoading, done: Boolean(itinerary) },
                  ] as const
                ).map((step) => (
                  <span
                    key={step.label}
                    className={`inline-flex items-center gap-1.5 ${
                      step.done ? 'text-neutral-900 font-medium' : 'text-neutral-500'
                    }`}
                  >
                    {step.loading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : step.done ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <span className="w-3 h-3 inline-block" />
                    )}
                    {step.label}
                  </span>
                ))}
              </div>
            )}

            {/* Minimal underline tabs */}
            <div className="flex items-center gap-5 border-b border-neutral-200 overflow-x-auto">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'transit', label: 'Transit' },
                  { id: 'stays', label: 'Stays' },
                  { id: 'places', label: 'Places' },
                  { id: 'itinerary', label: 'Plan' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.id
                      ? 'border-neutral-900 text-neutral-900'
                      : 'border-transparent text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Active Tab Content */}
            <div className="py-5">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Selected Transit */}
                  <section className="pb-5 border-b border-neutral-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-neutral-500">Transit</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('transit')}
                        className="text-xs font-medium text-neutral-700 hover:text-neutral-900 cursor-pointer"
                      >
                        Compare all
                      </button>
                    </div>
                    {transitLoading ? (
                      <div className="h-5 bg-neutral-200 rounded w-56 animate-pulse" />
                    ) : selectedTransit ? (
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          {(() => {
                            const Icon = MODE_ICON[selectedTransit.mode];
                            return (
                              <div className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                                <Icon className="w-4 h-4 text-neutral-500 shrink-0" />
                                <span className="truncate">
                                  {selectedTransit.operator} {selectedTransit.code}
                                </span>
                              </div>
                            );
                          })()}
                          <div className="mt-1 text-xs font-mono tabular-nums text-neutral-500">
                            {selectedTransit.departTime} – {selectedTransit.arriveTime} · {selectedTransit.duration} · {selectedTransit.stops}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-sm font-semibold font-mono tabular-nums text-neutral-900">
                            {selectedTransit.pricePerPerson > 0
                              ? `$${selectedTransit.pricePerPerson * activeQuery.travelers}`
                              : 'Live'}
                          </span>
                          {selectedTransit.bookingUrl && (
                            <a
                              href={selectedTransit.bookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 border border-neutral-200 rounded-md hover:bg-neutral-50"
                            >
                              Book
                              <ArrowUpRight className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500">
                        {transitError || 'No transit options found.'}
                      </span>
                    )}
                  </section>

                  {/* Selected Stay */}
                  <section className="pb-5 border-b border-neutral-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-neutral-500">Stay</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('stays')}
                        className="text-xs font-medium text-neutral-700 hover:text-neutral-900 cursor-pointer"
                      >
                        Change stay
                      </button>
                    </div>
                    {staysLoading ? (
                      <div className="h-5 bg-neutral-200 rounded w-52 animate-pulse" />
                    ) : selectedStay ? (
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleFocusStayOnMap(selectedStay)}
                            className="text-sm font-medium text-neutral-900 hover:underline underline-offset-2 truncate cursor-pointer"
                          >
                            {selectedStay.name}
                          </button>
                          <div className="mt-1 text-xs text-neutral-500">
                            {selectedStay.area} · {selectedStay.highlight}
                            {selectedStay.rating != null ? ` · ${selectedStay.rating.toFixed(1)}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-sm font-semibold font-mono tabular-nums text-neutral-900">
                            {selectedStay.pricePerNight > 0
                              ? `$${selectedStay.pricePerNight * nights}`
                              : 'Live'}
                          </span>
                          {selectedStay.bookingUrl && (
                            <a
                              href={selectedStay.bookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 border border-neutral-200 rounded-md hover:bg-neutral-50"
                            >
                              Book
                              <ArrowUpRight className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500">
                        {staysError || 'No stays found.'}
                      </span>
                    )}
                  </section>

                  {/* Top Places */}
                  <section className="pb-5 border-b border-neutral-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-neutral-500">Top places</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('places')}
                        className="text-xs font-medium text-neutral-700 hover:text-neutral-900 cursor-pointer"
                      >
                        See all
                      </button>
                    </div>
                    {attractionsOnMap.length > 0 ? (
                      <div className="divide-y divide-neutral-100">
                        {attractionsOnMap.slice(0, 4).map((p) => (
                          <div
                            key={p.id}
                            className="py-2 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setFocusedPlaceId(p.id)}
                                className="text-sm text-neutral-900 hover:underline underline-offset-2 truncate cursor-pointer"
                              >
                                {p.name}
                              </button>
                              {p.rating != null && (
                                <span className="text-xs font-mono tabular-nums text-neutral-500 shrink-0">
                                  {p.rating.toFixed(1)}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setFocusedPlaceId(p.id);
                                setRouteTarget(p);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 shrink-0 cursor-pointer"
                            >
                              <Navigation className="w-3 h-3" />
                              Route
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : placesLoading ? (
                      <div className="h-5 bg-neutral-200 rounded w-48 animate-pulse" />
                    ) : (
                      <span className="text-xs text-neutral-500">
                        {placesError || 'Exploring destination map...'}
                      </span>
                    )}
                  </section>

                  {/* Day 1 preview */}
                  {itinerary && itinerary.days[0] && (
                    <section>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-neutral-500">
                          Day 1 · {itinerary.days[0].label}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('itinerary')}
                          className="text-xs font-medium text-neutral-700 hover:text-neutral-900 cursor-pointer"
                        >
                          Full plan
                        </button>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {itinerary.days[0].stops.slice(0, 3).map((stop, idx) => (
                          <div
                            key={idx}
                            className="py-2 flex items-baseline gap-4 text-sm"
                          >
                            <span className="text-xs font-mono tabular-nums text-neutral-500 w-11 shrink-0">
                              {stop.time}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleFocusStopQuery(stop.query)}
                              className="text-neutral-900 hover:underline underline-offset-2 text-left truncate cursor-pointer"
                            >
                              {stop.title}
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {activeTab === 'transit' && (
                <TransitPanel
                  data={transit}
                  loading={transitLoading}
                  error={transitError}
                  travelers={activeQuery.travelers}
                  selectedId={selectedTransit?.id ?? null}
                  onSelect={(opt) => setSelectedTransitId(opt.id)}
                  onRetry={() => void fetchTransit(activeQuery, runIdRef.current)}
                />
              )}

              {activeTab === 'stays' && (
                <StaysPanel
                  data={stays}
                  loading={staysLoading}
                  error={staysError}
                  nights={nights}
                  selectedId={selectedStay?.id ?? null}
                  onSelect={(stay) => {
                    setSelectedStayId(stay.id);
                    handleFocusStayOnMap(stay);
                  }}
                  onFocusOnMap={handleFocusStayOnMap}
                  onRetry={() => void fetchStays(activeQuery, runIdRef.current)}
                />
              )}

              {activeTab === 'places' && (
                <PlacesPanel
                  data={places}
                  mapPlaces={mapPlaces}
                  loading={placesLoading}
                  error={placesError}
                  onFocusPlace={(p) => setFocusedPlaceId(p.id)}
                  onRouteTo={(p) => {
                    setFocusedPlaceId(p.id);
                    setRouteTarget(p);
                  }}
                  onRetry={() => void fetchPlaces(activeQuery, runIdRef.current)}
                />
              )}

              {activeTab === 'itinerary' && (
                <ItineraryPanel
                  data={itinerary}
                  loading={itineraryLoading}
                  error={itineraryError}
                  onStopClick={handleFocusStopQuery}
                  onRetry={() =>
                    void fetchItinerary(
                      activeQuery,
                      places?.places.map((p) => p.name) ?? [],
                      runIdRef.current
                    )
                  }
                />
              )}
            </div>

            {/* Autonomous Adjustment Prompt */}
            <form
              onSubmit={handleRefineSubmit}
              className="mt-2 pt-4 border-t border-neutral-200 flex items-center gap-2"
            >
              <input
                type="text"
                value={refineText}
                onChange={(e) => setRefineText(e.target.value)}
                placeholder="Adjust trip (e.g. cheaper train, boutique stay)"
                className="flex-1 bg-white border border-neutral-200 rounded-lg px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400"
              />
              <button
                type="submit"
                disabled={!refineText.trim() || isAnyLoading}
                className="px-4 py-2.5 text-sm font-medium text-white bg-neutral-900 rounded-lg hover:bg-neutral-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Update
              </button>
            </form>
          </div>

          {/* Right Sticky Interactive Google Map Column */}
          <div className="lg:col-span-7 xl:col-span-7 h-[460px] lg:h-[calc(100vh-112px)] lg:sticky lg:top-[84px]">
            {mapsEnabled ? (
              <TripMap
                destination={activeQuery.destination}
                destinationCoords={destCoords}
                stays={stays?.stays ?? []}
                placeQueries={places?.queries ?? []}
                focusedPlaceId={focusedPlaceId}
                routeTarget={routeTarget}
                selectedStayName={selectedStay?.name ?? null}
                onSelectPlace={(p) => setFocusedPlaceId(p.id)}
                onRouteTo={(p) => setRouteTarget(p)}
                onClearRoute={() => setRouteTarget(null)}
                onPlacesResolved={setMapPlaces}
              />
            ) : (
              <div className="w-full h-full rounded-xl border border-neutral-200 bg-neutral-100 flex items-center justify-center p-6 text-sm text-neutral-500">
                Map key is not configured yet.
              </div>
            )}
          </div>
        </main>
      )}

      <footer className="border-t border-neutral-200 bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-500">
          <span>Waygo · Verify live fares via booking links · Places & routes by Google Maps</span>
          <a
            href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-neutral-900 transition-colors"
          >
            Google Maps Terms
          </a>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  if (!MAPS_API_KEY) {
    return <PlannerApp mapsEnabled={false} />;
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'routes', 'marker']}
      language="en"
      region="US"
    >
      <PlannerApp mapsEnabled={true} />
    </APIProvider>
  );
}
