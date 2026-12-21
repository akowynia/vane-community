'use client';

import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

export interface PasswordInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type'
> {
  leftIcon?: React.ReactNode;
  wrapperClassName?: string;
}

/**
 * Password input with an inline plain-text / masked visibility toggle.
 */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  PasswordInputProps
>(({ className, wrapperClassName, leftIcon, disabled, ...props }, ref) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  const toggleLabel = visible
    ? t('auth.hidePassword') || 'Hide password'
    : t('auth.showPassword') || 'Show password';

  return (
    <div className={cn('relative w-full', wrapperClassName)}>
      {leftIcon}
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={cn(className, 'pr-9')}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-stone-400 hover:text-black dark:hover:text-stone-200 transition disabled:opacity-50"
      >
        {visible ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  );
});

PasswordInput.displayName = 'PasswordInput';

export default PasswordInput;
