'use client';

import React from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, LayoutGrid } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { HomeWidgetType } from '@/lib/widgets/homeWidgets';
import HomeWidgetsConfigurator from './HomeWidgetsConfigurator';

interface HomeWidgetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFocusWidget?: HomeWidgetType | null;
}

const HomeWidgetsModal: React.FC<HomeWidgetsModalProps> = ({
  isOpen,
  onClose,
  initialFocusWidget = null,
}) => {
  const { t } = useTranslation();

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          static
          open={isOpen}
          onClose={onClose}
          className="relative z-[60]"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 flex w-screen items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          >
            <DialogPanel className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-light-200 dark:border-dark-300 bg-light-primary dark:bg-dark-100 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-light-200 dark:border-dark-300">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-light-200/70 dark:bg-dark-200 text-bronze-500">
                    <LayoutGrid size={16} />
                  </div>
                  <div>
                    <DialogTitle className="text-sm font-semibold text-black dark:text-white">
                      {t('widgets.managerTitle') || 'Home Screen Widgets'}
                    </DialogTitle>
                    <p className="text-xs text-black/55 dark:text-white/55">
                      {t('widgets.managerDesc') ||
                        'Enable, reorder, switch visual variants, and customize each widget.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-black/50 dark:text-white/50 hover:bg-light-200/70 dark:hover:bg-dark-200 transition"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5">
                <HomeWidgetsConfigurator
                  initialFocusWidget={initialFocusWidget}
                  compactHeader
                />
              </div>

              <div className="flex justify-end px-5 py-3 border-t border-light-200 dark:border-dark-300 bg-light-secondary/40 dark:bg-dark-primary/40">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-lg bg-bronze-500 text-white text-xs font-medium hover:opacity-90 transition"
                >
                  {t('common.close') || 'Close'}
                </button>
              </div>
            </DialogPanel>
          </motion.div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

export default HomeWidgetsModal;
