import {
  ChevronDown,
  Sliders,
  Star,
  Zap,
  Sparkles,
  Presentation,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverButton,
  PopoverPanel,
  Transition,
} from '@headlessui/react';
import { Fragment, useState, useEffect } from 'react';
import { useChat } from '@/lib/hooks/useChat';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import { getEnablePresentonBeta } from '@/lib/config/clientRegistry';

interface OptimizationProps {
  position?: 'top' | 'bottom';
  align?: 'left' | 'right';
}

const Optimization = ({
  position = 'bottom',
  align = 'left',
}: OptimizationProps) => {
  const { optimizationMode, setOptimizationMode } = useChat();
  const { t } = useTranslation();
  const [presentonEnabled, setPresentonEnabled] = useState(false);

  useEffect(() => {
    const checkFlag = () => {
      setPresentonEnabled(getEnablePresentonBeta());
    };
    checkFlag();
    window.addEventListener('client-config-changed', checkFlag);
    return () => {
      window.removeEventListener('client-config-changed', checkFlag);
    };
  }, []);

  const optimizationModes = [
    {
      key: 'speed',
      title: t('optimization.speedTitle'),
      description: t('optimization.speedDesc'),
      icon: <Zap size={16} className="text-[#FF9800]" />,
    },
    {
      key: 'balanced',
      title: t('optimization.balancedTitle'),
      description: t('optimization.balancedDesc'),
      icon: <Sliders size={16} className="text-[#4CAF50]" />,
    },
    {
      key: 'quality',
      title: t('optimization.qualityTitle'),
      description: t('optimization.qualityDesc'),
      icon: (
        <Star
          size={16}
          className="text-[#2196F3] dark:text-[#BBDEFB] fill-[#BBDEFB] dark:fill-[#2196F3]"
        />
      ),
    },
    {
      key: 'deep',
      title: t('optimization.deepTitle') || 'Deep Research',
      description:
        t('optimization.deepDesc') ||
        'Multi-hop autonomous recursive exploration with full whitepaper synthesis.',
      icon: (
        <Sparkles size={16} className="text-purple-500 fill-purple-500/20" />
      ),
    },
    ...(presentonEnabled
      ? [
          {
            key: 'presentation',
            title: t('optimization.presentonTitle') || 'Presentation',
            badge: 'BETA',
            description:
              t('optimization.presentonDesc') ||
              'Researches the topic online and generates an editable slide deck via Presenton MCP.',
            icon: (
              <Presentation
                size={16}
                className="text-amber-500 fill-amber-500/20"
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <Popover className="relative">
      {({ open }) => (
        <>
          <PopoverButton
            type="button"
            className="p-2 text-black/50 dark:text-white/50 rounded-xl hover:bg-light-secondary dark:hover:bg-dark-secondary active:scale-95 transition duration-200 hover:text-black dark:hover:text-white focus:outline-none"
          >
            <div className="flex flex-row items-center space-x-1">
              {
                optimizationModes.find((mode) => mode.key === optimizationMode)
                  ?.icon
              }
              <ChevronDown
                size={16}
                className={cn(
                  open ? 'rotate-180' : 'rotate-0',
                  'transition duration:200',
                )}
              />
            </div>
          </PopoverButton>
          <AnimatePresence>
            {open && (
              <PopoverPanel
                className={cn(
                  'absolute z-[60] w-64 md:w-[250px]',
                  align === 'right' ? 'right-0' : 'left-0',
                  position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
                )}
                static
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.1, ease: 'easeOut' }}
                  className={cn(
                    'flex flex-col space-y-2 bg-light-primary dark:bg-dark-primary border rounded-lg border-light-200 dark:border-dark-200 w-full p-2 max-h-[200px] md:max-h-none overflow-y-auto shadow-xl',
                    position === 'top'
                      ? align === 'right'
                        ? 'origin-bottom-right'
                        : 'origin-bottom-left'
                      : align === 'right'
                        ? 'origin-top-right'
                        : 'origin-top-left',
                  )}
                >
                  {optimizationModes.map((mode, i) => (
                    <PopoverButton
                      onClick={() => setOptimizationMode(mode.key)}
                      key={i}
                      className={cn(
                        'p-2 rounded-lg flex flex-col items-start justify-start text-start space-y-1 duration-200 cursor-pointer transition focus:outline-none',
                        optimizationMode === mode.key
                          ? 'bg-light-secondary dark:bg-dark-secondary'
                          : 'hover:bg-light-secondary dark:hover:bg-dark-secondary',
                      )}
                    >
                      <div className="flex flex-row justify-between w-full text-black dark:text-white">
                        <div className="flex flex-row space-x-1.5 items-center">
                          {mode.icon}
                          <p className="text-xs font-medium">{mode.title}</p>
                          {mode.badge && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-amber-500/20 text-amber-600 dark:text-amber-400">
                              {mode.badge}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-black/70 dark:text-white/70 text-xs">
                        {mode.description}
                      </p>
                    </PopoverButton>
                  ))}
                </motion.div>
              </PopoverPanel>
            )}
          </AnimatePresence>
        </>
      )}
    </Popover>
  );
};

export default Optimization;
