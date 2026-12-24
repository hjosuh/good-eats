import { createElement, useEffect, useRef, useState } from 'react';
import type { CutoutEngineProps } from '@/components/CutoutEngine.types';
import { cutoutPage, readCutoutReply } from '@/lib/cutoutPage';

/** Web: the same page in a hidden frame. */
export function CutoutEngine({ job, onReply }: CutoutEngineProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const reply = useRef(onReply);
  reply.current = onReply;

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const message = readCutoutReply(event.data);
      if (message?.type === 'ready') setReady(true);
      if (message) reply.current(message);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  useEffect(() => {
    if (ready && job) frame.current?.contentWindow?.postMessage({ cut: job }, '*');
  }, [ready, job]);

  return createElement('iframe', {
    ref: frame,
    srcDoc: cutoutPage(),
    title: 'photo cutout',
    'aria-hidden': true,
    tabIndex: -1,
    style: { position: 'absolute', width: 1, height: 1, opacity: 0, border: 0, pointerEvents: 'none' },
  });
}
