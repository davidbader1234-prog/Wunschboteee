import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import QRCode from 'qrcode';
import {
  Archive,
  ArchiveRestore,
  Bell,
  CheckCircle2,
  ExternalLink,
  Mail,
  MapPin,
  PackageCheck,
  RefreshCw,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { requestPushPermission, triggerLockscreenNotification } from '../lib/notifications';
import type { OrderRecord, ShipmentRecord } from '../types';

interface TrackingAndWalletViewProps {
  orders: OrderRecord[];
  shipments: ShipmentRecord[];
  gmailToken: string | null;
  onGoogleLogin: () => Promise<string | null>;
  onUpdateShipment: (shipmentId: string, patch: Partial<ShipmentRecord>) => Promise<void>;
  onCreateImportedShipment: (shipment: Omit<ShipmentRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onToggleArchiveShipment: (shipmentId: string, archived: boolean) => Promise<void>;
  onNotify: (title: string, body: string) => Promise<void>;
}

const CARRIERS = [
  'DHL',
  'DPD',
  'Hermes',
  'GLS',
  'UPS',
  'FedEx',
  'Deutsche Post',
  'USPS',
  'Royal Mail',
  'PostNL',
  'La Poste',
  '17TRACK',
];

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

const MapCameraUpdater: React.FC<{
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
}> = ({ origin, destination }) => {
  const map = useMap();
  const oLat = origin.lat;
  const oLng = origin.lng;
  const dLat = destination.lat;
  const dLng = destination.lng;

  useEffect(() => {
    if (!map) return;
    const sameSpot = Math.hypot(oLat - dLat, oLng - dLng) < 0.002;
    if (sameSpot) {
      map.panTo({ lat: dLat, lng: dLng });
      map.setZoom(11);
    } else if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend({ lat: oLat, lng: oLng });
      bounds.extend({ lat: dLat, lng: dLng });
      map.fitBounds(bounds, 56);
    }
  }, [map, oLat, oLng, dLat, dLng]);

  return null;
};

const LiveRouteLine: React.FC<{
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
}> = ({ origin, destination }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const oLat = origin.lat;
  const oLng = origin.lng;
  const dLat = destination.lat;
  const dLng = destination.lng;

  useEffect(() => {
    if (!routesLib || !map || Math.hypot(oLat - dLat, oLng - dLng) < 0.002) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${oLat},${oLng}->${dLat},${dLng}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) return;
        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((pl: google.maps.Polyline) => {
          pl.setOptions({
            strokeColor: '#9F1239',
            strokeOpacity: 0.9,
            strokeWeight: 4,
          });
          pl.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (route.viewport) {
          map.fitBounds(route.viewport);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

export const TrackingAndWalletView: React.FC<TrackingAndWalletViewProps> = ({
  orders,
  shipments,
  gmailToken,
  onGoogleLogin,
  onUpdateShipment,
  onCreateImportedShipment,
  onToggleArchiveShipment,
  onNotify,
}) => {
  const apiLoadingStatus = useApiLoadingStatus();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [loadingLookupId, setLoadingLookupId] = useState<string | null>(null);
  const [lookupMessages, setLookupMessages] = useState<Record<string, string>>({});

  // Email import modal
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [isImportingEmail, setIsImportingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<string | null>(null);

  // Manual tracking entry modal
  const [showAddTracking, setShowAddTracking] = useState(false);
  const [manualShop, setManualShop] = useState('');
  const [manualCarrier, setManualCarrier] = useState('DHL');
  const [manualNumber, setManualNumber] = useState('');
  const [manualLocation, setManualLocation] = useState('');

  // Wallet modal
  const [walletShipment, setWalletShipment] = useState<ShipmentRecord | null>(null);
  const [walletQr, setWalletQr] = useState('');

  // Push notifications permission state
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  );

  const visibleShipments = useMemo(
    () => shipments.filter((s) => (tab === 'archived' ? s.isArchived : !s.isArchived)),
    [shipments, tab]
  );

  const selectedShipment = useMemo(() => {
    return (
      visibleShipments.find((s) => s.id === selectedShipmentId) ||
      visibleShipments[0] ||
      null
    );
  }, [visibleShipments, selectedShipmentId]);

  const selectedOrder = useMemo(() => {
    if (!selectedShipment) return orders[0] || null;
    return orders.find((o) => o.id === selectedShipment.orderId) || orders[0] || null;
  }, [selectedShipment, orders]);

  useEffect(() => {
    if (!walletShipment) return;
    const text = `${walletShipment.carrier}:${walletShipment.trackingNumber || walletShipment.id}`;
    QRCode.toDataURL(text, { width: 200, margin: 2 })
      .then(setWalletQr)
      .catch(() => setWalletQr(''));
  }, [walletShipment]);

  const handleEnableNotifications = async () => {
    const perm = await requestPushPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      await triggerLockscreenNotification(
        'WunschBote Live-Benachrichtigungen aktiv',
        'Du erhältst ab sofort Statusänderungen deiner Pakete direkt auf dem Sperrbildschirm.'
      );
    }
  };

  const handleLookupCarrier = async (sh: ShipmentRecord) => {
    if (!sh.trackingNumber) {
      setLookupMessages((prev) => ({
        ...prev,
        [sh.id]: 'Bitte zuerst eine Sendungsnummer hinterlegen oder Bestätigungs-E-Mail importieren.',
      }));
      return;
    }

    setLoadingLookupId(sh.id);
    setLookupMessages((prev) => ({ ...prev, [sh.id]: '' }));
    try {
      const res = await fetch('/api/tracking/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carrier: sh.carrier,
          trackingNumber: sh.trackingNumber,
        }),
      });
      const data = await res.json();
      if (!data.configured) {
        setLookupMessages((prev) => ({
          ...prev,
          [sh.id]: data.message || 'Kein Carrier-API-Schlüssel konfiguriert.',
        }));
        if (data.trackingUrl && !sh.trackingUrl) {
          await onUpdateShipment(sh.id, { trackingUrl: data.trackingUrl });
        }
        return;
      }

      let nextLat = sh.currentLat;
      let nextLng = sh.currentLng;
      if (data.lastLocation) {
        try {
          const geoRes = await fetch('/api/geocode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: data.lastLocation }),
          });
          if (geoRes.ok) {
            const geo = await geoRes.json();
            nextLat = geo.lat;
            nextLng = geo.lng;
          }
        } catch {
          // keep previous coordinates
        }
      }

      await onUpdateShipment(sh.id, {
        status: data.status || sh.status,
        statusLabel: data.statusLabel || sh.statusLabel,
        lastLocation: data.lastLocation || sh.lastLocation,
        currentLat: nextLat,
        currentLng: nextLng,
        trackingUrl: data.trackingUrl || sh.trackingUrl,
        events: Array.isArray(data.events) ? data.events : sh.events,
        apiConfigured: true,
      });

      await onNotify(
        `${sh.shopName} (${sh.carrier})`,
        `${data.statusLabel || 'Neuer Status'}${data.lastLocation ? ` · ${data.lastLocation}` : ''}`
      );
      setLookupMessages((prev) => ({
        ...prev,
        [sh.id]: `Live-Status aktualisiert (${data.provider}).`,
      }));
    } catch {
      setLookupMessages((prev) => ({
        ...prev,
        [sh.id]: 'Status-Abfrage fehlgeschlagen.',
      }));
    } finally {
      setLoadingLookupId(null);
    }
  };

  const handleSyncGmail = async () => {
    setIsImportingEmail(true);
    setEmailStatusMsg(null);
    try {
      let token = gmailToken;
      if (!token) {
        token = await onGoogleLogin();
      }
      if (!token) {
        setEmailStatusMsg('Google-Anmeldung mit Gmail-Leseberechtigung erforderlich.');
        return;
      }

      const query = encodeURIComponent(
        '(Bestellung OR Versandbestätigung OR Sendungsverfolgung OR Tracking OR Order) newer_than:60d'
      );
      const listRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=5`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!listRes.ok) {
        setEmailStatusMsg('Gmail konnte nicht abgefragt werden. Du kannst Bestätigungs-E-Mails auch direkt unten einfügen.');
        return;
      }

      const listData = await listRes.json();
      const messageRefs: Array<{ id: string }> = listData.messages || [];
      if (messageRefs.length === 0) {
        setEmailStatusMsg('Keine aktuellen Bestell- oder Versandbestätigungen in Gmail gefunden.');
        return;
      }

      let importedCount = 0;
      for (const ref of messageRefs.slice(0, 3)) {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!msgRes.ok) continue;
        const msgJson = await msgRes.json();
        const headers: Array<{ name: string; value: string }> = msgJson.payload?.headers || [];
        const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '';
        const from = headers.find((h) => h.name.toLowerCase() === 'from')?.value || '';
        const snippet = msgJson.snippet || '';

        const parseRes = await fetch('/api/parse-order-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject, from, bodyText: `${subject}\n${snippet}` }),
        });
        if (!parseRes.ok) continue;
        const parsed = await parseRes.json();
        if (parsed.isOrderOrShippingEmail) {
          let lat = 51.1657;
          let lng = 10.4515;
          if (parsed.lastLocation) {
            const geoRes = await fetch('/api/geocode', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ address: parsed.lastLocation }),
            });
            if (geoRes.ok) {
              const geo = await geoRes.json();
              lat = geo.lat;
              lng = geo.lng;
            }
          }
          await onCreateImportedShipment({
            orderId: selectedOrder?.id || 'imported',
            buyerId: selectedOrder?.buyerId || 'local-buyer',
            shopDomain: parsed.shopDomain || 'shop.de',
            shopName: parsed.shopName || 'Online-Shop',
            carrier: parsed.carrier || 'DHL',
            trackingNumber: parsed.trackingNumber || '',
            status: parsed.status || 'label_created',
            statusLabel: parsed.statusLabel || 'Aus Gmail-Bestätigung importiert',
            lastLocation: parsed.lastLocation || 'Versandzentrum',
            currentLat: lat,
            currentLng: lng,
            trackingUrl: parsed.trackingUrl || '',
            itemTitles: parsed.items?.length ? parsed.items : [subject || 'Bestellartikel'],
            events: [
              {
                timestamp: new Date().toISOString(),
                description: parsed.statusLabel || 'Bestätigungs-E-Mail aus Gmail importiert',
                location: parsed.lastLocation || '',
              },
            ],
            isArchived: false,
          });
          importedCount++;
        }
      }

      setEmailStatusMsg(
        importedCount > 0
          ? `${importedCount} Versandbestätigung(en) aus Gmail importiert.`
          : 'E-Mails geprüft, aber keine neuen Sendungsnummern erkannt.'
      );
      if (importedCount > 0) {
        await onNotify(
          'E-Mail-Import erfolgreich',
          `${importedCount} Versandbestätigung(en) wurden automatisch übernommen.`
        );
      }
    } catch {
      setEmailStatusMsg('Gmail-Abgleich fehlgeschlagen.');
    } finally {
      setIsImportingEmail(false);
    }
  };

  const handleImportManualEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsImportingEmail(true);
    setEmailStatusMsg(null);
    try {
      const res = await fetch('/api/parse-order-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: emailSubject,
          from: '',
          bodyText: emailBody,
        }),
      });
      const parsed = await res.json();
      if (!res.ok) {
        setEmailStatusMsg(parsed.error || 'E-Mail konnte nicht ausgewertet werden.');
        return;
      }

      let lat = 51.1657;
      let lng = 10.4515;
      if (parsed.lastLocation) {
        const geoRes = await fetch('/api/geocode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: parsed.lastLocation }),
        });
        if (geoRes.ok) {
          const geo = await geoRes.json();
          lat = geo.lat;
          lng = geo.lng;
        }
      }

      await onCreateImportedShipment({
        orderId: selectedOrder?.id || 'imported',
        buyerId: selectedOrder?.buyerId || 'local-buyer',
        shopDomain: parsed.shopDomain || 'shop.de',
        shopName: parsed.shopName || 'Importierter Shop',
        carrier: parsed.carrier || 'DHL',
        trackingNumber: parsed.trackingNumber || '',
        status: parsed.status || 'label_created',
        statusLabel: parsed.statusLabel || 'Aus Bestätigungs-E-Mail importiert',
        lastLocation: parsed.lastLocation || 'Verteilzentrum',
        currentLat: lat,
        currentLng: lng,
        trackingUrl: parsed.trackingUrl || '',
        itemTitles: parsed.items?.length ? parsed.items : [emailSubject || 'Bestellartikel'],
        events: [
          {
            timestamp: new Date().toISOString(),
            description: parsed.statusLabel || 'Bestätigungs-E-Mail importiert',
            location: parsed.lastLocation || '',
          },
        ],
        isArchived: false,
      });

      await onNotify(
        `Sendung importiert (${parsed.shopName || 'Shop'})`,
        parsed.trackingNumber
          ? `${parsed.carrier}: ${parsed.trackingNumber}`
          : parsed.statusLabel || 'Bestätigung erfasst'
      );

      setEmailSubject('');
      setEmailBody('');
      setShowEmailModal(false);
    } catch {
      setEmailStatusMsg('Analyse fehlgeschlagen.');
    } finally {
      setIsImportingEmail(false);
    }
  };

  const handleAddManualShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualShop.trim() || !manualNumber.trim()) return;

    let lat = 50.1109;
    let lng = 8.6821;
    if (manualLocation.trim()) {
      try {
        const geoRes = await fetch('/api/geocode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: manualLocation.trim() }),
        });
        if (geoRes.ok) {
          const geo = await geoRes.json();
          lat = geo.lat;
          lng = geo.lng;
        }
      } catch {
        // ignore
      }
    }

    await onCreateImportedShipment({
      orderId: selectedOrder?.id || 'manual',
      buyerId: selectedOrder?.buyerId || 'local-buyer',
      shopDomain: manualShop.trim().toLowerCase().replace(/\s+/g, '') + '.de',
      shopName: manualShop.trim(),
      carrier: manualCarrier,
      trackingNumber: manualNumber.trim(),
      status: 'in_transit',
      statusLabel: 'Sendungsnummer erfasst',
      lastLocation: manualLocation.trim() || 'Startzentrum',
      currentLat: lat,
      currentLng: lng,
      trackingUrl: '',
      itemTitles: ['Bestellung ' + manualShop.trim()],
      events: [
        {
          timestamp: new Date().toISOString(),
          description: 'Sendung zur Live-Verfolgung hinzugefügt',
          location: manualLocation.trim(),
        },
      ],
      isArchived: false,
    });

    setManualShop('');
    setManualNumber('');
    setManualLocation('');
    setShowAddTracking(false);
  };

  const handleDownloadWalletPass = async (sh: ShipmentRecord) => {
    const res = await fetch('/api/wallet-ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: sh.orderId,
        shopName: sh.shopName,
        trackingNumber: sh.trackingNumber,
        carrier: sh.carrier,
        address: selectedOrder
          ? `${selectedOrder.streetAddress}, ${selectedOrder.postalCode} ${selectedOrder.city}`
          : '',
      }),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lieferpass-${sh.shopName.toLowerCase()}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const destinationPoint = selectedOrder
    ? { lat: selectedOrder.destinationLat || 52.52, lng: selectedOrder.destinationLng || 13.405 }
    : { lat: 52.52, lng: 13.405 };

  const shipmentPoint = selectedShipment
    ? { lat: selectedShipment.currentLat || 50.11, lng: selectedShipment.currentLng || 8.68 }
    : { lat: 50.11, lng: 8.68 };

  return (
    <div className="space-y-8">
      {/* Header & Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Multi-Carrier Sendungsverfolgung · Weltweite Paketdienste · Offline verfügbar
          </p>
          <h2 className="text-2xl sm:text-4xl font-display font-semibold text-slate-900 dark:text-white">
            Live-Karte &amp; Lieferstatus
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Active vs Archive */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'active'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Aktiv ({shipments.filter((s) => !s.isArchived).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('archived')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'archived'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Archiv ({shipments.filter((s) => s.isArchived).length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowEmailModal(true)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            Bestätigungs-E-Mail importieren
          </button>

          <button
            type="button"
            onClick={() => setShowAddTracking(true)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Truck className="w-3.5 h-3.5" />
            Sendungsnummer hinzufügen
          </button>

          <button
            type="button"
            onClick={() => void handleEnableNotifications()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5" />
            {notifPermission === 'granted' ? 'Sperrbildschirm-Push aktiv' : 'Push aktivieren'}
          </button>
        </div>
      </div>

      {visibleShipments.length === 0 ? (
        <div className="liquid-glass rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <PackageCheck className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            {tab === 'archived'
              ? 'Noch keine archivierten Lieferungen'
              : 'Noch keine aktiven Sendungen'}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {tab === 'archived'
              ? 'Abgeschlossene Lieferungen lassen sich mit einem Klick archivieren.'
              : 'Schließe eine Bestellung über die Mutter-Ansicht ab oder importiere eine Bestätigungs-E-Mail aus deinem Postfach.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Shipment Cards */}
          <div className="lg:col-span-5 space-y-4">
            {visibleShipments.map((sh) => {
              const isSelected = selectedShipment?.id === sh.id;
              return (
                <div
                  key={sh.id}
                  onClick={() => setSelectedShipmentId(sh.id)}
                  className={`liquid-glass-card cursor-pointer rounded-2xl p-5 transition-all ${
                    isSelected
                      ? 'ring-2 ring-rose-700/60 dark:ring-rose-500/60'
                      : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {sh.shopName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{sh.carrier}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {sh.statusLabel}
                      </h3>
                      <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate">
                        {sh.trackingNumber ? `Nr. ${sh.trackingNumber}` : 'Noch keine Sendungsnummer'}
                        {sh.lastLocation ? ` · ${sh.lastLocation}` : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onToggleArchiveShipment(sh.id, !sh.isArchived);
                      }}
                      title={sh.isArchived ? 'Wiederherstellen' : 'Archivieren'}
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      {sh.isArchived ? (
                        <ArchiveRestore className="w-4 h-4" />
                      ) : (
                        <Archive className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {sh.itemTitles.length > 0 && (
                    <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                      Artikel: {sh.itemTitles.join(', ')}
                    </p>
                  )}

                  {lookupMessages[sh.id] && (
                    <p className="mt-2.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3 py-2">
                      {lookupMessages[sh.id]}
                    </p>
                  )}

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingLookupId === sh.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleLookupCarrier(sh);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingLookupId === sh.id ? 'animate-spin' : ''}`}
                      />
                      Live-Status prüfen
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setWalletShipment(sh);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      Wallet-Pass
                    </button>

                    {sh.trackingUrl && (
                      <a
                        href={sh.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium text-rose-800 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                      >
                        {sh.carrier} Portal <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Google Maps Live Map + Checkpoints */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm h-[360px] lg:h-[430px] relative bg-slate-100 dark:bg-slate-900">
              {apiLoadingStatus === APILoadingStatus.FAILED ||
              apiLoadingStatus === APILoadingStatus.AUTH_FAILURE ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <MapPin className="w-9 h-9 text-rose-700 dark:text-rose-400" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Google Maps Live-Karte vorübergehend nicht geladen
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    Aktuelle Route: {selectedShipment?.lastLocation || 'Versandzentrum'} →{' '}
                    {selectedOrder ? `${selectedOrder.postalCode} ${selectedOrder.city}` : 'Lieferadresse'}
                  </p>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${shipmentPoint.lat},${shipmentPoint.lng}&destination=${destinationPoint.lat},${destinationPoint.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    In Google Maps öffnen <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              ) : (
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={destinationPoint}
                  defaultZoom={6}
                  gestureHandling="greedy"
                  disableDefaultUI={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapCameraUpdater origin={shipmentPoint} destination={destinationPoint} />
                  <AdvancedMarker position={shipmentPoint} title="Aktueller Paketstandort">
                    <Pin background="#9F1239" borderColor="#FFF" glyphColor="#FFF" />
                  </AdvancedMarker>
                  <AdvancedMarker position={destinationPoint} title="Lieferadresse">
                    <Pin background="#0F172A" borderColor="#FFF" glyphColor="#FDE68A" />
                  </AdvancedMarker>
                  <LiveRouteLine origin={shipmentPoint} destination={destinationPoint} />
                </GoogleMap>
              )}
            </div>

            {selectedShipment && (
              <div className="liquid-glass rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sendungsverlauf · {selectedShipment.shopName} ({selectedShipment.carrier})
                  </h4>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Ziel: {selectedOrder ? `${selectedOrder.postalCode} ${selectedOrder.city}` : 'Lieferadresse'}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {selectedShipment.events.map((ev, idx) => (
                    <div key={idx} className="flex items-start gap-3 text-xs">
                      <MapPin className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.description}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono-num">
                          {new Date(ev.timestamp).toLocaleString('de-DE')}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Email Import Modal (Gmail API + Manual Paste) */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
          <div className="w-full max-w-lg liquid-glass rounded-3xl border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                Bestätigungs-E-Mails importieren
              </h3>
              <button
                type="button"
                onClick={() => setShowEmailModal(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 p-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Importiere Bestell- und Versandbestätigungen direkt aus deinem Gmail-Postfach oder füge eine E-Mail manuell ein.
              </p>
              <button
                type="button"
                disabled={isImportingEmail}
                onClick={() => void handleSyncGmail()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                {isImportingEmail ? 'Suche in Gmail…' : 'Gmail-Postfach automatisch scannen'}
              </button>
              {emailStatusMsg && (
                <p className="text-xs text-rose-800 dark:text-rose-400 font-medium">{emailStatusMsg}</p>
              )}
            </div>

            <form onSubmit={(e) => void handleImportManualEmail(e)} className="space-y-3">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Oder E-Mail-Text hier einfügen:
              </p>
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Betreff (z. B. Deine ROKR Bestellung wurde versandt)"
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
              <textarea
                rows={4}
                required
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Füge hier den Text deiner Versand- oder Bestellbestätigung inkl. Sendungsnummer ein…"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={isImportingEmail}
                className="w-full min-h-[44px] rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium"
              >
                {isImportingEmail ? 'Wird analysiert…' : 'E-Mail auswerten & Sendung anlegen'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Manual Tracking Number Modal */}
      {showAddTracking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleAddManualShipment(e)}
            className="w-full max-w-md liquid-glass rounded-3xl border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                Sendung hinzufügen
              </h3>
              <button
                type="button"
                onClick={() => setShowAddTracking(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Shop / Absender
              </label>
              <input
                type="text"
                required
                value={manualShop}
                onChange={(e) => setManualShop(e.target.value)}
                placeholder="z. B. Zalando"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Dienstleister
                </label>
                <select
                  value={manualCarrier}
                  onChange={(e) => setManualCarrier(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                >
                  {CARRIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Startort / Hub
                </label>
                <input
                  type="text"
                  value={manualLocation}
                  onChange={(e) => setManualLocation(e.target.value)}
                  placeholder="z. B. Frankfurt"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Sendungsnummer
              </label>
              <input
                type="text"
                required
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="00340434..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium"
            >
              Zur Live-Karte hinzufügen
            </button>
          </form>
        </div>
      )}

      {/* Mobile Wallet Pass Modal */}
      {walletShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl overflow-hidden bg-gradient-to-br from-rose-900 via-rose-950 to-slate-950 text-white border border-amber-300/30 shadow-2xl">
            <div className="p-5 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2 text-xs font-medium text-amber-200">
                <Wallet className="w-4 h-4" />
                <span>WunschBote Lieferpass</span>
              </div>
              <button
                type="button"
                onClick={() => setWalletShipment(null)}
                className="p-1 rounded-lg text-white/70 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5 text-center">
              <div>
                <p className="text-xs text-rose-200">{walletShipment.carrier}</p>
                <h4 className="text-2xl font-display font-semibold mt-0.5">
                  {walletShipment.shopName}
                </h4>
                <p className="text-xs font-mono-num text-white/75 mt-1">
                  {walletShipment.trackingNumber || 'Bestellung erfasst'}
                </p>
              </div>

              {walletQr && (
                <div className="inline-block rounded-2xl bg-white p-3">
                  <img src={walletQr} alt="Wallet Pass QR" className="w-40 h-40" />
                </div>
              )}

              <div className="text-left rounded-2xl bg-white/10 p-3.5 text-xs space-y-1">
                <p className="text-white/70">Status: {walletShipment.statusLabel}</p>
                {selectedOrder && (
                  <p className="text-white/90">
                    Empfänger: {selectedOrder.recipientFirstName} {selectedOrder.recipientLastName},{' '}
                    {selectedOrder.postalCode} {selectedOrder.city}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleDownloadWalletPass(walletShipment)}
                className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                In Wallet / Kalender sichern (.ics)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
