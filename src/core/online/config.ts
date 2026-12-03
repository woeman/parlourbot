/**
 * Where the online leaderboards live (a Supabase project; see supabase/setup.sql and docs/ONLINE.md).
 * Both values are public by design: the key only lets the app call the pb_* functions.
 * A build can override them with VITE_PB_ONLINE_URL / VITE_PB_ONLINE_KEY. Replace the defaults below with empty strings to switch the online boards off.
 */
export const ONLINE_URL: string = (import.meta.env?.VITE_PB_ONLINE_URL as string | undefined) || 'https://sartyrsrsunmegxmgtcp.supabase.co';
export const ONLINE_KEY: string = (import.meta.env?.VITE_PB_ONLINE_KEY as string | undefined) || 'sb_publishable_l-8YFf1rZ7sJE8LBuNOZ_Q_vVOrCXkB';
export const onlineConfigured = () => !!(ONLINE_URL && ONLINE_KEY);
