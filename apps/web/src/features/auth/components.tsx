import { forwardRef, useState, type ReactNode } from 'react';
import { Alert, Box, IconButton, InputAdornment, Link, Stack, TextField, Typography, type TextFieldProps } from '@mui/material';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { color } from '@/theme/tokens';

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <Box sx={{ mb: 3.5 }}>
      <Typography variant="h3" component="h1">
        {title}
      </Typography>
      {subtitle && (
        <Typography color="text.secondary" sx={{ mt: 0.75 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}

export const PasswordField = forwardRef<HTMLInputElement, TextFieldProps>(function PasswordField(props, ref) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      {...props}
      inputRef={ref}
      type={show ? 'text' : 'password'}
      slotProps={{
        ...props.slotProps,
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton size="small" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} edge="end">
                {show ? <VisibilityOffOutlined fontSize="small" /> : <VisibilityOutlined fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
});

export function PasswordHints({ value }: { value: string }) {
  const rules = [
    { ok: value.length >= 10, label: 'At least 10 characters' },
    { ok: /[A-Za-z]/.test(value), label: 'A letter' },
    { ok: /\d/.test(value), label: 'A number' },
  ];
  return (
    <Stack direction="row" spacing={1.5} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
      {rules.map((r) => (
        <Stack key={r.label} direction="row" spacing={0.5} alignItems="center">
          <CheckRounded sx={{ fontSize: 14, color: r.ok ? color.success : color.textMuted }} />
          <Typography variant="caption" sx={{ color: r.ok ? color.success : color.textSecondary }}>
            {r.label}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}

/** Shown only when the API returns a development link (emails are logged, not sent, outside production). */
export function DevLinkAlert({ href, label }: { href: string; label: string }) {
  const path = (() => {
    try {
      const u = new URL(href);
      return u.pathname + u.search;
    } catch {
      return href;
    }
  })();
  return (
    <Alert severity="info" sx={{ mt: 2 }}>
      <Typography variant="subtitle2">Development mode: emails are logged, not sent</Typography>
      <Link href={path} variant="body2" sx={{ wordBreak: 'break-all' }}>
        {label}
      </Link>
    </Alert>
  );
}
