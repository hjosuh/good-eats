import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { globePage } from '@/components/wrapped/globePage';
import type { StoryGlobeHandle, StoryGlobeProps } from './StoryGlobe.types';

/** The story's globe on the web: the same page the phones show, in a frame. */
export const StoryGlobe = forwardRef<StoryGlobeHandle, StoryGlobeProps>(function StoryGlobe({ config, onEvent }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [html] = useState(() => globePage(config));
  const latest = useRef(onEvent);
  latest.current = onEvent;
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow || typeof e.data !== 'string') return;
      latest.current(JSON.parse(e.data));
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  useImperativeHandle(
    ref,
    () => ({ tell: (command) => frame.current?.contentWindow?.postMessage(JSON.stringify(command), '*') }),
    []
  );
  return (
    <iframe
      ref={frame}
      title="globe"
      srcDoc={html}
      sandbox="allow-scripts"
      tabIndex={-1}
      aria-hidden
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, pointerEvents: 'none' }}
    />
  );
});
