import { SignUp } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@videdoo/ui/components/ui/field';
import { PublicFrame } from '~/components/public-frame';

export const Route = createFileRoute('/sign-up/$')({ component: SignUpPage });

function SignUpPage() {
  const { t } = useTranslation('common');
  const [adult, setAdult] = useState(false);

  return (
    <PublicFrame>
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-10">
        <Card className="w-full">
          <CardHeader>
            <CardTitle>
              <h1>{t('auth.signUpTitle')}</h1>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal" className="items-start">
              <Checkbox
                id="adult"
                checked={adult}
                onCheckedChange={(checked) => setAdult(checked === true)}
              />
              <div className="flex flex-col gap-1">
                <FieldLabel htmlFor="adult">{t('auth.adultLabel')}</FieldLabel>
                <FieldDescription>{t('auth.adultHint')}</FieldDescription>
              </div>
            </Field>
          </CardContent>
        </Card>
        {adult ? (
          <SignUp
            routing="path"
            path="/sign-up"
            signInUrl="/sign-in"
            // The 18+ confirmation travels with the new Clerk user and is read by users.syncMe.
            unsafeMetadata={{ over18: true }}
            forceRedirectUrl="/app/welcome"
          />
        ) : null}
      </div>
    </PublicFrame>
  );
}
