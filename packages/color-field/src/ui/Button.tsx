/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "icon" | "inverse";
export type ButtonSize = "xs" | "sm" | "md";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "size"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isActive?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--primary-fill)] text-[var(--bg)] hover:bg-[var(--primary-fill-hover)] active:scale-[0.98] shadow-xs",
  secondary:
    "bg-zinc-100 text-zinc-800 hover:bg-zinc-200 active:scale-[0.98] border border-zinc-200/80",
  ghost:
    "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 active:scale-[0.98]",
  danger:
    "text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 active:scale-[0.98]",
  icon:
    "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:scale-95",
  // White fill for a call to action on a dark surface (the crop bar's «Hecho»). Amber is never a fill.
  inverse:
    "bg-white text-zinc-900 hover:bg-zinc-100 active:scale-[0.98] shadow-xs"
};

const activeStyles: Record<ButtonVariant, string> = {
  primary: "ring-2 ring-[var(--primary)] ring-offset-1",
  secondary: "bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)] font-semibold",
  ghost: "bg-[var(--primary-soft)] text-[var(--primary)] font-semibold",
  danger: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-semibold",
  icon: "bg-[var(--primary-soft)] text-[var(--primary)]",
  inverse: "ring-2 ring-white ring-offset-1"
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    type = "button",
    variant = "secondary",
    size = "sm",
    isActive = false,
    disabled = false,
    icon,
    children,
    className = "",
    ...props
  },
  ref
) {
  const isIconButton = variant === "icon" && !children;

  const sizeClasses = isIconButton
    ? size === "xs"
      ? "w-6 h-6 min-w-[24px] min-h-[24px] p-0"
      : size === "sm"
      ? "w-7 h-7 min-w-[28px] min-h-[28px] p-0"
      : "w-8 h-8 min-w-[32px] min-h-[32px] p-0"
    // El `min-w` es tan obligatorio como el `min-h`. WCAG 2.2 SC 2.5.8 pide 24
    // px en LAS DOS dimensiones, y un boton de texto corto no llega solo: la
    // cursiva del inspector -una "I" con `px-1.5`- medía 21 px de ancho con sus
    // 28 de alto, y pasaba desapercibida porque el alto sí cumplía. Las
    // variantes de icono ya lo llevaban; a las de texto se les olvidó.
    : size === "xs"
    ? "h-6 min-h-[24px] min-w-[24px] px-1.5 text-micro gap-1"
    : size === "sm"
    ? "h-7 min-h-[28px] min-w-[28px] px-2 text-micro gap-1.5"
    : "h-8 min-h-[32px] min-w-[32px] px-3 text-body-sm gap-2";

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center font-medium rounded-control select-none cursor-pointer transition-all duration-150 btn-spring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none ${sizeClasses} ${variantStyles[variant]} ${
        isActive ? activeStyles[variant] : ""
      } ${className}`}
      {...props}
    >
      {icon && <span className="inline-flex items-center justify-center shrink-0">{icon}</span>}
      {children}
    </button>
  );
});
