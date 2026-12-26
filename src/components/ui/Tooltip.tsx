import { useEffect, useState } from 'react';

interface Tip { text: string; x: number; y: number; above: boolean }

/** One tooltip for the whole app, shown for any element with a data-tip attribute. */
export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer = 0;
    const hide = () => { clearTimeout(timer); setTip(null); };
    const show = (target: EventTarget | null, delay: number) => {
      hide();
      const element = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
      if (!element) return;
      timer = window.setTimeout(() => {
        if (!element.isConnected) return;
        const box = element.getBoundingClientRect();
        const above = box.bottom + 40 > innerHeight;
        const x = Math.min(innerWidth - 90, Math.max(90, box.left + box.width / 2));
        setTip({ text: element.dataset.tip ?? '', x, y: above ? box.top - 6 : box.bottom + 6, above });
      }, delay);
    };
    const onOver = (event: PointerEvent) => event.pointerType === 'mouse' && show(event.target, 400);
    const onFocus = (event: FocusEvent) => event.target instanceof Element && event.target.matches(':focus-visible') && show(event.target, 0);
    // Touch has no hover, so tapping an unavailable control explains it.
    const onClick = (event: MouseEvent) => {
      const off = event.target instanceof Element && event.target.closest('[aria-disabled="true"][data-tip]');
      if (off) { show(off, 0); setTimeout(hide, 2500); } else hide();
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('click', onClick);
    return () => {
      hide();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('click', onClick);
    };
  }, []);

  if (!tip) return null;
  return (
    <div role="tooltip" style={{ left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.above ? '-100%' : '0'})` }} className="pointer-events-none fixed z-50 max-w-56 rounded-md bg-ink px-2 py-1 text-center text-xs text-stage">
      {tip.text}
    </div>
  );
}
