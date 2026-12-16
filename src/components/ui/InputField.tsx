import React, { useId } from 'react';
import { TextInput, type TextInputType } from '@astryxdesign/core/TextInput';

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
  hideLabel?: boolean;
  hasClear?: boolean;
}

const SUPPORTED_TEXT_INPUT_TYPES = new Set<TextInputType>([
  'text',
  'password',
  'email',
  'search',
  'tel',
  'url',
]);

export const InputField: React.FC<InputFieldProps> = ({
  label,
  helperText,
  error,
  leadingIcon,
  hideLabel = false,
  hasClear = false,
  id,
  className = '',
  type = 'text',
  value,
  onChange,
  onKeyDown,
  disabled = false,
  readOnly = false,
  required = false,
  autoFocus = false,
  name,
  placeholder,
  autoComplete,
  inputMode,
  maxLength,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-labelledby': ariaLabelledBy,
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;

  const resolvedType: TextInputType = SUPPORTED_TEXT_INPUT_TYPES.has(type as TextInputType)
    ? (type as TextInputType)
    : 'text';
  const resolvedInputMode =
    inputMode ?? (type === 'number' ? 'numeric' : undefined);
  const stringValue = value === undefined || value === null ? '' : String(value);

  const handleChange = (nextValue: string, event: React.ChangeEvent<HTMLInputElement>) => {
    if (!onChange) return;
    if (typeof maxLength === 'number' && maxLength > 0 && nextValue.length > maxLength) {
      event.target.value = nextValue.slice(0, maxLength);
    }
    onChange(event);
  };

  return (
    <TextInput
      id={inputId}
      type={resolvedType}
      label={label}
      isLabelHidden={hideLabel}
      description={!error ? helperText : undefined}
      status={error ? { type: 'error', message: error } : undefined}
      startIcon={leadingIcon}
      value={stringValue}
      onChange={handleChange}
      onKeyDown={onKeyDown}
      isDisabled={disabled}
      isReadOnly={readOnly}
      isRequired={required}
      hasAutoFocus={autoFocus}
      hasClear={hasClear}
      htmlName={name}
      placeholder={placeholder}
      autoComplete={autoComplete}
      inputMode={resolvedInputMode}
      width="100%"
      size="lg"
      containerClassName="w-full"
      controlClassName={`min-h-[44px] rounded-xl ${className}`}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-labelledby={ariaLabelledBy}
    />
  );
};
