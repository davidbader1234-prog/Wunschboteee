import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  Heart,
  Link2,
  ListChecks,
  LogIn,
  LogOut,
  Moon,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import { LinkScraperStage } from './components/LinkScraperStage';
import { WishlistView } from './components/WishlistView';
import { MomCheckoutView } from './components/MomCheckoutView';
import { DeliveryCinemaAnimation } from './components/DeliveryCinemaAnimation';
import { TrackingAndWalletView } from './components/TrackingAndWalletView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  db,
  handleFirestoreError,
  initFirebaseAuth,
  logoutFirebase,
  OperationType,
  signInWithGoogleWorkspace,
} from './lib/firebase';
import {
  getStoredNotifications,
  requestPushPermission,
  saveStoredNotifications,
  triggerLockscreenNotification,
} from './lib/notifications';
import type {
  AppView,
  DeliveryAddress,
  NotificationItem,
  OrderRecord,
  ShipmentRecord,
  ShopGroup,
  Wishlist,
  WishlistItem,
} from './types';

const LS_KEYS = {
  theme: 'wb_theme_v1',
  wishlist: 'wb_wishlist_v1',
  items: 'wb_items_v1',
  orders: 'wb_orders_v1',
  shipments: 'wb_shipments_v1',
};

function createSafeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function toIsoString(val: unknown, fallback = new Date().toISOString()): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return fallback;
}

