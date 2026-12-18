import { useEffect } from 'react';

export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · QA-Gym` : 'QA-Gym Mobile';
  }, [title]);
}
