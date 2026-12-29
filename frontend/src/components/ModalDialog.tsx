import React, { useEffect, useRef } from 'react';

interface ModalDialogProps {
  ariaLabel: string;
  onClose: () => void;
  disabled?: boolean;
  maxWidthClass?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Accessible institutional dialog shell with Escape-key dismissal,
 * backdrop click handling, initial focus on mount only, and focus restoration.
 */
export function ModalDialog({
  ariaLabel,
  onClose,
  disabled = false,
  maxWidthClass = 'max-w-md',
  className = '',
  children,
}: ModalDialogProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);

  onCloseRef.current = onClose;
  disabledRef.current = disabled;

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    if (container) {
      const preferredField = container.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'
      );
      const fallbackFocusable = container.querySelector<HTMLElement>(
        'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (preferredField ?? fallbackFocusable ?? container).focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabledRef.current) {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && container) {
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !disabledRef.current) {
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} max-h-[92dvh] rounded-t-2xl sm:rounded-xl border border-b-0 sm:border-b border-(--km-border-strong) bg-(--km-surface) pb-[env(safe-area-inset-bottom)] sm:pb-0 shadow-xl focus:outline-none ${className}`}
      >
        <div
          aria-hidden="true"
          className="sm:hidden mx-auto mt-2.5 mb-0.5 h-1 w-10 rounded-full bg-(--km-border-strong)"
        />
        {children}
      </div>
    </div>
  );
}
