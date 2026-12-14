import React from 'react';
import { Check, X } from 'lucide-react';

export function evaluatePasswordRequirements(pw) {
  return {
    length: pw.length >= 8,
    uppercase: /[A-Z]/.test(pw),
    lowercase: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
}

export default function PasswordRequirements({ password }) {
  const reqs = evaluatePasswordRequirements(password || '');
  const items = [
    { ok: reqs.length, label: '8+ Characters' },
    { ok: reqs.uppercase, label: '1+ Uppercase (A-Z)' },
    { ok: reqs.lowercase, label: '1+ Lowercase (a-z)' },
    { ok: reqs.number, label: '1+ Number (0-9)' },
    { ok: reqs.special, label: '1+ Symbol (!, @, #, $, %, etc.)', full: true },
  ];

  return (
    <div className="p-3 bg-background/50 border border-border/30 rounded-xl space-y-2">
      <span className="text-[9px] uppercase tracking-wider font-extrabold text-mutedMain">
        Password Security Constraints
      </span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
        {items.map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-1.5 font-medium ${item.full ? 'sm:col-span-2' : ''}`}
          >
            {item.ok ? (
              <div className="h-4 w-4 rounded-full bg-accentCyan/10 text-accentCyan flex items-center justify-center flex-shrink-0 animate-scale-up">
                <Check className="h-2.5 w-2.5" />
              </div>
            ) : (
              <div className="h-4 w-4 rounded-full bg-accentRed/10 text-accentRed flex items-center justify-center flex-shrink-0">
                <X className="h-2.5 w-2.5" />
              </div>
            )}
            <span className={item.ok ? 'text-accentCyan' : 'text-mutedMain/80'}>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