function createDefaultWishlist(id = 'wb_default_list', ownerId = 'local_owner', ownerName = 'Mein Wunschzettel'): Wishlist {
  const now = new Date().toISOString();
  return {
    id,
    ownerId,
    ownerName,
    title: 'Meine Wunschliste',
    shareCode: id.slice(0, 12),
    hasPurchaseActivity: false,
    createdAt: now,
    updatedAt: now,
  };
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore localStorage quota errors
  }
}

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const mutterPathMatch =
    typeof window !== 'undefined' ? window.location.pathname.match(/^\/mutter\/([^/?#]+)/) : null;
  const sharedListIdParam =
    initialParams.get('list') || (mutterPathMatch ? decodeURIComponent(mutterPathMatch[1]) : null);
  const roleParam = initialParams.get('role') || (mutterPathMatch ? 'mom' : null);

  const [view, setView] = useState<AppView>(() => {
    if (roleParam === 'mom' && sharedListIdParam) return 'mom';
    return 'add';
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(LS_KEYS.theme) : null;
    if (stored === 'dark' || stored === 'light') return stored;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  const [user, setUser] = useState<User | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [wishlist, setWishlist] = useState<Wishlist>(() =>
    readLocalJson<Wishlist>(LS_KEYS.wishlist, createDefaultWishlist(sharedListIdParam || 'wb_default_list'))
  );
  const [items, setItems] = useState<WishlistItem[]>(() =>
    readLocalJson<WishlistItem[]>(LS_KEYS.items, [])
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    readLocalJson<OrderRecord[]>(LS_KEYS.orders, [])
  );
  const [shipments, setShipments] = useState<ShipmentRecord[]>(() =>
    readLocalJson<ShipmentRecord[]>(LS_KEYS.shipments, [])
  );

  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    getStoredNotifications()
  );
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [liveToast, setLiveToast] = useState<NotificationItem | null>(null);
  const [shareImporting, setShareImporting] = useState(false);
  const handledShareRef = React.useRef(false);

  const [cinemaOrderPayload, setCinemaOrderPayload] = useState<{
    items: WishlistItem[];
    recipientName: string;
  } | null>(null);

  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [sharedListNotice, setSharedListNotice] = useState<string | null>(null);

  // Sync Dark/Light Mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(LS_KEYS.theme, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Listen to Google Maps Platform Case A Quota / Auth events
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Listen to real-time lockscreen notification events (with chime sound)
  useEffect(() => {
    let dismissTimer = 0;
    const onLiveNotif = (ev: Event) => {
      const detail = (ev as CustomEvent<NotificationItem>).detail;
      if (!detail) return;
      setLiveToast(detail);
      if (dismissTimer) window.clearTimeout(dismissTimer);
      dismissTimer = window.setTimeout(() => setLiveToast(null), 5500);
    };
    window.addEventListener('wb-live-notification', onLiveNotif);
    return () => {
      window.removeEventListener('wb-live-notification', onLiveNotif);
      if (dismissTimer) window.clearTimeout(dismissTimer);
    };
  }, []);

  // Persist local offline cache whenever state updates
  useEffect(() => {
    writeLocalJson(LS_KEYS.wishlist, wishlist);
  }, [wishlist]);

  useEffect(() => {
    writeLocalJson(LS_KEYS.items, items);
  }, [items]);

  useEffect(() => {
    writeLocalJson(LS_KEYS.orders, orders);
  }, [orders]);

  useEffect(() => {
    writeLocalJson(LS_KEYS.shipments, shipments);
  }, [shipments]);

  const syncShareWishlist = useCallback(async (wl: Wishlist, currentItems: WishlistItem[]) => {
    if (roleParam === 'mom' && sharedListIdParam) return;
    try {
      const res = await fetch('/api/share-wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wishlist: wl, items: currentItems }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.hasPurchaseActivity && !wl.hasPurchaseActivity) {
          setWishlist((prev) => ({ ...prev, hasPurchaseActivity: true }));
        }
      }
    } catch {
      // ignore offline share sync
    }
  }, [roleParam, sharedListIdParam]);

  // Automatically sync child's wishlist & items to the server share endpoint so ?list=<id>&role=mom always works
  useEffect(() => {
    if (roleParam === 'mom' && sharedListIdParam) return;
    if (items.length === 0) return;
    void syncShareWishlist(wishlist, items);
  }, [wishlist, items, roleParam, sharedListIdParam, syncShareWishlist]);

  // Immediately load shared wishlist from server whenever ?list=<id> is in URL (no login required!)
  useEffect(() => {
    if (!sharedListIdParam) return;
    let cancelled = false;
    void fetch(`/api/share-wishlist/${encodeURIComponent(sharedListIdParam)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { wishlist?: Wishlist; items?: WishlistItem[] };
      })
      .then((data) => {
        if (cancelled || !data) return;
        if (data.wishlist) {
          setWishlist(data.wishlist);
        }
        if (Array.isArray(data.items)) {
          setItems(data.items);
        }
        setSharedListNotice(null);
      })
      .catch(() => {
        // fallback handled by Firestore if signed in
      });
    return () => {
      cancelled = true;
    };
  }, [sharedListIdParam]);

  // Handle PWA Share Target (?url= / ?text= / ?add=) so products shared directly to WunschBote land in the wishlist
  useEffect(() => {
    if (handledShareRef.current) return;
    if (roleParam === 'mom') return;
    const params = new URLSearchParams(window.location.search);
    const rawCandidate =
      params.get('url') || params.get('add') || params.get('text') || '';
    const match = rawCandidate.match(/https?:\/\/[^\s"'<>]+/i);
    if (!match) return;

    handledShareRef.current = true;
    const targetUrl = match[0];
    setShareImporting(true);

    // Strip share query params cleanly so refreshing doesn't re-add
    try {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // ignore
    }

    void fetch('/api/scrape-product', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (scraped) => {
        const domain = (() => {
          try {
            return new URL(targetUrl).hostname.replace(/^www\./i, '');
          } catch {
            return 'shop.de';
          }
        })();
        const title =
          (typeof scraped?.title === 'string' && scraped.title.trim()) ||
          `Produkt von ${domain}`;
        const price =
          typeof scraped?.price === 'number' && !Number.isNaN(scraped.price)
            ? scraped.price
            : 0;
        const currency =
          typeof scraped?.currency === 'string' && scraped.currency
            ? scraped.currency
            : 'EUR';
        const imageUrl =
          typeof scraped?.imageUrl === 'string' ? scraped.imageUrl : '';
        const storeName =
          typeof scraped?.storeName === 'string' && scraped.storeName
            ? scraped.storeName
            : domain;
        const storeDomain =
          typeof scraped?.storeDomain === 'string' && scraped.storeDomain
            ? scraped.storeDomain
            : domain;

        const now = new Date().toISOString();
        const newRecord: WishlistItem = {
          id: createSafeId('item'),
          wishlistId: wishlist.id,
          ownerId: user?.uid || wishlist.ownerId,
          title: title.slice(0, 200),
          price,
          currency,
          imageUrl: imageUrl.slice(0, 1000),
          productUrl: (scraped?.productUrl || targetUrl).slice(0, 1000),
          storeName: storeName.slice(0, 80),
          storeDomain: storeDomain.slice(0, 100),
          isTopWish: items.length === 0,
          quantity: 1,
          variantId: scraped?.variantId,
          createdAt: now,
          updatedAt: now,
        };

        setItems((prev) => [...prev, newRecord]);
        setView('wishlist');

        const notif = await triggerLockscreenNotification(
          'Produkt zur Wunschliste hinzugefügt',
          `${newRecord.title} (${newRecord.storeName})`
        );
        setNotifications((prev) => [notif, ...prev].slice(0, 40));
      })
      .catch(() => {
        // ignore failed auto-import
      })
      .finally(() => {
        setShareImporting(false);
      });
  }, [roleParam, wishlist.id, wishlist.ownerId, user?.uid, items.length]);

  // Poll opaque purchase activity on child's wishlist view so Mom's secret purchase banner appears
  useEffect(() => {
    if (view !== 'wishlist' || !wishlist.id) return;
    void fetch(`/api/share-wishlist/${encodeURIComponent(wishlist.id)}`)
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { wishlist?: Wishlist } | null) => {
        if (data?.wishlist?.hasPurchaseActivity && !wishlist.hasPurchaseActivity) {
          setWishlist((prev) => ({
            ...prev,
            hasPurchaseActivity: true,
            lastPurchaseAt: data.wishlist?.lastPurchaseAt || prev.lastPurchaseAt,
          }));
        }
      })
      .catch(() => {
        // ignore offline
      });
  }, [view, wishlist.id, wishlist.hasPurchaseActivity]);

  // Load Firestore data for authenticated user (or shared list)
  const loadFirestoreState = useCallback(
    async (currentUser: User) => {
      try {
        let activeWishlist: Wishlist | null = null;

        if (sharedListIdParam) {
          const sharedSnap = await getDoc(doc(db, 'wishlists', sharedListIdParam));
          if (sharedSnap.exists()) {
            const d = sharedSnap.data();
            activeWishlist = {
              id: sharedSnap.id,
              ownerId: String(d.ownerId),
              ownerName: String(d.ownerName || 'Wunschzettel'),
              title: String(d.title || 'Wunschliste'),
              shareCode: String(d.shareCode || sharedSnap.id),
              hasPurchaseActivity: Boolean(d.hasPurchaseActivity),
              lastPurchaseAt: d.lastPurchaseAt ? toIsoString(d.lastPurchaseAt) : undefined,
              createdAt: toIsoString(d.createdAt),
              updatedAt: toIsoString(d.updatedAt),
            };
          } else {
            setSharedListNotice('Die geteilte Wunschliste wurde nicht gefunden.');
          }
        }

        if (!activeWishlist) {
          const qLists = query(
            collection(db, 'wishlists'),
            where('ownerId', '==', currentUser.uid)
          );
          const listSnaps = await getDocs(qLists);
          if (!listSnaps.empty) {
            const first = listSnaps.docs[0];
            const d = first.data();
            activeWishlist = {
              id: first.id,
              ownerId: String(d.ownerId),
              ownerName: String(d.ownerName || currentUser.displayName || 'Mein Wunschzettel'),
              title: String(d.title || 'Meine Wunschliste'),
              shareCode: String(d.shareCode || first.id),
              hasPurchaseActivity: Boolean(d.hasPurchaseActivity),
              lastPurchaseAt: d.lastPurchaseAt ? toIsoString(d.lastPurchaseAt) : undefined,
              createdAt: toIsoString(d.createdAt),
              updatedAt: toIsoString(d.updatedAt),
            };
          } else {
            // Provision initial wishlist for signed-in user
            const newId = createSafeId('wl');
            const shareCode = createSafeId('sc').slice(0, 18);
            const ownerName = (currentUser.displayName || 'Mein Wunschzettel').slice(0, 80);
            await setDoc(doc(db, 'wishlists', newId), {
              ownerId: currentUser.uid,
              ownerName,
              title: wishlist.title || 'Meine Wunschliste',
              shareCode,
              hasPurchaseActivity: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            activeWishlist = {
              id: newId,
              ownerId: currentUser.uid,
              ownerName,
              title: wishlist.title || 'Meine Wunschliste',
              shareCode,
              hasPurchaseActivity: false,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
          }
        }

        setWishlist(activeWishlist);
        setSharedListNotice(null);

        // Load items of active wishlist
        const itemsSnap = await getDocs(
          query(collection(db, 'wishlists', activeWishlist.id, 'items'), orderBy('createdAt', 'asc'))
        );
        const loadedItems: WishlistItem[] = itemsSnap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            wishlistId: String(d.wishlistId),
            ownerId: String(d.ownerId),
            title: String(d.title),
            price: Number(d.price || 0),
            currency: String(d.currency || 'EUR'),
            imageUrl: String(d.imageUrl || ''),
            productUrl: String(d.productUrl || ''),
            storeName: String(d.storeName || 'Shop'),
            storeDomain: String(d.storeDomain || 'shop.de'),
            isTopWish: Boolean(d.isTopWish),
            quantity: Number(d.quantity || 1),
            createdAt: toIsoString(d.createdAt),
            updatedAt: toIsoString(d.updatedAt),
          };
        });
        if (loadedItems.length > 0 || sharedListIdParam) {
          setItems(loadedItems);
        }

        // Load buyer's private orders + shipments
        const ordersSnap = await getDocs(
          query(collection(db, 'orders'), where('buyerId', '==', currentUser.uid))
        );
        const loadedOrders: OrderRecord[] = [];
        const loadedShipments: ShipmentRecord[] = [];

        for (const oSnap of ordersSnap.docs) {
          const od = oSnap.data();
          loadedOrders.push({
            id: oSnap.id,
            buyerId: String(od.buyerId),
            wishlistId: String(od.wishlistId),
            wishlistTitle: String(od.wishlistTitle),
            recipientFirstName: String(od.recipientFirstName),
            recipientLastName: String(od.recipientLastName),
            streetAddress: String(od.streetAddress),
            postalCode: String(od.postalCode),
            city: String(od.city),
            destinationLat: Number(od.destinationLat),
            destinationLng: Number(od.destinationLng),
            signatureSvgPath: String(od.signatureSvgPath || ''),
            totalAmount: Number(od.totalAmount || 0),
            currency: String(od.currency || 'EUR'),
            itemCount: Number(od.itemCount || 1),
            isArchived: Boolean(od.isArchived),
            status: (od.status as OrderRecord['status']) || 'ordered',
            createdAt: toIsoString(od.createdAt),
            updatedAt: toIsoString(od.updatedAt),
          });

          const shSnaps = await getDocs(collection(db, 'orders', oSnap.id, 'shipments'));
          for (const sSnap of shSnaps.docs) {
            const sd = sSnap.data();
            const createdIso = toIsoString(sd.createdAt);
            loadedShipments.push({
              id: sSnap.id,
              orderId: String(sd.orderId),
              buyerId: String(sd.buyerId),
              shopDomain: String(sd.shopDomain),
              shopName: String(sd.shopName),
              carrier: String(sd.carrier),
              trackingNumber: String(sd.trackingNumber || ''),
              status: (sd.status as ShipmentRecord['status']) || 'pending',
              statusLabel: String(sd.statusLabel || 'Bestellung eingegangen'),
              lastLocation: String(sd.lastLocation || ''),
              currentLat: Number(sd.currentLat || 50.1109),
              currentLng: Number(sd.currentLng || 8.6821),
              trackingUrl: String(sd.trackingUrl || ''),
              itemTitles: Array.isArray(sd.itemTitles) ? sd.itemTitles.map(String) : ['Bestellartikel'],
              events: [
                {
                  timestamp: createdIso,
                  description: String(sd.statusLabel || 'Bestellung eingegangen'),
                  location: String(sd.lastLocation || ''),
                },
              ],
              isArchived: Boolean(sd.isArchived),
              createdAt: createdIso,
              updatedAt: toIsoString(sd.updatedAt),
            });
          }
        }

        if (loadedOrders.length > 0) {
          setOrders(loadedOrders);
          setShipments(loadedShipments);
        }
      } catch (err) {
        console.error('Fehler beim Laden aus Firestore:', err);
      }
    },
    [sharedListIdParam, wishlist.title]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = initFirebaseAuth((authUser, token) => {
      setUser(authUser);
      setGmailToken(token);
      if (authUser) {
        void loadFirestoreState(authUser);
      }
    });
    return () => unsub();
  }, [loadFirestoreState]);

  const handleGoogleSignIn = async (): Promise<string | null> => {
    setAuthLoading(true);
    try {
      const { user: signedUser, accessToken } = await signInWithGoogleWorkspace();
      setUser(signedUser);
      setGmailToken(accessToken);
      if (signedUser.emailVerified) {
        try {
          await setDoc(
            doc(db, 'users', signedUser.uid),
            {
              uid: signedUser.uid,
              displayName: (signedUser.displayName || 'WunschBote Nutzer').slice(0, 80),
              preferredTheme: theme,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // ignore if existing doc already has createdAt
        }
      }
      return accessToken;
    } catch {
      return null;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleNotify = async (title: string, body: string) => {
    const item = await triggerLockscreenNotification(title, body);
    setNotifications((prev) => [item, ...prev].slice(0, 40));
  };

  const handleAddItem = async (
    newItem: Omit<WishlistItem, 'id' | 'wishlistId' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const itemId = createSafeId('item');
    const now = new Date().toISOString();
    const record: WishlistItem = {
      id: itemId,
      wishlistId: wishlist.id,
      ownerId: user?.uid || wishlist.ownerId,
      ...newItem,
      title: newItem.title.slice(0, 200),
      storeName: newItem.storeName.slice(0, 80),
      storeDomain: newItem.storeDomain.slice(0, 100),
      imageUrl: newItem.imageUrl.slice(0, 1000),
      productUrl: newItem.productUrl.slice(0, 1000),
      quantity: Math.max(1, Math.min(99, Math.round(newItem.quantity || 1))),
      createdAt: now,
      updatedAt: now,
    };

    setItems((prev) => [...prev, record]);

    if (user && user.emailVerified && wishlist.ownerId === user.uid) {
      try {
        await setDoc(doc(db, 'wishlists', wishlist.id, 'items', itemId), {
          wishlistId: wishlist.id,
          ownerId: user.uid,
          title: record.title,
          price: Number(record.price) || 0,
          currency: record.currency || 'EUR',
          imageUrl: record.imageUrl,
          productUrl: record.productUrl,
          storeName: record.storeName,
          storeDomain: record.storeDomain,
          isTopWish: record.isTopWish,
          quantity: record.quantity,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `wishlists/${wishlist.id}/items/${itemId}`);
      }
    }
  };

  const handleToggleTopWish = async (itemId: string) => {
    const clicked = items.find((i) => i.id === itemId);
    if (!clicked) return;
    const nextValue = !clicked.isTopWish;

    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        isTopWish: it.id === itemId ? nextValue : false,
        updatedAt: new Date().toISOString(),
      }))
    );

    if (user && user.emailVerified && wishlist.ownerId === user.uid) {
      try {
        const batch = writeBatch(db);
        for (const it of items) {
          const targetTop = it.id === itemId ? nextValue : false;
          if (it.isTopWish !== targetTop) {
            batch.update(doc(db, 'wishlists', wishlist.id, 'items', it.id), {
              isTopWish: targetTop,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `wishlists/${wishlist.id}/items`);
      }
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
    if (user && user.emailVerified && wishlist.ownerId === user.uid) {
      try {
        await deleteDoc(doc(db, 'wishlists', wishlist.id, 'items', itemId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `wishlists/${wishlist.id}/items/${itemId}`);
      }
    }
  };

  const handleUpdateTitle = async (newTitle: string) => {
    const clean = newTitle.trim().slice(0, 120);
    if (!clean) return;
    setWishlist((prev) => ({ ...prev, title: clean, updatedAt: new Date().toISOString() }));
    if (user && user.emailVerified && wishlist.ownerId === user.uid) {
      try {
        await updateDoc(doc(db, 'wishlists', wishlist.id), {
          title: clean,
          ownerName: wishlist.ownerName,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `wishlists/${wishlist.id}`);
      }
    }
  };

  const handleCompleteMomOrder = async (payload: {
    selectedItems: WishlistItem[];
    address: DeliveryAddress;
    signatureSvgPath: string;
    shopGroups: ShopGroup[];
  }) => {
    const orderId = createSafeId('ord');
    const now = new Date().toISOString();
    const buyerId = user?.uid || 'local_buyer';
    const totalAmount = payload.selectedItems.reduce(
      (sum, it) => sum + it.price * (it.quantity || 1),
      0
    );
    const currency = payload.selectedItems[0]?.currency || 'EUR';

    const newOrder: OrderRecord = {
      id: orderId,
      buyerId,
      wishlistId: wishlist.id,
      wishlistTitle: wishlist.title,
      recipientFirstName: payload.address.firstName,
      recipientLastName: payload.address.lastName,
      streetAddress: payload.address.streetAddress,
      postalCode: payload.address.postalCode,
      city: payload.address.city,
      destinationLat: payload.address.lat,
      destinationLng: payload.address.lng,
      signatureSvgPath: payload.signatureSvgPath.slice(0, 8000),
      totalAmount,
      currency,
      itemCount: payload.selectedItems.length,
      isArchived: false,
      status: 'ordered',
      createdAt: now,
      updatedAt: now,
    };

    const newShipments: ShipmentRecord[] = payload.shopGroups.map((group) => {
      const shId = createSafeId('shp');
      return {
        id: shId,
        orderId,
        buyerId,
        shopDomain: group.shopDomain.slice(0, 100),
        shopName: group.shopName.slice(0, 80),
        carrier: group.carrier.slice(0, 40),
        trackingNumber: group.trackingNumber.trim().slice(0, 80),
        status: group.trackingNumber.trim() ? 'label_created' : 'pending',
        statusLabel: group.trackingNumber.trim()
          ? 'Bestellung abgeschlossen · Sendungsnummer erfasst'
          : 'Bestellung eingegangen · Warte auf Versandnummer',
        lastLocation: payload.address.city,
        currentLat: payload.address.lat,
        currentLng: payload.address.lng,
        trackingUrl: '',
        itemTitles: group.items.map((it) => it.title.slice(0, 100)).slice(0, 25),
        events: [
          {
            timestamp: now,
            description: `Bestellung bei ${group.shopName} abgeschlossen`,
            location: `${payload.address.postalCode} ${payload.address.city}`,
          },
        ],
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };
    });

    setOrders((prev) => [newOrder, ...prev]);
    setShipments((prev) => [...newShipments, ...prev]);
    // Privacy-preserving opaque flag: child only sees hasPurchaseActivity = true
    setWishlist((prev) => ({
      ...prev,
      hasPurchaseActivity: true,
      lastPurchaseAt: now,
      updatedAt: now,
    }));

    try {
      await fetch(`/api/share-wishlist/${encodeURIComponent(wishlist.id)}/purchase`, {
        method: 'POST',
      });
    } catch {
      // ignore offline
    }

    if (user && user.emailVerified) {
      try {
        await setDoc(doc(db, 'orders', orderId), {
          buyerId: user.uid,
          wishlistId: wishlist.id,
          wishlistTitle: newOrder.wishlistTitle.slice(0, 120),
          recipientFirstName: newOrder.recipientFirstName.slice(0, 80),
          recipientLastName: newOrder.recipientLastName.slice(0, 80),
          streetAddress: newOrder.streetAddress.slice(0, 200),
          postalCode: newOrder.postalCode.slice(0, 20),
          city: newOrder.city.slice(0, 100),
          destinationLat: newOrder.destinationLat,
          destinationLng: newOrder.destinationLng,
          signatureSvgPath: newOrder.signatureSvgPath,
          totalAmount: newOrder.totalAmount,
          currency: newOrder.currency,
          itemCount: Math.max(1, Math.round(newOrder.itemCount)),
          isArchived: false,
          status: 'ordered',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const sh of newShipments) {
          await setDoc(doc(db, 'orders', orderId, 'shipments', sh.id), {
            orderId,
            buyerId: user.uid,
            shopDomain: sh.shopDomain,
            shopName: sh.shopName,
            carrier: sh.carrier,
            trackingNumber: sh.trackingNumber,
            status: sh.status,
            statusLabel: sh.statusLabel,
            lastLocation: sh.lastLocation,
            currentLat: sh.currentLat,
            currentLng: sh.currentLng,
            trackingUrl: sh.trackingUrl,
            itemTitles: sh.itemTitles,
            isArchived: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await updateDoc(doc(db, 'wishlists', wishlist.id), {
          hasPurchaseActivity: true,
          lastPurchaseAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Bestellung konnte nicht in Firestore gespeichert werden:', err);
      }
    }

    await handleNotify(
      'Bestellung eingegangen',
      `${newShipments.length} Shop-Bestellung(en) für ${payload.address.firstName} ${payload.address.lastName} abgeschlossen.`
    );

    // Launch the 10-scene Christmas Delivery Theater!
    setCinemaOrderPayload({
      items: payload.selectedItems,
      recipientName: `${payload.address.firstName} ${payload.address.lastName}`,
    });
  };

  const handleUpdateShipment = async (shipmentId: string, patch: Partial<ShipmentRecord>) => {
    const target = shipments.find((s) => s.id === shipmentId);
    const now = new Date().toISOString();

    setShipments((prev) =>
      prev.map((s) => (s.id === shipmentId ? { ...s, ...patch, updatedAt: now } : s))
    );

    if (user && user.emailVerified && target && target.buyerId === user.uid) {
      const firestorePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const allowedKeys = [
        'carrier',
        'trackingNumber',
        'status',
        'statusLabel',
        'lastLocation',
        'currentLat',
        'currentLng',
        'trackingUrl',
        'isArchived',
      ] as const;

      for (const k of allowedKeys) {
        if (patch[k] !== undefined) {
          firestorePatch[k] = patch[k];
        }
      }

      try {
        await updateDoc(doc(db, 'orders', target.orderId, 'shipments', shipmentId), firestorePatch);
      } catch (err) {
        console.error('Sendungsupdate Firestore-Fehler:', err);
      }
    }
  };

  const handleCreateImportedShipment = async (
    sh: Omit<ShipmentRecord, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    const shId = createSafeId('shp');
    const now = new Date().toISOString();
    let targetOrderId = sh.orderId;
    const existingOrder = orders.find((o) => o.id === targetOrderId);

    if (!existingOrder || targetOrderId === 'imported' || targetOrderId === 'manual') {
      targetOrderId = orders[0]?.id || createSafeId('ord');
    }

    const record: ShipmentRecord = {
      ...sh,
      id: shId,
      orderId: targetOrderId,
      buyerId: user?.uid || sh.buyerId,
      itemTitles: sh.itemTitles.length > 0 ? sh.itemTitles.slice(0, 25) : ['Importierte Sendung'],
      createdAt: now,
      updatedAt: now,
    };

    setShipments((prev) => [record, ...prev]);

    if (user && user.emailVerified) {
      try {
        if (!orders.some((o) => o.id === targetOrderId)) {
          const fallbackOrder: OrderRecord = {
            id: targetOrderId,
            buyerId: user.uid,
            wishlistId: wishlist.id,
            wishlistTitle: wishlist.title,
            recipientFirstName: user.displayName?.split(' ')[0] || 'Empfänger',
            recipientLastName: user.displayName?.split(' ')[1] || 'WunschBote',
            streetAddress: sh.lastLocation || 'Versandziel',
            postalCode: '10117',
            city: sh.lastLocation || 'Berlin',
            destinationLat: 52.52,
            destinationLng: 13.405,
            signatureSvgPath: '',
            totalAmount: 0,
            currency: 'EUR',
            itemCount: 1,
            isArchived: false,
            status: 'ordered',
            createdAt: now,
            updatedAt: now,
          };
          setOrders((prev) => [fallbackOrder, ...prev]);

          await setDoc(doc(db, 'orders', targetOrderId), {
            buyerId: user.uid,
            wishlistId: wishlist.id,
            wishlistTitle: fallbackOrder.wishlistTitle,
            recipientFirstName: fallbackOrder.recipientFirstName,
            recipientLastName: fallbackOrder.recipientLastName,
            streetAddress: fallbackOrder.streetAddress,
            postalCode: fallbackOrder.postalCode,
            city: fallbackOrder.city,
            destinationLat: fallbackOrder.destinationLat,
            destinationLng: fallbackOrder.destinationLng,
            signatureSvgPath: '',
            totalAmount: 0,
            currency: 'EUR',
            itemCount: 1,
            isArchived: false,
            status: 'ordered',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await setDoc(doc(db, 'orders', targetOrderId, 'shipments', shId), {
          orderId: targetOrderId,
          buyerId: user.uid,
          shopDomain: record.shopDomain.slice(0, 100),
          shopName: record.shopName.slice(0, 80),
          carrier: record.carrier.slice(0, 40),
          trackingNumber: record.trackingNumber.slice(0, 80),
          status: record.status,
          statusLabel: record.statusLabel.slice(0, 120),
          lastLocation: record.lastLocation.slice(0, 120),
          currentLat: record.currentLat,
          currentLng: record.currentLng,
          trackingUrl: record.trackingUrl.slice(0, 500),
          itemTitles: record.itemTitles,
          isArchived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Importierte Sendung Firestore-Fehler:', err);
      }
    }
  };

  const handleToggleArchiveShipment = async (shipmentId: string, archived: boolean) => {
    await handleUpdateShipment(shipmentId, { isArchived: archived });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllNotificationsRead = () => {
    const next = notifications.map((n) => ({ ...n, read: true }));
    setNotifications(next);
    saveStoredNotifications(next);
  };

  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
    { id: 'add', label: 'Link einfügen', icon: <Link2 className="w-4 h-4" /> },
    { id: 'wishlist', label: 'Wunschliste', icon: <ListChecks className="w-4 h-4" /> },
    { id: 'mom', label: 'Mutter-Ansicht', icon: <Heart className="w-4 h-4" /> },
    { id: 'tracking', label: 'Lieferstatus', icon: <Truck className="w-4 h-4" /> },
  ];

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <APIProvider
      apiKey={mapsApiKey}
      language="de"
      region="DE"
      libraries={['places', 'marker', 'routes']}
    >
      <div className="relative min-h-screen flex flex-col bg-[#F5F2ED] dark:bg-[#080C14] text-slate-900 dark:text-slate-100 transition-colors overflow-x-hidden">
        {/* Ambient Liquid-Glass Light Refraction Backdrop */}
        <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-rose-300/35 dark:bg-rose-900/25 blur-3xl" />
          <div className="absolute top-1/3 -right-24 w-[30rem] h-[30rem] rounded-full bg-amber-200/40 dark:bg-amber-800/20 blur-3xl" />
          <div className="absolute -bottom-32 left-1/4 w-[26rem] h-[26rem] rounded-full bg-sky-200/30 dark:bg-indigo-950/35 blur-3xl" />
        </div>

        {/* Mandatory Google Maps Case A Quota Exceeded Banner (only rendered when triggered) */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-800 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Das kostenfreie Karten-Kontingent für diese Vorschau wurde ausgeschöpft.{' '}
                  <a
                    href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold"
                  >
                    Hinweise zu Kontingentfehlern ansehen
                  </a>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGmpQuotaExceeded(false)}
                className="p-1 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900"
                aria-label="Banner schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Strict 3-Zone Top Navigation Bar */}
        <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 dark:border-slate-800/80 liquid-glass">
          <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            {/* Zone 1: Wordmark */}
            <button
              type="button"
              onClick={() => setView('add')}
              className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
            >
              WunschBote
            </button>

            {/* Zone 2: Desktop Navigation (4 items max, single-line) */}
            <nav className="hidden md:flex items-center gap-1" aria-label="Hauptnavigation">
              {navItems.map((nav) => {
                const active = view === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => setView(nav.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    {nav.icon}
                    {nav.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single Primary Account Action */}
            <div className="flex items-center shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => void logoutFirebase()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-900/75 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="max-w-[110px] truncate">{user.displayName || 'Abmelden'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {authLoading ? 'Anmeldung…' : 'Mit Google anmelden'}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-14 space-y-6">
          {/* Utility Controls Strip (outside <header> to keep top bar strictly 3 zones) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {wishlist.title} · {items.length} {items.length === 1 ? 'Wunsch' : 'Wünsche'} ·{' '}
              {shipments.filter((s) => !s.isArchived).length} aktive Sendungen
            </p>

            <div className="flex items-center gap-2">
              <PWAInstallButton />

              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                aria-label="Designmodus wechseln"
                className="liquid-glass-card min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? 'Hell' : 'Dunkel'}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifDrawer((o) => !o)}
                  aria-label="Mitteilungen"
                  className="liquid-glass-card min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Mitteilungen{unreadCount > 0 ? ` (${unreadCount})` : ''}
                </button>

                {showNotifDrawer && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] z-40 liquid-glass rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Echtzeit-Mitteilungen
                      </span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="text-[11px] text-rose-800 dark:text-rose-400 hover:underline"
                          >
                            Gelesen
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await requestPushPermission();
                            await handleNotify(
                              'WunschBote Live-Mitteilung',
                              'Echtzeit-Benachrichtigungen & Benachrichtigungston sind aktiv.'
                            );
                          }}
                          className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Ton testen
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowNotifDrawer(false)}
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                        Noch keine Benachrichtigungen vorhanden.
                      </p>
                    ) : (
                      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {notifications.map((n) => (
                          <div key={n.id} className="py-2.5 space-y-0.5">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                              {n.body}
                            </p>
                            <p className="text-[10px] font-mono-num text-slate-400">
                              {new Date(n.createdAt).toLocaleString('de-DE')}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {sharedListNotice && (
            <div className="liquid-glass rounded-2xl border border-amber-300/70 dark:border-amber-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <span className="text-slate-800 dark:text-slate-200">{sharedListNotice}</span>
              {!user && (
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="px-4 py-2 rounded-xl bg-rose-800 text-white font-medium whitespace-nowrap shrink-0"
                >
                  Jetzt anmelden &amp; Liste öffnen
                </button>
              )}
            </div>
          )}

          {/* Active Stage View */}
          {view === 'add' && (
            <LinkScraperStage
              onAddItem={handleAddItem}
              onGoToWishlist={() => setView('wishlist')}
              itemCount={items.length}
            />
          )}

          {view === 'wishlist' && (
            <WishlistView
              wishlist={wishlist}
              items={items}
              onAddItem={handleAddItem}
              onToggleTopWish={handleToggleTopWish}
              onRemoveItem={handleRemoveItem}
              onOpenMomView={() => setView('mom')}
              onUpdateTitle={handleUpdateTitle}
              onEnsureShared={() => syncShareWishlist(wishlist, items)}
            />
          )}

          {view === 'mom' && (
            <MomCheckoutView
              wishlist={wishlist}
              items={items}
              onBackToWishlist={() => setView('wishlist')}
              onCompleteOrder={handleCompleteMomOrder}
            />
          )}

          {view === 'tracking' && (
            <TrackingAndWalletView
              orders={orders}
              shipments={shipments}
              gmailToken={gmailToken}
              onGoogleLogin={handleGoogleSignIn}
              onUpdateShipment={handleUpdateShipment}
              onCreateImportedShipment={handleCreateImportedShipment}
              onToggleArchiveShipment={handleToggleArchiveShipment}
              onNotify={handleNotify}
            />
          )}
        </main>

        {/* Compact Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-slate-200/80 dark:border-slate-800/80 liquid-glass px-2 flex items-center justify-around"
        >
          {navItems.map((nav) => {
            const active = view === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setView(nav.id)}
                className={`flex flex-col items-center justify-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-rose-800 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {nav.icon}
                <span>{nav.label}</span>
              </button>
            );
          })}
        </nav>

        <OfflineIndicator />

        {/* Live Share-Import Indicator */}
        {shareImporting && (
          <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 liquid-glass rounded-full px-5 py-2.5 text-xs font-medium text-slate-900 dark:text-white shadow-xl border border-white/40 dark:border-slate-700">
            Geteilter Artikel wird aus dem Web geladen…
          </div>
        )}

        {/* Lockscreen-Style Floating Real-Time Notification Toast */}
        {liveToast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[92vw] max-w-md liquid-glass rounded-2xl p-3.5 shadow-2xl border border-white/50 dark:border-slate-700/80 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-800 text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => {
                setLiveToast(null);
                setView('tracking');
              }}
              className="flex-1 text-left min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {liveToast.title}
                </p>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                  Jetzt
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 mt-0.5">
                {liveToast.body}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Mitteilung ausblenden"
              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 100% Self-Animated Christmas Delivery Theater Modal */}
        {cinemaOrderPayload && (
          <DeliveryCinemaAnimation
            items={cinemaOrderPayload.items}
            recipientName={cinemaOrderPayload.recipientName}
            onFinish={() => {
              setCinemaOrderPayload(null);
              setView('tracking');
            }}
          />
        )}
      </div>
    </APIProvider>
  );
}
