import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';
import { AppState, Platform } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  '';

export const SUPABASE_MEDIA_BUCKET = 'note-media';

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl.trim() && supabaseKey.trim());
}

const memoryFallbackStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const authStorage =
  typeof globalThis.localStorage !== 'undefined'
    ? globalThis.localStorage
    : memoryFallbackStorage;

let clientInstance: SupabaseClient | null = null;
let appStateSubscribed = false;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseKey, {
      auth: {
        storage: authStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }

  if (!appStateSubscribed && Platform.OS !== 'web') {
    appStateSubscribed = true;
    AppState.addEventListener('change', (state) => {
      if (!clientInstance) return;
      if (state === 'active') {
        clientInstance.auth.startAutoRefresh();
      } else {
        clientInstance.auth.stopAutoRefresh();
      }
    });
  }

  return clientInstance;
}
