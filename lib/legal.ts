import { Linking } from 'react-native';

export const PRIVACY_URL = 'https://hourzn.github.io/good-eats-policy/';
export const TERMS_URL = 'https://hourzn.github.io/good-eats-policy/terms/';
export const DELETE_ACCOUNT_URL = `${PRIVACY_URL}#delete-account`;

export function openLegal(url: string): void {
  Linking.openURL(url).catch(() => {});
}
