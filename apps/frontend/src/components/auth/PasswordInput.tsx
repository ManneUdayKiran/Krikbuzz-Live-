import { useId, useState } from 'react';
import { IconButton, InputAdornment, TextField, type TextFieldProps } from '@mui/material';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps extends Omit<TextFieldProps, 'type'> {
  label: string;
  helperText?: string;
}

export function PasswordInput({ label, id, helperText, error, ...rest }: PasswordInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...rest}
      id={inputId}
      label={label}
      type={visible ? 'text' : 'password'}
      error={error}
      helperText={helperText}
      fullWidth
      FormHelperTextProps={{
        id: helperId,
      }}
      slotProps={{
        htmlInput: {
          'aria-describedby': helperText ? helperId : undefined,
        },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                onClick={() => setVisible((prev) => !prev)}
                edge="end"
                size="medium"
                sx={{ color: 'text.secondary' }}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
      sx={{
        '& .MuiOutlinedInput-root': {
          backgroundColor: '#07111F',
          borderRadius: 0.75,
          '& fieldset': {
            borderColor: 'rgba(148, 163, 184, 0.24)',
          },
          '&:hover fieldset': {
            borderColor: 'rgba(56, 189, 248, 0.5)',
          },
          '&.Mui-focused fieldset': {
            borderColor: '#22C55E',
            borderWidth: 2,
          },
        },
      }}
    />
  );
}
