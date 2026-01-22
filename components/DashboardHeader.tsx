"use client"
import { LayoutDashboard, LogOut, User, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { useTelegramUnreadCount } from '@/hooks/useTelegramUnreadCount'

interface DashboardHeaderProps {
  activeTab: 'inbox' | 'analysis' | 'telegram' | 'whatsapp'
  onTabChange: (tab: 'inbox' | 'analysis' | 'telegram' | 'whatsapp') => void
  onLogout: () => void
  isDarkMode: boolean
  setIsDarkMode: (value: boolean) => void
  unrepliedCount?: number
}

export function DashboardHeader({ activeTab, onTabChange, onLogout, isDarkMode, setIsDarkMode, unrepliedCount = 0 }: DashboardHeaderProps) {
  const { user, role } = useAuth()
  const telegramUnreadCount = useTelegramUnreadCount()
  
  // Email unread count (from unrepliedCount prop - already filtered for email messages)
  const emailUnreadCount = unrepliedCount
  
  // Use appropriate count for each button:
  // - Inbox button: email unread count
  // - Telegram button: Telegram unread count
  
  // Normalize role check - handle all admin variations
  const roleStr = role ? String(role).toLowerCase().trim() : '';
  const isManager = role === 'manager' || roleStr === 'manager' || roleStr === 'admin' || roleStr === 'administrator';
  
  // Debug logging
  console.log('DashboardHeader - Role:', role, 'Role String:', roleStr, 'Is Manager:', isManager);
  console.log('DashboardHeader - Email unread count:', emailUnreadCount, 'Telegram unread count:', telegramUnreadCount);

  const isTelegramActive = activeTab === 'telegram'
  const isWhatsappActive = activeTab === 'whatsapp'

  return (
    <header className={`sticky top-0 z-10 w-full border-b shadow-sm ${
      isTelegramActive 
        ? 'bg-[#1e1e1e] border-gray-700' 
        : 'bg-white/80 backdrop-blur-md border-slate-200/60'
    }`}>
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 py-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            {/* Light/Dark Mode Toggle - Top Left */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className={`p-2 rounded-lg transition-all duration-200 ${
                isTelegramActive
                  ? 'bg-white/10 hover:bg-white/20'
                  : 'bg-slate-100 hover:bg-slate-200'
              }`}
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkMode ? (
                <Sun className="w-5 h-5" style={{ color: '#14b8a6' }} />
              ) : (
                <Moon className="w-5 h-5" style={{ color: '#14b8a6' }} />
              )}
            </button>
          </div>
          
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 text-sm ${
              isTelegramActive ? 'text-gray-300' : 'text-gray-600'
            }`}>
              <User className="w-4 h-4" style={{ color: '#14b8a6' }} />
              <span className="hidden sm:inline">{user?.email}</span>
            </div>
            
            {role && (
              <span className="px-2 py-1 text-xs font-semibold rounded-full bg-gradient-to-r from-teal-500/20 to-cyan-400/20 text-teal-600 border border-teal-500/30">
                {isManager ? 'Manager/Admin' : 'Employee'}
              </span>
            )}

            <nav className={`flex p-1 rounded-xl border shadow-sm ${
              isTelegramActive
                ? 'bg-gray-800/50 border-gray-700'
                : 'bg-slate-100/80 border-slate-200/60'
            }`}>
              {/* Inbox button - only show for managers/admins */}
              {isManager && (
                <button
                  onClick={() => onTabChange('inbox')}
                  className={`relative px-3 sm:px-4 lg:px-6 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 ${
                    activeTab === 'inbox' 
                    ? 'bg-gradient-to-r from-teal-500 to-cyan-400 text-white shadow-md shadow-teal-500/30 scale-[1.02]'
                    : isTelegramActive
                    ? 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  Inbox
                  {emailUnreadCount > 0 && typeof emailUnreadCount === 'number' && (
                    <span className={`absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center border-2 shadow-lg z-10 ${
                      activeTab === 'inbox' 
                        ? 'border-white' 
                        : isTelegramActive 
                          ? 'border-gray-800' 
                          : 'border-slate-100'
                    }`}>
                      {emailUnreadCount > 9 ? '9+' : emailUnreadCount}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={() => onTabChange('telegram')}
                className={`relative px-3 sm:px-4 lg:px-6 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 ${
                  activeTab === 'telegram' 
                  ? 'bg-gradient-to-r from-teal-500 to-cyan-400 text-white shadow-md shadow-teal-500/30 scale-[1.02]'
                  : isTelegramActive
                  ? 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                Telegram
                {telegramUnreadCount > 0 && typeof telegramUnreadCount === 'number' && (
                  <span className={`absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center border-2 shadow-lg z-10 ${
                    activeTab === 'telegram' 
                      ? 'border-white' 
                      : isTelegramActive 
                        ? 'border-gray-800' 
                        : 'border-slate-100'
                  }`}>
                    {telegramUnreadCount > 9 ? '9+' : telegramUnreadCount}
                  </span>
                )}
              </button>

              {/* Keep this restricted to Admin/Manager */}
              {isManager && (
                <button
                  onClick={() => onTabChange('analysis')}
                  className={`px-3 sm:px-4 lg:px-6 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 ${
                    activeTab === 'analysis' 
                    ? 'bg-gradient-to-r from-teal-500 to-cyan-400 text-white shadow-md shadow-teal-500/30 scale-[1.02]'
                    : isTelegramActive
                    ? 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  Analysis
                </button>
              )}
              <button
                onClick={() => onTabChange('whatsapp')}
                className={`px-3 sm:px-4 lg:px-6 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 ${
                  activeTab === 'whatsapp' 
                  ? 'bg-gradient-to-r from-teal-500 to-cyan-400 text-white shadow-md shadow-teal-500/30 scale-[1.02]'
                  : isWhatsappActive
                  ? 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                WhatsApp
                  </button>
            </nav>

            <Button 
              onClick={onLogout} 
              variant="ghost" 
              size="sm" 
              className={isTelegramActive ? 'text-gray-300 hover:text-white hover:bg-gray-700/50' : 'text-gray-600'}
            >
              <LogOut className="w-4 h-4 sm:mr-2" style={{ color: '#14b8a6' }} />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </div>
      </div>
    </header>
  )
}