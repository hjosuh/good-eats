import { Linking, Platform } from 'react-native';
import { PlaceSearch } from '../modules/place-search';
import { isPinned, mapLinks, reviewLinks, type Place } from './places';

async function openFirst(urls: string[]): Promise<void> {
  let failure: unknown = new Error('could not open maps.');
  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Opens a place in Apple Maps on iPhone and the default maps app on Android, falling back to the web. */
export function openInMaps(place: Place): Promise<void> {
  return openFirst(mapLinks(place, Platform.OS));
}

/** Opens a place's own page, with its ratings and reviews: Apple Maps on iPhone, Google Maps elsewhere. */
export function openReviews(place: Place): Promise<void> {
  return openFirst(reviewLinks(place, Platform.OS));
}

/** Opens a place on Google Maps, on any phone, for the reviews people left there. */
export function openGoogleReviews(place: Place): Promise<void> {
  return openFirst(reviewLinks(place, 'google'));
}

/**
 * Shows what the maps know about a place, with its rating: Apple's own place card inside the app
 * on iPhone (iOS 18 and later), else the place's page in Apple Maps or Google Maps.
 */
export async function openPlaceDetails(place: Place & { ref?: string | null }): Promise<void> {
  if (Platform.OS === 'ios' && PlaceSearch?.showPlaceCard && isPinned(place)) {
    const id = place.ref?.startsWith('apple:') ? place.ref.slice('apple:'.length) : null;
    const shown = await PlaceSearch.showPlaceCard(id, place.name, place.lat, place.lng).catch(() => false);
    if (shown) return;
  }
  await openReviews(place);
}
