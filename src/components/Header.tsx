import { ArrowLeft, BookmarkX, BookOpen, Layers, Microscope, Moon, SlidersHorizontal, Sun, Timer } from 'lucide-react';
import type { ThemeMode, ViewName } from '../types';
import { cn } from '../lib/utils';
import { Badge, Button } from './ui/primitives';

interface HeaderProps {
  view: ViewName;
  onNavigate: (view: ViewName) => void;
  wrongbookCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  focusMeta?: {
    title: string;
    current: number;
    total: number;
    tone: 'teal' | 'amber';
    onExit: () => void;
  } | null;
}

const NAV_ITEMS: { id: ViewName; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'home', label: '工作台', icon: SlidersHorizontal },
  { id: 'practice', label: '自由練習', icon: BookOpen },
  { id: 'exam', label: '模擬跑台', icon: Timer },
  { id: 'wrongbook', label: '錯題本', icon: BookmarkX },
  { id: 'editor', label: '遮罩編輯', icon: Layers },
];

export function Header({
  view,
  onNavigate,
  wrongbookCount,
  theme,
  onToggleTheme,
  focusMeta,
}: HeaderProps) {
  if (focusMeta) {
    const pct = focusMeta.total > 0 ? Math.round((focusMeta.current / focusMeta.total) * 100) : 0;
    return (
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur-md dark:border-zinc-800 dark:bg-[#09090b]/90">
        <div className="mx-auto flex h-12 max-w-[1520px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={focusMeta.onExit} className="px-2">
              <ArrowLeft className="h-4 w-4" />
              <span>返回</span>
            </Button>
            <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800" />
            <Badge tone={focusMeta.tone}>{focusMeta.title}</Badge>
            <span className="truncate text-xs font-medium text-zinc-500 dark:text-zinc-400 font-mono">
              {focusMeta.current} / {focusMeta.total}
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleTheme}
            title="切換深色 / 淺色模式"
            aria-label="切換深色 / 淺色模式"
            className="h-8 w-8"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
        <div className="h-0.5 w-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className={cn(
              'h-full transition-all duration-300',
              focusMeta.tone === 'amber' ? 'bg-amber-500' : 'bg-teal-500',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur-md dark:border-zinc-800 dark:bg-[#09090b]/90">
      <div className="mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-400">
            <Microscope className="h-4 w-4" />
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Histology Lab
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">組織學實驗跑台系統</span>
          </div>
        </button>

        <nav className="flex items-center gap-1.5 overflow-x-auto max-w-full" aria-label="主導覽列">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id || (view === 'exam-result' && item.id === 'exam');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer sm:text-sm',
                    active
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'wrongbook' && wrongbookCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-red-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {wrongbookCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            title="切換深色 / 淺色模式"
            aria-label="切換深色 / 淺色模式"
            className="h-9 w-9 shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </nav>
      </div>
    </header>
  );
}
