import {
  createContext,
  useContext,
  useEffect,
  useState
} from 'react'

import { supabaseClient } from '../supabase/supabaseClient'
import { withRoleDerivedFields } from '../utils/roleMetadata'

const AuthContext = createContext()

/**
 * Ensures an employee record exists for the given user. If the user was
 * confirmed manually in the dashboard (bypassing the email flow) or if the
 * deferred-creation in AuthCallbackPage never ran, there may be no row in
 * `employee` for this user. This function creates a minimal one so the rest
 * of the app has a profile to display.
 */
const ensureEmployeeRecord = async (user) => {
  if (!user?.id) return null

  try {
    const { data: existing, error: selectError } = await supabaseClient
      .from('employee')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (selectError) {
      console.error('Failed to check employee record:', selectError?.message ?? String(selectError))
      return null
    }

    if (existing) {
      return existing
    }

    const meta = user.user_metadata || {}
    const emailName = (user.email || '').split('@')[0] || ''
    const fallbackFirstName = meta.first_name || emailName || 'Unknown'
    const fallbackLastName = meta.last_name || 'User'
    const rawRole = String(meta.role || 'employee').trim() || 'employee'
    const roleName = rawRole.toLowerCase() === 'admin' ? 'admin' : rawRole

    let roleId = null
    try {
      const { data: roleRow } = await supabaseClient
        .from('roles')
        .select('role_id')
        .eq('role_name', roleName)
        .maybeSingle()
      roleId = roleRow?.role_id || null
    } catch {
      // proceed without role_id if lookup fails
    }

    const fallbackPosition = roleName || 'employee'

    const { data: inserted, error: insertError } = await supabaseClient
      .from('employee')
      .insert([
        {
          user_id: user.id,
          first_name: fallbackFirstName,
          last_name: fallbackLastName,
          position: fallbackPosition,
          department: meta.department || 'General',
          employee_type: meta.employee_type || 'staff',
          role: fallbackPosition,
          role_id: roleId,
          email: user.email,
        },
      ])
      .select()
      .single()

    if (insertError) {
      console.error('Failed to create employee record:', insertError?.message ?? String(insertError))
      return null
    }

    return inserted
  } catch (e) {
    console.error('Failed to ensure employee record:', e?.message ?? String(e))
    return null
  }
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isEmailVerified, setIsEmailVerified] = useState(false)

  const refreshSessionIfNeeded = async () => {
    try {
      const {
        data: { session },
        error,
      } = await supabaseClient.auth.getSession()

      if (error) {
        throw error
      }

      if (!session) {
        return null
      }

      const expiresAtMs = Number(session.expires_at || 0) * 1000
      const refreshThresholdMs = Date.now() + 60_000

      if (expiresAtMs <= refreshThresholdMs) {
        const { data: refreshed, error: refreshError } = await supabaseClient.auth.refreshSession()
        if (refreshError) {
          console.warn('Session refresh failed; continuing with current session:', refreshError?.message ?? String(refreshError))
          return session
        }

        return refreshed.session || session
      }

      return session
    } catch (err) {
      console.warn('Failed to refresh session:', err?.message ?? String(err))
      return null
    }
  }

  useEffect(() => {
    let mounted = true

    const refreshOnVisibleState = async () => {
      const session = await refreshSessionIfNeeded()
      if (session) {
        await loadUser(session)
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshOnVisibleState()
      }
    }

    const handleFocus = () => {
      refreshOnVisibleState()
    }

    const refreshInterval = setInterval(() => {
      refreshOnVisibleState()
    }, 60_000)

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleFocus)

    const loadUser = async (session, isInitial = false) => {
      if (isInitial && mounted) {
        setLoading(true)
        setProfile(null)
      }

      const currentUser = session?.user
      if (mounted) {
        setUser(currentUser)
        setIsEmailVerified(!!currentUser?.email_confirmed_at)
      }

      if (currentUser) {
        const { data, error } = await supabaseClient
          .from('employee')
          .select('*')
          .eq('user_id', currentUser.id)
          .maybeSingle()

        if (error) {
          console.error('Failed to load employee profile:', error?.message ?? String(error))
          if (mounted) setProfile(null)
        } else if (data) {
          if (mounted) setProfile(withRoleDerivedFields(data))
        } else {
          const created = await ensureEmployeeRecord(currentUser)
          if (mounted) setProfile(created ? withRoleDerivedFields(created) : created)
        }
      } else if (mounted) {
        setProfile(null)
      }

      if (isInitial && mounted) {
        setLoading(false)
      }
    }

    const initialize = async () => {
      try {
        const session = await refreshSessionIfNeeded()
        await loadUser(session, true)
      } catch (err) {
        console.error('Failed to initialize authentication:', err?.message ?? String(err))
        if (mounted) {
          setUser(null)
          setProfile(null)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    initialize()

    const { data: listener } = supabaseClient.auth.onAuthStateChange(
      async (_event, session) => {
        await loadUser(session, false)
      }
    )

    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleFocus)
      clearInterval(refreshInterval)
      const subscription = listener?.subscription
      subscription?.unsubscribe?.()
    }
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isEmailVerified,
        signOut: () => supabaseClient.auth.signOut()
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
