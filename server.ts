import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Ungültige Produkt-URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Nur http:// und https:// Links werden unterstützt.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Interne Adressen sind nicht zulässig.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private IP-Adressen sind nicht zulässig.');
    }
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Domain konnte nicht aufgelöst werden.');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Zugriff auf private Netzwerkadressen ist blockiert.');
    }
  }
  return parsed;
}

function formatStoreName(domain: string): string {
  const clean = domain.replace(/^www\./i, '');
  const base = clean.split('.')[0] || clean;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function parsePriceNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;
  if (lastComma > lastDot) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma) {
    normalized = cleaned.replace(/,/g, '');
  }
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function buildCarrierTrackingUrl(carrier: string, trackingNumber: string): string {
  const tn = encodeURIComponent(trackingNumber.trim());
  switch (carrier.toLowerCase()) {
    case 'dhl':
    case 'deutsche post':
      return `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${tn}`;
    case 'dpd':
      return `https://tracking.dpd.de/status/de_DE/parcel/${tn}`;
    case 'hermes':
      return `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${tn}`;
    case 'gls':
      return `https://gls-group.com/DE/de/paketverfolgung?match=${tn}`;
    case 'ups':
      return `https://www.ups.com/track?loc=de_DE&tracknum=${tn}`;
    case 'fedex':
      return `https://www.fedex.com/fedextrack/?trknbr=${tn}`;
    case 'usps':
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${tn}`;
    case 'royal mail':
      return `https://www.royalmail.com/track-your-item#/tracking-results/${tn}`;
    case 'postnl':
      return `https://postnl.nl/tracktrace/?B=${tn}`;
    case 'la poste':
      return `https://www.laposte.fr/outils/suivre-vos-envois?code=${tn}`;
    default:
      return `https://t.17track.net/de#nums=${tn}`;
  }
}

