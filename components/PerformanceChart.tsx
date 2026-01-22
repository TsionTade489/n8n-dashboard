"use client"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function PerformanceChart({ messages }: { messages: any[] }) {
  // Logic to group messages by day for the last 7 days
  const data = messages.reduce((acc: any[], msg) => {
    const date = new Date(msg.received_at).toLocaleDateString('en-US', { weekday: 'short' });
    const existing = acc.find(d => d.day === date);
    if (existing) {
      existing.count += 1;
    } else {
      acc.push({ day: date, count: 1 });
    }
    return acc;
  }, []).slice(-7);

  return (
    <Card className="col-span-4">
      <CardHeader>
        <CardTitle>Weekly Response Volume</CardTitle>
      </CardHeader>
      <CardContent className="h-75">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="day" />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey="count" stroke="#8884d8" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}