"use client"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MessageSquare, Clock, User } from "lucide-react"

interface MessageViewerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  content: string
  timestamp?: string
  type: 'client' | 'reply'
}

export function MessageViewer({ open, onOpenChange, title, content, timestamp, type }: MessageViewerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto sm:max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            {type === 'client' ? (
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 text-gray-600 flex-shrink-0" />
            ) : (
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600 flex-shrink-0" />
            )}
            <span className="break-words">{title}</span>
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-4">
          {timestamp && (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-gray-500">
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
              <span className="break-words">{timestamp}</span>
            </div>
          )}
          <div className="bg-slate-50 rounded-lg p-4 sm:p-6 border border-slate-200">
            <p className="text-sm sm:text-base text-gray-800 leading-relaxed whitespace-pre-wrap break-words">
              {content || <span className="text-gray-400 italic">No content available</span>}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