function extractFirstHttpUrl(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/https?:\/\/[^\s<>"']+/i);
  if (match) return match[0];
  return trimmed;
}

function titleFromUrlSlug(url: URL): string {
  const segments = url.pathname
    .split('/')
    .map((s) => decodeURIComponent(s).trim())
    .filter((s) => s && !['product', 'products', 'dp', 'gp', 'item', 'shop', 'de', 'en', 'p'].includes(s.toLowerCase()));
  const last = segments[segments.length - 1] || '';
  const cleaned = last
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b[A-Z0-9]{8,}\b/g, '')
    .trim();
  if (!cleaned || cleaned.length < 3) return '';
  return cleaned
    .split(/\s+/)
    .slice(0, 8)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Scrape product URL (Shopify JSON + OpenGraph + JSON-LD + Gemini fallback)
  app.post('/api/scrape-product', async (req, res) => {
    const rawInput = typeof req.body?.url === 'string' ? req.body.url : '';
    const extractedRaw = extractFirstHttpUrl(rawInput);
    const normalizedInput =
      extractedRaw.startsWith('http://') || extractedRaw.startsWith('https://')
        ? extractedRaw
        : `https://${extractedRaw}`;

    let parsedUrl: URL;
    try {
      parsedUrl = await assertSafeExternalUrl(normalizedInput);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Ungültige URL.',
      });
    }

    const storeDomain = parsedUrl.hostname.replace(/^www\./i, '');
    const defaultStoreName = formatStoreName(storeDomain);
    const slugFallbackTitle = titleFromUrlSlug(parsedUrl);

    // Optional Shopify /products/<handle>.json quick fetch
    if (parsedUrl.pathname.includes('/products/')) {
      try {
        const cleanPath = parsedUrl.pathname.replace(/\/+$/, '');
        const shopifyJsonUrl = `${parsedUrl.origin}${cleanPath}.json`;
        const shopifyRes = await fetch(shopifyJsonUrl, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
        });
        if (shopifyRes.ok) {
          const shopData = await shopifyRes.json();
          const prod = shopData?.product;
          if (prod && typeof prod.title === 'string') {
            const firstVariant = Array.isArray(prod.variants) ? prod.variants[0] : null;
            const firstImage = Array.isArray(prod.images) ? prod.images[0]?.src : prod.image?.src;
            return res.json({
              partial: false,
              blocked: false,
              productUrl: parsedUrl.toString(),
              storeDomain,
              storeName: prod.vendor || defaultStoreName,
              title: String(prod.title).slice(0, 190),
              price: parsePriceNumber(firstVariant?.price),
              currency: 'EUR',
              imageUrl: typeof firstImage === 'string' ? firstImage.slice(0, 950) : '',
              variantId: firstVariant?.id ? String(firstVariant.id) : undefined,
            });
          }
        }
      } catch {
        // Not a Shopify JSON product; continue to HTML scrape
      }
    }

    try {
      const response = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(6500),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
        },
      });

      const finalDomain = new URL(response.url || parsedUrl.toString()).hostname.replace(/^www\./i, '');

      if (!response.ok) {
        return res.json({
          partial: true,
          blocked: true,
          productUrl: parsedUrl.toString(),
          storeDomain: finalDomain || storeDomain,
          storeName: formatStoreName(finalDomain || storeDomain),
          title: slugFallbackTitle,
          price: null,
          currency: 'EUR',
          imageUrl: '',
          message: `Die Website (${response.status}) blockiert automatisches Auslesen. Du kannst Name, Preis und Bild direkt ergänzen.`,
        });
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return res.json({
          partial: true,
          blocked: false,
          productUrl: parsedUrl.toString(),
          storeDomain: finalDomain || storeDomain,
          storeName: formatStoreName(finalDomain || storeDomain),
          title: slugFallbackTitle,
          price: null,
          currency: 'EUR',
          imageUrl: '',
          message: 'Der Link verweist nicht auf eine HTML-Produktseite. Bitte Produktdetails kurz ergänzen.',
        });
      }

      const html = (await response.text()).slice(0, 1_500_000);
      const $ = cheerio.load(html);

      let title =
        $('meta[property="og:title"]').attr('content')?.trim() ||
        $('meta[name="twitter:title"]').attr('content')?.trim() ||
        $('h1').first().text().trim() ||
        $('title').first().text().trim() ||
        '';

      let imageUrl =
        $('meta[property="og:image"]').attr('content')?.trim() ||
        $('meta[property="og:image:secure_url"]').attr('content')?.trim() ||
        $('meta[property="og:image:url"]').attr('content')?.trim() ||
        $('meta[name="twitter:image"]').attr('content')?.trim() ||
        $('#landingImage').attr('data-old-hires')?.trim() ||
        $('#landingImage').attr('src')?.trim() ||
        '';

      let price =
        parsePriceNumber($('meta[property="product:price:amount"]').attr('content')) ??
        parsePriceNumber($('meta[property="og:price:amount"]').attr('content')) ??
        parsePriceNumber($('[itemprop="price"]').attr('content')) ??
        parsePriceNumber($('[itemprop="price"]').first().text()) ??
        parsePriceNumber($('.a-price .a-offscreen').first().text()) ??
        parsePriceNumber($('[data-price]').first().attr('data-price'));

      let currency =
        $('meta[property="product:price:currency"]').attr('content')?.trim() ||
        $('meta[property="og:price:currency"]').attr('content')?.trim() ||
        $('meta[itemprop="priceCurrency"]').attr('content')?.trim() ||
        'EUR';

      let storeName =
        $('meta[property="og:site_name"]').attr('content')?.trim() ||
        formatStoreName(finalDomain || storeDomain);

      // Parse JSON-LD structured Product data
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const rawJson = $(el).contents().text();
          if (!rawJson) return;
          const parsedJson = JSON.parse(rawJson);
          const candidates = Array.isArray(parsedJson)
            ? parsedJson
            : parsedJson?.['@graph'] && Array.isArray(parsedJson['@graph'])
              ? parsedJson['@graph']
              : [parsedJson];

          for (const node of candidates) {
            if (!node || typeof node !== 'object') continue;
            const nodeType = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
            if (nodeType.includes('Product')) {
              if (!title && typeof node.name === 'string') title = node.name.trim();
              if (!imageUrl) {
                if (typeof node.image === 'string') imageUrl = node.image;
                else if (Array.isArray(node.image) && typeof node.image[0] === 'string') imageUrl = node.image[0];
                else if (node.image && typeof node.image.url === 'string') imageUrl = node.image.url;
              }
              const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
              if (offers && typeof offers === 'object') {
                if (price === null) {
                  price = parsePriceNumber(offers.price ?? offers.lowPrice ?? offers.highPrice);
                }
                if (typeof offers.priceCurrency === 'string') {
                  currency = offers.priceCurrency;
                }
              }
              if (node.brand && typeof node.brand.name === 'string' && !storeName) {
                storeName = node.brand.name.trim();
              }
            }
          }
        } catch {
          // ignore malformed JSON-LD blocks
        }
      });

      // Fallback Gemini extraction when title or price is missing
      if ((!title || price === null) && getGeminiClient()) {
        try {
          const snippet = [
            `URL: ${parsedUrl.toString()}`,
            `Page title: ${$('title').text().trim()}`,
            `H1: ${$('h1').first().text().trim()}`,
            `Meta description: ${$('meta[name="description"]').attr('content') || ''}`,
            `Price hints: ${$('[class*="price"], [id*="price"], [data-testid*="price"]').slice(0, 6).map((_, e) => $(e).text().trim()).get().join(' | ')}`,
          ]
            .join('\n')
            .slice(0, 4000);

          const ai = getGeminiClient()!;
          const aiRes = await Promise.race([
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `Extract product details from this webpage snippet:\n${snippet}`,
              config: {
                systemInstruction:
                  'Extract the exact product title, numeric price, ISO currency (e.g. EUR, USD), and store name. If price is truly not present, return -1 for price.',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    currency: { type: Type.STRING },
                    storeName: { type: Type.STRING },
                  },
                  required: ['title', 'price', 'currency', 'storeName'],
                },
              },
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
          ]);
          if (aiRes && aiRes.text) {
            const parsedAi = JSON.parse(aiRes.text);
            if (!title && typeof parsedAi.title === 'string') title = parsedAi.title.trim();
            if (price === null && typeof parsedAi.price === 'number' && parsedAi.price >= 0) {
              price = parsedAi.price;
            }
            if (typeof parsedAi.currency === 'string' && parsedAi.currency) {
              currency = parsedAi.currency;
            }
            if (typeof parsedAi.storeName === 'string' && parsedAi.storeName && storeName === defaultStoreName) {
              storeName = parsedAi.storeName.trim();
            }
          }
        } catch {
          // Graceful fallback if Gemini fails
        }
      }

      if (!title && slugFallbackTitle) {
        title = slugFallbackTitle;
      }

      if (imageUrl && !imageUrl.startsWith('http')) {
        try {
          imageUrl = new URL(imageUrl, parsedUrl.origin).toString();
        } catch {
          imageUrl = '';
        }
      }

      return res.json({
        partial: !title || price === null,
        blocked: false,
        productUrl: parsedUrl.toString(),
        storeDomain: finalDomain || storeDomain,
        storeName: storeName || defaultStoreName,
        title: title.slice(0, 190),
        price,
        currency: currency || 'EUR',
        imageUrl: imageUrl.slice(0, 950),
      });
    } catch {
      return res.json({
        partial: true,
        blocked: true,
        productUrl: parsedUrl.toString(),
        storeDomain,
        storeName: defaultStoreName,
        title: slugFallbackTitle,
        price: null,
        currency: 'EUR',
        imageUrl: '',
        message: 'Website hat nicht rechtzeitig geantwortet. Bitte Produktname & Preis kurz manuell ergänzen.',
      });
    }
  });

  // 2. Parse order/shipping confirmation emails via Gemini
  app.post('/api/parse-order-email', async (req, res) => {
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.slice(0, 300) : '';
    const from = typeof req.body?.from === 'string' ? req.body.from.slice(0, 200) : '';
    const bodyText = typeof req.body?.bodyText === 'string' ? req.body.bodyText.slice(0, 12000) : '';

    if (!subject && !bodyText) {
      return res.status(400).json({ error: 'E-Mail-Inhalt fehlt.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY ist nicht konfiguriert. E-Mail-Analyse benötigt einen Server-API-Schlüssel.',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `From: ${from}\nSubject: ${subject}\n\nBody:\n${bodyText}`,
        config: {
          systemInstruction:
            'Extrahiere Bestell- und Versanddaten aus dieser Bestätigungs-E-Mail auf Deutsch. Falls keine Sendungsnummer enthalten ist, gib einen leeren String zurück. Erfinde niemals Sendungsnummern.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isOrderOrShippingEmail: { type: Type.BOOLEAN },
              shopName: { type: Type.STRING },
              shopDomain: { type: Type.STRING },
              orderNumber: { type: Type.STRING },
              carrier: {
                type: Type.STRING,
                description: 'One of: DHL, DPD, Hermes, GLS, UPS, FedEx, Deutsche Post, USPS, Royal Mail, PostNL, La Poste, Andere',
              },
              trackingNumber: { type: Type.STRING },
              status: {
                type: Type.STRING,
                description: 'One of: pending, label_created, in_transit, out_for_delivery, delivered',
              },
              statusLabel: { type: Type.STRING },
              lastLocation: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'isOrderOrShippingEmail',
              'shopName',
              'shopDomain',
              'orderNumber',
              'carrier',
              'trackingNumber',
              'status',
              'statusLabel',
              'lastLocation',
              'items',
            ],
          },
        },
      });

      const extracted = JSON.parse(response.text || '{}');
      const trackingUrl = extracted.trackingNumber
        ? buildCarrierTrackingUrl(extracted.carrier || 'Andere', extracted.trackingNumber)
        : '';

      return res.json({
        ...extracted,
        trackingUrl,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'E-Mail konnte nicht analysiert werden.',
      });
    }
  });

  // 3. Real Carrier Tracking Lookup (DHL Unified API / 17TRACK / Ship24)
  app.post('/api/tracking/lookup', async (req, res) => {
    const carrier = typeof req.body?.carrier === 'string' ? req.body.carrier.trim() : '';
    const trackingNumber = typeof req.body?.trackingNumber === 'string' ? req.body.trackingNumber.trim() : '';

    if (!trackingNumber) {
      return res.status(400).json({ error: 'Sendungsnummer fehlt.' });
    }

    const trackingUrl = buildCarrierTrackingUrl(carrier, trackingNumber);

    // Try DHL Shipment Tracking Unified API if configured
    if ((carrier.toLowerCase() === 'dhl' || carrier.toLowerCase() === 'deutsche post') && process.env.DHL_API_KEY) {
      try {
        const dhlRes = await fetch(
          `https://api-eu.dhl.com/track/shipments?trackingNumber=${encodeURIComponent(trackingNumber)}&language=de`,
          {
            headers: {
              'DHL-API-Key': process.env.DHL_API_KEY,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (dhlRes.ok) {
          const data = await dhlRes.json();
          const shipment = data?.shipments?.[0];
          if (shipment) {
            const dhlStatusCode = String(shipment.status?.statusCode || '').toLowerCase();
            const mappedStatus =
              dhlStatusCode === 'delivered'
                ? 'delivered'
                : dhlStatusCode === 'transit'
                  ? 'in_transit'
                  : dhlStatusCode === 'pre-transit'
                    ? 'label_created'
                    : dhlStatusCode === 'failure'
                      ? 'exception'
                      : 'in_transit';
            const lastLocation =
              shipment.status?.location?.address?.addressLocality ||
              shipment.status?.location?.address?.countryCode ||
              '';
            const events = Array.isArray(shipment.events)
              ? shipment.events.slice(0, 15).map((ev: { timestamp?: string; description?: string; location?: { address?: { addressLocality?: string } } }) => ({
                  timestamp: ev.timestamp || '',
                  description: ev.description || '',
                  location: ev.location?.address?.addressLocality || '',
                }))
              : [];

            return res.json({
              configured: true,
              provider: 'DHL Unified API',
              carrier,
              trackingNumber,
              status: mappedStatus,
              statusLabel: shipment.status?.description || shipment.status?.status || 'Unterwegs',
              lastLocation,
              trackingUrl,
              events,
            });
          }
        }
      } catch (err) {
        return res.status(502).json({
          error: err instanceof Error ? err.message : 'DHL API Abfrage fehlgeschlagen.',
          trackingUrl,
        });
      }
    }

    // Try 17TRACK API v2.2 if configured
    if (process.env.TRACK17_API_KEY) {
      try {
        const t17Res = await fetch('https://api.17track.net/track/v2.2/gettrackinfo', {
          method: 'POST',
          headers: {
            '17token': process.env.TRACK17_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify([{ number: trackingNumber }]),
          signal: AbortSignal.timeout(8000),
        });
        if (t17Res.ok) {
          const data = await t17Res.json();
          const accepted = data?.data?.accepted?.[0];
          const track = accepted?.track_info;
          if (track) {
            const latest = track.latest_event || {};
            const latestStatus = String(track.latest_status?.status || '');
            const mappedStatus =
              latestStatus === 'Delivered'
                ? 'delivered'
                : latestStatus === 'OutForDelivery'
                  ? 'out_for_delivery'
                  : latestStatus === 'InTransit'
                    ? 'in_transit'
                    : 'label_created';
            const providers = track.tracking?.providers || [];
            const rawEvents = providers[0]?.events || [];
            const events = rawEvents.slice(0, 15).map((ev: { time_iso?: string; description?: string; location?: string }) => ({
              timestamp: ev.time_iso || '',
              description: ev.description || '',
              location: ev.location || '',
            }));

            return res.json({
              configured: true,
              provider: '17TRACK v2.2',
              carrier,
              trackingNumber,
              status: mappedStatus,
              statusLabel: latest.description || latestStatus || 'Sendung erfasst',
              lastLocation: latest.location || '',
              trackingUrl,
              events,
            });
          }
        }
      } catch (err) {
        return res.status(502).json({
          error: err instanceof Error ? err.message : '17TRACK API Abfrage fehlgeschlagen.',
          trackingUrl,
        });
      }
    }

    // Try Ship24 API if configured
    if (process.env.SHIP24_API_KEY) {
      try {
        const s24Res = await fetch('https://api.ship24.com/public/v1/trackers/track', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.SHIP24_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trackingNumber }),
          signal: AbortSignal.timeout(8000),
        });
        if (s24Res.ok) {
          const data = await s24Res.json();
          const tracker = data?.data?.trackings?.[0];
          const events = Array.isArray(tracker?.events)
            ? tracker.events.slice(0, 15).map((ev: { occurrenceDatetime?: string; status?: string; location?: string }) => ({
                timestamp: ev.occurrenceDatetime || '',
                description: ev.status || '',
                location: ev.location || '',
              }))
            : [];
          const milestone = String(tracker?.shipment?.statusMilestone || '');
          const mappedStatus =
            milestone === 'delivered'
              ? 'delivered'
              : milestone === 'out_for_delivery'
                ? 'out_for_delivery'
                : milestone === 'in_transit'
                  ? 'in_transit'
                  : 'label_created';

          return res.json({
            configured: true,
            provider: 'Ship24',
            carrier,
            trackingNumber,
            status: mappedStatus,
            statusLabel: events[0]?.description || 'Sendung erfasst',
            lastLocation: events[0]?.location || '',
            trackingUrl,
            events,
          });
        }
      } catch (err) {
        return res.status(502).json({
          error: err instanceof Error ? err.message : 'Ship24 API Abfrage fehlgeschlagen.',
          trackingUrl,
        });
      }
    }

    // Honest response when no real carrier API key is configured in Secrets
    return res.json({
      configured: false,
      carrier,
      trackingNumber,
      trackingUrl,
      message:
        'Kein Echtzeit-Carrier-API-Schlüssel (DHL_API_KEY, TRACK17_API_KEY oder SHIP24_API_KEY) in den Secrets hinterlegt. Status-Updates können per Bestätigungs-E-Mail importiert oder direkt im Carrier-Portal geprüft werden.',
    });
  });

  // 4. Server-side Google Geocoding REST API proxy (avoids CORS CF1)
  app.post('/api/geocode', async (req, res) => {
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    if (!address) {
      return res.status(400).json({ error: 'Adresse fehlt.' });
    }
    const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (!mapsKey) {
      return res.status(503).json({ error: 'Google Maps API-Schlüssel nicht konfiguriert.' });
    }

    try {
      const geoRes = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&language=de&key=${encodeURIComponent(mapsKey)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (geoRes.status === 429) {
        return res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
      }
      const data = await geoRes.json();
      if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'RESOURCE_EXHAUSTED') {
        return res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
      }
      const first = data?.results?.[0];
      if (!first?.geometry?.location) {
        return res.status(404).json({ error: 'Ort konnte nicht geocodiert werden.' });
      }
      return res.json({
        lat: first.geometry.location.lat,
        lng: first.geometry.location.lng,
        formattedAddress: first.formatted_address,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Geocoding fehlgeschlagen.',
      });
    }
  });

  // 5. Generate RFC 5545 .ics Wallet/Calendar Delivery Pass
  app.post('/api/wallet-ics', (req, res) => {
    const shopName = String(req.body?.shopName || 'Bestellung').replace(/[\r\n]/g, ' ');
    const trackingNumber = String(req.body?.trackingNumber || 'Offen').replace(/[\r\n]/g, ' ');
    const carrier = String(req.body?.carrier || 'Paketdienst').replace(/[\r\n]/g, ' ');
    const address = String(req.body?.address || '').replace(/[\r\n]/g, ' ');
    const uid = `wunschbote-${Date.now()}@wunschbote.app`;
    const now = new Date();
    const delivery = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//WunschBote//Delivery Pass//DE',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${fmt(now)}`,
      `DTSTART:${fmt(delivery)}`,
      `DTEND:${fmt(new Date(delivery.getTime() + 3600000))}`,
      `SUMMARY:Paketlieferung ${shopName} (${carrier})`,
      `DESCRIPTION:Sendungsnummer: ${trackingNumber}\\nShop: ${shopName}\\nDienstleister: ${carrier}`,
      `LOCATION:${address}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="wunschbote-lieferpass.ics"');
    res.send(ics);
  });

  // 6. Server-backed Shareable Wishlist Store (works across devices without requiring Mom to sign in first)
  const dataDir = path.resolve(__dirname, '.data');
  const sharedStoreFile = path.join(dataDir, 'shared-wishlists.json');

  interface StoredSharedPayload {
    wishlist: Record<string, unknown>;
    items: Record<string, unknown>[];
    updatedAt: string;
  }

  function readSharedStore(): Record<string, StoredSharedPayload> {
    try {
      if (!fs.existsSync(sharedStoreFile)) return {};
      const raw = fs.readFileSync(sharedStoreFile, 'utf-8');
      return JSON.parse(raw) as Record<string, StoredSharedPayload>;
    } catch {
      return {};
    }
  }

  function writeSharedStore(store: Record<string, StoredSharedPayload>): void {
    try {
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(sharedStoreFile, JSON.stringify(store, null, 2), 'utf-8');
    } catch {
      // ignore disk write issues
    }
  }

  app.post('/api/share-wishlist', (req, res) => {
    const wishlistObj = req.body?.wishlist;
    const itemsArr = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!wishlistObj || typeof wishlistObj.id !== 'string' || !wishlistObj.id.trim()) {
      return res.status(400).json({ error: 'Wunschlisten-ID fehlt.' });
    }
    const id = wishlistObj.id.trim().slice(0, 128);
    const store = readSharedStore();
    const existing = store[id];
    const preservedPurchase = Boolean(existing?.wishlist?.hasPurchaseActivity) || Boolean(wishlistObj.hasPurchaseActivity);

    store[id] = {
      wishlist: {
        ...wishlistObj,
        hasPurchaseActivity: preservedPurchase,
        lastPurchaseAt: existing?.wishlist?.lastPurchaseAt || wishlistObj.lastPurchaseAt,
      },
      items: itemsArr.slice(0, 100),
      updatedAt: new Date().toISOString(),
    };
    writeSharedStore(store);
    return res.json({ ok: true, id, hasPurchaseActivity: preservedPurchase });
  });

  app.get('/api/share-wishlist/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    const store = readSharedStore();
    const entry = store[id];
    if (!entry) {
      return res.status(404).json({ error: 'Geteilte Wunschliste nicht gefunden.' });
    }
    return res.json(entry);
  });

  app.post('/api/share-wishlist/:id/purchase', (req, res) => {
    const id = String(req.params.id || '').trim();
    const store = readSharedStore();
    const now = new Date().toISOString();
    if (store[id]) {
      store[id].wishlist = {
        ...store[id].wishlist,
        hasPurchaseActivity: true,
        lastPurchaseAt: now,
        updatedAt: now,
      };
      store[id].updatedAt = now;
      writeSharedStore(store);
    }
    return res.json({ ok: true, hasPurchaseActivity: true, lastPurchaseAt: now });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WunschBote server running on http://localhost:${PORT}`);
  });
}

createApp();
