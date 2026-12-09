import { forwardRef, useEffect, useState } from 'react';
import { InputAdornment, TextField, type TextFieldProps } from '@mui/material';
import { fromMinor, toMinor } from '@reimbursify/shared';

const SYMBOL: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED', SGD: 'S$', JPY: '¥', AUD: 'A$' };

/**
 * Amount input that edits rupees but reports integer paise (minor units) to the form.
 * Accepts "1,250.50" style input and formats with Indian grouping on blur.
 */
export const MoneyField = forwardRef<HTMLInputElement, Omit<TextFieldProps, 'value' | 'onChange'> & { value: number | null | undefined; onChange: (minor: number | null) => void; currency?: string }>(
  function MoneyField({ value, onChange, currency = 'INR', ...rest }, ref) {
    const fmt = (minor: number | null | undefined) =>
      minor === null || minor === undefined ? '' : fromMinor(minor, currency).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const [text, setText] = useState(fmt(value));
    const [focused, setFocused] = useState(false);
    useEffect(() => {
      if (!focused) setText(fmt(value));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, focused, currency]);
    return (
      <TextField
        {...rest}
        inputRef={ref}
        value={text}
        inputMode="decimal"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(fmt(value));
        }}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d.,]/g, '');
          setText(raw);
          const n = Number.parseFloat(raw.replace(/,/g, ''));
          onChange(Number.isFinite(n) ? toMinor(n, currency) : null);
        }}
        slotProps={{
          ...rest.slotProps,
          input: { startAdornment: <InputAdornment position="start">{SYMBOL[currency] ?? currency}</InputAdornment>, className: 'tabular', ...((rest.slotProps?.input as object) ?? {}) },
        }}
      />
    );
  },
);
