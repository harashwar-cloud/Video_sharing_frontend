const INNER_INPUT_CLASS_MAP: Record<string, string> = {
  'text-center': '[&_input]:!text-center',
  'text-right': '[&_input]:!text-right',
  'text-left': '[&_input]:!text-left',
  'text-lg': '[&_input]:!text-lg',
  'text-xl': '[&_input]:!text-xl',
  'text-2xl': '[&_input]:!text-2xl',
  'font-mono': '[&_input]:!font-mono',
  'font-semibold': '[&_input]:!font-semibold',
  'font-bold': '[&_input]:!font-bold',
  'tabular-nums': '[&_input]:!tabular-nums',
  'tracking-widest': '[&_input]:!tracking-widest',
  'tracking-[0.35em]': '[&_input]:!tracking-[0.35em]',
};

/**
 * Forward input-level typography/alignment utility tokens from wrapper className
 * onto the nested native `<input>` inside Astryx `<TextInput>`.
 */
export function forwardControlInputClasses(rawClassName: string, inputClassName = ''): string {
  const tokens = rawClassName.split(/\s+/).filter(Boolean);
  const forwarded = tokens
    .map(
      (tok) =>
        INNER_INPUT_CLASS_MAP[tok] ||
        (tok.startsWith('[&_input]:') || tok.startsWith('[&>input]:') ? tok : '')
    )
    .filter(Boolean);
  if (inputClassName.trim()) {
    forwarded.push(inputClassName.trim());
  }
  return forwarded.join(' ');
}
