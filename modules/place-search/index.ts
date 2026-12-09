import { requireOptionalNativeModule } from 'expo';

type PlaceSearchModule = {
  /** Places named like the query, best first; plain objects that lib/places.ts validates. Never rejects. */
  search(query: string, lat: number | null, lng: number | null, limit: number): Promise<unknown[]>;
  /** Places to eat and drink inside a map box, nearest its middle first. Rejects when Apple Maps can't be reached. */
  nearby(south: number, west: number, north: number, east: number, limit: number): Promise<unknown[]>;
  /**
   * Shows Apple's own card for a place, with its photos, Apple Maps rating, hours and contact details (iOS 18 and later). Finds it
   * by Apple's id (without "apple:"), else by name where it is. Resolves false when it can't, and is missing in
   * builds from before it existed.
   */
  showPlaceCard?(id: string | null, name: string, lat: number, lng: number): Promise<boolean>;
};

/** Apple Maps search, in iPhone builds that include it. Null on Android, on the web and in older builds. */
export const PlaceSearch = requireOptionalNativeModule<PlaceSearchModule>('PlaceSearch');
