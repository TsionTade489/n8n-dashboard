"use client"
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ReplyDialog } from "@/components/ReplyDialog"
import AnalysisDashboard from '@/components/AnalysisDashboard'
import TelegramDashboard from '@/components/TelegramDashboard'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { useAuth } from '@/contexts/AuthContext'
import { DashboardHeader } from '@/components/DashboardHeader' 
import ReplyBox from '@/components/ReplyBox'
import { MessageViewer } from '@/components/MessageViewer'
import { MessageSquare } from 'lucide-react'

function formatReplyTime(repliedAt: string): string {
  const replyDate = new Date(repliedAt)
  const now = new Date()
  const diffInSeconds = Math.floor((now.getTime() - replyDate.getTime()) / 1000)
  if (diffInSeconds < 60) return `${diffInSeconds}s ago`
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`
  return replyDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function Dashboard() {
  const router = useRouter()
  const [messages, setMessages] = useState<any[]>([])
  const [unrepliedCount, setUnrepliedCount] = useState<number>(0)
  const [dataLoading, setDataLoading] = useState(true)
  const [dataError, setDataError] = useState<string | null>(null)
  const { user, role, loading, signOut } = useAuth()
  
  const [activeTab, setActiveTab] = useState<'inbox' | 'analysis' | 'telegram'>('inbox')
  const [initialTabSet, setInitialTabSet] = useState(false)
  const [isDarkMode, setIsDarkMode] = useState(true)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerContent, setViewerContent] = useState('')
  const [viewerTitle, setViewerTitle] = useState('')
  const [viewerTimestamp, setViewerTimestamp] = useState<string | undefined>(undefined)
  const [emailView, setEmailView] = useState<'inbox' | 'history'>('inbox')
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    if (!loading && role !== null && !initialTabSet) {
      const isManagerRole = role === 'manager' || role === 'admin' || role === 'administrator'
      if (isManagerRole) setActiveTab('inbox')
      setInitialTabSet(true)
    }
  }, [role, loading, initialTabSet])
  
  // Define getData function outside useEffect so it can be accessed by other useEffects
  const getData = async () => {
    try {
      let query = supabase
        .from('interactions')
        .select('*, ai_summary, urgency_score, ai_action_items')
        // If view is 'history', show archived. If 'inbox', show non-archived.
        .eq('is_archived', emailView === 'history')
        .order('received_at', { ascending: false });

      // If there's a search term, filter by content only (most reliable field)
      if (searchTerm && searchTerm.trim()) {
        const trimmedSearch = searchTerm.trim();
        try {
          query = query.or(`content.ilike.%${trimmedSearch}%, client_id.ilike.%${trimmedSearch}%`);
        } catch (searchError) {
          console.warn('Search syntax error, falling back to no search:', searchError);
          // Continue without search if syntax fails
        }
      }

      if (activeTab === 'inbox') {
        query = query.not('platform', 'in', '("Telegram","telegram","WhatsApp")');
      }
      
      console.log('Executing query with filters:', { emailView, searchTerm: searchTerm?.trim(), activeTab });
      
      const { data, error } = await query;
      if (error) {
        console.error('Error fetching messages:', error)
        console.error('Error stringified:', JSON.stringify(error, null, 2))
        setDataError('Failed to load messages. Please check your connection.')
        setMessages([])
      } else {
        console.log('Successfully fetched', data?.length || 0, 'messages');
        setMessages(data || [])
      }
    } catch (err: any) {
      console.error('Network error fetching messages:', err)
      console.error('Error stringified:', JSON.stringify(err, null, 2))
      setDataError('Connection error. Please check your internet connection.')
      setMessages([])
    } finally {
      setDataLoading(false)
    }
  }

  const getUnrepliedCount = async () => {
    try {
      const { count, error } = await supabase
        .from('interactions')
        .select('*', { count: 'exact', head: true })
        .eq('platform', 'Email').eq('is_relevant', true).is('replied_at', null).eq('is_archived', false)
      if (error) {
        console.error('Error fetching unreplied count:', error)
      } else {
        setUnrepliedCount(count ?? 0)
      }
    } catch (err) {
      console.error('Network error fetching count:', err)
    }
  }

  // Refetch data when email view or search term changes
  useEffect(() => {
    if (activeTab === 'inbox') {
      getData()
    }
  }, [emailView, searchTerm, activeTab])

  useEffect(() => {
    setDataLoading(true)
    setDataError(null)
    getData()
    getUnrepliedCount()

    let channel: any = null
    try {
      channel = supabase.channel('realtime_dashboard').on('postgres_changes', { event: '*', schema: 'public', table: 'interactions' }, (payload) => {
        // Check if this is a Telegram delete operation and skip if so
        if (payload.eventType === 'UPDATE') {
          const newMsg = payload.new as any
          const oldMsg = payload.old as any
          
          // Skip refresh for Telegram delete operations (replied_at becomes null)
          if ((newMsg?.platform === 'Telegram' || newMsg?.platform === 'telegram') && 
              newMsg?.replied_at === null && oldMsg?.replied_at !== null) {
            console.log('Telegram delete operation detected - skipping dashboard refresh')
            return
          }
        }
        
        getData()
        getUnrepliedCount();
      }).subscribe()
    } catch (err) {
      console.error('Error setting up realtime subscription:', err)
    }
    
    return () => { 
      if (channel) {
        try {
          supabase.removeChannel(channel)
        } catch (err) {
          console.error('Error removing channel:', err)
        }
      }
    }
  }, [activeTab]) 

  const handleLogout = async () => {
    await signOut()
    window.location.replace('/login')
  }

  return (
    <ProtectedRoute requireAuth={true}>
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-50">
        <DashboardHeader 
          activeTab={activeTab} onTabChange={setActiveTab} onLogout={handleLogout}
          isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} unrepliedCount={unrepliedCount}
        />

        <div className={`w-full ${activeTab === 'telegram' ? 'px-0 py-0' : 'max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 py-6 sm:py-8 lg:py-10'}`}>
          
          {activeTab === 'analysis' ? (
            <ProtectedRoute allowedRoles={['manager', 'admin', 'administrator']}><AnalysisDashboard /></ProtectedRoute>
          ) : activeTab === 'telegram' ? (
            <TelegramDashboard isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} />
          ) : (
            
            /* --- ORIGINAL EMAIL INBOX VIEW --- */
            <div className="space-y-6 sm:space-y-8">
              <div className="space-y-2">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900">Email Inbox</h1>
                <p className="text-slate-500 text-sm sm:text-base">Manage and respond to incoming email messages</p>
              </div>
              <div className="space-y-4 sm:space-y-6">
                {/* Email List Header with Search and Toggle */}
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6">
                  <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
                    {/* View Toggle */}
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-600">View:</span>
                      <div className="flex rounded-lg overflow-hidden border border-slate-300">
                        <button
                          onClick={() => setEmailView('inbox')}
                          className={`px-4 py-2 text-sm font-medium transition-colors ${
                            emailView === 'inbox'
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Active
                        </button>
                        <button
                          onClick={() => setEmailView('history')}
                          className={`px-4 py-2 text-sm font-medium transition-colors ${
                            emailView === 'history'
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          History
                        </button>
                      </div>
                    </div>

                    {/* Search Bar */}
                    <div className="flex-1 max-w-md">
                      <div className="relative">
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Search emails by content or sender..."
                          className="w-full px-4 py-2 pl-10 pr-4 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500 focus:border-transparent"
                        />
                        <div className="absolute left-3 top-1/2 transform -translate-y-1/2">
                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                        </div>
                        {searchTerm && (
                          <button
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  {/* Results Summary */}
                  <div className="mt-4 pt-4 border-t border-slate-200">
                    <p className="text-sm text-slate-600">
                      {dataLoading ? (
                        "Loading..."
                      ) : (
                        <>
                          Showing {messages.length} {emailView === 'history' ? 'archived' : 'active'} email{messages.length !== 1 ? 's' : ''}
                          {searchTerm && ` matching "${searchTerm}"`}
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <h2 className="text-xl sm:text-2xl font-semibold text-slate-800">Recent Messages</h2>
                {dataError ? (
                  <div className="text-center py-16 border-2 border-dashed border-red-300 rounded-2xl bg-red-50/50">
                    <p className="text-red-600 font-medium mb-2">⚠️ {dataError}</p>
                    <p className="text-sm text-red-500">Please check your internet connection and try refreshing the page.</p>
                  </div>
                ) : dataLoading ? (
                  <div className="text-center py-16 border-2 border-dashed border-slate-300 rounded-2xl bg-white/50">
                    <p className="text-slate-400 italic">Loading messages...</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:gap-6">
                    {messages.length === 0 ? (
                      <div className="text-center py-16 border-2 border-dashed border-slate-300 rounded-2xl bg-white/50">
                        <p className="text-slate-400 italic">No emails found.</p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isNegative = msg.sentiment?.toLowerCase() === 'negative'
                        const isPositive = msg.sentiment?.toLowerCase() === 'positive'
                        const isNeutral = msg.sentiment?.toLowerCase() === 'neutral'
                        
                        return (
                        <Card key={msg.id} className={`transition-all duration-200 hover:shadow-lg ${msg.needs_reply && !msg.replied_at ? "border-l-4 border-orange-500 shadow-md bg-white" : isNegative ? "border-2 border-red-300 shadow-sm bg-white" : "shadow-sm bg-white"}`}>
                          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-base sm:text-lg font-semibold text-slate-900">{msg.client_id}</CardTitle>
                              {msg.sentiment && (
                                <span className="text-lg">
                                  {isPositive && '😊'}
                                  {isNeutral && '😐'}
                                  {isNegative && '🚩'}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.is_relevant && <Badge variant="secondary" className="text-xs font-medium">Relevant</Badge>}
                              {msg.replied_at ? <Badge className="bg-green-500 text-white text-xs font-medium">Replied</Badge> : msg.needs_reply && <Badge variant="destructive" className="text-xs font-medium">Needs Reply</Badge>}
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <p className="text-xs text-slate-500 font-medium">Received: {new Date(msg.received_at).toLocaleString()}</p>
                            <div className="summary-section p-4 bg-gray-50 rounded-lg mb-4 min-h-[60px]">
                              {msg.ai_summary ? (
                                <p className="text-gray-700 mb-2">{msg.ai_summary}</p>
                              ) : (
                                <p className="text-gray-400 italic text-sm mb-2">No summary available</p>
                              )}
                              {msg.ai_action_items && (
                                <div className="mt-2 mb-2">
                                  <p className="text-xs font-semibold text-gray-600 mb-1">Action Items:</p>
                                  <p className="text-gray-700 text-sm whitespace-pre-wrap">{msg.ai_action_items}</p>
                                </div>
                              )}
                              <div className="mt-2">
                                {msg.urgency_score ? (
                                  <span className={`px-2 py-1 rounded text-xs ${
                                    msg.urgency_score === 'High' ? 'bg-red-100 text-red-700' : msg.urgency_score === 'Medium' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                                  }`}>
                                    Urgency: {msg.urgency_score}
                                  </span>
                                ) : (
                                  <span className="px-2 py-1 rounded text-xs bg-gray-100 text-gray-500">
                                    Urgency: Not set
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="pt-2 border-t border-slate-100">
                              <div className="flex items-start gap-2">
                                <MessageSquare className="text-gray-400 w-4 h-4 mt-1 flex-shrink-0" />
                                <div className="flex-1">
                                  {msg.content && msg.content.length > 150 ? (
                                    <>
                                      <p className="text-slate-800 text-sm sm:text-base">
                                        {msg.content.substring(0, 150)}...
                                      </p>
                                      <button
                                        onClick={() => {
                                          setViewerContent(msg.content)
                                          setViewerTitle(`Message from ${msg.client_id}`)
                                          setViewerTimestamp(`Received: ${new Date(msg.received_at).toLocaleString()}`)
                                          setViewerOpen(true)
                                        }}
                                        className="text-blue-600 hover:text-blue-800 text-sm mt-2 underline"
                                      >
                                        Click to view full message
                                      </button>
                                    </>
                                  ) : (
                                    <p className="text-slate-800 text-sm sm:text-base">{msg.content}</p>
                                  )}
                                </div>
                              </div>
                            </div>
                          </CardContent>
                          <CardFooter className="flex justify-end pt-4 border-t border-slate-100"><ReplyDialog interaction={msg} /></CardFooter>
                        </Card>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <MessageViewer
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        title={viewerTitle}
        content={viewerContent}
        timestamp={viewerTimestamp}
        type="client"
      />
    </ProtectedRoute>
  )
}