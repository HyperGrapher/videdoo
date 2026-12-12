import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@videdoo/ui/components/ui/select';

export interface Option<T extends string> {
  value: T;
  label: string;
}

interface OptionSelectProps<T extends string> {
  id: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/** A labelled single-choice dropdown (Base UI Select through the shadcn wrapper). */
export function OptionSelect<T extends string>({
  id,
  value,
  options,
  onChange,
  ...aria
}: OptionSelectProps<T>) {
  return (
    <Select
      items={options as Option<T>[]}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next as T);
      }}
    >
      <SelectTrigger id={id} className="w-full" {...aria}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
