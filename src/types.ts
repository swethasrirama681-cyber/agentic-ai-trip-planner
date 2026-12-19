export interface TripQuery {
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  note?: string;
}

export interface Citation {
  title?: string;
  url: string;
}

export type TransitMode = 'flight' | 'train' | 'bus';

export interface TransitOption {
  id: string;
  mode: TransitMode;
  operator: string;
  code: string;
  from: string;
  to: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  stops: string;
  pricePerPerson: number;
  currency: string;
  availability: string;
  bookingUrl?: string;
}

export interface StayOption {
  id: string;
  name: string;
  area: string;
  pricePerNight: number;
  currency: string;
  rating?: number;
  availability: string;
  highlight: string;
  bookingUrl?: string;
}

export interface GroundedPlace {
  name: string;
  url: string;
  snippet?: string;
}

export interface MapPlace {
  id: string;
  name: string;
  category: 'stay' | 'place' | 'destination';
  address?: string;
  rating?: number;
  userRatingCount?: number;
  lat: number;
  lng: number;
  googleMapsUri?: string;
  priceLabel?: string;
}

export interface ItineraryStop {
  time: string;
  title: string;
  note: string;
  query: string;
}

export interface ItineraryDay {
  day: number;
  label: string;
  stops: ItineraryStop[];
}

export interface TransitResponse {
  options: TransitOption[];
  sources: Citation[];
  currency: string;
  checkedAt: string;
}

export interface StaysResponse {
  stays: StayOption[];
  sources: Citation[];
  currency: string;
  checkedAt: string;
}

export interface PlacesResponse {
  summary: string;
  places: GroundedPlace[];
  queries: string[];
  checkedAt: string;
}

export interface ItineraryResponse {
  title: string;
  nights: number;
  days: ItineraryDay[];
  checkedAt: string;
}

export interface SavedTrip {
  id: string;
  query: TripQuery;
  transit: TransitResponse | null;
  stays: StaysResponse | null;
  places: PlacesResponse | null;
  itinerary: ItineraryResponse | null;
  selectedTransitId: string | null;
  selectedStayId: string | null;
  savedAt: string;
}
