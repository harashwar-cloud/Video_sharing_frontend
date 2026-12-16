import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface PageMetadataOptions {
  title: string;
  description: string;
}

/**
 * Updates document title, meta description, and canonical link per route.
 */
export function usePageMetadata({ title, description }: PageMetadataOptions) {
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = title;

    let metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.name = 'description';
      document.head.appendChild(metaDesc);
    }
    metaDesc.content = description;

    if (typeof window !== 'undefined' && window.location?.origin) {
      let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = `${window.location.origin}${pathname}`;
    }
  }, [title, description, pathname]);
}
