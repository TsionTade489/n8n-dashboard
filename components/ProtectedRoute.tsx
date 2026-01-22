"use client"
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2 } from 'lucide-react'

// 1. Updated Type to include 'admin'
type UserRole = 'manager' | 'employee' | 'admin' | 'administrator'

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: UserRole[]
  requireAuth?: boolean
}

export function ProtectedRoute({ 
  children, 
  allowedRoles = [],
  requireAuth = true 
}: ProtectedRouteProps) {
  const { user, role, loading } = useAuth()
  const router = useRouter()

  // Helper to normalize roles for checking
  const getNormalizedRole = (rawRole: any): string => {
    const r = String(rawRole || '').toLowerCase().trim();
    if (r === 'admin' || r === 'administrator' || r === 'manager') return 'manager';
    return r;
  };

  useEffect(() => {
    if (!loading) {
      if (requireAuth && !user) {
        router.push('/login')
        return
      }

      if (requireAuth && allowedRoles.length > 0 && role) {
        const normalizedUserRole = getNormalizedRole(role);
        
        // We check if the user's normalized role ('manager') matches 
        // ANY of the allowed roles normalized.
        const isAllowed = allowedRoles.some(allowed => getNormalizedRole(allowed) === normalizedUserRole);

        if (!isAllowed) {
          console.log('Access denied. Role:', role, 'Allowed:', allowedRoles)
          router.push('/')
          return
        }
      }
    }
  }, [user, role, loading, allowedRoles, requireAuth, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-white to-slate-50">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    )
  }

  if (requireAuth && !user) {
    return null
  }

  if (requireAuth && allowedRoles.length > 0 && role) {
    const normalizedUserRole = getNormalizedRole(role);
    const isAllowed = allowedRoles.some(allowed => getNormalizedRole(allowed) === normalizedUserRole);
    
    if (!isAllowed) {
      return null
    }
  }

  return <>{children}</>
}