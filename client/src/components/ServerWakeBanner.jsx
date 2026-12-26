import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { onServerWakeChange } from '../lib/api';

export default function ServerWakeBanner() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    return onServerWakeChange(setWaking);
  }, []);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-accentAmber/10 border-b border-accentAmber/30 text-accentAmber px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
      <span>Starting the server, this can take up to a minute...</span>
    </div>
  );
}
