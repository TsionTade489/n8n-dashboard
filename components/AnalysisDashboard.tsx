import React, { useEffect, useState } from 'react';
import { supabase } from "@/lib/supabase" // Ensure this path is correct for your setup
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area
} from 'recharts';
import { Clock, CheckCircle, BarChart3, Search, Calendar, MessageSquare, TrendingUp, Archive, Timer, FileSpreadsheet, FileText } from 'lucide-react';
import { MessageViewer } from './MessageViewer';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper function to format time (hours, minutes, seconds)
function formatTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
}

// Helper function to calculate response time in minutes
function calculateResponseTime(receivedAt: any, repliedAt: any): number | null {
  // Check for null, undefined, or empty string
  if (!repliedAt || !receivedAt || repliedAt === null || receivedAt === null) {
    return null;
  }
  
  // Convert to string if not already
  const receivedStr = String(receivedAt).trim();
  const repliedStr = String(repliedAt).trim();
  
  if (!receivedStr || !repliedStr || receivedStr === 'null' || repliedStr === 'null') {
    return null;
  }
  
  try {
    // Parse dates
    const received = new Date(receivedStr);
    const replied = new Date(repliedStr);
    
    // Check if dates are valid
    if (isNaN(received.getTime()) || isNaN(replied.getTime())) {
      return null;
    }
    
    // Calculate difference in milliseconds
    const diffInMs = replied.getTime() - received.getTime();
    
    // If replied is before received, return null (invalid)
    // Allow 0 or very small differences (less than 1 second) as valid
    if (diffInMs < 0) {
      return null;
    }
    
    // Convert to minutes (milliseconds / (1000 ms/sec * 60 sec/min))
    const diffInMinutes = diffInMs / (1000 * 60);
    
    // Return with 2 decimal places for accuracy, but ensure it's a valid number
    // Handle very small values (less than 0.01 minutes = less than 1 second)
    const result = diffInMinutes < 0.01 ? 0 : Math.round(diffInMinutes * 100) / 100;
    
    // Final validation - should be a finite number (0 or positive)
    if (!isFinite(result) || result < 0) {
      return null;
    }
    
    return result;
  } catch (error) {
    console.error('Error calculating response time:', error, { receivedAt, repliedAt });
    return null;
  }
}

// Helper function to format response time
function formatResponseTime(minutes: number | null): string {
  if (minutes === null || minutes < 0) return 'N/A';
  
  // Less than 1 minute - show in seconds
  if (minutes < 1) {
    const seconds = Math.round(minutes * 60);
    return seconds === 0 ? '< 1s' : `${seconds}s`;
  }
  // Less than 60 minutes - show in minutes with 1 decimal
  else if (minutes < 60) {
    return `${minutes.toFixed(1)}m`;
  }
  // 60 minutes or more - show in hours and minutes
  else {
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    if (mins === 0) {
      return `${hours}h`;
    }
    return `${hours}h ${mins}m`;
  }
}

