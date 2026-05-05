"use client"
import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/contexts/AuthContext"
import { Send, Paperclip, XCircle, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

export function ReplyDialog({ interaction }: { interaction: any }) {
  const { user } = useAuth()
  const [replyText, setReplyText] = useState("")
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false) // Added to close dialog on success
  const [selectedTone, setSelectedTone] = useState('professional')
  const [isGenerating, setIsGenerating] = useState(false)
  const [isPolishing, setIsPolishing] = useState(false)
  const [showPolishSuccess, setShowPolishSuccess] = useState(false)

  interface EmailData {
    id: string;
    recieved_at: string;
    bot_reply_id: string | null;
    subject?: string;
    // add any other fields you use, like 'content'
  }

  // Get user's name for metadata
  const getUserName = () => {
    return user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || "Team Member"
  }

  const isReplyLate = (createdAt: string, botReplyId: string | null) => {
    if (botReplyId) return false; // Already replied, so not late
  
    const twoHoursInMs = 2 * 60 * 60 * 1000;
    const messageTime = new Date(createdAt).getTime();
    const currentTime = new Date().getTime();
  
    return (currentTime - messageTime) > twoHoursInMs;
  };

  // Example fetch logic for your dashboard
  const fetchEmails = async (view: 'inbox' | 'history', searchTerm: string) => {
    let query = supabase
      .from('interactions')
      .select('*')
      // If view is 'history', show archived. If 'inbox', show non-archived.
      .eq('is_archived', view === 'history');

    // If there's a search term, filter by content or sender
    if (searchTerm) {
      query = query.or(`content.ilike.%${searchTerm}%,sender_email.ilike.%${searchTerm}%`);
    }

    const { data } = await query.order('created_at', { ascending: false });
    return data;
  };

  // Connect to Analysis Dashboard for email updates (similar to TelegramDashboard)
  useEffect(() => {
    // Subscribe to real-time updates for email interactions
    const channel = supabase
      .channel('realtime_email_analysis')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'interactions',
          filter: 'platform=eq.Email' // Only listen to Email interactions
        },
        (payload) => {
          console.log('ReplyDialog: Realtime email update received', payload.eventType);
          // This will trigger Analysis Dashboard to refresh when email is replied to
          if (payload.eventType === 'UPDATE' && payload.new?.replied_at) {
            console.log('Email replied - Analysis Dashboard will update');
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleGenerateDraft = async () => {
    setIsGenerating(true)
    try {
      const response = await fetch('https://n8n.blihmarketing.com/webhook/generate-email-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email_body: interaction.content,
          message_id: interaction.id,
          tone: selectedTone
        }),
      })

      if (response.ok) {
        const data = await response.json()
        
        // Debug: Log the full response to see its structure
        console.log('Full n8n response:', data)
        console.log('Response type:', typeof data)
        console.log('Is array:', Array.isArray(data))
        
        if (Array.isArray(data) && data.length > 0) {
          console.log('Array element keys:', Object.keys(data[0]))
          console.log('Array element:', JSON.stringify(data[0], null, 2))
        }
        
        // Try multiple possible response structures
        let newDraft = null
        let newSummary = null
        let newUrgency = null
        let newSentiment = null
        
        if (Array.isArray(data) && data.length > 0) {
          const firstItem = data[0]
          // Log all properties of the first item
          console.log('First item properties:', Object.keys(firstItem))
          newSummary = firstItem.ai_summary;
          newUrgency = firstItem.urgency_score;
          newSentiment = firstItem.sentiment;
          // Try all possible property names (avoid 'content' as it's the original message)
          newDraft = firstItem?.ai_draft_reply ||
                     firstItem?.output || 
                     firstItem?.text || 
                     firstItem?.draft || 
                     firstItem?.message || 
                     firstItem?.reply || 
                     firstItem?.response || 
                     firstItem?.generated_text ||
                     firstItem?.body ||
                     firstItem?.result ||
                     firstItem?.data || 
            
                     // Check if any property contains a string that's not the original message
                     (() => {
                       for (const key in firstItem) {
                         const value = firstItem[key]
                         if (typeof value === 'string' && value !== interaction.content && value.trim().length > 0) {
                           return value
                         }
                       }
                       return null
                     })() ||
                     (typeof firstItem === 'string' ? firstItem : null)
        } else if (typeof data === 'object' && data !== null) {
          // If it's an object, try different property names (avoid 'content' as it's the original message we sent)

          newDraft = data.ai_draft_reply ||
                     data.output || 
                     data.text || 
                     data.draft || 
                     data.message || 
                     data.reply || 
                     data.body || 
                     data.response || 
                     data.generated_text || 
                     data.result ||
                     data.data;
          newSummary = data.ai_summary;
          newUrgency = data.urgency_score;
          newSentiment = data.sentiment;
        } else if (typeof data === 'string') {
          // If it's a string, use it directly (but verify it's not the original message)
          newDraft = data !== interaction.content ? data : null
        }
        
        console.log('Extracted draft:', newDraft)
        console.log('Extracted draft type:', typeof newDraft)
        
        if (newDraft) {
          // Convert to string if it's not already
          const draftText = typeof newDraft === 'string' ? newDraft : JSON.stringify(newDraft)
          // Safety check: Make sure we're not accidentally using the original message
          if (draftText === interaction.content || draftText.trim() === interaction.content?.trim()) {
            console.error('ERROR: Extracted draft matches original message. This should not happen.')
            alert('Error: The response appears to be the original message, not a draft. Please check the n8n webhook response structure.')
            return
          }
          
          console.log('Setting replyText to:', draftText.substring(0, 100) + '...')
          setReplyText(draftText)
          
          // Update the interaction object properties immediately for UI update without refresh
          if (newSummary !== null && newSummary !== undefined) {
            interaction.ai_summary = newSummary
            console.log('Updated interaction.ai_summary:', newSummary)
          }
          if (newUrgency !== null && newUrgency !== undefined) {
            interaction.urgency_score = newUrgency
            console.log('Updated interaction.urgency_score:', newUrgency)
          }
          
          // Also update Supabase to persist the changes
          if (newSummary || newUrgency) {
            const updateData: any = {}
            if (newSummary) updateData.ai_summary = newSummary
            if (newUrgency) updateData.urgency_score = newUrgency
            
            const { error: updateError } = await supabase
              .from('interactions')
              .update(updateData)
              .eq('id', interaction.id)
            
            if (updateError) {
              console.error('Error updating interaction in Supabase:', updateError)
            } else {
              console.log('Successfully updated interaction in Supabase')
            }
          }
        } else {
          console.error('Could not extract draft from response.')
          console.error('Full data structure:', JSON.stringify(data, null, 2))
          alert('Draft generated but could not extract text. Please check the browser console (F12) to see the response structure and share it with the developer.')
        }
      } else {
        const errorText = await response.text()
        console.error('Response not OK:', response.status, errorText)
        alert(`Failed to generate draft. Status: ${response.status}`)
      }
    } catch (err) {
      console.error('Error generating draft:', err)
      alert('Error generating draft. Check console for details.')
    } finally {
      setIsGenerating(false)
    }
  }

  const handlePolish = async () => {
    if (!replyText.trim()) {
      alert('Please enter some text to polish first.')
      return
    }

    setIsPolishing(true)
    setShowPolishSuccess(false)

    try {
      const response = await fetch('https://n8n.blihmarketing.com/webhook/polish-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_draft: replyText,
          interaction_id: interaction.id,
          user_name: getUserName()
        }),
      })

      if (response.ok) {
        const data = await response.json()
        console.log('Polish response:', data)

        // Extract fixed text from response
        let fixed = null

        if (Array.isArray(data) && data.length > 0) {
          const firstItem = data[0]
          fixed = firstItem.fixedText || firstItem.fixed_text || firstItem.polished || firstItem.improved || firstItem.output
        } else if (typeof data === 'object' && data !== null) {
          fixed = data.fixedText || data.fixed_text || data.polished || data.improved || data.output
        } else if (typeof data === 'string') {
          fixed = data
        }

        if (fixed) {
          // Immediately update the replyText with the fixed version
          setReplyText(String(fixed))
          // Show success notification
          setShowPolishSuccess(true)
          // Hide notification after 3 seconds
          setTimeout(() => {
            setShowPolishSuccess(false)
          }, 3000)
        } else {
          alert('Polish completed but no fixed text was returned. Please check the n8n webhook response.')
        }
      } else {
        const errorText = await response.text()
        console.error('Polish response not OK:', response.status, errorText)
        alert(`Failed to polish message. Status: ${response.status}`)
      }
    } catch (err) {
      console.error('Error polishing message:', err)
      alert('Error polishing message. Check console for details.')
    } finally {
      setIsPolishing(false)
    }
  }

  const handleSend = async () => {
  setLoading(true);

  try {
    const userName = getUserName()
    const response = await fetch("https://n8n.blihmarketing.com/webhook/send-email-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interaction_id: interaction.id,
        // Direct reference to your clean database column
        recipient_email: interaction.client_email, 
        body_text: replyText,
        user_name: userName
      }),
    });

      if (response.ok) {
        // 2. ONLY update Supabase if the email was successfully sent by n8n
        const { error } = await supabase
          .from('interactions')
          .update({ 
            replied_at: new Date().toISOString(),
            pm_reply_content: replyText,
            status: 'replied',
            assigned_to: userName
          })
          
          .eq('id', interaction.id)
          .in('platform', ['Email', 'email'])

        if (error) throw error

        alert("Email sent successfully!")
        setReplyText("")
        setOpen(false) // Close the popup
      } else {
        const errorData = await response.json()
        alert(`Error from server: ${errorData.message || 'Failed to send'}`)
      }
    } catch (error) {
      console.error("Failed to send:", error)
      alert("System error. Check the console or n8n executions.")
    } finally {
      setLoading(false)
    }
  }



  // Clear replyText when dialog opens
  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen)
    if (isOpen) {
      setReplyText("") // Clear any previous draft when opening
      setShowPolishSuccess(false)
    }
  }

  

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Reply</Button>
      </DialogTrigger>
      
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reply to {interaction.client_id}</DialogTitle>
        </DialogHeader>

        
        
        <div className="grid gap-4 py-4">
        {isReplyLate(interaction.recieved_at, interaction.bot_reply_id) && (
    <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-md animate-pulse">
      <AlertCircle className="w-5 h-5 text-red-600" />
      <span className="text-sm font-bold text-red-600">
        ATTENTION: This email is over 2 hours old. Please reply immediately!
      </span>
    </div>
  )}
  {/* --- END OF ADDITION --- */}

  <div className="bg-slate-100 p-3 rounded-md text-xs italic text-slate-500 max-h-32 overflow-y-auto">
    "{interaction.content}"
  </div>
  
  {/* ... rest of your code (Tone selector, Textarea, etc.) */}
          <div className="bg-slate-100 p-3 rounded-md text-xs italic text-slate-500 max-h-32 overflow-y-auto">
            "{interaction.content}"
          </div>
          
          <div className="flex flex-col gap-4 p-4 bg-gray-50 rounded-lg border">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="text-sm font-semibold">Tone:</label>
              <select 
                value={selectedTone} 
                onChange={(e) => setSelectedTone(e.target.value)}
                className="border p-1 rounded text-sm"
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
              </select>
              
              <button 
                onClick={handleGenerateDraft}
                disabled={isGenerating}
                className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {isGenerating ? "Gemini is writing..." : "✨ Generate AI Draft"}
              </button>

              <button 
                onClick={handlePolish}
                disabled={isPolishing || !replyText.trim()}
                className="bg-purple-600 text-white px-3 py-1 rounded text-sm hover:bg-purple-700 disabled:opacity-50"
              >
                {isPolishing ? "Polishing..." : "✨ Polish Message"}
              </button>
            </div>

            <textarea
              value={replyText} // This links it to the state we just updated
              onChange={(e) => setReplyText(e.target.value)} // This lets you edit the AI's work
              className="w-full h-64 p-3 border rounded-md"
              placeholder="AI draft will appear here..."
            />

            {showPolishSuccess && (
              <div className="mt-2 p-2 bg-green-50 border border-green-200 rounded text-center">
                <p className="text-sm font-medium text-green-700">✓ Grammar & Tone Fixed!</p>
              </div>
            )}
          </div>
        </div>
        
        <Button onClick={handleSend} disabled={loading || !replyText}>
          {loading ? "Sending..." : "Send Reply"}
        </Button>
      </DialogContent>
    </Dialog>

  )
}