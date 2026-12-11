import { Play, Trash2 } from 'lucide-react';
import type { WrongbookEntry } from '../types';
import { Badge, Button, Card } from '../components/ui/primitives';

interface WrongbookViewProps {
  wrongbook: Record<string, WrongbookEntry>;
  onStartWrongbookPractice: () => void;
  onRemoveItem: (key: string) => void;
  onClearAll: () => void;
}

export function WrongbookView({
  wrongbook,
  onStartWrongbookPractice,
  onRemoveItem,
  onClearAll,
}: WrongbookViewProps) {
  const entries = Object.values(wrongbook).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-6">
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">錯題本（{entries.length} 題）</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            作答錯誤的題目會自動記錄於此，答對後即自動移出。
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            variant="primary"
            disabled={entries.length === 0}
            onClick={onStartWrongbookPractice}
          >
            <Play className="h-4 w-4" />
            <span>重練全部錯題</span>
          </Button>
          <Button
            variant="outline"
            disabled={entries.length === 0}
            onClick={() => {
              if (confirm('確定要清空整個錯題本嗎？')) onClearAll();
            }}
          >
            <Trash2 className="h-4 w-4" />
            <span>清空</span>
          </Button>
        </div>
      </Card>

      {entries.length === 0 ? (
        <Card className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
          目前沒有錯題，繼續保持！
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <Card key={entry.key} className="flex items-start justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{entry.systemName}</Badge>
                  <Badge tone="teal">
                    {entry.questionType === 'organ' ? '器官辨識' : `構造 #${entry.maskNumber}`}
                  </Badge>
                  <Badge tone="red">錯 {entry.wrongCount} 次</Badge>
                </div>
                <div className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-50 break-words">
                  {entry.answer}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  上次作答：<span className="font-mono">{entry.lastUserInput || '(空白)'}</span>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onRemoveItem(entry.key)}>
                移除
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
