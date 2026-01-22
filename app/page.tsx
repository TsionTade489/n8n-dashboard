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
  const [selectedChat, setSelectedChat] = useState<any>(null) // State for WhatsApp selection
  const [unrepliedCount, setUnrepliedCount] = useState<number>(0)
  const { user, role, loading, signOut } = useAuth()
  
  const [activeTab, setActiveTab] = useState<'inbox' | 'analysis' | 'telegram' | 'whatsapp'>('inbox')
  const [initialTabSet, setInitialTabSet] = useState(false)
  const [isDarkMode, setIsDarkMode] = useState(true)

  useEffect(() => {
    if (!loading && role !== null && !initialTabSet) {
      const isManagerRole = role === 'manager' || role === 'admin' || role === 'administrator'
      if (isManagerRole) setActiveTab('inbox')
      else if (role === 'employee') setActiveTab('whatsapp')
      setInitialTabSet(true)
    }
  }, [role, loading, initialTabSet])
  
  useEffect(() => {
    if (!loading && role !== null && role === 'employee' && (activeTab === 'inbox' || activeTab === 'analysis')) {
      setActiveTab('whatsapp')
    }
  }, [loading, role, activeTab])
  
  useEffect(() => {
    const getData = async () => {
      let query = supabase
        .from('interactions')
        .select('*')
        .eq('is_archived', false)
        .order('received_at', { ascending: activeTab === 'whatsapp' ? true : false }) // WhatsApp likes chronological
        .is('replied_at', null);

      if (activeTab === 'whatsapp') {
        query = query.eq('platform', 'WhatsApp');
      } else if (activeTab === 'inbox') {
        query = query.not('platform', 'in', '("Telegram","telegram","WhatsApp")');
      }
      
      const { data, error } = await query;
      if (!error) setMessages(data || [])
    }

    const getUnrepliedCount = async () => {
      const { count } = await supabase
        .from('interactions')
        .select('*', { count: 'exact', head: true })
        .eq('platform', 'Email').eq('is_relevant', true).is('replied_at', null).eq('is_archived', false)
      setUnrepliedCount(count ?? 0)
    }

    getData()
    getUnrepliedCount()

    const channel = supabase.channel('realtime_dashboard').on('postgres_changes', { event: '*', schema: 'public', table: 'interactions' }, () => {
        getData(); getUnrepliedCount();
      }).subscribe()
    return () => { supabase.removeChannel(channel) }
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
          ) : activeTab === 'whatsapp' ? (
            
            /* --- WHATSAPP AUTHENTIC VIEW --- */
            <div className="flex h-[calc(100vh-160px)] bg-[#f0f2f5] rounded-2xl overflow-hidden border border-slate-200 shadow-xl">
              {/* Sidebar */}
              <div className="w-1/3 min-w-[300px] border-r bg-white flex flex-col">
                <div className="p-4 bg-[#f0f2f5] font-bold text-xl border-b">WhatsApp Chats</div>
                <div className="flex-1 overflow-y-auto">
                  {Array.from(new Set(messages.map(m => m.client_id))).map(clientId => {
                    const lastMsg = [...messages].reverse().find(m => m.client_id === clientId);
                    return (
                      <div key={clientId} onClick={() => setSelectedChat(lastMsg)}
                        className={`p-4 cursor-pointer border-b hover:bg-slate-50 transition-all ${selectedChat?.client_id === clientId ? 'bg-slate-100 border-l-4 border-l-green-500' : ''}`}>
                        <div className="font-bold text-slate-900">{lastMsg?.sender_name || clientId}</div>
                        <p className="text-sm text-slate-500 truncate">{lastMsg?.content}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
              {/* Chat Window */}
              <div className="flex-1 flex flex-col bg-[#efeae2] relative bg-[url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')]">
                {selectedChat ? (
                  <>
                    <div className="p-3 bg-[#f0f2f5] border-b font-bold shadow-sm z-10">{selectedChat.sender_name || selectedChat.client_id}</div>
                    <div className="flex-1 overflow-y-auto p-6 space-y-3">
                      {messages.filter(m => m.client_id === selectedChat.client_id).map((msg) => (
                        <div key={msg.id} className={`flex ${msg.replied_at ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[75%] p-2 px-3 rounded-lg shadow-sm text-sm ${msg.replied_at ? 'bg-[#dcf8c6]' : 'bg-white'}`}>
                            {msg.content}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="p-4 bg-[#f0f2f5] border-t"><ReplyBox receiverId={selectedChat.wa_group_id || selectedChat.client_id} isGroup={!!selectedChat.wa_group_id} waMessageId={selectedChat.wa_message_id} /></div>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-slate-400 font-medium">Select a chat to start responding</div>
                )}
              </div>
            </div>
          ) : (
            
            /* --- ORIGINAL EMAIL INBOX VIEW --- */
            <div className="space-y-6 sm:space-y-8">
              <div className="space-y-2">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900">Email Inbox</h1>
                <p className="text-slate-500 text-sm sm:text-base">Manage and respond to incoming email messages</p>
              </div>
              <div className="space-y-4 sm:space-y-6">
                <h2 className="text-xl sm:text-2xl font-semibold text-slate-800">Recent Messages</h2>
                <div className="grid gap-4 sm:gap-6">
                  {messages.length === 0 ? (
                    <div className="text-center py-16 border-2 border-dashed border-slate-300 rounded-2xl bg-white/50"><p className="text-slate-400 italic">No emails found.</p></div>
                  ) : (
                    messages.map((msg) => (
                      <Card key={msg.id} className={`transition-all duration-200 hover:shadow-lg ${msg.needs_reply && !msg.replied_at ? "border-l-4 border-orange-500 shadow-md bg-white" : "shadow-sm bg-white"}`}>
                        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
                          <CardTitle className="text-base sm:text-lg font-semibold text-slate-900">{msg.client_id}</CardTitle>
                          <div className="flex flex-wrap gap-2">
                            {msg.is_relevant && <Badge variant="secondary" className="text-xs font-medium">Relevant</Badge>}
                            {msg.replied_at ? <Badge className="bg-green-500 text-white text-xs font-medium">Replied</Badge> : msg.needs_reply && <Badge variant="destructive" className="text-xs font-medium">Needs Reply</Badge>}
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <p className="text-xs text-slate-500 font-medium">Received: {new Date(msg.received_at).toLocaleString()}</p>
                          <div className="pt-2 border-t border-slate-100"><p className="text-slate-800 text-sm sm:text-base">{msg.content}</p></div>
                        </CardContent>
                        <CardFooter className="flex justify-end pt-4 border-t border-slate-100"><ReplyDialog interaction={msg} /></CardFooter>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  )
}