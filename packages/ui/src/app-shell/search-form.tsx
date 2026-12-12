import { zodResolver } from '@hookform/resolvers/zod';
import { SearchIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { searchSchema, type SearchInput } from '@videdoo/shared';
import { Input } from '@videdoo/ui/components/ui/input';

/** Top-bar search: React Hook Form with the shared Zod schema. */
export function SearchForm({ onSearch }: { onSearch?: (query: string) => void }) {
  const { t } = useTranslation('common');
  const { register, handleSubmit, reset } = useForm<SearchInput>({
    resolver: zodResolver(searchSchema),
    defaultValues: { query: '' },
  });

  return (
    <search aria-label={t('shell.search')} className="w-full max-w-md">
      <form
        className="relative"
        onSubmit={handleSubmit((values) => {
          onSearch?.(values.query);
          reset();
        })}
      >
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t('shell.search')}
          placeholder={t('shell.searchPlaceholder')}
          className="h-9 rounded-full bg-muted pl-9"
          {...register('query')}
        />
      </form>
    </search>
  );
}
