'use client';

import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#4F9A66] text-white border border-[#4F9A66] hover:bg-[#3D8252] active:bg-[#2D6A43]',
  secondary:
    'bg-white text-[#161B22] border border-[#E5E8EB] hover:bg-[#F3F5F7] active:bg-[#ECEFF3]',
  subtle:
    'bg-[#F3F5F7] text-[#161B22] border border-transparent hover:bg-[#ECEFF3]',
  ghost:
    'bg-transparent text-[#57606A] border border-transparent hover:bg-[#F3F5F7] hover:text-[#161B22]',
  danger:
    'bg-[#DC2626] text-white border border-[#DC2626] hover:bg-[#B91C1C]',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[12px] rounded-xl gap-1.5',
  md: 'h-9 px-3.5 text-[13px] rounded-xl gap-2',
  lg: 'h-11 px-6 text-[14px] rounded-2xl gap-2',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <span
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </button>
  );
}
