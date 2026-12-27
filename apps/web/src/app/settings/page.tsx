import { Page, PageHeader } from '@/components/ui';
import { SettingsClient } from '@/components/SettingsClient';
import { config, getT, store } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings' };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const { t } = await getT();
  const q = await searchParams;
  const s = store();
  return (
    <Page>
      <PageHeader title={t('set.title')} />
      <SettingsClient
        accounts={s.accounts.list()}
        money={s.money.list().slice(0, 50)}
        googleReady={Boolean(config.googleClientId && config.googleClientSecret)}
        redirectUri={`${config.publicUrl}/api/oauth/youtube/callback`}
        connected={q.connected === 'youtube'}
        error={q.error ?? null}
      />
    </Page>
  );
}
