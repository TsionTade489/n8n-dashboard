"use client"
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

export function useTelegramUnreadCount() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    const fetchCount = async () => {
      try {
        // Try with direction filter first
        let query = supabase
          .from('interactions')
          .select('client_id', { count: 'exact', head: true })
          .eq('platform', 'Telegram')
          .is('replied_at', null)
          .eq('is_archived', false)

        const { count, error } = await query

        if (error) {
          // If error is about direction column, try without it
          if (error.message?.includes('direction') || error.code === 'PGRST116' || error.code === '42703') {
            console.log('Direction column not found, retrying without direction filter')
            const { count: retryCount, error: retryError } = await supabase
              .from('interactions')
              .select('client_id', { count: 'exact', head: true })
              .eq('platform', 'Telegram')
              .eq('needs_reply', true)
              .is('replied_at', null)
              .eq('is_archived', false)
            
            if (retryError) {
              console.error('Failed to fetch Telegram unread count:', retryError)
              setCount(0)
              return
            }
            
            setCount(retryCount ?? 0)
            console.log('Telegram unread count updated:', retryCount ?? 0)
            return
          }
          
          console.error('Failed to fetch Telegram unread count:', error)
          setCount(0)
          return
        }

        setCount(count ?? 0)
        console.log('Telegram unread count updated:', count ?? 0)
      } catch (err) {
        console.error('Exception fetching Telegram unread count:', err)
        setCount(0)
      }
    }

    fetchCount()

    // Subscribe to real-time updates for interactions table
    const channel = supabase
      .channel('telegram_unread_count')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'interactions',
          filter: 'platform=eq.Telegram'
        },
        (payload) => {
          console.log('Telegram unread count: Realtime update received', payload.eventType)
          // Add a small delay to ensure database changes are committed
          setTimeout(() => {
            fetchCount()
          }, 100)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  return count
}
