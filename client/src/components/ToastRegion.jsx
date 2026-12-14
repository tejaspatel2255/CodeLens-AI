import React from 'react';
import { Check, AlertTriangle, X } from 'lucide-react';

export default function ToastRegion({ toasts = [], onDismiss }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const isError = toast.type === 'error';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-2xl text-xs font-semibold flex items-center gap-2.5 backdrop-blur-md ${
              isError
                ? 'bg-surface/95 border-accentRed/40 text-accentRed'
                : 'bg-surface/95 border-accentCyan/40 text-accentCyan'
            }`}
          >
            {isError ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <Check className="h-4 w-4 shrink-0" />
            )}
            <span className="flex-1 text-textMain">{toast.message}</span>
            {onDismiss && (
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="p-0.5 text-mutedMain hover:text-textMain cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