const AnalysisDashboard = () => {
  const [performanceHistory, setPerformanceHistory] = useState<any[]>([]);
  const [messageArchive, setMessageArchive] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState<'today' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'all'>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  
  // Message viewer state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerContent, setViewerContent] = useState('');
  const [viewerTitle, setViewerTitle] = useState('');
  const [viewerTimestamp, setViewerTimestamp] = useState<string | undefined>(undefined);
  const [viewerType, setViewerType] = useState<'client' | 'reply'>('client');

  useEffect(() => {
    fetchAnalysisData();

    // Subscribe to real-time updates for replied messages
    const channel = supabase
      .channel('analysis_realtime')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'interactions',
          filter: 'replied_at=not.is.null' // Only listen to messages that have been replied to
        }, 
        (payload) => {
          console.log('Analysis Dashboard: Realtime update received', payload.eventType);
          // Refresh data when a message is replied to
          fetchAnalysisData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

const fetchAnalysisData = async () => {
  setLoading(true);

  const [{ data: stats }, { data: messages, error }] = await Promise.all([
    supabase
      .from('weekly_performance')
      .select('*')
      .order('report_date', { ascending: true }),

    supabase
      .from('interactions')
      .select('*')
      .not('replied_at', 'is', null)
      .order('replied_at', { ascending: false })
  ]);

  if (error) {
    console.error('Error fetching analysis messages:', error);
  }

  console.log('Analysis counts:', {
    total: messages?.length ?? 0,
    email: messages?.filter(m => m.platform === 'email').length ?? 0,
    telegram: messages?.filter(m => m.platform === 'telegram').length ?? 0
  });

  setPerformanceHistory(stats ?? []);
  setMessageArchive(messages ?? []);
  setLoading(false);
};


  // Helper function to get date range based on filter
  const getDateRange = () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    switch (dateFilter) {
      case 'today':
        return { start: today, end: new Date(today.getTime() + 24 * 60 * 60 * 1000) };
      case 'thisWeek':
        const thisWeekStart = new Date(today);
        thisWeekStart.setDate(today.getDate() - today.getDay());
        return { start: thisWeekStart, end: new Date(thisWeekStart.getTime() + 7 * 24 * 60 * 60 * 1000) };
      case 'lastWeek':
        const lastWeekStart = new Date(today);
        lastWeekStart.setDate(today.getDate() - today.getDay() - 7);
        const lastWeekEnd = new Date(lastWeekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
        return { start: lastWeekStart, end: lastWeekEnd };
      case 'thisMonth':
        return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
      case 'lastMonth':
        return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: new Date(now.getFullYear(), now.getMonth(), 1) };
      case 'thisYear':
        return { start: new Date(now.getFullYear(), 0, 1), end: new Date(now.getFullYear() + 1, 0, 1) };
      default:
        return null;
    }
  };

  // Function to open message viewer
  const openMessageViewer = (content: string, title: string, timestamp?: string, type: 'client' | 'reply' = 'client') => {
    setViewerContent(content);
    setViewerTitle(title);
    setViewerTimestamp(timestamp);
    setViewerType(type);
    setViewerOpen(true);
  };

  // Export to Excel function
  const handleExportToExcel = () => {
    const exportData = filteredArchive.map(msg => ({
      'Timestamp': msg.replied_at ? new Date(msg.replied_at).toLocaleString() : new Date(msg.received_at).toLocaleString(),
      'Platform': msg.platform || 'N/A',
      'Assigned To': msg.assigned_to || 'Unassigned',
      'Sentiment': msg.sentiment || 'N/A',
      'Client': msg.client_email || msg.client_name || 'N/A',
      'Received At': msg.received_at ? new Date(msg.received_at).toLocaleString() : 'N/A',
      'Replied At': msg.replied_at ? new Date(msg.replied_at).toLocaleString() : 'N/A'
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Interactions');
    
    const fileName = `interactions_export_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  // Export to PDF function
  const handleExportToPDF = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(18);
    doc.setTextColor(79, 70, 229); // Indigo color
    doc.text('Interactions Report', 14, 20);
    
    // Add date
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 28);
    
    // Add summary stats
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    const totalMessages = filteredArchive.length;
    const avgResponseTime = filteredArchive.reduce((acc, msg) => {
      if (msg.replied_at && msg.received_at) {
        const diff = new Date(msg.replied_at).getTime() - new Date(msg.received_at).getTime();
        return acc + (diff / (1000 * 60)); // minutes
      }
      return acc;
    }, 0) / totalMessages;
    
    doc.text(`Total Interactions: ${totalMessages}`, 14, 38);
    doc.text(`Average Response Time: ${avgResponseTime ? avgResponseTime.toFixed(1) : 'N/A'} minutes`, 14, 44);
    
    // Prepare table data
    const tableData = filteredArchive.map(msg => [
      msg.replied_at ? new Date(msg.replied_at).toLocaleString() : new Date(msg.received_at).toLocaleString(),
      msg.platform || 'N/A',
      msg.assigned_to || 'Unassigned',
      msg.sentiment || 'N/A'
    ]);

    // Add table
    autoTable(doc, {
      head: [['Timestamp', 'Platform', 'Assigned To', 'Sentiment']],
      body: tableData,
      startY: 50,
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 8, cellPadding: 3 },
      margin: { left: 14, right: 14 }
    });

    const fileName = `interactions_report_${new Date().toISOString().split('T')[0]}.pdf`;
    doc.save(fileName);
  };

  // Filter archive based on search and date filter
  const filteredArchive = messageArchive.filter(msg => {
    // Search filter
    const matchesSearch = msg.client_email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      msg.client_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      msg.content?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      msg.pm_reply_content?.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (!matchesSearch) return false;
    
    // Date filter - prioritize custom date range if provided
    if (fromDate && toDate) {
      const from = new Date(fromDate);
      const to = new Date(toDate);
      to.setHours(23, 59, 59, 999); // Include the entire end date
      const repliedDate = new Date(msg.replied_at);
      return repliedDate >= from && repliedDate <= to;
    }
    
    // Use button filter if no custom dates
    if (dateFilter === 'all') return true;
    
    const dateRange = getDateRange();
    if (!dateRange) return true;
    
    const repliedDate = new Date(msg.replied_at);
    return repliedDate >= dateRange.start && repliedDate < dateRange.end;
  });

  if (loading) {
    return (
      <div className="w-full min-h-[400px] flex items-center justify-center py-12">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-10 w-10 sm:h-12 sm:w-12 border-4 border-blue-600 border-t-transparent mb-4"></div>
          <p className="text-gray-600 font-medium text-sm sm:text-base">Loading Analysis...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* Header - Removed duplicate header since main page has navigation */}
      <div className="mb-6 sm:mb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl shadow-lg">
              <BarChart3 className="text-white w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold bg-gradient-to-r from-gray-900 to-gray-700 bg-clip-text text-transparent">
              Performance Analysis
            </h1>
          </div>
          <p className="text-gray-600 text-sm sm:text-base ml-0 sm:ml-11">Track and analyze response performance metrics</p>
        </div>
      </div>

      {/* Top Section: Chart and Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8 mb-6 sm:mb-8">
        
        {/* Left Column: Trend Chart */}
        <div className="lg:col-span-2">
          <div className="bg-white p-4 sm:p-6 md:p-8 rounded-xl sm:rounded-2xl shadow-lg border border-gray-100/50 backdrop-blur-sm">
            <div className="flex items-center gap-3 mb-4 sm:mb-6">
              <div className="p-2 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg">
                <TrendingUp className="text-white w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-gray-900">Response Speed Trends</h2>
            </div>
            <div className="h-[280px] sm:h-[320px] lg:h-[360px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={performanceHistory}>
                  <defs>
                    <linearGradient id="colorSpeed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.3}/>
                      <stop offset="50%" stopColor="#6366F1" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="#818CF8" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" opacity={0.5} />
                  <XAxis 
                    dataKey="report_date" 
                    stroke="#6b7280" 
                    fontSize={11} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fill: '#9ca3af' }}
                  />
                  <YAxis 
                    stroke="#6b7280" 
                    fontSize={11} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fill: '#9ca3af' }}
                    unit="m" 
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'white', 
                      border: '1px solid #e5e7eb', 
                      borderRadius: '8px',
                      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="avg_speed_mins" 
                    stroke="#4F46E5" 
                    fillOpacity={1} 
                    fill="url(#colorSpeed)" 
                    strokeWidth={3}
                    dot={{ fill: '#4F46E5', r: 4 }}
                    activeDot={{ r: 6, fill: '#6366F1' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Column: Lifetime Stats */}
        <div className="space-y-4 sm:space-y-6">
          <div className="bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 p-4 sm:p-6 md:p-8 rounded-xl sm:rounded-2xl text-white shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16"></div>
            <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full -ml-12 -mb-12"></div>
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-blue-200" />
                <h3 className="text-blue-100 text-xs sm:text-sm font-semibold uppercase tracking-wide">Weekly Avg. Speed</h3>
              </div>
              <div className="text-4xl sm:text-5xl md:text-6xl font-bold mb-2 bg-gradient-to-r from-white to-blue-100 bg-clip-text text-transparent">
                {performanceHistory.length > 0 
                  ? (performanceHistory.reduce((acc, curr) => acc + curr.avg_speed_mins, 0) / performanceHistory.length).toFixed(0)
                  : '0'} 
                <span className="text-xl sm:text-2xl md:text-3xl font-normal text-white/90 ml-2">mins</span>
              </div>
              <p className="text-blue-100/90 text-xs font-medium">Calculated based on all weekly snapshots</p>
            </div>
          </div>

          <div className="bg-white p-4 sm:p-6 md:p-8 rounded-xl sm:rounded-2xl shadow-lg border border-gray-100/50">
            <div className="flex items-center gap-2 mb-4 sm:mb-6">
              <div className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg">
                <BarChart3 className="text-white w-4 h-4" />
              </div>
              <h3 className="text-gray-700 text-xs sm:text-sm font-bold uppercase tracking-wide">Summary</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="text-center p-3 sm:p-4 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border border-blue-100">
                <div className="text-2xl sm:text-3xl md:text-4xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent mb-1">
                  {filteredArchive.length}
                </div>
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Filtered Records</div>
              </div>
              <div className="text-center p-3 sm:p-4 bg-gradient-to-br from-purple-50 to-pink-50 rounded-xl border border-purple-100">
                <div className="text-2xl sm:text-3xl md:text-4xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent mb-1">
                  {performanceHistory.length}
                </div>
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Weeks Tracked</div>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-gray-100">
              <div className="text-center p-3 bg-gray-50 rounded-lg">
                <div className="text-xl sm:text-2xl font-bold text-gray-900 mb-1">{messageArchive.length}</div>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Total Archive</div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Full Width Message Archive Section */}
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-lg border border-gray-100/50 overflow-hidden backdrop-blur-sm">
            <div className="p-4 sm:p-6 md:p-8 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white">
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-4 sm:mb-6">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full lg:w-auto">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg">
                      <Archive className="text-white w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-gray-900">Message Archive</h2>
                  </div>
                  <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-semibold w-fit">
                    {filteredArchive.length} {filteredArchive.length === 1 ? 'record' : 'records'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
                  <div className="flex gap-2">
                    <button
                      onClick={handleExportToExcel}
                      className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow-md"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      Export to Excel
                    </button>
                    <button
                      onClick={handleExportToPDF}
                      className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow-md"
                    >
                      <FileText className="w-4 h-4" />
                      Export to PDF
                    </button>
                  </div>
                  <div className="relative w-full lg:w-auto">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input 
                      type="text" 
                      placeholder="Search messages, emails..." 
                      value={searchTerm}
                      className="pl-10 pr-4 py-2.5 w-full lg:w-64 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm"
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              
              {/* Date Range Inputs */}
              <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-3 sm:gap-4 mb-4 p-3 sm:p-4 bg-gray-50 rounded-xl border border-gray-200">
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
                  <label className="text-xs sm:text-sm font-bold text-gray-700 whitespace-nowrap">From Date:</label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setDateFilter('all'); // Reset button filter when custom date is used
                    }}
                    className="px-3 sm:px-4 py-2 w-full sm:w-auto border border-gray-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm bg-white font-medium"
                  />
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
                  <label className="text-xs sm:text-sm font-bold text-gray-700 whitespace-nowrap">To Date:</label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setDateFilter('all'); // Reset button filter when custom date is used
                    }}
                    className="px-3 sm:px-4 py-2 w-full sm:w-auto border border-gray-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm bg-white font-medium"
                  />
                </div>
                {(fromDate || toDate) && (
                  <button
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-gray-700 hover:text-gray-900 hover:bg-white border border-gray-200 rounded-lg transition-all shadow-sm w-full sm:w-auto"
                  >
                    Clear Dates
                  </button>
                )}
              </div>

              {/* Date Filter Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    setDateFilter('today');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'today' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  <Calendar size={12} className="inline mr-1 sm:mr-1.5" />
                  Today
                </button>
                <button
                  onClick={() => {
                    setDateFilter('thisWeek');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'thisWeek' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  This Week
                </button>
                <button
                  onClick={() => {
                    setDateFilter('lastWeek');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'lastWeek' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  Last Week
                </button>
                <button
                  onClick={() => {
                    setDateFilter('thisMonth');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'thisMonth' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  This Month
                </button>
                <button
                  onClick={() => {
                    setDateFilter('lastMonth');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'lastMonth' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  Last Month
                </button>
                <button
                  onClick={() => {
                    setDateFilter('thisYear');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'thisYear' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  This Year
                </button>
                <button
                  onClick={() => {
                    setDateFilter('all');
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl transition-all duration-200 ${
                    dateFilter === 'all' && !fromDate && !toDate
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 scale-105'
                      : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  All
                </button>
              </div>
            </div>
            <div className="overflow-x-auto -mx-4 sm:mx-0">
              {filteredArchive.length === 0 ? (
                <div className="p-8 sm:p-12 text-center">
                  <div className="inline-flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 bg-gray-100 rounded-full mb-4">
                    <MessageSquare className="text-gray-400 w-6 h-6 sm:w-8 sm:h-8" />
                  </div>
                  <p className="text-gray-500 font-medium text-sm sm:text-base">No messages found</p>
                  <p className="text-gray-400 text-xs sm:text-sm mt-1">Try adjusting your filters</p>
                </div>
              ) : (
                <div className="min-w-full inline-block align-middle">
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left divide-y divide-gray-100">
                      <thead className="bg-gradient-to-r from-gray-50 to-gray-100/50">
                        <tr>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Team Member</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Client</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Platform</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider min-w-[200px]">Message</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider min-w-[200px]">Reply Message</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Received</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Replied</th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <Timer className="w-3.5 h-3.5" />
                              <span>Avg. Speed</span>
                            </div>
                          </th>
                          <th className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 text-xs font-bold text-gray-600 uppercase tracking-wider whitespace-nowrap">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {filteredArchive.map((msg, index) => {
                          // Ensure we have the correct field names and values
                          const receivedAt = msg.received_at || msg.receivedAt;
                          const repliedAt = msg.replied_at || msg.repliedAt;
                          
                          // Calculate the raw minutes for the color logic
                          let responseTime: number | null = null;
                          let responseTimeFormatted: string = "";

                          if (repliedAt && receivedAt) {
                            const start = new Date(receivedAt).getTime();
                            const end = new Date(repliedAt).getTime();
                            
                            // Calculate absolute difference in milliseconds
                            const diffInMs = Math.abs(end - start);
                            
                            // Calculate total seconds
                            const totalSeconds = Math.floor(diffInMs / 1000);
                            
                            // Calculate total minutes for color coding
                            responseTime = Math.round(diffInMs / (1000 * 60));

                            // Format the display based on duration
                            if (totalSeconds < 60) {
                              // Less than 1 minute - show seconds
                              responseTimeFormatted = `${totalSeconds}s`;
                            } else if (responseTime < 60) {
                              // Less than 1 hour - show minutes
                              responseTimeFormatted = `${responseTime}m`;
                            } else {
                              // 1 hour or more - show hours and minutes
                              const hours = Math.floor(responseTime / 60);
                              const mins = responseTime % 60;
                              if (mins === 0) {
                                responseTimeFormatted = `${hours}h`;
                              } else {
                                responseTimeFormatted = `${hours}h ${mins}m`;
                              }
                            }
                          }
                          
                          return (
                            <tr 
                              key={msg.id} 
                              className="hover:bg-gradient-to-r hover:from-blue-50/50 hover:to-indigo-50/30 transition-all duration-150 group"
                            >
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                {msg.assigned_to ? (
                                  <div className="font-semibold text-xs sm:text-sm text-gray-900 group-hover:text-blue-700 transition-colors break-words">
                                    {msg.assigned_to}
                                  </div>
                                ) : (
                                  <span className="text-xs sm:text-sm text-gray-400 italic">Unassigned</span>
                                )}
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <div className="font-semibold text-xs sm:text-sm text-gray-900 group-hover:text-blue-700 transition-colors break-words">
                                  {msg.client_email || msg.client_id}
                                </div>
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <span className={`inline-flex items-center px-2 sm:px-3 py-1 rounded-full text-xs font-semibold ${
                                  msg.platform === 'Email' || msg.platform === 'email'
                                    ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                    : msg.platform === 'Telegram' || msg.platform === 'telegram'
                                    ? 'bg-cyan-100 text-cyan-700 border border-cyan-200'
                                    : 'bg-gray-100 text-gray-700 border border-gray-200'
                                }`}>
                                  {msg.platform || 'N/A'}
                                </span>
                              </td>
                              <td 
                                className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 max-w-[200px] sm:max-w-md cursor-pointer hover:bg-blue-50/30 transition-colors"
                                onClick={() => openMessageViewer(
                                  msg.content || 'No message content',
                                  `Message from ${msg.client_email || msg.client_id}`,
                                  `Received: ${new Date(receivedAt).toLocaleString()}`,
                                  'client'
                                )}
                              >
                                <div className="flex items-start gap-2">
                                  <MessageSquare className="text-gray-400 w-3.5 h-3.5 sm:w-4 sm:h-4 mt-0.5 flex-shrink-0" />
                                  <p className="text-xs sm:text-sm text-gray-700 line-clamp-2 leading-relaxed">
                                    {msg.content || <span className="text-gray-400 italic">No message content</span>}
                                  </p>
                                </div>
                                <p className="text-[10px] sm:text-xs text-blue-600 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  Click to view full message
                                </p>
                              </td>
                              <td 
                                className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 max-w-[200px] sm:max-w-md cursor-pointer hover:bg-blue-50/30 transition-colors"
                                onClick={() => openMessageViewer(
                                  msg.pm_reply_content || (repliedAt ? 'Reply sent (content not stored)' : 'No reply content'),
                                  `Reply to ${msg.client_email || msg.client_id}`,
                                  repliedAt ? `Replied: ${new Date(repliedAt).toLocaleString()}` : undefined,
                                  'reply'
                                )}
                              >
                                <div className="flex items-start gap-2">
                                  <MessageSquare className="text-blue-500 w-3.5 h-3.5 sm:w-4 sm:h-4 mt-0.5 flex-shrink-0" />
                                  <p className="text-xs sm:text-sm text-gray-700 line-clamp-2 leading-relaxed">
                                    {msg.pm_reply_content || (msg.replied_at ? 'Reply sent (content not stored)' : <span className="text-gray-400 italic">No reply content</span>)}
                                  </p>
                                </div>
                                <p className="text-[10px] sm:text-xs text-blue-600 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  Click to view full reply
                                </p>
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-gray-600">
                                  <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-gray-400 flex-shrink-0" />
                                  <span className="font-mono whitespace-nowrap">{receivedAt ? formatTime(receivedAt) : 'N/A'}</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-gray-600">
                                  <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-gray-400 flex-shrink-0" />
                                  <span className="font-mono whitespace-nowrap">{repliedAt ? formatTime(repliedAt) : 'N/A'}</span>
                                </div>
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
                                  {responseTime !== null ? (
                                    <>
                                      <Timer className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-indigo-500 flex-shrink-0" />
                                      <span className={`font-semibold font-mono whitespace-nowrap ${
                                        responseTime < 5 ? 'text-green-600' :
                                        responseTime < 30 ? 'text-blue-600' :
                                        responseTime < 60 ? 'text-orange-600' :
                                        'text-red-600'
                                      }`}>
                                        {responseTimeFormatted}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-gray-400 italic text-xs">N/A</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4">
                                <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border border-green-200/50 shadow-sm">
                                  <CheckCircle size={12} className="sm:w-3.5 sm:h-3.5" /> 
                                  <span className="hidden sm:inline">Archived</span>
                                  <span className="sm:hidden">Arc</span>
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
      
      {/* Message Viewer Dialog */}
      <MessageViewer
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        title={viewerTitle}
        content={viewerContent}
        timestamp={viewerTimestamp}
        type={viewerType}
      />
    </div>
  );
};

export default AnalysisDashboard;