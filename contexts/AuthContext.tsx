"use client"
import { createContext, useContext, useEffect, useState } from 'react'
import { User, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

// 1. Updated Type to include admin
type UserRole = 'manager' | 'employee' | 'admin' | 'administrator'

interface AuthContextType {
  user: User | null
  session: Session | null
  role: UserRole | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: any }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchUserRole = async (userId: string): Promise<UserRole | null> => {
    try {
      // Priority 1: Check user_metadata
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (currentUser?.user_metadata?.role) {
        const rawRole = String(currentUser.user_metadata.role).toLowerCase().trim() as UserRole
        console.log('Role from metadata:', rawRole)
        return rawRole
      }

      // Priority 2: Check 'employees' table (Updated from 'users' to 'employees')
      const { data, error } = await supabase
        .from('employees') 
        .select('role')
        .eq('id', userId)
        .single()

      if (error) {
        console.log('Role not found in employees table, defaulting to employee')
        return 'employee'
      }

      const dbRole = String(data?.role || '').toLowerCase().trim() as UserRole
      console.log('Role from database:', dbRole)
      return dbRole

    } catch (error) {
      console.error('Error fetching user role:', error)
      return 'employee'
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        const userRole = await fetchUserRole(session.user.id)
        setRole(userRole)
      }
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        const userRole = await fetchUserRole(session.user.id)
        setRole(userRole)
      } else {
        setRole(null)
      }
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (data.user) {
      const userRole = await fetchUserRole(data.user.id)
      setRole(userRole)
    }
    return { error }
  }

  const signOut = async () => {
    try {
      // Clear state first to prevent any UI flicker
      setUser(null)
      setSession(null)
      setRole(null)
      
      // Then sign out from Supabase
      const { error } = await supabase.auth.signOut()
      if (error) {
        console.error('Error signing out:', error)
        // Don't throw - we've already cleared state
      } else {
        console.log('User signed out successfully')
      }
    } catch (error) {
      console.error('Sign out error:', error)
      // State is already cleared, so we can continue
    }
  }

  return (
    <AuthContext.Provider value={{ user, session, role, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider')
  return context
}