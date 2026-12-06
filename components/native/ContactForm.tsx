'use client';

import { useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';

export function ContactForm({ u }: { u: UiStrings }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  return (
    <form
      data-shipsite-contact
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setBusy(true);
        setNote('');
        try {
          const response = await fetch('/api/_site/contact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), path: '/contact/' }),
          });
          if (!response.ok) throw new Error('failed');
          setNote(u.sentMessage);
          form.reset();
        } catch {
          setNote(u.failedMessage);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        {u.replyEmail}
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label>
        {u.contactMessage}
        <textarea name="message" rows={6} required />
      </label>
      <button type="submit" className="primary" disabled={busy} aria-busy={busy}>{busy ? u.sendingMessage : u.sendMessage}</button>
      <p data-shipsite-status role="status" aria-live="polite">{note}</p>
    </form>
  );
}
