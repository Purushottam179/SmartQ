import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div
    aria-hidden="true"
    className={`skeleton-shimmer rounded-lg ${className}`}
  />
);

export const ChartSkeleton: React.FC<{ heightClass?: string }> = ({
  heightClass = 'h-[260px]',
}) => (
  <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
    <div className="mb-4 flex items-center justify-between gap-4">
      <div className="space-y-2">
        <SkeletonBlock className="h-4 w-48" />
        <SkeletonBlock className="h-3 w-64" />
      </div>
      <SkeletonBlock className="h-7 w-24 rounded-xl" />
    </div>
    <SkeletonBlock className={`w-full rounded-xl ${heightClass}`} />
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card">
    <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
      <SkeletonBlock className="h-4 w-56" />
    </div>
    <div className="divide-y divide-slate-100 p-4 space-y-3">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 pt-2 first:pt-0">
          <div className="flex items-center gap-3">
            <SkeletonBlock className="h-8 w-8 rounded-full" />
            <div className="space-y-1.5">
              <SkeletonBlock className="h-3.5 w-32" />
              <SkeletonBlock className="h-2.5 w-24" />
            </div>
          </div>
          <SkeletonBlock className="hidden h-5 w-20 rounded-full sm:block" />
          <SkeletonBlock className="h-7 w-24 rounded-lg" />
        </div>
      ))}
    </div>
  </div>
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6 animate-fade-in-up" aria-busy="true" aria-label="Loading dashboard">
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
      <div className="flex items-center justify-between gap-4">
        <SkeletonBlock className="h-6 w-64" />
        <div className="flex gap-2">
          <SkeletonBlock className="h-8 w-28 rounded-xl" />
          <SkeletonBlock className="h-8 w-24 rounded-xl" />
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-3"
        >
          <div className="flex items-start justify-between">
            <div className="space-y-2.5">
              <SkeletonBlock className="h-3 w-32" />
              <SkeletonBlock className="h-8 w-24" />
            </div>
            <SkeletonBlock className="h-10 w-10 rounded-xl" />
          </div>
          <SkeletonBlock className="h-3 w-44" />
        </div>
      ))}
    </div>

    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <ChartSkeleton />
      </div>
      <div className="xl:col-span-5">
        <ChartSkeleton />
      </div>
    </div>
  </div>
);

export const TrackingHeroSkeleton: React.FC = () => (
  <div
    className="grid grid-cols-1 gap-6 xl:grid-cols-12 animate-fade-in-up"
    aria-busy="true"
    aria-label="Loading token status"
  >
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card xl:col-span-7 space-y-5">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <SkeletonBlock className="h-3 w-36" />
          <SkeletonBlock className="h-12 w-40" />
          <SkeletonBlock className="h-4 w-56" />
        </div>
        <SkeletonBlock className="h-7 w-24 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <SkeletonBlock key={idx} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
      <SkeletonBlock className="h-20 w-full rounded-2xl" />
    </div>
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card xl:col-span-5 space-y-3">
      <SkeletonBlock className="h-5 w-44" />
      <SkeletonBlock className="h-20 w-full rounded-xl" />
      <SkeletonBlock className="h-20 w-full rounded-xl" />
      <SkeletonBlock className="h-20 w-full rounded-xl" />
    </div>
  </div>
);
