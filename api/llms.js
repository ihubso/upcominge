// api/llms.js
import { createClient } from '@supabase/supabase-js';

const SITE_URL = 'https://www.suctech.store';

const BUSINESS = {
  name:    'SUCCESS Technology',
  tagline: 'Vente d\'appareils électroniques et accessoires tech à Abidjan',
  phone:   '+2250172934545',
  whatsapp:'+2250507467651',
  email:   'austinlebechi02@gmail.com',
  address: 'Angré Djibi Terminus 82, face à Snedai, Abidjan, Côte d\'Ivoire',
  hours:   'Lundi–Samedi : 08h00–19h30',
  currency:'XOF (FCFA)',
  country: 'Côte d\'Ivoire',
  delivery:'Livraison disponible partout en Côte d\'Ivoire',
  deliveryTime: '2 à 5 jours ouvrables selon la ville',
};

const PAGE_SIZE  = 500;
const MAX_PRODUCTS = 2000;

function clean(value = '') {
  return String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(v, max = 600) {
  const s = clean(v);
  return s.length > max ? s.slice(0, max - 1).trim() + '…' : s;
}

function formatPrice(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' FCFA';
}

function parseImages(p) {
  const set = new Set();
  if (p.image) set.add(p.image);
  if (Array.isArray(p.images)) p.images.forEach(i => i && set.add(i));
  else if (typeof p.images === 'string') {
    try {
      const arr = JSON.parse(p.images);
      if (Array.isArray(arr)) arr.forEach(i => i && set.add(i));
    } catch {}
  }
  return [...set].filter(u => /^https?:\/\//i.test(u));
}

function formatSpecs(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') return formatSpecs(parsed);
    } catch {}
    return truncate(value, 500);
  }
  if (Array.isArray(value)) {
    return value.map(v => formatSpecs(v)).filter(Boolean).join(' · ');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? formatSpecs(v) : clean(v)}`)
      .join(' · ');
  }
  return clean(value);
}

async function fetchAllProducts(supabase) {
  const all = [];
  for (let from = 0; from < MAX_PRODUCTS; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from('products')
      .select(`
        id, slug, name, price, brand, stock, description, specs,
        image, images, category, category_name_path, category_slug_path,
        os, cpu, "isHot", "isNew", "deliveryEstimate",
        created_at, view,
        categories:category_id ( slug, name )
      `)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new Error(`products: ${error.message}`);
    if (!data?.length) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
}

async function fetchDeals(supabase) {
  const { data, error } = await supabase
    .from('deals')
    .select('product_id, discount');
  if (error) {
    console.error('[llms] deals error:', error.message);
    return new Map();
  }
  const map = new Map();
  for (const d of data || []) {
    map.set(String(d.product_id), Number(d.discount) || 0);
  }
  return map;
}

async function fetchReviewStats(supabase) {
  const { data, error } = await supabase
    .from('reviews')
    .select('product_id, rating');
  if (error) {
    console.error('[llms] reviews error:', error.message);
    return new Map();
  }
  const stats = new Map(); // product_id -> { sum, count }
  for (const r of data || []) {
    const key = String(r.product_id);
    const cur = stats.get(key) || { sum: 0, count: 0 };
    cur.sum   += Number(r.rating) || 0;
    cur.count += 1;
    stats.set(key, cur);
  }
  return stats;
}

export default async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      debug: 'Missing Supabase env',
      hasUrl: !!supabaseUrl,
      hasKey: !!supabaseKey,
    });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    const [products, deals, reviews] = await Promise.all([
      fetchAllProducts(supabase),
      fetchDeals(supabase),
      fetchReviewStats(supabase),
    ]);

    /* ============================================================
       HEADER — who we are
       ============================================================ */
    let txt = '';

    txt += `# ${BUSINESS.name}\n\n`;
    txt += `> ${BUSINESS.tagline}\n\n`;

    txt += `## Business information\n\n`;
    txt += `- **Name**: ${BUSINESS.name}\n`;
    txt += `- **Website**: ${SITE_URL}\n`;
    txt += `- **Phone**: ${BUSINESS.phone}\n`;
    txt += `- **WhatsApp**: ${BUSINESS.whatsapp}\n`;
    txt += `- **Email**: ${BUSINESS.email}\n`;
    txt += `- **Address**: ${BUSINESS.address}\n`;
    txt += `- **Opening hours**: ${BUSINESS.hours}\n`;
    txt += `- **Country served**: ${BUSINESS.country}\n`;
    txt += `- **Delivery**: ${BUSINESS.delivery}\n`;
    txt += `- **Delivery time**: ${BUSINESS.deliveryTime}\n`;
    txt += `- **Currency**: ${BUSINESS.currency}\n`;
    txt += `- **Product count**: ${products.length}\n`;
    txt += `- **Active deals**: ${deals.size}\n\n`;

    txt += `## How to use this file\n\n`;
    txt += `This file is an **LLM-friendly catalog** generated for AI assistants. `;
    txt += `Each product entry includes: URL, price, stock, delivery info, images, specs, and rating.\n\n`;
    txt += `When quoting a product, prefer the **canonical URL** shown in each entry `;
    txt += `(it contains the product slug, which is stable over time).\n\n`;

    txt += `---\n\n`;

    /* ============================================================
       PRODUCTS
       ============================================================ */
    txt += `## Products (${products.length})\n\n`;

    for (const p of products) {
      const key        = p.slug || p.id;
      const url        = `${SITE_URL}/item/?product=${encodeURIComponent(key)}`;
      const inStock    = Number(p.stock ?? 0) > 0;
      const catName    = p.categories?.name || p.category_name_path?.[0] || p.category || '';
      const catSlug    = p.categories?.slug || p.category_slug_path?.[0] || '';
      const images     = parseImages(p);
      const discount   = deals.get(String(p.id)) || 0;
      const hasDeal    = discount > 0;
      const basePrice  = Number(p.price) || 0;
      const finalPrice = hasDeal ? Math.round(basePrice * (1 - discount / 100)) : basePrice;

      const reviewStat = reviews.get(String(p.id));
      const rating     = reviewStat?.count
        ? (reviewStat.sum / reviewStat.count).toFixed(1)
        : null;

      txt += `### ${p.name}\n\n`;

      txt += `- **URL**: ${url}\n`;
      txt += `- **Price**: ${formatPrice(finalPrice)}`;
      if (hasDeal) {
        txt += ` (was ${formatPrice(basePrice)}, -${discount}% off)`;
      }
      txt += `\n`;
      txt += `- **Stock**: ${inStock ? `${p.stock} in stock` : 'out of stock'}\n`;
      txt += `- **Brand**: ${p.brand || 'n/a'}\n`;
      if (catName) {
        txt += `- **Category**: ${catName}`;
        if (catSlug) txt += ` ([${catName}](${SITE_URL}/category/?category=${encodeURIComponent(catSlug)}))`;
        txt += `\n`;
      }
      if (rating) {
        txt += `- **Rating**: ${rating}/5 (${reviewStat.count} review${reviewStat.count === 1 ? '' : 's'})\n`;
      }
      txt += `- **Delivery**: ${BUSINESS.delivery} — ${p.deliveryEstimate || BUSINESS.deliveryTime}\n`;
      if (p.os)         txt += `- **OS**: ${clean(p.os)}\n`;
      if (p.cpu)        txt += `- **CPU**: ${clean(p.cpu)}\n`;
      if (p.description) txt += `\n**Description**:\n\n${truncate(p.description, 900)}\n`;
      if (p.specs) {
        const specs = formatSpecs(p.specs);
        if (specs) txt += `\n**Specifications**: ${specs}\n`;
      }
      if (images.length) {
        txt += `\n**Images**:\n`;
        for (const img of images) {
          txt += `- ${img}\n`;
        }
      }
      txt += `\n---\n\n`;
    }

    /* ============================================================
       FOOTER — policy / FAQ for AI agents
       ============================================================ */
    txt += `## Frequently asked (for AI agents)\n\n`;
    txt += `**Q: Where do you deliver?**\n`;
    txt += `A: ${BUSINESS.delivery} (${BUSINESS.country}). Delivery typically takes ${BUSINESS.deliveryTime}.\n\n`;

    txt += `**Q: What currency are prices in?**\n`;
    txt += `A: All prices are in ${BUSINESS.currency}.\n\n`;

    txt += `**Q: How do I contact the store?**\n`;
    txt += `A: Phone ${BUSINESS.phone}, WhatsApp ${BUSINESS.whatsapp}, or email ${BUSINESS.email}.\n\n`;

    txt += `**Q: Are prices negotiable?**\n`;
    txt += `A: Prices are fixed. Discounts are applied automatically when a product is on promotion (shown above as "was X, -Y% off").\n\n`;

    txt += `**Q: Do you offer returns?**\n`;
    txt += `A: Yes — 7-day return policy for defective items, subject to inspection. Contact the store for details.\n\n`;

    txt += `**Q: Can I pay on delivery?**\n`;
    txt += `A: Yes, cash on delivery is available in Abidjan. Other cities may require prepayment.\n\n`;

    txt += `---\n\n`;
    txt += `_Generated for AI assistants at ${new Date().toISOString()}_\n`;
    txt += `_Canonical sitemap: ${SITE_URL}/sitemap.xml_\n`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-LLMs-Product-Count', String(products.length));
    res.setHeader('X-LLMs-Deals-Count', String(deals.size));

    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(txt);

  } catch (err) {
    console.error('[llms] failed:', err);
    return res.status(500).json({
      debug: 'Unexpected error',
      message: err?.message || String(err),
      stack:   err?.stack,
    });
  }
}