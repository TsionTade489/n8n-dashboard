"use client"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

// 1. Define the "Shape" of your props
interface ReplyProps {
  receiverId: string;
  isGroup: boolean;
  waMessageId: string;
}

// 2. Apply the types to the component
export default function ReplyBox({ receiverId, isGroup, waMessageId }: ReplyProps) {
  const [text, setText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [status, setStatus] = useState<string>('');

  const handleSend = async () => {
    if (!text.trim()) return;
    
    setLoading(true);
    setStatus('Sending...');

    try {
      // Use your n8n Production URL here
      const N8N_WEBHOOK_URL = 'https://n8n.blihmarketing.com/webhook/whatsapp-reply';

      const response = await fetch(N8N_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reply_text: text,
          receiver_id: receiverId,
          is_group: isGroup,
          wa_message_id: waMessageId 
        }),
      });

      if (response.ok) {
        setText('');
        setStatus('✅ Sent successfully!');
        setTimeout(() => setStatus(''), 3000);
      } else {
        throw new Error('Failed to send');
      }
    } catch (error) {
      console.error("Reply Error:", error);
      setStatus('❌ Failed to send.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 p-4 border rounded-xl bg-gray-50 shadow-sm">
      <label className="block text-sm font-medium text-gray-700 mb-2">
        Reply to {isGroup ? 'Group' : 'Direct Message'}
      </label>
      <textarea
        className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 outline-none transition text-black"
        placeholder="Type your message..."
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
      />
      <div className="flex justify-between items-center mt-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          {status}
        </span>
        <button
          onClick={handleSend}
          disabled={loading || !text.trim()}
          className={`px-6 py-2 bg-green-600 text-white rounded-lg font-bold shadow-md transition ${
            loading || !text.trim() ? 'opacity-50 cursor-not-allowed' : 'hover:bg-green-700 active:scale-95'
          }`}
        >
          {loading ? 'Processing...' : 'Send Message'}
        </button>
      </div>
    </div>
  );
}