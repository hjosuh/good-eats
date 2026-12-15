import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

/**
 * Crash reporting through Sentry. It stays off until EXPO_PUBLIC_SENTRY_DSN is set for the build, and never
 * runs in development. Reports carry the error, the screen path and the app version, plus your account id so
 * one person's crashes can be grouped. No names, phone numbers, emails, photos or IP addresses are sent.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || '';
export const crashReportingEnabled = Boolean(dsn) && !__DEV__;

if (crashReportingEnabled) {
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    release: `good-eats@${Constants.expoConfig?.version ?? 'unknown'}`,
    beforeSend(event) {
      // Only the account id goes with a report. An explicit null IP stops Sentry filling it in from the connection.
      event.user = { id: event.user?.id, ip_address: null };
      delete event.request?.cookies;
      return event;
    },
    beforeBreadcrumb(crumb) {
      // Request URLs carry query strings with ids and search text; keep only the path.
      if (crumb.data && typeof crumb.data.url === 'string') crumb.data.url = crumb.data.url.split('?')[0];
      return crumb;
    },
  });
}

/** Wraps the root component so render errors and native crashes are reported. A no-op when reporting is off. */
export function withCrashReporting(component: React.ComponentType): React.ComponentType {
  return crashReportingEnabled ? Sentry.wrap(component) : component;
}

export function reportError(error: unknown, context?: Record<string, unknown>) {
  if (!crashReportingEnabled) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}

/** Ties reports to an account id only, so the same person's crashes group together. */
export function setReportingUser(userId: string | null) {
  if (!crashReportingEnabled) return;
  Sentry.setUser(userId ? { id: userId } : null);
}
