import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const memory = new Map<string, string>();

const memoryStorage = {
  getItem: async (key: string) => memory.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: async (key: string) => {
    memory.delete(key);
  },
};

/** AsyncStorage blows up during Expo web static SSR (`window` missing). */
export const authStorage =
  Platform.OS === 'web' && typeof window === 'undefined' ? memoryStorage : AsyncStorage;
