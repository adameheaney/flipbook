export const buttonVariants = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600',
  secondary: 'bg-[var(--surface-muted)] text-ink hover:bg-brand-50',
  danger: 'bg-[#d4343f] text-white hover:opacity-90',
} as const;

export const buttonSizes = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-base' } as const;
