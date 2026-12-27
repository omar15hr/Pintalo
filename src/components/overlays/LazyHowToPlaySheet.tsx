import { Suspense, lazy } from 'react';

const HowToPlaySheet = lazy(() =>
  import('./HowToPlaySheet').then((mod) => ({ default: mod.HowToPlaySheet })),
);

interface LazyHowToPlaySheetProps {
  open: boolean;
  onClose: () => void;
}

export function LazyHowToPlaySheet({ open, onClose }: LazyHowToPlaySheetProps) {
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <HowToPlaySheet open onClose={onClose} />
    </Suspense>
  );
}
