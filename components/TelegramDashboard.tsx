"use client"
import { useEffect, useState, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { Send, Loader2, CheckCircle2, User, UserCircle, Edit2, Trash2, X, Check, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/AuthContext'

// Helper function to format relative time like Telegram
function formatTelegramTime(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000)
  
  if (diffInSeconds < 60) {
    return 'Just now'
  } else if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60)
    return `${minutes}m ago`
  } else if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600)
    return `${hours}h ago`
  } else {
    const days = Math.floor(diffInSeconds / 86400)
    if (days === 1) return 'Yesterday'
    if (days < 7) return `${days}d ago`
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
}

// Get client name safely
function getClientName(msg: any): string {
  if (msg.client_name && msg.client_name !== 'undefined' && msg.client_name !== 'KUNDEFINED') {
    return msg.client_name
  }
  if (msg.client_email && msg.client_email !== 'undefined') {
    return msg.client_email
  }
  if (msg.client_id && msg.client_id !== 'undefined') {
    return `Client ${msg.client_id}`
  }
  return 'Client'
}

interface TelegramDashboardProps {
  isDarkMode: boolean
  setIsDarkMode: (value: boolean) => void
}

export default function TelegramDashboard({ isDarkMode, setIsDarkMode }: TelegramDashboardProps) {
  const { user } = useAuth()
  const THIRTY_MINUTES = 30 * 60 * 1000
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedMessage, setSelectedMessage] = useState<any>(null)
  const [replyText, setReplyText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendSuccess, setSendSuccess] = useState(false)
  const [editingMessage, setEditingMessage] = useState<any>(null)
  const [editText, setEditText] = useState('')
  const [currentTime, setCurrentTime] = useState(new Date())
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const chatContainerRef = useRef<HTMLDivElement>(null)

 const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // Check if message is within 30 minutes
  const isWithin30Minutes = (repliedAt: string): boolean => {
    if (!repliedAt) return false
    const replyTimestamp = new Date(repliedAt).getTime()
    return Date.now() - replyTimestamp < THIRTY_MINUTES
  }

  // Get minutes remaining until message is cleared
  const getMinutesRemaining = (repliedAt: string): number => {
    if (!repliedAt) return 0
    const replyTimestamp = new Date(repliedAt).getTime()
    const diffInMs = replyTimestamp + THIRTY_MINUTES - Date.now()
    return Math.max(0, Math.ceil(diffInMs / (1000 * 60)))
  }

  // Filter messages - remove messages where reply is older than 30 minutes
  // Client messages should stay visible for at least 30 minutes after reply is sent
  const filterMessages = (allMessages: any[]): any[] => {
    return allMessages.filter(msg => {
      // Always show client messages that haven't been replied to yet
      if (!msg.replied_at || msg.replied_at === null || msg.replied_at === '') {
        return true
      }
      
      // Check if message should be visible: not replied OR replied within last 30 minutes
      try {
        const replyTimestamp = new Date(msg.replied_at).getTime()
        if (isNaN(replyTimestamp)) {
          // Invalid date, keep the message to be safe
          console.warn('Invalid replied_at date for message:', msg.id, msg.replied_at)
          return true
        }
        
        const isVisible = !msg.replied_at || (Date.now() - replyTimestamp < THIRTY_MINUTES)
        return isVisible
      } catch (error) {
        console.error('Error filtering message:', error, msg)
        // On error, keep the message to be safe
        return true
      }
    })
  }

  // Fetch messages
  const fetchMessages = async () => {
    try {
      // Try to fetch with platform filter first, but handle if platform column doesn't exist
      let query = supabase
        .from('interactions')
        .select('*')
        .eq('is_archived', false)
        .order('received_at', { ascending: true })
        .limit(100)

      // Only filter by platform if the column exists (some databases might not have it)
      // We'll filter client-side if needed
      const { data, error } = await query

      if (error) {
        console.error('Supabase query error:', error)
        // If error is about platform column, try without it
        if (error.message?.includes('platform') || error.code === 'PGRST116') {
          const { data: fallbackData, error: fallbackError } = await supabase
            .from('interactions')
            .select('*')
            .order('received_at', { ascending: true })
            .limit(100)

          // Then filter:
          
          if (fallbackError) {
            throw fallbackError
          }
          
          // Filter client-side for Telegram messages (check if content or other fields indicate Telegram)
          const telegramMessages = (fallbackData || []).filter((msg: any) => {
            // If platform column exists, use it; otherwise assume all are Telegram for this dashboard
            return msg.platform === 'Telegram' || msg.platform === undefined
          })
          
          const filtered = filterMessages(telegramMessages)
          
          // Preserve messages that are currently syncing (being edited)
          setMessages(prevMessages => {
            const syncingMessages = prevMessages.filter(m => m.isSyncing)
            const syncingIds = new Set(syncingMessages.map(m => m.id))
            
            // Merge: keep syncing messages from previous state, update others from fetched data
            const updatedMessages = filtered.map((msg: any) => {
              if (syncingIds.has(msg.id)) {
                // Keep the syncing message from previous state (with updated content)
                return syncingMessages.find(m => m.id === msg.id) || msg
              }
              return msg
            })
            
            // Add any syncing messages that might not be in the filtered results
            syncingMessages.forEach(syncingMsg => {
              if (!updatedMessages.find((m: any) => m.id === syncingMsg.id)) {
                updatedMessages.push(syncingMsg)
              }
            })
            
            return updatedMessages
          })
        } else {
          throw error
        }
      } else {
        // Filter for Telegram messages if platform column exists
        const telegramMessages = (data || []).filter((msg: any) => {
          return msg.platform === 'Telegram' || msg.platform === undefined
        })
        
        // Filter messages based on 15-minute rule
        const filtered = filterMessages(telegramMessages)
        
        // Preserve messages that are currently syncing (being edited)
        setMessages(prevMessages => {
          const syncingMessages = prevMessages.filter(m => m.isSyncing)
          const syncingIds = new Set(syncingMessages.map(m => m.id))
          
          // Merge: keep syncing messages from previous state, update others from fetched data
          const updatedMessages = filtered.map((msg: any) => {
            if (syncingIds.has(msg.id)) {
              // Keep the syncing message from previous state (with updated content)
              return syncingMessages.find(m => m.id === msg.id) || msg
            }
            return msg
          })
          
          // Add any syncing messages that might not be in the filtered results
          syncingMessages.forEach(syncingMsg => {
            if (!updatedMessages.find((m: any) => m.id === syncingMsg.id)) {
              updatedMessages.push(syncingMsg)
            }
          })
          
          return updatedMessages
        })
      }
    } catch (error: any) {
      console.error('Error fetching messages:', error)
      console.error('Error details:', {
        message: error?.message,
        code: error?.code,
        details: error?.details,
        hint: error?.hint
      })
      // Set empty array on error to prevent UI issues
      setMessages([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchMessages()

    // Subscribe to realtime updates
    const channel = supabase
      .channel('realtime_telegram')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'interactions',
          filter: 'platform=eq.Telegram'
        },
        (payload) => {
          const messageId = (payload.new as any)?.id || (payload.old as any)?.id
          const updatedMessage = payload.new as any
          console.log('Realtime update:', payload.eventType, 'for message:', messageId)
          
          if (updatedMessage?.replied_at) {
            const replyDate = new Date(updatedMessage.replied_at)
            const now = new Date()
            const diffInMinutes = (now.getTime() - replyDate.getTime()) / (1000 * 60)
            console.log('Message has reply. Age:', diffInMinutes.toFixed(2), 'minutes. Will stay visible for 30 minutes.')
          }
          
          // Add delay to ensure database update is fully committed
          // This prevents race conditions where the message might be filtered out too early
          setTimeout(() => {
            fetchMessages()
          }, 500)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Update current time and filter messages every minute to ensure 30-minute timer expires
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date())
      setMessages(prevMessages => filterMessages(prevMessages))
    }, 60000) // Update every minute
    return () => clearInterval(interval)
  }, [])

  // Handle reply
  const handleSendReply = async () => {
    if (!selectedMessage || !replyText.trim() || sending) return

    setSending(true)
    setSendSuccess(false)
    
    const replyContent = replyText.trim()
    const messageId = selectedMessage.id
    
    try {
      console.log('Sending reply to Telegram...', {
        action: 'send',
        interaction_id: selectedMessage.id,
        recipient_id: selectedMessage.chat_id,
        message_id: selectedMessage.message_id,
        body_text: replyText.trim()
      })

      // Create a timeout promise (30 seconds max)
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Request timeout - webhook took too long to respond')), 30000)
      })

      
      const fetchPromise = fetch('https://n8n.blihmarketing.com/webhook/telegram-pm-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send', 
          interaction_id: selectedMessage.id, 
          recipient_id: selectedMessage.chat_id, 
          message_id: selectedMessage.message_id, 
          body_text: replyContent,
          employee_name: user?.user_metadata?.full_name || "Team Member"
        })
      })

      let response
      try {
        // Race between fetch and timeout
        response = await Promise.race([fetchPromise, timeoutPromise]) as Response
        console.log('Webhook response status:', response.status)
      } catch (timeoutError: any) {
        console.warn('Webhook timeout or error:', timeoutError)
        // Continue with Supabase update even if webhook times out
        // The message might have been sent to Telegram
        response = null
      }

      // Update Supabase immediately (don't wait for webhook response)
      // This ensures the UI updates even if webhook is slow or fails
      const repliedAtTimestamp = new Date().toISOString()
      const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || "Team Member"
      console.log('Updating Supabase with replied_at:', repliedAtTimestamp)
      
      const { data: updatedData, error: updateError } = await supabase
        .from('interactions')
        .update({
          replied_at: new Date().toISOString(),
          pm_reply_content: replyContent,
          status: 'replied',
          assigned_to: userName
        })
        .eq('id', messageId)
        .select()

      if (updateError) {
        console.error('Supabase update error:', updateError)
        // Still continue - try to update UI
      } else {
        console.log('Supabase updated successfully. Message will stay visible for 30 minutes.')
        if (updatedData && updatedData[0]) {
          console.log('Updated message replied_at:', updatedData[0].replied_at)
        }
      }

      // Clear form and show success immediately
      setSendSuccess(true)
      setReplyText('')
      setSelectedMessage(null)
      
      // Wait longer to ensure Supabase update is fully committed and propagated
      // This prevents race conditions where the filter might run before the update is visible
      await new Promise(resolve => setTimeout(resolve, 800))
      
      // Refresh messages - the client message should still be visible with the reply
      // It will stay visible for 30 minutes from the replied_at timestamp
      await fetchMessages()
      
      // Double-check: verify the message is still in the list after refresh
      setTimeout(async () => {
        await fetchMessages()
        console.log('Double-check: Refreshed messages. Client message should still be visible for 30 minutes.')
      }, 1000)
      
      // Clear loading and success states
      setSending(false)
      setTimeout(() => {
        setSendSuccess(false)
      }, 2000)
      
      // Log webhook response if available
      if (response) {
        try {
          const responseText = await response.text()
          console.log('Webhook response:', responseText)
        } catch (e) {
          console.log('Could not read webhook response')
        }
      }

    } catch (error) {
      console.error('Failed to send reply:', error)
      
      // Always clear loading state, even on error
      setSending(false)
      setSendSuccess(false)
      
      // Still try to update Supabase in case message was sent
      try {
        const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || "Team Member"
        await supabase
          .from('interactions')
          .update({
            replied_at: new Date().toISOString(),
            pm_reply_content: replyContent,
            status: 'replied',
            assigned_to: userName
          })
          .eq('id', messageId)
          .eq('status', 'pending')
          .eq('platform', 'telegram')
        await fetchMessages()
        alert('Message may have been sent. Please check Telegram. If not, try again.')
      } catch (updateError) {
        alert('Failed to send reply. Please try again.')
      }
    }
  }


  // Handle edit reply
  const handleEditReply = async (msg: any) => {
    if (!editText.trim()) return

    try {
      console.log('Editing reply...', {
        action: 'edit',
        interaction_id: msg.id,
        recipient_id: msg.chat_id,
        message_id: msg.bot_reply_id,
        body_text: editText.trim()
      })

      // Update via Telegram webhook with edit action
      const response = await fetch('https://n8n.blihmarketing.com/webhook/telegram-pm-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',// Matches the 'edit' path in your n8n Switch node 
          interaction_id: msg.id,
          recipient_id: msg.chat_id, // The group ID (-100...)
          message_id: msg.bot_reply_id, // The ID of the bot's message bubble
          body_text: editText.trim(), // The new message content
          employee_name: user?.user_metadata?.full_name || "Team Member"
        })
      })

      if (response.ok) {
        const currentMessageId = msg.id
        const newText = editText.trim()
        
        // Update local state immediately for instant UI update with syncing flag
        setMessages(prev => 
          prev.map(m => 
            m.id === currentMessageId 
              ? { ...m, pm_reply_content: newText, content: newText, isSyncing: true }
              : m
          )
        )

        // Update Supabase
        const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || "Team Member"
        const { error: updateError } = await supabase
          .from('interactions')
          .update({
            pm_reply_content: editText.trim(),
            assigned_to: userName
          })
          .eq('id', msg.id)
          .eq('platform', 'telegram')

        if (updateError) {
          console.error('Supabase update error:', updateError)
        }

        setEditingMessage(null)
        setEditText('')
        
        // Clear syncing flag after 5 seconds to allow n8n to finish database update
        setTimeout(() => {
          setMessages(prev => 
            prev.map(m => 
              m.id === currentMessageId 
                ? { ...m, isSyncing: false }
                : m
            )
          )
        }, 5000)
        
        // Refresh messages but syncing messages will be preserved
        await fetchMessages()
      } else {
        console.warn('Webhook returned non-ok status')
        alert('Failed to edit reply. Please try again.')
      }
    } catch (error) {
      console.error('Failed to edit reply:', error)
      alert('Failed to edit reply. Please try again.')
    }
  }

  // Handle delete reply
  const handleDeleteReply = async (msg: any) => {
    if (!confirm('Are you sure you want to delete this reply?')) return

    try {
      console.log('Deleting reply...', {
        action: 'delete',
        interaction_id: msg.id,
        recipient_id: msg.chat_id,
        message_id: msg.bot_reply_id
      })

      // Delete via Telegram webhook with delete action
      const response = await fetch('https://n8n.blihmarketing.com/webhook/telegram-pm-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete', // This tells n8n which path to take
          interaction_id: msg.id,
          recipient_id: msg.chat_id,
          message_id: msg.bot_reply_id, // This tells the bot which bubble to pop
        })
      })

      // Clear reply in Supabase (set replied_at and pm_reply_content to null)
      const { error: updateError } = await supabase
        .from('interactions')
        .update({
          replied_at: null,
          pm_reply_content: null,
        })
        .eq('id', msg.id)

      if (updateError) {
        console.error('Supabase update error:', updateError)
      }

      await fetchMessages()

      if (!response.ok) {
        console.warn('Webhook returned non-ok status but delete was processed')
      }
    } catch (error) {
      console.error('Failed to delete reply:', error)
      alert('Failed to delete reply. Please try again.')
    }
  }

  if (loading) {
    return (
      <div className={`flex items-center justify-center h-[calc(100vh-80px)] w-full ${isDarkMode ? 'bg-[#212121]' : 'bg-white'}`}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#14b8a6' }} />
      </div>
    )
  }

  const unrepliedCount = messages.filter(m => !m.replied_at).length

  return (
    <div className={`flex flex-col h-[calc(100vh-80px)] w-full rounded-none shadow-none border-0 overflow-hidden ${
      isDarkMode 
        ? 'bg-[#212121]' 
        : 'bg-white'
    }`}>
      {/* Chat Header - Telegram style dark header with teal accents */}
      <div className={`bg-[#1e1e1e] text-white px-4 sm:px-6 py-3 flex items-center justify-between border-b ${
        isDarkMode ? 'border-gray-700' : 'border-gray-200'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-cyan-400 rounded-full flex items-center justify-center font-bold text-lg shadow-lg shadow-teal-500/30">
            💬
          </div>
          <div>
            <h2 className="font-semibold text-base text-white">Telegram Messages</h2>
            <p className="text-xs text-gray-400">
              {messages.length} messages
              {unrepliedCount > 0 && (
                <span className="ml-2 px-2 py-0.5 bg-gradient-to-r from-teal-500 to-cyan-400 rounded-full text-white shadow-md shadow-teal-500/30">
                  {unrepliedCount} need reply
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Messages Container - Telegram style background with doodles */}
      <div 
        ref={chatContainerRef}
        className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 relative ${
          isDarkMode 
            ? 'bg-[#212121]' 
            : 'bg-[#f0f0f0]'
        }`}
        style={{ scrollBehavior: 'smooth' }}
      >
        {/* Decorative Doodles - Background elements */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ opacity: isDarkMode ? 0.08 : 0.12 }}>
          {/* Floating circles */}
          <div className="absolute top-10 left-10 w-32 h-32 rounded-full border-2" style={{ borderColor: '#14b8a6', transform: 'rotate(45deg)' }}></div>
          <div className="absolute top-40 right-20 w-24 h-24 rounded-full border-2" style={{ borderColor: '#06b6d4', transform: 'rotate(-30deg)' }}></div>
          <div className="absolute bottom-32 left-1/4 w-20 h-20 rounded-full border-2" style={{ borderColor: '#14b8a6' }}></div>
          <div className="absolute top-1/3 right-1/3 w-16 h-16 rounded-full border-2" style={{ borderColor: '#06b6d4', transform: 'rotate(60deg)' }}></div>
          <div className="absolute top-2/3 left-1/2 w-14 h-14 rounded-full border-2" style={{ borderColor: '#14b8a6', transform: 'rotate(-45deg)' }}></div>
          
          {/* Dotted patterns */}
          <svg className="absolute top-20 right-1/4 w-40 h-40" viewBox="0 0 100 100">
            <circle cx="20" cy="20" r="2" fill="#14b8a6" />
            <circle cx="40" cy="30" r="2" fill="#06b6d4" />
            <circle cx="60" cy="25" r="2" fill="#14b8a6" />
            <circle cx="80" cy="35" r="2" fill="#06b6d4" />
            <circle cx="30" cy="50" r="2" fill="#14b8a6" />
            <circle cx="50" cy="60" r="2" fill="#06b6d4" />
            <circle cx="70" cy="55" r="2" fill="#14b8a6" />
            <circle cx="25" cy="75" r="2" fill="#06b6d4" />
            <circle cx="45" cy="80" r="2" fill="#14b8a6" />
            <circle cx="65" cy="70" r="2" fill="#06b6d4" />
          </svg>
          
          <svg className="absolute bottom-20 left-10 w-32 h-32" viewBox="0 0 100 100">
            <circle cx="15" cy="15" r="1.5" fill="#14b8a6" />
            <circle cx="35" cy="20" r="1.5" fill="#06b6d4" />
            <circle cx="55" cy="15" r="1.5" fill="#14b8a6" />
            <circle cx="75" cy="25" r="1.5" fill="#06b6d4" />
            <circle cx="20" cy="45" r="1.5" fill="#14b8a6" />
            <circle cx="40" cy="50" r="1.5" fill="#06b6d4" />
            <circle cx="60" cy="45" r="1.5" fill="#14b8a6" />
            <circle cx="80" cy="55" r="1.5" fill="#06b6d4" />
          </svg>
          
          {/* Wavy lines */}
          <svg className="absolute bottom-20 left-1/3 w-60 h-20" viewBox="0 0 200 50">
            <path d="M 0 25 Q 50 10, 100 25 T 200 25" stroke="#14b8a6" strokeWidth="1.5" fill="none" />
            <path d="M 0 30 Q 50 15, 100 30 T 200 30" stroke="#06b6d4" strokeWidth="1.5" fill="none" />
          </svg>
          
          <svg className="absolute top-1/2 right-10 w-48 h-16" viewBox="0 0 200 50">
            <path d="M 0 20 Q 30 5, 60 20 T 120 20 T 180 20" stroke="#14b8a6" strokeWidth="1.2" fill="none" />
            <path d="M 0 35 Q 30 20, 60 35 T 120 35 T 180 35" stroke="#06b6d4" strokeWidth="1.2" fill="none" />
          </svg>
          
          {/* Geometric shapes */}
          <div className="absolute top-1/2 left-20 w-12 h-12 border-2" style={{ borderColor: '#14b8a6', transform: 'rotate(45deg)' }}></div>
          <div className="absolute bottom-40 right-40 w-10 h-10 border-2" style={{ borderColor: '#06b6d4', transform: 'rotate(30deg)' }}></div>
          <div className="absolute top-1/4 left-1/3 w-8 h-8 border-2" style={{ borderColor: '#14b8a6', transform: 'rotate(15deg)' }}></div>
          
          {/* Curved lines */}
          <svg className="absolute top-60 right-1/4 w-32 h-32" viewBox="0 0 100 100">
            <path d="M 10 50 Q 30 30, 50 50 T 90 50" stroke="#14b8a6" strokeWidth="1.5" fill="none" />
            <path d="M 10 70 Q 30 50, 50 70 T 90 70" stroke="#06b6d4" strokeWidth="1.5" fill="none" />
          </svg>
        </div>
        {messages.length === 0 ? (
          <div className={`flex flex-col items-center justify-center h-full ${
            isDarkMode ? 'text-gray-500' : 'text-gray-400'
          }`}>
            <div className="text-6xl mb-4">📭</div>
            <p className="text-lg font-medium">No more messages</p>
            <p className="text-sm">All messages have been handled or expired</p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isReply = !!msg.replied_at
            const clientName = getClientName(msg)
            const isSelected = selectedMessage?.id === msg.id

            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isReply ? 'flex-row-reverse' : 'flex-row'} transition-all duration-200 ${
                  isSelected ? 'ring-2 ring-offset-2 rounded-lg p-2 -m-2' : ''
                }`}
                style={{
                  ...(isSelected ? { boxShadow: '0 0 0 2px #14b8a6' } : {}),
                  animationDelay: `${index * 50}ms`
                }}
              >
                {/* Avatar - Telegram style with teal gradient */}
                {isReply ? (
                  // Employee/Admin/Manager avatar - Teal gradient circle
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-cyan-400 flex items-center justify-center text-white flex-shrink-0 shadow-lg shadow-teal-500/30">
                    <User className="w-5 h-5" />
                  </div>
                ) : (
                  // Client avatar - Different color (like Telegram)
                  <div className="w-10 h-10 rounded-full bg-[#5c9ce6] flex items-center justify-center text-white flex-shrink-0">
                    <UserCircle className="w-5 h-5" />
                  </div>
                )}

                {/* Message Bubble */}
                <div className={`flex flex-col ${isReply ? 'items-end' : 'items-start'} max-w-[75%] sm:max-w-[60%]`}>
                  {/* Client Name (only for client messages) - Telegram style */}
                  {!isReply && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs font-medium px-1 ${
                        isDarkMode ? 'text-[#8e8e93]' : 'text-gray-600'
                      }`}>
                        {clientName}
                      </span>
                      {msg.replied_at && isWithin30Minutes(msg.replied_at) && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-600 border border-green-500/30">
                          Replied • Clearing in {getMinutesRemaining(msg.replied_at)} mins
                        </span>
                      )}
                    </div>
                  )}

                  {/* Message Bubble - Clickable for client messages */}
                  {editingMessage?.id === msg.id ? (
                    // Don't show bubble when editing - show textarea below instead
                    null
                  ) : (
                    <div
                      onClick={() => {
                        if (!isReply && !msg.replied_at) {
                          setSelectedMessage(msg)
                          setReplyText('')
                        }
                      }}
                      className={`px-3 py-2 transition-all duration-200 ${
                        isReply
                          ? 'bg-[#3390ec] text-white rounded-2xl rounded-tr-sm cursor-default'
                          : isSelected
                          ? isDarkMode
                            ? 'bg-[#2f2f2f] border-2 rounded-2xl rounded-tl-sm cursor-pointer'
                            : 'bg-white border-2 rounded-2xl rounded-tl-sm cursor-pointer'
                          : isDarkMode
                          ? 'bg-[#2f2f2f] text-white rounded-2xl rounded-tl-sm cursor-pointer hover:bg-[#3a3a3a]'
                          : 'bg-white text-gray-800 rounded-2xl rounded-tl-sm cursor-pointer hover:bg-gray-50'
                      }`}
                      style={!isReply && isSelected ? { borderColor: '#14b8a6' } : undefined}
                    >
                      <p className={`text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words ${
                        isReply 
                          ? 'text-white' 
                          : isDarkMode 
                          ? 'text-white' 
                          : 'text-gray-800'
                      }`}>
                        {isReply ? msg.pm_reply_content : msg.content}
                      </p>
                    </div>
                  )}

                  {/* Timestamp, Status, and Edit/Delete buttons for replies */}
                  <div className={`flex items-center gap-1.5 mt-1 px-1 ${isReply ? 'flex-row-reverse' : 'flex-row'}`}>
                    <span className={`text-xs ${
                      isReply 
                        ? 'text-[#8e8e93]' 
                        : isDarkMode 
                        ? 'text-[#8e8e93]' 
                        : 'text-gray-500'
                    }`}>
                      {formatTelegramTime(isReply ? msg.replied_at : msg.received_at)}
                    </span>
                    {isReply && (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" style={{ color: '#14b8a6' }} />
                        {/* Edit/Delete buttons - only show if within 30 minutes */}
                        {isWithin30Minutes(msg.replied_at) && (
                          <div className="flex items-center gap-1 ml-2">
                            {editingMessage?.id === msg.id ? (
                              // Edit mode - show cancel and save buttons
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setEditingMessage(null)
                                    setEditText('')
                                  }}
                                  className="p-1 rounded hover:bg-teal-600/30 transition-colors"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" style={{ color: '#14b8a6' }} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleEditReply(msg)
                                  }}
                                  className="p-1 rounded hover:bg-teal-600/30 transition-colors"
                                  title="Save"
                                >
                                  <Check className="w-3.5 h-3.5" style={{ color: '#14b8a6' }} />
                                </button>
                              </>
                            ) : (
                              // Normal mode - show edit and delete buttons
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setEditingMessage(msg)
                                    setEditText(msg.pm_reply_content || '')
                                  }}
                                  className="p-1 rounded hover:bg-teal-600/30 transition-colors"
                                  title="Edit"
                                >
                                  <Edit2 className="w-3.5 h-3.5" style={{ color: '#14b8a6' }} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteReply(msg)
                                  }}
                                  className="p-1 rounded hover:bg-red-500/30 transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" style={{ color: '#14b8a6' }} />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {!isReply && !msg.replied_at && (
                      <span className="text-xs text-orange-500 font-medium"></span>
                    )}
                  </div>
                  
                  {/* Edit input field (shown when editing) */}
                  {editingMessage?.id === msg.id && (
                    <div className="mt-2 w-full">
                      <Textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className={`w-full min-h-[80px] resize-none focus:ring-teal-500 ${
                          isDarkMode 
                            ? 'bg-gray-700 text-gray-100 border-gray-600' 
                            : 'bg-white text-gray-800'
                        }`}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && e.shiftKey === false) {
                            e.preventDefault()
                            handleEditReply(msg)
                          }
                          if (e.key === 'Escape') {
                            setEditingMessage(null)
                            setEditText('')
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply Input Area - Telegram style */}
      {selectedMessage && (
        <div className={`border-t p-4 animate-in slide-in-from-bottom duration-300 ${
          isDarkMode 
            ? 'border-gray-700 bg-[#1e1e1e]' 
            : 'border-gray-200 bg-white'
        }`}>
          <div className={`border rounded-lg p-3 mb-3 ${
            isDarkMode 
              ? 'bg-[#2f2f2f] border-gray-700' 
              : 'bg-gray-50 border-gray-200'
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1">
                <p className={`text-xs font-semibold mb-1`} style={{ color: '#14b8a6' }}>Replying to:</p>
                <p className={`text-sm line-clamp-2 ${
                  isDarkMode ? 'text-gray-300' : 'text-gray-700'
                }`}>{selectedMessage.content}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedMessage(null)
                  setReplyText('')
                }}
                className={isDarkMode ? 'text-gray-400 hover:text-gray-200' : 'text-gray-500 hover:text-gray-700'}
              >
                ✕
              </Button>
            </div>
          </div>
          <div className="flex gap-2">
            <Textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Type your reply... (Press Enter to send, Shift+Enter for new line)"
              className={`flex-1 min-h-[80px] resize-none focus:border-teal-500 focus:ring-teal-500 ${
                isDarkMode 
                  ? 'bg-[#2f2f2f] text-white border-gray-600 placeholder-gray-500' 
                  : 'bg-white border-gray-300 text-gray-800'
              }`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !sending) {
                  e.preventDefault()
                  handleSendReply()
                }
              }}
              autoFocus
            />
            <Button
              onClick={handleSendReply}
              disabled={!replyText.trim() || sending}
              className={`px-6 h-auto transition-all bg-gradient-to-r from-teal-500 to-cyan-400 hover:from-teal-600 hover:to-cyan-500 text-white shadow-md hover:shadow-lg shadow-teal-500/30`}
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : sendSuccess ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </Button>
          </div>
          {sendSuccess && (
            <p className={`text-xs font-medium mt-2 animate-in fade-in ${
              isDarkMode ? 'text-green-400' : 'text-green-600'
            }`}>
              ✓ Reply sent successfully!
            </p>
          )}
        </div>
      )}

      {/* Select Message Prompt - Telegram style */}
      {!selectedMessage && messages.length > 0 && (
        <div className={`border-t p-4 animate-in slide-in-from-bottom duration-300 ${
          isDarkMode 
            ? 'border-gray-700 bg-[#1e1e1e]' 
            : 'border-gray-200 bg-gray-50'
        }`}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1">
              <p className={`text-sm font-semibold mb-1 ${
                isDarkMode ? 'text-gray-200' : 'text-gray-700'
              }`}>Ready to reply?</p>
              <p className={`text-xs ${
                isDarkMode ? 'text-gray-400' : 'text-gray-500'
              }`}>Click on any message above or use the button below</p>
            </div>
            <Button
              onClick={() => {
                // Select the first unreplied message, or last message
                const unreplied = messages.find(m => !m.replied_at)
                setSelectedMessage(unreplied || messages[messages.length - 1])
                scrollToBottom()
              }}
              className="bg-gradient-to-r from-teal-500 to-cyan-400 hover:from-teal-600 hover:to-cyan-500 text-white shadow-md hover:shadow-lg shadow-teal-500/30 transition-all"
            >
              Select Message
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}