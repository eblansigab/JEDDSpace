import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl) {
  throw new Error('Missing required environment variable VITE_SUPABASE_URL. See web/.env.example.')
}

if (!supabaseKey) {
  throw new Error('Missing required environment variable VITE_SUPABASE_ANON_KEY. See web/.env.example.')
}

const authConfig = {
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
  lock: async (name, _acquireTimeout, fn) => {
    const result = await fn()
    return result
  },
}

export const supabaseClient = createClient(supabaseUrl, supabaseKey, {
  auth: authConfig,
})

const signupAuthConfig = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
  storageKey: 'jeddspace-signup-auth-token',
  lock: async (name, _acquireTimeout, fn) => {
    const result = await fn()
    return result
  },
}

export const signupClient = createClient(supabaseUrl, supabaseKey, {
  auth: signupAuthConfig,
})
