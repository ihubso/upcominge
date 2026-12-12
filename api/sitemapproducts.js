import { createClient } from '@supabase/supabase-js';

const SITE_URL = 'https://www.suctech.store';
const PAGE_SIZE = 1000;
const MAX_PRODUCTS = 50000;

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function productUrl(id) {
  return `${SITE_URL}/item/?product=${encodeURIComponent(id)}`;
}

function parseImages(product) {
  const urls = new Set();
  if (product.image) urls.add(product.image);
  if (product.image_url) urls.add(product.image_url);

  if (Array.isArray(product.images)) {
    for (const img of product.images) if (img) urls.add(img);
  } else if (typeof product.images === 'string') {
    try {
      const parsed = JSON.parse(product.images);
      if (Array.isArray(parsed)) {
        for (const img of parsed) if (img) urls.add(img);
      }
    } catch (_) {
      // ignore bad JSON
    }
  }

  return [...urls].filter((u) => /^https?:\/\//i.test(u));
}

function cleanText(value, max = 200) {
  if (!value) return '';
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

// --------------------------------------------------
// FETCH
// --------------------------------------------------

async function fetchAllProducts(supabase) {
  const all = [];
  for (let from = 0; from < MAX_PRODUCTS; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from('products')
      .select(
        'id, name, description, brand, category, stock, price, ' +
        'image, images, image_url, created_at, updated_at, slug'
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new Error(`products query failed: ${error.message}`);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  if (all.length >= MAX_PRODUCTS) {
    throw new Error(`Product limit ${MAX_PRODUCTS} reached. Use a sitemap index.`);
  }
  return all;
}

// --------------------------------------------------
// HANDLER
// --------------------------------------------------

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('[sitemap-products] Missing Supabase env');
    return res.status(500).send('Sitemap configuration error');
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const products = await fetchAllProducts(supabase);

    const seen = new Set();
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset',
      '  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
      '  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ];

    let included = 0;

    for (const p of products) {
      const id = p.id != null ? String(p.id).trim() : '';
      if (!id) continue;

      const loc = productUrl(id);
      if (seen.has(loc)) continue;
      seen.add(loc);

      const lastmod = validDate(p.updated_at || p.created_at);
      const inStock = Number(p.stock ?? 0) > 0;
      const images = parseImages(p);

      const title = cleanText(
        `${p.name || 'Product'}${p.brand ? ' — ' + p.brand : ''} | Success Technology`,
        200
      );
      const caption = cleanText(p.description, 300) ||
        cleanText(`${p.name || 'Product'} available at Success Technology`, 300);

      lines.push('  <url>');
      lines.push(`    <loc>${escapeXml(loc)}</loc>`);
      if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
      lines.push(`    <changefreq>${inStock ? 'daily' : 'weekly'}</changefreq>`);
      lines.push(`    <priority>${inStock ? '0.8' : '0.5'}</priority>`);

      for (const img of images) {
        lines.push('    <image:image>');
        lines.push(`      <image:loc>${escapeXml(img)}</image:loc>`);
        lines.push(`      <image:title>${escapeXml(title)}</image:title>`);
        lines.push(`      <image:caption>${escapeXml(caption)}</image:caption>`);
        lines.push('    </image:image>');
      }

      lines.push('  </url>');
      included++;
    }

    lines.push('</urlset>');
    const xml = lines.join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Sitemap-Product-Count', String(included));

    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(xml);

  } catch (error) {
    console.error('[sitemap-products] failed:', error);
    return res.status(500).send('Unable to generate product sitemap');
  }
}