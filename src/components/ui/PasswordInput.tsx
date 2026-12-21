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
  disableToggle?: boolean;
  disabledToggleTitle?: string;
}

/**
 * Password input with an inline plain-text / masked visibility toggle.
 */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  PasswordInputProps
>(
  (
    {
      className,
      wrapperClassName,
      leftIcon,
      disabled,
      disableToggle = false,
      disabledToggleTitle,
      ...props
    },
    ref,
  ) => {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);

    const isToggleDisabled = Boolean(disabled || disableToggle);
    const effectiveVisible = visible && !isToggleDisabled;

    const toggleLabel = disableToggle
      ? disabledToggleTitle ||
        t('auth.savedPasswordCannotBeRevealed') ||
        'Saved passwords cannot be revealed. Enter a new password to preview.'
      : effectiveVisible
        ? t('auth.hidePassword') || 'Hide password'
        : t('auth.showPassword') || 'Show password';

    return (
      <div className={cn('relative w-full', wrapperClassName)}>
        {leftIcon}
        <input
          ref={ref}
          type={effectiveVisible ? 'text' : 'password'}
          disabled={disabled}
          className={cn(className, 'pr-9')}
          {...props}
        />
        <button
          type="button"
          onClick={() => {
            if (!isToggleDisabled) {
              setVisible((prev) => !prev);
            }
          }}
          disabled={isToggleDisabled}
          aria-label={toggleLabel}
          aria-pressed={effectiveVisible}
          title={toggleLabel}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-stone-400 hover:text-black dark:hover:text-stone-200 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-stone-400"
        >
          {effectiveVisible ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    );
  },
);

PasswordInput.displayName = 'PasswordInput';

export default PasswordInput;
