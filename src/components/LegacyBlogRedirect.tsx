import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import NotFound from '@/pages/NotFound';

const LEGACY_SLUG_MAP: Record<string, string> = {
  'django-get-current-user-globally': 'django-get-current-user-globally-in-the-project',
  'django-admin-list-display-links': 'django-model-admin-get_list_display_links',
  'django-imagefield-show-image-admin': 'django-imagefield-show-image',
};

interface BlogIndexEntry {
  slug: string;
  status?: string;
}

/**
 * Redirects legacy root-level blog URLs (e.g. `/:slug` from older permalinks)
 * to `/blog/:slug` when the slug matches a known redirect or published post.
 * Falls back to the 404 page for unknown paths.
 */
export function LegacyBlogRedirect() {
  const { slug } = useParams<{ slug: string }>();
  const normalizedSlug = slug?.replace(/\/+$/, '') ?? '';
  const mappedSlug = LEGACY_SLUG_MAP[normalizedSlug];

  const [resolvedSlug, setResolvedSlug] = useState<string | null>(mappedSlug ?? null);
  const [checked, setChecked] = useState<boolean>(Boolean(mappedSlug) || !normalizedSlug);

  useEffect(() => {
    if (!normalizedSlug) {
      setResolvedSlug(null);
      setChecked(true);
      return;
    }

    if (mappedSlug) {
      setResolvedSlug(mappedSlug);
      setChecked(true);
      return;
    }

    let cancelled = false;
    setResolvedSlug(null);
    setChecked(false);

    fetch('/blog-index.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((posts: BlogIndexEntry[]) => {
        if (cancelled) return;
        const match = posts.find(
          (post) => post.slug === normalizedSlug && post.status !== 'draft'
        );
        setResolvedSlug(match ? match.slug : null);
        setChecked(true);
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSlug(null);
          setChecked(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedSlug, mappedSlug]);

  if (!checked) return null;
  if (resolvedSlug) return <Navigate to={`/blog/${resolvedSlug}`} replace />;
  return <NotFound />;
}
