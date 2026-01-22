"use client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CheckCircle, Clock, Zap } from "lucide-react"

export function Stats({ messages }: { messages: any[] }) {
  // 1. Count how many have a timestamp in 'replied_at'
  const totalReplied = messages.filter(m => m.replied_at).length
  
  // 2. Count how many need a reply but don't have a 'replied_at' timestamp yet
  const pending = messages.filter(m => m.needs_reply && !m.replied_at).length
  
  // 3. Calculate average response time
  const repliedMessages = messages.filter(m => m.replied_at && m.received_at)
  const avgTime = repliedMessages.length > 0 
    ? repliedMessages.reduce((acc, m) => {
        const start = new Date(m.received_at).getTime()
        const end = new Date(m.replied_at).getTime()
        return acc + (end - start)
      }, 0) / repliedMessages.length / 60000 
    : 0

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-slate-500">Total Replied</CardTitle>
          <CheckCircle className="h-4 w-4 text-green-500" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{totalReplied}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-slate-500">Pending Reply</CardTitle>
          <Zap className="h-4 w-4 text-orange-500" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{pending}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-slate-500">Avg. Speed</CardTitle>
          <Clock className="h-4 w-4 text-blue-500" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{Math.round(avgTime)} mins</div>
        </CardContent>
      </Card>
    </div>
  )
}