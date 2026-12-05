'use client';

import React from 'react';

const DiscoverSkeleton = () => {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/60 dark:bg-[#14110e]/70 overflow-hidden">
        <div className="lg:col-span-6 min-h-[240px] lg:min-h-[300px] bg-light-200/70 dark:bg-[#221c16]" />
        <div className="lg:col-span-6 p-6 lg:p-8 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="h-5 w-20 rounded-full bg-light-200 dark:bg-[#282119]" />
              <div className="h-5 w-28 rounded-full bg-light-200 dark:bg-[#282119]" />
            </div>
            <div className="h-7 w-full rounded-lg bg-light-200 dark:bg-[#282119]" />
            <div className="h-7 w-4/5 rounded-lg bg-light-200 dark:bg-[#282119]" />
            <div className="h-4 w-full rounded bg-light-200 dark:bg-[#282119] mt-4" />
            <div className="h-4 w-5/6 rounded bg-light-200 dark:bg-[#282119]" />
          </div>
          <div className="flex gap-3 pt-4 border-t border-light-200/50 dark:border-[#28221b]">
            <div className="h-9 w-32 rounded-xl bg-light-200 dark:bg-[#282119]" />
            <div className="h-9 w-36 rounded-xl bg-light-200 dark:bg-[#282119]" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-light-200 dark:border-[#28221b] bg-light-secondary/60 dark:bg-[#14110e]/70 overflow-hidden"
          >
            <div className="aspect-video w-full bg-light-200/70 dark:bg-[#221c16]" />
            <div className="p-4 space-y-3">
              <div className="h-3 w-24 rounded bg-light-200 dark:bg-[#282119]" />
              <div className="h-5 w-full rounded bg-light-200 dark:bg-[#282119]" />
              <div className="h-5 w-3/4 rounded bg-light-200 dark:bg-[#282119]" />
              <div className="h-3 w-full rounded bg-light-200 dark:bg-[#282119]" />
              <div className="pt-3 border-t border-light-200/50 dark:border-[#28221b] flex justify-between">
                <div className="h-7 w-24 rounded-xl bg-light-200 dark:bg-[#282119]" />
                <div className="h-7 w-24 rounded-xl bg-light-200 dark:bg-[#282119]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default DiscoverSkeleton;
