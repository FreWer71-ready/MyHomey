import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { LiveRefresh } from '@/components/LiveRefresh';
import { SparadSida } from '@/components/SparadSida';
import { PageTint } from '@/components/PageTint';
import { PullToRefresh } from '@/components/PullToRefresh';
import { BirthdayOverlay } from '@/components/BirthdayOverlay';
import { fromSettings, parseBirthdays } from '@/lib/birthday';
import { loadSettings } from '@/lib/settings-source';
import { alarmKeys } from '@/lib/alerts';
import { loadHome, loadNet, loadWarnings, loadWeather } from '@/lib/data';
import { calendarConfigured } from '@/lib/calendar-source';
import { mirrorConfigured } from '@/lib/calendar-mirror';
import { loadHealthAvail } from '@/lib/health-source';

/** Menyn med larmmarkering. Datat hämtas strömmande, så att sidan inte väntar på det. Får aldrig stoppa sidan. */
async function AlarmNav({ calendar, hidden }: { calendar: boolean; hidden?: string[] }) {
  const alarms = await Promise.all([loadHome(), loadWeather(), loadNet()])
    .then(async ([h, w, n]) => alarmKeys(h, w, n, await loadWarnings(w)))
    .catch(() => []);
  const health = await loadHealthAvail().catch(() => false);
  return <Nav alarms={alarms} calendar={calendar} health={health} hidden={hidden} />;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Födelsedagar: Inställningar går före BIRTHDAYS i Vercel.
  const st = await loadSettings();
  const birthdays = st.birthdays ? fromSettings(st.birthdays) : parseBirthdays(process.env.BIRTHDAYS);
  const calendar = calendarConfigured() || mirrorConfigured();
  return (
    <div className="flex min-h-dvh">
      <Suspense fallback={<Nav calendar={calendar} hidden={st.hiddenPages} />}><AlarmNav calendar={calendar} hidden={st.hiddenPages} /></Suspense>
      <LiveRefresh />
      <SparadSida />
      <PageTint />
      <PullToRefresh />
      <BirthdayOverlay entries={birthdays} />
      <main className="flex min-w-0 grow flex-col gap-3 p-3 pb-28 md:p-4">
        {children}
      </main>
    </div>
  );
}
