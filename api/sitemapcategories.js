import { createClient } from '@supabase/supabase-js';

const SITE_URL = 'https://www.suctech.store';

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function categoryUrl(slug) {
  return `${SITE_URL}/category/?category=${encodeURIComponent(slug)}`;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('[sitemap-categories] Missing Supabase env');
    return res.status(500).send('Sitemap configuration error');
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Real table: categories(id, name, slug, parent_id, slug_path, name_path, ...)
    const { data: categories, error } = await supabase
      .from('categories')
      .select('id, name, slug, parent_id, slug_path, created_at')
      .eq('is_active', true);

    if (error) throw new Error(`categories query failed: ${error.message}`);

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ];

    // Static pages (home + about + contact)
    const STATIC_PAGES = [
      { path: '/', changefreq: 'daily', priority: '1.0' },
      { path: '/AboutUs/', changefreq: 'monthly', priority: '0.5' },
      { path: '/contactus/', changefreq: 'monthly', priority: '0.5' },
    ];
    for (const p of STATIC_PAGES) {
      lines.push('  <url>');
      lines.push(`    <loc>${escapeXml(SITE_URL + p.path)}</loc>`);
      lines.push(`    <changefreq>${p.changefreq}</changefreq>`);
      lines.push(`    <priority>${p.priority}</priority>`);
      lines.push('  </url>');
    }

    // Category pages — one per category using its slug
    const seen = new Set();
    for (const c of categories || []) {
      const slug = String(c.slug || '').trim().toLowerCase();
      if (!slug) continue;

      const loc = categoryUrl(slug);
      if (seen.has(loc)) continue;
      seen.add(loc);

      const lastmod = validDate(c.created_at);

      lines.push('  <url>');
      lines.push(`    <loc>${escapeXml(loc)}</loc>`);
      if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
      lines.push('    <changefreq>weekly</changefreq>');
      lines.push('    <priority>0.7</priority>');
      lines.push('  </url>');
    }

    lines.push('</urlset>');
    const xml = lines.join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Sitemap-Category-Count', String(seen.size));

    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(xml);

  } catch (error) {
    console.error('[sitemap-categories] failed:', error);
    return res.status(500).send('Unable to generate category sitemap');
  }
}