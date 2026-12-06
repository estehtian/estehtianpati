import type { AppLanguage } from '../types';

const SEO_COPY: Record<
  AppLanguage,
  {
    title: string;
    description: string;
    locale: string;
  }
> = {
  id: {
    title: 'Estehtian Studio – Automated TikTok Konten Posting',
    description:
      'Automated TikTok Konten Posting: buat ide, naskah otomatis, jadwal tayang, balas komentar otomatis, dan posting langsung ke TikTok.',
    locale: 'id_ID',
  },
  en: {
    title: 'Estehtian Studio – Automated TikTok Content Posting',
    description:
      'Automate TikTok content posting: generate automated scripts, schedule videos, automate comment replies, and publish directly with Estehtian Studio.',
    locale: 'en_US',
  },
};

function setMetaContent(selector: string, content: string): void {
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el) {
    el.setAttribute('content', content);
  }
}

export function syncDocumentSeo(language: AppLanguage): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const copy = SEO_COPY[language];
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  const ogImageUrl = `${window.location.origin}/og-cover.png`;

  document.documentElement.lang = language;
  document.title = copy.title;

  setMetaContent('meta[name="description"]', copy.description);
  setMetaContent('meta[property="og:title"]', copy.title);
  setMetaContent('meta[property="og:description"]', copy.description);
  setMetaContent('meta[property="og:locale"]', copy.locale);
  setMetaContent('meta[property="og:url"]', canonicalUrl);
  setMetaContent('meta[property="og:image"]', ogImageUrl);
  setMetaContent('meta[name="twitter:title"]', copy.title);
  setMetaContent('meta[name="twitter:description"]', copy.description);
  setMetaContent('meta[name="twitter:image"]', ogImageUrl);

  const canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonicalLink) {
    canonicalLink.setAttribute('href', canonicalUrl);
  }
}
