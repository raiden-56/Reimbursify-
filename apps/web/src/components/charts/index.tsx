import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { chartPalette, color } from '@/theme/tokens';
import { money, monthShort } from '@/utils/format';

const axis = { fontSize: 11, fill: color.textSecondary };

function ChartTooltip({ active, payload, label, isMonth = true }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; isMonth?: boolean }) {
  if (!active || !payload?.length) return null;
  return (
    <Box sx={{ bgcolor: '#fff', border: `1px solid ${color.border}`, borderRadius: 1.5, px: 1.5, py: 1, boxShadow: '0 8px 24px -12px rgba(0,0,0,0.25)' }}>
      {label && (
        <Typography variant="caption" component="div" sx={{ mb: 0.5, fontWeight: 600, color: color.text }}>
          {isMonth && /^\d{4}-\d{2}$/.test(label) ? `${monthShort(label)} ${label.slice(0, 4)}` : label}
        </Typography>
      )}
      {payload.map((p) => (
        <Stack key={p.name} direction="row" alignItems="center" spacing={1}>
          <Box sx={{ width: 8, height: 8, borderRadius: 0.5, bgcolor: p.color }} />
          <Typography variant="caption" sx={{ color: color.textSecondary }}>
            {p.name}
          </Typography>
          <Typography variant="caption" className="tabular" sx={{ fontWeight: 600, color: color.text, ml: 'auto !important', pl: 2 }}>
            {money(p.value)}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

export interface Series {
  key: string;
  name: string;
  color?: string;
}

/** Monthly trend (area). Data: [{ month: 'YYYY-MM', <series.key>: minor units }] */
export function TrendChart({ data, series, height = 260, kind = 'area' }: { data: Record<string, number | string>[]; series: Series[]; height?: number; kind?: 'area' | 'bar' }) {
  const reduce = useReducedMotion();
  const common = {
    data,
    margin: { top: 8, right: 8, left: 0, bottom: 0 },
  };
  const xAxis = <XAxis dataKey="month" tickFormatter={(v: string) => monthShort(v)} tick={axis} axisLine={false} tickLine={false} />;
  const yAxis = <YAxis tickFormatter={(v: number) => money(v, { compact: true })} tick={axis} axisLine={false} tickLine={false} width={64} />;
  const grid = <CartesianGrid vertical={false} stroke={color.border} strokeDasharray="0" />;
  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer>
        {kind === 'bar' ? (
          <BarChart {...common} barGap={4}>
            {grid}
            {xAxis}
            {yAxis}
            <Tooltip content={<ChartTooltip />} cursor={{ fill: color.primaryTint }} />
            {series.length > 1 && <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
            {series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color ?? chartPalette[i]} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={!reduce} />
            ))}
          </BarChart>
        ) : (
          <AreaChart {...common}>
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color ?? chartPalette[i]} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={s.color ?? chartPalette[i]} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {grid}
            {xAxis}
            {yAxis}
            <Tooltip content={<ChartTooltip />} />
            {series.length > 1 && <Legend iconType="plainline" iconSize={14} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
            {series.map((s, i) => (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color ?? chartPalette[i]} strokeWidth={2} fill={`url(#g-${s.key})`} isAnimationActive={!reduce} dot={false} activeDot={{ r: 4 }} />
            ))}
          </AreaChart>
        )}
      </ResponsiveContainer>
    </Box>
  );
}

/** Donut with a legend list beside it. Values are counts or minor units. */
export function DonutChart({ data, height = 200, valueFormat = 'money', centerLabel }: { data: { name: string; value: number; color?: string }[]; height?: number; valueFormat?: 'money' | 'count'; centerLabel?: string }) {
  const reduce = useReducedMotion();
  const total = data.reduce((s, d) => s + d.value, 0);
  const fmt = (v: number) => (valueFormat === 'money' ? money(v, { compact: v >= 10_000_000 }) : v.toLocaleString('en-IN'));
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
      <Box sx={{ width: height, height, position: 'relative', flexShrink: 0 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={data.length > 1 ? 1.5 : 0} stroke="none" isAnimationActive={!reduce}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={d.color ?? chartPalette[i % chartPalette.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <Stack sx={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <Typography className="tabular" sx={{ fontFamily: 'Manrope Variable, sans-serif', fontWeight: 700, fontSize: '1.125rem' }}>
            {fmt(total)}
          </Typography>
          {centerLabel && <Typography variant="caption">{centerLabel}</Typography>}
        </Stack>
      </Box>
      <Stack spacing={1} sx={{ flex: 1, minWidth: 0, width: '100%' }}>
        {data.map((d, i) => (
          <Stack key={d.name} direction="row" alignItems="center" spacing={1}>
            <Box sx={{ width: 8, height: 8, borderRadius: 0.5, bgcolor: d.color ?? chartPalette[i % chartPalette.length], flexShrink: 0 }} />
            <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
              {d.name}
            </Typography>
            <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
              {fmt(d.value)}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
}

/** Horizontal bars — clean for category breakdowns. */
export function BarList({ data, max: maxProp, format = 'money' }: { data: { name: string; value: number; hint?: string }[]; max?: number; format?: 'money' | 'count' }) {
  const max = maxProp ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <Stack spacing={1.5}>
      {data.map((d, i) => (
        <Box key={d.name}>
          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
            <Typography variant="body2" noWrap sx={{ minWidth: 0, pr: 1 }}>
              {d.name}
              {d.hint && (
                <Typography component="span" variant="caption" sx={{ ml: 1 }}>
                  {d.hint}
                </Typography>
              )}
            </Typography>
            <Typography variant="body2" className="tabular" sx={{ fontWeight: 600 }}>
              {format === 'money' ? money(d.value) : d.value}
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={(d.value / max) * 100} sx={{ height: 6, '& .MuiLinearProgress-bar': { bgcolor: chartPalette[i % chartPalette.length], borderRadius: 4 } }} />
        </Box>
      ))}
    </Stack>
  );
}

/** Budget / limit usage meter. */
export function UsageMeter({ used, limit, label, sub }: { used: number; limit: number | null; label: string; sub?: string }) {
  const pctUsed = limit ? Math.min(100, (used / limit) * 100) : 0;
  const tone = pctUsed >= 100 ? color.error : pctUsed >= 80 ? color.warning : color.primary;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
          {label}
        </Typography>
        <Typography variant="caption" className="tabular">
          {limit ? `${money(Math.max(0, limit - used))} left` : 'No limit'}
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={limit ? pctUsed : 0} sx={{ '& .MuiLinearProgress-bar': { bgcolor: tone, borderRadius: 4 } }} />
      {sub && (
        <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>
          {sub}
        </Typography>
      )}
    </Box>
  );
}
