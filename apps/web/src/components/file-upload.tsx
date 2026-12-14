import { api } from '@videdoo/backend/api';
import { useMutation } from 'convex/react';
import { CheckCircle2Icon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UPLOAD_RULES, checkUpload, type UploadPurpose } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { errorCode, errorData } from '~/lib/errors';
import { putFile } from '~/lib/upload';

interface FileUploadProps {
  purpose: UploadPurpose;
  label: string;
  hint?: string;
  /** Something is uploaded already (a saved draft): shown instead of "no file". */
  hasFile?: boolean;
  /** A preview address for an uploaded image. */
  previewUrl?: string | null;
  previewAlt?: string;
  disabled?: boolean;
  invalid?: boolean;
  buttonLabel?: string;
  onUploaded: (key: string, fileName: string) => void;
}

type Status =
  | { state: 'idle' }
  | { state: 'uploading'; percent: number }
  | { state: 'done'; name: string }
  | { state: 'failed'; message: string };

/**
 * Picks a file, checks it against the limits of its purpose, asks the backend for a signed upload
 * address and sends the file straight to R2 with progress. R2 itself enforces the type and size
 * that were signed.
 */
export function FileUpload({
  purpose,
  label,
  hint,
  hasFile,
  previewUrl,
  previewAlt,
  disabled,
  invalid,
  buttonLabel,
  onUploaded,
}: FileUploadProps) {
  const { t } = useTranslation('common');
  const createUploadUrl = useMutation(api.teacherApplications.createUploadUrl);
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const id = useId();
  const hintId = `${id}-hint`;
  const statusId = `${id}-status`;

  async function upload(file: File) {
    const verdict = checkUpload(purpose, file.type, file.size);
    if (verdict !== 'ok') {
      setStatus({
        state: 'failed',
        message: t(verdict === 'type' ? 'apply.upload.wrongType' : 'apply.upload.tooBig'),
      });
      return;
    }
    setStatus({ state: 'uploading', percent: 0 });
    try {
      const target = await createUploadUrl({
        purpose,
        contentType: file.type,
        size: file.size,
        fileName: file.name,
      });
      await putFile(target.url, target.headers, file, (fraction) =>
        setStatus({ state: 'uploading', percent: Math.round(fraction * 100) }),
      );
      if (file.type.startsWith('image/') && purpose === 'photo') {
        setLocalPreview(URL.createObjectURL(file));
      }
      setStatus({ state: 'done', name: file.name });
      onUploaded(target.key, file.name);
    } catch (error) {
      const code = errorCode(error);
      const reason = errorData(error)['reason'];
      setStatus({
        state: 'failed',
        message: t(
          code === 'R2_NOT_CONFIGURED'
            ? 'apply.upload.notConfigured'
            : code === 'APPLICATION_LOCKED'
              ? 'apply.upload.locked'
              : code === 'UPLOAD_LIMIT'
                ? 'apply.upload.limit'
                : code === 'INVALID_UPLOAD'
                  ? reason === 'size'
                    ? 'apply.upload.tooBig'
                    : 'apply.upload.wrongType'
                  : 'apply.upload.failed',
        ),
      });
    }
  }

  const accept = UPLOAD_RULES[purpose].contentTypes.join(',');
  const shownPreview = localPreview ?? previewUrl ?? null;
  const uploading = status.state === 'uploading';

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium" id={`${id}-label`}>
        {label}
      </p>
      {hint ? (
        <p className="text-sm text-muted-foreground" id={hintId}>
          {hint}
        </p>
      ) : null}
      {shownPreview ? (
        <img
          src={shownPreview}
          alt={previewAlt ?? ''}
          className="size-28 rounded-lg border object-cover"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled || uploading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled || uploading}
          aria-invalid={invalid || undefined}
          aria-describedby={[hint ? hintId : null, statusId].filter(Boolean).join(' ')}
          onClick={() => input.current?.click()}
        >
          {buttonLabel ??
            t(hasFile || status.state === 'done' ? 'apply.upload.replace' : 'apply.upload.choose')}
          <span className="sr-only"> — {label}</span>
        </Button>
        <output
          id={statusId}
          className="flex items-center gap-1.5 text-sm"
          data-testid={`upload-status-${purpose}`}
        >
          {status.state === 'done' ? (
            <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0 text-success" />
          ) : null}
          {status.state === 'uploading'
            ? t('apply.upload.uploading', { percent: status.percent })
            : null}
          {status.state === 'done' ? t('apply.upload.done', { name: status.name }) : null}
          {status.state === 'idle' && hasFile ? t('apply.upload.existing') : null}
          {status.state === 'failed' ? (
            <span className="text-destructive">{status.message}</span>
          ) : null}
        </output>
      </div>
      {status.state === 'uploading' ? (
        <progress
          value={status.percent}
          max={100}
          aria-label={label}
          className="h-2 w-full max-w-xs overflow-hidden rounded-full [&::-moz-progress-bar]:bg-brand [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-brand"
        />
      ) : null}
    </div>
  );
}
