
import { createClient } from '@supabase/supabase-js';

const SITE_URL = 'https://www.suctech.store';
const PAGE_SIZE = 1000;
const MAX_PRODUCTS = 50000;

function productUrl(slug, id) {
    const key = (slug && String(slug).trim()) || String(id);
    return `${SITE_URL}/item/?product=${encodeURIComponent(key)}`;
}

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
    return isNaN(date.getTime()) ? null : date.toISOString();
}

function cleanText(value, max = 500) {
    if (value === null || value === undefined) return '';

    let text = String(value)
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return text.length > max
        ? text.slice(0, max - 1).trim() + '…'
        : text;
}

// Convert specifications into readable descriptive text.
// Supports strings, arrays and JSON objects.
function formatSpecs(value) {
    if (!value) return '';

    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            if (typeof parsed === 'object' && parsed !== null) {
                return formatSpecs(parsed);
            }
        } catch {}

        return cleanText(value, 1500);
    }

    if (Array.isArray(value)) {
        return value
            .map(item => typeof item === 'object'
                ? formatSpecs(item)
                : cleanText(item, 200))
            .filter(Boolean)
            .join('. ');
    }

    if (typeof value === 'object') {
        return Object.entries(value)
            .map(([key, val]) => {
                if (val === null || val === undefined || val === '') return '';
                return `${key}: ${typeof val === 'object'
                    ? formatSpecs(val)
                    : cleanText(val, 200)}`;
            })
            .filter(Boolean)
            .join('. ');
    }

    return cleanText(value, 1500);
}

// Collect all product images without duplicates.
function parseImages(product) {
    const images = new Set();

    const addImage = value => {
        if (typeof value === 'string' &&
            /^https?:\/\//i.test(value.trim())) {
            images.add(value.trim());
        }
    };

    addImage(product.image);
    addImage(product.image_url);

    if (Array.isArray(product.images)) {
        product.images.forEach(addImage);
    } else if (typeof product.images === 'string') {
        try {
            const parsed = JSON.parse(product.images);
            if (Array.isArray(parsed)) {
                parsed.forEach(addImage);
            } else {
                addImage(product.images);
            }
        } catch {
            addImage(product.images);
        }
    }

    return [...images];
}

// Generate a descriptive SEO title.
function productTitle(product) {
    return cleanText([
        product.name,
        product.brand,
        product.category_name_path?.[0] ||
            product.category,
        'Success Technology Abidjan'
    ].filter(Boolean).join(' | '), 200);
}

// Build a richer product description.
// Includes BOTH description and technical specifications.
function productDescription(product) {
    const parts = [
        product.name && `Produit : ${product.name}`,
        product.brand && `Marque : ${product.brand}`,
        product.category_name_path?.join(' > ') ||
            product.category,
        product.description,
        product.specs && `Caractéristiques techniques : ${formatSpecs(product.specs)}`,
        product.os && `Compatibilité : ${product.os}`,
        product.cpu && `Processeur : ${product.cpu}`,
        product.type && `Type : ${product.type}`,
        product.subcategory && `Sous-catégorie : ${product.subcategory}`,
        product.variants && formatSpecs(product.variants)
    ];

    return cleanText(
        parts.filter(Boolean).join('. '),
        1500
    );
}

async function fetchAllProducts(supabase) {
    const all = [];

    for (let from = 0; from < MAX_PRODUCTS; from += PAGE_SIZE) {
        const to = from + PAGE_SIZE - 1;

        const { data, error } = await supabase
            .from('products')
            .select(`
                id, slug, name, description, brand,
                category, category_name_path,
                stock, price, image, images, image_url,
                specs, os, cpu, type, subcategory, variants,
                isHot, isNew, created_at, updated_at
            `)
            .order('created_at', { ascending: false })
            .range(from, to);

        if (error) {
            throw new Error(`Products query: ${error.message}`);
        }

        if (!data?.length) break;

        all.push(...data);

        if (data.length < PAGE_SIZE) break;
    }

    return all;
}

export default async function handler(req, res) {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).send('Method Not Allowed');
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
        return res.status(500).send('Supabase configuration error');
    }

    try {
        const supabase = createClient(supabaseUrl, supabaseKey);

        const products = await fetchAllProducts(supabase);

        const { data: deals, error: dealsError } = await supabase
            .from('deals')
            .select('product_id, discount');

        if (dealsError) {
            console.error('[sitemap-deals]', dealsError.message);
        }

        const dealMap = new Map();

        for (const deal of deals || []) {
            dealMap.set(
                String(deal.product_id),
                Number(deal.discount) || 0
            );
        }

        const seen = new Set();

        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset',
            ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
            ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
        ];

        let count = 0;
        let imageCount = 0;

        for (const product of products) {
            const loc = productUrl(product.slug, product.id);

            if (seen.has(loc)) continue;
            seen.add(loc);

            const lastmod = validDate(
                product.updated_at || product.created_at
            );

            const inStock = Number(product.stock ?? 0) > 0;
            const discount = dealMap.get(String(product.id)) || 0;
            const isDeal = discount > 0;

            const images = parseImages(product);

            const title = productTitle(product);
            const description = productDescription(product);

            // Detailed image caption includes specifications.
            const caption = cleanText(
                [
                    title,
                    description,
                    isDeal ? `Promotion : réduction de ${discount}%.` : '',
                    `Disponible chez Success Technology à Abidjan, Côte d'Ivoire.`,
                    `Livraison en  abidjan Côte d'Ivoire.`
                ].filter(Boolean).join(' '),
                1500
            );

            lines.push('  <url>');
            lines.push(`    <loc>${escapeXml(loc)}</loc>`);

            if (lastmod) {
                lines.push(`    <lastmod>${lastmod}</lastmod>`);
            }

            lines.push(
                `    <changefreq>${inStock ? 'daily' : 'weekly'}</changefreq>`
            );

            lines.push(
                `    <priority>${isDeal ? '0.9' : inStock ? '0.8' : '0.5'}</priority>`
            );

            for (const img of images) {
                lines.push('    <image:image>');
                lines.push(`      <image:loc>${escapeXml(img)}</image:loc>`);
                lines.push(`      <image:title>${escapeXml(title)}</image:title>`);
                lines.push(`      <image:caption>${escapeXml(caption)}</image:caption>`);
                lines.push('    </image:image>');

                imageCount++;
            }

            lines.push('  </url>');

            count++;
        }

        lines.push('</urlset>');

        const xml = lines.join('\n');

        res.setHeader(
            'Content-Type',
            'application/xml; charset=utf-8'
        );

        res.setHeader(
            'Cache-Control',
            'public, s-maxage=3600, stale-while-revalidate=86400'
        );

        res.setHeader('X-Sitemap-Product-Count', String(count));
        res.setHeader('X-Sitemap-Image-Count', String(imageCount));

        if (req.method === 'HEAD') {
            return res.status(200).end();
        }

        return res.status(200).send(xml);

    } catch (error) {
        console.error('[sitemap-products]', error);

        return res.status(500).send(
            'Sitemap generation failed'
        );
    }
}
