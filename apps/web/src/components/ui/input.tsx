'use client';

import React from 'react';

const fieldBase =
  'w-full rounded-lg border border-[#E5E8EB] bg-white px-3 py-2 text-[13px] text-[#161B22] placeholder:text-[#8B949E] transition-colors focus:border-[#4F9A66] focus:outline-none disabled:bg-[#F3F5F7] disabled:text-[#8B949E]';

export interface FieldWrapperProps {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}

export function FieldWrapper({ label, hint, error, htmlFor, children }: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={htmlFor} className="text-[12px] font-medium text-[#161B22]">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-[12px] text-[#DC2626]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] text-[#8B949E]">{hint}</p>
      ) : null}
    </div>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, id, className = '', ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <FieldWrapper label={label} hint={hint} error={error} htmlFor={inputId}>
      <input
        id={inputId}
        className={`${fieldBase} h-9 ${error ? 'border-[#DC2626]' : ''} ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Textarea({ label, hint, error, id, className = '', ...props }: TextareaProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <FieldWrapper label={label} hint={hint} error={error} htmlFor={inputId}>
      <textarea
        id={inputId}
        className={`${fieldBase} min-h-[88px] resize-y ${error ? 'border-[#DC2626]' : ''} ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Select({ label, hint, error, id, className = '', children, ...props }: SelectProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <FieldWrapper label={label} hint={hint} error={error} htmlFor={inputId}>
      <select
        id={inputId}
        className={`${fieldBase} h-9 ${error ? 'border-[#DC2626]' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}
