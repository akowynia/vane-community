import { UIConfigField } from '@/lib/config/types';
import { CheckCircle2, Info } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import SettingsField from '../SettingsField';
import SearchEngines from './SearchEngines';

interface RuntimeInfo {
  isDesktop?: boolean;
  desktopVariant?: 'full' | 'slim';
  bundledSearxng?: boolean;
}

const Search = ({
  fields,
  values,
  runtimeInfo,
}: {
  fields: UIConfigField[];
  values: Record<string, any>;
  runtimeInfo?: RuntimeInfo;
}) => {
  const { t } = useTranslation();
  const isDesktop = Boolean(runtimeInfo?.isDesktop);
  const hasBundledSearxng = Boolean(runtimeInfo?.bundledSearxng);

  return (
    <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
      {isDesktop && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 ${
            hasBundledSearxng
              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
              : 'border-amber-500/25 bg-amber-500/10 text-amber-900 dark:text-amber-200'
          }`}
        >
          {hasBundledSearxng ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <p className="font-semibold">
                {hasBundledSearxng
                  ? t('settings.desktopBundledSearxngTitle')
                  : t('settings.desktopSlimSearxngTitle')}
              </p>
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                {t('common.beta')}
              </span>
            </div>
            <p className="opacity-85 leading-relaxed">
              {hasBundledSearxng
                ? t('settings.desktopBundledSearxngDesc')
                : t('settings.desktopSlimSearxngDesc')}
            </p>
          </div>
        </div>
      )}

      {(fields || [])
        .filter((field) => field && field.key)
        .map((field) => (
          <SettingsField
            key={field.key}
            field={field}
            value={
              (field.scope === 'client'
                ? localStorage.getItem(field.key)
                : values?.[field.key]) ?? field.default
            }
            dataAdd="search"
          />
        ))}
      <SearchEngines />
    </div>
  );
};

export default Search;
