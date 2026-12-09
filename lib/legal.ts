import { Linking } from 'react-native';

// Served from the docs/ folder with GitHub Pages (Settings > Pages > main > /docs).
// If the page is hosted somewhere else, change this one line.
const BASE = 'https://hjosuh.github.io/good-eats/';

export const PRIVACY_URL = `${BASE}#privacy`;
export const TERMS_URL = `${BASE}#terms`;
export const DELETE_ACCOUNT_URL = `${BASE}#delete-account`;

export function openLegal(url: string): void {
  Linking.openURL(url).catch(() => {});
}
