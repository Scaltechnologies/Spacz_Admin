import { Input } from '@/components/ui/input';
import { Label, NativeSelect } from '@/components/ui/primitives';
import { addDaysISO, datePreset, todayIST } from '@/lib/format';
import type { Range } from './api';

export type RangePreset = '7d' | '30d' | '90d' | 'month' | 'custom';

export function presetRange(preset: RangePreset, custom?: Range): Range {
  const today = todayIST();
  switch (preset) {
    case '7d':
      return { from: addDaysISO(today, -6), to: today };
    case '30d':
      return { from: addDaysISO(today, -29), to: today };
    case '90d':
      return { from: addDaysISO(today, -89), to: today };
    case 'month':
      return datePreset('month');
    default:
      return custom ?? { from: addDaysISO(today, -29), to: today };
  }
}

/** Date range for Insights (IST days, at most a year — the backend limit). */
export function RangePicker({
  preset,
  custom,
  onChange,
}: {
  preset: RangePreset;
  custom: Range;
  onChange: (preset: RangePreset, custom: Range) => void;
}) {
  const invalid = preset === 'custom' && custom.to < custom.from;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="range-preset">Period</Label>
        <NativeSelect id="range-preset" value={preset} onChange={(e) => onChange(e.target.value as RangePreset, custom)}>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="month">This month</option>
          <option value="custom">Custom…</option>
        </NativeSelect>
      </div>
      {preset === 'custom' && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="range-from">From</Label>
            <Input id="range-from" type="date" value={custom.from} max={todayIST()} onChange={(e) => onChange('custom', { ...custom, from: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="range-to">To</Label>
            <Input id="range-to" type="date" value={custom.to} max={todayIST()} aria-invalid={invalid} onChange={(e) => onChange('custom', { ...custom, to: e.target.value })} />
          </div>
          {invalid && <p className="pb-2 text-xs text-destructive">“To” must be on or after “From”.</p>}
        </>
      )}
    </div>
  );
}
