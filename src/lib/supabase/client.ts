import { createBrowserClient } from '@supabase/ssr'
import { createClient as createPlainClient, type SupabaseClient } from '@supabase/supabase-js'

import { serverConfig, type ServerConfig } from '@/lib/shared/server-config'

let current: { server: string; client: SupabaseClient } | null = null

/** One client for the server in use. Changing the server makes a new one. */
export function createClient(): SupabaseClient {
  // With no server set up there is no session, so this address is never called.
  const { supabaseUrl, publishableKey } = serverConfig() ?? { supabaseUrl: 'https://not-set-up.invalid', publishableKey: 'none' }
  const server = `${supabaseUrl} ${publishableKey}`
  if (current?.server !== server) {
    const client = createBrowserClient(supabaseUrl, publishableKey, { isSingleton: false })
    // Prerendering has no browser to keep one for.
    if (typeof window === 'undefined') return client
    current = { server, client }
  }
  return current.client
}

/** A client for a server the user is trying out. Its session is kept nowhere, so the one in use stays as it is. */
export function createTrialClient({ supabaseUrl, publishableKey }: ServerConfig): SupabaseClient {
  return createPlainClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sync-trial' },
  })
}
