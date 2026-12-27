import { canApplyLooks } from '../../engine/effects/lookPass.ts';

export function LooksWarning() {
  if (canApplyLooks()) return null;
  return (
    <p role="alert" className="rounded-md bg-raised px-3 py-2.5 text-sm text-danger">
      This browser cannot draw filters and effects, because its graphics support (WebGL) is off. Turn on hardware acceleration in the browser's settings, or try another browser.
    </p>
  );
}
