import { createElement, useEffect, useRef, useState } from 'react';
import type { CutoutEngineProps } from '@/components/CutoutEngine.types';
import { cutoutPage, POP_RATIO, readCutoutReply } from '@/lib/cutoutPage';

/** Web: the same page in a hidden frame. */
export function CutoutEngine({ job, live, width, shots, onReply }: CutoutEngineProps) {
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

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ live }, '*');
  }, [ready, live]);

  const taken = useRef(shots);
  useEffect(() => {
    if (shots === taken.current) return;
    taken.current = shots;
    frame.current?.contentWindow?.postMessage({ snap: true }, '*');
  }, [shots]);

  return createElement('iframe', {
    ref: frame,
    srcDoc: cutoutPage(),
    title: 'photo cutout',
    'aria-hidden': true,
    tabIndex: -1,
    allow: 'camera',
    style: live
      ? { width, height: width * POP_RATIO, border: 0, pointerEvents: 'none' }
      : { position: 'absolute', width: 1, height: 1, opacity: 0, border: 0, pointerEvents: 'none' },
  });
}
