import { useEffect, useState } from 'react';

// iPhones leave a bottom sheet hidden behind the keyboard. This reports how far the keyboard covers the page and how much
// room is left, so a sheet can sit just above it: spread `style` onto the full-screen wrapper and `sheetMax` onto the sheet.
export function useKeyboardLift() {
  const [kb, setKb] = useState({ bottom: 0, height: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const update = () => {
      const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKb(covered > 80 ? { bottom: covered, height: Math.round(vv.height) } : { bottom: 0, height: 0 });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, []);
  return {
    style: kb.bottom ? { bottom: kb.bottom } : undefined,
    sheetMax: kb.bottom ? { maxHeight: `${Math.round(kb.height * 0.94)}px` } : undefined,
  };
}
