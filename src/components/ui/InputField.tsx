import React, { useId } from 'react';
import { TextInput, type TextInputType } from '@astryxdesign/core/TextInput';
import { forwardControlInputClasses } from '../../utils/uiHelpers.ts';

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
  hideLabel?: boolean;
  hasClear?: boolean;
  inputClassName?: string;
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
  inputClassName = '',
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
  minLength,
  maxLength,
  pattern,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-labelledby': ariaLabelledBy,
  ...rest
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

  // Strip wrapper styling props before spreading onto Astryx TextInput so useFieldInputStyling stays warning-free;
  // pass native constraint attributes (minLength/maxLength/pattern) through fieldProps to the underlying <input>.
  const { style: _ignoredStyle, defaultValue: _ignoredDefaultValue, ...restAttrs } = rest;
  const nativeInputProps: Record<string, unknown> = {
    ...restAttrs,
    ...(minLength !== undefined ? { minLength } : {}),
    ...(maxLength !== undefined ? { maxLength } : {}),
    ...(pattern !== undefined ? { pattern } : {}),
  };
  const innerInputClasses = forwardControlInputClasses(className, inputClassName);

  return (
    <TextInput
      {...nativeInputProps}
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
      controlClassName={`min-h-[44px] rounded-xl ${className} ${innerInputClasses}`.trim()}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-labelledby={ariaLabelledBy}
    />
  );
};
