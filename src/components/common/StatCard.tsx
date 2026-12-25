import React from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  iconBgColor?: string;
  trend?: {
    label: string;
    positive?: boolean;
  };
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  iconBgColor = 'bg-indigo-50 text-indigo-600',
  trend,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={`min-w-0 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between ${
        onClick ? 'cursor-pointer hover:border-indigo-300' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 uppercase leading-snug min-w-0">
          {title}
        </span>
        <div className={`p-2 sm:p-2.5 rounded-xl ${iconBgColor} shrink-0`}>{icon}</div>
      </div>

      <div className="mt-3 min-w-0">
        <h4 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight break-words">
          {value}
        </h4>
        {subtitle && <p className="text-[11px] sm:text-xs text-slate-500 mt-1 break-words">{subtitle}</p>}
      </div>

      {trend && (
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center text-xs">
          <span className={`font-semibold mr-1.5 ${trend.positive ? 'text-emerald-600' : 'text-rose-600'}`}>
            {trend.positive ? '↑' : '↓'}
          </span>
          <span className="text-slate-500">{trend.label}</span>
        </div>
      )}
    </div>
  );
};
