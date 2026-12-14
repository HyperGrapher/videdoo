import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { DEFAULT_POLICY, formatDateTime } from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { PageHeader } from '@videdoo/ui/patterns';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '~/lib/errors';

export const Route = createFileRoute('/admin/campaigns')({
  component: Campaigns,
  staticData: { layout: 'wide' },
});

const RATE_KEYS = ['trial', 'single', 'pack5', 'pack10', 'pack15', 'pack20'] as const;
/** Empty text is "not set". */
const optionalNumber = (value: unknown) =>
  value === '' || value === undefined || value === null ? undefined : Number(value);
const percent = z.preprocess((v) => (v === '' ? NaN : Number(v)), z.number().min(0).max(100));

const campaignSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    startsAt: z.string().min(1),
    endsAt: z.string().min(1),
    teacherDays: z.preprocess(optionalNumber, z.number().int().min(1).max(3650).optional()),
    studentDays: z.preprocess(optionalNumber, z.number().int().min(1).max(3650).optional()),
    trial: percent,
    single: percent,
    pack5: percent,
    pack10: percent,
    pack15: percent,
    pack20: percent,
  })
  .superRefine((value, ctx) => {
    if (value.teacherDays === undefined && value.studentDays === undefined) {
      ctx.addIssue({ code: 'custom', path: ['studentDays'], message: 'limit' });
    }
    if (value.endsAt <= value.startsAt)
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'order' });
  });
type CampaignInput = z.input<typeof campaignSchema>;
type CampaignValues = z.output<typeof campaignSchema>;

const dayStart = (value: string) => Date.parse(`${value}T00:00:00Z`);

function Campaigns() {
  const { t, i18n } = useTranslation('common');
  const campaigns = useQuery(api.adminCampaigns.list);
  const create = useMutation(api.adminCampaigns.create);
  const setActive = useMutation(api.adminCampaigns.setActive);
  const [failure, setFailure] = useState<string | null>(null);

  const defaults = (key: (typeof RATE_KEYS)[number]) =>
    String(DEFAULT_POLICY.commissionBp[key] / 100);
  const { register, handleSubmit, reset, formState } = useForm<
    CampaignInput,
    unknown,
    CampaignValues
  >({
    resolver: zodResolver(campaignSchema),
    defaultValues: {
      name: '',
      startsAt: '',
      endsAt: '',
      teacherDays: '',
      studentDays: '30',
      trial: '0',
      single: '10',
      pack5: '9',
      pack10: '8',
      pack15: '7',
      pack20: '7',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await create({
        name: values.name,
        startsAt: dayStart(values.startsAt),
        // The campaign runs through the whole last day.
        endsAt: dayStart(values.endsAt) + 24 * 3600_000,
        ...(values.teacherDays !== undefined
          ? { teacherRegisteredWithinDays: values.teacherDays }
          : {}),
        ...(values.studentDays !== undefined
          ? { studentRegisteredWithinDays: values.studentDays }
          : {}),
        rates: Object.fromEntries(
          RATE_KEYS.map((key) => [key, Math.round(values[key] * 100)]),
        ) as Record<(typeof RATE_KEYS)[number], number>,
      });
      reset();
    } catch (error) {
      setFailure(errorCode(error) ?? 'UNKNOWN');
    }
  });

  const e = formState.errors;
  const field = (
    name: keyof CampaignInput,
    label: string,
    props: { type?: string; hint?: string } = {},
  ) => (
    <Field data-invalid={Boolean(e[name])}>
      <FieldLabel htmlFor={`c-${name}`}>{label}</FieldLabel>
      <Input
        id={`c-${name}`}
        type={props.type}
        {...register(name)}
        aria-invalid={Boolean(e[name])}
      />
      {props.hint ? <FieldDescription>{props.hint}</FieldDescription> : null}
      {e[name] ? (
        <FieldError>
          {t(`campaigns.errors.${String(e[name]?.message)}`, { defaultValue: t('form.required') })}
        </FieldError>
      ) : null}
    </Field>
  );

  return (
    <>
      <PageHeader title={t('campaigns.title')} subtitle={t('campaigns.intro')} />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>
            <h2>{t('campaigns.newTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={onSubmit}
            noValidate
            className="flex flex-col gap-4"
            data-testid="campaign-form"
          >
            <FieldGroup>
              {field('name', t('campaigns.name'))}
              {field('startsAt', t('campaigns.startsOn'), { type: 'date' })}
              {field('endsAt', t('campaigns.endsOn'), { type: 'date' })}
              {field('studentDays', t('campaigns.studentDays'), {
                type: 'number',
                hint: t('campaigns.studentDaysHint'),
              })}
              {field('teacherDays', t('campaigns.teacherDays'), {
                type: 'number',
                hint: t('campaigns.teacherDaysHint'),
              })}
            </FieldGroup>
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-medium">{t('campaigns.rates')}</legend>
              {RATE_KEYS.map((key) =>
                field(key, t(`campaigns.rateLabels.${key}`, { default: defaults(key) }), {
                  type: 'number',
                }),
              )}
            </fieldset>
            <Button
              type="submit"
              className="self-start"
              disabled={formState.isSubmitting}
              data-testid="campaign-create"
            >
              {t('campaigns.create')}
            </Button>
            {failure ? (
              <p className="text-sm text-destructive" role="alert">
                {t(`campaigns.errors.${failure}`, { defaultValue: t('campaigns.errors.UNKNOWN') })}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <section aria-labelledby="campaign-list" className="flex flex-col gap-3">
        <h2 id="campaign-list" className="text-lg font-semibold">
          {t('campaigns.listTitle')}
        </h2>
        {campaigns === undefined ? (
          <output className="text-muted-foreground">{t('auth.loading')}</output>
        ) : campaigns.length === 0 ? (
          <p className="text-muted-foreground" data-testid="no-campaigns">
            {t('campaigns.empty')}
          </p>
        ) : (
          campaigns.map((campaign) => (
            <Card key={campaign._id} data-testid="campaign" className="max-w-3xl">
              <CardContent className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1 text-sm">
                  <h3 className="font-medium">{campaign.name}</h3>
                  <p>
                    {formatDateTime(campaign.startsAt, 'UTC', i18n.language)} –{' '}
                    {formatDateTime(campaign.endsAt, 'UTC', i18n.language)}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      campaign.eligibility.studentRegisteredWithinDays !== undefined
                        ? t('campaigns.studentSummary', {
                            days: campaign.eligibility.studentRegisteredWithinDays,
                          })
                        : null,
                      campaign.eligibility.teacherRegisteredWithinDays !== undefined
                        ? t('campaigns.teacherSummary', {
                            days: campaign.eligibility.teacherRegisteredWithinDays,
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-muted-foreground">
                    {RATE_KEYS.map(
                      (key) => `${t(`campaigns.short.${key}`)} ${campaign.rates[key] / 100}%`,
                    ).join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={campaign.active ? 'default' : 'secondary'}>
                    {t(campaign.active ? 'campaigns.active' : 'campaigns.inactive')}
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void setActive({
                        campaignId: campaign._id as Id<'commissionCampaigns'>,
                        active: !campaign.active,
                      })
                    }
                  >
                    {t(campaign.active ? 'campaigns.deactivate' : 'campaigns.activate')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </>
  );
}
