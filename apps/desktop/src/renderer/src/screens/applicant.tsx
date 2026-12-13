import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { TeachersOnlyScreen } from './sign-in';
import { TechCheckScreen } from './tech-check';

/** An account that is not a teacher: with an application it gets the tech check, otherwise the website. */
export function ApplicantScreen() {
  const mine = useQuery(api.teacherApplications.mine);
  if (mine === undefined) return null;
  if (mine.application === null) return <TeachersOnlyScreen />;
  return <TechCheckScreen />;
}
