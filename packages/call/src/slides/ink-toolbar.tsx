import {
  INK_WIDTHS,
  STUDENT_INK_COLOR,
  TEACHER_INK_COLORS,
  type StrokeAuthor,
  type StrokeTool,
} from '@videdoo/shared';
import type { InkSettings } from '@videdoo/media';
import { Eraser, Highlighter, Pen, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';

export type InkWidth = 'thin' | 'thick';
export interface InkChoice {
  tool: StrokeTool;
  color: string;
  width: InkWidth;
}

export const initialInk = (author: StrokeAuthor): InkChoice => ({
  tool: 'pen',
  color: author === 'student' ? STUDENT_INK_COLOR : TEACHER_INK_COLORS[0],
  width: 'thin',
});

/** The settings a stroke is sent with. */
export function inkSettings(choice: InkChoice): InkSettings {
  return {
    tool: choice.tool,
    color: choice.color,
    width: INK_WIDTHS[choice.tool][choice.width],
  };
}

const TOOLS: { tool: StrokeTool; icon: typeof Pen }[] = [
  { tool: 'pen', icon: Pen },
  { tool: 'highlighter', icon: Highlighter },
  { tool: 'eraser', icon: Eraser },
];
const COLOR_NAMES = ['red', 'green', 'black', 'orange', 'purple'] as const;

/**
 * Pen, highlighter, eraser, two widths and undo. The teacher also picks a colour from a palette
 * that leaves out the student's blue; the student has one fixed colour (decision S1).
 */
export function InkToolbar({
  author,
  value,
  onChange,
  onUndo,
  children,
}: {
  author: StrokeAuthor;
  value: InkChoice;
  onChange: (next: InkChoice) => void;
  onUndo: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      role="toolbar"
      aria-label={t('call.ink.label')}
      data-testid={`${author}-ink-toolbar`}
      className="flex flex-wrap items-center gap-2"
    >
      {TOOLS.map(({ tool, icon: Icon }) => (
        <Button
          key={tool}
          type="button"
          size="sm"
          variant={value.tool === tool ? 'secondary' : 'outline'}
          aria-pressed={value.tool === tool}
          data-testid={`ink-${tool}`}
          onClick={() => onChange({ ...value, tool })}
        >
          <Icon />
          {t(`call.ink.${tool}`)}
        </Button>
      ))}
      {(['thin', 'thick'] as const).map((width) => (
        <Button
          key={width}
          type="button"
          size="sm"
          variant={value.width === width ? 'secondary' : 'outline'}
          aria-pressed={value.width === width}
          data-testid={`ink-${width}`}
          onClick={() => onChange({ ...value, width })}
        >
          {t(`call.ink.${width}`)}
        </Button>
      ))}
      {author === 'teacher' ? (
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">{t('call.ink.color')}</legend>
          {TEACHER_INK_COLORS.map((color, index) => (
            <button
              key={color}
              type="button"
              aria-label={t(`call.ink.colors.${COLOR_NAMES[index]}`)}
              aria-pressed={value.color === color}
              data-testid={`ink-color-${COLOR_NAMES[index]}`}
              onClick={() => onChange({ ...value, color })}
              className="size-6 rounded-full border-2 border-border outline-offset-2 focus-visible:outline-2 aria-pressed:ring-2 aria-pressed:ring-ring"
              style={{ backgroundColor: color }}
            />
          ))}
        </fieldset>
      ) : null}
      <Button type="button" size="sm" variant="outline" data-testid="ink-undo" onClick={onUndo}>
        <Undo2 />
        {t('call.ink.undo')}
      </Button>
      {children}
    </div>
  );
}
