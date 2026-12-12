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

function cleanText(value, max = 300) {
  if (!value) return '';
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function firstImage(product) {
  if (!product) return null;
  if (product.image) return product.image;
  if (product.image_url) return product.image_url;

  if (Array.isArray(product.images)) {
    return product.images.find(Boolean) || null;
  }

  if (typeof product.images === 'string') {
    try {
      const parsed = JSON.parse(product.images);
      if (Array.isArray(parsed)) return parsed.find(Boolean) || null;
    } catch (_) {}
  }
  return null;
}

// Transforme ["iPhone 15", "Galaxy S24"] en "iPhone 15, Galaxy S24"
function joinNames(names, max = 3) {
  const list = names.filter(Boolean).slice(0, max);
  return list.join(', ');
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('[sitemap-categories] Variables Supabase manquantes');
    return res.status(500).send('Erreur de configuration du sitemap');
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Toutes les catégories actives
    const { data: categories, error: catErr } = await supabase
      .from('categories')
      .select('id, name, slug, parent_id, slug_path, created_at')
      .eq('is_active', true);

    if (catErr) throw new Error(`Échec de la requête catégories : ${catErr.message}`);

    // 2. Index léger des produits : catégorie + nom + image + stock
    const { data: products, error: prodErr } = await supabase
      .from('products')
      .select('name, category, category_slug_path, image, image_url, images, stock, updated_at')
      .order('updated_at', { ascending: false });

    if (prodErr) throw new Error(`Échec de la requête produits : ${prodErr.message}`);


    const stats = new Map(); 

    for (const p of products || []) {
   
      const slugs = new Set();

      if (Array.isArray(p.category_slug_path)) {
        for (const s of p.category_slug_path) {
          if (s) slugs.add(String(s).trim().toLowerCase());
        }
      }
      if (p.category) {
        slugs.add(String(p.category).trim().toLowerCase());
      }

      for (const slug of slugs) {
        if (!slug) continue;

        if (!stats.has(slug)) {
          stats.set(slug, {
            count: 0,
            names: [],
            image: null,
            lastmod: null,
          });
        }
        const s = stats.get(slug);
        s.count++;

        if (p.name && s.names.length < 3) s.names.push(cleanText(p.name, 60));

        const img = firstImage(p);
        if (!s.image && img) s.image = img;

        const d = validDate(p.updated_at);
        if (d && (!s.lastmod || new Date(d) > new Date(s.lastmod))) {
          s.lastmod = d;
        }
      }
    }

    // --------------------------------------------------
    // Construction du XML
    // --------------------------------------------------
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset',
      '  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
      '  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ];

    // Pages statiques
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

    // Catégories
    const seen = new Set();
    let includedCategories = 0;

    for (const c of categories || []) {
      const slug = String(c.slug || '').trim().toLowerCase();
      if (!slug) continue;

      const loc = categoryUrl(slug);
      if (seen.has(loc)) continue;
      seen.add(loc);

      const stat = stats.get(slug) || { count: 0, names: [], image: null, lastmod: null };
      const lastmod = stat.lastmod || validDate(c.created_at);
      const catName = cleanText(c.name || slug, 80);

      // Description en français
      let description;
      if (stat.count > 0) {
        const samples = joinNames(stat.names, 3);
        description =
          `Découvrez notre collection ${catName} chez Success Technology — parcourez ${stat.count} ` +
          `${stat.count === 1 ? 'produit' : 'produits'}` +
          `${samples ? ` dont ${samples}` : ''}. ` +
          `Achetez en ligne avec livraison rapide en Côte d'Ivoire.`;
      } else {
        description =
          `Découvrez notre collection ${catName} chez Success Technology. ` +
          `Consultez les produits disponibles, les prix et les offres avec livraison rapide en Côte d'Ivoire.`;
      }
      description = cleanText(description, 300);

      const title = `${catName} — Success Technology`;

      lines.push('  <url>');
      lines.push(`    <loc>${escapeXml(loc)}</loc>`);
      if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
      lines.push('    <changefreq>weekly</changefreq>');
      lines.push('    <priority>0.7</priority>');

      if (stat.image) {
        lines.push('    <image:image>');
        lines.push(`      <image:loc>${escapeXml(stat.image)}</image:loc>`);
        lines.push(`      <image:title>${escapeXml(title)}</image:title>`);
        lines.push(`      <image:caption>${escapeXml(description)}</image:caption>`);
        lines.push('    </image:image>');
      }

      lines.push('  </url>');
      includedCategories++;
    }

    lines.push('</urlset>');
    const xml = lines.join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Sitemap-Category-Count', String(includedCategories));

    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(xml);

  } catch (error) {
    console.error('[sitemap-categories] Échec :', error);
    return res.status(500).send('Impossible de générer le sitemap des catégories');
  }
}