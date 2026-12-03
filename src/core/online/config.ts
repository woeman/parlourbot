/**
 * Where the online leaderboards live (a Supabase project; see supabase/setup.sql and docs/ONLINE.md).
 * Both values are public by design: the key only lets the app call the pb_* functions.
 * A build can override them with VITE_PB_ONLINE_URL / VITE_PB_ONLINE_KEY. Empty = online boards switched off.
 */
export const ONLINE_URL: string = (import.meta.env?.VITE_PB_ONLINE_URL as string | undefined) || '';
export const ONLINE_KEY: string = (import.meta.env?.VITE_PB_ONLINE_KEY as string | undefined) || '';
export const onlineConfigured = () => !!(ONLINE_URL && ONLINE_KEY);
