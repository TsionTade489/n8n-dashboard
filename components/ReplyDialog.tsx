"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { supabase } from "@/lib/supabase"

export function ReplyDialog({ interaction }: { interaction: any }) {
  const [reply, setReply] = useState("")
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false) // Added to close dialog on success

  const handleSend = async () => {
  setLoading(true);

  try {
    const response = await fetch("https://n8n.blihmarketing.com/webhook/send-email-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interaction_id: interaction.id,
        // Direct reference to your clean database column
        recipient_email: interaction.client_email, 
        body_text: reply
      }),
    });

      if (response.ok) {
        // 2. ONLY update Supabase if the email was successfully sent by n8n
        const { error } = await supabase
          .from('interactions')
          .update({ 
            replied_at: new Date().toISOString(),
            pm_reply_content: reply,
            status: 'replied'
          })
          
          .eq('id', interaction.id)
          .eq('status', 'pending')
          .eq('platform', 'Email')

        if (error) throw error

        alert("Email sent successfully!")
        setReply("")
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Reply</Button>
      </DialogTrigger>
      
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reply to {interaction.client_id}</DialogTitle>
        </DialogHeader>
        
        <div className="grid gap-4 py-4">
          <div className="bg-slate-100 p-3 rounded-md text-xs italic text-slate-500 max-h-32 overflow-y-auto">
            "{interaction.content}"
          </div>
          
          <Textarea 
            placeholder="Type your professional email response..." 
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            className="h-32"
          />
        </div>
        
        <Button onClick={handleSend} disabled={loading || !reply}>
          {loading ? "Sending..." : "Send Reply"}
        </Button>
      </DialogContent>
    </Dialog>
  )
}