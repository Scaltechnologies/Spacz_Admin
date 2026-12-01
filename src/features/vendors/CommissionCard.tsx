import { useEffect, useState } from 'react';
import { Percent } from 'lucide-react';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Skeleton } from '@/components/ui/primitives';
import { useCommission, useSetCommission, type CommissionTarget } from './tools-api';

/**
 * Commission percentage for a vendor or a study hall. Bookings use the hall's value, else the vendor's,
 * else the platform default; the wallet and revenue figures follow the same rule.
 */
export function CommissionCard({ target }: { target: CommissionTarget }) {
  const { data, isLoading, error, refetch } = useCommission(target);
  const save = useSetCommission(target);
  const [value, setValue] = useState('');
  useEffect(() => {
    if (data) setValue(data.configured == null ? '' : String(data.configured));
  }, [data]);

  const parsed = value.trim() === '' ? null : Number(value);
  const invalid = parsed !== null && (Number.isNaN(parsed) || parsed < 0 || parsed > 100 || !/^\d{1,3}(\.\d{1,2})?$/.test(value.trim()));
  const unchanged = data && (parsed ?? null) === (data.configured ?? null);
  const fallback = target.kind === 'hall'
    ? data?.vendorConfigured != null ? `vendor’s ${data.vendorConfigured}%` : `platform default ${data?.platformDefault}%`
    : `platform default ${data?.platformDefault}%`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Percent className="size-4 text-muted-foreground" /> Commission
        </CardTitle>
        <CardDescription>
          {target.kind === 'hall' ? 'SPACZ commission on this hall’s seat revenue.' : 'SPACZ commission on this vendor’s seat revenue (a hall’s own value wins).'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!invalid && !unchanged) save.mutate(parsed);
            }}
          >
            <div className="text-sm">
              In use: <span className="font-semibold tabular">{data!.effective}%</span>
              {data!.configured == null && <span className="text-muted-foreground"> ({fallback})</span>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`commission-${target.kind}-${target.id}`}>Commission percentage</Label>
              <div className="flex gap-2">
                <Input
                  id={`commission-${target.kind}-${target.id}`}
                  inputMode="decimal"
                  placeholder={`Not set: ${fallback}`}
                  value={value}
                  aria-invalid={invalid}
                  onChange={(e) => setValue(e.target.value)}
                />
                <Button type="submit" loading={save.isPending} disabled={invalid || !!unchanged}>
                  Save
                </Button>
              </div>
              <p className={invalid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                {invalid ? 'Enter a percentage from 0 to 100 (up to 2 decimals).' : 'Leave empty to use the default. Applies to new payments.'}
              </p>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
